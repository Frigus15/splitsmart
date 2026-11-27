import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type {
  ActivityLogEntry,
  Expense,
  ExpensePayload,
  Group,
  GroupDetail,
  GroupMode,
  GroupSummary,
  Member,
  Settlement,
  SettlementStatus,
  User,
} from '../shared/types.ts';

export type MaybePromise<T> = T | Promise<T>;

export const AVATAR_COLORS = [
  '#0d9488',
  '#ea580c',
  '#4f46e5',
  '#db2777',
  '#0284c7',
  '#65a30d',
  '#9333ea',
  '#d97706',
];

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthError';
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return timingSafeEqual(keyBuf, derived);
}

export function generateGroupCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `SS-${suffix}`;
}

/** Normalizes initial member list so the signed-in creator appears first as Pool Leader. */
export function buildInitialGroupMembers(
  membersInput: Array<{ name: string; upiId?: string; qrImage?: string; userId?: string | null }> | undefined,
  creatorUser: User
): Array<{ name: string; upiId?: string; qrImage?: string; userId?: string | null }> {
  const rawMembers = [...(membersInput ?? [])];
  const existingCreatorIdx = rawMembers.findIndex(
    (m) => m.name.trim().toLowerCase() === creatorUser.name.toLowerCase()
  );
  if (existingCreatorIdx < 0) {
    rawMembers.unshift({
      name: creatorUser.name,
      upiId: creatorUser.upiId,
      qrImage: creatorUser.qrImage,
      userId: creatorUser.id,
    });
  } else {
    const mergedCreator = {
      ...rawMembers[existingCreatorIdx],
      userId: creatorUser.id,
      upiId: rawMembers[existingCreatorIdx].upiId || creatorUser.upiId,
      qrImage: rawMembers[existingCreatorIdx].qrImage || creatorUser.qrImage,
    };
    rawMembers.splice(existingCreatorIdx, 1);
    rawMembers.unshift(mergedCreator);
  }
  return rawMembers;
}

export interface StoredUser extends User {
  passwordHash: string;
}

export interface StoredSession {
  token: string;
  userId: string;
  expiresAt: string;
  createdAt: string;
}

export interface StoreSnapshot {
  users: StoredUser[];
  sessions: StoredSession[];
  groups: Group[];
  members: Member[];
  expenses: Expense[];
  settlements: Settlement[];
  activityLogs: ActivityLogEntry[];
}

export interface SplitSmartStore {
  readonly backend: 'sqlite' | 'mongodb';
  close(): MaybePromise<void>;

  signup(input: {
    name: string;
    email: string;
    password: string;
    upiId?: string;
    qrImage?: string;
  }): MaybePromise<{ user: User; token: string }>;

  login(input: { email: string; password: string }): MaybePromise<{ user: User; token: string }>;
  logout(token?: string | null): MaybePromise<void>;
  getUserById(userId: string): MaybePromise<User | null>;
  getUserByToken(token?: string | null): MaybePromise<User | null>;
  updateUserProfile(
    userId: string,
    input: { name?: string; upiId?: string; qrImage?: string }
  ): MaybePromise<User>;

  listGroups(userId?: string | null): MaybePromise<GroupSummary[]>;
  assertUserCanAccessGroup(groupId: string, user: User | null): MaybePromise<void>;
  getGroupDetailByCode(code: string): MaybePromise<GroupDetail>;
  joinGroupByCode(
    code: string,
    memberName?: string,
    upiId?: string,
    user?: User | null
  ): MaybePromise<{ detail: GroupDetail; member: Member | null; added: boolean }>;

  createGroup(
    input: {
      name: string;
      emoji?: string;
      budgetPaise?: number | null;
      groupMode?: GroupMode;
      members?: Array<{ name: string; upiId?: string; qrImage?: string; userId?: string | null }>;
    },
    creatorUser?: User | null
  ): MaybePromise<GroupDetail>;

  getGroupDetail(groupId: string): MaybePromise<GroupDetail>;
  updateGroup(
    groupId: string,
    input: {
      name?: string;
      emoji?: string;
      budgetPaise?: number | null;
      groupMode?: GroupMode;
      leaderMemberId?: string | null;
    }
  ): MaybePromise<Group>;
  deleteGroup(groupId: string): MaybePromise<void>;

  addMember(
    groupId: string,
    input: { name: string; upiId?: string; qrImage?: string; userId?: string | null }
  ): MaybePromise<Member>;
  updateMember(
    groupId: string,
    memberId: string,
    input: { name?: string; upiId?: string; qrImage?: string }
  ): MaybePromise<Member>;
  removeMember(groupId: string, memberId: string): MaybePromise<void>;

  createExpense(groupId: string, payload: ExpensePayload): MaybePromise<Expense>;
  updateExpense(groupId: string, expenseId: string, payload: ExpensePayload): MaybePromise<Expense>;
  repeatExpense(groupId: string, expenseId: string): MaybePromise<Expense>;
  deleteExpense(groupId: string, expenseId: string): MaybePromise<void>;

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
  ): MaybePromise<Settlement>;
  verifySettlement(
    groupId: string,
    settlementId: string,
    verifierUser?: User | null
  ): MaybePromise<Settlement>;
  rejectSettlement(
    groupId: string,
    settlementId: string,
    reason?: string,
    verifierUser?: User | null
  ): MaybePromise<Settlement>;
  deleteSettlement(groupId: string, settlementId: string): MaybePromise<void>;

  resetDemoData(userId: string): MaybePromise<{ groups: GroupSummary[]; activeGroup: GroupDetail }>;
}
