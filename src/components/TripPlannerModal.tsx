import { useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  Lightbulb,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../api/client.ts';
import { useI18n } from '../i18n.tsx';
import { AiMascotAvatar } from './AiMascotAvatar.tsx';
import { formatRupees, parseRupeesToPaise } from '../../shared/splitEngine.ts';
import type { GroupMode, TripPlanResponse, TripStyle } from '../../shared/types.ts';
import { CATEGORY_META } from '../../shared/types.ts';

const QUICK_DESTINATIONS = ['Goa', 'Manali', 'Jaipur', 'Rishikesh', 'Coorg', 'Surprise me'];
const QUICK_BUDGETS = [10000, 25000, 50000, 100000];
const QUICK_TWEAKS = ['Cheaper stay', 'Vegetarian food', 'More adventure', 'Chill cafes'];

export function TripPlannerModal({
  currentUserName,
  onClose,
  onCreateGroupFromPlan,
}: {
  currentUserName: string;
  onClose: () => void;
  onCreateGroupFromPlan: (payload: {
    name: string;
    emoji: string;
    budgetPaise: number;
    groupMode: GroupMode;
    members: Array<{ name: string }>;
  }) => Promise<void>;
}) {
  const { t } = useI18n();

  const [destination, setDestination] = useState('Goa');
  const [budgetStr, setBudgetStr] = useState('25000');
  const [travellers, setTravellers] = useState(4);
  const [days, setDays] = useState(3);
  const [originCity, setOriginCity] = useState('');
  const [style, setStyle] = useState<TripStyle>('balanced');
  const [notes, setNotes] = useState('');
  const [travellerNamesStr, setTravellerNamesStr] = useState(currentUserName);

  const [busy, setBusy] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [plan, setPlan] = useState<TripPlanResponse | null>(null);

  const runPlan = async (overrideDest?: string, overrideNotes?: string) => {
    const destToUse = overrideDest !== undefined ? overrideDest : destination;
    const notesToUse = overrideNotes !== undefined ? overrideNotes : notes;
    const budgetPaise = parseRupeesToPaise(budgetStr || '0');
    if (!Number.isFinite(budgetPaise) || budgetPaise < 10000) {
      setError('Enter a valid trip budget of at least ₹100.');
      return;
    }

    setError('');
    setBusy(true);
    try {
      const result = await api.planTrip({
        destination: destToUse === 'Surprise me' ? '' : destToUse.trim(),
        budgetPaise,
        travellers,
        days,
        originCity: originCity.trim() || undefined,
        style,
        notes: notesToUse.trim() || undefined,
      });
      setPlan(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate trip plan');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runPlan();
  };

  const buildMemberList = (count: number): Array<{ name: string }> => {
    const typed = travellerNamesStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const list: string[] = [];
    if (currentUserName.trim()) {
      list.push(currentUserName.trim());
    }
    for (const name of typed) {
      if (!list.some((existing) => existing.toLowerCase() === name.toLowerCase())) {
        list.push(name);
      }
    }
    let idx = list.length + 1;
    while (list.length < count) {
      list.push(`Traveller ${idx}`);
      idx += 1;
    }
    return list.slice(0, Math.max(1, count)).map((name) => ({ name }));
  };

  const copyPlanText = async () => {
    if (!plan) return;
    const lines = [
      `${plan.suggestedEmoji} *${plan.destination} — ${plan.days} Days (${plan.travellers} Travellers)*`,
      `Budget: ${formatRupees(plan.totalBudgetPaise)} (${formatRupees(plan.perPersonPaise)}/person)`,
      `Tier: ${plan.recommendedTier}`,
      '',
      '💸 *Budget Breakdown:*',
      ...plan.budgetBreakdown.map(
        (b) => `• ${b.label}: ${formatRupees(b.totalPaise)} (${formatRupees(b.perPersonPaise)}/person)`
      ),
      '',
      '🗓️ *Itinerary:*',
      ...plan.itinerary.flatMap((d) => [
        `*Day ${d.day}: ${d.title}* (~${formatRupees(d.dayTotalPaise)})`,
        ...d.activities.map((a) => `  - ${a.time}: ${a.title}`),
      ]),
    ];
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCreateGroup = async () => {
    if (!plan) return;
    setCreatingGroup(true);
    setError('');
    try {
      await onCreateGroupFromPlan({
        name: `${plan.destination} Trip`,
        emoji: plan.suggestedEmoji || '✈️',
        budgetPaise: plan.totalBudgetPaise,
        groupMode: 'pool',
        members: buildMemberList(plan.travellers),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create trip group');
    } finally {
      setCreatingGroup(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2.5 backdrop-blur-xs sm:p-5">
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e7e5df] px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <AiMascotAvatar size="md" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t.aiTripTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.aiTripSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 overflow-y-auto overflow-x-hidden lg:grid-cols-12">
          {/* Left Form */}
          <form
            onSubmit={handleSubmit}
            className="space-y-4 border-b border-[#e7e5df] bg-[#fbfaf7] p-4 sm:p-5 lg:col-span-5 lg:border-r lg:border-b-0 dark:border-slate-800 dark:bg-slate-950/60"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.destinationLabel}
              </label>
              <div className="relative mt-1">
                <MapPin className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder={t.destinationPlaceholder}
                  className="w-full rounded-xl border border-[#e7e5df] bg-white py-2 pr-3 pl-8 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {QUICK_DESTINATIONS.map((dest) => {
                  const active = destination.toLowerCase() === dest.toLowerCase();
                  return (
                    <button
                      key={dest}
                      type="button"
                      onClick={() => setDestination(dest)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                        active
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200'
                          : 'border-[#e7e5df] bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {dest === 'Surprise me' ? t.surpriseMe : dest}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.tripBudgetLabel}
              </label>
              <div className="relative mt-1">
                <Wallet className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="number"
                  min="100"
                  step="100"
                  required
                  value={budgetStr}
                  onChange={(e) => setBudgetStr(e.target.value)}
                  className="w-full rounded-xl border border-[#e7e5df] bg-white py-2 pr-3 pl-8 text-sm font-bold tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {QUICK_BUDGETS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setBudgetStr(String(amt))}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums transition ${
                      Number(budgetStr) === amt
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200'
                        : 'border-[#e7e5df] bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    ₹{amt.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.travellersLabel}
                </label>
                <div className="mt-1 flex items-center rounded-xl border border-[#e7e5df] bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setTravellers((v) => Math.max(1, v - 1))}
                    className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={travellers}
                    onChange={(e) =>
                      setTravellers(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                    }
                    className="w-full bg-transparent text-center text-sm font-bold tabular-nums focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setTravellers((v) => Math.min(50, v + 1))}
                    className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.daysLabel}
                </label>
                <div className="mt-1 flex items-center rounded-xl border border-[#e7e5df] bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setDays((v) => Math.max(1, v - 1))}
                    className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    value={days}
                    onChange={(e) =>
                      setDays(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
                    }
                    className="w-full bg-transparent text-center text-sm font-bold tabular-nums focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setDays((v) => Math.min(30, v + 1))}
                    className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.startingCityLabel}
                </label>
                <input
                  type="text"
                  value={originCity}
                  onChange={(e) => setOriginCity(e.target.value)}
                  placeholder={t.startingCityPlaceholder}
                  className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.tripVibeLabel}
                </label>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value as TripStyle)}
                  className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-white px-3 py-2 text-xs font-semibold focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {(Object.keys(t.vibeLabels) as TripStyle[]).map((k) => (
                    <option key={k} value={k}>
                      {t.vibeLabels[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.travellerNamesLabel}
              </label>
              <input
                type="text"
                value={travellerNamesStr}
                onChange={(e) => setTravellerNamesStr(e.target.value)}
                placeholder={t.travellerNamesPlaceholder}
                className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.tripNotesLabel}
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t.tripNotesPlaceholder}
                className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {QUICK_TWEAKS.map((tweak) => (
                  <button
                    key={tweak}
                    type="button"
                    onClick={() => {
                      const next = notes.trim() ? `${notes.trim()}, ${tweak}` : tweak;
                      setNotes(next);
                      if (plan) void runPlan(undefined, next);
                    }}
                    className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    + {tweak}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0d6e5c] px-5 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-[#095648] disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t.generatingTrip}
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  {t.generateTripBtn}
                </>
              )}
            </button>
          </form>

          {/* Right Output */}
          <div className="flex flex-col justify-between p-6 lg:col-span-7">
            {!plan ? (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-pink-200 bg-[#fbfaf7] p-8 text-center dark:border-pink-900/50 dark:bg-slate-950/40">
                <AiMascotAvatar size="xl" speechText={t.aiRobotPrompt} />
                <p className="mt-4 max-w-sm text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.aiEmptyHint}
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Summary Header Card */}
                <div className="rounded-2xl border border-[#e7e5df] bg-[#fbfaf7] p-4 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-3xl">{plan.suggestedEmoji}</span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                            {plan.destination}
                          </h3>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              plan.feasibility === 'comfortable'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200'
                                : plan.feasibility === 'tight'
                                ? 'bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-200'
                                : 'bg-teal-100 text-teal-900 dark:bg-teal-900 dark:text-teal-200'
                            }`}
                          >
                            {t.feasibilityLabels[plan.feasibility]}
                          </span>
                          <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                            {plan.source === 'gemini' ? 'Gemini AI' : 'Smart Rupee AI'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {plan.summary}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-white p-2.5 ring-1 ring-[#e7e5df] dark:bg-slate-900 dark:ring-slate-800">
                      <div className="text-[10px] font-semibold text-slate-500 uppercase">
                        {t.estimatedTotalLabel}
                      </div>
                      <div className="mt-0.5 text-sm font-extrabold text-slate-900 tabular-nums dark:text-white">
                        {formatRupees(plan.estimatedTotalPaise)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white p-2.5 ring-1 ring-[#e7e5df] dark:bg-slate-900 dark:ring-slate-800">
                      <div className="text-[10px] font-semibold text-slate-500 uppercase">
                        {t.perPersonLabel} ({plan.travellers})
                      </div>
                      <div className="mt-0.5 text-sm font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400">
                        {formatRupees(plan.perPersonPaise)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white p-2.5 ring-1 ring-[#e7e5df] dark:bg-slate-900 dark:ring-slate-800">
                      <div className="text-[10px] font-semibold text-slate-500 uppercase">
                        {t.perDayPersonLabel}
                      </div>
                      <div className="mt-0.5 text-sm font-extrabold text-slate-900 tabular-nums dark:text-white">
                        {formatRupees(plan.perPersonPerDayPaise)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 rounded-xl bg-white px-3 py-2 text-xs text-slate-700 ring-1 ring-[#e7e5df] dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-800">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {plan.recommendedTier}:{' '}
                    </span>
                    {plan.feasibilityNote}
                  </div>
                </div>

                {/* Category Breakdown */}
                <div>
                  <h4 className="mb-2 text-xs font-bold tracking-wide text-slate-700 uppercase dark:text-slate-300">
                    {t.budgetAllocationTitle}
                  </h4>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {plan.budgetBreakdown.map((item) => {
                      const meta = CATEGORY_META[item.category] ?? CATEGORY_META.other;
                      return (
                        <div
                          key={item.category}
                          className="rounded-xl border border-[#e7e5df] bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: meta.color }}
                              />
                              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                {item.label}
                              </span>
                            </div>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {item.sharePercent}%
                            </span>
                          </div>
                          <div className="mt-1 flex items-baseline justify-between text-xs">
                            <span className="font-extrabold text-slate-900 tabular-nums dark:text-white">
                              {formatRupees(item.totalPaise)}
                            </span>
                            <span className="text-[11px] font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                              {formatRupees(item.perPersonPaise)} / person
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {item.tip}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Day-by-Day Itinerary */}
                <div>
                  <h4 className="mb-2 text-xs font-bold tracking-wide text-slate-700 uppercase dark:text-slate-300">
                    {t.itineraryTitle}
                  </h4>
                  <div className="space-y-2.5">
                    {plan.itinerary.map((dayPlan) => (
                      <div
                        key={dayPlan.day}
                        className="rounded-2xl border border-[#e7e5df] bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                            Day {dayPlan.day}: {dayPlan.title}
                          </span>
                          <span className="text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                            {formatRupees(dayPlan.dayTotalPaise)}
                          </span>
                        </div>
                        <div className="mt-2 space-y-1.5">
                          {dayPlan.activities.map((act, idx) => (
                            <div
                              key={idx}
                              className="flex items-start justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="mr-1.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  {act.time}
                                </span>
                                <span className="font-semibold text-slate-800 dark:text-slate-200">
                                  {act.title}
                                </span>
                                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {act.detail}
                                </p>
                              </div>
                              <span className="shrink-0 font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                                {formatRupees(act.estimatedCostPaise)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Tips & Alternative Budget Destinations */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[#e7e5df] bg-[#fbfaf7] p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                      <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                      {t.moneySavingTipsTitle}
                    </div>
                    <ul className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                      {plan.moneySavingTips.map((tip, i) => (
                        <li key={i}>• {tip}</li>
                      ))}
                    </ul>
                  </div>

                  {plan.recommendedDestinations.length > 0 && (
                    <div className="rounded-2xl border border-[#e7e5df] bg-[#fbfaf7] p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                        <Compass className="h-3.5 w-3.5 text-emerald-600" />
                        {t.otherFitDestinations}
                      </div>
                      <div className="mt-2 space-y-1.5">
                        {plan.recommendedDestinations.map((alt) => (
                          <button
                            key={alt.name}
                            type="button"
                            onClick={() => {
                              setDestination(alt.name);
                              void runPlan(alt.name);
                            }}
                            className="flex w-full items-center justify-between rounded-xl border border-[#e7e5df] bg-white px-2.5 py-1.5 text-left text-[11px] transition hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900"
                          >
                            <div>
                              <span className="font-bold text-slate-900 dark:text-slate-100">
                                {alt.emoji} {alt.name}
                              </span>
                              <div className="text-[10px] text-slate-500">{alt.reason}</div>
                            </div>
                            <span className="shrink-0 font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                              ~{formatRupees(alt.estimatedTotalPaise)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Create Separate Trip Budget Group */}
            {plan && (
              <div className="mt-5 space-y-3 border-t border-[#e7e5df] pt-4 dark:border-slate-800">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-medium text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                  {t.tripSeparateGroupHint}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => void copyPlanText()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7e5df] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? t.copied : t.copyTripPlanBtn}
                  </button>

                  <button
                    type="button"
                    disabled={creatingGroup}
                    onClick={() => void handleCreateGroup()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d6e5c] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#095648] disabled:opacity-50"
                  >
                    <Users className="h-3.5 w-3.5" />
                    {creatingGroup ? t.creatingGroupFromPlan : t.createSeparateTripBtn}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
