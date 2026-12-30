import React, { useEffect, useState } from 'react';
import {
  Cpu,
  Loader2,
  RefreshCw,
  Settings,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type { LlmStatus, PromptReviseMode, PromptReviseResult } from '@matrixhub/shared';
import { api } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import { getT } from '../../i18n/translations';

interface PromptReviseModalProps {
  open: boolean;
  initialMode?: PromptReviseMode;
  prompt: string;
  negativePrompt: string;
  baseModel?: string;
  loraTriggerWords?: string[];
  onApply: (nextPrompt: string, nextNegative?: string) => void;
  onClose: () => void;
}

export const PromptReviseModal: React.FC<PromptReviseModalProps> = ({
  open,
  initialMode = 'enhance',
  prompt,
  negativePrompt,
  baseModel,
  loraTriggerWords,
  onApply,
  onClose,
}) => {
  const { lang, setPage, showToast } = useAppStore();
  const t = getT(lang);

  const [mode, setMode] = useState<PromptReviseMode>(initialMode);
  const [instruction, setInstruction] = useState('');
  const [llmStatus, setLlmStatus] = useState<LlmStatus | null>(null);
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PromptReviseResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setResult(null);
    setError('');
    void api
      .getLlmStatus()
      .then((status) => {
        setLlmStatus(status);
        setSelectedModel(status.activeModel || status.models[0] || '');
      })
      .catch(() => {});
  }, [open, initialMode]);

  if (!open) return null;

  const runRevise = async (overrideMode?: PromptReviseMode) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.revisePrompt({
        prompt,
        negativePrompt,
        mode: overrideMode || mode,
        instruction: instruction.trim() || undefined,
        baseModel,
        loraTriggerWords,
        modelOverride: selectedModel || undefined,
        lang,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Revision failed');
    } finally {
      setLoading(false);
    }
  };

  const modes: Array<{ id: PromptReviseMode; label: string }> = [
    { id: 'enhance', label: t.reviseEnhance },
    { id: 'translate', label: t.reviseTranslate },
    { id: 'refine', label: t.reviseRefine },
    { id: 'creative', label: t.reviseCreative },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-[#18191D] shadow-2xl sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-th-teal/15 text-th-teal">
              <Wand2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">{t.reviseTitle}</h2>
              <p className="text-[10px] text-gray-400">
                {baseModel ? `${baseModel} · ` : ''}
                {loraTriggerWords && loraTriggerWords.length > 0
                  ? `${loraTriggerWords.length} trigger(s) preserved`
                  : 'Dynamic engine'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          {/* Live Local LLM Engine Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#111214] px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <Cpu
                className={`h-3.5 w-3.5 shrink-0 ${
                  llmStatus?.provider === 'ollama' || llmStatus?.provider === 'lmstudio'
                    ? 'text-emerald-400'
                    : 'text-th-gold'
                }`}
              />
              <span className="truncate font-medium text-gray-200">
                {llmStatus?.provider === 'ollama'
                  ? `Ollama (${llmStatus.models.length})`
                  : llmStatus?.provider === 'lmstudio'
                    ? `LM Studio (${llmStatus.models.length})`
                    : 'Built-in Smart Engine'}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {llmStatus && llmStatus.models.length > 1 && (
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="max-w-[160px] rounded-lg border border-white/10 bg-[#1D1E23] px-2 py-1 text-[11px] text-white outline-none"
                >
                  {llmStatus.models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
              <button
                onClick={() => {
                  onClose();
                  setPage('settings');
                }}
                className="rounded-lg p-1 text-gray-400 hover:bg-white/10 hover:text-white"
                title={t.navSettings}
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* 4 Revise Mode Pills */}
          <div className="grid grid-cols-4 gap-1.5">
            {modes.map((m) => (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`rounded-xl border py-2 text-[11px] font-medium transition ${
                  mode === m.id
                    ? 'border-th-accent bg-th-accent/15 text-white'
                    : 'border-white/[0.08] bg-[#111214] text-gray-400 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Optional Custom Instruction */}
          <input
            type="text"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder={t.reviseInstructionPlaceholder}
            className="w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2.5 text-xs text-white placeholder-gray-500 outline-none focus:border-white/25"
          />

          <button
            onClick={() => void runRevise()}
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-th-gradient py-2.5 text-xs font-semibold text-white shadow-lg transition hover:bg-th-gradient-hover disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>{loading ? t.revising : t.reviseAction}</span>
          </button>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-red-300">
              {error}
            </div>
          )}

          {/* Result Preview */}
          {result && (
            <div className="space-y-2.5 rounded-2xl border border-th-teal/30 bg-[#111214] p-3">
              <div className="flex items-center justify-between text-[10px] text-gray-400">
                <span className="font-mono text-th-teal">
                  {result.engine.toUpperCase()} · {result.modelUsed}
                </span>
                <button
                  onClick={() => void runRevise()}
                  disabled={loading}
                  className="flex items-center gap-1 text-gray-300 hover:text-white"
                >
                  <RefreshCw className="h-3 w-3" /> {t.tryAgain}
                </button>
              </div>

              <div>
                <div className="mb-1 text-[10px] font-medium uppercase text-gray-500">
                  Positive
                </div>
                <p className="whitespace-pre-wrap rounded-lg bg-[#18191D] p-2.5 text-xs leading-relaxed text-white">
                  {result.prompt}
                </p>
              </div>

              {result.negativePrompt && (
                <div>
                  <div className="mb-1 text-[10px] font-medium uppercase text-gray-500">
                    {t.negativePrompt}
                  </div>
                  <p className="whitespace-pre-wrap rounded-lg bg-[#18191D] p-2 text-[11px] leading-relaxed text-gray-400">
                    {result.negativePrompt}
                  </p>
                </div>
              )}

              {result.notes && (
                <p className="text-[11px] leading-relaxed text-gray-400">{result.notes}</p>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  onClick={() => {
                    onApply(result.prompt);
                    showToast(t.applyPositive);
                    onClose();
                  }}
                  className="rounded-xl border border-white/15 bg-[#22242A] py-2 font-medium text-gray-100 hover:bg-[#2B2E36]"
                >
                  {t.applyPositive}
                </button>
                <button
                  onClick={() => {
                    onApply(result.prompt, result.negativePrompt);
                    showToast(t.applyBoth);
                    onClose();
                  }}
                  className="rounded-xl bg-th-gradient py-2 font-semibold text-white hover:bg-th-gradient-hover"
                >
                  {t.applyBoth}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
