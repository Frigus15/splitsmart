import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  Clock,
  Copy,
  Download,
  IndianRupee,
  KeyRound,
  LayoutList,
  Link2,
  Menu,
  Plus,
  Printer,
  Share2,
  Wifi,
} from 'lucide-react';
import { api, subscribeGroupEvents } from './api/client.ts';
import { ActivityLogPanel } from './components/ActivityLogPanel.tsx';
import { AiMascotAvatar } from './components/AiMascotAvatar.tsx';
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
import {
  HomeLanding,
  type PendingFeatureAction,
} from './components/HomeLanding.tsx';
import { NavDrawer } from './components/NavDrawer.tsx';
import { SettleModal } from './components/SettleModal.tsx';
import { SummaryStrip } from './components/SummaryStrip.tsx';
import { TripPlannerModal } from './components/TripPlannerModal.tsx';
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
  const { t } = useI18n();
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

  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingFeatureAction | null>(
    null
  );
  const [authPromptReason, setAuthPromptReason] = useState('');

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
  const [tripPlannerOpen, setTripPlannerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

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

  const syncUrlCode = (groupCode?: string | null) => {
    const url = new URL(window.location.href);
    if (groupCode) {
      url.searchParams.set('code', groupCode);
    } else {
      url.searchParams.delete('code');
    }
    window.history.replaceState({}, '', url.toString());
  };

  const refreshData = useCallback(
    async (
      targetGroupId?: string | null,
      userOverride?: User | null
    ): Promise<GroupDetail | null> => {
      const activeUser = userOverride !== undefined ? userOverride : currentUser;
      if (!activeUser) {
        setGroups([]);
        setActiveGroupId(null);
        setDetail(null);
        setViewingMemberId(null);
        setErrorMsg('');
        setLoading(false);
        return null;
      }

      try {
        const { groups: list } = await api.listGroups();
        setGroups(list);

        const chosenId =
          targetGroupId && list.some((g) => g.id === targetGroupId)
            ? targetGroupId
            : list[0]?.id ?? null;

        setActiveGroupId(chosenId);

        let loadedDetail: GroupDetail | null = null;
        if (chosenId) {
          const groupDetail = await api.getGroup(chosenId);
          loadedDetail = groupDetail;
          setDetail(groupDetail);
          syncUrlCode(groupDetail.group.groupCode);

          setViewingMemberId((curr) => {
            if (curr && groupDetail.members.some((m) => m.id === curr)) return curr;
            const linked = groupDetail.members.find((m) => m.userId === activeUser.id);
            if (linked) return linked.id;
            return null;
          });
        } else {
          setDetail(null);
          setViewingMemberId(null);
          syncUrlCode(null);
        }
        setErrorMsg('');
        return loadedDetail;
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : t.unableToConnect);
        return null;
      } finally {
        setLoading(false);
      }
    },
    [t.unableToConnect, currentUser]
  );

  const promptSignInFor = useCallback(
    (action: PendingFeatureAction) => {
      const reasonMap: Record<PendingFeatureAction, string> = {
        create: t.toastSignInRequiredCreate,
        join: t.toastSignInRequiredJoin,
        trip: t.toastSignInRequiredTrip,
        ocr: t.toastSignInRequiredOcr,
        expense: t.toastSignInRequiredExpense,
        settle: t.toastSignInRequiredSettle,
      };
      const reason = reasonMap[action];
      setPendingAction(action);
      setAuthPromptReason(reason);
      showToast(reason);
      setAuthModalOpen(true);
    },
    [t, showToast]
  );

  useEffect(() => {
    const bootstrap = async () => {
      const codeParam = new URLSearchParams(window.location.search)
        .get('code')
        ?.trim()
        .toUpperCase();
      try {
        const { user } = await api.getMe();
        setCurrentUser(user);
        if (!user) {
          if (codeParam) setPendingInviteCode(codeParam);
          await refreshData(null, null);
          return;
        }
        if (codeParam) {
          try {
            const joined = await api.joinGroup({ code: codeParam });
            await refreshData(joined.detail.group.id, user);
            return;
          } catch {
            // fallback to user's own groups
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
    if (!activeGroupId || !currentUser) return;
    return subscribeGroupEvents(
      activeGroupId,
      () => {
        void refreshData(activeGroupId);
      },
      setLiveConnected
    );
  }, [activeGroupId, currentUser, refreshData]);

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
        membersOpen ||
        tripPlannerOpen
      ) {
        return;
      }
      if (e.key === 'n') {
        if (!currentUser) {
          e.preventDefault();
          promptSignInFor('expense');
          return;
        }
        if (detail?.members.length) {
          e.preventDefault();
          setEditingExpense(null);
          setExpenseModalOpen(true);
        }
      } else if (e.key === 'b') {
        if (!currentUser) {
          e.preventDefault();
          promptSignInFor('ocr');
          return;
        }
        if (detail?.members.length) {
          e.preventDefault();
          setOcrModalOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    currentUser,
    detail,
    promptSignInFor,
    authModalOpen,
    expenseModalOpen,
    ocrModalOpen,
    settleModalOpen,
    upiTransfer,
    inspectingSettlement,
    createGroupOpen,
    joinGroupOpen,
    membersOpen,
    tripPlannerOpen,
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
    const isPool = detail.group.groupMode === 'pool';
    const leaderMember = isPool
      ? detail.members.find((m) => m.id === detail.group.leaderMemberId) ??
        detail.members[0]
      : null;
    const lines = isPool
      ? [
          `${detail.group.emoji} *${detail.group.name}* (${t.tripGroupTag} · ID: ${detail.group.groupCode})`,
          `${t.poolRemainingTitle}: ${formatRupees(detail.ledger.poolRemainingPaise)}`,
          `${t.poolDeductedLabel}: ${formatRupees(detail.ledger.totalSpentPaise)} / ${formatRupees(detail.ledger.poolBudgetPaise)}`,
          ...(leaderMember ? [t.poolLeaderBadge(leaderMember.name)] : []),
          '',
          `Join: ${window.location.origin}/?code=${detail.group.groupCode}`,
        ]
      : [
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
    <div className="min-h-screen w-full overflow-x-clip bg-[#f6f5f1] text-slate-900 dark:bg-[#0b1117] dark:text-slate-100">
      {/* Clean Minimal Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-[#e7e5df] bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-3 py-2.5 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0d6e5c] text-white shadow-xs sm:h-9 sm:w-9">
              <IndianRupee className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl dark:text-white">
                splitsmart
              </span>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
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

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label={t.menuOpenLabel}
            aria-expanded={menuOpen}
            className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e7e5df] bg-[#fbfaf7] text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Menu className="h-5 w-5" />
            {groups.some((g) => g.pendingVerifications > 0) && (
              <span
                aria-hidden="true"
                className="absolute top-2 right-2 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-white dark:ring-slate-800"
              />
            )}
          </button>
        </div>
      </header>

      <NavDrawer
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        currentUser={currentUser}
        groups={groups}
        activeGroupId={activeGroupId}
        detail={detail}
        liveConnected={liveConnected}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        onOpenAuth={() => {
          if (!currentUser) {
            setPendingAction(null);
            setAuthPromptReason('');
          }
          setAuthModalOpen(true);
        }}
        onPromptSignInFor={promptSignInFor}
        onSelectGroup={(groupId) => void refreshData(groupId)}
        onDeleteGroup={(g) => {
          if (window.confirm(t.deleteGroupConfirm(g.name))) {
            void api.deleteGroup(g.id).then(() => {
              showToast(t.toastGroupDeleted);
              void refreshData(g.id === activeGroupId ? null : activeGroupId);
            });
          }
        }}
        onOpenCreateGroup={() => setCreateGroupOpen(true)}
        onOpenJoinGroup={() => setJoinGroupOpen(true)}
        onOpenExpense={() => {
          setEditingExpense(null);
          setExpenseModalOpen(true);
        }}
        onOpenOcr={() => setOcrModalOpen(true)}
        onOpenSettle={() => {
          setInitialTransfer(null);
          setSettleModalOpen(true);
        }}
        onOpenTripPlanner={() => setTripPlannerOpen(true)}
      />

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl px-3 py-4 pb-32 sm:px-6 sm:py-6 sm:pb-36">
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
        ) : !currentUser ? (
          <HomeLanding
            pendingInviteCode={pendingInviteCode}
            onRequireAuth={promptSignInFor}
            onOpenSignIn={() => {
              setPendingAction(null);
              setAuthPromptReason('');
              setAuthModalOpen(true);
            }}
          />
        ) : !detail ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {t.noGroupsYet}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t.createFirstGroup}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setCreateGroupOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d6e5c] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#095648]"
              >
                <Plus className="h-4 w-4" />
                {t.newGroup}
              </button>
              <button
                type="button"
                onClick={() => setJoinGroupOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {t.joinGroup}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Active Group Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e7e5df] bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-3">
                <span className="text-2xl">{detail.group.emoji}</span>
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <span>{detail.group.name}</span>
                    {detail.group.groupMode === 'pool' && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                        {t.tripGroupTag}
                      </span>
                    )}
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
                {detail.group.groupMode !== 'pool' && (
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
                )}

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
            <div className="no-print border-b border-[#e7e5df] pb-3 dark:border-slate-800">
              <div className="grid w-full grid-cols-3 rounded-xl border border-[#e7e5df] bg-white p-1 dark:border-slate-800 dark:bg-slate-900 sm:inline-flex sm:w-auto">
                <button
                  type="button"
                  onClick={() => setActiveTab('ledger')}
                  className={`inline-flex min-w-0 items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition sm:gap-1.5 sm:px-3.5 sm:py-1.5 sm:text-xs ${
                    activeTab === 'ledger'
                      ? 'bg-[#0d6e5c] text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <LayoutList className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t.tabLedger}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('analytics')}
                  className={`inline-flex min-w-0 items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition sm:gap-1.5 sm:px-3.5 sm:py-1.5 sm:text-xs ${
                    activeTab === 'analytics'
                      ? 'bg-[#0d6e5c] text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <BarChart3 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t.tabAnalytics}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('activity')}
                  className={`inline-flex min-w-0 items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition sm:gap-1.5 sm:px-3.5 sm:py-1.5 sm:text-xs ${
                    activeTab === 'activity'
                      ? 'bg-[#0d6e5c] text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {t.tabActivity} ({detail.activityLogs.length})
                  </span>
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
          promptReason={currentUser ? undefined : authPromptReason}
          onClose={() => {
            setAuthModalOpen(false);
            setPendingAction(null);
            setAuthPromptReason('');
          }}
          onAuthChange={async (user, msg) => {
            setCurrentUser(user);
            if (msg) showToast(msg);
            if (!user) {
              setPendingInviteCode(null);
              setPendingAction(null);
              setAuthPromptReason('');
              syncUrlCode(null);
              await refreshData(null, null);
              return;
            }
            if (pendingInviteCode) {
              const invite = pendingInviteCode;
              setPendingInviteCode(null);
              setPendingAction(null);
              setAuthPromptReason('');
              try {
                const joined = await api.joinGroup({ code: invite });
                showToast(t.toastJoinedGroup(joined.detail.group.name));
                await refreshData(joined.detail.group.id, user);
                return;
              } catch {
                // fallback to normal refresh if invite invalid
              }
            }
            const nextAction = pendingAction;
            setPendingAction(null);
            setAuthPromptReason('');
            const loadedDetail = await refreshData(activeGroupId, user);
            if (nextAction === 'create') {
              setCreateGroupOpen(true);
            } else if (nextAction === 'join') {
              setJoinGroupOpen(true);
            } else if (nextAction === 'trip') {
              setTripPlannerOpen(true);
            } else if (nextAction === 'ocr') {
              if (loadedDetail && loadedDetail.members.length > 0) {
                setOcrModalOpen(true);
              } else {
                showToast(t.toastCreateGroupFirst);
                setCreateGroupOpen(true);
              }
            } else if (nextAction === 'expense') {
              if (loadedDetail && loadedDetail.members.length > 0) {
                setEditingExpense(null);
                setExpenseModalOpen(true);
              } else {
                showToast(t.toastCreateGroupFirst);
                setCreateGroupOpen(true);
              }
            } else if (nextAction === 'settle') {
              if (loadedDetail && loadedDetail.members.length >= 2) {
                setInitialTransfer(null);
                setSettleModalOpen(true);
              } else if (loadedDetail) {
                setMembersOpen(true);
              } else {
                showToast(t.toastCreateGroupFirst);
                setCreateGroupOpen(true);
              }
            }
          }}
        />
      )}

      {detail && expenseModalOpen && (
        <ExpenseModal
          group={detail.group}
          members={detail.members}
          editingExpense={editingExpense}
          defaultPayerId={defaultPayerId}
          poolRemainingPaise={detail.ledger.poolRemainingPaise}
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
          defaultPayerId={defaultPayerId}
          poolRemainingPaise={detail.ledger.poolRemainingPaise}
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

      {currentUser && createGroupOpen && (
        <CreateGroupModal
          currentUserName={currentUser.name}
          onClose={() => setCreateGroupOpen(false)}
          onCreate={async (payload) => {
            const created = await api.createGroup(payload);
            showToast(t.toastGroupCreated(created.group.name, created.group.groupCode));
            await refreshData(created.group.id);
          }}
        />
      )}

      {currentUser && joinGroupOpen && (
        <JoinGroupModal
          onClose={() => setJoinGroupOpen(false)}
          onJoin={async (payload) => {
            const res = await api.joinGroup(payload);
            showToast(t.toastJoinedGroup(res.detail.group.name));
            await refreshData(res.detail.group.id);
          }}
        />
      )}

      {currentUser && tripPlannerOpen && (
        <TripPlannerModal
          currentUserName={currentUser.name}
          onClose={() => setTripPlannerOpen(false)}
          onCreateGroupFromPlan={async (payload) => {
            const created = await api.createGroup(payload);
            showToast(t.toastGroupCreated(created.group.name, created.group.groupCode));
            await refreshData(created.group.id);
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

      {/* Floating Bottom Articulated AI Robot Mascot */}
      <button
        type="button"
        onClick={() => {
          if (!currentUser) {
            promptSignInFor('trip');
            return;
          }
          setTripPlannerOpen(true);
        }}
        aria-label={t.aiTripPlannerBtn}
        title={t.aiTripPlannerBtn}
        className="no-print group fixed right-3 bottom-16 z-40 flex max-w-[calc(100vw-1.5rem)] cursor-pointer flex-col items-end bg-transparent p-0 transition-transform hover:scale-105 active:scale-95 focus:outline-none sm:right-5 sm:bottom-16"
      >
        <AiMascotAvatar
          size="floating"
          speechText={t.aiRobotPrompt}
          speechAlign="right"
        />
      </button>

      {toast && (
        <div className="fixed right-3 bottom-48 z-50 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg sm:right-5 sm:bottom-48 dark:bg-emerald-600">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
