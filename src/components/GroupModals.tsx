import { useRef, useState } from 'react';
import {
  Check,
  ImagePlus,
  KeyRound,
  Plus,
  QrCode,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n.tsx';
import { compressImageToDataUrl } from '../utils/image.ts';
import { parseRupeesToPaise } from '../../shared/splitEngine.ts';
import type { GroupDetail } from '../../shared/types.ts';
import { Avatar } from './Avatar.tsx';

const GROUP_EMOJIS = ['🌴', '🏠', '🍕', '✈️', '🚀', '🏕️', '🎉', '💸'];

export function CreateGroupModal({
  currentUserName,
  onClose,
  onCreate,
}: {
  currentUserName?: string;
  onClose: () => void;
  onCreate: (payload: {
    name: string;
    emoji: string;
    budgetPaise?: number | null;
    members: Array<{ name: string; upiId?: string }>;
  }) => Promise<void>;
}) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🌴');
  const [budgetStr, setBudgetStr] = useState('');
  const [memberNames, setMemberNames] = useState(() =>
    currentUserName?.trim() ? [currentUserName.trim(), ''] : ['', '']
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedMembers = memberNames
      .map((n) => n.trim())
      .filter(Boolean)
      .map((n) => ({ name: n }));
    if (cleanedMembers.length < 1) {
      setError(t.minMembersError);
      return;
    }
    const parsedBudget = parseRupeesToPaise(budgetStr || '0');
    setError('');
    setSubmitting(true);
    try {
      await onCreate({
        name: name.trim(),
        emoji,
        budgetPaise: parsedBudget > 0 ? parsedBudget : null,
        members: cleanedMembers,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2.5 backdrop-blur-xs sm:p-4">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#e7e5df] px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t.newGroupTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.icon}
            </label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {GROUP_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setEmoji(em)}
                  className={`flex h-9 w-9 items-center justify-center rounded-xl border text-lg transition ${
                    emoji === em
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950'
                      : 'border-[#e7e5df] bg-[#fbfaf7] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.groupName}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.groupNamePlaceholder}
                className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.budgetOptional}
              </label>
              <input
                type="number"
                step="1"
                min="0"
                value={budgetStr}
                onChange={(e) => setBudgetStr(e.target.value)}
                placeholder="25000"
                className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3.5 py-2.5 text-sm tabular-nums focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.membersCount(memberNames.filter((n) => n.trim()).length)}
              </label>
              <button
                type="button"
                onClick={() => setMemberNames([...memberNames, ''])}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.addPerson}
              </button>
            </div>
            <div className="mt-2 max-h-40 space-y-2 overflow-y-auto pr-1">
              {memberNames.map((mName, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={mName}
                    onChange={(e) => {
                      const next = [...memberNames];
                      next[idx] = e.target.value;
                      setMemberNames(next);
                    }}
                    placeholder={t.personPlaceholder(idx + 1)}
                    className="min-w-0 flex-1 rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  {memberNames.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setMemberNames(memberNames.filter((_, i) => i !== idx))
                      }
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#e7e5df] pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#e7e5df] bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#0d6e5c] px-5 py-2 text-xs font-semibold text-white hover:bg-[#095648] disabled:opacity-50"
            >
              {submitting ? t.creating : t.createGroup}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function JoinGroupModal({
  onClose,
  onJoin,
}: {
  onClose: () => void;
  onJoin: (payload: {
    code: string;
    memberName?: string;
    upiId?: string;
  }) => Promise<void>;
}) {
  const { t } = useI18n();
  const [code, setCode] = useState('');
  const [memberName, setMemberName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setError('');
    setSubmitting(true);
    try {
      await onJoin({
        code: code.trim().toUpperCase(),
        memberName: memberName.trim() || undefined,
        upiId: upiId.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join group');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2.5 backdrop-blur-xs sm:p-4">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#e7e5df] px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <KeyRound className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t.joinGroupTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.joinGroupSubtitle}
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

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.enterGroupId}
            </label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder={t.groupIdPlaceholder}
              className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3.5 py-2.5 font-mono text-sm font-bold tracking-wider uppercase focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.yourNameOptional}
            </label>
            <input
              type="text"
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder={t.yourNamePlaceholder}
              className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3.5 py-2.5 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {memberName.trim() && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.upiOptionalPlaceholder}
              </label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="name@okicici"
                className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3.5 py-2 font-mono text-xs focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#e7e5df] pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#e7e5df] bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting || !code.trim()}
              className="rounded-xl bg-[#0d6e5c] px-5 py-2 text-xs font-semibold text-white hover:bg-[#095648] disabled:opacity-50"
            >
              {submitting ? t.joining : t.joinNow}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function MembersModal({
  detail,
  onClose,
  onAddMember,
  onUpdateMemberPayment,
  onRemoveMember,
}: {
  detail: GroupDetail;
  onClose: () => void;
  onAddMember: (payload: { name: string; upiId?: string; qrImage?: string }) => Promise<void>;
  onUpdateMemberPayment: (
    memberId: string,
    payload: { upiId?: string; qrImage?: string }
  ) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const newQrRef = useRef<HTMLInputElement | null>(null);
  const memberQrInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [name, setName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [newQrImage, setNewQrImage] = useState('');
  const [upiDrafts, setUpiDrafts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const m of detail.members) map[m.id] = m.upiId;
    return map;
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError('');
    setBusy(true);
    try {
      await onAddMember({
        name: name.trim(),
        upiId: upiId.trim(),
        qrImage: newQrImage,
      });
      setName('');
      setUpiId('');
      setNewQrImage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add member');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2.5 backdrop-blur-xs sm:p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#e7e5df] px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t.membersCount(detail.members.length)}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 px-4 py-4 sm:px-6 sm:py-5">
          <form
            onSubmit={handleAdd}
            className="space-y-2 rounded-2xl border border-[#e7e5df] bg-[#fbfaf7] p-3 dark:border-slate-800 dark:bg-slate-800/50"
          >
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.addMemberPlaceholder}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-xl bg-[#0d6e5c] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#095648] disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {t.add}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder={t.upiOptionalPlaceholder}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <input
                ref={newQrRef}
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setNewQrImage(await compressImageToDataUrl(file, 720));
                  }
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => newQrRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                {newQrImage ? t.replaceQrBtn : t.uploadQrBtn}
              </button>
            </div>
          </form>

          {error && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
              {error}
            </div>
          )}

          <div className="max-h-72 space-y-2 overflow-y-auto">
            {detail.members.map((m) => {
              const draft = upiDrafts[m.id] ?? m.upiId;
              const dirty = draft.trim() !== m.upiId;
              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e7e5df] bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/60"
                >
                  <div className="flex items-center gap-2.5">
                    <Avatar member={m} size="sm" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {m.name}
                      </div>
                      {m.qrImage && (
                        <div className="flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                          <QrCode className="h-2.5 w-2.5" />
                          {t.qrSavedBadge}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) =>
                        setUpiDrafts({ ...upiDrafts, [m.id]: e.target.value })
                      }
                      placeholder="name@okicici"
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-[#fbfaf7] px-2 py-1 font-mono text-[11px] focus:border-emerald-500 focus:outline-none sm:w-32 sm:flex-initial dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    />
                    {dirty && (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateMemberPayment(m.id, { upiId: draft.trim() })
                        }
                        className="rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
                        title={t.saveUpi}
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    )}

                    <input
                      ref={(el) => {
                        memberQrInputRefs.current[m.id] = el;
                      }}
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const qrImage = await compressImageToDataUrl(file, 720);
                        await onUpdateMemberPayment(m.id, { qrImage });
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => memberQrInputRefs.current[m.id]?.click()}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                      title={t.uploadQrBtn}
                    >
                      <QrCode className="h-3 w-3" />
                      {m.qrImage ? 'QR ✓' : 'QR'}
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        setError('');
                        try {
                          await onRemoveMember(m.id);
                        } catch (err) {
                          setError(
                            err instanceof Error ? err.message : 'Cannot remove member'
                          );
                        }
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title={t.delete}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
