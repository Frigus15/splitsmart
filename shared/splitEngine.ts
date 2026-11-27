import type {
  BillItem,
  DebtTransfer,
  Expense,
  ExpenseCategory,
  ExpensePayload,
  GroupLedger,
  Member,
  MemberBalance,
  Settlement,
} from './types.ts';

export class SplitValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SplitValidationError';
  }
}

export function formatRupees(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const rupees = Math.abs(paise) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
  return `${sign}₹${formatted}`;
}

export function formatRupeesInput(paise: number): string {
  const rupees = paise / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}

export function parseRupeesToPaise(raw: string | number): number {
  const cleaned =
    typeof raw === 'number' ? String(raw) : raw.replace(/[^0-9.-]/g, '').trim();
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return NaN;
  return Math.round(parsed * 100);
}

export function buildUpiUri(params: {
  pa: string;
  pn: string;
  amountPaise: number;
  tn?: string;
}): string {
  const amount = (Math.max(100, params.amountPaise) / 100).toFixed(2);
  const query = new URLSearchParams({
    pa: params.pa.trim(),
    pn: params.pn.trim() || 'splitsmart',
    am: amount,
    cu: 'INR',
    tn: (params.tn || 'splitsmart settlement').slice(0, 60),
  });
  return `upi://pay?${query.toString()}`;
}

export interface ComputedSplitResult {
  amountPaise: number;
  taxPaise: number;
  tipPaise: number;
  discountPaise: number;
  items: BillItem[] | null;
  splits: Array<{
    memberId: string;
    amountPaise: number;
    percentBps: number | null;
    shares: number | null;
  }>;
}

function apportionLargestRemainder(
  entries: Array<{ memberId: string; weight: number }>,
  totalPaise: number,
  payerId?: string
): Map<string, number> {
  const result = new Map<string, number>();
  for (const e of entries) result.set(e.memberId, 0);
  if (totalPaise === 0 || entries.length === 0) return result;

  const totalWeight = entries.reduce((sum, e) => sum + e.weight, 0);
  if (totalWeight <= 0) {
    throw new SplitValidationError('Total split weight must be greater than zero.');
  }

  const sign = totalPaise < 0 ? -1 : 1;
  const absTotal = Math.abs(totalPaise);

  const computed = entries.map((entry) => {
    const num = absTotal * entry.weight;
    return {
      memberId: entry.memberId,
      base: Math.floor(num / totalWeight),
      remainder: num % totalWeight,
      isPayer: entry.memberId === payerId ? 1 : 0,
    };
  });

  const allocated = computed.reduce((sum, c) => sum + c.base, 0);
  const leftover = absTotal - allocated;

  computed.sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    if (a.isPayer !== b.isPayer) return a.isPayer - b.isPayer;
    return a.memberId.localeCompare(b.memberId);
  });

  for (let i = 0; i < leftover; i++) {
    computed[i].base += 1;
  }

  for (const c of computed) {
    result.set(c.memberId, (result.get(c.memberId) ?? 0) + c.base * sign);
  }
  return result;
}

export function computeExpenseSplits(
  payload: ExpensePayload,
  validMemberIds: Set<string>
): ComputedSplitResult {
  if (!payload.title || !payload.title.trim()) {
    throw new SplitValidationError('Expense description is required.');
  }
  if (!validMemberIds.has(payload.paidByMemberId)) {
    throw new SplitValidationError('Payer must belong to this group.');
  }

  if (payload.splitMode === 'bill') {
    const items = (payload.items ?? []).filter(
      (item) => item.name.trim().length > 0 || item.amountPaise > 0
    );
    if (items.length === 0) {
      throw new SplitValidationError('Bill expenditure table needs at least one item.');
    }

    const subtotalMap = new Map<string, number>();
    let itemsSubtotal = 0;

    for (const item of items) {
      if (!Number.isInteger(item.amountPaise) || item.amountPaise <= 0) {
        throw new SplitValidationError(
          `Item "${item.name || 'Untitled'}" must have an amount greater than ₹0.`
        );
      }
      const assignees = Array.from(new Set(item.memberIds)).filter((id) =>
        validMemberIds.has(id)
      );
      if (assignees.length === 0) {
        throw new SplitValidationError(
          `Assign at least one member to "${item.name || 'Untitled'}".`
        );
      }
      itemsSubtotal += item.amountPaise;
      const itemAlloc = apportionLargestRemainder(
        assignees.map((memberId) => ({ memberId, weight: 1 })),
        item.amountPaise,
        payload.paidByMemberId
      );
      for (const [memberId, share] of itemAlloc.entries()) {
        subtotalMap.set(memberId, (subtotalMap.get(memberId) ?? 0) + share);
      }
    }

    const taxPaise = Math.round(payload.taxPaise ?? 0);
    const tipPaise = Math.round(payload.tipPaise ?? 0);
    const discountPaise = Math.round(payload.discountPaise ?? 0);
    if (
      !Number.isInteger(taxPaise) ||
      taxPaise < 0 ||
      !Number.isInteger(tipPaise) ||
      tipPaise < 0 ||
      !Number.isInteger(discountPaise) ||
      discountPaise < 0
    ) {
      throw new SplitValidationError('Tax, tip, and discount cannot be negative.');
    }

    const totalAmount = itemsSubtotal + taxPaise + tipPaise - discountPaise;
    if (totalAmount <= 0) {
      throw new SplitValidationError('Bill total after discount must be greater than ₹0.');
    }

    const weightedAssignees = Array.from(subtotalMap.entries())
      .filter(([, subtotal]) => subtotal > 0)
      .map(([memberId, subtotal]) => ({ memberId, weight: subtotal }));

    const netExtra = taxPaise + tipPaise - discountPaise;
    const extraAlloc = apportionLargestRemainder(
      weightedAssignees,
      netExtra,
      payload.paidByMemberId
    );

    return {
      amountPaise: totalAmount,
      taxPaise,
      tipPaise,
      discountPaise,
      items: items.map((item) => ({
        id: item.id,
        name: item.name.trim(),
        qty: Math.max(1, Math.round(item.qty || 1)),
        amountPaise: item.amountPaise,
        memberIds: Array.from(new Set(item.memberIds)).filter((id) =>
          validMemberIds.has(id)
        ),
      })),
      splits: weightedAssignees.map(({ memberId }) => ({
        memberId,
        amountPaise: Math.max(
          0,
          (subtotalMap.get(memberId) ?? 0) + (extraAlloc.get(memberId) ?? 0)
        ),
        percentBps: null,
        shares: null,
      })),
    };
  }

  const amountPaise = Math.round(payload.amountPaise);
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new SplitValidationError('Amount must be greater than ₹0.');
  }

  const seen = new Set<string>();
  const participants = (payload.participants ?? []).filter((p) => {
    if (!validMemberIds.has(p.memberId) || seen.has(p.memberId)) return false;
    seen.add(p.memberId);
    return true;
  });

  if (participants.length === 0) {
    throw new SplitValidationError('Select at least one person to split with.');
  }

  if (payload.splitMode === 'equal') {
    const alloc = apportionLargestRemainder(
      participants.map((p) => ({ memberId: p.memberId, weight: 1 })),
      amountPaise,
      payload.paidByMemberId
    );
    return {
      amountPaise,
      taxPaise: 0,
      tipPaise: 0,
      discountPaise: 0,
      items: null,
      splits: participants.map((p) => ({
        memberId: p.memberId,
        amountPaise: alloc.get(p.memberId) ?? 0,
        percentBps: null,
        shares: null,
      })),
    };
  }

  if (payload.splitMode === 'exact') {
    let sum = 0;
    const normalized = participants.map((p) => {
      const exact = Math.round(p.exactPaise ?? 0);
      if (!Number.isInteger(exact) || exact < 0) {
        throw new SplitValidationError('Amounts cannot be negative.');
      }
      sum += exact;
      return { memberId: p.memberId, exact };
    });

    if (sum !== amountPaise) {
      throw new SplitValidationError(
        `Split amounts (${formatRupees(sum)}) must add up to ${formatRupees(amountPaise)}.`
      );
    }

    const active = normalized.filter((n) => n.exact > 0);
    if (active.length === 0) {
      throw new SplitValidationError('At least one person must owe more than ₹0.');
    }

    return {
      amountPaise,
      taxPaise: 0,
      tipPaise: 0,
      discountPaise: 0,
      items: null,
      splits: active.map((n) => ({
        memberId: n.memberId,
        amountPaise: n.exact,
        percentBps: null,
        shares: null,
      })),
    };
  }

  if (payload.splitMode === 'percent') {
    let totalBps = 0;
    const entries = participants.map((p) => {
      const bps = Math.round((p.percent ?? 0) * 100);
      if (!Number.isInteger(bps) || bps < 0) {
        throw new SplitValidationError('Percentages cannot be negative.');
      }
      totalBps += bps;
      return { memberId: p.memberId, weight: bps, bps };
    });

    if (totalBps !== 10000) {
      throw new SplitValidationError(
        `Percentages must add up to 100% (currently ${(totalBps / 100).toFixed(1)}%).`
      );
    }

    const activeEntries = entries.filter((e) => e.weight > 0);
    const alloc = apportionLargestRemainder(
      activeEntries,
      amountPaise,
      payload.paidByMemberId
    );

    return {
      amountPaise,
      taxPaise: 0,
      tipPaise: 0,
      discountPaise: 0,
      items: null,
      splits: activeEntries.map((e) => ({
        memberId: e.memberId,
        amountPaise: alloc.get(e.memberId) ?? 0,
        percentBps: e.bps,
        shares: null,
      })),
    };
  }

  if (payload.splitMode === 'shares') {
    const entries = participants.map((p) => {
      const shares = Number(p.shares ?? 0);
      if (!Number.isFinite(shares) || shares < 0) {
        throw new SplitValidationError('Shares cannot be negative.');
      }
      return { memberId: p.memberId, shares, weight: Math.round(shares * 100) };
    });

    const activeEntries = entries.filter((e) => e.weight > 0);
    if (activeEntries.length === 0) {
      throw new SplitValidationError('Total shares must be greater than zero.');
    }

    const alloc = apportionLargestRemainder(
      activeEntries,
      amountPaise,
      payload.paidByMemberId
    );

    return {
      amountPaise,
      taxPaise: 0,
      tipPaise: 0,
      discountPaise: 0,
      items: null,
      splits: activeEntries.map((e) => ({
        memberId: e.memberId,
        amountPaise: alloc.get(e.memberId) ?? 0,
        percentBps: null,
        shares: e.shares,
      })),
    };
  }

  throw new SplitValidationError(`Unsupported split mode: ${String(payload.splitMode)}`);
}

export function simplifyDebts(balances: MemberBalance[]): DebtTransfer[] {
  const creditors = balances
    .filter((b) => b.netBalancePaise > 0)
    .map((b) => ({ memberId: b.memberId, amount: b.netBalancePaise }));

  const debtors = balances
    .filter((b) => b.netBalancePaise < 0)
    .map((b) => ({ memberId: b.memberId, amount: -b.netBalancePaise }));

  const transfers: DebtTransfer[] = [];

  creditors.sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));
  debtors.sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  for (const debtor of debtors) {
    if (debtor.amount === 0) continue;
    const exactCreditor = creditors.find((c) => c.amount === debtor.amount && c.amount > 0);
    if (exactCreditor) {
      transfers.push({
        fromMemberId: debtor.memberId,
        toMemberId: exactCreditor.memberId,
        amountPaise: debtor.amount,
      });
      debtor.amount = 0;
      exactCreditor.amount = 0;
    }
  }

  const remCreditors = creditors
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));
  const remDebtors = debtors
    .filter((d) => d.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  let ci = 0;
  let di = 0;
  while (ci < remCreditors.length && di < remDebtors.length) {
    const creditor = remCreditors[ci];
    const debtor = remDebtors[di];
    const settleAmount = Math.min(creditor.amount, debtor.amount);

    if (settleAmount > 0) {
      transfers.push({
        fromMemberId: debtor.memberId,
        toMemberId: creditor.memberId,
        amountPaise: settleAmount,
      });
      creditor.amount -= settleAmount;
      debtor.amount -= settleAmount;
    }

    if (creditor.amount === 0) ci++;
    if (debtor.amount === 0) di++;
  }

  return transfers;
}

export function computeGroupLedger(
  members: Member[],
  expenses: Expense[],
  settlements: Settlement[]
): GroupLedger {
  const balanceMap = new Map<string, MemberBalance>();
  for (const m of members) {
    balanceMap.set(m.id, {
      memberId: m.id,
      paidPaise: 0,
      owedPaise: 0,
      settledPaidPaise: 0,
      settledReceivedPaise: 0,
      netBalancePaise: 0,
    });
  }

  const pairNet = new Map<string, number>();
  const addDirectedDebt = (fromId: string, toId: string, amount: number) => {
    if (fromId === toId || amount === 0) return;
    const [a, b] = fromId < toId ? [fromId, toId] : [toId, fromId];
    const key = `${a}::${b}`;
    const signed = fromId < toId ? amount : -amount;
    pairNet.set(key, (pairNet.get(key) ?? 0) + signed);
  };

  let totalSpentPaise = 0;
  const catMap = new Map<ExpenseCategory, { amountPaise: number; count: number }>();
  const dayMap = new Map<string, number>();

  for (const exp of expenses) {
    totalSpentPaise += exp.amountPaise;

    const cat = catMap.get(exp.category) ?? { amountPaise: 0, count: 0 };
    cat.amountPaise += exp.amountPaise;
    cat.count += 1;
    catMap.set(exp.category, cat);

    dayMap.set(exp.date, (dayMap.get(exp.date) ?? 0) + exp.amountPaise);

    const payerBal = balanceMap.get(exp.paidByMemberId);
    if (payerBal) payerBal.paidPaise += exp.amountPaise;

    for (const split of exp.splits) {
      const memberBal = balanceMap.get(split.memberId);
      if (memberBal) memberBal.owedPaise += split.amountPaise;
      addDirectedDebt(split.memberId, exp.paidByMemberId, split.amountPaise);
    }
  }

  // Only verified settlements reduce actual group debts; pending proofs wait for payee confirmation
  let totalSettledPaise = 0;
  let pendingVerificationPaise = 0;
  for (const s of settlements) {
    if (s.status === 'pending') {
      pendingVerificationPaise += s.amountPaise;
      continue;
    }
    if (s.status === 'rejected') {
      continue;
    }
    totalSettledPaise += s.amountPaise;
    const fromBal = balanceMap.get(s.fromMemberId);
    if (fromBal) fromBal.settledPaidPaise += s.amountPaise;
    const toBal = balanceMap.get(s.toMemberId);
    if (toBal) toBal.settledReceivedPaise += s.amountPaise;
    addDirectedDebt(s.toMemberId, s.fromMemberId, s.amountPaise);
  }

  const balances = Array.from(balanceMap.values()).map((b) => ({
    ...b,
    netBalancePaise:
      b.paidPaise - b.owedPaise + b.settledPaidPaise - b.settledReceivedPaise,
  }));

  const rawTransfers: DebtTransfer[] = [];
  for (const [key, value] of pairNet.entries()) {
    if (value === 0) continue;
    const [a, b] = key.split('::');
    if (value > 0) {
      rawTransfers.push({ fromMemberId: a, toMemberId: b, amountPaise: value });
    } else {
      rawTransfers.push({ fromMemberId: b, toMemberId: a, amountPaise: -value });
    }
  }
  rawTransfers.sort((a, b) => b.amountPaise - a.amountPaise);

  const simplifiedTransfers = simplifyDebts(balances);
  const outstandingPaise = simplifiedTransfers.reduce(
    (sum, t) => sum + t.amountPaise,
    0
  );
  const transfersSaved = Math.max(0, rawTransfers.length - simplifiedTransfers.length);

  const categoryTotals = Array.from(catMap.entries())
    .map(([category, stats]) => ({ category, ...stats }))
    .sort((a, b) => b.amountPaise - a.amountPaise);

  const dailyTotals = Array.from(dayMap.entries())
    .map(([date, amountPaise]) => ({ date, amountPaise }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    totalSpentPaise,
    totalSettledPaise,
    pendingVerificationPaise,
    outstandingPaise,
    balances,
    rawTransfers,
    simplifiedTransfers,
    transfersSaved,
    categoryTotals,
    dailyTotals,
  };
}

export function parseBillText(rawText: string): {
  titleSuggestion: string;
  items: Array<{ name: string; qty: number; amountPaise: number }>;
  taxPaise: number;
  tipPaise: number;
  discountPaise: number;
  totalPaise: number;
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const items: Array<{ name: string; qty: number; amountPaise: number }> = [];
  let taxPaise = 0;
  let tipPaise = 0;
  let discountPaise = 0;
  let detectedTotalPaise = 0;
  let titleSuggestion = '';

  const skipLinePattern =
    /\b(sub\s*-?\s*total|subtotal|item\s*total|taxable|round\s*off|rounding|balance|amount\s*due|change|gstin|fssai|invoice|bill\s*no|table\s*no|order\s*id|phone|tel|mobile|date|time|cashier|thank\s*you|visit\s*again|upi|cash|card|visa|mastercard|paytm|gpay|phonepe)\b/i;
  const grandTotalPattern =
    /^(grand\s*total|net\s*(amount|payable|total)|total\s*(payable|amount)?|amount\s*payable|final\s*total)\b/i;
  const taxPattern = /\b(cgst|sgst|igst|gst|vat|tax|cess)\b/i;
  const tipPattern =
    /\b(tip|gratuity|service\s*charge|service\s*fee|packaging|delivery(\s*fee)?)\b/i;
  const discountPattern = /\b(discount|coupon|promo|offer|savings)\b/i;

  for (const line of lines) {
    if (
      !titleSuggestion &&
      line.length >= 3 &&
      line.length <= 48 &&
      !/\d{3,}/.test(line) &&
      !/\b(bill|invoice|receipt|tax|gstin|date|qty|item|rate|amount)\b/i.test(line) &&
      /[a-zA-Z]{3,}/.test(line)
    ) {
      titleSuggestion = line.replace(/[^a-zA-Z0-9\s&'.-]/g, '').trim();
    }

    const match = line.match(
      /^(.*?)\s+[-–:]?\s*(?:₹|Rs\.?|INR)?\s*-?\s*([0-9][0-9,]*(?:[.,][0-9]{1,2})?)\s*(?:\/-)?$/i
    );
    if (!match) continue;

    let rawLabel = match[1]
      .replace(/[-–:|.\s]+$/, '')
      .replace(/\s+(?:₹|Rs\.?|INR)$/i, '')
      .trim();
    const numStr = match[2].replace(/,/g, '');
    if (!rawLabel || !/[a-zA-Z]/.test(rawLabel)) continue;

    const paise = parseRupeesToPaise(numStr);
    if (!Number.isInteger(paise) || paise <= 0) continue;

    if (grandTotalPattern.test(rawLabel)) {
      detectedTotalPaise = Math.max(detectedTotalPaise, paise);
      continue;
    }

    if (discountPattern.test(rawLabel)) {
      discountPaise += paise;
      continue;
    }

    if (taxPattern.test(rawLabel)) {
      taxPaise += paise;
      continue;
    }

    if (tipPattern.test(rawLabel)) {
      tipPaise += paise;
      continue;
    }

    if (skipLinePattern.test(rawLabel)) {
      continue;
    }

    let qty = 1;
    const prefixQty = rawLabel.match(/^(\d{1,2})\s*[xX*]?\s+(.+)$/);
    const suffixQty = !prefixQty ? rawLabel.match(/^(.+?)\s+[xX*](\d{1,2})$/) : null;

    if (prefixQty) {
      qty = Math.max(1, Number(prefixQty[1]));
      rawLabel = prefixQty[2].trim();
    } else if (suffixQty) {
      rawLabel = suffixQty[1].trim();
      qty = Math.max(1, Number(suffixQty[2]));
    }

    rawLabel = rawLabel.replace(/\s+\d+(?:\.\d{1,2})?$/, '').trim();
    if (!rawLabel) continue;

    items.push({ name: rawLabel, qty, amountPaise: paise });
  }

  const computedTotal =
    items.reduce((sum, it) => sum + it.amountPaise, 0) +
    taxPaise +
    tipPaise -
    discountPaise;

  return {
    titleSuggestion: titleSuggestion || 'Uploaded Bill',
    items,
    taxPaise,
    tipPaise,
    discountPaise,
    totalPaise: computedTotal > 0 ? computedTotal : detectedTotalPaise,
  };
}
