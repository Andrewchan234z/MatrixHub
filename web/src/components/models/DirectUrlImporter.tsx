import React, { useState } from 'react';
import { Download, Link2, Loader2 } from 'lucide-react';
import type { DownloadTargetFolder } from '@matrixhub/shared';
import { api } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import { getT } from '../../i18n/translations';

const FOLDER_OPTIONS: Array<{ value: DownloadTargetFolder; label: string }> = [
  { value: 'StableDiffusion', label: 'Models/StableDiffusion (Checkpoint)' },
  { value: 'DiffusionModels', label: 'Models/DiffusionModels (UNET / Anima / Flux)' },
  { value: 'Lora', label: 'Models/Lora (LoRA / LyCORIS)' },
  { value: 'VAE', label: 'Models/VAE' },
  { value: 'TextEncoders', label: 'Models/TextEncoders (CLIP / T5 / Qwen)' },
  { value: 'ControlNet', label: 'Models/ControlNet' },
  { value: 'Embeddings', label: 'Models/Embeddings' },
  { value: 'ESRGAN', label: 'Models/ESRGAN (Upscaler)' },
];

export const DirectUrlImporter: React.FC = () => {
  const { lang, showToast } = useAppStore();
  const t = getT(lang);

  const [url, setUrl] = useState('');
  const [targetFolder, setTargetFolder] = useState<DownloadTargetFolder>('Lora');
  const [fileName, setFileName] = useState('');
  const [modelName, setModelName] = useState('');
  const [baseModel, setBaseModel] = useState('Unknown');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setError('Please paste a download URL');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await api.startGenericDownload({
        source: 'direct',
        modelName: modelName.trim() || fileName.trim() || 'Direct Download',
        versionName: 'direct',
        fileName: fileName.trim() || undefined,
        downloadUrl: trimmedUrl,
        targetFolder,
        baseModel: baseModel.trim() || 'Unknown',
        sourceUrl: trimmedUrl,
      });
      useAppStore.setState((s) => ({
        downloads: [res.download, ...s.downloads.filter((d) => d.id !== res.download.id)],
      }));
      showToast(
        lang === 'zh-TW'
          ? `開始下載至 ${targetFolder}：${res.download.fileName}`
          : `Downloading to ${targetFolder}: ${res.download.fileName}`
      );
      setUrl('');
      setFileName('');
      setModelName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto max-w-2xl space-y-4 rounded-2xl border border-white/[0.08] bg-[#18191D] p-5"
    >
      <div className="flex items-center gap-2 text-sm font-semibold text-white">
        <Link2 className="h-4 w-4 text-th-teal" />
        <span>{t.directUrlTitle}</span>
      </div>
      <p className="text-xs leading-relaxed text-gray-400">{t.directUrlHelp}</p>

      <div>
        <label className="text-[11px] font-medium text-gray-300">URL</label>
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t.directUrlPlaceholder}
          required
          className="mt-1 w-full rounded-xl border border-white/10 bg-[#111214] px-3.5 py-2.5 font-mono text-xs text-white placeholder-gray-600 outline-none focus:border-white/25"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="text-[11px] font-medium text-gray-300">{t.targetFolder}</label>
          <select
            value={targetFolder}
            onChange={(e) => setTargetFolder(e.target.value as DownloadTargetFolder)}
            className="mt-1 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-xs text-white outline-none"
          >
            {FOLDER_OPTIONS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-[11px] font-medium text-gray-300">{t.customFileName}</label>
          <input
            type="text"
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            placeholder="my_model.safetensors"
            className="mt-1 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 font-mono text-xs text-white placeholder-gray-600 outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="text-[11px] font-medium text-gray-300">{t.modelNameLabel}</label>
          <input
            type="text"
            value={modelName}
            onChange={(e) => setModelName(e.target.value)}
            placeholder="Display name in Models tab"
            className="mt-1 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-xs text-white placeholder-gray-600 outline-none"
          />
        </div>

        <div>
          <label className="text-[11px] font-medium text-gray-300">Base Model</label>
          <input
            type="text"
            value={baseModel}
            onChange={(e) => setBaseModel(e.target.value)}
            placeholder="Illustrious / Anima / Pony / SDXL"
            className="mt-1 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-xs text-white placeholder-gray-600 outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="flex justify-end pt-1">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded-full bg-th-gradient px-6 py-2.5 text-xs font-semibold text-white shadow-lg hover:bg-th-gradient-hover disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          <span>{t.startDownload}</span>
        </button>
      </div>
    </form>
  );
};
