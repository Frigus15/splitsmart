import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ActivityLogEntry,
  BillItem,
  Expense,
  ExpenseCategory,
  ExpensePayload,
  Group,
  GroupDetail,
  GroupMode,
  GroupSummary,
  Member,
  Recurrence,
  Settlement,
  SettlementStatus,
  SplitMode,
  User,
} from '../shared/types.ts';
import {
  SplitValidationError,
  computeExpenseSplits,
  computeGroupLedger,
  formatRupees,
} from '../shared/splitEngine.ts';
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

export { AVATAR_COLORS, AuthError, ConflictError, NotFoundError };

export class SplitSmartDB implements SplitSmartStore {
  readonly backend = 'sqlite' as const;
  readonly db: DatabaseSync;

  constructor(dbPath?: string, options?: { skipSeed?: boolean }) {
    const resolvedPath =
      dbPath ??
      process.env.SPLITSMART_DB_PATH ??
      path.join(process.cwd(), 'data', 'splitsmart.db');

    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }

    this.db = new DatabaseSync(resolvedPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (resolvedPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.migrate();
    if (!options?.skipSeed) {
      this.seedIfEmpty();
    }
  }

  close(): void {
    this.db.close();
  }

  private hasColumn(tableName: string, columnName: string): boolean {
    const cols = this.db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{
      name: string;
    }>;
    return cols.some((c) => c.name === columnName);
  }

  private generateUniqueGroupCode(): string {
    let code = generateGroupCode();
    while (
      this.db
        .prepare('SELECT id FROM groups WHERE UPPER(group_code) = UPPER(?)')
        .get(code)
    ) {
      code = generateGroupCode();
    }
    return code;
  }

  private logActivity(
    groupId: string,
    action: string,
    actorName: string,
    detail: string
  ): void {
    this.db
      .prepare(
        `INSERT INTO activity_logs (id, group_id, action, actor_name, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(randomUUID(), groupId, action, actorName, detail, new Date().toISOString());
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        upi_id TEXT NOT NULL DEFAULT '',
        qr_image TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS groups (
        id TEXT PRIMARY KEY,
        group_code TEXT,
        name TEXT NOT NULL,
        emoji TEXT NOT NULL DEFAULT '💸',
        currency TEXT NOT NULL DEFAULT 'INR',
        budget_paise INTEGER,
        group_mode TEXT NOT NULL DEFAULT 'standard',
        leader_member_id TEXT,
        created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS members (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        upi_id TEXT NOT NULL DEFAULT '',
        qr_image TEXT NOT NULL DEFAULT '',
        avatar_color TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS expenses (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        amount_paise INTEGER NOT NULL,
        paid_by_member_id TEXT NOT NULL REFERENCES members(id),
        split_mode TEXT NOT NULL,
        date TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        qr_image TEXT NOT NULL DEFAULT '',
        bill_image TEXT NOT NULL DEFAULT '',
        items_json TEXT,
        tax_paise INTEGER NOT NULL DEFAULT 0,
        tip_paise INTEGER NOT NULL DEFAULT 0,
        discount_paise INTEGER NOT NULL DEFAULT 0,
        recurrence TEXT NOT NULL DEFAULT 'none',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS expense_splits (
        id TEXT PRIMARY KEY,
        expense_id TEXT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
        member_id TEXT NOT NULL REFERENCES members(id),
        amount_paise INTEGER NOT NULL,
        percent_bps INTEGER,
        shares REAL
      );

      CREATE TABLE IF NOT EXISTS settlements (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        from_member_id TEXT NOT NULL REFERENCES members(id),
        to_member_id TEXT NOT NULL REFERENCES members(id),
        amount_paise INTEGER NOT NULL,
        method TEXT NOT NULL DEFAULT 'UPI',
        note TEXT NOT NULL DEFAULT '',
        proof_image TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'verified',
        verified_by_member_id TEXT REFERENCES members(id),
        verified_at TEXT,
        rejection_reason TEXT NOT NULL DEFAULT '',
        date TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activity_logs (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        action TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        detail TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    const alterCols: Array<[string, string, string]> = [
      ['groups', 'group_code', 'ALTER TABLE groups ADD COLUMN group_code TEXT;'],
      ['groups', 'budget_paise', 'ALTER TABLE groups ADD COLUMN budget_paise INTEGER;'],
      ['groups', 'group_mode', "ALTER TABLE groups ADD COLUMN group_mode TEXT NOT NULL DEFAULT 'standard';"],
      ['groups', 'leader_member_id', 'ALTER TABLE groups ADD COLUMN leader_member_id TEXT;'],
      ['groups', 'created_by_user_id', 'ALTER TABLE groups ADD COLUMN created_by_user_id TEXT;'],
      ['members', 'user_id', 'ALTER TABLE members ADD COLUMN user_id TEXT;'],
      ['members', 'upi_id', "ALTER TABLE members ADD COLUMN upi_id TEXT NOT NULL DEFAULT '';"],
      ['members', 'qr_image', "ALTER TABLE members ADD COLUMN qr_image TEXT NOT NULL DEFAULT '';"],
      ['expenses', 'qr_image', "ALTER TABLE expenses ADD COLUMN qr_image TEXT NOT NULL DEFAULT '';"],
      ['expenses', 'bill_image', "ALTER TABLE expenses ADD COLUMN bill_image TEXT NOT NULL DEFAULT '';"],
      ['expenses', 'items_json', 'ALTER TABLE expenses ADD COLUMN items_json TEXT;'],
      ['expenses', 'tax_paise', 'ALTER TABLE expenses ADD COLUMN tax_paise INTEGER NOT NULL DEFAULT 0;'],
      ['expenses', 'tip_paise', 'ALTER TABLE expenses ADD COLUMN tip_paise INTEGER NOT NULL DEFAULT 0;'],
      ['expenses', 'discount_paise', 'ALTER TABLE expenses ADD COLUMN discount_paise INTEGER NOT NULL DEFAULT 0;'],
      ['expenses', 'recurrence', "ALTER TABLE expenses ADD COLUMN recurrence TEXT NOT NULL DEFAULT 'none';"],
      ['expense_splits', 'shares', 'ALTER TABLE expense_splits ADD COLUMN shares REAL;'],
      ['settlements', 'proof_image', "ALTER TABLE settlements ADD COLUMN proof_image TEXT NOT NULL DEFAULT '';"],
      ['settlements', 'status', "ALTER TABLE settlements ADD COLUMN status TEXT NOT NULL DEFAULT 'verified';"],
      ['settlements', 'verified_by_member_id', 'ALTER TABLE settlements ADD COLUMN verified_by_member_id TEXT;'],
      ['settlements', 'verified_at', 'ALTER TABLE settlements ADD COLUMN verified_at TEXT;'],
      ['settlements', 'rejection_reason', "ALTER TABLE settlements ADD COLUMN rejection_reason TEXT NOT NULL DEFAULT '';"],
    ];

    for (const [table, col, sql] of alterCols) {
      if (!this.hasColumn(table, col)) {
        this.db.exec(sql);
      }
    }

    const missingCodeRows = this.db
      .prepare("SELECT id FROM groups WHERE group_code IS NULL OR group_code = ''")
      .all() as Array<{ id: string }>;
    for (const row of missingCodeRows) {
      const code = this.generateUniqueGroupCode();
      this.db.prepare('UPDATE groups SET group_code = ? WHERE id = ?').run(code, row.id);
    }

    this.db.exec(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_group_code ON groups(group_code);'
    );
  }

  private seedIfEmpty(): void {
    const row = this.db.prepare('SELECT COUNT(*) as cnt FROM groups').get() as {
      cnt: number;
    };
    if (row.cnt > 0) return;
    this.seedDemoData();
  }

  private mapUserRow(r: {
    id: string;
    name: string;
    email: string;
    upi_id: string;
    qr_image: string;
    created_at: string;
  }): User {
    return {
      id: r.id,
      name: r.name,
      email: r.email,
      upiId: r.upi_id ?? '',
      qrImage: r.qr_image ?? '',
      createdAt: r.created_at,
    };
  }

  signup(input: {
    name: string;
    email: string;
    password: string;
    upiId?: string;
    qrImage?: string;
  }): { user: User; token: string } {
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

    const existing = this.db
      .prepare('SELECT id FROM users WHERE LOWER(email) = ?')
      .get(email);
    if (existing) {
      throw new ConflictError('An account with this email already exists. Please sign in.');
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);
    const upiId = input.upiId?.trim() ?? '';
    const qrImage = input.qrImage?.trim() ?? '';

    this.db
      .prepare(
        `INSERT INTO users (id, name, email, password_hash, upi_id, qr_image, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, name, email, passwordHash, upiId, qrImage, now);

    const token = this.createSession(id);
    const user = this.getUserById(id)!;
    return { user, token };
  }

  login(input: { email: string; password: string }): { user: User; token: string } {
    const email = input.email?.trim().toLowerCase();
    const password = input.password ?? '';
    if (!email || !password) {
      throw new AuthError('Email and password are required.');
    }

    const row = this.db
      .prepare('SELECT * FROM users WHERE LOWER(email) = ?')
      .get(email) as
      | {
          id: string;
          name: string;
          email: string;
          password_hash: string;
          upi_id: string;
          qr_image: string;
          created_at: string;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new AuthError('Invalid email or password.');
    }

    const token = this.createSession(row.id);
    return { user: this.mapUserRow(row), token };
  }

  private createSession(userId: string): string {
    const token = randomBytes(32).toString('hex');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    this.db
      .prepare(
        'INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(token, userId, expiresAt, now);
    return token;
  }

  getUserById(userId: string): User | null {
    const row = this.db
      .prepare('SELECT id, name, email, upi_id, qr_image, created_at FROM users WHERE id = ?')
      .get(userId) as
      | {
          id: string;
          name: string;
          email: string;
          upi_id: string;
          qr_image: string;
          created_at: string;
        }
      | undefined;
    return row ? this.mapUserRow(row) : null;
  }

  getUserByToken(token?: string | null): User | null {
    if (!token) return null;
    const row = this.db
      .prepare(
        `SELECT u.id, u.name, u.email, u.upi_id, u.qr_image, u.created_at, s.expires_at
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(token) as
      | {
          id: string;
          name: string;
          email: string;
          upi_id: string;
          qr_image: string;
          created_at: string;
          expires_at: string;
        }
      | undefined;

    if (!row) return null;
    if (row.expires_at < new Date().toISOString()) {
      this.db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return null;
    }
    return this.mapUserRow(row);
  }

  logout(token?: string | null): void {
    if (!token) return;
    this.db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }

  updateUserProfile(
    userId: string,
    input: { name?: string; upiId?: string; qrImage?: string }
  ): User {
    const existing = this.getUserById(userId);
    if (!existing) throw new NotFoundError('User account not found.');

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw new SplitValidationError('Name cannot be empty.');
    const nextUpi = input.upiId !== undefined ? input.upiId.trim() : existing.upiId;
    const nextQr = input.qrImage !== undefined ? input.qrImage.trim() : existing.qrImage;

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare('UPDATE users SET name = ?, upi_id = ?, qr_image = ? WHERE id = ?')
        .run(nextName, nextUpi, nextQr, userId);

      // Sync updated UPI ID and QR screenshot to every group membership for this user
      this.db
        .prepare('UPDATE members SET name = ?, upi_id = ?, qr_image = ? WHERE user_id = ?')
        .run(nextName, nextUpi, nextQr, userId);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return this.getUserById(userId)!;
  }

  seedDemoData(): GroupDetail {
    // Seed demo accounts so judges can test multi-user sign-in + payment verification
    const ensureDemoUser = (name: string, email: string, upiId: string): string => {
      const existing = this.db
        .prepare('SELECT id FROM users WHERE LOWER(email) = ?')
        .get(email) as { id: string } | undefined;
      if (existing) return existing.id;
      const uid = randomUUID();
      this.db
        .prepare(
          'INSERT INTO users (id, name, email, password_hash, upi_id, qr_image, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run(uid, name, email, hashPassword('demo1234'), upiId, '', new Date().toISOString());
      return uid;
    };

    const aaravUid = ensureDemoUser('Aarav', 'aarav@splitsmart.in', 'aarav@okicici');
    const diyaUid = ensureDemoUser('Diya', 'diya@splitsmart.in', 'diya@okaxis');
    const rohanUid = ensureDemoUser('Rohan', 'rohan@splitsmart.in', 'rohan@ybl');
    const meeraUid = ensureDemoUser('Meera', 'meera@splitsmart.in', 'meera@oksbi');

    const flat = this.createGroup(
      {
        name: 'Flat 302 Bills',
        emoji: '🏠',
        budgetPaise: 1000000,
        members: [
          { name: 'Rohan', upiId: 'rohan@ybl', userId: rohanUid },
          { name: 'Vikram', upiId: 'vikram@okicici' },
          { name: 'Neha', upiId: 'neha@okaxis' },
        ],
      },
      this.getUserById(rohanUid)!
    );
    const [rohan2, vikram, neha] = flat.members;

    this.createExpense(flat.group.id, {
      title: 'WiFi & Electricity Bill',
      category: 'utilities',
      amountPaise: 360000,
      paidByMemberId: vikram.id,
      splitMode: 'equal',
      recurrence: 'monthly',
      date: '2026-11-20',
      participants: [
        { memberId: rohan2.id },
        { memberId: vikram.id },
        { memberId: neha.id },
      ],
    });

    this.createExpense(flat.group.id, {
      title: 'BigBasket Groceries',
      category: 'groceries',
      amountPaise: 245000,
      paidByMemberId: neha.id,
      splitMode: 'exact',
      date: '2026-11-23',
      participants: [
        { memberId: rohan2.id, exactPaise: 85000 },
        { memberId: vikram.id, exactPaise: 80000 },
        { memberId: neha.id, exactPaise: 80000 },
      ],
    });

    const goa = this.createGroup(
      {
        name: 'Goa Hackathon Trip',
        emoji: '🌴',
        budgetPaise: 2500000,
        members: [
          { name: 'Aarav', upiId: 'aarav@okicici', userId: aaravUid },
          { name: 'Diya', upiId: 'diya@okaxis', userId: diyaUid },
          { name: 'Rohan', upiId: 'rohan@ybl', userId: rohanUid },
          { name: 'Meera', upiId: 'meera@oksbi', userId: meeraUid },
        ],
      },
      this.getUserById(aaravUid)!
    );
    const [aarav, diya, rohan, meera] = goa.members;

    this.createExpense(goa.group.id, {
      title: 'North Goa Villa Stay (2 Nights)',
      category: 'stay',
      amountPaise: 1200000,
      paidByMemberId: aarav.id,
      splitMode: 'shares',
      date: '2026-11-21',
      notes: 'Aarav & Meera shared the sea-view suite (1.5x shares)',
      participants: [
        { memberId: aarav.id, shares: 1.5 },
        { memberId: diya.id, shares: 1 },
        { memberId: rohan.id, shares: 1 },
        { memberId: meera.id, shares: 1.5 },
      ],
    });

    this.createExpense(goa.group.id, {
      title: 'Beach Shack Dinner',
      category: 'food',
      amountPaise: 420000,
      paidByMemberId: diya.id,
      splitMode: 'bill',
      date: '2026-11-22',
      taxPaise: 20000,
      tipPaise: 20000,
      items: [
        {
          id: 'demo-1',
          name: 'Grilled Prawns & Calamari',
          qty: 2,
          amountPaise: 180000,
          memberIds: [aarav.id, diya.id, rohan.id],
        },
        {
          id: 'demo-2',
          name: 'Veg Xacuti & Rice Bowl',
          qty: 1,
          amountPaise: 80000,
          memberIds: [meera.id],
        },
        {
          id: 'demo-3',
          name: 'Mocktails & Desserts',
          qty: 4,
          amountPaise: 120000,
          memberIds: [aarav.id, diya.id, rohan.id, meera.id],
        },
      ],
      participants: [],
    });

    this.createExpense(goa.group.id, {
      title: 'Scooter Rentals & Fuel',
      category: 'travel',
      amountPaise: 240000,
      paidByMemberId: rohan.id,
      splitMode: 'equal',
      date: '2026-11-23',
      participants: [
        { memberId: aarav.id },
        { memberId: diya.id },
        { memberId: rohan.id },
        { memberId: meera.id },
      ],
    });

    this.createExpense(goa.group.id, {
      title: 'Midnight Coffee & Snacks',
      category: 'food',
      amountPaise: 96000,
      paidByMemberId: diya.id,
      splitMode: 'equal',
      date: '2026-11-24',
      participants: [
        { memberId: aarav.id },
        { memberId: diya.id },
        { memberId: rohan.id },
      ],
    });

    this.createSettlement(goa.group.id, {
      fromMemberId: meera.id,
      toMemberId: aarav.id,
      amountPaise: 150000,
      method: 'UPI',
      note: 'Partial villa share',
      date: '2026-11-25',
      status: 'verified',
    });

    return this.getGroupDetail(goa.group.id);
  }

  listGroups(userId?: string | null): GroupSummary[] {
    if (!userId) {
      return [];
    }

    const query = `
      SELECT
        g.*,
        (SELECT COUNT(*) FROM members m WHERE m.group_id = g.id) AS member_count,
        (SELECT COUNT(*) FROM expenses e WHERE e.group_id = g.id) AS expense_count,
        (SELECT COALESCE(SUM(e.amount_paise), 0) FROM expenses e WHERE e.group_id = g.id) AS total_spent_paise,
        (SELECT COUNT(*) FROM settlements s WHERE s.group_id = g.id AND s.status = 'pending') AS pending_verifications
      FROM groups g
      WHERE g.created_by_user_id = ?
         OR EXISTS (SELECT 1 FROM members m WHERE m.group_id = g.id AND m.user_id = ?)
      ORDER BY g.created_at DESC, g.rowid DESC
    `;

    const stmt = this.db.prepare(query);
    const rows = stmt.all(userId, userId) as Array<{
      id: string;
      group_code: string;
      name: string;
      emoji: string;
      currency: 'INR';
      budget_paise: number | null;
      group_mode: GroupMode;
      leader_member_id: string | null;
      created_by_user_id: string | null;
      created_at: string;
      member_count: number;
      expense_count: number;
      total_spent_paise: number;
      pending_verifications: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      groupCode: r.group_code,
      name: r.name,
      emoji: r.emoji,
      currency: 'INR',
      budgetPaise: r.budget_paise ?? null,
      groupMode: r.group_mode === 'pool' ? 'pool' : 'standard',
      leaderMemberId: r.leader_member_id ?? null,
      createdByUserId: r.created_by_user_id ?? null,
      createdAt: r.created_at,
      memberCount: r.member_count,
      expenseCount: r.expense_count,
      totalSpentPaise: r.total_spent_paise,
      pendingVerifications: r.pending_verifications ?? 0,
    }));
  }

  assertUserCanAccessGroup(groupId: string, user: User | null): void {
    if (!user) {
      throw new AuthError('Please sign in first.');
    }
    const row = this.db
      .prepare('SELECT id, created_by_user_id FROM groups WHERE id = ?')
      .get(groupId) as { id: string; created_by_user_id: string | null } | undefined;
    if (!row) {
      throw new NotFoundError('Group not found.');
    }
    if (row.created_by_user_id === user.id) return;
    const memberRow = this.db
      .prepare('SELECT id FROM members WHERE group_id = ? AND user_id = ? LIMIT 1')
      .get(groupId, user.id);
    if (!memberRow) {
      throw new AuthError('Sign in as a group member or join with the Group ID first.');
    }
  }

  getGroupDetailByCode(code: string): GroupDetail {
    const normalized = code.trim().toUpperCase();
    if (!normalized) throw new SplitValidationError('Group ID is required.');
    const row = this.db
      .prepare('SELECT id FROM groups WHERE UPPER(group_code) = ? OR UPPER(id) = ?')
      .get(normalized, normalized) as { id: string } | undefined;

    if (!row) throw new NotFoundError(`No group found with ID "${normalized}".`);
    return this.getGroupDetail(row.id);
  }

  joinGroupByCode(
    code: string,
    memberName?: string,
    upiId?: string,
    user?: User | null
  ): { detail: GroupDetail; member: Member | null; added: boolean } {
    if (!user) {
      throw new AuthError('Please sign in first to join a group.');
    }
    const detail = this.getGroupDetailByCode(code);
    const effectiveName = (memberName?.trim() || user?.name?.trim() || '').trim();
    if (!effectiveName) {
      return { detail, member: null, added: false };
    }

    // Check if user is already linked in this group
    if (user) {
      const linked = detail.members.find((m) => m.userId === user.id);
      if (linked) {
        return { detail, member: linked, added: false };
      }
    }

    const existing = detail.members.find(
      (m) => m.name.toLowerCase() === effectiveName.toLowerCase()
    );
    if (existing) {
      if (user && !existing.userId) {
        this.db
          .prepare('UPDATE members SET user_id = ?, upi_id = COALESCE(NULLIF(upi_id, \'\'), ?), qr_image = COALESCE(NULLIF(qr_image, \'\'), ?) WHERE id = ?')
          .run(user.id, user.upiId, user.qrImage, existing.id);
        return {
          detail: this.getGroupDetail(detail.group.id),
          member: this.getGroupDetail(detail.group.id).members.find((m) => m.id === existing.id) ?? existing,
          added: false,
        };
      }
      return { detail, member: existing, added: false };
    }

    const member = this.addMember(detail.group.id, {
      name: effectiveName,
      upiId: upiId?.trim() || user?.upiId || '',
      qrImage: user?.qrImage || '',
      userId: user?.id ?? null,
    });
    return {
      detail: this.getGroupDetail(detail.group.id),
      member,
      added: true,
    };
  }

  getGroupDetail(groupId: string): GroupDetail {
    const gRow = this.db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId) as
      | {
          id: string;
          group_code: string;
          name: string;
          emoji: string;
          currency: 'INR';
          budget_paise: number | null;
          group_mode: GroupMode;
          leader_member_id: string | null;
          created_by_user_id: string | null;
          created_at: string;
        }
      | undefined;

    if (!gRow) throw new NotFoundError('Group not found.');

    const group: Group = {
      id: gRow.id,
      groupCode: gRow.group_code,
      name: gRow.name,
      emoji: gRow.emoji,
      currency: 'INR',
      budgetPaise: gRow.budget_paise ?? null,
      groupMode: gRow.group_mode === 'pool' ? 'pool' : 'standard',
      leaderMemberId: gRow.leader_member_id ?? null,
      createdByUserId: gRow.created_by_user_id ?? null,
      createdAt: gRow.created_at,
    };

    const memberRows = this.db
      .prepare('SELECT * FROM members WHERE group_id = ? ORDER BY created_at ASC')
      .all(groupId) as Array<{
      id: string;
      group_id: string;
      user_id: string | null;
      name: string;
      upi_id: string;
      qr_image: string;
      avatar_color: string;
      created_at: string;
    }>;

    const members: Member[] = memberRows.map((m) => ({
      id: m.id,
      groupId: m.group_id,
      userId: m.user_id ?? null,
      name: m.name,
      upiId: m.upi_id ?? '',
      qrImage: m.qr_image ?? '',
      avatarColor: m.avatar_color,
      createdAt: m.created_at,
    }));

    const expenseRows = this.db
      .prepare('SELECT * FROM expenses WHERE group_id = ? ORDER BY date DESC, created_at DESC')
      .all(groupId) as Array<{
      id: string;
      group_id: string;
      title: string;
      category: ExpenseCategory;
      amount_paise: number;
      paid_by_member_id: string;
      split_mode: SplitMode;
      date: string;
      notes: string;
      qr_image: string;
      bill_image: string;
      items_json: string | null;
      tax_paise: number;
      tip_paise: number;
      discount_paise: number;
      recurrence: Recurrence;
      created_at: string;
    }>;

    const splitRows = this.db
      .prepare(
        `SELECT es.* FROM expense_splits es
         INNER JOIN expenses e ON e.id = es.expense_id
         WHERE e.group_id = ?`
      )
      .all(groupId) as Array<{
      id: string;
      expense_id: string;
      member_id: string;
      amount_paise: number;
      percent_bps: number | null;
      shares: number | null;
    }>;

    const splitsByExpense = new Map<string, Expense['splits']>();
    for (const s of splitRows) {
      const list = splitsByExpense.get(s.expense_id) ?? [];
      list.push({
        id: s.id,
        expenseId: s.expense_id,
        memberId: s.member_id,
        amountPaise: s.amount_paise,
        percentBps: s.percent_bps,
        shares: s.shares ?? null,
      });
      splitsByExpense.set(s.expense_id, list);
    }

    const expenses: Expense[] = expenseRows.map((e) => ({
      id: e.id,
      groupId: e.group_id,
      title: e.title,
      category: e.category,
      amountPaise: e.amount_paise,
      paidByMemberId: e.paid_by_member_id,
      splitMode: e.split_mode,
      date: e.date,
      notes: e.notes,
      qrImage: e.qr_image ?? '',
      billImage: e.bill_image ?? '',
      items: e.items_json ? (JSON.parse(e.items_json) as BillItem[]) : null,
      taxPaise: e.tax_paise ?? 0,
      tipPaise: e.tip_paise ?? 0,
      discountPaise: e.discount_paise ?? 0,
      recurrence: (e.recurrence as Recurrence) ?? 'none',
      createdAt: e.created_at,
      splits: splitsByExpense.get(e.id) ?? [],
    }));

    const settlementRows = this.db
      .prepare('SELECT * FROM settlements WHERE group_id = ? ORDER BY date DESC, created_at DESC')
      .all(groupId) as Array<{
      id: string;
      group_id: string;
      from_member_id: string;
      to_member_id: string;
      amount_paise: number;
      method: string;
      note: string;
      proof_image: string;
      status: SettlementStatus;
      verified_by_member_id: string | null;
      verified_at: string | null;
      rejection_reason: string;
      date: string;
      created_at: string;
    }>;

    const settlements: Settlement[] = settlementRows.map((s) => ({
      id: s.id,
      groupId: s.group_id,
      fromMemberId: s.from_member_id,
      toMemberId: s.to_member_id,
      amountPaise: s.amount_paise,
      method: s.method,
      note: s.note,
      proofImage: s.proof_image ?? '',
      status: (s.status as SettlementStatus) ?? 'verified',
      verifiedByMemberId: s.verified_by_member_id ?? null,
      verifiedAt: s.verified_at ?? null,
      rejectionReason: s.rejection_reason ?? '',
      date: s.date,
      createdAt: s.created_at,
    }));

    const activityRows = this.db
      .prepare('SELECT * FROM activity_logs WHERE group_id = ? ORDER BY created_at DESC LIMIT 60')
      .all(groupId) as Array<{
      id: string;
      group_id: string;
      action: string;
      actor_name: string;
      detail: string;
      created_at: string;
    }>;

    const activityLogs: ActivityLogEntry[] = activityRows.map((a) => ({
      id: a.id,
      groupId: a.group_id,
      action: a.action,
      actorName: a.actor_name,
      detail: a.detail,
      createdAt: a.created_at,
    }));

    const ledger = computeGroupLedger(members, expenses, settlements, {
      groupMode: group.groupMode,
      budgetPaise: group.budgetPaise,
      leaderMemberId: group.leaderMemberId,
    });
    return { group, members, expenses, settlements, activityLogs, ledger };
  }

  createGroup(
    input: {
      name: string;
      emoji?: string;
      budgetPaise?: number | null;
      groupMode?: GroupMode;
      members?: Array<{ name: string; upiId?: string; qrImage?: string; userId?: string | null }>;
    },
    creatorUser?: User | null
  ): GroupDetail {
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
    const groupCode = this.generateUniqueGroupCode();
    const now = new Date().toISOString();

    const insertMemberStmt = this.db.prepare(
      'INSERT INTO members (id, group_id, user_id, name, upi_id, qr_image, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );

    // Ensure signed-in creator is represented in initial members (first so they act as Pool Leader)
    const rawMembers = buildInitialGroupMembers(input.members, creatorUser);

    let leaderMemberId: string | null = null;

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          'INSERT INTO groups (id, group_code, name, emoji, currency, budget_paise, group_mode, leader_member_id, created_by_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          groupId,
          groupCode,
          name,
          emoji,
          'INR',
          budgetPaise,
          groupMode,
          null,
          creatorUser?.id ?? null,
          now
        );

      rawMembers.forEach((m, idx) => {
        const mName = m.name.trim();
        if (!mName) return;
        const memberId = randomUUID();
        if (!leaderMemberId && (m.userId === creatorUser.id || idx === 0)) {
          leaderMemberId = memberId;
        }
        insertMemberStmt.run(
          memberId,
          groupId,
          m.userId ?? null,
          mName,
          m.upiId?.trim() ?? '',
          m.qrImage?.trim() ?? '',
          AVATAR_COLORS[idx % AVATAR_COLORS.length],
          new Date(Date.now() + idx).toISOString()
        );
      });

      if (leaderMemberId) {
        this.db
          .prepare('UPDATE groups SET leader_member_id = ? WHERE id = ?')
          .run(leaderMemberId, groupId);
      }

      this.logActivity(
        groupId,
        'group_created',
        creatorUser?.name ?? 'System',
        groupMode === 'pool'
          ? `Planned pool trip "${name}" (${groupCode}) started with ${formatRupees(budgetPaise ?? 0)} balance`
          : `Group "${name}" (${groupCode}) created`
      );
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return this.getGroupDetail(groupId);
  }

  updateGroup(
    groupId: string,
    input: {
      name?: string;
      emoji?: string;
      budgetPaise?: number | null;
      groupMode?: GroupMode;
      leaderMemberId?: string | null;
    }
  ): Group {
    const detail = this.getGroupDetail(groupId);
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
      input.groupMode !== undefined ? (input.groupMode === 'pool' ? 'pool' : 'standard') : existing.groupMode;
    const nextLeaderId =
      input.leaderMemberId !== undefined
        ? input.leaderMemberId
        : existing.leaderMemberId ?? detail.members[0]?.id ?? null;

    if (nextMode === 'pool' && (!nextBudget || nextBudget <= 0)) {
      throw new SplitValidationError('Pooled budget trip requires a budget greater than ₹0.');
    }

    this.db
      .prepare('UPDATE groups SET name = ?, emoji = ?, budget_paise = ?, group_mode = ?, leader_member_id = ? WHERE id = ?')
      .run(nextName, nextEmoji, nextBudget, nextMode, nextLeaderId, groupId);

    this.logActivity(
      groupId,
      'budget_updated',
      'Group',
      nextMode === 'pool'
        ? `Updated pool balance target to ${formatRupees(nextBudget ?? 0)}`
        : nextBudget
        ? `Updated budget target to ${formatRupees(nextBudget)}`
        : 'Cleared group budget target'
    );

    return this.getGroupDetail(groupId).group;
  }

  deleteGroup(groupId: string): void {
    const res = this.db.prepare('DELETE FROM groups WHERE id = ?').run(groupId);
    if (res.changes === 0) throw new NotFoundError('Group not found.');
  }

  addMember(
    groupId: string,
    input: { name: string; upiId?: string; qrImage?: string; userId?: string | null }
  ): Member {
    const group = this.db.prepare('SELECT id FROM groups WHERE id = ?').get(groupId);
    if (!group) throw new NotFoundError('Group not found.');

    const name = input.name?.trim();
    if (!name) throw new SplitValidationError('Member name is required.');

    const existingCount = (
      this.db
        .prepare('SELECT COUNT(*) as cnt FROM members WHERE group_id = ?')
        .get(groupId) as { cnt: number }
    ).cnt;

    const id = randomUUID();
    const avatarColor = AVATAR_COLORS[existingCount % AVATAR_COLORS.length];
    const createdAt = new Date().toISOString();
    const upiId = input.upiId?.trim() ?? '';
    const qrImage = input.qrImage?.trim() ?? '';
    const userId = input.userId ?? null;

    this.db
      .prepare(
        'INSERT INTO members (id, group_id, user_id, name, upi_id, qr_image, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(id, groupId, userId, name, upiId, qrImage, avatarColor, createdAt);

    this.logActivity(groupId, 'member_joined', name, `${name} joined the group`);
    return { id, groupId, userId, name, upiId, qrImage, avatarColor, createdAt };
  }

  updateMember(
    groupId: string,
    memberId: string,
    input: { name?: string; upiId?: string; qrImage?: string }
  ): Member {
    const existing = this.db
      .prepare('SELECT * FROM members WHERE id = ? AND group_id = ?')
      .get(memberId, groupId) as
      | {
          id: string;
          group_id: string;
          user_id: string | null;
          name: string;
          upi_id: string;
          qr_image: string;
          avatar_color: string;
          created_at: string;
        }
      | undefined;

    if (!existing) throw new NotFoundError('Member not found in group.');

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw new SplitValidationError('Member name is required.');
    const nextUpi = input.upiId !== undefined ? input.upiId.trim() : existing.upi_id;
    const nextQr = input.qrImage !== undefined ? input.qrImage.trim() : existing.qr_image;

    this.db
      .prepare('UPDATE members SET name = ?, upi_id = ?, qr_image = ? WHERE id = ? AND group_id = ?')
      .run(nextName, nextUpi, nextQr, memberId, groupId);

    this.logActivity(
      groupId,
      'member_updated',
      nextName,
      input.qrImage ? 'Uploaded payment QR screenshot' : 'Updated payment details'
    );

    return {
      id: existing.id,
      groupId: existing.group_id,
      userId: existing.user_id ?? null,
      name: nextName,
      upiId: nextUpi,
      qrImage: nextQr,
      avatarColor: existing.avatar_color,
      createdAt: existing.created_at,
    };
  }

  removeMember(groupId: string, memberId: string): void {
    const member = this.db
      .prepare('SELECT id, name FROM members WHERE id = ? AND group_id = ?')
      .get(memberId, groupId) as { id: string; name: string } | undefined;
    if (!member) throw new NotFoundError('Member not found in group.');

    const refs = this.db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM expenses WHERE paid_by_member_id = ?) AS paid_cnt,
          (SELECT COUNT(*) FROM expense_splits WHERE member_id = ?) AS split_cnt,
          (SELECT COUNT(*) FROM settlements WHERE from_member_id = ? OR to_member_id = ?) AS settle_cnt`
      )
      .get(memberId, memberId, memberId, memberId) as {
      paid_cnt: number;
      split_cnt: number;
      settle_cnt: number;
    };

    if (refs.paid_cnt > 0 || refs.split_cnt > 0 || refs.settle_cnt > 0) {
      throw new ConflictError(
        'Cannot remove a member who is part of existing expenses or settlements.'
      );
    }

    this.db.prepare('DELETE FROM members WHERE id = ? AND group_id = ?').run(memberId, groupId);
    this.logActivity(groupId, 'member_removed', member.name, `${member.name} left the group`);
  }

  private getGroupMemberIds(groupId: string): Set<string> {
    const rows = this.db
      .prepare('SELECT id FROM members WHERE group_id = ?')
      .all(groupId) as Array<{ id: string }>;
    return new Set(rows.map((r) => r.id));
  }

  private getMemberName(memberId: string): string {
    const row = this.db
      .prepare('SELECT name FROM members WHERE id = ?')
      .get(memberId) as { name: string } | undefined;
    return row?.name ?? 'Member';
  }

  createExpense(groupId: string, payload: ExpensePayload): Expense {
    const group = this.db.prepare('SELECT id FROM groups WHERE id = ?').get(groupId);
    if (!group) throw new NotFoundError('Group not found.');

    const memberIds = this.getGroupMemberIds(groupId);
    const computed = computeExpenseSplits(payload, memberIds);

    const expenseId = randomUUID();
    const now = new Date().toISOString();
    const date = payload.date?.trim() || now.slice(0, 10);
    const notes = payload.notes?.trim() ?? '';
    const qrImage = payload.qrImage?.trim() ?? '';
    const billImage = payload.billImage?.trim() ?? '';
    const itemsJson = computed.items ? JSON.stringify(computed.items) : null;
    const recurrence: Recurrence = payload.recurrence ?? 'none';

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `INSERT INTO expenses (
            id, group_id, title, category, amount_paise, paid_by_member_id,
            split_mode, date, notes, qr_image, bill_image, items_json, tax_paise, tip_paise, discount_paise, recurrence, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          expenseId,
          groupId,
          payload.title.trim(),
          payload.category || 'other',
          computed.amountPaise,
          payload.paidByMemberId,
          payload.splitMode,
          date,
          notes,
          qrImage,
          billImage,
          itemsJson,
          computed.taxPaise,
          computed.tipPaise,
          computed.discountPaise,
          recurrence,
          now
        );

      // Save uploaded QR screenshot to payer's member profile if provided
      if (qrImage) {
        this.db
          .prepare('UPDATE members SET qr_image = ? WHERE id = ?')
          .run(qrImage, payload.paidByMemberId);
      }

      const insertSplit = this.db.prepare(
        `INSERT INTO expense_splits (id, expense_id, member_id, amount_paise, percent_bps, shares)
         VALUES (?, ?, ?, ?, ?, ?)`
      );

      for (const s of computed.splits) {
        insertSplit.run(
          randomUUID(),
          expenseId,
          s.memberId,
          s.amountPaise,
          s.percentBps,
          s.shares
        );
      }

      const payerName = this.getMemberName(payload.paidByMemberId);
      this.logActivity(
        groupId,
        payload.splitMode === 'bill' ? 'bill_scanned' : 'expense_added',
        payerName,
        `Added "${payload.title.trim()}" (${formatRupees(computed.amountPaise)})`
      );

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const created = this.getGroupDetail(groupId).expenses.find((e) => e.id === expenseId);
    if (!created) throw new Error('Failed to retrieve created expense.');
    return created;
  }

  updateExpense(groupId: string, expenseId: string, payload: ExpensePayload): Expense {
    const existing = this.db
      .prepare('SELECT id, qr_image, bill_image FROM expenses WHERE id = ? AND group_id = ?')
      .get(expenseId, groupId) as { id: string; qr_image: string; bill_image: string } | undefined;
    if (!existing) throw new NotFoundError('Expense not found.');

    const memberIds = this.getGroupMemberIds(groupId);
    const computed = computeExpenseSplits(payload, memberIds);
    const date = payload.date?.trim() || new Date().toISOString().slice(0, 10);
    const notes = payload.notes?.trim() ?? '';
    const qrImage =
      payload.qrImage !== undefined ? payload.qrImage.trim() : existing.qr_image ?? '';
    const billImage =
      payload.billImage !== undefined ? payload.billImage.trim() : existing.bill_image ?? '';
    const itemsJson = computed.items ? JSON.stringify(computed.items) : null;
    const recurrence: Recurrence = payload.recurrence ?? 'none';

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `UPDATE expenses
           SET title = ?, category = ?, amount_paise = ?, paid_by_member_id = ?,
               split_mode = ?, date = ?, notes = ?, qr_image = ?, bill_image = ?, items_json = ?,
               tax_paise = ?, tip_paise = ?, discount_paise = ?, recurrence = ?
           WHERE id = ? AND group_id = ?`
        )
        .run(
          payload.title.trim(),
          payload.category || 'other',
          computed.amountPaise,
          payload.paidByMemberId,
          payload.splitMode,
          date,
          notes,
          qrImage,
          billImage,
          itemsJson,
          computed.taxPaise,
          computed.tipPaise,
          computed.discountPaise,
          recurrence,
          expenseId,
          groupId
        );

      if (payload.qrImage) {
        this.db
          .prepare('UPDATE members SET qr_image = ? WHERE id = ?')
          .run(qrImage, payload.paidByMemberId);
      }

      this.db.prepare('DELETE FROM expense_splits WHERE expense_id = ?').run(expenseId);

      const insertSplit = this.db.prepare(
        `INSERT INTO expense_splits (id, expense_id, member_id, amount_paise, percent_bps, shares)
         VALUES (?, ?, ?, ?, ?, ?)`
      );

      for (const s of computed.splits) {
        insertSplit.run(
          randomUUID(),
          expenseId,
          s.memberId,
          s.amountPaise,
          s.percentBps,
          s.shares
        );
      }

      const payerName = this.getMemberName(payload.paidByMemberId);
      this.logActivity(
        groupId,
        'expense_updated',
        payerName,
        `Updated "${payload.title.trim()}" (${formatRupees(computed.amountPaise)})`
      );

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const updated = this.getGroupDetail(groupId).expenses.find((e) => e.id === expenseId);
    if (!updated) throw new Error('Failed to retrieve updated expense.');
    return updated;
  }

  repeatExpense(groupId: string, expenseId: string): Expense {
    const detail = this.getGroupDetail(groupId);
    const source = detail.expenses.find((e) => e.id === expenseId);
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

  deleteExpense(groupId: string, expenseId: string): void {
    const existing = this.db
      .prepare('SELECT title, amount_paise, paid_by_member_id FROM expenses WHERE id = ? AND group_id = ?')
      .get(expenseId, groupId) as
      | { title: string; amount_paise: number; paid_by_member_id: string }
      | undefined;
    if (!existing) throw new NotFoundError('Expense not found.');

    this.db
      .prepare('DELETE FROM expenses WHERE id = ? AND group_id = ?')
      .run(expenseId, groupId);

    this.logActivity(
      groupId,
      'expense_deleted',
      this.getMemberName(existing.paid_by_member_id),
      `Deleted "${existing.title}" (${formatRupees(existing.amount_paise)})`
    );
  }

  createSettlement(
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
  ): Settlement {
    const group = this.db.prepare('SELECT id FROM groups WHERE id = ?').get(groupId);
    if (!group) throw new NotFoundError('Group not found.');

    const memberIds = this.getGroupMemberIds(groupId);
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

    const id = randomUUID();
    const now = new Date().toISOString();
    const date = input.date?.trim() || now.slice(0, 10);
    const method = input.method?.trim() || 'UPI';
    const note = input.note?.trim() ?? '';
    const proofImage = input.proofImage?.trim() ?? '';
    // Any payment uploaded with a screenshot defaults to pending verification by the payee
    const status: SettlementStatus =
      input.status ?? (proofImage ? 'pending' : 'verified');
    const verifiedAt = status === 'verified' ? now : null;
    const verifiedByMemberId = status === 'verified' ? input.toMemberId : null;

    this.db
      .prepare(
        `INSERT INTO settlements (
          id, group_id, from_member_id, to_member_id, amount_paise, method, note,
          proof_image, status, verified_by_member_id, verified_at, rejection_reason, date, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        groupId,
        input.fromMemberId,
        input.toMemberId,
        amountPaise,
        method,
        note,
        proofImage,
        status,
        verifiedByMemberId,
        verifiedAt,
        '',
        date,
        now
      );

    const fromName = this.getMemberName(input.fromMemberId);
    const toName = this.getMemberName(input.toMemberId);
    this.logActivity(
      groupId,
      status === 'pending' ? 'payment_proof_uploaded' : 'settlement_recorded',
      fromName,
      status === 'pending'
        ? `Uploaded ${formatRupees(amountPaise)} payment screenshot to ${toName} (pending verification)`
        : `Paid ${toName} ${formatRupees(amountPaise)} via ${method}`
    );

    return {
      id,
      groupId,
      fromMemberId: input.fromMemberId,
      toMemberId: input.toMemberId,
      amountPaise,
      method,
      note,
      proofImage,
      status,
      verifiedByMemberId,
      verifiedAt,
      rejectionReason: '',
      date,
      createdAt: now,
    };
  }

  verifySettlement(
    groupId: string,
    settlementId: string,
    verifierUser?: User | null
  ): Settlement {
    const existing = this.getGroupDetail(groupId).settlements.find(
      (s) => s.id === settlementId
    );
    if (!existing) throw new NotFoundError('Payment record not found.');

    const toMember = this.getGroupDetail(groupId).members.find(
      (m) => m.id === existing.toMemberId
    );
    if (
      verifierUser &&
      toMember?.userId &&
      toMember.userId !== verifierUser.id
    ) {
      throw new AuthError(
        `Only ${toMember.name} can verify this payment screenshot.`
      );
    }

    const now = new Date().toISOString();
    this.db
      .prepare(
        "UPDATE settlements SET status = 'verified', verified_by_member_id = ?, verified_at = ?, rejection_reason = '' WHERE id = ? AND group_id = ?"
      )
      .run(existing.toMemberId, now, settlementId, groupId);

    const fromName = this.getMemberName(existing.fromMemberId);
    const toName = this.getMemberName(existing.toMemberId);
    this.logActivity(
      groupId,
      'payment_verified',
      toName,
      `Verified ${fromName}'s ${formatRupees(existing.amountPaise)} payment screenshot`
    );

    return this.getGroupDetail(groupId).settlements.find((s) => s.id === settlementId)!;
  }

  rejectSettlement(
    groupId: string,
    settlementId: string,
    reason?: string,
    verifierUser?: User | null
  ): Settlement {
    const existing = this.getGroupDetail(groupId).settlements.find(
      (s) => s.id === settlementId
    );
    if (!existing) throw new NotFoundError('Payment record not found.');

    const toMember = this.getGroupDetail(groupId).members.find(
      (m) => m.id === existing.toMemberId
    );
    if (
      verifierUser &&
      toMember?.userId &&
      toMember.userId !== verifierUser.id
    ) {
      throw new AuthError(
        `Only ${toMember.name} can reject this payment screenshot.`
      );
    }

    const cleanReason = reason?.trim() || 'Screenshot did not match';
    this.db
      .prepare(
        "UPDATE settlements SET status = 'rejected', rejection_reason = ? WHERE id = ? AND group_id = ?"
      )
      .run(cleanReason, settlementId, groupId);

    const fromName = this.getMemberName(existing.fromMemberId);
    const toName = this.getMemberName(existing.toMemberId);
    this.logActivity(
      groupId,
      'payment_rejected',
      toName,
      `Rejected ${fromName}'s ${formatRupees(existing.amountPaise)} proof (${cleanReason})`
    );

    return this.getGroupDetail(groupId).settlements.find((s) => s.id === settlementId)!;
  }

  deleteSettlement(groupId: string, settlementId: string): void {
    const existing = this.db
      .prepare('SELECT from_member_id, to_member_id, amount_paise FROM settlements WHERE id = ? AND group_id = ?')
      .get(settlementId, groupId) as
      | { from_member_id: string; to_member_id: string; amount_paise: number }
      | undefined;
    if (!existing) throw new NotFoundError('Settlement not found.');

    this.db
      .prepare('DELETE FROM settlements WHERE id = ? AND group_id = ?')
      .run(settlementId, groupId);

    this.logActivity(
      groupId,
      'settlement_deleted',
      this.getMemberName(existing.from_member_id),
      `Removed ${formatRupees(existing.amount_paise)} payment to ${this.getMemberName(existing.to_member_id)}`
    );
  }

  resetDemoData(userId: string): { groups: GroupSummary[]; activeGroup: GroupDetail } {
    this.db.exec('DELETE FROM groups;');
    const activeGroup = this.seedDemoData();
    return { groups: this.listGroups(userId), activeGroup };
  }

  /** Exports all SQLite tables as plain domain objects for one-time migration into MongoDB. */
  exportSnapshot(): StoreSnapshot {
    const userRows = this.db.prepare('SELECT * FROM users').all() as Array<{
      id: string;
      name: string;
      email: string;
      password_hash: string;
      upi_id: string;
      qr_image: string;
      created_at: string;
    }>;
    const users: StoredUser[] = userRows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      passwordHash: u.password_hash,
      upiId: u.upi_id ?? '',
      qrImage: u.qr_image ?? '',
      createdAt: u.created_at,
    }));

    const sessionRows = this.db.prepare('SELECT * FROM sessions').all() as Array<{
      token: string;
      user_id: string;
      expires_at: string;
      created_at: string;
    }>;
    const sessions: StoredSession[] = sessionRows.map((s) => ({
      token: s.token,
      userId: s.user_id,
      expiresAt: s.expires_at,
      createdAt: s.created_at,
    }));

    const groupRows = this.db.prepare('SELECT id FROM groups').all() as Array<{ id: string }>;
    const groups: Group[] = [];
    const members: Member[] = [];
    const expenses: Expense[] = [];
    const settlements: Settlement[] = [];
    const activityLogs: ActivityLogEntry[] = [];

    for (const { id } of groupRows) {
      const detail = this.getGroupDetail(id);
      groups.push(detail.group);
      members.push(...detail.members);
      expenses.push(...detail.expenses);
      settlements.push(...detail.settlements);
      activityLogs.push(...detail.activityLogs);
    }

    return { users, sessions, groups, members, expenses, settlements, activityLogs };
  }
}
