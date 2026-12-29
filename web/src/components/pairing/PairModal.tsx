import React, { useEffect, useState } from 'react';
import { Copy, Check, RefreshCw, Smartphone, Trash2, X, ShieldCheck, Globe } from 'lucide-react';
import type { PairedDevice } from '@matrixhub/shared';
import { api, setAuthToken } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import { getT } from '../../i18n/translations';

export const PairModal: React.FC = () => {
  const { pairModalOpen, setPairModalOpen, lang, showToast } = useAppStore();
  const t = getT(lang);

  const [loading, setLoading] = useState(false);
  const [pin, setPin] = useState('');
  const [pairingUrl, setPairingUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [copied, setCopied] = useState(false);

  const loadInfo = async () => {
    setLoading(true);
    try {
      const info = await api.pairingInfo();
      setPin(info.pin);
      setPairingUrl(info.pairingUrl);
      setQrDataUrl(info.qrDataUrl);
      setLanUrls(info.lanUrls);
      setDevices(info.devices);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load pairing info');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (pairModalOpen) {
      void loadInfo();
    }
  }, [pairModalOpen]);

  if (!pairModalOpen) return null;

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(pairingUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('Copy failed');
    }
  };

  const rotatePin = async () => {
    const res = await api.rotatePin();
    setPin(res.pin);
    setPairingUrl(res.pairingUrl);
    setQrDataUrl(res.qrDataUrl);
    showToast('Generated new PIN & QR code');
  };

  const revoke = async (id: string) => {
    await api.revokeDevice(id);
    setDevices((d) => d.filter((x) => x.id !== id));
    showToast('Device disconnected');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-lg rounded-2xl border border-white/10 bg-[#18191D] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-th-gradient text-white">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">{t.pairTitle}</h2>
              <p className="text-xs text-gray-400">LAN Wi-Fi · Tailscale · PWA Install</p>
            </div>
          </div>
          <button
            onClick={() => setPairModalOpen(false)}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-gray-300">{t.pairDesc}</p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[200px_1fr]">
          <div className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-white p-3">
            {loading || !qrDataUrl ? (
              <div className="flex h-44 w-44 items-center justify-center text-xs text-gray-500">
                Loading QR...
              </div>
            ) : (
              <img src={qrDataUrl} alt="Pair QR" className="h-44 w-44 rounded-lg" />
            )}
          </div>

          <div className="flex flex-col justify-between gap-3">
            <div className="rounded-xl border border-white/10 bg-[#111214] p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider text-gray-400">
                  One-Time PIN
                </span>
                <button
                  onClick={rotatePin}
                  className="flex items-center gap-1 text-[11px] text-th-teal hover:underline"
                >
                  <RefreshCw className="h-3 w-3" /> Rotate
                </button>
              </div>
              <div className="mt-1 font-mono text-2xl font-bold tracking-[0.25em] text-white tabular-nums">
                {pin || '------'}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#111214] p-3">
              <span className="text-[11px] uppercase tracking-wider text-gray-400">
                Direct Pair Link
              </span>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  readOnly
                  value={pairingUrl}
                  className="w-full truncate rounded-lg bg-[#1D1E23] px-2.5 py-1.5 font-mono text-[11px] text-gray-200 outline-none"
                />
                <button
                  onClick={copyUrl}
                  className="flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-th-teal" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
              {lanUrls.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {lanUrls.map((u) => (
                    <span
                      key={u}
                      className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5 font-mono text-[10px] text-gray-400"
                    >
                      <Globe className="h-2.5 w-2.5" /> {u}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Paired Devices */}
        <div className="mt-4 border-t border-white/10 pt-3">
          <div className="mb-2 flex items-center justify-between text-xs text-gray-400">
            <span className="flex items-center gap-1.5 font-medium text-gray-200">
              <ShieldCheck className="h-4 w-4 text-th-teal" /> Paired Devices ({devices.length})
            </span>
            <span className="text-[11px]">Tip: In Chrome Android tap &quot;Add to Home screen&quot;</span>
          </div>
          {devices.length === 0 ? (
            <p className="rounded-lg bg-[#111214] px-3 py-2 text-xs text-gray-500">
              No phones paired yet. Scan the QR code above to link your Android device.
            </p>
          ) : (
            <div className="max-h-32 space-y-1.5 overflow-y-auto">
              {devices.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between rounded-lg bg-[#111214] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-gray-100">{d.name}</div>
                    <div className="text-[10px] text-gray-500">
                      {d.ip || 'LAN'} · Last seen {new Date(d.lastSeenAt).toLocaleString()}
                    </div>
                  </div>
                  <button
                    onClick={() => revoke(d.id)}
                    className="rounded-md p-1.5 text-gray-400 hover:bg-red-500/20 hover:text-red-400"
                    title="Disconnect"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const PairingGate: React.FC = () => {
  const { setAuthorized, bootstrap, lang } = useAppStore();
  const t = getT(lang);
  const [pin, setPin] = useState('');
  const [deviceName, setDeviceName] = useState(
    /Android/i.test(navigator.userAgent) ? 'Android Phone' : 'Mobile Browser'
  );
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.pair({ pin: pin.trim(), deviceName });
      setAuthToken(res.token);
      setAuthorized(true, false);
      await bootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid PIN');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#111214] p-4">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#18191D] p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <img src="/icon.svg" alt="MatrixHub" className="h-11 w-11 rounded-xl" />
          <div>
            <h1 className="text-lg font-bold text-white">MatrixHub</h1>
            <p className="text-xs text-gray-400">{t.brandSub}</p>
          </div>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-gray-300">{t.enterPin}</p>

        <form onSubmit={submit} className="mt-4 space-y-3">
          <div>
            <label className="text-[11px] uppercase tracking-wider text-gray-400">6-Digit PIN</label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#111214] px-3.5 py-2.5 text-center font-mono text-2xl tracking-[0.3em] text-white outline-none focus:border-th-accent"
            />
          </div>

          <div>
            <label className="text-[11px] uppercase tracking-wider text-gray-400">Device Name</label>
            <input
              type="text"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-white outline-none focus:border-th-accent"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || pin.length < 6}
            className="w-full rounded-xl bg-th-gradient py-2.5 text-sm font-semibold text-white shadow-lg transition hover:bg-th-gradient-hover disabled:opacity-50"
          >
            {submitting ? 'Pairing...' : t.pairButton}
          </button>
        </form>
      </div>
    </div>
  );
};
