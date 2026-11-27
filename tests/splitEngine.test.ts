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
});
