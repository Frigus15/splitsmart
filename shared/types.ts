export type ExpenseCategory =
  | 'food'
  | 'travel'
  | 'stay'
  | 'groceries'
  | 'utilities'
  | 'other';

export type SplitMode = 'equal' | 'exact' | 'percent' | 'shares' | 'bill';

export type Recurrence = 'none' | 'weekly' | 'monthly';

export type SettlementStatus = 'pending' | 'verified' | 'rejected';

export type GroupMode = 'standard' | 'pool';

export const CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; color: string; bg: string }
> = {
  food: { label: 'Food & Dining', color: '#d97706', bg: '#fef3c7' },
  travel: { label: 'Travel & Cabs', color: '#0284c7', bg: '#e0f2fe' },
  stay: { label: 'Stay & Rent', color: '#7c3aed', bg: '#ede9fe' },
  groceries: { label: 'Groceries', color: '#059669', bg: '#d1fae5' },
  utilities: { label: 'Bills & WiFi', color: '#4f46e5', bg: '#e0e7ff' },
  other: { label: 'Other', color: '#475569', bg: '#f1f5f9' },
};

export interface User {
  id: string;
  name: string;
  email: string;
  upiId: string;
  qrImage: string;
  createdAt: string;
}

export interface Group {
  id: string;
  groupCode: string;
  name: string;
  emoji: string;
  currency: 'INR';
  budgetPaise: number | null;
  groupMode: GroupMode;
  leaderMemberId: string | null;
  createdByUserId: string | null;
  createdAt: string;
}

export interface GroupSummary extends Group {
  memberCount: number;
  expenseCount: number;
  totalSpentPaise: number;
  pendingVerifications: number;
}

export interface Member {
  id: string;
  groupId: string;
  userId: string | null;
  name: string;
  upiId: string;
  qrImage: string;
  avatarColor: string;
  createdAt: string;
}

export interface ExpenseSplit {
  id: string;
  expenseId: string;
  memberId: string;
  amountPaise: number;
  percentBps: number | null;
  shares: number | null;
}

export interface BillItem {
  id: string;
  name: string;
  qty: number;
  unitPricePaise?: number;
  amountPaise: number;
  memberIds: string[];
}

export interface Expense {
  id: string;
  groupId: string;
  title: string;
  category: ExpenseCategory;
  amountPaise: number;
  paidByMemberId: string;
  splitMode: SplitMode;
  date: string;
  notes: string;
  qrImage: string;
  billImage: string;
  items: BillItem[] | null;
  taxPaise: number;
  tipPaise: number;
  discountPaise: number;
  recurrence: Recurrence;
  createdAt: string;
  splits: ExpenseSplit[];
}

export interface Settlement {
  id: string;
  groupId: string;
  fromMemberId: string;
  toMemberId: string;
  amountPaise: number;
  method: string;
  note: string;
  proofImage: string;
  status: SettlementStatus;
  verifiedByMemberId: string | null;
  verifiedAt: string | null;
  rejectionReason: string;
  date: string;
  createdAt: string;
}

export interface ActivityLogEntry {
  id: string;
  groupId: string;
  action: string;
  actorName: string;
  detail: string;
  createdAt: string;
}

export interface ParticipantSplitInput {
  memberId: string;
  exactPaise?: number;
  percent?: number;
  shares?: number;
}

export interface ExpensePayload {
  title: string;
  category: ExpenseCategory;
  amountPaise: number;
  paidByMemberId: string;
  splitMode: SplitMode;
  participants: ParticipantSplitInput[];
  items?: BillItem[];
  taxPaise?: number;
  tipPaise?: number;
  discountPaise?: number;
  recurrence?: Recurrence;
  qrImage?: string;
  billImage?: string;
  date: string;
  notes?: string;
}

export interface MemberBalance {
  memberId: string;
  paidPaise: number;
  owedPaise: number;
  settledPaidPaise: number;
  settledReceivedPaise: number;
  netBalancePaise: number;
}

export interface DebtTransfer {
  fromMemberId: string;
  toMemberId: string;
  amountPaise: number;
}

export interface GroupLedger {
  totalSpentPaise: number;
  poolBudgetPaise: number;
  poolRemainingPaise: number;
  totalSettledPaise: number;
  pendingVerificationPaise: number;
  outstandingPaise: number;
  balances: MemberBalance[];
  rawTransfers: DebtTransfer[];
  simplifiedTransfers: DebtTransfer[];
  transfersSaved: number;
  categoryTotals: Array<{ category: ExpenseCategory; amountPaise: number; count: number }>;
  dailyTotals: Array<{ date: string; amountPaise: number }>;
}

export interface GroupDetail {
  group: Group;
  members: Member[];
  expenses: Expense[];
  settlements: Settlement[];
  activityLogs: ActivityLogEntry[];
  ledger: GroupLedger;
}

export interface OcrBillResult {
  rawText: string;
  titleSuggestion: string;
  items: Array<{
    name: string;
    qty: number;
    unitPricePaise: number;
    amountPaise: number;
  }>;
  taxPaise: number;
  tipPaise: number;
  discountPaise: number;
  totalPaise: number;
}

export type TripStyle = 'budget' | 'balanced' | 'comfort' | 'adventure' | 'chill';

export interface TripPlanRequest {
  destination: string;
  budgetPaise: number;
  travellers: number;
  days: number;
  originCity?: string;
  style?: TripStyle;
  notes?: string;
}

export interface TripBudgetCategory {
  category: ExpenseCategory;
  label: string;
  totalPaise: number;
  perPersonPaise: number;
  sharePercent: number;
  tip: string;
}

export interface TripDayPlan {
  day: number;
  title: string;
  activities: Array<{
    time: 'Morning' | 'Afternoon' | 'Evening';
    title: string;
    detail: string;
    estimatedCostPaise: number;
    category: ExpenseCategory;
  }>;
  dayTotalPaise: number;
}

export interface TripPlanResponse {
  source: 'gemini' | 'smart-engine';
  destination: string;
  suggestedEmoji: string;
  summary: string;
  feasibility: 'comfortable' | 'balanced' | 'tight';
  feasibilityNote: string;
  days: number;
  travellers: number;
  totalBudgetPaise: number;
  estimatedTotalPaise: number;
  perPersonPaise: number;
  perPersonPerDayPaise: number;
  recommendedTier: string;
  budgetBreakdown: TripBudgetCategory[];
  itinerary: TripDayPlan[];
  moneySavingTips: string[];
  recommendedDestinations: Array<{
    name: string;
    emoji: string;
    reason: string;
    estimatedTotalPaise: number;
  }>;
}
