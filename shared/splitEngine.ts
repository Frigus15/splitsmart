import type {
  BillItem,
  DebtTransfer,
  Expense,
  ExpenseCategory,
  ExpensePayload,
  GroupLedger,
  GroupMode,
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
      items: items.map((item) => {
        const qty = Math.max(1, Math.round(item.qty || 1));
        const unitPricePaise =
          item.unitPricePaise !== undefined && Number.isFinite(item.unitPricePaise)
            ? Math.max(0, Math.round(item.unitPricePaise))
            : Math.round(item.amountPaise / qty);
        return {
          id: item.id,
          name: item.name.trim(),
          qty,
          unitPricePaise,
          amountPaise: item.amountPaise,
          memberIds: Array.from(new Set(item.memberIds)).filter((id) =>
            validMemberIds.has(id)
          ),
        };
      }),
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
  settlements: Settlement[],
  groupConfig?: {
    groupMode?: GroupMode;
    budgetPaise?: number | null;
    leaderMemberId?: string | null;
  }
): GroupLedger {
  const isPoolMode = groupConfig?.groupMode === 'pool';
  const poolBudgetPaise = isPoolMode
    ? Math.max(0, Math.round(groupConfig?.budgetPaise ?? 0))
    : 0;
  const effectiveLeaderId = isPoolMode
    ? groupConfig?.leaderMemberId &&
      members.some((m) => m.id === groupConfig.leaderMemberId)
      ? groupConfig.leaderMemberId
      : members[0]?.id ?? null
    : null;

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

  // In prepaid pool trip mode, assume every member already gave their equal share of budgetPaise to Leader upfront
  if (isPoolMode && poolBudgetPaise > 0 && members.length > 0) {
    const upfrontShares = apportionLargestRemainder(
      members.map((m) => ({ memberId: m.id, weight: 1 })),
      poolBudgetPaise,
      effectiveLeaderId ?? undefined
    );
    for (const [memberId, share] of upfrontShares.entries()) {
      const bal = balanceMap.get(memberId);
      if (bal) bal.paidPaise += share;
    }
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

    if (!isPoolMode) {
      const payerBal = balanceMap.get(exp.paidByMemberId);
      if (payerBal) payerBal.paidPaise += exp.amountPaise;
    } else if (effectiveLeaderId && exp.paidByMemberId !== effectiveLeaderId) {
      // Non-leader out-of-pocket spending increases their credit above upfront pool share
      const payerBal = balanceMap.get(exp.paidByMemberId);
      if (payerBal) payerBal.paidPaise += exp.amountPaise;
    }

    for (const split of exp.splits) {
      const memberBal = balanceMap.get(split.memberId);
      if (memberBal) memberBal.owedPaise += split.amountPaise;
      if (!isPoolMode) {
        addDirectedDebt(split.memberId, exp.paidByMemberId, split.amountPaise);
      }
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
    if (!isPoolMode) {
      addDirectedDebt(s.toMemberId, s.fromMemberId, s.amountPaise);
    }
  }

  let balances: MemberBalance[];
  if (isPoolMode && effectiveLeaderId) {
    // Non-leaders' net equity = upfront contribution - deductions consumed + settlements
    let nonLeaderNetSum = 0;
    const interim = Array.from(balanceMap.values()).map((b) => {
      if (b.memberId === effectiveLeaderId) {
        return { ...b, netBalancePaise: 0 };
      }
      const net =
        b.paidPaise - b.owedPaise + b.settledPaidPaise - b.settledReceivedPaise;
      nonLeaderNetSum += net;
      return { ...b, netBalancePaise: net };
    });
    balances = interim.map((b) =>
      b.memberId === effectiveLeaderId
        ? { ...b, netBalancePaise: -nonLeaderNetSum }
        : b
    );
  } else {
    balances = Array.from(balanceMap.values()).map((b) => ({
      ...b,
      netBalancePaise:
        b.paidPaise - b.owedPaise + b.settledPaidPaise - b.settledReceivedPaise,
    }));
  }

  const rawTransfers: DebtTransfer[] = [];
  if (!isPoolMode) {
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
  }

  const simplifiedTransfers = simplifyDebts(balances);
  if (isPoolMode) {
    for (const tr of simplifiedTransfers) {
      rawTransfers.push({ ...tr });
    }
  }
  const poolRemainingPaise = isPoolMode ? poolBudgetPaise - totalSpentPaise : 0;
  // While the prepaid pool still covers everything (poolRemainingPaise >= 0), no member owes anything to cover overspend
  const outstandingPaise =
    isPoolMode && poolRemainingPaise >= 0
      ? 0
      : simplifiedTransfers.reduce((sum, t) => sum + t.amountPaise, 0);
  const transfersSaved = Math.max(0, rawTransfers.length - simplifiedTransfers.length);

  const categoryTotals = Array.from(catMap.entries())
    .map(([category, stats]) => ({ category, ...stats }))
    .sort((a, b) => b.amountPaise - a.amountPaise);

  const dailyTotals = Array.from(dayMap.entries())
    .map(([date, amountPaise]) => ({ date, amountPaise }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    totalSpentPaise,
    poolBudgetPaise,
    poolRemainingPaise,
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

type BillColumnKind = 'item' | 'qty' | 'price' | 'amount';

function detectHeaderColumnOrder(line: string): BillColumnKind[] | null {
  const tokens = line
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/7/g, 't')
    .replace(/[^a-z\s/]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length < 2) return null;

  const order: BillColumnKind[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    const twoWord = `${tk} ${tokens[i + 1] ?? ''}`;
    if (/^(unit\s+price|unit\s+rate|item\s+price)$/.test(twoWord)) {
      if (!order.includes('price')) order.push('price');
      i += 1;
      continue;
    }
    if (/^(line\s+total|net\s+amt|net\s+amount|total\s+amt|total\s+amount)$/.test(twoWord)) {
      if (!order.includes('amount')) order.push('amount');
      i += 1;
      continue;
    }
    if (/^(item|items|ltem|ltems|particulars|description|desc|dish|menu|product|food|name)s?$/.test(tk)) {
      if (!order.includes('item')) order.push('item');
    } else if (/^(qty|qtv|oty|qnty|quantity|nos|units|pcs)$/.test(tk)) {
      if (!order.includes('qty')) order.push('qty');
    } else if (/^(price|frice|prlce|phice|rate|bate|mrp|cost)$/.test(tk)) {
      if (!order.includes('price')) order.push('price');
    } else if (/^(amount|amt|amnt|total|value)$/.test(tk)) {
      if (!order.includes('amount')) order.push('amount');
    }
  }

  if (
    order.includes('item') &&
    (order.includes('amount') || order.includes('price') || order.includes('qty'))
  ) {
    return order;
  }
  return null;
}

export function parseBillText(rawText: string): {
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
} {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/[|¦]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean);

  // Merge wrapped rows where an item description sits on one line and its standalone price sits on the next
  const standalonePriceRe =
    /^(?:₹|Rs\.?|INR|Re\.?|[?*~•=])?\s*-?\s*(?:[0-9]{1,5}|[0-9][0-9,]*(?:\s*[.,]\s*[0-9]{1,2})|[0-9]{1,3}(?:,[0-9]{2,3})+)\s*(?:\/-|\*)?$/i;
  const standaloneCurrencyPriceRe =
    /^(?:₹|Rs\.?|INR|Re\.?)\s*-?\s*[0-9][0-9,]*(?:\s*[.,]\s*[0-9]{1,2})?\s*(?:\/-|\*)?$/i;
  const modifierQuantityLineRe = /^\d{1,2}\s*[xX*]\s*\d{2,}(?:[.,]\d{1,2})?$/;
  const nonItemHintRe =
    /\b(fssai|gstin|tin|cin|invoice|bill\s*no|order\s*id|order\s*#|phone|tel|mob|mobile|date|time|table\s*(no|#|\d)|seat\s*(no|#|\d)|kot|token|hsn|sac|pin\s*code|cashier|thank\s*you|visit\s*again)\b/i;

  const lines: string[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    const curr = rawLines[i];
    const next = rawLines[i + 1];
    if (
      next &&
      !detectHeaderColumnOrder(curr) &&
      !modifierQuantityLineRe.test(next) &&
      !/^\d{3,4}$/.test(next.trim()) &&
      (standalonePriceRe.test(next) || standaloneCurrencyPriceRe.test(next)) &&
      !(standalonePriceRe.test(curr) || standaloneCurrencyPriceRe.test(curr)) &&
      /[a-zA-Z]{2,}/.test(curr) &&
      !nonItemHintRe.test(curr) &&
      !/\s+[0-9]+(?:[.,][0-9]{2})?\s*$/.test(curr)
    ) {
      lines.push(`${curr} ${next}`);
      i += 1;
      continue;
    }
    lines.push(curr);
  }

  const items: Array<{
    name: string;
    qty: number;
    unitPricePaise: number;
    amountPaise: number;
    hadExplicitSerial?: boolean;
  }> = [];
  let taxPaise = 0;
  let tipPaise = 0;
  let discountPaise = 0;
  let detectedTotalPaise = 0;
  let titleSuggestion = '';

  const hasExplicitHeader = rawLines.some((l) => detectHeaderColumnOrder(l) !== null);
  let seenHeader = false;
  let columnOrder: BillColumnKind[] | null = null;
  let inSummaryFooter = false;

  const summaryStartPattern =
    /(?:\b(?:sub\s*-?\s*total|subtotal|item\s*total|grand\s*total|net\s*(?:amount|payable|total)|total\s*(?:payable|amount|bill|due)|amount\s*payable|final\s*total|to\s*pay|bill\s*amount)\b|(?:total|[a-z]{1,4}al)\s+qty\b|\bqty\s*:)/i;
  const skipFullLinePattern =
    /(?:\b(?:sub\s*-?\s*total|subtotal|item\s*total|taxable(?:\s*value|\s*amt)?|round\s*off|rounding|balance|amount\s*due|change|gstin|fssai|invoice(?:\s*(?:no|#|\d))?|bill\s*(?:no|#|\d)|table\s*(?:no\.?|#|\d+)|seat\s*(?:no\.?|#|\d+)|pax\s*:?\s*\d+|guests?\s*:?\s*\d+|order\s*(?:id|no|#|\d)|kot\s*(?:no|#|\d)|token\s*(?:no|#|\d)|hsn|sac|total\s*(?:items|qty|units|pax)|no\.?\s*of\s*items|phone|tel|mob|mobile|date|time|cashier|server|waiter|assign\s*to|dine\s*in|thank\s*you|visit\s*again|upi|cas[hi1l]|tendered|paid|card|visa|mastercard|rupay|paytm|gpay|phonepe|qty\s+rate|item\s+qty|particulars|description)\b|\bqty\s*:|(?:total|[a-z]{1,4}al)\s+qty\b|\bsub\s*$)/i;
  const dividerNoiseLineRe = /^[^a-zA-Z0-9]*[a-zA-Z]{1,3}[^a-zA-Z0-9]*sub\b/i;
  const grandTotalPattern =
    /^(grand\s*total|net\s*(amount|payable|total)|total\s*(payable|amount|bill|due)?|amount\s*payable|final\s*total|to\s*pay|bill\s*amount)\b/i;
  const taxPattern = /\b(cgst|sgst|igst|utgst|gst|vat|tax|cess)\b/i;
  const tipPattern =
    /^(?:s\.?c\.?|5c|sc|s\/c)$|\b(tip|gratuity|service\s*(charge|fee|ch?g)|packaging|packing(\s*charge)?|delivery(\s*(fee|charge))?|platform\s*fee|handling\s*fee|convenience\s*fee|surge\s*fee)\b/i;
  const discountPattern = /\b(discount|coupon|promo|offer|savings|cashback|rebate)\b/i;
  const posModifierLinePattern =
    /\b\d{1,2}\s*[xX*]\s*\d+(?:[.,]\d{1,2})?\s*=\s*\d+|\btype\s+of\b|^pasta\s*:/i;

  const parseOcrNumberToPaise = (rawToken: string, hadCurrencyHint: boolean): number => {
    let cleaned = rawToken.replace(/\s+/g, '');
    const hadPunctuation = /[.,]/.test(cleaned);
    cleaned = cleaned.replace(/,(\d{2})$/, '.$1').replace(/,/g, '');
    if (!hadCurrencyHint && !hadPunctuation && cleaned.length >= 6) {
      return 0;
    }
    if (!hadCurrencyHint && !cleaned.includes('.') && cleaned.length >= 7) {
      return 0;
    }
    return parseRupeesToPaise(cleaned);
  };

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const headerOrder = detectHeaderColumnOrder(line);
    if (headerOrder) {
      columnOrder = headerOrder;
      seenHeader = true;
      continue;
    }

    const matchCheck = line.match(
      /^(.*?)\s+[-–:=]?\s*(₹|Rs\.?|INR|Re\.?|[?*~•])?\s*\(?\s*-?\s*([0-9][0-9,]*(?:\s*[.,]\s*[0-9]{1,2})?)\s*\)?\s*(?:\/-)?$/i
    );

    if (
      !titleSuggestion &&
      items.length === 0 &&
      !inSummaryFooter &&
      !matchCheck &&
      line.length >= 3 &&
      line.length <= 52 &&
      !/\d{3,}/.test(line) &&
      !/\b(bill|invoice|receipt|tax|gstin|fssai|date|time|qty|item|rate|price|amount|particulars|total|name|cashier|assign|thank\s*you|visit\s*again)\b/i.test(
        line
      ) &&
      /[a-zA-Z]{3,}/.test(line)
    ) {
      titleSuggestion = line.replace(/[^a-zA-Z0-9\s&'.-]/g, '').trim();
    }

    // If a standalone "Sub" divider row appears right above "Total <amount>", enter summary footer
    if (
      dividerNoiseLineRe.test(line) ||
      /^(?:[^a-zA-Z0-9]*sub\s*)$/i.test(line.trim())
    ) {
      inSummaryFooter = true;
      continue;
    }

    // Ignore metadata lines that sit above an explicit table header (Name:, Bill No, Table, etc.)
    if (hasExplicitHeader && !seenHeader) {
      continue;
    }

    const normalizedLine = line
      .replace(/\s+(?:[TNGE]|GST|\*+)$/i, '')
      .replace(/\s*\*\s*$/, '')
      .trim();

    if (posModifierLinePattern.test(normalizedLine)) {
      continue;
    }

    const match = normalizedLine.match(
      /^(.*?)\s+[-–:=]?\s*(₹|Rs\.?|INR|Re\.?|[?*~•])?\s*\(?\s*-?\s*([0-9][0-9,]*(?:\s*[.,]\s*[0-9]{1,2})?)\s*\)?\s*(?:\/-)?$/i
    );
    if (!match) continue;

    let rawLabel = match[1]
      .replace(/[-–:|.\s]+$/, '')
      .replace(/\s+(?:₹|Rs\.?|INR|Re\.?|[?*~•])$/i, '')
      .trim();
    const hadCurrencyHint = Boolean(match[2] && /^(?:₹|Rs|INR|Re)/i.test(match[2]));
    const numStr = match[3];
    if (!rawLabel || /%\s*$/.test(normalizedLine)) continue;

    const lastPaise = parseOcrNumberToPaise(numStr, hadCurrencyHint);
    if (!Number.isInteger(lastPaise) || lastPaise <= 0) continue;

    if (grandTotalPattern.test(rawLabel) && !/\b(items|qty|count)\b/i.test(rawLabel)) {
      detectedTotalPaise = Math.max(detectedTotalPaise, lastPaise);
      inSummaryFooter = true;
      continue;
    }

    if (discountPattern.test(rawLabel)) {
      discountPaise += lastPaise;
      inSummaryFooter = true;
      continue;
    }

    if (taxPattern.test(rawLabel)) {
      taxPaise += lastPaise;
      inSummaryFooter = true;
      continue;
    }

    if (tipPattern.test(rawLabel)) {
      tipPaise += lastPaise;
      inSummaryFooter = true;
      continue;
    }

    // Reject obvious OCR punctuation/divider noise like "= [ok al 9" after footer categories are checked
    if (!/[a-zA-Z]{2,}/.test(rawLabel) || /^[\[{|!~=]|[\[{}`]/.test(rawLabel)) {
      continue;
    }

    // Also detect smudged Subtotal line where amount equals sum of prior items and label contains summary/noise words
    const runningItemsSum = items.reduce((sum, it) => sum + it.amountPaise, 0);
    if (
      items.length >= 2 &&
      lastPaise === runningItemsSum &&
      (/\b(?:sub|tot|qty|sum|net|amt|al)\b/i.test(rawLabel) || /[=\[{:]/.test(rawLabel))
    ) {
      inSummaryFooter = true;
      continue;
    }

    if (
      summaryStartPattern.test(normalizedLine) ||
      summaryStartPattern.test(rawLabel) ||
      skipFullLinePattern.test(normalizedLine) ||
      skipFullLinePattern.test(rawLabel)
    ) {
      if (summaryStartPattern.test(normalizedLine) || summaryStartPattern.test(rawLabel)) {
        inSummaryFooter = true;
      }
      continue;
    }

    // Never add line items below Subtotal / Total / Grand Total
    if (inSummaryFooter) {
      continue;
    }

    // Parse columns: Item, Qty, Price (unit), Amount (line total)
    let qty = 1;
    let unitPricePaise = lastPaise;
    let amountPaise = lastPaise;
    let columnParsed = false;

    // Handle trailing stray margin digit after a valid decimal line e.g. "Cortado 1 220.00 220.00 3"
    const tupleWithTrailingNoise = normalizedLine.match(
      /^(.+?)\s+(\d{1,2})\s+(?:₹|Rs\.?|INR|Re\.?)?\s*([0-9][0-9,]*[.,][0-9]{2})\s+(?:₹|Rs\.?|INR|Re\.?)?\s*([0-9][0-9,]*[.,][0-9]{2})\s+\d{1,2}$/i
    );
    if (tupleWithTrailingNoise) {
      const q = Number(tupleWithTrailingNoise[2]);
      const p = parseOcrNumberToPaise(tupleWithTrailingNoise[3], true);
      const a = parseOcrNumberToPaise(tupleWithTrailingNoise[4], true);
      if (q >= 1 && q <= 99 && p > 0 && Math.abs(q * p - a) <= Math.max(200, a * 0.05)) {
        rawLabel = tupleWithTrailingNoise[1].trim();
        qty = q;
        unitPricePaise = p;
        amountPaise = a;
        columnParsed = true;
      }
    }

    const numericTokenPattern =
      /^(.*?)\s+(?:₹|Rs\.?|INR|Re\.?|[?*~•])?\s*([0-9][0-9,]*(?:[.,][0-9]{1,2})?)\s+(?:₹|Rs\.?|INR|Re\.?|[?*~•])?\s*([0-9][0-9,]*(?:[.,][0-9]{1,2})?)$/i;
    const prefixAndTwoNums = normalizedLine.match(
      /^(\d{1,2})\s*[xX*]?\s+(.+?)\s+(?:₹|Rs\.?|INR|Re\.?|[?*~•])?\s*([0-9][0-9,]*(?:[.,][0-9]{1,2})?)\s+(?:₹|Rs\.?|INR|Re\.?|[?*~•])?\s*([0-9][0-9,]*(?:[.,][0-9]{1,2})?)\s*(?:\/-)?$/i
    );

    if (!columnParsed && columnOrder) {
      const afterItem = columnOrder.slice(columnOrder.indexOf('item') + 1);
      const twoTrailing = rawLabel.match(numericTokenPattern);
      if (
        twoTrailing &&
        afterItem.length === 3 &&
        afterItem.includes('qty') &&
        afterItem.includes('price') &&
        afterItem.includes('amount')
      ) {
        const t0 = twoTrailing[2];
        const t1 = twoTrailing[3];
        const t2 = numStr;
        const idxQty = afterItem.indexOf('qty');
        const idxPrice = afterItem.indexOf('price');
        const idxAmount = afterItem.indexOf('amount');
        const vals = [t0, t1, t2];

        const parsedQty = Math.round(Number(vals[idxQty].replace(/,/g, '')));
        const parsedPrice = parseOcrNumberToPaise(vals[idxPrice], true);
        const parsedAmount = parseOcrNumberToPaise(vals[idxAmount], true);

        if (parsedQty >= 1 && parsedQty <= 999 && parsedAmount > 0) {
          rawLabel = twoTrailing[1].trim();
          qty = parsedQty;
          unitPricePaise =
            parsedPrice > 0 ? parsedPrice : Math.round(parsedAmount / qty);
          amountPaise = parsedAmount;
          columnParsed = true;
        }
      } else if (
        prefixAndTwoNums &&
        columnOrder[0] === 'qty' &&
        columnOrder.includes('price') &&
        columnOrder.includes('amount')
      ) {
        const parsedQty = Math.max(1, Number(prefixAndTwoNums[1]));
        const p1 = parseOcrNumberToPaise(prefixAndTwoNums[3], true);
        const p2 = parseOcrNumberToPaise(prefixAndTwoNums[4], true);
        const priceFirst =
          columnOrder.indexOf('price') < columnOrder.indexOf('amount');
        rawLabel = prefixAndTwoNums[2].trim();
        qty = parsedQty;
        unitPricePaise = priceFirst ? p1 : p2;
        amountPaise = priceFirst ? p2 : p1;
        columnParsed = true;
      } else if (afterItem.length === 2) {
        const singleTrailing = rawLabel.match(
          /^(.*?)\s+(?:₹|Rs\.?|INR|Re\.?|[?*~•])?\s*([0-9][0-9,]*(?:[.,][0-9]{1,2})?)$/i
        );
        if (singleTrailing) {
          if (afterItem[0] === 'qty' && afterItem[1] === 'amount') {
            const parsedQty = Math.round(
              Number(singleTrailing[2].replace(/,/g, ''))
            );
            if (parsedQty >= 1 && parsedQty <= 999) {
              rawLabel = singleTrailing[1].trim();
              qty = parsedQty;
              amountPaise = lastPaise;
              unitPricePaise = Math.round(amountPaise / qty);
              columnParsed = true;
            }
          } else if (afterItem[0] === 'qty' && afterItem[1] === 'price') {
            const parsedQty = Math.round(
              Number(singleTrailing[2].replace(/,/g, ''))
            );
            if (parsedQty >= 1 && parsedQty <= 999) {
              rawLabel = singleTrailing[1].trim();
              qty = parsedQty;
              unitPricePaise = lastPaise;
              amountPaise = qty * unitPricePaise;
              columnParsed = true;
            }
          } else if (afterItem[0] === 'price' && afterItem[1] === 'amount') {
            const parsedPrice = parseOcrNumberToPaise(singleTrailing[2], true);
            if (parsedPrice > 0) {
              rawLabel = singleTrailing[1].trim();
              unitPricePaise = parsedPrice;
              amountPaise = lastPaise;
              qty = Math.max(1, Math.round(amountPaise / unitPricePaise));
              columnParsed = true;
            }
          }
        }
      }
    }

    if (!columnParsed) {
      const twoTrailing = rawLabel.match(numericTokenPattern);
      if (twoTrailing) {
        const candidateName = twoTrailing[1].trim();
        const aStr = twoTrailing[2];
        const bStr = twoTrailing[3];
        const aInt = !/[.,]/.test(aStr) ? Number(aStr) : NaN;
        const bInt = !/[.,]/.test(bStr) ? Number(bStr) : NaN;
        const aPaise = parseOcrNumberToPaise(aStr, true);
        const bPaise = parseOcrNumberToPaise(bStr, true);

        if (
          /[a-zA-Z]/.test(candidateName) &&
          Number.isInteger(aInt) &&
          aInt >= 1 &&
          aInt <= 99 &&
          bPaise > 0 &&
          Math.abs(aInt * bPaise - lastPaise) <= Math.max(200, lastPaise * 0.05)
        ) {
          rawLabel = candidateName;
          qty = aInt;
          unitPricePaise = bPaise;
          amountPaise = lastPaise;
          columnParsed = true;
        } else if (
          /[a-zA-Z]/.test(candidateName) &&
          Number.isInteger(bInt) &&
          bInt >= 1 &&
          bInt <= 99 &&
          aPaise > 0 &&
          Math.abs(bInt * aPaise - lastPaise) <= Math.max(200, lastPaise * 0.05)
        ) {
          rawLabel = candidateName;
          qty = bInt;
          unitPricePaise = aPaise;
          amountPaise = lastPaise;
          columnParsed = true;
        }
      }
    }

    if (!columnParsed) {
      const trailingQtyRate = rawLabel.match(
        /^(.+?)\s+(\d{1,2})\s*[xX*@]?\s+([0-9][0-9,]*(?:[.,][0-9]{1,2})?)$/
      );
      const prefixQty = !trailingQtyRate
        ? rawLabel.match(/^(\d{1,2})\s*[xX*]?\s+(.+)$/)
        : null;
      const suffixQty =
        !trailingQtyRate && !prefixQty
          ? rawLabel.match(/^(.+?)\s+(?:[xX*](\d{1,2})|\((\d{1,2})\))$/)
          : null;

      if (trailingQtyRate) {
        rawLabel = trailingQtyRate[1].trim();
        qty = Math.max(1, Number(trailingQtyRate[2]));
        const parsedUnit = parseOcrNumberToPaise(trailingQtyRate[3], true);
        unitPricePaise = parsedUnit > 0 ? parsedUnit : Math.round(amountPaise / qty);
      } else if (prefixQty) {
        qty = Math.max(1, Number(prefixQty[1]));
        rawLabel = prefixQty[2].trim();
        const maybeTrailingRate = rawLabel.match(
          /^(.+?)\s+(?:@|₹|Rs\.?)?\s*([0-9][0-9,]*(?:[.,][0-9]{1,2})?)$/i
        );
        if (maybeTrailingRate) {
          const parsedUnit = parseOcrNumberToPaise(maybeTrailingRate[2], true);
          if (
            parsedUnit > 0 &&
            Math.abs(qty * parsedUnit - amountPaise) <= Math.max(200, amountPaise * 0.05)
          ) {
            rawLabel = maybeTrailingRate[1].trim();
            unitPricePaise = parsedUnit;
          } else {
            unitPricePaise = Math.round(amountPaise / qty);
          }
        } else {
          unitPricePaise = Math.round(amountPaise / qty);
        }
      } else if (suffixQty) {
        rawLabel = suffixQty[1].trim();
        qty = Math.max(1, Number(suffixQty[2] ?? suffixQty[3]));
        unitPricePaise = Math.round(amountPaise / qty);
      }
    }

    const hadExplicitSerial = /^\d{1,2}[.)]\s+/.test(rawLabel);
    rawLabel = rawLabel
      .replace(/^\d{1,2}[.)]\s+/, '')
      .replace(/\s+(?:₹|Rs\.?|INR|Re\.?|[?*~•])$/i, '')
      .trim();
    if (!columnParsed) {
      rawLabel = rawLabel.replace(/\s+\d+(?:[.,]\d{1,2})?$/, '').trim();
    }
    if (!rawLabel || !/[a-zA-Z]/.test(rawLabel)) continue;

    items.push({
      name: rawLabel,
      qty,
      unitPricePaise: Math.max(1, unitPricePaise),
      amountPaise,
      hadExplicitSerial,
    });
  }

  // Strip sequential Sl.No. prefixes (e.g. "1 Puttu", "2 Vegetable Curry", "3 Tea")
  if (items.length >= 2) {
    let seqMatches = 0;
    for (let i = 0; i < items.length; i++) {
      const m = items[i].name.match(/^(\d{1,2})\s+(.+)$/);
      if (m && Number(m[1]) === i + 1) seqMatches++;
    }
    if (seqMatches >= 2) {
      for (const it of items) {
        it.name = it.name.replace(/^\d{1,2}\s+/, '').trim();
      }
    }
  }

  const finalItems = items.map(({ hadExplicitSerial: _drop, ...rest }) => rest);

  const computedTotal =
    finalItems.reduce((sum, it) => sum + it.amountPaise, 0) +
    taxPaise +
    tipPaise -
    discountPaise;

  return {
    titleSuggestion: titleSuggestion || 'Uploaded Bill',
    items: finalItems,
    taxPaise,
    tipPaise,
    discountPaise,
    totalPaise: computedTotal > 0 ? computedTotal : detectedTotalPaise,
  };
}
