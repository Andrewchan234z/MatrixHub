import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  FolderOpen,
  Globe,
  KeyRound,
  QrCode,
  RefreshCw,
  Save,
  Server,
  Shield,
  XCircle,
} from 'lucide-react';
import type { AppConfig, BackendPreference, LlmStatus } from '@matrixhub/shared';
import { api } from '../api/client';
import { useAppStore } from '../store/useAppStore';
import { getT } from '../i18n/translations';

export const SettingsPage: React.FC = () => {
  const {
    lang,
    systemStatus,
    setPairModalOpen,
    refreshSystem,
    refreshModels,
    refreshGallery,
    showToast,
  } = useAppStore();

  const t = getT(lang);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [llmStatus, setLlmStatus] = useState<LlmStatus | null>(null);

  useEffect(() => {
    void api.getConfig().then(setConfig).catch(() => {});
    void api.getLlmStatus().then(setLlmStatus).catch(() => {});
  }, []);

  const probeLlm = async () => {
    const res = await api.getLlmStatus();
    setLlmStatus(res);
    showToast(`${res.provider.toUpperCase()}: ${res.activeModel || res.error || 'Checked'}`);
  };

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    try {
      await api.updateConfig(config);
      await Promise.all([refreshSystem(), refreshModels(), refreshGallery()]);
      showToast('Settings saved & Stability Matrix rescanned');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (!config) {
    return <div className="p-6 text-xs text-gray-400">Loading settings...</div>;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-3 py-5 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">{t.settingsTitle}</h1>
          <p className="mt-0.5 text-xs text-gray-400">{t.settingsSubtitle}</p>
        </div>
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-1.5 rounded-full bg-th-gradient px-5 py-2 text-xs font-semibold text-white shadow-lg hover:bg-th-gradient-hover disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{saving ? t.saving : t.saveSettings}</span>
        </button>
      </div>

      {/* 1. Stability Matrix Data Folder */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#18191D] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <FolderOpen className="h-4 w-4 text-th-orange" />
            <span>{t.smDataDir}</span>
          </div>
          {systemStatus?.stabilityMatrixDetected ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <CheckCircle2 className="h-3 w-3" /> {t.detected}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
              <XCircle className="h-3 w-3" /> {t.notDetected}
            </span>
          )}
        </div>

        <input
          type="text"
          value={config.stabilityMatrixDataDir}
          onChange={(e) => setConfig({ ...config, stabilityMatrixDataDir: e.target.value })}
          placeholder="e.g. D:\StabilityMatrix\Data or C:\Users\YourName\AppData\Roaming\StabilityMatrix"
          className="mt-3 w-full rounded-xl border border-white/10 bg-[#111214] px-3.5 py-2.5 font-mono text-xs text-white placeholder-gray-600 outline-none focus:border-white/25"
        />

        {systemStatus?.installedPackages && systemStatus.installedPackages.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-gray-400">
            <span>{t.installedPackages}:</span>
            {systemStatus.installedPackages.map((pkg) => (
              <span key={pkg} className="rounded-md bg-white/10 px-2 py-0.5 text-gray-200">
                {pkg}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* 2. Inference Backends (ComfyUI & Forge / A1111) */}
      <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#18191D] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Server className="h-4 w-4 text-th-teal" />
            <span>{t.activeBackend}</span>
          </div>
          <button
            onClick={() => refreshSystem()}
            className="flex items-center gap-1 text-xs text-th-teal hover:underline"
          >
            <RefreshCw className="h-3 w-3" /> {t.probeNow}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              { id: 'auto', label: t.auto },
              { id: 'comfyui', label: 'ComfyUI' },
              { id: 'forge', label: 'Forge / A1111' },
              { id: 'mock', label: t.backendDemo },
            ] as Array<{ id: BackendPreference; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              onClick={() => setConfig({ ...config, activeBackend: opt.id })}
              className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                config.activeBackend === opt.id
                  ? 'border-th-accent bg-th-accent/15 text-white'
                  : 'border-white/10 bg-[#111214] text-gray-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
          <div className="rounded-xl border border-white/[0.08] bg-[#111214] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">ComfyUI Endpoint</span>
              <span
                className={
                  systemStatus?.backends.find((b) => b.type === 'comfyui')?.online
                    ? 'text-emerald-400'
                    : 'text-gray-500'
                }
              >
                {systemStatus?.backends.find((b) => b.type === 'comfyui')?.online
                  ? '● Online'
                  : '○ Offline'}
              </span>
            </div>
            <input
              type="text"
              value={config.backends.comfyui.url}
              onChange={(e) =>
                setConfig({
                  ...config,
                  backends: {
                    ...config.backends,
                    comfyui: { ...config.backends.comfyui, url: e.target.value },
                  },
                })
              }
              className="mt-2 w-full rounded-lg border border-white/10 bg-[#18191D] px-2.5 py-1.5 font-mono text-xs text-white outline-none"
            />
            <p className="mt-1.5 text-[10px] text-gray-500">
              Works with ComfyUI package or Stability Matrix&apos;s built-in Inference engine.
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111214] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">WebUI Forge / A1111 Endpoint</span>
              <span
                className={
                  systemStatus?.backends.find((b) => b.type === 'forge')?.online
                    ? 'text-emerald-400'
                    : 'text-gray-500'
                }
              >
                {systemStatus?.backends.find((b) => b.type === 'forge')?.online
                  ? '● Online'
                  : '○ Offline'}
              </span>
            </div>
            <input
              type="text"
              value={config.backends.forge.url}
              onChange={(e) =>
                setConfig({
                  ...config,
                  backends: {
                    ...config.backends,
                    forge: { ...config.backends.forge, url: e.target.value },
                  },
                })
              }
              className="mt-2 w-full rounded-lg border border-white/10 bg-[#18191D] px-2.5 py-1.5 font-mono text-xs text-white outline-none"
            />
            <p className="mt-1.5 text-[10px] text-gray-500">
              In Stability Matrix → Package Launch Options, enable <code className="text-gray-300">--api</code>.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Local LLM Prompt Revise Engine (Ollama / LM Studio) */}
      <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#18191D] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Cpu className="h-4 w-4 text-th-teal" />
            <span>{t.llmSectionTitle}</span>
          </div>
          <button
            onClick={() => void probeLlm()}
            className="flex items-center gap-1 text-xs text-th-teal hover:underline"
          >
            <RefreshCw className="h-3 w-3" /> {t.llmProbeBtn}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              { id: 'auto', label: t.auto },
              { id: 'ollama', label: 'Ollama' },
              { id: 'lmstudio', label: 'LM Studio' },
              { id: 'builtin', label: 'Built-in 85k' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              onClick={() =>
                setConfig({
                  ...config,
                  llm: {
                    provider: opt.id,
                    ollamaUrl: config.llm?.ollamaUrl || 'http://127.0.0.1:11434',
                    lmStudioUrl: config.llm?.lmStudioUrl || 'http://127.0.0.1:1234',
                    model: config.llm?.model || '',
                  },
                })
              }
              className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                (config.llm?.provider || 'auto') === opt.id
                  ? 'border-th-accent bg-th-accent/15 text-white'
                  : 'border-white/10 bg-[#111214] text-gray-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="text-[11px] text-gray-400">Ollama URL</label>
            <input
              type="text"
              value={config.llm?.ollamaUrl || 'http://127.0.0.1:11434'}
              onChange={(e) =>
                setConfig({
                  ...config,
                  llm: {
                    provider: config.llm?.provider || 'auto',
                    ollamaUrl: e.target.value,
                    lmStudioUrl: config.llm?.lmStudioUrl || 'http://127.0.0.1:1234',
                    model: config.llm?.model || '',
                  },
                })
              }
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#111214] px-2.5 py-1.5 font-mono text-xs text-white outline-none"
            />
          </div>
          <div>
            <label className="text-[11px] text-gray-400">LM Studio URL</label>
            <input
              type="text"
              value={config.llm?.lmStudioUrl || 'http://127.0.0.1:1234'}
              onChange={(e) =>
                setConfig({
                  ...config,
                  llm: {
                    provider: config.llm?.provider || 'auto',
                    ollamaUrl: config.llm?.ollamaUrl || 'http://127.0.0.1:11434',
                    lmStudioUrl: e.target.value,
                    model: config.llm?.model || '',
                  },
                })
              }
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#111214] px-2.5 py-1.5 font-mono text-xs text-white outline-none"
            />
          </div>
        </div>

        {llmStatus && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#111214] px-3 py-2 text-[11px]">
            <span className="text-gray-300">
              Active:{' '}
              <strong className="text-th-teal">
                {llmStatus.provider.toUpperCase()} · {llmStatus.activeModel || 'None'}
              </strong>
            </span>
            {llmStatus.models.length > 0 && llmStatus.provider !== 'builtin' && (
              <select
                value={config.llm?.model || llmStatus.activeModel || ''}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    llm: {
                      provider: config.llm?.provider || 'auto',
                      ollamaUrl: config.llm?.ollamaUrl || 'http://127.0.0.1:11434',
                      lmStudioUrl: config.llm?.lmStudioUrl || 'http://127.0.0.1:1234',
                      model: e.target.value,
                    },
                  })
                }
                className="rounded-lg border border-white/10 bg-[#18191D] px-2 py-1 text-[11px] text-white outline-none"
              >
                {llmStatus.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </section>

      {/* 4. Online Browser API Keys (Civitai & Hugging Face) */}
      <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#18191D] p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <KeyRound className="h-4 w-4 text-th-orange" />
          <span>{t.civitaiApiKeyLabel}</span>
        </div>
        <input
          type="password"
          value={config.civitai?.apiKey || ''}
          onChange={(e) => setConfig({ ...config, civitai: { apiKey: e.target.value } })}
          placeholder="civitai_..."
          className="w-full rounded-xl border border-white/10 bg-[#111214] px-3.5 py-2 font-mono text-xs text-white placeholder-gray-600 outline-none"
        />
        <p className="text-[11px] text-gray-500">{t.civitaiApiKeyHint}</p>

        <div className="border-t border-white/[0.08] pt-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <KeyRound className="h-4 w-4 text-th-teal" />
            <span>{t.hfTokenLabel}</span>
          </div>
          <input
            type="password"
            value={config.huggingface?.token || ''}
            onChange={(e) => setConfig({ ...config, huggingface: { token: e.target.value } })}
            placeholder="hf_..."
            className="mt-2 w-full rounded-xl border border-white/10 bg-[#111214] px-3.5 py-2 font-mono text-xs text-white placeholder-gray-600 outline-none"
          />
          <p className="mt-1.5 text-[11px] text-gray-500">{t.hfTokenHint}</p>
        </div>
      </section>

      {/* 5. Phone Pairing & Remote 4G/5G Access */}
      <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#18191D] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Shield className="h-4 w-4 text-th-teal" />
            <span>{t.phoneSecurityTitle}</span>
          </div>
          <button
            onClick={() => setPairModalOpen(true)}
            className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-white hover:bg-white/10"
          >
            <QrCode className="h-3.5 w-3.5 text-th-teal" /> {t.showQrCode}
          </button>
        </div>

        <label className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#111214] p-3 text-xs">
          <div>
            <div className="font-medium text-gray-100">{t.requirePairingTitle}</div>
            <div className="text-[11px] text-gray-500">{t.requirePairingDesc}</div>
          </div>
          <input
            type="checkbox"
            checked={config.auth.requirePairingOnLan}
            onChange={(e) =>
              setConfig({
                ...config,
                auth: { ...config.auth, requirePairingOnLan: e.target.checked },
              })
            }
            className="h-4 w-4 accent-th-accent"
          />
        </label>

        <div>
          <label className="flex items-center gap-1.5 text-xs font-medium text-gray-300">
            <Globe className="h-3.5 w-3.5 text-th-orange" /> {t.remoteBaseUrl}
          </label>
          <input
            type="text"
            value={config.remote.publicBaseUrl}
            onChange={(e) =>
              setConfig({ ...config, remote: { publicBaseUrl: e.target.value } })
            }
            placeholder="e.g. http://100.x.y.z:3188 (Tailscale) or https://studio.yourdomain.com"
            className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 font-mono text-xs text-white placeholder-gray-600 outline-none"
          />
          <div className="mt-2 rounded-xl border border-white/[0.06] bg-[#111214] p-3 text-[11px] leading-relaxed text-gray-400">
            <strong className="text-gray-200">Access from 4G/5G outside home:</strong>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li>
                <strong>Tailscale (Easiest &amp; Private):</strong> Install Tailscale on both your PC and
                Android phone, copy your PC&apos;s <code className="text-gray-200">100.x.y.z</code> IP
                above, and open <code className="text-gray-200">http://100.x.y.z:{config.port}</code>.
              </li>
              <li>
                <strong>Cloudflare Tunnel:</strong> Run{' '}
                <code className="text-gray-200">cloudflared tunnel --url http://127.0.0.1:{config.port}</code>{' '}
                and keep PIN pairing enabled above.
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
};
