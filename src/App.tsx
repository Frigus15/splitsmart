import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  Clock,
  Copy,
  Download,
  Handshake,
  IndianRupee,
  KeyRound,
  Languages,
  LayoutList,
  Link2,
  LogIn,
  Moon,
  Plus,
  Printer,
  ScanLine,
  Share2,
  Sun,
  Trash2,
  UserCheck,
  Wifi,
} from 'lucide-react';
import { api, subscribeGroupEvents } from './api/client.ts';
import { ActivityLogPanel } from './components/ActivityLogPanel.tsx';
import { AnalyticsPanel } from './components/AnalyticsPanel.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { BalancePanel } from './components/BalancePanel.tsx';
import { BillOcrModal } from './components/BillOcrModal.tsx';
import { ExpenseList } from './components/ExpenseList.tsx';
import { ExpenseModal } from './components/ExpenseModal.tsx';
import {
  CreateGroupModal,
  JoinGroupModal,
  MembersModal,
} from './components/GroupModals.tsx';
import { SettleModal } from './components/SettleModal.tsx';
import { SummaryStrip } from './components/SummaryStrip.tsx';
import { UpiQrModal } from './components/UpiQrModal.tsx';
import { VerifyProofModal } from './components/VerifyProofModal.tsx';
import { useI18n } from './i18n.tsx';
import { formatRupees } from '../shared/splitEngine.ts';
import type {
  DebtTransfer,
  Expense,
  ExpensePayload,
  GroupDetail,
  GroupSummary,
  Settlement,
  User,
} from '../shared/types.ts';

export function App() {
  const { lang, setLang, t } = useI18n();
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('splitsmart_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState('');
  const [liveConnected, setLiveConnected] = useState(false);
  const [copiedType, setCopiedType] = useState<'id' | 'link' | null>(null);

  const [activeTab, setActiveTab] = useState<'ledger' | 'analytics' | 'activity'>(
    'ledger'
  );
  const [viewingMemberId, setViewingMemberId] = useState<string | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [ocrModalOpen, setOcrModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [settleModalOpen, setSettleModalOpen] = useState(false);
  const [initialTransfer, setInitialTransfer] = useState<DebtTransfer | null>(null);
  const [upiTransfer, setUpiTransfer] = useState<DebtTransfer | null>(null);
  const [inspectingSettlement, setInspectingSettlement] = useState<Settlement | null>(
    null
  );
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [joinGroupOpen, setJoinGroupOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('splitsmart_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? '' : curr)), 2800);
  }, []);

  const syncUrlCode = (groupCode?: string) => {
    if (!groupCode) return;
    const url = new URL(window.location.href);
    url.searchParams.set('code', groupCode);
    window.history.replaceState({}, '', url.toString());
  };

  const refreshData = useCallback(
    async (targetGroupId?: string | null, userOverride?: User | null) => {
      try {
        const { groups: list } = await api.listGroups();
        setGroups(list);

        const chosenId =
          targetGroupId && list.some((g) => g.id === targetGroupId)
            ? targetGroupId
            : list[0]?.id ?? null;

        setActiveGroupId(chosenId);

        if (chosenId) {
          const groupDetail = await api.getGroup(chosenId);
          setDetail(groupDetail);
          syncUrlCode(groupDetail.group.groupCode);

          const activeUser = userOverride !== undefined ? userOverride : currentUser;
          setViewingMemberId((curr) => {
            if (curr && groupDetail.members.some((m) => m.id === curr)) return curr;
            if (activeUser) {
              const linked = groupDetail.members.find((m) => m.userId === activeUser.id);
              if (linked) return linked.id;
            }
            return null;
          });
        } else {
          setDetail(null);
          setViewingMemberId(null);
        }
        setErrorMsg('');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : t.unableToConnect);
      } finally {
        setLoading(false);
      }
    },
    [t.unableToConnect, currentUser]
  );

  useEffect(() => {
    const bootstrap = async () => {
      try {
        const { user } = await api.getMe();
        setCurrentUser(user);
        const codeParam = new URLSearchParams(window.location.search).get('code');
        if (codeParam) {
          try {
            const byCode = await api.getGroupByCode(codeParam);
            await refreshData(byCode.group.id, user);
            return;
          } catch {
            // fallback to default list
          }
        }
        await refreshData(null, user);
      } catch {
        await refreshData(null, null);
      }
    };
    void bootstrap();
  }, []); // initial mount

  // Real-time Server-Sent Events subscription
  useEffect(() => {
    if (!activeGroupId) return;
    return subscribeGroupEvents(
      activeGroupId,
      () => {
        void refreshData(activeGroupId);
      },
      setLiveConnected
    );
  }, [activeGroupId, refreshData]);

  // Keyboard shortcuts: "n" to add expense, "b" to scan bill
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (
        authModalOpen ||
        expenseModalOpen ||
        ocrModalOpen ||
        settleModalOpen ||
        upiTransfer ||
        inspectingSettlement ||
        createGroupOpen ||
        joinGroupOpen ||
        membersOpen
      ) {
        return;
      }
      if (e.key === 'n' && detail?.members.length) {
        e.preventDefault();
        setEditingExpense(null);
        setExpenseModalOpen(true);
      } else if (e.key === 'b' && detail?.members.length) {
        e.preventDefault();
        setOcrModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    detail,
    authModalOpen,
    expenseModalOpen,
    ocrModalOpen,
    settleModalOpen,
    upiTransfer,
    inspectingSettlement,
    createGroupOpen,
    joinGroupOpen,
    membersOpen,
  ]);

  const handleSaveExpense = async (payload: ExpensePayload, editingId?: string) => {
    if (!activeGroupId) return;
    if (editingId) {
      await api.updateExpense(activeGroupId, editingId, payload);
      showToast(t.toastExpenseUpdated);
    } else {
      await api.createExpense(activeGroupId, payload);
      showToast(t.toastExpenseAdded);
    }
    await refreshData(activeGroupId);
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!activeGroupId) return;
    await api.deleteExpense(activeGroupId, expenseId);
    showToast(t.toastExpenseDeleted);
    await refreshData(activeGroupId);
  };

  const handleRepeatExpense = async (expenseId: string) => {
    if (!activeGroupId) return;
    await api.repeatExpense(activeGroupId, expenseId);
    showToast(t.toastExpenseRepeated);
    await refreshData(activeGroupId);
  };

  const handleCreateSettlement = async (payload: {
    fromMemberId: string;
    toMemberId: string;
    amountPaise: number;
    method: string;
    note?: string;
    proofImage?: string;
    date: string;
  }) => {
    if (!activeGroupId) return;
    await api.createSettlement(activeGroupId, payload);
    showToast(payload.proofImage ? t.toastPaymentSubmitted : t.toastPaymentRecorded);
    await refreshData(activeGroupId);
  };

  const handleVerifySettlement = async (settlementId: string) => {
    if (!activeGroupId) return;
    await api.verifySettlement(activeGroupId, settlementId);
    showToast(t.toastPaymentVerified);
    await refreshData(activeGroupId);
  };

  const handleRejectSettlement = async (settlementId: string, reason?: string) => {
    if (!activeGroupId) return;
    await api.rejectSettlement(activeGroupId, settlementId, reason);
    showToast(t.toastPaymentRejected);
    await refreshData(activeGroupId);
  };

  const handleDeleteSettlement = async (settlementId: string) => {
    if (!activeGroupId) return;
    await api.deleteSettlement(activeGroupId, settlementId);
    showToast(t.toastPaymentRemoved);
    await refreshData(activeGroupId);
  };

  const copyGroupValue = async (type: 'id' | 'link', value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 1800);
  };

  const copySummaryToClipboard = async () => {
    if (!detail) return;
    const memberMap = new Map(detail.members.map((m) => [m.id, m.name]));
    const lines = [
      `${detail.group.emoji} *${detail.group.name}* (splitsmart · ID: ${detail.group.groupCode})`,
      `${t.totalGroupSpend}: ${formatRupees(detail.ledger.totalSpentPaise)}`,
      '',
      detail.ledger.simplifiedTransfers.length === 0
        ? `✅ ${t.everyoneSquaredUp}`
        : `💸 ${t.whoOwesWhom}:`,
      ...detail.ledger.simplifiedTransfers.map(
        (tr) =>
          `• ${memberMap.get(tr.fromMemberId) ?? 'Member'} → ${
            memberMap.get(tr.toMemberId) ?? 'Member'
          }: ${formatRupees(tr.amountPaise)}`
      ),
      '',
      `Join: ${window.location.origin}/?code=${detail.group.groupCode}`,
    ];
    await navigator.clipboard.writeText(lines.join('\n'));
    showToast(t.toastSummaryCopied);
  };

  const defaultPayerId =
    (currentUser && detail?.members.find((m) => m.userId === currentUser.id)?.id) ||
    viewingMemberId ||
    detail?.members[0]?.id;

  return (
    <div className="min-h-screen bg-[#f6f5f1] text-slate-900 dark:bg-[#0b1117] dark:text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-[#e7e5df] bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0d6e5c] text-white shadow-xs">
              <IndianRupee className="h-5 w-5" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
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
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sign In / Account & QR */}
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                currentUser
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                  : 'border-[#e7e5df] bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {currentUser ? (
                <>
                  <UserCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>{currentUser.name}</span>
                </>
              ) : (
                <>
                  <LogIn className="h-3.5 w-3.5" />
                  <span>{t.signIn}</span>
                </>
              )}
            </button>

            {/* Dark/Light Theme Toggle */}
            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              className="rounded-xl border border-[#e7e5df] bg-[#f6f5f1] p-2 text-slate-600 transition hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Language Switcher (EN / हिन्दी) */}
            <div
              className="inline-flex items-center gap-1 rounded-xl border border-[#e7e5df] bg-[#f6f5f1] p-1 dark:border-slate-700 dark:bg-slate-800"
              role="group"
              aria-label="Language selector"
            >
              <Languages className="ml-1.5 h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-lg px-2 py-1 text-xs font-semibold transition ${
                  lang === 'en'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('hi')}
                className={`rounded-lg px-2 py-1 text-xs font-semibold transition ${
                  lang === 'hi'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                हिन्दी
              </button>
            </div>

            {detail && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setInitialTransfer(null);
                    setSettleModalOpen(true);
                  }}
                  disabled={detail.members.length < 2}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7e5df] bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:border-emerald-300 hover:bg-emerald-50/40 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <Handshake className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span className="hidden sm:inline">{t.settleUp}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOcrModalOpen(true)}
                  disabled={detail.members.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                >
                  <ScanLine className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  {t.uploadBill}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditingExpense(null);
                    setExpenseModalOpen(true);
                  }}
                  disabled={detail.members.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d6e5c] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#095648] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  {t.addExpense}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Group Switcher + Join Group + New Group */}
        <div className="border-t border-[#efede8] bg-[#fbfaf7] dark:border-slate-800 dark:bg-slate-950/60">
          <div className="mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto px-4 py-2.5 sm:px-6">
            {groups.map((g) => {
              const active = g.id === activeGroupId;
              return (
                <div
                  key={g.id}
                  className={`group flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-emerald-600 bg-[#0d6e5c] text-white shadow-2xs'
                      : 'border-[#e7e5df] bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void refreshData(g.id)}
                    className="flex items-center gap-1.5"
                  >
                    <span>{g.emoji}</span>
                    <span>{g.name}</span>
                    {g.pendingVerifications > 0 && (
                      <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                        {g.pendingVerifications}
                      </span>
                    )}
                    <span
                      className={`ml-1 rounded-md px-1.5 py-0.5 text-[10px] tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {formatRupees(g.totalSpentPaise)}
                    </span>
                  </button>
                  {groups.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(t.deleteGroupConfirm(g.name))) {
                          void api.deleteGroup(g.id).then(() => {
                            showToast(t.toastGroupDeleted);
                            void refreshData(
                              g.id === activeGroupId ? null : activeGroupId
                            );
                          });
                        }
                      }}
                      className={`ml-0.5 rounded p-0.5 transition ${
                        active
                          ? 'text-white/70 hover:bg-white/20 hover:text-white'
                          : 'text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                      }`}
                      title={t.delete}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => setCreateGroupOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.newGroup}
            </button>

            <button
              type="button"
              onClick={() => setJoinGroupOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {t.joinGroup}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {errorMsg && (
          <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-2xl border border-[#e7e5df] bg-white/70 dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
        ) : !detail ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {t.noGroupsYet}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t.createFirstGroup}
            </p>
            <button
              type="button"
              onClick={() => setCreateGroupOpen(true)}
              className="mt-4 rounded-xl bg-[#0d6e5c] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#095648]"
            >
              + {t.newGroup}
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Active Group Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e7e5df] bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-3">
                <span className="text-2xl">{detail.group.emoji}</span>
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {detail.group.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <span>{t.groupIdLabel}:</span>
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono font-bold tracking-wider text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      {detail.group.groupCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyGroupValue('id', detail.group.groupCode)}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {copiedType === 'id' ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedType === 'id' ? t.copied : t.copyId}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void copyGroupValue(
                          'link',
                          `${window.location.origin}/?code=${detail.group.groupCode}`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {copiedType === 'link' ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Link2 className="h-3 w-3" />
                      )}
                      {copiedType === 'link' ? t.copied : t.copyLink}
                    </button>
                  </div>
                </div>
              </div>

              <div className="no-print flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {t.viewingAs}
                  </span>
                  <select
                    value={viewingMemberId ?? ''}
                    onChange={(e) => setViewingMemberId(e.target.value || null)}
                    className="bg-transparent text-xs font-bold text-slate-900 focus:outline-none dark:text-slate-100"
                  >
                    <option value="">{t.allMembers}</option>
                    {detail.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => void copySummaryToClipboard()}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{t.copySummary}</span>
                </button>

                <a
                  href={`/api/groups/${detail.group.id}/export.csv`}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t.exportCsv}</span>
                </a>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{t.printPdf}</span>
                </button>
              </div>
            </div>

            <SummaryStrip
              detail={detail}
              viewingMemberId={viewingMemberId}
              onManageMembers={() => setMembersOpen(true)}
              onUpdateBudget={async (budgetPaise) => {
                await api.updateGroup(detail.group.id, { budgetPaise });
                showToast(t.toastBudgetUpdated);
                await refreshData(detail.group.id);
              }}
            />

            {/* Workspace Sub-Tabs */}
            <div className="no-print flex items-center justify-between border-b border-[#e7e5df] pb-3 dark:border-slate-800">
              <div className="inline-flex rounded-xl border border-[#e7e5df] bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setActiveTab('ledger')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    activeTab === 'ledger'
                      ? 'bg-[#0d6e5c] text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <LayoutList className="h-3.5 w-3.5" />
                  {t.tabLedger}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('analytics')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    activeTab === 'analytics'
                      ? 'bg-[#0d6e5c] text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  {t.tabAnalytics}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('activity')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    activeTab === 'activity'
                      ? 'bg-[#0d6e5c] text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  {t.tabActivity} ({detail.activityLogs.length})
                </button>
              </div>
            </div>

            {activeTab === 'ledger' && (
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <BalancePanel
                    detail={detail}
                    viewingMemberId={viewingMemberId}
                    onSettleTransfer={(transfer) => {
                      setInitialTransfer(transfer);
                      setSettleModalOpen(true);
                    }}
                    onOpenUpiQr={(transfer) => setUpiTransfer(transfer)}
                    onInspectProof={(settlement) => setInspectingSettlement(settlement)}
                  />
                </div>

                <div className="lg:col-span-7">
                  <ExpenseList
                    detail={detail}
                    viewingMemberId={viewingMemberId}
                    onEditExpense={(exp) => {
                      setEditingExpense(exp);
                      setExpenseModalOpen(true);
                    }}
                    onRepeatExpense={handleRepeatExpense}
                    onDeleteExpense={handleDeleteExpense}
                    onDeleteSettlement={handleDeleteSettlement}
                    onInspectProof={(settlement) => setInspectingSettlement(settlement)}
                    onAddExpense={() => {
                      setEditingExpense(null);
                      setExpenseModalOpen(true);
                    }}
                  />
                </div>
              </div>
            )}

            {activeTab === 'analytics' && <AnalyticsPanel detail={detail} />}

            {activeTab === 'activity' && (
              <ActivityLogPanel logs={detail.activityLogs} />
            )}
          </div>
        )}
      </main>

      {authModalOpen && (
        <AuthModal
          currentUser={currentUser}
          onClose={() => setAuthModalOpen(false)}
          onAuthChange={async (user, msg) => {
            setCurrentUser(user);
            if (msg) showToast(msg);
            await refreshData(activeGroupId, user);
          }}
        />
      )}

      {detail && expenseModalOpen && (
        <ExpenseModal
          group={detail.group}
          members={detail.members}
          editingExpense={editingExpense}
          defaultPayerId={defaultPayerId}
          onClose={() => {
            setExpenseModalOpen(false);
            setEditingExpense(null);
          }}
          onSave={handleSaveExpense}
        />
      )}

      {detail && ocrModalOpen && (
        <BillOcrModal
          group={detail.group}
          members={detail.members}
          onClose={() => setOcrModalOpen(false)}
          onSave={async (payload) => {
            await handleSaveExpense(payload);
          }}
        />
      )}

      {detail && settleModalOpen && (
        <SettleModal
          detail={detail}
          initialTransfer={initialTransfer}
          onClose={() => {
            setSettleModalOpen(false);
            setInitialTransfer(null);
          }}
          onSave={handleCreateSettlement}
        />
      )}

      {detail && upiTransfer && (
        <UpiQrModal
          transfer={upiTransfer}
          fromMember={detail.members.find((m) => m.id === upiTransfer.fromMemberId)}
          toMember={detail.members.find((m) => m.id === upiTransfer.toMemberId)}
          groupName={detail.group.name}
          onClose={() => setUpiTransfer(null)}
          onSaveUpiId={async (memberId, upiId) => {
            await api.updateMember(detail.group.id, memberId, { upiId });
            showToast(t.toastMemberUpdated);
            await refreshData(detail.group.id);
          }}
          onSubmitProof={async ({ proofImage, method, note }) => {
            await handleCreateSettlement({
              fromMemberId: upiTransfer.fromMemberId,
              toMemberId: upiTransfer.toMemberId,
              amountPaise: upiTransfer.amountPaise,
              method,
              note: note || 'Payment screenshot submitted',
              proofImage,
              date: new Date().toISOString().slice(0, 10),
            });
          }}
        />
      )}

      {detail && inspectingSettlement && (
        <VerifyProofModal
          settlement={inspectingSettlement}
          fromMember={detail.members.find(
            (m) => m.id === inspectingSettlement.fromMemberId
          )}
          toMember={detail.members.find((m) => m.id === inspectingSettlement.toMemberId)}
          currentUser={currentUser}
          onClose={() => setInspectingSettlement(null)}
          onVerify={handleVerifySettlement}
          onReject={handleRejectSettlement}
        />
      )}

      {createGroupOpen && (
        <CreateGroupModal
          onClose={() => setCreateGroupOpen(false)}
          onCreate={async (payload) => {
            const created = await api.createGroup(payload);
            showToast(t.toastGroupCreated(created.group.name, created.group.groupCode));
            await refreshData(created.group.id);
          }}
        />
      )}

      {joinGroupOpen && (
        <JoinGroupModal
          onClose={() => setJoinGroupOpen(false)}
          onJoin={async (payload) => {
            const res = await api.joinGroup(payload);
            showToast(t.toastJoinedGroup(res.detail.group.name));
            await refreshData(res.detail.group.id);
          }}
        />
      )}

      {detail && membersOpen && (
        <MembersModal
          detail={detail}
          onClose={() => setMembersOpen(false)}
          onAddMember={async (payload) => {
            await api.addMember(detail.group.id, payload);
            showToast(t.toastMemberAdded);
            await refreshData(detail.group.id);
          }}
          onUpdateMemberPayment={async (memberId, payload) => {
            await api.updateMember(detail.group.id, memberId, payload);
            showToast(t.toastMemberUpdated);
            await refreshData(detail.group.id);
          }}
          onRemoveMember={async (memberId) => {
            await api.removeMember(detail.group.id, memberId);
            showToast(t.toastMemberRemoved);
            await refreshData(detail.group.id);
          }}
        />
      )}

      {toast && (
        <div className="fixed right-5 bottom-5 z-50 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg dark:bg-emerald-600">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
