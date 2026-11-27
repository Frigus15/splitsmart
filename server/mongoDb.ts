import { randomBytes, randomUUID } from 'node:crypto';
import { MongoClient, type Collection, type Db, type Document } from 'mongodb';
import type {
  ActivityLogEntry,
  Expense,
  ExpensePayload,
  Group,
  GroupDetail,
  GroupMode,
  GroupSummary,
  Member,
  Recurrence,
  Settlement,
  SettlementStatus,
  User,
} from '../shared/types.ts';
import {
  SplitValidationError,
  computeExpenseSplits,
  computeGroupLedger,
  formatRupees,
} from '../shared/splitEngine.ts';
import { seedDemoStore } from './demoSeed.ts';
import {
  AVATAR_COLORS,
  AuthError,
  ConflictError,
  NotFoundError,
  buildInitialGroupMembers,
  generateGroupCode,
  hashPassword,
  verifyPassword,
  type SplitSmartStore,
  type StoreSnapshot,
  type StoredSession,
  type StoredUser,
} from './store.ts';

function stripMongoId<T extends Document>(doc: T | null): T | null {
  if (!doc) return null;
  const copy = { ...doc };
  delete (copy as Record<string, unknown>)._id;
  return copy;
}

export class MongoSplitSmartDB implements SplitSmartStore {
  readonly backend = 'mongodb' as const;
  private readonly client: MongoClient;
  readonly mongoDb: Db;

  private readonly users: Collection<StoredUser>;
  private readonly sessions: Collection<StoredSession>;
  private readonly groups: Collection<Group>;
  private readonly members: Collection<Member>;
  private readonly expenses: Collection<Expense>;
  private readonly settlements: Collection<Settlement>;
  private readonly activityLogs: Collection<ActivityLogEntry>;

  private constructor(client: MongoClient, mongoDb: Db) {
    this.client = client;
    this.mongoDb = mongoDb;
    this.users = mongoDb.collection<StoredUser>('users');
    this.sessions = mongoDb.collection<StoredSession>('sessions');
    this.groups = mongoDb.collection<Group>('groups');
    this.members = mongoDb.collection<Member>('members');
    this.expenses = mongoDb.collection<Expense>('expenses');
    this.settlements = mongoDb.collection<Settlement>('settlements');
    this.activityLogs = mongoDb.collection<ActivityLogEntry>('activity_logs');
  }

  /**
   * Connects to MongoDB Atlas (or self-hosted MongoDB), creates indexes, and
   * automatically migrates any existing SQLite data if MongoDB starts empty.
   */
  static async connect(
    uri: string,
    options?: {
      dbName?: string;
      migrationSnapshot?: StoreSnapshot | null;
      skipSeed?: boolean;
      serverSelectionTimeoutMS?: number;
    }
  ): Promise<MongoSplitSmartDB> {
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: options?.serverSelectionTimeoutMS ?? 10000,
      maxPoolSize: 10,
      maxIdleTimeMS: 45000,
    });
    await client.connect();
    const dbName = options?.dbName?.trim() || 'splitsmart';
    const mongoDb = client.db(dbName);
    await mongoDb.command({ ping: 1 });

    const store = new MongoSplitSmartDB(client, mongoDb);
    await store.ensureIndexes();
    await store.migrateFromSqliteOrSeed(options?.migrationSnapshot, options?.skipSeed);
    return store;
  }

  async close(): Promise<void> {
    await this.client.close();
  }

  private async ensureIndexes(): Promise<void> {
    await Promise.all([
      this.users.createIndex({ id: 1 }, { unique: true }),
      this.users.createIndex({ email: 1 }, { unique: true }),
      this.sessions.createIndex({ token: 1 }, { unique: true }),
      this.sessions.createIndex({ userId: 1 }),
      this.groups.createIndex({ id: 1 }, { unique: true }),
      this.groups.createIndex({ groupCode: 1 }, { unique: true }),
      this.groups.createIndex({ createdByUserId: 1 }),
      this.members.createIndex({ id: 1 }, { unique: true }),
      this.members.createIndex({ groupId: 1, createdAt: 1 }),
      this.members.createIndex({ userId: 1 }),
      this.expenses.createIndex({ id: 1 }, { unique: true }),
      this.expenses.createIndex({ groupId: 1, date: -1, createdAt: -1 }),
      this.settlements.createIndex({ id: 1 }, { unique: true }),
      this.settlements.createIndex({ groupId: 1, date: -1, createdAt: -1 }),
      this.activityLogs.createIndex({ id: 1 }, { unique: true }),
      this.activityLogs.createIndex({ groupId: 1, createdAt: -1 }),
    ]);
  }

  private async migrateFromSqliteOrSeed(
    migrationSnapshot?: StoreSnapshot | null,
    skipSeed?: boolean
  ): Promise<void> {
    const [existingUsers, existingGroups] = await Promise.all([
      this.users.countDocuments(),
      this.groups.countDocuments(),
    ]);
    if (existingUsers > 0 || existingGroups > 0) return;

    if (
      migrationSnapshot &&
      (migrationSnapshot.users.length > 0 || migrationSnapshot.groups.length > 0)
    ) {
      if (migrationSnapshot.users.length > 0) {
        await this.users.insertMany(
          migrationSnapshot.users.map((u) => ({ ...u, email: u.email.toLowerCase() }))
        );
      }
      if (migrationSnapshot.sessions.length > 0) {
        await this.sessions.insertMany(migrationSnapshot.sessions);
      }
      if (migrationSnapshot.groups.length > 0) {
        await this.groups.insertMany(migrationSnapshot.groups);
      }
      if (migrationSnapshot.members.length > 0) {
        await this.members.insertMany(migrationSnapshot.members);
      }
      if (migrationSnapshot.expenses.length > 0) {
        await this.expenses.insertMany(migrationSnapshot.expenses);
      }
      if (migrationSnapshot.settlements.length > 0) {
        await this.settlements.insertMany(migrationSnapshot.settlements);
      }
      if (migrationSnapshot.activityLogs.length > 0) {
        await this.activityLogs.insertMany(migrationSnapshot.activityLogs);
      }
      console.log(
        `[mongodb] Migrated ${migrationSnapshot.users.length} user(s) and ${migrationSnapshot.groups.length} group(s) from SQLite`
      );
      return;
    }

    if (!skipSeed) {
      await this.seedDemoData();
      console.log('[mongodb] Seeded initial demo accounts & groups');
    }
  }

  private async generateUniqueGroupCode(): Promise<string> {
    let code = generateGroupCode();
    while (await this.groups.findOne({ groupCode: code }, { projection: { _id: 1 } })) {
      code = generateGroupCode();
    }
    return code;
  }

  private async logActivity(
    groupId: string,
    action: string,
    actorName: string,
    detail: string
  ): Promise<void> {
    await this.activityLogs.insertOne({
      id: randomUUID(),
      groupId,
      action,
      actorName,
      detail,
      createdAt: new Date().toISOString(),
    });
  }

  private toPublicUser(u: StoredUser): User {
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      upiId: u.upiId ?? '',
      qrImage: u.qrImage ?? '',
      createdAt: u.createdAt,
    };
  }

  async signup(input: {
    name: string;
    email: string;
    password: string;
    upiId?: string;
    qrImage?: string;
  }): Promise<{ user: User; token: string }> {
    const name = input.name?.trim();
    const email = input.email?.trim().toLowerCase();
    const password = input.password ?? '';
    if (!name) throw new SplitValidationError('Name is required.');
    if (!email || !email.includes('@')) {
      throw new SplitValidationError('Valid email address is required.');
    }
    if (password.length < 4) {
      throw new SplitValidationError('Password must be at least 4 characters.');
    }

    const existing = await this.users.findOne({ email }, { projection: { id: 1 } });
    if (existing) {
      throw new ConflictError('An account with this email already exists. Please sign in.');
    }

    const stored: StoredUser = {
      id: randomUUID(),
      name,
      email,
      passwordHash: hashPassword(password),
      upiId: input.upiId?.trim() ?? '',
      qrImage: input.qrImage?.trim() ?? '',
      createdAt: new Date().toISOString(),
    };
    await this.users.insertOne(stored);
    const token = await this.createSession(stored.id);
    return { user: this.toPublicUser(stored), token };
  }

  async login(input: { email: string; password: string }): Promise<{ user: User; token: string }> {
    const email = input.email?.trim().toLowerCase();
    const password = input.password ?? '';
    if (!email || !password) {
      throw new AuthError('Email and password are required.');
    }

    const row = await this.users.findOne({ email });
    if (!row || !verifyPassword(password, row.passwordHash)) {
      throw new AuthError('Invalid email or password.');
    }

    const token = await this.createSession(row.id);
    return { user: this.toPublicUser(row), token };
  }

  private async createSession(userId: string): Promise<string> {
    const token = randomBytes(32).toString('hex');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await this.sessions.insertOne({ token, userId, expiresAt, createdAt: now });
    return token;
  }

  async getUserById(userId: string): Promise<User | null> {
    const row = await this.users.findOne({ id: userId });
    return row ? this.toPublicUser(row) : null;
  }

  async getUserByToken(token?: string | null): Promise<User | null> {
    if (!token) return null;
    const session = await this.sessions.findOne({ token });
    if (!session) return null;
    if (session.expiresAt < new Date().toISOString()) {
      await this.sessions.deleteOne({ token });
      return null;
    }
    return this.getUserById(session.userId);
  }

  async logout(token?: string | null): Promise<void> {
    if (!token) return;
    await this.sessions.deleteOne({ token });
  }

  async updateUserProfile(
    userId: string,
    input: { name?: string; upiId?: string; qrImage?: string }
  ): Promise<User> {
    const existing = await this.getUserById(userId);
    if (!existing) throw new NotFoundError('User account not found.');

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw new SplitValidationError('Name cannot be empty.');
    const nextUpi = input.upiId !== undefined ? input.upiId.trim() : existing.upiId;
    const nextQr = input.qrImage !== undefined ? input.qrImage.trim() : existing.qrImage;

    await this.users.updateOne(
      { id: userId },
      { $set: { name: nextName, upiId: nextUpi, qrImage: nextQr } }
    );
    await this.members.updateMany(
      { userId },
      { $set: { name: nextName, upiId: nextUpi, qrImage: nextQr } }
    );

    const updated = await this.getUserById(userId);
    if (!updated) throw new NotFoundError('User account not found.');
    return updated;
  }

  async seedDemoData(): Promise<GroupDetail> {
    const ensureDemoUser = async (name: string, email: string, upiId: string): Promise<User> => {
      const normalized = email.toLowerCase();
      const existing = await this.users.findOne({ email: normalized });
      if (existing) return this.toPublicUser(existing);

      const stored: StoredUser = {
        id: randomUUID(),
        name,
        email: normalized,
        passwordHash: hashPassword('demo1234'),
        upiId,
        qrImage: '',
        createdAt: new Date().toISOString(),
      };
      await this.users.insertOne(stored);
      return this.toPublicUser(stored);
    };

    return seedDemoStore(this, ensureDemoUser);
  }

  async listGroups(userId?: string | null): Promise<GroupSummary[]> {
    if (!userId) return [];

    const memberGroupIds = await this.members.distinct('groupId', { userId });
    const groups = await this.groups
      .find(
        { $or: [{ createdByUserId: userId }, { id: { $in: memberGroupIds } }] },
        { projection: { _id: 0 } }
      )
      .sort({ createdAt: -1 })
      .toArray();

    if (groups.length === 0) return [];
    const groupIds = groups.map((g) => g.id);

    const [memberCounts, expenseAgg, pendingSettleCounts] = await Promise.all([
      this.members
        .aggregate<{ _id: string; count: number }>([
          { $match: { groupId: { $in: groupIds } } },
          { $group: { _id: '$groupId', count: { $sum: 1 } } },
        ])
        .toArray(),
      this.expenses
        .aggregate<{ _id: string; count: number; totalSpentPaise: number }>([
          { $match: { groupId: { $in: groupIds } } },
          {
            $group: {
              _id: '$groupId',
              count: { $sum: 1 },
              totalSpentPaise: { $sum: '$amountPaise' },
            },
          },
        ])
        .toArray(),
      this.settlements
        .aggregate<{ _id: string; count: number }>([
          { $match: { groupId: { $in: groupIds }, status: 'pending' } },
          { $group: { _id: '$groupId', count: { $sum: 1 } } },
        ])
        .toArray(),
    ]);

    const memberCountMap = new Map(memberCounts.map((r) => [r._id, r.count]));
    const expenseAggMap = new Map(expenseAgg.map((r) => [r._id, r]));
    const pendingMap = new Map(pendingSettleCounts.map((r) => [r._id, r.count]));

    return groups.map((g) => {
      const expStats = expenseAggMap.get(g.id);
      return {
        ...g,
        currency: 'INR',
        budgetPaise: g.budgetPaise ?? null,
        groupMode: g.groupMode === 'pool' ? 'pool' : 'standard',
        leaderMemberId: g.leaderMemberId ?? null,
        createdByUserId: g.createdByUserId ?? null,
        memberCount: memberCountMap.get(g.id) ?? 0,
        expenseCount: expStats?.count ?? 0,
        totalSpentPaise: expStats?.totalSpentPaise ?? 0,
        pendingVerifications: pendingMap.get(g.id) ?? 0,
      };
    });
  }

  async assertUserCanAccessGroup(groupId: string, user: User | null): Promise<void> {
    if (!user) throw new AuthError('Please sign in first.');

    const group = await this.groups.findOne(
      { id: groupId },
      { projection: { id: 1, createdByUserId: 1 } }
    );
    if (!group) throw new NotFoundError('Group not found.');
    if (group.createdByUserId === user.id) return;

    const member = await this.members.findOne(
      { groupId, userId: user.id },
      { projection: { id: 1 } }
    );
    if (!member) {
      throw new AuthError('Sign in as a group member or join with the Group ID first.');
    }
  }

  async getGroupDetailByCode(code: string): Promise<GroupDetail> {
    const trimmed = code.trim();
    const normalized = trimmed.toUpperCase();
    if (!normalized) throw new SplitValidationError('Group ID is required.');

    const group = await this.groups.findOne(
      { $or: [{ groupCode: normalized }, { id: trimmed }, { id: normalized }] },
      { projection: { _id: 0, id: 1 } }
    );
    if (!group) throw new NotFoundError(`No group found with ID "${normalized}".`);
    return this.getGroupDetail(group.id);
  }

  async joinGroupByCode(
    code: string,
    memberName?: string,
    upiId?: string,
    user?: User | null
  ): Promise<{ detail: GroupDetail; member: Member | null; added: boolean }> {
    if (!user) {
      throw new AuthError('Please sign in first to join a group.');
    }
    const detail = await this.getGroupDetailByCode(code);
    const effectiveName = (memberName?.trim() || user.name?.trim() || '').trim();
    if (!effectiveName) {
      return { detail, member: null, added: false };
    }

    const linked = detail.members.find((m) => m.userId === user.id);
    if (linked) {
      return { detail, member: linked, added: false };
    }

    const existing = detail.members.find(
      (m) => m.name.toLowerCase() === effectiveName.toLowerCase()
    );
    if (existing) {
      if (!existing.userId) {
        await this.members.updateOne(
          { id: existing.id, groupId: detail.group.id },
          {
            $set: {
              userId: user.id,
              upiId: existing.upiId || user.upiId || '',
              qrImage: existing.qrImage || user.qrImage || '',
            },
          }
        );
        const refreshed = await this.getGroupDetail(detail.group.id);
        return {
          detail: refreshed,
          member: refreshed.members.find((m) => m.id === existing.id) ?? existing,
          added: false,
        };
      }
      return { detail, member: existing, added: false };
    }

    const member = await this.addMember(detail.group.id, {
      name: effectiveName,
      upiId: upiId?.trim() || user.upiId || '',
      qrImage: user.qrImage || '',
      userId: user.id,
    });
    return {
      detail: await this.getGroupDetail(detail.group.id),
      member,
      added: true,
    };
  }

  async getGroupDetail(groupId: string): Promise<GroupDetail> {
    const rawGroup = stripMongoId(
      await this.groups.findOne({ id: groupId }, { projection: { _id: 0 } })
    );
    if (!rawGroup) throw new NotFoundError('Group not found.');

    const group: Group = {
      ...rawGroup,
      currency: 'INR',
      budgetPaise: rawGroup.budgetPaise ?? null,
      groupMode: rawGroup.groupMode === 'pool' ? 'pool' : 'standard',
      leaderMemberId: rawGroup.leaderMemberId ?? null,
      createdByUserId: rawGroup.createdByUserId ?? null,
    };

    const [members, expenses, settlements, activityLogs] = await Promise.all([
      this.members.find({ groupId }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).toArray(),
      this.expenses
        .find({ groupId }, { projection: { _id: 0 } })
        .sort({ date: -1, createdAt: -1 })
        .toArray(),
      this.settlements
        .find({ groupId }, { projection: { _id: 0 } })
        .sort({ date: -1, createdAt: -1 })
        .toArray(),
      this.activityLogs
        .find({ groupId }, { projection: { _id: 0 } })
        .sort({ createdAt: -1 })
        .limit(60)
        .toArray(),
    ]);

    const normalizedMembers: Member[] = members.map((m) => ({
      ...m,
      userId: m.userId ?? null,
      upiId: m.upiId ?? '',
      qrImage: m.qrImage ?? '',
    }));

    const normalizedExpenses: Expense[] = expenses.map((e) => ({
      ...e,
      qrImage: e.qrImage ?? '',
      billImage: e.billImage ?? '',
      items: e.items ?? null,
      taxPaise: e.taxPaise ?? 0,
      tipPaise: e.tipPaise ?? 0,
      discountPaise: e.discountPaise ?? 0,
      recurrence: (e.recurrence as Recurrence) ?? 'none',
      splits: e.splits ?? [],
    }));

    const normalizedSettlements: Settlement[] = settlements.map((s) => ({
      ...s,
      proofImage: s.proofImage ?? '',
      status: (s.status as SettlementStatus) ?? 'verified',
      verifiedByMemberId: s.verifiedByMemberId ?? null,
      verifiedAt: s.verifiedAt ?? null,
      rejectionReason: s.rejectionReason ?? '',
    }));

    const ledger = computeGroupLedger(normalizedMembers, normalizedExpenses, normalizedSettlements, {
      groupMode: group.groupMode,
      budgetPaise: group.budgetPaise,
      leaderMemberId: group.leaderMemberId,
    });

    return {
      group,
      members: normalizedMembers,
      expenses: normalizedExpenses,
      settlements: normalizedSettlements,
      activityLogs,
      ledger,
    };
  }

  async createGroup(
    input: {
      name: string;
      emoji?: string;
      budgetPaise?: number | null;
      groupMode?: GroupMode;
      members?: Array<{ name: string; upiId?: string; qrImage?: string; userId?: string | null }>;
    },
    creatorUser?: User | null
  ): Promise<GroupDetail> {
    if (!creatorUser) {
      throw new AuthError('Please sign in first to create a group.');
    }
    const name = input.name?.trim();
    if (!name) throw new SplitValidationError('Group name is required.');

    const emoji = input.emoji?.trim() || '💸';
    const budgetPaise =
      input.budgetPaise && Number.isFinite(input.budgetPaise) && input.budgetPaise > 0
        ? Math.round(input.budgetPaise)
        : null;
    const groupMode: GroupMode = input.groupMode === 'pool' ? 'pool' : 'standard';
    if (groupMode === 'pool' && (!budgetPaise || budgetPaise <= 0)) {
      throw new SplitValidationError('Pooled budget trip requires a budget greater than ₹0.');
    }

    const groupId = randomUUID();
    const groupCode = await this.generateUniqueGroupCode();
    const now = new Date().toISOString();
    const rawMembers = buildInitialGroupMembers(input.members, creatorUser);

    let leaderMemberId: string | null = null;
    const memberDocs: Member[] = [];
    rawMembers.forEach((m, idx) => {
      const mName = m.name.trim();
      if (!mName) return;
      const memberId = randomUUID();
      if (!leaderMemberId && (m.userId === creatorUser.id || idx === 0)) {
        leaderMemberId = memberId;
      }
      memberDocs.push({
        id: memberId,
        groupId,
        userId: m.userId ?? null,
        name: mName,
        upiId: m.upiId?.trim() ?? '',
        qrImage: m.qrImage?.trim() ?? '',
        avatarColor: AVATAR_COLORS[idx % AVATAR_COLORS.length],
        createdAt: new Date(Date.now() + idx).toISOString(),
      });
    });

    await this.groups.insertOne({
      id: groupId,
      groupCode,
      name,
      emoji,
      currency: 'INR',
      budgetPaise,
      groupMode,
      leaderMemberId,
      createdByUserId: creatorUser.id,
      createdAt: now,
    });

    if (memberDocs.length > 0) {
      await this.members.insertMany(memberDocs);
    }

    await this.logActivity(
      groupId,
      'group_created',
      creatorUser.name ?? 'System',
      groupMode === 'pool'
        ? `Planned pool trip "${name}" (${groupCode}) started with ${formatRupees(budgetPaise ?? 0)} balance`
        : `Group "${name}" (${groupCode}) created`
    );

    return this.getGroupDetail(groupId);
  }

  async updateGroup(
    groupId: string,
    input: {
      name?: string;
      emoji?: string;
      budgetPaise?: number | null;
      groupMode?: GroupMode;
      leaderMemberId?: string | null;
    }
  ): Promise<Group> {
    const detail = await this.getGroupDetail(groupId);
    const existing = detail.group;
    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw new SplitValidationError('Group name is required.');
    const nextEmoji = input.emoji !== undefined ? input.emoji.trim() || '💸' : existing.emoji;
    const nextBudget =
      input.budgetPaise === undefined
        ? existing.budgetPaise
        : input.budgetPaise && input.budgetPaise > 0
        ? Math.round(input.budgetPaise)
        : null;
    const nextMode: GroupMode =
      input.groupMode !== undefined
        ? input.groupMode === 'pool'
          ? 'pool'
          : 'standard'
        : existing.groupMode;
    const nextLeaderId =
      input.leaderMemberId !== undefined
        ? input.leaderMemberId
        : existing.leaderMemberId ?? detail.members[0]?.id ?? null;

    if (nextMode === 'pool' && (!nextBudget || nextBudget <= 0)) {
      throw new SplitValidationError('Pooled budget trip requires a budget greater than ₹0.');
    }

    await this.groups.updateOne(
      { id: groupId },
      {
        $set: {
          name: nextName,
          emoji: nextEmoji,
          budgetPaise: nextBudget,
          groupMode: nextMode,
          leaderMemberId: nextLeaderId,
        },
      }
    );

    await this.logActivity(
      groupId,
      'budget_updated',
      'Group',
      nextMode === 'pool'
        ? `Updated pool balance target to ${formatRupees(nextBudget ?? 0)}`
        : nextBudget
        ? `Updated budget target to ${formatRupees(nextBudget)}`
        : 'Cleared group budget target'
    );

    return (await this.getGroupDetail(groupId)).group;
  }

  async deleteGroup(groupId: string): Promise<void> {
    const res = await this.groups.deleteOne({ id: groupId });
    if (res.deletedCount === 0) throw new NotFoundError('Group not found.');
    await Promise.all([
      this.members.deleteMany({ groupId }),
      this.expenses.deleteMany({ groupId }),
      this.settlements.deleteMany({ groupId }),
      this.activityLogs.deleteMany({ groupId }),
    ]);
  }

  async addMember(
    groupId: string,
    input: { name: string; upiId?: string; qrImage?: string; userId?: string | null }
  ): Promise<Member> {
    const group = await this.groups.findOne({ id: groupId }, { projection: { id: 1 } });
    if (!group) throw new NotFoundError('Group not found.');

    const name = input.name?.trim();
    if (!name) throw new SplitValidationError('Member name is required.');

    const existingCount = await this.members.countDocuments({ groupId });
    const member: Member = {
      id: randomUUID(),
      groupId,
      userId: input.userId ?? null,
      name,
      upiId: input.upiId?.trim() ?? '',
      qrImage: input.qrImage?.trim() ?? '',
      avatarColor: AVATAR_COLORS[existingCount % AVATAR_COLORS.length],
      createdAt: new Date().toISOString(),
    };

    await this.members.insertOne(member);
    await this.logActivity(groupId, 'member_joined', name, `${name} joined the group`);
    return member;
  }

  async updateMember(
    groupId: string,
    memberId: string,
    input: { name?: string; upiId?: string; qrImage?: string }
  ): Promise<Member> {
    const existing = stripMongoId(
      await this.members.findOne({ id: memberId, groupId }, { projection: { _id: 0 } })
    );
    if (!existing) throw new NotFoundError('Member not found in group.');

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw new SplitValidationError('Member name is required.');
    const nextUpi = input.upiId !== undefined ? input.upiId.trim() : existing.upiId;
    const nextQr = input.qrImage !== undefined ? input.qrImage.trim() : existing.qrImage;

    await this.members.updateOne(
      { id: memberId, groupId },
      { $set: { name: nextName, upiId: nextUpi, qrImage: nextQr } }
    );

    await this.logActivity(
      groupId,
      'member_updated',
      nextName,
      input.qrImage ? 'Uploaded payment QR screenshot' : 'Updated payment details'
    );

    return {
      ...existing,
      userId: existing.userId ?? null,
      name: nextName,
      upiId: nextUpi,
      qrImage: nextQr,
    };
  }

  async removeMember(groupId: string, memberId: string): Promise<void> {
    const member = await this.members.findOne(
      { id: memberId, groupId },
      { projection: { id: 1, name: 1 } }
    );
    if (!member) throw new NotFoundError('Member not found in group.');

    const [expenseRefs, settlementRefs] = await Promise.all([
      this.expenses.countDocuments({
        groupId,
        $or: [{ paidByMemberId: memberId }, { 'splits.memberId': memberId }],
      }),
      this.settlements.countDocuments({
        groupId,
        $or: [{ fromMemberId: memberId }, { toMemberId: memberId }],
      }),
    ]);

    if (expenseRefs > 0 || settlementRefs > 0) {
      throw new ConflictError(
        'Cannot remove a member who is part of existing expenses or settlements.'
      );
    }

    await this.members.deleteOne({ id: memberId, groupId });
    await this.logActivity(groupId, 'member_removed', member.name, `${member.name} left the group`);
  }

  private async getGroupMemberIds(groupId: string): Promise<Set<string>> {
    const rows = await this.members
      .find({ groupId }, { projection: { id: 1 } })
      .toArray();
    return new Set(rows.map((r) => r.id));
  }

  private async getMemberName(memberId: string): Promise<string> {
    const row = await this.members.findOne({ id: memberId }, { projection: { name: 1 } });
    return row?.name ?? 'Member';
  }

  async createExpense(groupId: string, payload: ExpensePayload): Promise<Expense> {
    const group = await this.groups.findOne({ id: groupId }, { projection: { id: 1 } });
    if (!group) throw new NotFoundError('Group not found.');

    const memberIds = await this.getGroupMemberIds(groupId);
    const computed = computeExpenseSplits(payload, memberIds);

    const expenseId = randomUUID();
    const now = new Date().toISOString();
    const date = payload.date?.trim() || now.slice(0, 10);
    const notes = payload.notes?.trim() ?? '';
    const qrImage = payload.qrImage?.trim() ?? '';
    const billImage = payload.billImage?.trim() ?? '';
    const recurrence: Recurrence = payload.recurrence ?? 'none';

    const expense: Expense = {
      id: expenseId,
      groupId,
      title: payload.title.trim(),
      category: payload.category || 'other',
      amountPaise: computed.amountPaise,
      paidByMemberId: payload.paidByMemberId,
      splitMode: payload.splitMode,
      date,
      notes,
      qrImage,
      billImage,
      items: computed.items ?? null,
      taxPaise: computed.taxPaise,
      tipPaise: computed.tipPaise,
      discountPaise: computed.discountPaise,
      recurrence,
      createdAt: now,
      splits: computed.splits.map((s) => ({
        id: randomUUID(),
        expenseId,
        memberId: s.memberId,
        amountPaise: s.amountPaise,
        percentBps: s.percentBps,
        shares: s.shares,
      })),
    };

    await this.expenses.insertOne(expense);
    if (qrImage) {
      await this.members.updateOne({ id: payload.paidByMemberId }, { $set: { qrImage } });
    }

    const payerName = await this.getMemberName(payload.paidByMemberId);
    await this.logActivity(
      groupId,
      payload.splitMode === 'bill' ? 'bill_scanned' : 'expense_added',
      payerName,
      `Added "${payload.title.trim()}" (${formatRupees(computed.amountPaise)})`
    );

    return expense;
  }

  async updateExpense(
    groupId: string,
    expenseId: string,
    payload: ExpensePayload
  ): Promise<Expense> {
    const existing = stripMongoId(
      await this.expenses.findOne({ id: expenseId, groupId }, { projection: { _id: 0 } })
    );
    if (!existing) throw new NotFoundError('Expense not found.');

    const memberIds = await this.getGroupMemberIds(groupId);
    const computed = computeExpenseSplits(payload, memberIds);
    const date = payload.date?.trim() || new Date().toISOString().slice(0, 10);
    const notes = payload.notes?.trim() ?? '';
    const qrImage =
      payload.qrImage !== undefined ? payload.qrImage.trim() : existing.qrImage ?? '';
    const billImage =
      payload.billImage !== undefined ? payload.billImage.trim() : existing.billImage ?? '';
    const recurrence: Recurrence = payload.recurrence ?? 'none';

    const updated: Expense = {
      ...existing,
      title: payload.title.trim(),
      category: payload.category || 'other',
      amountPaise: computed.amountPaise,
      paidByMemberId: payload.paidByMemberId,
      splitMode: payload.splitMode,
      date,
      notes,
      qrImage,
      billImage,
      items: computed.items ?? null,
      taxPaise: computed.taxPaise,
      tipPaise: computed.tipPaise,
      discountPaise: computed.discountPaise,
      recurrence,
      splits: computed.splits.map((s) => ({
        id: randomUUID(),
        expenseId,
        memberId: s.memberId,
        amountPaise: s.amountPaise,
        percentBps: s.percentBps,
        shares: s.shares,
      })),
    };

    await this.expenses.replaceOne({ id: expenseId, groupId }, updated);
    if (payload.qrImage) {
      await this.members.updateOne({ id: payload.paidByMemberId }, { $set: { qrImage } });
    }

    const payerName = await this.getMemberName(payload.paidByMemberId);
    await this.logActivity(
      groupId,
      'expense_updated',
      payerName,
      `Updated "${payload.title.trim()}" (${formatRupees(computed.amountPaise)})`
    );

    return updated;
  }

  async repeatExpense(groupId: string, expenseId: string): Promise<Expense> {
    const source = stripMongoId(
      await this.expenses.findOne({ id: expenseId, groupId }, { projection: { _id: 0 } })
    );
    if (!source) throw new NotFoundError('Expense not found.');

    return this.createExpense(groupId, {
      title: source.title,
      category: source.category,
      amountPaise: source.amountPaise,
      paidByMemberId: source.paidByMemberId,
      splitMode: source.splitMode,
      date: new Date().toISOString().slice(0, 10),
      notes: source.notes,
      qrImage: source.qrImage,
      billImage: source.billImage,
      items: source.items ?? undefined,
      taxPaise: source.taxPaise,
      tipPaise: source.tipPaise,
      discountPaise: source.discountPaise,
      recurrence: source.recurrence,
      participants: source.splits.map((s) => ({
        memberId: s.memberId,
        exactPaise: s.amountPaise,
        percent: s.percentBps !== null ? s.percentBps / 100 : undefined,
        shares: s.shares ?? undefined,
      })),
    });
  }

  async deleteExpense(groupId: string, expenseId: string): Promise<void> {
    const existing = await this.expenses.findOne(
      { id: expenseId, groupId },
      { projection: { title: 1, amountPaise: 1, paidByMemberId: 1 } }
    );
    if (!existing) throw new NotFoundError('Expense not found.');

    await this.expenses.deleteOne({ id: expenseId, groupId });
    await this.logActivity(
      groupId,
      'expense_deleted',
      await this.getMemberName(existing.paidByMemberId),
      `Deleted "${existing.title}" (${formatRupees(existing.amountPaise)})`
    );
  }

  async createSettlement(
    groupId: string,
    input: {
      fromMemberId: string;
      toMemberId: string;
      amountPaise: number;
      method?: string;
      note?: string;
      proofImage?: string;
      status?: SettlementStatus;
      date?: string;
    }
  ): Promise<Settlement> {
    const group = await this.groups.findOne({ id: groupId }, { projection: { id: 1 } });
    if (!group) throw new NotFoundError('Group not found.');

    const memberIds = await this.getGroupMemberIds(groupId);
    if (!memberIds.has(input.fromMemberId) || !memberIds.has(input.toMemberId)) {
      throw new SplitValidationError('Both settlement members must belong to this group.');
    }
    if (input.fromMemberId === input.toMemberId) {
      throw new SplitValidationError('Payer and recipient must be different.');
    }
    const amountPaise = Math.round(input.amountPaise);
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      throw new SplitValidationError('Settlement amount must be greater than ₹0.');
    }

    const now = new Date().toISOString();
    const proofImage = input.proofImage?.trim() ?? '';
    const status: SettlementStatus = input.status ?? (proofImage ? 'pending' : 'verified');
    const method = input.method?.trim() || 'UPI';

    const settlement: Settlement = {
      id: randomUUID(),
      groupId,
      fromMemberId: input.fromMemberId,
      toMemberId: input.toMemberId,
      amountPaise,
      method,
      note: input.note?.trim() ?? '',
      proofImage,
      status,
      verifiedByMemberId: status === 'verified' ? input.toMemberId : null,
      verifiedAt: status === 'verified' ? now : null,
      rejectionReason: '',
      date: input.date?.trim() || now.slice(0, 10),
      createdAt: now,
    };

    await this.settlements.insertOne(settlement);

    const [fromName, toName] = await Promise.all([
      this.getMemberName(input.fromMemberId),
      this.getMemberName(input.toMemberId),
    ]);
    await this.logActivity(
      groupId,
      status === 'pending' ? 'payment_proof_uploaded' : 'settlement_recorded',
      fromName,
      status === 'pending'
        ? `Uploaded ${formatRupees(amountPaise)} payment screenshot to ${toName} (pending verification)`
        : `Paid ${toName} ${formatRupees(amountPaise)} via ${method}`
    );

    return settlement;
  }

  async verifySettlement(
    groupId: string,
    settlementId: string,
    verifierUser?: User | null
  ): Promise<Settlement> {
    const existing = stripMongoId(
      await this.settlements.findOne({ id: settlementId, groupId }, { projection: { _id: 0 } })
    );
    if (!existing) throw new NotFoundError('Payment record not found.');

    const toMember = await this.members.findOne(
      { id: existing.toMemberId, groupId },
      { projection: { id: 1, name: 1, userId: 1 } }
    );
    if (verifierUser && toMember?.userId && toMember.userId !== verifierUser.id) {
      throw new AuthError(`Only ${toMember.name} can verify this payment screenshot.`);
    }

    const now = new Date().toISOString();
    const updated: Settlement = {
      ...existing,
      status: 'verified',
      verifiedByMemberId: existing.toMemberId,
      verifiedAt: now,
      rejectionReason: '',
    };
    await this.settlements.replaceOne({ id: settlementId, groupId }, updated);

    const [fromName, toName] = await Promise.all([
      this.getMemberName(existing.fromMemberId),
      this.getMemberName(existing.toMemberId),
    ]);
    await this.logActivity(
      groupId,
      'payment_verified',
      toName,
      `Verified ${fromName}'s ${formatRupees(existing.amountPaise)} payment screenshot`
    );

    return updated;
  }

  async rejectSettlement(
    groupId: string,
    settlementId: string,
    reason?: string,
    verifierUser?: User | null
  ): Promise<Settlement> {
    const existing = stripMongoId(
      await this.settlements.findOne({ id: settlementId, groupId }, { projection: { _id: 0 } })
    );
    if (!existing) throw new NotFoundError('Payment record not found.');

    const toMember = await this.members.findOne(
      { id: existing.toMemberId, groupId },
      { projection: { id: 1, name: 1, userId: 1 } }
    );
    if (verifierUser && toMember?.userId && toMember.userId !== verifierUser.id) {
      throw new AuthError(`Only ${toMember.name} can reject this payment screenshot.`);
    }

    const cleanReason = reason?.trim() || 'Screenshot did not match';
    const updated: Settlement = {
      ...existing,
      status: 'rejected',
      rejectionReason: cleanReason,
    };
    await this.settlements.replaceOne({ id: settlementId, groupId }, updated);

    const [fromName, toName] = await Promise.all([
      this.getMemberName(existing.fromMemberId),
      this.getMemberName(existing.toMemberId),
    ]);
    await this.logActivity(
      groupId,
      'payment_rejected',
      toName,
      `Rejected ${fromName}'s ${formatRupees(existing.amountPaise)} proof (${cleanReason})`
    );

    return updated;
  }

  async deleteSettlement(groupId: string, settlementId: string): Promise<void> {
    const existing = await this.settlements.findOne(
      { id: settlementId, groupId },
      { projection: { fromMemberId: 1, toMemberId: 1, amountPaise: 1 } }
    );
    if (!existing) throw new NotFoundError('Settlement not found.');

    await this.settlements.deleteOne({ id: settlementId, groupId });
    const [fromName, toName] = await Promise.all([
      this.getMemberName(existing.fromMemberId),
      this.getMemberName(existing.toMemberId),
    ]);
    await this.logActivity(
      groupId,
      'settlement_deleted',
      fromName,
      `Removed ${formatRupees(existing.amountPaise)} payment to ${toName}`
    );
  }

  async resetDemoData(userId: string): Promise<{ groups: GroupSummary[]; activeGroup: GroupDetail }> {
    await Promise.all([
      this.groups.deleteMany({}),
      this.members.deleteMany({}),
      this.expenses.deleteMany({}),
      this.settlements.deleteMany({}),
      this.activityLogs.deleteMany({}),
    ]);
    const activeGroup = await this.seedDemoData();
    return { groups: await this.listGroups(userId), activeGroup };
  }
}
