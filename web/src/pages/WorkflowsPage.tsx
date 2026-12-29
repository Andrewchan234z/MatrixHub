import React, { useState } from 'react';
import { FileJson, Play, Plus, Trash2, Upload, Workflow, X } from 'lucide-react';
import { api } from '../api/client';
import { useAppStore } from '../store/useAppStore';

export const WorkflowsPage: React.FC = () => {
  const { workflows, updateStudio, setPage, refreshWorkflowsAndPresets, showToast } = useAppStore();

  const [importOpen, setImportOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [rawJson, setRawJson] = useState('');
  const [error, setError] = useState('');

  const handleFilePick = (file?: File) => {
    if (!file) return;
    if (!name) setName(file.name.replace(/\.json$/i, ''));
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setRawJson(reader.result);
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    setError('');
    try {
      const parsed = JSON.parse(rawJson);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setError('Please provide a ComfyUI API-format workflow JSON object (File → Export API).');
        return;
      }
      await api.saveWorkflow({
        name: name.trim() || 'Imported ComfyUI Workflow',
        description: description.trim(),
        graph: parsed,
      });
      await refreshWorkflowsAndPresets();
      setImportOpen(false);
      setName('');
      setDescription('');
      setRawJson('');
      showToast('Workflow imported & mobile form generated');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON');
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">ComfyUI Workflows</h1>
          <p className="mt-0.5 text-xs text-gray-400">
            Import ComfyUI API-format workflows — MatrixHub automatically extracts prompts, seeds,
            and sliders into a phone-friendly Studio form.
          </p>
        </div>

        <button
          onClick={() => setImportOpen(true)}
          className="flex items-center gap-1.5 rounded-full bg-th-gradient px-4 py-2 text-xs font-semibold text-white shadow-lg hover:bg-th-gradient-hover"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Import Workflow JSON</span>
        </button>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {workflows.map((wf) => (
          <div
            key={wf.id}
            className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#18191D] p-4 transition hover:border-white/20"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-th-teal/15 text-th-teal">
                    <Workflow className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-white">{wf.name}</h2>
                    <div className="text-[11px] text-gray-500">
                      {Object.keys(wf.graph).length} nodes · {wf.fields.length} editable inputs
                    </div>
                  </div>
                </div>
                <button
                  onClick={async () => {
                    await api.deleteWorkflow(wf.id);
                    await refreshWorkflowsAndPresets();
                    showToast('Workflow removed');
                  }}
                  className="rounded-lg p-1.5 text-gray-500 hover:bg-white/10 hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {wf.description && (
                <p className="mt-2.5 text-xs leading-relaxed text-gray-400">{wf.description}</p>
              )}

              <div className="mt-3 flex flex-wrap gap-1.5">
                {wf.fields.slice(0, 6).map((f) => (
                  <span
                    key={f.id}
                    className="rounded-md bg-[#111214] px-2 py-0.5 text-[10px] text-gray-300"
                  >
                    {f.label}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end border-t border-white/[0.06] pt-3">
              <button
                onClick={() => {
                  updateStudio({
                    mode: 'workflow',
                    workflowId: wf.id,
                    workflowInputs: Object.fromEntries(wf.fields.map((f) => [f.id, f.defaultValue])),
                  });
                  setPage('studio');
                }}
                className="flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#111214] transition hover:bg-gray-200"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Open in Studio</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Import Modal */}
      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setImportOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#18191D] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileJson className="h-4 w-4 text-th-teal" />
                <h3 className="text-sm font-semibold text-white">Import ComfyUI API Workflow</h3>
              </div>
              <button
                onClick={() => setImportOpen(false)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-3 text-xs">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Workflow name (e.g. Flux Portrait + FaceDetailer)"
                className="w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-white outline-none"
              />
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short description (optional)"
                className="w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-white outline-none"
              />

              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-[#111214] py-3 text-gray-300 hover:border-white/30">
                <Upload className="h-4 w-4 text-th-teal" />
                <span>Choose workflow_api.json file</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => handleFilePick(e.target.files?.[0])}
                />
              </label>

              <textarea
                rows={8}
                value={rawJson}
                onChange={(e) => setRawJson(e.target.value)}
                placeholder='Paste ComfyUI API JSON (in ComfyUI: Settings → Enable Dev Mode → "Save (API Format)")'
                className="w-full rounded-xl border border-white/10 bg-[#111214] p-3 font-mono text-[11px] text-gray-200 outline-none"
              />

              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-red-300">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  onClick={() => setImportOpen(false)}
                  className="rounded-lg bg-white/5 px-3.5 py-2 text-gray-300"
                >
                  Cancel
                </button>
                <button
                  onClick={handleImport}
                  className="rounded-lg bg-th-gradient px-4 py-2 font-semibold text-white"
                >
                  Save Workflow
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
