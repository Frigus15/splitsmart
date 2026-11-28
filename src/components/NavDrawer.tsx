import { useEffect, useState } from 'react';
import {
  Bot,
  Handshake,
  KeyRound,
  Languages,
  LogIn,
  Minus,
  Moon,
  Plus,
  ScanLine,
  Sun,
  Trash2,
  UserCheck,
  Wifi,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n.tsx';
import { formatRupees } from '../../shared/splitEngine.ts';
import type { GroupDetail, GroupSummary, User } from '../../shared/types.ts';
import type { PendingFeatureAction } from './HomeLanding.tsx';

export function NavDrawer({
  open,
  onClose,
  currentUser,
  groups,
  activeGroupId,
  detail,
  liveConnected,
  darkMode,
  onToggleDarkMode,
  onOpenAuth,
  onPromptSignInFor,
  onSelectGroup,
  onDeleteGroup,
  onOpenCreateGroup,
  onOpenJoinGroup,
  onOpenExpense,
  onOpenOcr,
  onOpenSettle,
  onOpenTripPlanner,
}: {
  open: boolean;
  onClose: () => void;
  currentUser: User | null;
  groups: GroupSummary[];
  activeGroupId: string | null;
  detail: GroupDetail | null;
  liveConnected: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenAuth: () => void;
  onPromptSignInFor: (action: PendingFeatureAction) => void;
  onSelectGroup: (groupId: string) => void;
  onDeleteGroup: (group: GroupSummary) => void;
  onOpenCreateGroup: () => void;
  onOpenJoinGroup: () => void;
  onOpenExpense: () => void;
  onOpenOcr: () => void;
  onOpenSettle: () => void;
  onOpenTripPlanner: () => void;
}) {
  const { lang, setLang, t } = useI18n();
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setVisible(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
    setVisible(false);
    const timer = window.setTimeout(() => setMounted(false), 300);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  const closeAnd = (fn: () => void) => {
    onClose();
    fn();
  };

  const isPoolGroup = detail?.group.groupMode === 'pool';

  return (
    <div
      className={`no-print fixed inset-0 z-50 flex justify-end ${
        visible ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label={t.menuCloseLabel}
        onClick={onClose}
        className={`fixed inset-0 bg-slate-900/45 backdrop-blur-xs transition-opacity duration-300 ease-out ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Drawer Panel */}
      <aside
        aria-label={t.menuOpenLabel}
        className={`relative z-10 flex h-full w-[min(86vw,340px)] flex-col overflow-x-hidden overflow-y-auto border-l border-[#e7e5df] bg-white shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform dark:border-slate-800 dark:bg-slate-900 ${
          visible ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e7e5df] px-4 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
              splitsmart
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                liveConnected
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              <Wifi className="h-2.5 w-2.5" />
              {liveConnected ? t.liveSync : t.offlineMode}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.menuCloseLabel}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 p-4">
          {/* Account Section */}
          <div>
            <div className="mb-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              {t.menuAccountSection}
            </div>
            <button
              type="button"
              onClick={() => closeAnd(onOpenAuth)}
              className={`flex w-full items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                currentUser
                  ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950 hover:bg-emerald-100/80 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100'
                  : 'border-[#e7e5df] bg-[#fbfaf7] text-slate-800 hover:border-emerald-300 hover:bg-emerald-50/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
              }`}
            >
              {currentUser ? (
                <>
                  <UserCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{currentUser.name}</div>
                    <div className="truncate text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      {t.myAccount}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4 shrink-0 text-[#0d6e5c] dark:text-emerald-400" />
                  <span>{t.signInCta}</span>
                </>
              )}
            </button>
          </div>

          {/* Actions Section */}
          <div>
            <div className="mb-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              {t.menuActionsSection}
            </div>
            <div className="space-y-1.5">
              {(!currentUser || detail) && (
                <>
                  <button
                    type="button"
                    disabled={Boolean(currentUser && (!detail || detail.members.length === 0))}
                    onClick={() =>
                      closeAnd(() =>
                        currentUser ? onOpenExpense() : onPromptSignInFor('expense')
                      )
                    }
                    className="flex w-full items-center gap-2.5 rounded-xl bg-[#0d6e5c] px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#095648] disabled:opacity-50"
                  >
                    {isPoolGroup ? (
                      <Minus className="h-4 w-4 shrink-0" />
                    ) : (
                      <Plus className="h-4 w-4 shrink-0" />
                    )}
                    <span>{isPoolGroup ? t.deductExpense : t.addExpense}</span>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(currentUser && (!detail || detail.members.length === 0))}
                    onClick={() =>
                      closeAnd(() =>
                        currentUser ? onOpenOcr() : onPromptSignInFor('ocr')
                      )
                    }
                    className="flex w-full items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                  >
                    <ScanLine className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                    <span>{isPoolGroup ? t.deductBillBtn : t.uploadBill}</span>
                  </button>

                  {(!currentUser || !isPoolGroup) && (
                    <button
                      type="button"
                      disabled={Boolean(currentUser && (!detail || detail.members.length < 2))}
                      onClick={() =>
                        closeAnd(() =>
                          currentUser ? onOpenSettle() : onPromptSignInFor('settle')
                        )
                      }
                      className="flex w-full items-center gap-2.5 rounded-xl border border-[#e7e5df] bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition hover:border-emerald-300 hover:bg-emerald-50/40 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <Handshake className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                      <span>{t.settleUp}</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() =>
                  closeAnd(() =>
                    currentUser ? onOpenTripPlanner() : onPromptSignInFor('trip')
                  )
                }
                className="flex w-full items-center gap-2.5 rounded-xl border border-pink-200 bg-pink-50/60 px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-pink-100/70 dark:border-pink-900/50 dark:bg-pink-950/30 dark:text-pink-100"
              >
                <Bot className="h-4 w-4 shrink-0 text-pink-600 dark:text-pink-400" />
                <span>{t.aiTripPlannerBtn}</span>
              </button>
            </div>
          </div>

          {/* Groups Section */}
          <div>
            <div className="mb-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              {t.menuGroupsSection}
            </div>

            {currentUser && groups.length > 0 && (
              <div className="mb-2.5 space-y-1.5">
                {groups.map((g) => {
                  const active = g.id === activeGroupId;
                  return (
                    <div
                      key={g.id}
                      className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        active
                          ? 'border-emerald-600 bg-[#0d6e5c] text-white'
                          : 'border-[#e7e5df] bg-[#fbfaf7] text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => closeAnd(() => onSelectGroup(g.id))}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span className="shrink-0">{g.emoji}</span>
                        <span className="min-w-0 flex-1 truncate">{g.name}</span>
                        {g.groupMode === 'pool' && (
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                              active
                                ? 'bg-white/20 text-white'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            }`}
                          >
                            {t.tripGroupTag}
                          </span>
                        )}
                        {g.pendingVerifications > 0 && (
                          <span className="shrink-0 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                            {g.pendingVerifications}
                          </span>
                        )}
                        <span
                          className={`shrink-0 text-[11px] tabular-nums ${
                            active ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {g.groupMode === 'pool' && g.budgetPaise
                            ? formatRupees(g.budgetPaise - g.totalSpentPaise)
                            : formatRupees(g.totalSpentPaise)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteGroup(g)}
                        className={`shrink-0 rounded p-1 transition ${
                          active
                            ? 'text-white/75 hover:bg-white/20 hover:text-white'
                            : 'text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                        }`}
                        title={t.delete}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  closeAnd(() =>
                    currentUser ? onOpenCreateGroup() : onPromptSignInFor('create')
                  )
                }
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.newGroup}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  closeAnd(() =>
                    currentUser ? onOpenJoinGroup() : onPromptSignInFor('join')
                  )
                }
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              >
                <KeyRound className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.joinGroup}</span>
              </button>
            </div>
          </div>

          {/* Preferences Section */}
          <div className="border-t border-[#efede8] pt-4 dark:border-slate-800">
            <div className="mb-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              {t.menuPreferencesSection}
            </div>
            <div className="space-y-2.5">
              {/* Theme Switch */}
              <div className="flex items-center justify-between rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 dark:border-slate-800 dark:bg-slate-800/60">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t.themeLabel}
                </span>
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#e7e5df] bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  {darkMode ? (
                    <>
                      <Sun className="h-3.5 w-3.5 text-amber-500" />
                      <span>{t.lightModeLabel}</span>
                    </>
                  ) : (
                    <>
                      <Moon className="h-3.5 w-3.5 text-slate-600" />
                      <span>{t.darkModeLabel}</span>
                    </>
                  )}
                </button>
              </div>

              {/* Language Switch */}
              <div className="flex items-center justify-between rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 dark:border-slate-800 dark:bg-slate-800/60">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Languages className="h-3.5 w-3.5 text-slate-500" />
                  <span>{t.languageLabel}</span>
                </span>
                <div
                  className="inline-flex rounded-lg border border-[#e7e5df] bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
                  role="group"
                  aria-label="Language selector"
                >
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                      lang === 'en'
                        ? 'bg-[#0d6e5c] text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('hi')}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                      lang === 'hi'
                        ? 'bg-[#0d6e5c] text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    हिन्दी
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
