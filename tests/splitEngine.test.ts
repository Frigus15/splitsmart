import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SplitValidationError,
  buildUpiUri,
  computeExpenseSplits,
  computeGroupLedger,
  formatRupees,
  parseBillText,
  parseRupeesToPaise,
  simplifyDebts,
} from '../shared/splitEngine.ts';
import type { Expense, Member, MemberBalance, Settlement } from '../shared/types.ts';

describe('splitsmart Rupee splitEngine', () => {
  const members: Member[] = [
    { id: 'm1', groupId: 'g1', userId: null, name: 'Aarav', upiId: 'aarav@okicici', qrImage: '', avatarColor: '#0d9488', createdAt: '2026-11-27' },
    { id: 'm2', groupId: 'g1', userId: null, name: 'Diya', upiId: 'diya@okaxis', qrImage: '', avatarColor: '#ea580c', createdAt: '2026-11-27' },
    { id: 'm3', groupId: 'g1', userId: null, name: 'Rohan', upiId: 'rohan@ybl', qrImage: '', avatarColor: '#4f46e5', createdAt: '2026-11-27' },
    { id: 'm4', groupId: 'g1', userId: null, name: 'Meera', upiId: 'meera@oksbi', qrImage: '', avatarColor: '#db2777', createdAt: '2026-11-27' },
  ];
  const validIds = new Set(members.map((m) => m.id));

  it('formats and parses Indian Rupees and builds NPCI UPI payment links', () => {
    assert.equal(formatRupees(120000), '₹1,200');
    assert.equal(formatRupees(12345), '₹123.45');
    assert.equal(formatRupees(-50000), '-₹500');
    assert.equal(parseRupeesToPaise('1,250.50'), 125050);

    const uri = buildUpiUri({
      pa: 'aarav@okicici',
      pn: 'Aarav',
      amountPaise: 150050,
      tn: 'Goa Trip',
    });
    assert.ok(uri.startsWith('upi://pay?'));
    assert.ok(uri.includes('pa=aarav%40okicici'));
    assert.ok(uri.includes('am=1500.50'));
    assert.ok(uri.includes('cu=INR'));
  });

  it('splits odd paise deterministically without losing a single paisa', () => {
    const res = computeExpenseSplits(
      {
        title: 'Chai & Samosa',
        category: 'food',
        amountPaise: 10000,
        paidByMemberId: 'm1',
        splitMode: 'equal',
        date: '2026-11-27',
        participants: [{ memberId: 'm1' }, { memberId: 'm2' }, { memberId: 'm3' }],
      },
      validIds
    );

    assert.equal(
      res.splits.reduce((s, x) => s + x.amountPaise, 0),
      10000
    );
    assert.deepEqual(
      res.splits.map((s) => [s.memberId, s.amountPaise]),
      [
        ['m1', 3333],
        ['m2', 3334],
        ['m3', 3333],
      ]
    );
  });

  it('validates exact ₹, percent, and proportional shares splits', () => {
    assert.throws(
      () =>
        computeExpenseSplits(
          {
            title: 'Groceries',
            category: 'groceries',
            amountPaise: 50000,
            paidByMemberId: 'm1',
            splitMode: 'exact',
            date: '2026-11-27',
            participants: [
              { memberId: 'm1', exactPaise: 20000 },
              { memberId: 'm2', exactPaise: 25000 },
            ],
          },
          validIds
        ),
      SplitValidationError
    );

    const pct = computeExpenseSplits(
      {
        title: 'WiFi Bill',
        category: 'utilities',
        amountPaise: 100001,
        paidByMemberId: 'm1',
        splitMode: 'percent',
        date: '2026-11-27',
        participants: [
          { memberId: 'm1', percent: 33.33 },
          { memberId: 'm2', percent: 33.33 },
          { memberId: 'm3', percent: 33.34 },
        ],
      },
      validIds
    );
    assert.equal(
      pct.splits.reduce((s, x) => s + x.amountPaise, 0),
      100001
    );

    const shares = computeExpenseSplits(
      {
        title: 'Villa Suite',
        category: 'stay',
        amountPaise: 100000,
        paidByMemberId: 'm1',
        splitMode: 'shares',
        date: '2026-11-27',
        participants: [
          { memberId: 'm1', shares: 2 },
          { memberId: 'm2', shares: 1 },
          { memberId: 'm3', shares: 1 },
        ],
      },
      validIds
    );
    assert.deepEqual(
      shares.splits.map((s) => s.amountPaise),
      [50000, 25000, 25000]
    );
  });

  it('parses Indian Rupee bill OCR text with GST, service charge, and discount', () => {
    const parsed = parseBillText(`
      SPICE ROUTE BISTRO
      2 Paneer Tikka Platter Rs 560.00
      1 Butter Garlic Naan Rs 180.00
      Subtotal Rs 740.00
      CGST 2.5% Rs 18.50
      SGST 2.5% Rs 18.50
      Service Charge Rs 37.00
      Promo Discount Rs 50.00
      Grand Total Rs 764.00
    `);

    assert.equal(parsed.titleSuggestion, 'SPICE ROUTE BISTRO');
    assert.equal(parsed.items.length, 2);
    assert.equal(parsed.taxPaise, 3700);
    assert.equal(parsed.tipPaise, 3700);
    assert.equal(parsed.discountPaise, 5000);
    assert.equal(parsed.totalPaise, 76400);

    // Multi-column qty/rate/amount, wrapped prices, decimal commas, currency noise, & metadata skipping
    const messyParsed = parseBillText(`
      TANDOORI NIGHTS
      Indiranagar, Bengaluru
      560038
      Table 4
      Phone: 9876543210
      Paneer Tikka   2   280.00   ?560.00 *
      Butter Garlic Naan
      Rs 180,00
      Platform Fee Rs 20.00
      CGST 2.5% 18.50 T
      Grand Total ₹778.50
    `);
    assert.equal(messyParsed.titleSuggestion, 'TANDOORI NIGHTS');
    assert.equal(messyParsed.items.length, 2);
    assert.equal(messyParsed.items[0].name, 'Paneer Tikka');
    assert.equal(messyParsed.items[0].qty, 2);
    assert.equal(messyParsed.items[0].unitPricePaise, 28000);
    assert.equal(messyParsed.items[0].amountPaise, 56000);
    assert.equal(messyParsed.items[1].name, 'Butter Garlic Naan');
    assert.equal(messyParsed.items[1].qty, 1);
    assert.equal(messyParsed.items[1].unitPricePaise, 18000);
    assert.equal(messyParsed.items[1].amountPaise, 18000);
    assert.equal(messyParsed.taxPaise, 1850);
    assert.equal(messyParsed.tipPaise, 2000);
    assert.equal(messyParsed.totalPaise, 77850);

    // Explicit 4-column table header with swapped Price & Qty order
    const headerParsed = parseBillText(`
      CAFE BOMBAY
      ITEM   PRICE   QTY   AMOUNT
      Chicken 65   250.00   2   500.00
      Cold Coffee   120.00   3   360.00
      CGST 18.00
      Grand Total 878.00
    `);
    assert.equal(headerParsed.items.length, 2);
    assert.deepEqual(
      headerParsed.items.map((it) => ({
        name: it.name,
        qty: it.qty,
        unitPricePaise: it.unitPricePaise,
        amountPaise: it.amountPaise,
      })),
      [
        { name: 'Chicken 65', qty: 2, unitPricePaise: 25000, amountPaise: 50000 },
        { name: 'Cold Coffee', qty: 3, unitPricePaise: 12000, amountPaise: 36000 },
      ]
    );

    // Real thermal cafe receipt noise: pre-header lines, POS modifiers, margin digits, SC -> 5C, Sub Total wrap
    const realReceiptParsed = parseBillText(`
      Theory Cafe & Dessert Bar
      Name: 3
      Bill No.: 102
      Item Qty. Price Amount
      French Fries (Classic) 2 280.00 560.00
      Cortado 1 220.00 220.00 3
      Arrabiata 2 580.00 1160.00
      Type Of Pasta: Penne - 2x0 = 0,
      Pasta: Add Chicken - 2x100 = 200
      Water Bottle 500 Ml 4 30.00 120.00
      Total Qty: 9 Sub Total 2060.00
      5C 103.00
      CGST 2.5% 51.50
      SGST 2.5% 51.50
      Grand Total ₹ 2266.00
      Tip 0.00
    `);
    assert.equal(realReceiptParsed.items.length, 4);
    assert.equal(realReceiptParsed.items[1].name, 'Cortado');
    assert.equal(realReceiptParsed.items[1].qty, 1);
    assert.equal(realReceiptParsed.items[1].unitPricePaise, 22000);
    assert.equal(realReceiptParsed.items[1].amountPaise, 22000);
    assert.equal(realReceiptParsed.taxPaise, 10300);
    assert.equal(realReceiptParsed.tipPaise, 10300);
    assert.equal(realReceiptParsed.totalPaise, 226600);

    // Sequential serial numbers and CASH / CHANGE footer suppression
    const serialParsed = parseBillText(`
      SALKARA HOTEL
      1 | Puttu 3 15.00 45.00
      2 | Vegetable Curry 1 40.00 40.00
      3 Tea 1 15.00 15.00
      Total ₹ 100.00
      Cash ₹ 100.00
      Balance ₹ 0.00
    `);
    assert.deepEqual(
      serialParsed.items.map((it) => ({
        name: it.name,
        qty: it.qty,
        unitPricePaise: it.unitPricePaise,
        amountPaise: it.amountPaise,
      })),
      [
        { name: 'Puttu', qty: 3, unitPricePaise: 1500, amountPaise: 4500 },
        { name: 'Vegetable Curry', qty: 1, unitPricePaise: 4000, amountPaise: 4000 },
        { name: 'Tea', qty: 1, unitPricePaise: 1500, amountPaise: 1500 },
      ]
    );
    assert.equal(serialParsed.totalPaise, 10000);
  });

  it('keeps pending/rejected settlements open and reduces debt only when verified', () => {
    const expenses: Expense[] = [
      {
        id: 'e1',
        groupId: 'g1',
        title: 'Dinner',
        category: 'food',
        amountPaise: 200000,
        paidByMemberId: 'm1',
        splitMode: 'equal',
        date: '2026-11-27',
        notes: '',
        qrImage: '',
        billImage: '',
        items: null,
        taxPaise: 0,
        tipPaise: 0,
        discountPaise: 0,
        recurrence: 'none',
        createdAt: '2026-11-27',
        splits: [
          { id: 's1', expenseId: 'e1', memberId: 'm1', amountPaise: 100000, percentBps: null, shares: null },
          { id: 's2', expenseId: 'e1', memberId: 'm2', amountPaise: 100000, percentBps: null, shares: null },
        ],
      },
    ];

    const pendingOnly: Settlement[] = [
      {
        id: 'st1',
        groupId: 'g1',
        fromMemberId: 'm2',
        toMemberId: 'm1',
        amountPaise: 100000,
        method: 'GPay',
        note: 'Proof uploaded',
        proofImage: 'data:image/png;base64,abc',
        status: 'pending',
        verifiedByMemberId: null,
        verifiedAt: null,
        rejectionReason: '',
        date: '2026-11-27',
        createdAt: '2026-11-27',
      },
    ];

    const pendingLedger = computeGroupLedger(members.slice(0, 2), expenses, pendingOnly);
    assert.equal(pendingLedger.pendingVerificationPaise, 100000);
    assert.equal(pendingLedger.outstandingPaise, 100000);

    const verifiedSettlement: Settlement[] = [{ ...pendingOnly[0], status: 'verified' }];
    const settledLedger = computeGroupLedger(members.slice(0, 2), expenses, verifiedSettlement);
    assert.equal(settledLedger.pendingVerificationPaise, 0);
    assert.equal(settledLedger.outstandingPaise, 0);
  });

  it('cancels debt cycles and computes raw vs simplified transfers', () => {
    const cycleBalanced: MemberBalance[] = [
      { memberId: 'm1', paidPaise: 20000, owedPaise: 20000, settledPaidPaise: 0, settledReceivedPaise: 0, netBalancePaise: 0 },
      { memberId: 'm2', paidPaise: 20000, owedPaise: 20000, settledPaidPaise: 0, settledReceivedPaise: 0, netBalancePaise: 0 },
      { memberId: 'm3', paidPaise: 20000, owedPaise: 20000, settledPaidPaise: 0, settledReceivedPaise: 0, netBalancePaise: 0 },
    ];
    assert.deepEqual(simplifyDebts(cycleBalanced), []);
  });

  it('tracks prepaid pooled budget balance, deducts expenses, and computes refund vs overspend cleanly', () => {
    const poolMembers = members.slice(0, 4); // m1 = Leader
    // Initial ₹24,000 budget pooled with zero deductions -> poolRemainingPaise === 2400000, zero dues
    const initialPool = computeGroupLedger(poolMembers, [], [], {
      groupMode: 'pool',
      budgetPaise: 2400000,
      leaderMemberId: 'm1',
    });
    assert.equal(initialPool.poolBudgetPaise, 2400000);
    assert.equal(initialPool.poolRemainingPaise, 2400000);
    assert.equal(initialPool.outstandingPaise, 0);

    // Leader deducts ₹14,000 across expenses -> ₹10,000 remains in pool, zero dues during trip
    const poolExpenses: Expense[] = [
      {
        id: 'pe1',
        groupId: 'g1',
        title: 'Resort & Scooters',
        category: 'stay',
        amountPaise: 1400000,
        paidByMemberId: 'm1',
        splitMode: 'equal',
        date: '2026-11-27',
        notes: '',
        qrImage: '',
        billImage: '',
        items: null,
        taxPaise: 0,
        tipPaise: 0,
        discountPaise: 0,
        recurrence: 'none',
        createdAt: '2026-11-27',
        splits: poolMembers.map((m) => ({
          id: `ps-${m.id}`,
          expenseId: 'pe1',
          memberId: m.id,
          amountPaise: 350000,
          percentBps: null,
          shares: null,
        })),
      },
    ];
    const midPool = computeGroupLedger(poolMembers, poolExpenses, [], {
      groupMode: 'pool',
      budgetPaise: 2400000,
      leaderMemberId: 'm1',
    });
    assert.equal(midPool.totalSpentPaise, 1400000);
    assert.equal(midPool.poolRemainingPaise, 1000000);
    assert.equal(midPool.outstandingPaise, 0);
    // Non-leaders still hold +₹2,500 refund equity each if trip finishes now
    assert.equal(midPool.balances.find((b) => b.memberId === 'm2')?.netBalancePaise, 250000);

    // Overspending beyond ₹24,000 pool (total deducted ₹28,000 -> -₹4,000) activates ₹1,000/member owed to Leader
    const overExpenses: Expense[] = [
      ...poolExpenses,
      {
        ...poolExpenses[0],
        id: 'pe2',
        title: 'Extra Boat & Dinner',
        amountPaise: 1400000,
      },
    ];
    const overPool = computeGroupLedger(poolMembers, overExpenses, [], {
      groupMode: 'pool',
      budgetPaise: 2400000,
      leaderMemberId: 'm1',
    });
    assert.equal(overPool.poolRemainingPaise, -400000);
    assert.equal(overPool.outstandingPaise, 300000); // ₹1,000 × 3 non-leaders owed back to Leader m1
    assert.equal(overPool.simplifiedTransfers.length, 3);
    assert.ok(overPool.simplifiedTransfers.every((tr) => tr.toMemberId === 'm1' && tr.amountPaise === 100000));
  });
});
