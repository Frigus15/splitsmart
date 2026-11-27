import type { SplitSmartStore } from './store.ts';
import type { GroupDetail, User } from '../shared/types.ts';

export const DEMO_USERS = [
  { name: 'Aarav', email: 'aarav@splitsmart.in', upiId: 'aarav@okicici' },
  { name: 'Diya', email: 'diya@splitsmart.in', upiId: 'diya@okaxis' },
  { name: 'Rohan', email: 'rohan@splitsmart.in', upiId: 'rohan@ybl' },
  { name: 'Meera', email: 'meera@splitsmart.in', upiId: 'meera@oksbi' },
] as const;

/**
 * Populates demo accounts, "Flat 302 Bills", and "Goa Hackathon Trip" through
 * the uniform SplitSmartStore interface (used by MongoDB startup seeding & demo reset).
 */
export async function seedDemoStore(
  store: SplitSmartStore,
  ensureUser: (name: string, email: string, upiId: string) => Promise<User>
): Promise<GroupDetail> {
  const aaravUser = await ensureUser('Aarav', 'aarav@splitsmart.in', 'aarav@okicici');
  const diyaUser = await ensureUser('Diya', 'diya@splitsmart.in', 'diya@okaxis');
  const rohanUser = await ensureUser('Rohan', 'rohan@splitsmart.in', 'rohan@ybl');
  const meeraUser = await ensureUser('Meera', 'meera@splitsmart.in', 'meera@oksbi');

  const flat = await store.createGroup(
    {
      name: 'Flat 302 Bills',
      emoji: '🏠',
      budgetPaise: 1000000,
      members: [
        { name: 'Rohan', upiId: 'rohan@ybl', userId: rohanUser.id },
        { name: 'Vikram', upiId: 'vikram@okicici' },
        { name: 'Neha', upiId: 'neha@okaxis' },
      ],
    },
    rohanUser
  );
  const [rohan2, vikram, neha] = flat.members;

  await store.createExpense(flat.group.id, {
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

  await store.createExpense(flat.group.id, {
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

  const goa = await store.createGroup(
    {
      name: 'Goa Hackathon Trip',
      emoji: '🌴',
      budgetPaise: 2500000,
      members: [
        { name: 'Aarav', upiId: 'aarav@okicici', userId: aaravUser.id },
        { name: 'Diya', upiId: 'diya@okaxis', userId: diyaUser.id },
        { name: 'Rohan', upiId: 'rohan@ybl', userId: rohanUser.id },
        { name: 'Meera', upiId: 'meera@oksbi', userId: meeraUser.id },
      ],
    },
    aaravUser
  );
  const [aarav, diya, rohan, meera] = goa.members;

  await store.createExpense(goa.group.id, {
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

  await store.createExpense(goa.group.id, {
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

  await store.createExpense(goa.group.id, {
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

  await store.createExpense(goa.group.id, {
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

  await store.createSettlement(goa.group.id, {
    fromMemberId: meera.id,
    toMemberId: aarav.id,
    amountPaise: 150000,
    method: 'UPI',
    note: 'Partial villa share',
    date: '2026-11-25',
    status: 'verified',
  });

  return store.getGroupDetail(goa.group.id);
}
