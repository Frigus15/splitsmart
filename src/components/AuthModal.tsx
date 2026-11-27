import { useRef, useState } from 'react';
import { ImagePlus, LogIn, LogOut, QrCode, UserCheck, X } from 'lucide-react';
import { api } from '../api/client.ts';
import { useI18n } from '../i18n.tsx';
import { compressImageToDataUrl } from '../utils/image.ts';
import type { User } from '../../shared/types.ts';

const DEMO_ACCOUNTS = [
  { name: 'Aarav', email: 'aarav@splitsmart.in' },
  { name: 'Diya', email: 'diya@splitsmart.in' },
  { name: 'Rohan', email: 'rohan@splitsmart.in' },
  { name: 'Meera', email: 'meera@splitsmart.in' },
];

export function AuthModal({
  currentUser,
  promptReason,
  onClose,
  onAuthChange,
}: {
  currentUser: User | null;
  promptReason?: string;
  onClose: () => void;
  onAuthChange: (user: User | null, toastMsg?: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const qrInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState(currentUser?.name ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [upiId, setUpiId] = useState(currentUser?.upiId ?? '');
  const [qrImage, setQrImage] = useState(currentUser?.qrImage ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleQrUpload = async (file?: File) => {
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 720);
      setQrImage(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load QR screenshot');
    }
  };

  if (currentUser) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs">
        <div className="w-full max-w-md overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-[#e7e5df] px-6 py-4 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                <UserCheck className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {t.myQrProfileTitle}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {currentUser.email}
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

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError('');
              setBusy(true);
              try {
                const { user } = await api.updateProfile({
                  name: name.trim(),
                  upiId: upiId.trim(),
                  qrImage,
                });
                await onAuthChange(user, t.toastProfileSaved);
                onClose();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Could not save profile');
              } finally {
                setBusy(false);
              }
            }}
            className="space-y-4 px-6 py-5"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.myQrProfileDesc}
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.fullName}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 text-xs font-semibold focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.upiOptionalPlaceholder}
              </label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="name@okicici"
                className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 font-mono text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.uploadYourQrLabel}
              </label>
              <input
                ref={qrInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleQrUpload(e.target.files?.[0])}
                className="hidden"
              />
              <div className="mt-1.5 flex items-center gap-3">
                {qrImage ? (
                  <img
                    src={qrImage}
                    alt="My QR Screenshot"
                    className="h-24 w-24 rounded-xl border border-[#e7e5df] object-contain bg-white p-1"
                  />
                ) : (
                  <div className="flex h-24 w-24 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-[#fbfaf7] text-slate-400 dark:border-slate-700 dark:bg-slate-800">
                    <QrCode className="h-7 w-7" />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => qrInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                >
                  <ImagePlus className="h-4 w-4" />
                  {qrImage ? t.replaceQrBtn : t.uploadQrBtn}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[#e7e5df] pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={async () => {
                  await api.logout();
                  await onAuthChange(null, t.toastSignedOut);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                {t.signOut}
              </button>

              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#0d6e5c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#095648] disabled:opacity-50"
              >
                {busy ? t.saving : t.saveProfileBtn}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#e7e5df] px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <LogIn className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t.authModalTitle}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.authModalSubtitle}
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

        {promptReason && (
          <div className="mx-6 mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
            {promptReason}
          </div>
        )}

        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#e7e5df] bg-[#f6f5f1] p-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError('');
              }}
              className={`rounded-lg py-1.5 transition ${
                mode === 'signin'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {t.tabSignIn}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
              }}
              className={`rounded-lg py-1.5 transition ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {t.tabSignUp}
            </button>
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError('');
            setBusy(true);
            try {
              if (mode === 'signup') {
                const res = await api.signup({
                  name: name.trim(),
                  email: email.trim(),
                  password,
                  upiId: upiId.trim(),
                  qrImage,
                });
                await onAuthChange(res.user, t.toastSignedIn(res.user.name));
              } else {
                const res = await api.login({ email: email.trim(), password });
                await onAuthChange(res.user, t.toastSignedIn(res.user.name));
              }
              onClose();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Authentication failed');
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-3.5 px-6 py-4"
        >
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.fullName}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.emailLabel}
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.passwordLabel}
            </label>
            <input
              type="password"
              required
              minLength={4}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••"
              className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {mode === 'signup' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.upiOptionalPlaceholder}
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="name@okicici"
                  className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 font-mono text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <input
                  ref={qrInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleQrUpload(e.target.files?.[0])}
                  className="hidden"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => qrInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    {qrImage ? t.replaceQrBtn : t.uploadQrBtn}
                  </button>
                  {qrImage && (
                    <span className="text-[11px] font-medium text-emerald-700">
                      ✓ {t.qrSavedNote}
                    </span>
                  )}
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#0d6e5c] py-2.5 text-xs font-semibold text-white hover:bg-[#095648] disabled:opacity-50"
          >
            {busy ? t.saving : mode === 'signin' ? t.tabSignIn : t.tabSignUp}
          </button>

          {mode === 'signin' && (
            <div className="border-t border-[#e7e5df] pt-3 dark:border-slate-800">
              <div className="mb-2 text-[11px] font-semibold text-slate-400">
                {t.quickDemoLogins}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setError('');
                      try {
                        const res = await api.login({
                          email: acc.email,
                          password: 'demo1234',
                        });
                        await onAuthChange(res.user, t.toastSignedIn(res.user.name));
                        onClose();
                      } catch (err) {
                        setError(
                          err instanceof Error ? err.message : 'Demo login failed'
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {acc.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
