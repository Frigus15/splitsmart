import {
  ArrowRight,
  KeyRound,
  LogIn,
  Plus,
  QrCode,
  Receipt,
  ScanLine,
  Sparkles,
  Users,
} from 'lucide-react';
import { useI18n } from '../i18n.tsx';
import { AiMascotAvatar } from './AiMascotAvatar.tsx';

export type PendingFeatureAction =
  | 'create'
  | 'join'
  | 'trip'
  | 'ocr'
  | 'expense'
  | 'settle';

export function HomeLanding({
  pendingInviteCode,
  onRequireAuth,
  onOpenSignIn,
}: {
  pendingInviteCode: string | null;
  onRequireAuth: (action: PendingFeatureAction) => void;
  onOpenSignIn: () => void;
}) {
  const { t } = useI18n();

  const featureCards: {
    action: PendingFeatureAction;
    title: string;
    desc: string;
    icon: typeof ScanLine;
    accent: string;
  }[] = [
    {
      action: 'ocr',
      title: t.homeFeatureOcrTitle,
      desc: t.homeFeatureOcrDesc,
      icon: ScanLine,
      accent:
        'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    },
    {
      action: 'expense',
      title: t.homeFeatureExpenseTitle,
      desc: t.homeFeatureExpenseDesc,
      icon: Receipt,
      accent: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    },
    {
      action: 'settle',
      title: t.homeFeatureUpiTitle,
      desc: t.homeFeatureUpiDesc,
      icon: QrCode,
      accent: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
    },
    {
      action: 'join',
      title: t.homeFeatureJoinTitle,
      desc: t.homeFeatureJoinDesc,
      icon: KeyRound,
      accent: 'bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-[#e7e5df] bg-white p-4 shadow-xs sm:p-10 dark:border-slate-800 dark:bg-slate-900">
        <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-emerald-100/60 blur-3xl dark:bg-emerald-900/20" />

        <div className="relative max-w-3xl">
          {pendingInviteCode && (
            <div className="mb-4 inline-flex max-w-full flex-wrap items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
              <KeyRound className="h-3.5 w-3.5 shrink-0" />
              <span>{t.signInInviteBanner(pendingInviteCode)}</span>
              <button
                type="button"
                onClick={onOpenSignIn}
                className="ml-1 rounded-full bg-[#0d6e5c] px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-[#095648]"
              >
                {t.signIn}
              </button>
            </div>
          )}

          <div className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#e7e5df] bg-[#fbfaf7] px-3 py-1 text-[10px] font-bold tracking-wide text-[#0d6e5c] uppercase sm:text-[11px] dark:border-slate-700 dark:bg-slate-800 dark:text-emerald-300">
            <Sparkles className="h-3 w-3 shrink-0" />
            <span className="leading-snug">{t.homeBadge}</span>
          </div>

          <h1 className="mt-4 text-xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
            {t.homeHeroTitle}
          </h1>

          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
            {t.homeHeroSubtitle}
          </p>

          <div className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
            <button
              type="button"
              onClick={() => onRequireAuth('create')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0d6e5c] px-3 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#095648] sm:px-5 sm:py-3 sm:text-sm"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="truncate">{t.newGroup}</span>
            </button>

            <button
              type="button"
              onClick={() => onRequireAuth('join')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 sm:px-4 sm:py-3 sm:text-sm dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
            >
              <KeyRound className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="truncate">{t.joinGroup}</span>
            </button>

            <button
              type="button"
              onClick={() => onRequireAuth('ocr')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2.5 text-xs font-semibold text-slate-800 transition hover:border-emerald-300 hover:bg-white sm:px-4 sm:py-3 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <ScanLine className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="truncate">{t.uploadBill}</span>
            </button>

            <button
              type="button"
              onClick={() => onRequireAuth('trip')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-pink-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:border-pink-300 hover:bg-pink-50/40 sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <AiMascotAvatar size="sm" />
              <span className="truncate">{t.aiTripPlannerBtn}</span>
            </button>
          </div>

          <div className="mt-4 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{t.homeAlreadySignedInPrompt}</span>
            <button
              type="button"
              onClick={onOpenSignIn}
              className="inline-flex items-center gap-1 font-semibold text-[#0d6e5c] hover:underline dark:text-emerald-400"
            >
              <LogIn className="h-3.5 w-3.5" />
              {t.signInCta}
            </button>
          </div>
        </div>
      </section>

      {/* Two Dedicated Modes */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <button
          type="button"
          onClick={() => onRequireAuth('create')}
          className="group flex flex-col justify-between rounded-2xl border border-[#e7e5df] bg-white p-6 text-left shadow-xs transition hover:border-emerald-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                <Users className="h-5 w-5" />
              </span>
              <span className="rounded-full bg-[#f6f5f1] px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {t.homeTryFeatureClick}
              </span>
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
              {t.homeCardSplitterTitle}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 sm:text-sm dark:text-slate-400">
              {t.homeCardSplitterDesc}
            </p>
          </div>
          <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#0d6e5c] group-hover:gap-2 transition-all dark:text-emerald-400">
            <span>{t.homeCardSplitterCta}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onRequireAuth('trip')}
          className="group flex flex-col justify-between rounded-2xl border border-[#e7e5df] bg-white p-6 text-left shadow-xs transition hover:border-emerald-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700"
        >
          <div>
            <div className="flex items-center justify-between">
              <AiMascotAvatar size="md" />
              <span className="rounded-full bg-pink-50 px-2.5 py-0.5 text-[11px] font-semibold text-pink-700 dark:bg-pink-950/60 dark:text-pink-300">
                AI
              </span>
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
              {t.homeCardTripPoolTitle}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 sm:text-sm dark:text-slate-400">
              {t.homeCardTripPoolDesc}
            </p>
          </div>
          <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#0d6e5c] group-hover:gap-2 transition-all dark:text-emerald-400">
            <span>{t.homeCardTripPoolCta}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </div>
        </button>
      </section>

      {/* Feature Preview Grid */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {featureCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.action}
              type="button"
              onClick={() => onRequireAuth(card.action)}
              className="group rounded-2xl border border-[#e7e5df] bg-white p-4 text-left shadow-xs transition hover:border-emerald-300 hover:bg-[#fbfaf7] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700 dark:hover:bg-slate-800/80"
            >
              <div className="flex items-center justify-between">
                <span className={`rounded-lg p-2 ${card.accent}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-600 dark:text-slate-600" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                {card.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {card.desc}
              </p>
            </button>
          );
        })}
      </section>
    </div>
  );
}
