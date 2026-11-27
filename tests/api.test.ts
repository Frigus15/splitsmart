import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import zlib from 'node:zlib';
import { SplitSmartDB } from '../server/db.ts';
import { shutdownOcrWorker } from '../server/ocr.ts';
import { createApiApp } from '../server/routes.ts';
import type { GroupDetail, GroupSummary, OcrBillResult, Settlement, TripPlanResponse, User } from '../shared/types.ts';

const GLYPHS: Record<string, string[]> = {
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00100', '00100'],
  '0': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  A: ['00100', '01010', '10001', '11111', '10001', '10001', '10001'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  M: ['10001', '11011', '10101', '10001', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  X: ['10001', '01010', '00100', '00100', '00100', '01010', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
};

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderReceiptPng(lines: string[]): string {
  const scale = 4;
  const charW = 7 * scale;
  const lineH = 12 * scale;
  const pad = 32;
  const maxCols = Math.max(...lines.map((l) => l.length));
  const width = pad * 2 + maxCols * charW;
  const height = pad * 2 + lines.length * lineH;

  const raw = Buffer.alloc((width + 1) * height, 255);
  for (let y = 0; y < height; y++) raw[y * (width + 1)] = 0;

  lines.forEach((line, rowIdx) => {
    const startY = pad + rowIdx * lineH;
    for (let ci = 0; ci < line.length; ci++) {
      const glyph = GLYPHS[line[ci]] ?? GLYPHS[' '];
      const startX = pad + ci * charW;
      for (let gy = 0; gy < 7; gy++) {
        for (let gx = 0; gx < 5; gx++) {
          if (glyph[gy][gx] !== '1') continue;
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              const px = startX + gx * scale + sx;
              const py = startY + gy * scale + sy;
              raw[py * (width + 1) + 1 + px] = 0;
            }
          }
        }
      }
    }
  });

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;

  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

describe('splitsmart API integration', () => {
  let db: SplitSmartDB;
  let server: Server;
  let baseUrl: string;

  before(async () => {
    db = new SplitSmartDB(':memory:');
    const app = createApiApp(db);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await shutdownOcrWorker();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });

  it('requires sign-in to create/view groups and reveals seeded demo groups only after demo sign-in', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; service: string; database: string };
    assert.equal(health.ok, true);
    assert.equal(health.database, 'sqlite');

    // Without sign-in: zero groups visible and creating/joining must return 401
    const anonListRes = await fetch(`${baseUrl}/api/groups`);
    assert.equal(anonListRes.status, 200);
    const anonList = (await anonListRes.json()) as { groups: GroupSummary[] };
    assert.equal(anonList.groups.length, 0);

    const anonCreateRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unauthorized Group', members: [{ name: 'Ghost' }] }),
    });
    assert.equal(anonCreateRes.status, 401);

    const anonJoinRes = await fetch(`${baseUrl}/api/groups/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'SS-0000' }),
    });
    assert.equal(anonJoinRes.status, 401);

    // Signing in as demo user Aarav reveals Goa Hackathon Trip
    const demoLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'aarav@splitsmart.in', password: 'demo1234' }),
    });
    assert.equal(demoLoginRes.status, 200);
    const demoAuth = (await demoLoginRes.json()) as { token: string };

    const listRes = await fetch(`${baseUrl}/api/groups`, {
      headers: { Authorization: `Bearer ${demoAuth.token}` },
    });
    const { groups } = (await listRes.json()) as { groups: GroupSummary[] };
    assert.ok(groups.length >= 1);
    assert.equal(groups[0].name, 'Goa Hackathon Trip');
    assert.match(groups[0].groupCode, /^SS-[A-Z0-9]{4}$/);
  });

  it('supports user signup/signin, QR screenshot upload, payment proof upload, and payee verification', async () => {
    // 1. User A signs up with saved QR screenshot
    const signupA = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Alice',
        email: 'alice@test.in',
        password: 'pass1234',
        upiId: 'alice@okicici',
        qrImage: 'data:image/png;base64,ALICE_QR',
      }),
    });
    assert.equal(signupA.status, 201);
    const authA = (await signupA.json()) as { user: User; token: string };

    // Fresh user starts with 0 groups
    const aliceInitial = (await (
      await fetch(`${baseUrl}/api/groups`, {
        headers: { Authorization: `Bearer ${authA.token}` },
      })
    ).json()) as { groups: GroupSummary[] };
    assert.equal(aliceInitial.groups.length, 0);

    // 2. User B signs up
    const signupB = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bob',
        email: 'bob@test.in',
        password: 'pass1234',
      }),
    });
    assert.equal(signupB.status, 201);
    const authB = (await signupB.json()) as { user: User; token: string };

    // 3. Alice creates a private group (automatically gets Alice with her QR screenshot)
    const createRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authA.token}`,
      },
      body: JSON.stringify({
        name: 'Coorg Trip',
        emoji: '🌿',
        members: [{ name: 'Alice' }],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as GroupDetail;
    assert.equal(created.members[0].qrImage, 'data:image/png;base64,ALICE_QR');

    // Unauthenticated & non-member direct group reads should fail with 401
    const anonGet = await fetch(`${baseUrl}/api/groups/${created.group.id}`);
    assert.equal(anonGet.status, 401);
    const bobGetBefore = await fetch(`${baseUrl}/api/groups/${created.group.id}`, {
      headers: { Authorization: `Bearer ${authB.token}` },
    });
    assert.equal(bobGetBefore.status, 401);

    // Bob should NOT see Alice's private group before joining
    const bobListBefore = await fetch(`${baseUrl}/api/groups`, {
      headers: { Authorization: `Bearer ${authB.token}` },
    });
    const { groups: beforeGroups } = (await bobListBefore.json()) as {
      groups: GroupSummary[];
    };
    assert.ok(!beforeGroups.some((g) => g.id === created.group.id));

    // 4. Bob joins via Group ID (passwordless share code while signed in)
    const joinRes = await fetch(`${baseUrl}/api/groups/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authB.token}`,
      },
      body: JSON.stringify({ code: created.group.groupCode }),
    });
    assert.equal(joinRes.status, 200);
    const joined = (await joinRes.json()) as { detail: GroupDetail; added: boolean };
    assert.equal(joined.added, true);
    assert.equal(joined.detail.members.length, 2);

    // Bob now sees Coorg Trip even across fresh logins
    const bobLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bob@test.in', password: 'pass1234' }),
    });
    const bobReauth = (await bobLogin.json()) as { token: string };
    const bobListAfter = await fetch(`${baseUrl}/api/groups`, {
      headers: { Authorization: `Bearer ${bobReauth.token}` },
    });
    const { groups: afterGroups } = (await bobListAfter.json()) as {
      groups: GroupSummary[];
    };
    assert.ok(afterGroups.some((g) => g.id === created.group.id));

    const [alice, bob] = joined.detail.members;

    // 5. Alice adds ₹1,000 expense split equally with Bob + attaches QR screenshot
    const expRes = await fetch(`${baseUrl}/api/groups/${created.group.id}/expenses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authA.token}`,
      },
      body: JSON.stringify({
        title: 'Coffee Estate Homestay',
        category: 'stay',
        amountPaise: 100000,
        paidByMemberId: alice.id,
        splitMode: 'equal',
        qrImage: 'data:image/png;base64,ALICE_EXPENSE_QR',
        date: '2026-11-27',
        participants: [{ memberId: alice.id }, { memberId: bob.id }],
      }),
    });
    assert.equal(expRes.status, 201);

    // 6. Bob pays ₹500 and uploads Payment Proof Screenshot -> status is 'pending'
    const proofRes = await fetch(`${baseUrl}/api/groups/${created.group.id}/settlements`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authB.token}`,
      },
      body: JSON.stringify({
        fromMemberId: bob.id,
        toMemberId: alice.id,
        amountPaise: 50000,
        method: 'GPay',
        proofImage: 'data:image/png;base64,BOB_PAYMENT_SS',
        date: '2026-11-27',
      }),
    });
    assert.equal(proofRes.status, 201);
    const { settlement } = (await proofRes.json()) as { settlement: Settlement };
    assert.equal(settlement.status, 'pending');

    // While pending, Bob still owes ₹500
    const midDetail = (await (
      await fetch(`${baseUrl}/api/groups/${created.group.id}`, {
        headers: { Authorization: `Bearer ${authA.token}` },
      })
    ).json()) as GroupDetail;
    assert.equal(midDetail.ledger.outstandingPaise, 50000);
    assert.equal(midDetail.ledger.pendingVerificationPaise, 50000);

    // Bob trying to verify his own payment to Alice should be rejected (401)
    const bobVerifyAttempt = await fetch(
      `${baseUrl}/api/groups/${created.group.id}/settlements/${settlement.id}/verify`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${authB.token}` },
      }
    );
    assert.equal(bobVerifyAttempt.status, 401);

    // 7. Alice verifies Bob's payment screenshot -> status becomes 'verified' & balance zeroes!
    const aliceVerify = await fetch(
      `${baseUrl}/api/groups/${created.group.id}/settlements/${settlement.id}/verify`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${authA.token}` },
      }
    );
    assert.equal(aliceVerify.status, 200);
    const verified = (await aliceVerify.json()) as { settlement: Settlement };
    assert.equal(verified.settlement.status, 'verified');

    const finalDetail = (await (
      await fetch(`${baseUrl}/api/groups/${created.group.id}`, {
        headers: { Authorization: `Bearer ${authA.token}` },
      })
    ).json()) as GroupDetail;
    assert.equal(finalDetail.ledger.outstandingPaise, 0);
    assert.equal(finalDetail.ledger.pendingVerificationPaise, 0);
  });

  it('extracts expenditure table items from compact and wide-gap bill PNGs via POST /api/ocr', async () => {
    const samplePng = renderReceiptPng(['CHAI CAFE', 'TEA 50.00', 'TAX 10.00']);

    const res = await fetch(`${baseUrl}/api/ocr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: samplePng }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as OcrBillResult;
    assert.ok(data.rawText.includes('50'));
    assert.ok(data.items.some((it) => it.amountPaise === 5000));
    assert.equal(data.taxPaise, 1000);
    assert.equal(data.totalPaise, 6000);

    const widePng = renderReceiptPng(['CAFE', 'TEA                  120.00', 'TAX                  10.00']);
    const wideRes = await fetch(`${baseUrl}/api/ocr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: widePng }),
    });
    assert.equal(wideRes.status, 200);
    const wideData = (await wideRes.json()) as OcrBillResult;
    assert.ok(wideData.items.some((it) => it.amountPaise === 12000));
    assert.equal(wideData.taxPaise, 1000);
    assert.equal(wideData.totalPaise, 13000);

    // 4-column table image with Item, Qty, Price, and Amount columns
    const tablePng = renderReceiptPng([
      'CHAI CAFE',
      'ITEM      QTY   PRICE   AMOUNT',
      'CHAAT     2     100.00  200.00',
      'TAX                     10.00',
    ]);
    const tableRes = await fetch(`${baseUrl}/api/ocr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: tablePng }),
    });
    assert.equal(tableRes.status, 200);
    const tableData = (await tableRes.json()) as OcrBillResult;
    assert.ok(tableData.items.length >= 1);
    assert.equal(tableData.items[0].qty, 2);
    assert.equal(tableData.items[0].unitPricePaise, 10000);
    assert.equal(tableData.items[0].amountPaise, 20000);
    assert.equal(tableData.taxPaise, 1000);
  });

  it('generates rupee trip plans based on budget and number of travellers when signed in', async () => {
    // Requires sign-in
    const unauth = await fetch(`${baseUrl}/api/ai/trip-plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        destination: 'Goa',
        budgetPaise: 2400000,
        travellers: 4,
        days: 3,
      }),
    });
    assert.equal(unauth.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'aarav@splitsmart.in', password: 'demo1234' }),
    });
    const { token } = (await loginRes.json()) as { token: string };

    // Balanced 4-traveller ₹24,000 Goa trip
    const res = await fetch(`${baseUrl}/api/ai/trip-plan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        destination: 'Goa',
        budgetPaise: 2400000,
        travellers: 4,
        days: 3,
        originCity: 'Bengaluru',
        style: 'balanced',
      }),
    });
    assert.equal(res.status, 200);
    const plan = (await res.json()) as TripPlanResponse;
    assert.equal(plan.destination, 'Goa');
    assert.equal(plan.travellers, 4);
    assert.equal(plan.days, 3);
    assert.equal(plan.totalBudgetPaise, 2400000);
    assert.equal(plan.perPersonPaise, 600000);
    assert.equal(plan.itinerary.length, 3);
    assert.equal(plan.budgetBreakdown.length, 4);

    // Very tight budget (₹2,000 for 5 people over 4 days) triggers tight warning + alternatives
    const tightRes = await fetch(`${baseUrl}/api/ai/trip-plan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        destination: 'Goa',
        budgetPaise: 200000,
        travellers: 5,
        days: 4,
      }),
    });
    assert.equal(tightRes.status, 200);
    const tightPlan = (await tightRes.json()) as TripPlanResponse;
    assert.equal(tightPlan.feasibility, 'tight');
    assert.ok(tightPlan.recommendedDestinations.length >= 1);

    // Create a Prepaid Pool group directly from planned ₹24,000 budget with 4 members & deduct from balance
    const poolCreateRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: 'Goa Pool Trip',
        emoji: '🌴',
        budgetPaise: 2400000,
        groupMode: 'pool',
        members: [
          { name: 'Aarav' },
          { name: 'Diya' },
          { name: 'Rohan' },
          { name: 'Meera' },
        ],
      }),
    });
    assert.equal(poolCreateRes.status, 201);
    const poolGroup = (await poolCreateRes.json()) as GroupDetail;
    assert.equal(poolGroup.group.groupMode, 'pool');
    assert.equal(poolGroup.ledger.poolRemainingPaise, 2400000);
    assert.equal(poolGroup.ledger.outstandingPaise, 0);

    // Leader deducts ₹4,000 -> pool remaining drops to ₹20,000
    const deductRes = await fetch(
      `${baseUrl}/api/groups/${poolGroup.group.id}/expenses`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: 'Hotel Advance',
          category: 'stay',
          amountPaise: 400000,
          paidByMemberId: poolGroup.group.leaderMemberId,
          splitMode: 'equal',
          date: '2026-11-27',
          participants: poolGroup.members.map((m) => ({ memberId: m.id })),
        }),
      }
    );
    assert.equal(deductRes.status, 201);

    const updatedPool = (await (
      await fetch(`${baseUrl}/api/groups/${poolGroup.group.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    ).json()) as GroupDetail;
    assert.equal(updatedPool.ledger.poolRemainingPaise, 2000000);
    assert.equal(updatedPool.ledger.totalSpentPaise, 400000);
    assert.equal(updatedPool.ledger.outstandingPaise, 0);

    // Snapshot export preserves all users, groups, expenses, and pool mode for MongoDB migration
    const snapshot = db.exportSnapshot();
    assert.ok(snapshot.users.some((u) => u.email === 'aarav@splitsmart.in'));
    const exportedPool = snapshot.groups.find((g) => g.id === poolGroup.group.id);
    assert.equal(exportedPool?.groupMode, 'pool');
    assert.equal(exportedPool?.budgetPaise, 2400000);
    assert.ok(snapshot.expenses.some((e) => e.groupId === poolGroup.group.id && e.amountPaise === 400000));
  });
});
