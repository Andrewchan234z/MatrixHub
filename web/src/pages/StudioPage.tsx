import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Dices,
  Lock,
  LockOpen,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  Workflow,
  X,
} from 'lucide-react';
import {
  parseA1111Parameters,
  type AspectPreset,
  type StudioMode,
} from '@matrixhub/shared';
import { api, withMediaToken } from '../api/client';
import { useAppStore } from '../store/useAppStore';
import { getT } from '../i18n/translations';
import { ModelPickerModal } from '../components/studio/ModelPickerModal';
import { TaskFeed } from '../components/studio/TaskFeed';
import {
  PromptTagAutocomplete,
  adjustLastTagWeight,
} from '../components/studio/PromptTagAutocomplete';
import { PromptReviseModal } from '../components/studio/PromptReviseModal';

const ASPECT_PRESETS: Array<{ id: AspectPreset; w: number; h: number; labelKey: 'portrait' | 'landscape' | 'square' | 'custom' }> = [
  { id: 'portrait', w: 768, h: 1152, labelKey: 'portrait' },
  { id: 'landscape', w: 1152, h: 768, labelKey: 'landscape' },
  { id: 'square', w: 1024, h: 1024, labelKey: 'square' },
  { id: 'custom', w: 832, h: 1216, labelKey: 'custom' },
];

const DEFAULT_SAMPLERS = [
  'euler_ancestral',
  'euler',
  'dpmpp_2m',
  'dpmpp_2m_sde',
  'dpmpp_3m_sde',
  'dpmpp_sde',
  'ddim',
  'uni_pc',
  'lcm',
];

const DEFAULT_SCHEDULERS = ['normal', 'karras', 'exponential', 'sgm_uniform', 'simple', 'beta'];

const RANDOM_PROMPTS = [
  'masterpiece, best quality, cyberpunk skyline rooftop at twilight, neon rain reflections, cinematic rim lighting, ultra detailed',
  'photorealistic editorial portrait, warm golden hour sunlight through studio blinds, 85mm lens, shallow depth of field',
  'fantasy floating citadel above emerald clouds, dramatic volumetric sunbeams, matte painting, intricate architecture',
  'anime illustration, vibrant ink wash and impasto brushstrokes, wandering swordsman under cherry blossoms, dynamic wind',
];

export const StudioPage: React.FC = () => {
  const {
    lang,
    models,
    jobs,
    workflows,
    presets,
    systemStatus,
    studio,
    mobileStudioTab,
    submitting,
    setPage,
    setMobileStudioTab,
    updateStudio,
    resetStudio,
    selectCheckpoint,
    addLora,
    toggleLoraEnabled,
    updateLoraWeight,
    removeLora,
    injectTriggerWord,
    applyMetadataToStudio,
    submitGeneration,
    refreshWorkflowsAndPresets,
    showToast,
  } = useAppStore();

  const t = getT(lang);

  const [pickerMode, setPickerMode] = useState<'checkpoint' | 'lora' | null>(null);
  const [showNegPrompt, setShowNegPrompt] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showHires, setShowHires] = useState(studio.hiresFix.enabled);
  const [showAdetailer, setShowAdetailer] = useState(studio.adetailer.enabled);
  const [showControlNet, setShowControlNet] = useState(studio.controlNet.enabled);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [presetsModalOpen, setPresetsModalOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [expandedPromptTarget, setExpandedPromptTarget] = useState<'positive' | 'negative' | null>(null);
  const [reviseOpen, setReviseOpen] = useState(false);
  const [reviseBusy, setReviseBusy] = useState(false);

  const activeCheckpoint = useMemo(
    () =>
      models.find(
        (m) =>
          (m.category === 'checkpoint' || m.category === 'diffusion_model') &&
          m.relativePath === studio.checkpoint
      ) || models.find((m) => m.category === 'checkpoint' || m.category === 'diffusion_model'),
    [models, studio.checkpoint]
  );

  const vaes = useMemo(() => models.filter((m) => m.category === 'vae'), [models]);
  const controlNets = useMemo(() => models.filter((m) => m.category === 'controlnet'), [models]);
  const upscalers = useMemo(() => models.filter((m) => m.category === 'upscaler'), [models]);

  const activeBackendHealth = systemStatus?.backends.find(
    (b) => b.type === systemStatus.activeBackend
  );
  const samplerOptions =
    activeBackendHealth?.samplers && activeBackendHealth.samplers.length > 0
      ? activeBackendHealth.samplers
      : DEFAULT_SAMPLERS;
  const schedulerOptions =
    activeBackendHealth?.schedulers && activeBackendHealth.schedulers.length > 0
      ? activeBackendHealth.schedulers
      : DEFAULT_SCHEDULERS;

  const runningCount = jobs.filter((j) => j.status === 'running' || j.status === 'queued').length;

  const activeWorkflow = useMemo(
    () => workflows.find((w) => w.id === studio.workflowId) || workflows[0],
    [workflows, studio.workflowId]
  );

  const handleImageFile = (file: File | undefined, target: 'img2img' | 'controlnet') => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      if (target === 'img2img') {
        updateStudio({ initImageDataUrl: reader.result });
      } else {
        updateStudio({
          controlNet: { ...studio.controlNet, enabled: true, imageDataUrl: reader.result },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePasteApply = () => {
    const parsed = parseA1111Parameters(pasteText);
    if (!parsed.prompt && !parsed.steps) {
      showToast('Could not detect valid generation parameters');
      return;
    }
    applyMetadataToStudio(parsed);
    setPasteModalOpen(false);
    setPasteText('');
  };

  const handleSavePreset = async () => {
    if (!newPresetName.trim()) return;
    await api.savePreset({
      name: newPresetName.trim(),
      description: `${studio.width}×${studio.height} · ${studio.sampler} · ${studio.steps} steps · CFG ${studio.cfgScale}`,
      params: {
        checkpoint: studio.checkpoint,
        vae: studio.vae,
        loras: studio.loras,
        prompt: studio.prompt,
        negativePrompt: studio.negativePrompt,
        aspectPreset: studio.aspectPreset,
        width: studio.width,
        height: studio.height,
        sampler: studio.sampler,
        scheduler: studio.scheduler,
        steps: studio.steps,
        cfgScale: studio.cfgScale,
        clipSkip: studio.clipSkip,
      },
    });
    await refreshWorkflowsAndPresets();
    setNewPresetName('');
    showToast('Saved Studio preset');
  };

  const activeLoraTriggers = useMemo(
    () =>
      studio.loras
        .filter((l) => l.enabled !== false)
        .flatMap((l) => l.triggerWords || [])
        .filter(Boolean),
    [studio.loras]
  );

  const handleDynamicDice = async () => {
    setReviseBusy(true);
    try {
      const res = await api.revisePrompt({
        prompt: studio.prompt,
        negativePrompt: studio.negativePrompt,
        mode: 'creative',
        baseModel: activeCheckpoint?.baseModel,
        loraTriggerWords: activeLoraTriggers,
        lang,
      });
      updateStudio({ prompt: res.prompt });
      showToast(`${res.engine.toUpperCase()} · ${t.reviseCreative}`);
    } catch {
      const pick = RANDOM_PROMPTS[Math.floor(Math.random() * RANDOM_PROMPTS.length)];
      updateStudio({ prompt: pick });
    } finally {
      setReviseBusy(false);
    }
  };

  // ---- Reusable Prompt Composer Card (auto-growing + negative autocomplete + full-screen editor) ----
  const posRows = Math.min(8, Math.max(3, studio.prompt.split('\n').length + Math.floor(studio.prompt.length / 80)));
  const negRows = Math.min(6, Math.max(2, studio.negativePrompt.split('\n').length + Math.floor(studio.negativePrompt.length / 90)));

  const promptComposer = (
    <div className="rounded-2xl border border-white/[0.08] bg-[#18191D] p-3.5">
      <div className="flex items-start gap-1.5">
        <textarea
          rows={posRows}
          value={studio.prompt}
          onChange={(e) => updateStudio({ prompt: e.target.value })}
          placeholder={t.promptPlaceholder}
          className="max-h-48 w-full resize-none bg-transparent text-sm leading-relaxed text-white placeholder-gray-500 outline-none"
        />
        <button
          type="button"
          onClick={() => setExpandedPromptTarget('positive')}
          className="shrink-0 rounded-lg p-1.5 text-gray-500 hover:bg-white/10 hover:text-white"
          title={t.expandPrompt}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Local Stability Matrix 85k Danbooru/e621 Tag Autocomplete */}
      <PromptTagAutocomplete
        value={studio.prompt}
        onSelectTag={(nextPrompt) => updateStudio({ prompt: nextPrompt })}
      />

      {showNegPrompt && (
        <div className="mt-2 border-t border-white/[0.08] pt-2">
          <div className="flex items-center justify-between text-[11px] text-gray-400">
            <span className="font-medium text-gray-300">{t.negativePrompt}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setExpandedPromptTarget('negative')}
                className="text-gray-500 hover:text-gray-200"
                title={t.expandPrompt}
              >
                <Maximize2 className="h-3 w-3" />
              </button>
              <button
                onClick={() => updateStudio({ negativePrompt: '' })}
                className="text-gray-500 hover:text-gray-200"
              >
                {t.clear}
              </button>
            </div>
          </div>
          <textarea
            rows={negRows}
            value={studio.negativePrompt}
            onChange={(e) => updateStudio({ negativePrompt: e.target.value })}
            placeholder={t.negativePlaceholder}
            className="mt-1 max-h-36 w-full resize-none bg-transparent text-xs leading-relaxed text-gray-300 placeholder-gray-600 outline-none"
          />
          <PromptTagAutocomplete
            value={studio.negativePrompt}
            onSelectTag={(nextNeg) => updateStudio({ negativePrompt: nextNeg })}
          />
        </div>
      )}

      {/* Prompt Utilities + Desktop Generate CTA */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowNegPrompt((v) => !v)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
              showNegPrompt
                ? 'border-th-teal/50 bg-th-teal/10 text-th-teal'
                : 'border-white/10 bg-[#22242A] text-gray-400 hover:text-white'
            }`}
          >
            {t.negativePrompt}
          </button>

          <button
            onClick={() => void handleDynamicDice()}
            disabled={reviseBusy}
            className="rounded-lg border border-white/10 bg-[#22242A] p-1.5 text-gray-400 hover:text-white disabled:opacity-50"
            title={t.reviseCreative}
          >
            <Dices className={`h-3.5 w-3.5 ${reviseBusy ? 'animate-spin text-th-teal' : ''}`} />
          </button>

          <button
            onClick={() => setReviseOpen(true)}
            className="flex items-center gap-1 rounded-lg border border-th-teal/40 bg-th-teal/10 px-2 py-1 text-[11px] font-medium text-th-teal hover:bg-th-teal/20"
            title={t.reviseTitle}
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.reviseEnhance}</span>
          </button>

          {/* Touch-Friendly Weight Helper (-0.1 / +0.1 on last tag) */}
          <div className="flex items-center overflow-hidden rounded-lg border border-white/10 bg-[#22242A] text-[11px] font-mono">
            <button
              type="button"
              onClick={() => updateStudio({ prompt: adjustLastTagWeight(studio.prompt, -0.1) })}
              className="px-2 py-1 text-gray-300 hover:bg-white/10 hover:text-white"
              title="Decrease weight of last tag"
            >
              -0.1
            </button>
            <span className="h-3.5 w-px bg-white/10" />
            <button
              type="button"
              onClick={() => updateStudio({ prompt: adjustLastTagWeight(studio.prompt, 0.1) })}
              className="px-2 py-1 text-th-teal hover:bg-white/10"
              title="Increase weight of last tag"
            >
              +0.1
            </button>
          </div>
        </div>

        {/* Desktop Batch Size + Primary Gradient Generate CTA */}
        <div className="hidden items-center gap-2 md:flex">
          <select
            value={studio.batchSize}
            onChange={(e) => updateStudio({ batchSize: Number(e.target.value) })}
            className="h-9 rounded-xl border border-white/10 bg-[#22242A] px-2.5 text-xs font-medium text-gray-200 outline-none"
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {t.imagesCount(n)}
              </option>
            ))}
          </select>

          <button
            onClick={() => submitGeneration()}
            disabled={submitting}
            className="flex h-9 items-center gap-1.5 rounded-xl bg-th-gradient px-5 text-xs font-semibold text-white shadow-[0_4px_20px_rgba(236,79,40,0.4)] transition hover:bg-th-gradient-hover active:scale-[0.98] disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{submitting ? 'Queuing...' : t.generate}</span>
          </button>
        </div>
      </div>
    </div>
  );

  // ---- Left Controls Stack (shared between Desktop Left Pane and Mobile Workspace Tab) ----
  const controlsStack = (
    <div className="space-y-3">
      {/* Mode Tabs (Txt2Img / Img2Img / Workflow) */}
      <div className="flex items-center gap-4 border-b border-white/[0.08] px-1">
        {(
          [
            { id: 'txt2img', label: t.txt2img },
            { id: 'img2img', label: t.img2img },
            { id: 'workflow', label: t.workflowMode },
          ] as Array<{ id: StudioMode; label: string }>
        ).map((tab) => {
          const active = studio.mode === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => updateStudio({ mode: tab.id })}
              className={`relative pb-2.5 text-xs font-semibold transition ${
                active ? 'text-white' : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              {tab.label}
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-th-accent" />
              )}
            </button>
          );
        })}
      </div>

      {/* Mobile Prompt Composer sits directly under Mode Tabs */}
      {studio.mode !== 'workflow' && <div className="md:hidden">{promptComposer}</div>}

      {/* WORKFLOW MODE PANEL */}
      {studio.mode === 'workflow' ? (
        <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#18191D] p-3.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Workflow className="h-4 w-4 text-th-teal" /> ComfyUI Workflow Runner
            </span>
            <button
              onClick={() => setPage('workflows')}
              className="text-[11px] text-th-teal hover:underline"
            >
              Manage / Import →
            </button>
          </div>

          <select
            value={activeWorkflow?.id || ''}
            onChange={(e) => {
              const wf = workflows.find((w) => w.id === e.target.value);
              if (wf) {
                updateStudio({
                  workflowId: wf.id,
                  workflowInputs: Object.fromEntries(wf.fields.map((f) => [f.id, f.defaultValue])),
                });
              }
            }}
            className="w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-xs text-white outline-none"
          >
            {workflows.map((wf) => (
              <option key={wf.id} value={wf.id}>
                {wf.name}
              </option>
            ))}
          </select>

          {activeWorkflow && (
            <div className="space-y-2.5 pt-1">
              {activeWorkflow.fields.map((field) => {
                const currentVal = studio.workflowInputs?.[field.id] ?? field.defaultValue;
                return (
                  <div key={field.id} className="space-y-1">
                    <label className="text-[11px] font-medium text-gray-400">{field.label}</label>
                    {field.fieldType === 'textarea' ? (
                      <textarea
                        rows={2}
                        value={String(currentVal)}
                        onChange={(e) =>
                          updateStudio({
                            workflowId: activeWorkflow.id,
                            workflowInputs: { ...studio.workflowInputs, [field.id]: e.target.value },
                          })
                        }
                        className="w-full rounded-xl border border-white/10 bg-[#111214] p-2.5 text-xs text-white outline-none focus:border-white/25"
                      />
                    ) : field.fieldType === 'number' || field.fieldType === 'seed' ? (
                      <input
                        type="number"
                        step={field.step || 1}
                        value={Number(currentVal)}
                        onChange={(e) =>
                          updateStudio({
                            workflowId: activeWorkflow.id,
                            workflowInputs: {
                              ...studio.workflowInputs,
                              [field.id]: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 font-mono text-xs text-white outline-none"
                      />
                    ) : (
                      <input
                        type="text"
                        value={String(currentVal)}
                        onChange={(e) =>
                          updateStudio({
                            workflowId: activeWorkflow.id,
                            workflowInputs: { ...studio.workflowInputs, [field.id]: e.target.value },
                          })
                        }
                        className="w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-xs text-white outline-none"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* 1. MODELS CARD */}
          <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#18191D] p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">{t.modelsSection}</span>
              <span className="text-[10px] uppercase tracking-wider text-gray-500">
                {systemStatus?.activeBackend || 'auto'}
              </span>
            </div>

            {/* Active Base Checkpoint Selector Card */}
            <button
              onClick={() => setPickerMode('checkpoint')}
              className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-[#111214] p-2 text-left transition hover:border-white/25"
            >
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-[#3B182F] to-[#16171C]">
                {activeCheckpoint?.previewUrl ? (
                  <img
                    src={withMediaToken(activeCheckpoint.previewUrl) || ''}
                    alt={activeCheckpoint.displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-mono text-[9px] text-white/40">
                    {activeCheckpoint?.baseModel || 'SDXL'}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <span className="inline-block rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-medium text-th-orange">
                  {activeCheckpoint?.category === 'diffusion_model' ? 'UNET / Diffusion' : t.baseCheckpoint} ·{' '}
                  {activeCheckpoint?.baseModel || 'Local'}
                </span>
                <div className="mt-0.5 truncate text-xs font-semibold text-white">
                  {activeCheckpoint?.displayName || studio.checkpoint || t.selectCheckpoint}
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-gray-500" />
            </button>

            {/* Stacked LoRAs with Enable/Disable Toggle */}
            {studio.loras.length > 0 && (
              <div className="space-y-2">
                {studio.loras.map((lora) => {
                  const isEnabled = lora.enabled !== false;
                  return (
                    <div
                      key={lora.id}
                      className={`rounded-xl border border-white/[0.08] bg-[#111214] p-2.5 transition ${
                        isEnabled ? '' : 'opacity-55'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleLoraEnabled(lora.id)}
                            className={`relative h-5 w-9 shrink-0 rounded-full transition ${
                              isEnabled ? 'bg-th-teal' : 'bg-white/15'
                            }`}
                            title={isEnabled ? t.loraEnabled : t.loraPaused}
                            aria-label={isEnabled ? t.loraEnabled : t.loraPaused}
                          >
                            <span
                              className={`absolute top-0.5 h-4 w-4 rounded-full bg-[#111214] shadow transition ${
                                isEnabled ? 'left-4' : 'left-0.5'
                              }`}
                            />
                          </button>
                          <span
                            className={`truncate text-xs font-medium ${
                              isEnabled ? 'text-gray-100' : 'text-gray-400 line-through'
                            }`}
                          >
                            {lora.displayName}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="rounded bg-[#1D1E23] px-1.5 py-0.5 font-mono text-[11px] text-th-teal tabular-nums">
                            {lora.weight.toFixed(2)}
                          </span>
                          <button
                            onClick={() => removeLora(lora.id)}
                            className="text-gray-500 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={-2}
                        max={2}
                        step={0.05}
                        value={lora.weight}
                        disabled={!isEnabled}
                        onChange={(e) => updateLoraWeight(lora.id, parseFloat(e.target.value))}
                        className="th-slider mt-2 w-full disabled:opacity-40"
                      />
                      {lora.triggerWords.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {lora.triggerWords.slice(0, 4).map((w) => (
                            <button
                              key={w}
                              onClick={() => injectTriggerWord(w)}
                              className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-gray-300 hover:bg-th-teal/20 hover:text-th-teal"
                            >
                              + {w}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add LoRA & ControlNet Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setPickerMode('lora')}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#22242A] py-2 text-xs font-medium text-gray-200 transition hover:border-white/25 hover:bg-[#2A2C34]"
              >
                <Plus className="h-3.5 w-3.5 text-th-teal" />
                <span>{t.addLora}</span>
              </button>
              <button
                onClick={() => {
                  const next = !showControlNet;
                  setShowControlNet(next);
                  updateStudio({ controlNet: { ...studio.controlNet, enabled: next } });
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-medium transition ${
                  studio.controlNet.enabled
                    ? 'border-th-accent/60 bg-th-accent/15 text-white'
                    : 'border-white/10 bg-[#22242A] text-gray-200 hover:border-white/25'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-th-orange" />
                <span>{t.addControlNet}</span>
              </button>
            </div>

            {/* Optional ControlNet Slot */}
            {showControlNet && (
              <div className="space-y-2 rounded-xl border border-white/10 bg-[#111214] p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-gray-200">ControlNet Guidance</span>
                  <input
                    type="checkbox"
                    checked={studio.controlNet.enabled}
                    onChange={(e) =>
                      updateStudio({
                        controlNet: { ...studio.controlNet, enabled: e.target.checked },
                      })
                    }
                    className="accent-th-accent"
                  />
                </div>
                <select
                  value={studio.controlNet.model}
                  onChange={(e) =>
                    updateStudio({
                      controlNet: { ...studio.controlNet, model: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#1D1E23] px-2.5 py-1.5 text-xs text-white outline-none"
                >
                  <option value="">Select ControlNet model...</option>
                  {controlNets.map((c) => (
                    <option key={c.id} value={c.relativePath}>
                      {c.displayName}
                    </option>
                  ))}
                </select>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-white/15 bg-[#18191D] py-3 text-[11px] text-gray-400 hover:border-white/30">
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {studio.controlNet.imageDataUrl
                      ? 'Reference image loaded (tap to change)'
                      : 'Upload pose / depth / canny image'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImageFile(e.target.files?.[0], 'controlnet')}
                  />
                </label>
                <div className="flex items-center justify-between text-[11px] text-gray-400">
                  <span>Weight</span>
                  <span className="font-mono text-white">{studio.controlNet.weight.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={studio.controlNet.weight}
                  onChange={(e) =>
                    updateStudio({
                      controlNet: { ...studio.controlNet, weight: parseFloat(e.target.value) },
                    })
                  }
                  className="th-slider w-full"
                />
              </div>
            )}

            {/* VAE Dropdown */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <label className="text-xs text-gray-400">{t.vaeLabel}</label>
              <select
                value={studio.vae}
                onChange={(e) => updateStudio({ vae: e.target.value })}
                className="w-48 rounded-lg border border-white/10 bg-[#111214] px-2.5 py-1.5 text-xs text-gray-200 outline-none"
              >
                <option value="Automatic">Automatic</option>
                {vaes.map((v) => (
                  <option key={v.id} value={v.relativePath}>
                    {v.displayName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 2. IMG2IMG UPLOAD CARD (visible in Img2Img mode) */}
          {studio.mode === 'img2img' && (
            <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#18191D] p-3.5">
              <span className="text-xs font-semibold text-white">Source Image &amp; Denoise</span>
              {studio.initImageDataUrl ? (
                <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#111214]">
                  <img
                    src={studio.initImageDataUrl}
                    alt="Init"
                    className="max-h-48 w-full object-contain"
                  />
                  <button
                    onClick={() => updateStudio({ initImageDataUrl: undefined })}
                    className="absolute right-2 top-2 rounded-full bg-black/70 p-1.5 text-gray-200 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#111214] py-6 text-xs text-gray-400 hover:border-white/30">
                  <Upload className="mb-1.5 h-5 w-5 text-th-teal" />
                  <span>Tap to upload or pick photo from phone</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImageFile(e.target.files?.[0], 'img2img')}
                  />
                </label>
              )}

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-400">{t.denoising}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateStudio({
                          denoisingStrength: Math.max(
                            0.05,
                            Math.round((studio.denoisingStrength - 0.05) * 100) / 100
                          ),
                        })
                      }
                      className="flex h-6 w-6 items-center justify-center rounded bg-[#111214] text-gray-300 hover:bg-white/10"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-10 rounded bg-[#111214] py-0.5 text-center font-mono text-white tabular-nums">
                      {studio.denoisingStrength.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateStudio({
                          denoisingStrength: Math.min(
                            1,
                            Math.round((studio.denoisingStrength + 0.05) * 100) / 100
                          ),
                        })
                      }
                      className="flex h-6 w-6 items-center justify-center rounded bg-[#111214] text-gray-300 hover:bg-white/10"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={studio.denoisingStrength}
                  onChange={(e) =>
                    updateStudio({ denoisingStrength: parseFloat(e.target.value) })
                  }
                  className="th-slider mt-1.5 w-full"
                />
              </div>
            </div>
          )}

          {/* 3. SETTINGS CARD */}
          <div className="space-y-3.5 rounded-2xl border border-white/[0.08] bg-[#18191D] p-3.5">
            <span className="text-xs font-semibold text-white">{t.settingsSection}</span>

            {/* 4-Way Aspect Ratio Segmented Selector */}
            <div>
              <label className="text-[11px] text-gray-400">{t.aspectRatio}</label>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {ASPECT_PRESETS.map((ap) => {
                  const active = studio.aspectPreset === ap.id;
                  return (
                    <button
                      key={ap.id}
                      onClick={() =>
                        updateStudio({
                          aspectPreset: ap.id,
                          ...(ap.id !== 'custom' ? { width: ap.w, height: ap.h } : {}),
                        })
                      }
                      className={`rounded-lg border py-1.5 text-center transition ${
                        active
                          ? 'border-th-accent bg-th-accent/15 text-white'
                          : 'border-white/[0.08] bg-[#111214] text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      <div className="text-[11px] font-medium">{t[ap.labelKey]}</div>
                      <div className="text-[9px] text-gray-500 tabular-nums">
                        {ap.id === 'custom' ? `${studio.width}×${studio.height}` : `${ap.w}×${ap.h}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Width & Height Paired Sliders with Touch Steppers */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-gray-400">{t.width}</span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateStudio({
                          width: Math.max(256, studio.width - 64),
                          aspectPreset: 'custom',
                        })
                      }
                      className="flex h-5 w-5 items-center justify-center rounded bg-[#111214] text-gray-300 hover:bg-white/10"
                    >
                      <Minus className="h-2.5 w-2.5" />
                    </button>
                    <input
                      type="number"
                      step={64}
                      min={256}
                      max={2048}
                      value={studio.width}
                      onChange={(e) =>
                        updateStudio({ width: Number(e.target.value), aspectPreset: 'custom' })
                      }
                      className="w-12 rounded-md bg-[#111214] px-1 py-0.5 text-center font-mono text-[11px] text-white outline-none tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateStudio({
                          width: Math.min(2048, studio.width + 64),
                          aspectPreset: 'custom',
                        })
                      }
                      className="flex h-5 w-5 items-center justify-center rounded bg-[#111214] text-gray-300 hover:bg-white/10"
                    >
                      <Plus className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={512}
                  max={1536}
                  step={64}
                  value={studio.width}
                  onChange={(e) =>
                    updateStudio({ width: Number(e.target.value), aspectPreset: 'custom' })
                  }
                  className="th-slider mt-1.5 w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-gray-400">{t.height}</span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateStudio({
                          height: Math.max(256, studio.height - 64),
                          aspectPreset: 'custom',
                        })
                      }
                      className="flex h-5 w-5 items-center justify-center rounded bg-[#111214] text-gray-300 hover:bg-white/10"
                    >
                      <Minus className="h-2.5 w-2.5" />
                    </button>
                    <input
                      type="number"
                      step={64}
                      min={256}
                      max={2048}
                      value={studio.height}
                      onChange={(e) =>
                        updateStudio({ height: Number(e.target.value), aspectPreset: 'custom' })
                      }
                      className="w-12 rounded-md bg-[#111214] px-1 py-0.5 text-center font-mono text-[11px] text-white outline-none tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateStudio({
                          height: Math.min(2048, studio.height + 64),
                          aspectPreset: 'custom',
                        })
                      }
                      className="flex h-5 w-5 items-center justify-center rounded bg-[#111214] text-gray-300 hover:bg-white/10"
                    >
                      <Plus className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={512}
                  max={1536}
                  step={64}
                  value={studio.height}
                  onChange={(e) =>
                    updateStudio({ height: Number(e.target.value), aspectPreset: 'custom' })
                  }
                  className="th-slider mt-1.5 w-full"
                />
              </div>
            </div>

            {/* Sampler & Scheduler */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-gray-400">{t.samplingMethod}</label>
                <select
                  value={studio.sampler}
                  onChange={(e) => updateStudio({ sampler: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#111214] px-2.5 py-1.5 text-xs text-white outline-none"
                >
                  {samplerOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] text-gray-400">{t.scheduler}</label>
                <select
                  value={studio.scheduler}
                  onChange={(e) => updateStudio({ scheduler: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#111214] px-2.5 py-1.5 text-xs text-white outline-none"
                >
                  {schedulerOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Steps & CFG Paired Sliders with Touch Steppers */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-gray-400">{t.steps}</span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => updateStudio({ steps: Math.max(4, studio.steps - 1) })}
                      className="flex h-5 w-5 items-center justify-center rounded bg-[#111214] text-gray-300 hover:bg-white/10"
                    >
                      <Minus className="h-2.5 w-2.5" />
                    </button>
                    <span className="w-7 rounded bg-[#111214] py-0.5 text-center font-mono text-white tabular-nums">
                      {studio.steps}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateStudio({ steps: Math.min(60, studio.steps + 1) })}
                      className="flex h-5 w-5 items-center justify-center rounded bg-[#111214] text-gray-300 hover:bg-white/10"
                    >
                      <Plus className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={4}
                  max={60}
                  step={1}
                  value={studio.steps}
                  onChange={(e) => updateStudio({ steps: Number(e.target.value) })}
                  className="th-slider mt-1.5 w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-gray-400">{t.cfgScale}</span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateStudio({
                          cfgScale: Math.max(1, Math.round((studio.cfgScale - 0.5) * 10) / 10),
                        })
                      }
                      className="flex h-5 w-5 items-center justify-center rounded bg-[#111214] text-gray-300 hover:bg-white/10"
                    >
                      <Minus className="h-2.5 w-2.5" />
                    </button>
                    <span className="w-8 rounded bg-[#111214] py-0.5 text-center font-mono text-white tabular-nums">
                      {studio.cfgScale.toFixed(1)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateStudio({
                          cfgScale: Math.min(15, Math.round((studio.cfgScale + 0.5) * 10) / 10),
                        })
                      }
                      className="flex h-5 w-5 items-center justify-center rounded bg-[#111214] text-gray-300 hover:bg-white/10"
                    >
                      <Plus className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={1}
                  max={15}
                  step={0.5}
                  value={studio.cfgScale}
                  onChange={(e) => updateStudio({ cfgScale: parseFloat(e.target.value) })}
                  className="th-slider mt-1.5 w-full"
                />
              </div>
            </div>

            {/* Seed Input + Dice Randomizer + Lock/Unlock Toggle */}
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <label className="text-gray-400">{t.seed}</label>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    studio.seedLocked
                      ? 'bg-th-accent/20 text-th-orange'
                      : 'bg-white/[0.06] text-gray-400'
                  }`}
                >
                  {studio.seedLocked
                    ? lang === 'zh-TW'
                      ? '🔒 已鎖定種子'
                      : '🔒 Seed Locked'
                    : lang === 'zh-TW'
                      ? '🎲 每次隨機'
                      : '🎲 Random Each Run'}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  value={studio.seed >= 0 ? String(studio.seed) : ''}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '');
                    if (!digits) {
                      updateStudio({ seed: -1, seedLocked: false });
                    } else {
                      updateStudio({ seed: parseInt(digits, 10), seedLocked: true });
                    }
                  }}
                  placeholder={
                    lang === 'zh-TW' ? '留空＝每次隨機生成' : 'Empty = random every run'
                  }
                  className={`w-full rounded-lg border bg-[#111214] px-3 py-2 font-mono text-xs text-white outline-none tabular-nums transition ${
                    studio.seedLocked
                      ? 'border-th-accent/60'
                      : 'border-white/10 focus:border-white/25'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => {
                    const rolled = Math.floor(Math.random() * 2147483647) + 1;
                    updateStudio({ seed: studio.seedLocked ? rolled : -1 });
                  }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#22242A] text-gray-300 hover:text-white active:scale-95"
                  title={
                    studio.seedLocked
                      ? lang === 'zh-TW'
                        ? '重新骰一個隨機數字'
                        : 'Roll a new random seed'
                      : lang === 'zh-TW'
                        ? '清空為隨機'
                        : 'Clear to random'
                  }
                >
                  <Dices className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (studio.seedLocked) {
                      updateStudio({ seedLocked: false });
                    } else {
                      const nextSeed =
                        studio.seed >= 0
                          ? studio.seed
                          : Math.floor(Math.random() * 2147483647) + 1;
                      updateStudio({ seed: nextSeed, seedLocked: true });
                    }
                  }}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition active:scale-95 ${
                    studio.seedLocked
                      ? 'border-th-accent bg-th-accent text-white shadow-[0_0_12px_rgba(236,79,40,0.45)]'
                      : 'border-white/10 bg-[#22242A] text-gray-400 hover:text-white'
                  }`}
                  title={
                    studio.seedLocked
                      ? lang === 'zh-TW'
                        ? '點擊解鎖（恢復每次隨機）'
                        : 'Unlock seed (random each run)'
                      : lang === 'zh-TW'
                        ? '點擊鎖定目前種子'
                        : 'Lock current seed'
                  }
                  aria-label="Toggle seed lock"
                >
                  {studio.seedLocked ? (
                    <Lock className="h-4 w-4" />
                  ) : (
                    <LockOpen className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Collapsible Advanced Settings */}
            <div className="border-t border-white/[0.06] pt-2">
              <button
                onClick={() => setShowAdvanced((v) => !v)}
                className="flex w-full items-center justify-between text-[11px] font-medium text-gray-400 hover:text-white"
              >
                <span>{t.advancedSettings}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition ${showAdvanced ? 'rotate-180' : ''}`}
                />
              </button>
              {showAdvanced && (
                <div className="mt-2.5 grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-gray-400">
                      <span>{t.clipSkip}</span>
                      <span className="font-mono text-white">{studio.clipSkip}</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={4}
                      step={1}
                      value={studio.clipSkip}
                      onChange={(e) => updateStudio({ clipSkip: Number(e.target.value) })}
                      className="th-slider mt-1 w-full"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-gray-400">Backend Override</label>
                    <select
                      value={studio.backend || 'auto'}
                      onChange={(e) =>
                        updateStudio({ backend: e.target.value as typeof studio.backend })
                      }
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#111214] px-2 py-1 text-xs text-white outline-none"
                    >
                      <option value="auto">Auto</option>
                      <option value="comfyui">ComfyUI</option>
                      <option value="forge">Forge / A1111</option>
                      <option value="mock">Demo Mode</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 4. HIRES.FIX ACCORDION */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#18191D] p-3.5">
            <div className="flex items-center justify-between">
              <button
                onClick={() => setShowHires((v) => !v)}
                className="flex items-center gap-1.5 text-xs font-semibold text-white"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 text-gray-400 transition ${showHires ? 'rotate-180' : ''}`}
                />
                <span>{t.hiresFix}</span>
              </button>
              <input
                type="checkbox"
                checked={studio.hiresFix.enabled}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setShowHires(checked);
                  updateStudio({ hiresFix: { ...studio.hiresFix, enabled: checked } });
                }}
                className="h-4 w-4 accent-th-accent"
              />
            </div>

            {showHires && (
              <div className="mt-3 space-y-2.5 border-t border-white/[0.06] pt-3 text-xs">
                <select
                  value={studio.hiresFix.upscaler}
                  onChange={(e) =>
                    updateStudio({ hiresFix: { ...studio.hiresFix, upscaler: e.target.value } })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#111214] px-2.5 py-1.5 text-xs text-white outline-none"
                >
                  <option value="4x-UltraSharp">4x-UltraSharp</option>
                  <option value="Latent">Latent (Bislerp)</option>
                  {upscalers.map((u) => (
                    <option key={u.id} value={u.displayName}>
                      {u.displayName}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-gray-400">
                      <span>Scale</span>
                      <span className="font-mono text-white">{studio.hiresFix.scale}x</span>
                    </div>
                    <input
                      type="range"
                      min={1.25}
                      max={2.5}
                      step={0.25}
                      value={studio.hiresFix.scale}
                      onChange={(e) =>
                        updateStudio({
                          hiresFix: { ...studio.hiresFix, scale: parseFloat(e.target.value) },
                        })
                      }
                      className="th-slider mt-1 w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-gray-400">
                      <span>Denoise</span>
                      <span className="font-mono text-white">
                        {studio.hiresFix.denoisingStrength.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.15}
                      max={0.8}
                      step={0.05}
                      value={studio.hiresFix.denoisingStrength}
                      onChange={(e) =>
                        updateStudio({
                          hiresFix: {
                            ...studio.hiresFix,
                            denoisingStrength: parseFloat(e.target.value),
                          },
                        })
                      }
                      className="th-slider mt-1 w-full"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 5. ADETAILER ACCORDION */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#18191D] p-3.5">
            <div className="flex items-center justify-between">
              <button
                onClick={() => setShowAdetailer((v) => !v)}
                className="flex items-center gap-1.5 text-xs font-semibold text-white"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 text-gray-400 transition ${
                    showAdetailer ? 'rotate-180' : ''
                  }`}
                />
                <span>{t.adetailer}</span>
              </button>
              <input
                type="checkbox"
                checked={studio.adetailer.enabled}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setShowAdetailer(checked);
                  updateStudio({ adetailer: { ...studio.adetailer, enabled: checked } });
                }}
                className="h-4 w-4 accent-th-accent"
              />
            </div>

            {showAdetailer && (
              <div className="mt-3 space-y-2 border-t border-white/[0.06] pt-3 text-xs">
                <select
                  value={studio.adetailer.model}
                  onChange={(e) =>
                    updateStudio({ adetailer: { ...studio.adetailer, model: e.target.value } })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#111214] px-2.5 py-1.5 text-xs text-white outline-none"
                >
                  <option value="face_yolov8n.pt">face_yolov8n.pt</option>
                  <option value="hand_yolov8n.pt">hand_yolov8n.pt</option>
                  <option value="person_yolov8n-seg.pt">person_yolov8n-seg.pt</option>
                </select>
                <div className="flex justify-between text-[11px] text-gray-400">
                  <span>Denoise</span>
                  <span className="font-mono text-white">
                    {studio.adetailer.denoisingStrength.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.8}
                  step={0.05}
                  value={studio.adetailer.denoisingStrength}
                  onChange={(e) =>
                    updateStudio({
                      adetailer: {
                        ...studio.adetailer,
                        denoisingStrength: parseFloat(e.target.value),
                      },
                    })
                  }
                  className="th-slider w-full"
                />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );

  // ---- Sticky Left Utility Footer (Paste Params | Presets | Reset) ----
  const utilityFooter = (
    <div className="grid grid-cols-3 gap-1.5 border-t border-white/[0.08] bg-[#141518] p-2.5">
      <button
        onClick={() => setPasteModalOpen(true)}
        className="flex items-center justify-center gap-1 rounded-lg bg-[#1D1E23] py-2 text-[11px] font-medium text-gray-300 hover:bg-[#262830] hover:text-white"
      >
        <ClipboardPaste className="h-3.5 w-3.5" />
        <span className="truncate">{t.pasteData}</span>
      </button>
      <button
        onClick={() => setPresetsModalOpen(true)}
        className="flex items-center justify-center gap-1 rounded-lg bg-[#1D1E23] py-2 text-[11px] font-medium text-gray-300 hover:bg-[#262830] hover:text-white"
      >
        <Bookmark className="h-3.5 w-3.5" />
        <span className="truncate">{t.presets}</span>
      </button>
      <button
        onClick={resetStudio}
        className="flex items-center justify-center gap-1 rounded-lg bg-[#1D1E23] py-2 text-[11px] font-medium text-gray-300 hover:bg-[#262830] hover:text-white"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        <span className="truncate">{t.reset}</span>
      </button>
    </div>
  );

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#111214]">
      {/* MOBILE STUDIO TOP BAR (X Close + Workspace / Tasks sub-tabs + Presets/Paste/Reset parity!) */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#141518] px-2.5 md:hidden">
        <button
          onClick={() => setPage('home')}
          className="rounded-lg p-1.5 text-gray-300 hover:bg-white/10"
          aria-label="Close Studio"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-5">
          <button
            onClick={() => setMobileStudioTab('workspace')}
            className={`relative py-3 text-sm font-semibold ${
              mobileStudioTab === 'workspace' ? 'text-white' : 'text-gray-400'
            }`}
          >
            {t.workspaceTab}
            {mobileStudioTab === 'workspace' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-th-accent" />
            )}
          </button>
          <button
            onClick={() => setMobileStudioTab('tasks')}
            className={`relative flex items-center gap-1.5 py-3 text-sm font-semibold ${
              mobileStudioTab === 'tasks' ? 'text-white' : 'text-gray-400'
            }`}
          >
            <span>{t.tasksTab}</span>
            {runningCount > 0 && (
              <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-th-accent px-1 text-[10px] font-bold text-white">
                {runningCount}
              </span>
            )}
            {mobileStudioTab === 'tasks' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-th-accent" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            onClick={() => setPresetsModalOpen(true)}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
            title={t.presets}
          >
            <Bookmark className="h-4 w-4" />
          </button>
          <button
            onClick={() => setPasteModalOpen(true)}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
            title={t.pasteData}
          >
            <ClipboardPaste className="h-4 w-4" />
          </button>
          <button
            onClick={resetStudio}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
            title={t.reset}
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* DESKTOP SPLIT-PANE + MOBILE TABBED BODY */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Control Column (Desktop always visible ~390px; Mobile visible on Workspace tab) */}
        <section
          className={`${
            mobileStudioTab === 'workspace' ? 'flex' : 'hidden'
          } w-full shrink-0 flex-col border-r border-white/[0.08] bg-[#141518] md:flex md:w-[390px]`}
        >
          <div className="flex-1 overflow-y-auto p-3 pb-24 md:pb-4">{controlsStack}</div>
          <div className="hidden md:block">{utilityFooter}</div>
        </section>

        {/* Right Output / Prompt Column (Desktop always visible; Mobile visible on Tasks tab) */}
        <section
          className={`${
            mobileStudioTab === 'tasks' ? 'flex' : 'hidden'
          } min-w-0 flex-1 flex-col md:flex`}
        >
          {studio.mode !== 'workflow' && (
            <div className="hidden border-b border-white/[0.08] p-4 md:block">{promptComposer}</div>
          )}
          {studio.mode === 'workflow' && (
            <div className="hidden items-center justify-between border-b border-white/[0.08] px-4 py-3 md:flex">
              <div className="text-xs text-gray-300">
                Running Workflow:{' '}
                <span className="font-semibold text-white">{activeWorkflow?.name}</span>
              </div>
              <button
                onClick={() => submitGeneration()}
                disabled={submitting}
                className="flex h-9 items-center gap-1.5 rounded-xl bg-th-gradient px-5 text-xs font-semibold text-white shadow-lg hover:bg-th-gradient-hover"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Run Workflow</span>
              </button>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-hidden">
            <TaskFeed />
          </div>
        </section>
      </div>

      {/* MOBILE STICKY BOTTOM ACTION BAR (Batch Size + Wide Gradient Generate CTA) */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 border-t border-white/10 bg-[#141518]/95 px-3 py-2.5 backdrop-blur-md md:hidden">
        <select
          value={studio.batchSize}
          onChange={(e) => updateStudio({ batchSize: Number(e.target.value) })}
          className="h-11 rounded-xl border border-white/10 bg-[#1D1E23] px-3 text-xs font-medium text-gray-200 outline-none"
        >
          {[1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              {t.imagesCount(n)}
            </option>
          ))}
        </select>

        <button
          onClick={() => submitGeneration()}
          disabled={submitting}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-th-gradient text-sm font-semibold text-white shadow-[0_4px_20px_rgba(236,79,40,0.4)] active:scale-[0.99] disabled:opacity-60"
        >
          <Sparkles className="h-4 w-4" />
          <span>{submitting ? 'Queuing...' : t.generate}</span>
        </button>
      </div>

      {/* Visual Model / LoRA Picker Modal */}
      <ModelPickerModal
        open={pickerMode !== null}
        category={pickerMode || 'checkpoint'}
        models={models}
        activeBaseModel={activeCheckpoint?.baseModel}
        selectedPaths={
          pickerMode === 'lora'
            ? studio.loras.map((l) => l.relativePath)
            : studio.checkpoint
              ? [studio.checkpoint]
              : []
        }
        onSelect={(m) => {
          if (pickerMode === 'checkpoint') {
            selectCheckpoint(m, false);
          } else {
            addLora(m, false);
          }
        }}
        onClose={() => setPickerMode(null)}
      />

      {/* Paste Generation Data Modal */}
      {pasteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setPasteModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#18191D] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">{t.pasteData}</h3>
              <button
                onClick={() => setPasteModalOpen(false)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-gray-400">
              Paste A1111, Forge, or Civitai generation metadata to populate all controls
              automatically.
            </p>
            <textarea
              rows={7}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="masterpiece, best quality...&#10;Negative prompt: lowres...&#10;Steps: 28, Sampler: DPM++ 2M, CFG scale: 7, Seed: 123456, Size: 832x1216, Model: ..."
              className="mt-3 w-full rounded-xl border border-white/10 bg-[#111214] p-3 font-mono text-xs text-gray-200 outline-none focus:border-white/25"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                onClick={() => setPasteModalOpen(false)}
                className="rounded-lg bg-white/5 px-3.5 py-2 text-xs text-gray-300"
              >
                Cancel
              </button>
              <button
                onClick={handlePasteApply}
                className="rounded-lg bg-th-gradient px-4 py-2 text-xs font-semibold text-white"
              >
                Parse &amp; Apply
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Presets Modal */}
      {presetsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setPresetsModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#18191D] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">{t.presets}</h3>
              <button
                onClick={() => setPresetsModalOpen(false)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="Save current settings as..."
                className="flex-1 rounded-lg border border-white/10 bg-[#111214] px-3 py-1.5 text-xs text-white outline-none"
              />
              <button
                onClick={handleSavePreset}
                className="rounded-lg bg-th-gradient px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                Save
              </button>
            </div>

            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
              {presets.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#111214] p-2.5"
                >
                  <button
                    onClick={() => {
                      updateStudio({ ...p.params });
                      setPresetsModalOpen(false);
                      showToast(`Loaded preset: ${p.name}`);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-semibold text-white">{p.name}</div>
                    <div className="truncate text-[11px] text-gray-500">{p.description}</div>
                  </button>
                  <button
                    onClick={async () => {
                      await api.deletePreset(p.id);
                      await refreshWorkflowsAndPresets();
                    }}
                    className="ml-2 p-1 text-gray-500 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Prompt Editor Modal with Interactive Tag Chips */}
      {expandedPromptTarget && (() => {
        const isPos = expandedPromptTarget === 'positive';
        const val = isPos ? studio.prompt : studio.negativePrompt;
        const setVal = (next: string) =>
          updateStudio(isPos ? { prompt: next } : { negativePrompt: next });
        const chips = val
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean);

        return (
          <div className="fixed inset-0 z-50 flex flex-col bg-[#111214] p-4 sm:p-6">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">
                  {t.promptEditorTitle} · {isPos ? 'Positive' : t.negativePrompt}
                </h3>
                <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px] text-gray-300 tabular-nums">
                  {chips.length} tags
                </span>
              </div>
              <button
                onClick={() => setExpandedPromptTarget(null)}
                className="rounded-full bg-th-gradient px-4 py-1.5 text-xs font-semibold text-white"
              >
                {t.done}
              </button>
            </div>

            <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
              <textarea
                autoFocus
                rows={7}
                value={val}
                onChange={(e) => setVal(e.target.value)}
                placeholder={isPos ? t.promptPlaceholder : t.negativePlaceholder}
                className="w-full rounded-2xl border border-white/10 bg-[#18191D] p-3.5 text-sm leading-relaxed text-white placeholder-gray-500 outline-none focus:border-th-accent/60"
              />

              <PromptTagAutocomplete value={val} onSelectTag={setVal} />

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-mono">
                  <button
                    type="button"
                    onClick={() => setVal(adjustLastTagWeight(val, -0.1))}
                    className="rounded-lg border border-white/10 bg-[#1D1E23] px-3 py-1.5 text-gray-200 hover:bg-[#262830]"
                  >
                    -0.1
                  </button>
                  <button
                    type="button"
                    onClick={() => setVal(adjustLastTagWeight(val, 0.1))}
                    className="rounded-lg border border-white/10 bg-[#1D1E23] px-3 py-1.5 text-th-teal hover:bg-[#262830]"
                  >
                    +0.1
                  </button>
                  {isPos && (
                    <button
                      type="button"
                      onClick={() => setReviseOpen(true)}
                      className="flex items-center gap-1 rounded-lg border border-th-teal/40 bg-th-teal/10 px-3 py-1.5 font-sans font-medium text-th-teal hover:bg-th-teal/20"
                    >
                      <Wand2 className="h-3.5 w-3.5" /> {t.reviseTitle}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setVal('')}
                  className="rounded-lg border border-white/10 bg-[#1D1E23] px-3 py-1.5 text-xs text-gray-400 hover:text-red-300"
                >
                  {t.clear}
                </button>
              </div>

              {chips.length > 0 && (
                <div className="rounded-2xl border border-white/[0.08] bg-[#18191D] p-3">
                  <div className="mb-2 text-[11px] font-medium text-gray-400">
                    {lang === 'zh-TW' ? '點擊 × 快速移除單一標籤' : 'Tap × to remove a tag'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {chips.map((chip, idx) => (
                      <span
                        key={`${chip}-${idx}`}
                        className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#111214] px-2.5 py-1 text-xs text-gray-200"
                      >
                        <span>{chip}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextChips = chips.filter((_, i) => i !== idx);
                            setVal(nextChips.join(', '));
                          }}
                          className="text-gray-500 hover:text-red-400"
                          aria-label={`Remove ${chip}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Dynamic Local LLM Prompt Revise Machine Modal */}
      <PromptReviseModal
        open={reviseOpen}
        prompt={studio.prompt}
        negativePrompt={studio.negativePrompt}
        baseModel={activeCheckpoint?.baseModel}
        loraTriggerWords={activeLoraTriggers}
        onApply={(nextPrompt, nextNeg) =>
          updateStudio({
            prompt: nextPrompt,
            ...(nextNeg !== undefined ? { negativePrompt: nextNeg } : {}),
          })
        }
        onClose={() => setReviseOpen(false)}
      />
    </div>
  );
};
