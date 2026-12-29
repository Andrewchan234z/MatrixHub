import crypto from 'node:crypto';
import type {
  BackendHealth,
  BackendPreference,
  BackendType,
  GenerationJob,
  SavedWorkflow,
  ServerWsEvent,
  StudioParams,
} from '@matrixhub/shared';
import type { InferenceBackend } from '../backends/adapter.js';
import { applyWorkflowInputs } from '../backends/comfyui.js';
import { readJsonState, writeJsonState } from '../config.js';

const JOBS_FILE = 'jobs-history.json';
const MAX_HISTORY = 60;

export class JobManager {
  private jobs: GenerationJob[];
  private activeAbort: AbortController | null = null;
  private activeJobId: string | null = null;
  private processing = false;
  private listeners = new Set<(event: ServerWsEvent) => void>();

  constructor(
    private readonly backends: Record<BackendType, InferenceBackend>,
    private readonly getPreferredBackend: () => BackendPreference,
    private readonly getWorkflowById: (id: string) => SavedWorkflow | undefined,
    private readonly onJobCompletedCallback?: () => void
  ) {
    const saved = readJsonState<GenerationJob[]>(JOBS_FILE, []);
    // Mark any stale running/queued jobs from a previous process crash as cancelled
    this.jobs = saved.map((j) =>
      j.status === 'running' || j.status === 'queued'
        ? { ...j, status: 'cancelled', statusMessage: 'Interrupted by server restart' }
        : j
    );
  }

  subscribe(listener: (event: ServerWsEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: ServerWsEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Ignore individual socket failure
      }
    }
  }

  list(): GenerationJob[] {
    return this.jobs;
  }

  getById(id: string): GenerationJob | undefined {
    return this.jobs.find((j) => j.id === id);
  }

  async resolveBackend(requested?: BackendPreference): Promise<{
    backend: InferenceBackend;
    healths: BackendHealth[];
  }> {
    const pref = requested && requested !== 'auto' ? requested : this.getPreferredBackend();
    const [comfyH, forgeH, mockH] = await Promise.all([
      this.backends.comfyui.checkHealth(),
      this.backends.forge.checkHealth(),
      this.backends.mock.checkHealth(),
    ]);
    const healths = [comfyH, forgeH, mockH];

    if (pref === 'comfyui') return { backend: this.backends.comfyui, healths };
    if (pref === 'forge') return { backend: this.backends.forge, healths };
    if (pref === 'mock') return { backend: this.backends.mock, healths };

    // Auto priority: online ComfyUI -> online Forge -> Mock fallback
    if (comfyH.online) return { backend: this.backends.comfyui, healths };
    if (forgeH.online) return { backend: this.backends.forge, healths };
    return { backend: this.backends.mock, healths };
  }

  async enqueue(params: StudioParams): Promise<GenerationJob> {
    const requested = params.mode === 'workflow' && params.backend === 'auto' ? 'auto' : params.backend;
    const { backend } = await this.resolveBackend(requested);

    const job: GenerationJob = {
      id: crypto.randomUUID(),
      status: 'queued',
      backend: backend.type,
      params: structuredClone(params),
      createdAt: new Date().toISOString(),
      progress: 0,
      statusMessage: 'Queued',
      images: [],
    };

    this.jobs.unshift(job);
    if (this.jobs.length > MAX_HISTORY) {
      this.jobs = this.jobs.slice(0, MAX_HISTORY);
    }
    this.persist();
    this.emit({ type: 'job:created', job });

    void this.processNext();
    return job;
  }

  async cancel(id: string): Promise<boolean> {
    const job = this.jobs.find((j) => j.id === id);
    if (!job) return false;

    if (job.status === 'queued') {
      job.status = 'cancelled';
      job.statusMessage = 'Cancelled';
      job.completedAt = new Date().toISOString();
      this.persist();
      this.emit({ type: 'job:cancelled', job });
      return true;
    }

    if (job.status === 'running' && this.activeJobId === id && this.activeAbort) {
      this.activeAbort.abort();
      try {
        await this.backends[job.backend].interrupt();
      } catch {
        // Ignore interrupt failure
      }
      return true;
    }

    return false;
  }

  delete(id: string): boolean {
    if (this.activeJobId === id) return false;
    const before = this.jobs.length;
    this.jobs = this.jobs.filter((j) => j.id !== id);
    if (this.jobs.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  private async processNext(): Promise<void> {
    if (this.processing) return;
    // Process oldest queued job first (FIFO)
    const nextJob = [...this.jobs].reverse().find((j) => j.status === 'queued');
    if (!nextJob) return;

    this.processing = true;
    this.activeJobId = nextJob.id;
    this.activeAbort = new AbortController();

    nextJob.status = 'running';
    nextJob.startedAt = new Date().toISOString();
    nextJob.statusMessage = `Starting on ${nextJob.backend}...`;
    this.emit({ type: 'job:updated', job: nextJob });

    try {
      const adapter = this.backends[nextJob.backend];
      let customGraph: Record<string, unknown> | undefined;

      if (nextJob.params.mode === 'workflow' && nextJob.params.workflowId) {
        const wf = this.getWorkflowById(nextJob.params.workflowId);
        if (!wf) {
          throw new Error(`Workflow ${nextJob.params.workflowId} not found.`);
        }
        customGraph = applyWorkflowInputs(wf, nextJob.params.workflowInputs);
      }

      const images = await adapter.generate(
        nextJob.params,
        {
          onProgress: (update) => {
            nextJob.progress = update.progress;
            if (update.currentStep !== undefined) nextJob.currentStep = update.currentStep;
            if (update.totalSteps !== undefined) nextJob.totalSteps = update.totalSteps;
            if (update.statusMessage) nextJob.statusMessage = update.statusMessage;
            if (update.previewDataUrl) nextJob.previewDataUrl = update.previewDataUrl;

            this.emit({
              type: 'job:preview',
              jobId: nextJob.id,
              previewDataUrl: nextJob.previewDataUrl || '',
              progress: nextJob.progress,
              currentStep: nextJob.currentStep,
              totalSteps: nextJob.totalSteps,
              statusMessage: nextJob.statusMessage,
            });
          },
        },
        this.activeAbort.signal,
        customGraph
      );

      nextJob.status = 'completed';
      nextJob.progress = 1;
      nextJob.completedAt = new Date().toISOString();
      nextJob.statusMessage = 'Completed';
      nextJob.images = images;
      nextJob.previewDataUrl = undefined;
      this.onJobCompletedCallback?.();
      this.persist();
      this.emit({ type: 'job:completed', job: nextJob });
    } catch (err) {
      const cancelled = this.activeAbort.signal.aborted;
      nextJob.status = cancelled ? 'cancelled' : 'failed';
      nextJob.completedAt = new Date().toISOString();
      nextJob.previewDataUrl = undefined;
      nextJob.error = cancelled ? undefined : err instanceof Error ? err.message : String(err);
      nextJob.statusMessage = cancelled ? 'Cancelled' : 'Failed';
      this.persist();
      this.emit({ type: cancelled ? 'job:cancelled' : 'job:failed', job: nextJob });
    } finally {
      this.processing = false;
      this.activeJobId = null;
      this.activeAbort = null;
      void this.processNext();
    }
  }

  private persist(): void {
    // Strip transient base64 inputs/previews before writing job history to disk
    const sanitized = this.jobs.map((j) => ({
      ...j,
      previewDataUrl: undefined,
      params: {
        ...j.params,
        initImageDataUrl: undefined,
        controlNet: { ...j.params.controlNet, imageDataUrl: undefined },
      },
    }));
    writeJsonState(JOBS_FILE, sanitized);
  }
}
