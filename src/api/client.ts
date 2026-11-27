import type {
  Expense,
  ExpensePayload,
  Group,
  GroupDetail,
  GroupMode,
  GroupSummary,
  Member,
  OcrBillResult,
  Settlement,
  SettlementStatus,
  TripPlanRequest,
  TripPlanResponse,
  User,
} from '../../shared/types.ts';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`
    );
  }
  return data as T;
}

export const api = {
  // Auth
  getMe: () => request<{ user: User | null }>('/api/auth/me'),

  signup: (payload: {
    name: string;
    email: string;
    password: string;
    upiId?: string;
    qrImage?: string;
  }) =>
    request<{ user: User; token: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ user: User; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),

  updateProfile: (payload: { name?: string; upiId?: string; qrImage?: string }) =>
    request<{ user: User }>('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Groups & Members
  listGroups: () => request<{ groups: GroupSummary[] }>('/api/groups'),

  getGroup: (groupId: string) => request<GroupDetail>(`/api/groups/${groupId}`),

  getGroupByCode: (code: string) =>
    request<GroupDetail>(`/api/groups/code/${encodeURIComponent(code.trim())}`),

  joinGroup: (payload: { code: string; memberName?: string; upiId?: string }) =>
    request<{ detail: GroupDetail; member: Member | null; added: boolean }>(
      '/api/groups/join',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  createGroup: (payload: {
    name: string;
    emoji?: string;
    budgetPaise?: number | null;
    groupMode?: GroupMode;
    members: Array<{ name: string; upiId?: string }>;
  }) =>
    request<GroupDetail>('/api/groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateGroup: (
    groupId: string,
    payload: {
      name?: string;
      emoji?: string;
      budgetPaise?: number | null;
      groupMode?: GroupMode;
      leaderMemberId?: string | null;
    }
  ) =>
    request<{ group: Group }>(`/api/groups/${groupId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteGroup: (groupId: string) =>
    request<void>(`/api/groups/${groupId}`, { method: 'DELETE' }),

  addMember: (groupId: string, payload: { name: string; upiId?: string; qrImage?: string }) =>
    request<{ member: Member }>(`/api/groups/${groupId}/members`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMember: (
    groupId: string,
    memberId: string,
    payload: { name?: string; upiId?: string; qrImage?: string }
  ) =>
    request<{ member: Member }>(`/api/groups/${groupId}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  removeMember: (groupId: string, memberId: string) =>
    request<void>(`/api/groups/${groupId}/members/${memberId}`, {
      method: 'DELETE',
    }),

  // Expenses
  createExpense: (groupId: string, payload: ExpensePayload) =>
    request<{ expense: Expense }>(`/api/groups/${groupId}/expenses`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateExpense: (groupId: string, expenseId: string, payload: ExpensePayload) =>
    request<{ expense: Expense }>(`/api/groups/${groupId}/expenses/${expenseId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  repeatExpense: (groupId: string, expenseId: string) =>
    request<{ expense: Expense }>(
      `/api/groups/${groupId}/expenses/${expenseId}/repeat`,
      { method: 'POST' }
    ),

  deleteExpense: (groupId: string, expenseId: string) =>
    request<void>(`/api/groups/${groupId}/expenses/${expenseId}`, {
      method: 'DELETE',
    }),

  // Settlements & Proof Verification
  createSettlement: (
    groupId: string,
    payload: {
      fromMemberId: string;
      toMemberId: string;
      amountPaise: number;
      method: string;
      note?: string;
      proofImage?: string;
      status?: SettlementStatus;
      date: string;
    }
  ) =>
    request<{ settlement: Settlement }>(`/api/groups/${groupId}/settlements`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifySettlement: (groupId: string, settlementId: string) =>
    request<{ settlement: Settlement }>(
      `/api/groups/${groupId}/settlements/${settlementId}/verify`,
      { method: 'POST' }
    ),

  rejectSettlement: (groupId: string, settlementId: string, reason?: string) =>
    request<{ settlement: Settlement }>(
      `/api/groups/${groupId}/settlements/${settlementId}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    ),

  deleteSettlement: (groupId: string, settlementId: string) =>
    request<void>(`/api/groups/${groupId}/settlements/${settlementId}`, {
      method: 'DELETE',
    }),

  scanBillOcr: (imageBase64: string) =>
    request<OcrBillResult>('/api/ocr', {
      method: 'POST',
      body: JSON.stringify({ imageBase64 }),
    }),

  planTrip: (payload: TripPlanRequest) =>
    request<TripPlanResponse>('/api/ai/trip-plan', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export function subscribeGroupEvents(
  groupId: string,
  onUpdate: () => void,
  onStatusChange?: (connected: boolean) => void
): () => void {
  const source = new EventSource(`/api/groups/${groupId}/events`);
  source.addEventListener('connected', () => onStatusChange?.(true));
  source.addEventListener('update', () => onUpdate());
  source.onerror = () => onStatusChange?.(false);
  return () => {
    source.close();
    onStatusChange?.(false);
  };
}
