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
      showToast('Failed to load image');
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
              { id: 'active', label: 'Running' },
              { id: 'completed', label: 'Done' },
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
                          <Clock className="h-3 w-3" /> Queued
                        </span>
                      )}
                      {job.status === 'completed' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" /> Done
                        </span>
                      )}
                      {job.status === 'failed' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-red-300">
                          <AlertCircle className="h-3 w-3" /> Failed
                        </span>
                      )}
                      {job.status === 'cancelled' && (
                        <span className="rounded-full bg-white/5 px-2 py-0.5 text-gray-400">
                          Cancelled
                        </span>
                      )}

                      <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] uppercase text-gray-300">
                        {job.backend}
                      </span>
                      <span className="text-gray-500 tabular-nums">
                        {job.params.width}×{job.params.height} · {job.params.steps} steps
                      </span>
                    </div>

                    <p className="mt-1.5 line-clamp-2 text-xs text-gray-200">
                      {job.params.prompt || '(Workflow / empty prompt)'}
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
                        title="Remove from list"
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
                      <span>{job.statusMessage || 'Processing...'}</span>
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
                          className="mx-auto max-h-72 object-contain opacity-90"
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

                {/* Generated Images Grid */}
                {job.images.length > 0 && (
                  <div
                    className={`mt-3 grid gap-2.5 ${
                      compactGrid
                        ? 'grid-cols-3 sm:grid-cols-4'
                        : job.images.length === 1
                          ? 'grid-cols-1 max-w-md'
                          : 'grid-cols-2'
                    }`}
                  >
                    {job.images.map((img) => {
                      const imgUrl = withMediaToken(img.url) || img.url;
                      return (
                        <div
                          key={img.id}
                          onClick={() => setLightboxImg({ img, job })}
                          className="group relative cursor-pointer overflow-hidden rounded-xl border border-white/10 bg-[#111214]"
                        >
                          <img
                            src={imgUrl}
                            alt={img.fileName}
                            className={`w-full object-cover transition duration-200 group-hover:scale-[1.02] ${
                              privacyBlur ? 'scale-110 blur-xl' : ''
                            }`}
                          />
                          <div className="absolute inset-x-0 bottom-0 flex items-center justify-end gap-1.5 bg-gradient-to-t from-black/85 to-transparent p-2 opacity-0 transition group-hover:opacity-100">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                applyMetadataToStudio(
                                  img.metadata || {
                                    source: 'unknown',
                                    prompt: job.params.prompt,
                                    negativePrompt: job.params.negativePrompt,
                                    steps: job.params.steps,
                                    cfgScale: job.params.cfgScale,
                                    sampler: job.params.sampler,
                                    scheduler: job.params.scheduler,
                                    seed: img.seed ?? job.params.seed,
                                    width: job.params.width,
                                    height: job.params.height,
                                    checkpoint: job.params.checkpoint,
                                  }
                                );
                              }}
                              className="rounded-full bg-th-gradient px-2.5 py-1 text-[10px] font-semibold text-white"
                            >
                              {t.remix}
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleImg2Img(img.url);
                              }}
                              className="rounded-full bg-black/70 p-1.5 text-gray-200 hover:text-white"
                              title={t.sendImg2Img}
                            >
                              <ImageIcon className="h-3.5 w-3.5" />
                            </button>
                            <a
                              href={imgUrl}
                              download={img.fileName}
                              onClick={(e) => e.stopPropagation()}
                              className="rounded-full bg-black/70 p-1.5 text-gray-200 hover:text-white"
                              title={t.download}
                            >
                              <Download className="h-3.5 w-3.5" />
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
