import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type { GeneratedImage, GenerationJob } from '@matrixhub/shared';
import { api, withMediaToken } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import { getT } from '../../i18n/translations';
import { ImageLightbox } from '../gallery/ImageLightbox';

export const TaskFeed: React.FC = () => {
  const {
    jobs,
    lang,
    privacyBlur,
    cancelJob,
    refreshJobs,
    applyMetadataToStudio,
    sendImageToImg2Img,
    lockSeed,
    showToast,
  } = useAppStore();
  const t = getT(lang);

  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'completed'>('all');
  const [compactGrid, setCompactGrid] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<{
    img: GeneratedImage;
    job: GenerationJob;
  } | null>(null);

  const filtered = jobs.filter((j) => {
    if (filterStatus === 'active') return j.status === 'running' || j.status === 'queued';
    if (filterStatus === 'completed') return j.status === 'completed';
    return true;
  });

  const handleDeleteJob = async (id: string) => {
    await api.deleteJob(id);
    await refreshJobs();
  };

  const handleImg2Img = async (url: string) => {
    try {
      const res = await fetch(withMediaToken(url) || url);
      const blob = await res.blob();
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') sendImageToImg2Img(reader.result);
      };
      reader.readAsDataURL(blob);
    } catch {
      showToast(lang === 'zh-TW' ? '無法載入圖片至圖生圖' : 'Failed to load image');
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Right-panel filter toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3 py-2.5 sm:px-4">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'all', label: t.all },
              { id: 'active', label: t.statusRunning },
              { id: 'completed', label: t.statusDone },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              onClick={() => setFilterStatus(pill.id)}
              className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                filterStatus === pill.id
                  ? 'bg-white text-[#111214]'
                  : 'bg-[#1D1E23] text-gray-400 hover:text-white'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <button
          onClick={() => setCompactGrid((v) => !v)}
          className="rounded-lg border border-white/10 bg-[#1D1E23] p-1.5 text-gray-400 hover:text-white"
          title="Toggle layout"
        >
          {compactGrid ? <List className="h-3.5 w-3.5" /> : <LayoutGrid className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Feed Content */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3 pb-24 sm:p-4 md:pb-6">
        {filtered.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#16171B]/60 px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5 text-th-orange">
              <Sparkles className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-medium text-gray-200">{t.noTasksYet}</p>
            <p className="mt-1 max-w-xs text-xs text-gray-500">{t.noTasksHint}</p>
          </div>
        ) : (
          filtered.map((job) => {
            const pct = Math.round((job.progress || 0) * 100);
            const isActive = job.status === 'running' || job.status === 'queued';

            return (
              <div
                key={job.id}
                className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#18191D] p-3.5"
              >
                {/* Job Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {job.status === 'running' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-th-accent/20 px-2 py-0.5 font-medium text-th-orange">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          {pct}%
                        </span>
                      )}
                      {job.status === 'queued' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-gray-300">
                          <Clock className="h-3 w-3" /> {t.statusQueued}
                        </span>
                      )}
                      {job.status === 'completed' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" /> {t.statusDone}
                        </span>
                      )}
                      {job.status === 'failed' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-red-300">
                          <AlertCircle className="h-3 w-3" /> {t.statusFailed}
                        </span>
                      )}
                      {job.status === 'cancelled' && (
                        <span className="rounded-full bg-white/5 px-2 py-0.5 text-gray-400">
                          {t.statusCancelled}
                        </span>
                      )}

                      <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] uppercase text-gray-300">
                        {job.backend}
                      </span>
                      <span className="text-gray-500 tabular-nums">
                        {job.params.width}×{job.params.height} · {job.params.steps}
                      </span>
                    </div>

                    <p className="mt-1.5 line-clamp-2 text-xs text-gray-200">
                      {job.params.prompt || `(${t.workflowMode})`}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {isActive ? (
                      <button
                        onClick={() => cancelJob(job.id)}
                        className="flex items-center gap-1 rounded-lg bg-red-500/20 px-2.5 py-1 text-[11px] font-medium text-red-300 hover:bg-red-500/30"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        <span>{t.interrupt}</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => handleDeleteJob(job.id)}
                        className="rounded-lg p-1.5 text-gray-500 hover:bg-white/10 hover:text-red-400"
                        title={t.deleteSelected}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Progress Bar & Step Preview */}
                {isActive && (
                  <div className="mt-3 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] text-gray-400">
                      <span>{job.statusMessage || t.generating}</span>
                      <span className="font-mono tabular-nums">
                        {job.currentStep !== undefined && job.totalSteps
                          ? `${job.currentStep}/${job.totalSteps}`
                          : `${pct}%`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-th-gradient transition-all duration-200"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                    {job.previewDataUrl && (
                      <div className="overflow-hidden rounded-xl border border-white/10 bg-[#111214]">
                        <img
                          src={job.previewDataUrl}
                          alt="Live preview"
                          className={`mx-auto max-h-72 object-contain opacity-90 ${
                            privacyBlur ? 'blur-lg' : ''
                          }`}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Error Details */}
                {job.error && (
                  <div className="mt-2.5 rounded-xl border border-red-500/25 bg-red-500/10 p-2.5 text-[11px] text-red-300">
                    {job.error}
                  </div>
                )}

                {/* Generated Images Grid with Always-Visible Touch Action Bar */}
                {job.images.length > 0 && (
                  <div
                    className={`mt-3 grid gap-2.5 ${
                      compactGrid
                        ? 'grid-cols-2 sm:grid-cols-3'
                        : job.images.length === 1
                          ? 'grid-cols-1 max-w-md'
                          : 'grid-cols-1 sm:grid-cols-2'
                    }`}
                  >
                    {job.images.map((img) => {
                      const imgUrl = withMediaToken(img.url) || img.url;
                      const seedVal = img.seed ?? img.metadata?.seed;
                      return (
                        <div
                          key={img.id}
                          className="overflow-hidden rounded-xl border border-white/10 bg-[#111214]"
                        >
                          <div
                            onClick={() => setLightboxImg({ img, job })}
                            className="cursor-pointer overflow-hidden"
                          >
                            <img
                              src={imgUrl}
                              alt={img.fileName}
                              className={`block w-full object-cover transition duration-200 hover:scale-[1.02] ${
                                privacyBlur ? 'scale-110 blur-xl' : ''
                              }`}
                            />
                          </div>

                          {/* Always-visible compact touch bar (no hover required on mobile!) */}
                          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/[0.06] bg-[#16171B] px-2 py-1.5">
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() =>
                                  applyMetadataToStudio(
                                    img.metadata || {
                                      source: 'unknown',
                                      prompt: job.params.prompt,
                                      negativePrompt: job.params.negativePrompt,
                                      steps: job.params.steps,
                                      cfgScale: job.params.cfgScale,
                                      sampler: job.params.sampler,
                                      scheduler: job.params.scheduler,
                                      seed: seedVal ?? job.params.seed,
                                      width: job.params.width,
                                      height: job.params.height,
                                      checkpoint: job.params.checkpoint,
                                    }
                                  )
                                }
                                className="flex items-center gap-1 rounded-lg bg-th-gradient px-2.5 py-1 text-[10px] font-semibold text-white active:scale-95"
                              >
                                <Sparkles className="h-3 w-3" />
                                <span>{t.remix}</span>
                              </button>

                              <button
                                onClick={() => void handleImg2Img(img.url)}
                                className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#22242A] px-2 py-1 text-[10px] font-medium text-gray-200 hover:bg-[#2B2E36]"
                                title={t.sendImg2Img}
                              >
                                <ImageIcon className="h-3 w-3 text-th-teal" />
                                {!compactGrid && <span>{t.sendImg2Img}</span>}
                              </button>

                              {typeof seedVal === 'number' && seedVal >= 0 && (
                                <button
                                  onClick={() => lockSeed(seedVal)}
                                  className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#22242A] px-2 py-1 font-mono text-[10px] text-gray-300 hover:border-th-accent/60 hover:text-th-orange"
                                  title={`${t.lockSeed}: ${seedVal}`}
                                >
                                  <Lock className="h-3 w-3 text-th-orange" />
                                  {!compactGrid && <span className="tabular-nums">{seedVal}</span>}
                                </button>
                              )}
                            </div>

                            <a
                              href={imgUrl}
                              download={img.fileName}
                              className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-medium text-white hover:bg-white/20"
                              title={t.download}
                            >
                              <Download className="h-3 w-3" />
                              {!compactGrid && <span>{t.download}</span>}
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <ImageLightbox
        item={
          lightboxImg
            ? {
                id: lightboxImg.img.id,
                url: lightboxImg.img.url,
                fileName: lightboxImg.img.fileName,
                width: lightboxImg.img.width ?? lightboxImg.job.params.width,
                height: lightboxImg.img.height ?? lightboxImg.job.params.height,
                sourceFolder: lightboxImg.job.backend.toUpperCase(),
                metadata: lightboxImg.img.metadata || {
                  source: 'unknown',
                  prompt: lightboxImg.job.params.prompt,
                  negativePrompt: lightboxImg.job.params.negativePrompt,
                  steps: lightboxImg.job.params.steps,
                  cfgScale: lightboxImg.job.params.cfgScale,
                  sampler: lightboxImg.job.params.sampler,
                  scheduler: lightboxImg.job.params.scheduler,
                  seed: lightboxImg.img.seed ?? lightboxImg.job.params.seed,
                  width: lightboxImg.job.params.width,
                  height: lightboxImg.job.params.height,
                  checkpoint: lightboxImg.job.params.checkpoint,
                },
              }
            : null
        }
        onClose={() => setLightboxImg(null)}
      />
    </div>
  );
};
