import type { BackendHealth, GeneratedImage, StudioParams } from '@matrixhub/shared';
import {
  resolveSeed,
  saveGeneratedImageBuffer,
  type GenerateCallbacks,
  type InferenceBackend,
} from './adapter.js';

const COMFY_TO_A1111_SAMPLER: Record<string, string> = {
  euler: 'Euler',
  euler_ancestral: 'Euler a',
  dpmpp_2m: 'DPM++ 2M',
  dpmpp_2m_sde: 'DPM++ 2M SDE',
  dpmpp_sde: 'DPM++ SDE',
  dpmpp_3m_sde: 'DPM++ 3M SDE',
  ddim: 'DDIM',
  uni_pc: 'UniPC',
  heun: 'Heun',
  lcm: 'LCM',
};

function normalizeForgeSampler(sampler: string): string {
  return COMFY_TO_A1111_SAMPLER[sampler] || sampler || 'Euler a';
}

function buildForgePrompt(params: StudioParams): string {
  let prompt = params.prompt.trim();
  for (const lora of params.loras) {
    if (lora.enabled === false) continue;
    const cleanName = lora.displayName || lora.name.replace(/\.(safetensors|ckpt|pt)$/i, '');
    const baseFile = lora.name.split('/').pop()?.replace(/\.(safetensors|ckpt|pt)$/i, '') || cleanName;
    if (!prompt.toLowerCase().includes(`<lora:${baseFile.toLowerCase()}:`)) {
      prompt += `${prompt ? ', ' : ''}<lora:${baseFile}:${lora.weight}>`;
    }
  }
  return prompt;
}

export class ForgeAdapter implements InferenceBackend {
  readonly type = 'forge' as const;

  constructor(private readonly getBaseUrl: () => string) {}

  private baseUrl(): string {
    return this.getBaseUrl().replace(/\/+$/, '');
  }

  async checkHealth(): Promise<BackendHealth> {
    const url = this.baseUrl();
    const start = Date.now();
    try {
      const res = await fetch(`${url}/sdapi/v1/options`, {
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) {
        return {
          type: 'forge',
          name: 'WebUI Forge / A1111',
          url,
          online: false,
          error: `HTTP ${res.status} (ensure --api flag is enabled)`,
        };
      }
      const opts = (await res.json()) as { sd_model_checkpoint?: string };

      let samplers: string[] | undefined;
      let schedulers: string[] | undefined;
      let upscalers: string[] | undefined;
      try {
        const [sRes, scRes, uRes] = await Promise.all([
          fetch(`${url}/sdapi/v1/samplers`, { signal: AbortSignal.timeout(2500) }),
          fetch(`${url}/sdapi/v1/schedulers`, { signal: AbortSignal.timeout(2500) }),
          fetch(`${url}/sdapi/v1/upscalers`, { signal: AbortSignal.timeout(2500) }),
        ]);
        if (sRes.ok) {
          samplers = ((await sRes.json()) as Array<{ name: string }>).map((x) => x.name);
        }
        if (scRes.ok) {
          schedulers = ((await scRes.json()) as Array<{ name: string; label?: string }>).map(
            (x) => x.label || x.name
          );
        }
        if (uRes.ok) {
          upscalers = ((await uRes.json()) as Array<{ name: string }>).map((x) => x.name);
        }
      } catch {
        // Optional metadata lookups
      }

      return {
        type: 'forge',
        name: 'WebUI Forge / A1111',
        url,
        online: true,
        latencyMs: Date.now() - start,
        activeModel: opts.sd_model_checkpoint,
        samplers,
        schedulers,
        upscalers,
      };
    } catch (err) {
      return {
        type: 'forge',
        name: 'WebUI Forge / A1111',
        url,
        online: false,
        error: err instanceof Error ? err.message : 'Unreachable',
      };
    }
  }

  async generate(
    params: StudioParams,
    callbacks: GenerateCallbacks,
    signal: AbortSignal
  ): Promise<GeneratedImage[]> {
    const url = this.baseUrl();
    const seed = resolveSeed(params.seed);

    const overrideSettings: Record<string, unknown> = {};
    if (params.checkpoint) {
      overrideSettings.sd_model_checkpoint = params.checkpoint;
    }
    if (params.vae && params.vae !== 'Automatic') {
      overrideSettings.sd_vae = params.vae;
    }
    if (params.clipSkip && params.clipSkip >= 1) {
      overrideSettings.CLIP_stop_at_last_layers = params.clipSkip;
    }

    const alwaysonScripts: Record<string, unknown> = {};
    if (params.adetailer?.enabled) {
      alwaysonScripts.ADetailer = {
        args: [
          true,
          false,
          {
            ad_model: params.adetailer.model || 'face_yolov8n.pt',
            ad_prompt: params.adetailer.prompt || '',
            ad_negative_prompt: params.adetailer.negativePrompt || '',
            ad_confidence: params.adetailer.confidence ?? 0.3,
            ad_denoising_strength: params.adetailer.denoisingStrength ?? 0.4,
          },
        ],
      };
    }

    if (params.controlNet?.enabled && params.controlNet.model && params.controlNet.imageDataUrl) {
      alwaysonScripts.controlnet = {
        args: [
          {
            enabled: true,
            module: params.controlNet.preprocessor || 'none',
            model: params.controlNet.model,
            weight: params.controlNet.weight,
            image: params.controlNet.imageDataUrl,
            guidance_start: params.controlNet.startPercent,
            guidance_end: params.controlNet.endPercent,
          },
        ],
      };
    }

    const payload: Record<string, unknown> = {
      prompt: buildForgePrompt(params),
      negative_prompt: params.negativePrompt || '',
      steps: params.steps,
      sampler_name: normalizeForgeSampler(params.sampler),
      scheduler: params.scheduler || 'Automatic',
      cfg_scale: params.cfgScale,
      width: params.width,
      height: params.height,
      seed,
      batch_size: Math.max(1, Math.min(8, params.batchSize || 1)),
      n_iter: Math.max(1, Math.min(8, params.batchCount || 1)),
      send_images: true,
      save_images: true,
      override_settings: overrideSettings,
      override_settings_restore_afterwards: false,
      alwayson_scripts: alwaysonScripts,
    };

    if (params.hiresFix?.enabled && params.mode === 'txt2img') {
      payload.enable_hr = true;
      payload.hr_scale = params.hiresFix.scale;
      payload.hr_upscaler = params.hiresFix.upscaler || 'Latent';
      payload.hr_second_pass_steps = params.hiresFix.steps || 14;
      payload.denoising_strength = params.hiresFix.denoisingStrength ?? 0.45;
    }

    const isImg2Img = params.mode === 'img2img' && Boolean(params.initImageDataUrl);
    if (isImg2Img) {
      payload.init_images = [params.initImageDataUrl];
      payload.denoising_strength = params.denoisingStrength ?? 0.55;
    }

    // Start progress polling loop
    let polling = true;
    const pollLoop = (async () => {
      while (polling && !signal.aborted) {
        await new Promise((r) => setTimeout(r, 450));
        if (!polling || signal.aborted) break;
        try {
          const pRes = await fetch(`${url}/sdapi/v1/progress?skip_current_image=false`, {
            signal: AbortSignal.timeout(1500),
          });
          if (!pRes.ok) continue;
          const pJson = (await pRes.json()) as {
            progress?: number;
            current_image?: string | null;
            state?: { sampling_step?: number; sampling_steps?: number; job?: string };
          };
          const previewDataUrl = pJson.current_image
            ? `data:image/png;base64,${pJson.current_image}`
            : undefined;
          callbacks.onProgress({
            progress: Math.min(0.98, Math.max(0.03, pJson.progress || 0.05)),
            currentStep: pJson.state?.sampling_step,
            totalSteps: pJson.state?.sampling_steps || params.steps,
            statusMessage: pJson.state?.sampling_steps
              ? `Sampling step ${pJson.state.sampling_step}/${pJson.state.sampling_steps}`
              : 'Generating on Forge...',
            previewDataUrl,
          });
        } catch {
          // Ignore transient poll error
        }
      }
    })();

    const onAbort = () => {
      this.interrupt().catch(() => {});
    };
    signal.addEventListener('abort', onAbort, { once: true });

    try {
      callbacks.onProgress({ progress: 0.03, statusMessage: 'Sending job to Forge / A1111...' });
      const endpoint = isImg2Img ? '/sdapi/v1/img2img' : '/sdapi/v1/txt2img';
      const res = await fetch(`${url}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Forge API error (${res.status}): ${text.slice(0, 260)}`);
      }

      const json = (await res.json()) as { images?: string[] };
      const rawImages = json.images || [];
      const saved: GeneratedImage[] = [];

      // Forge may append ControlNet preview masks at the end; take batchSize * batchCount primary images
      const expectedCount = Math.max(1, (params.batchSize || 1) * (params.batchCount || 1));
      for (const b64 of rawImages.slice(0, expectedCount)) {
        const buf = Buffer.from(b64, 'base64');
        saved.push(saveGeneratedImageBuffer(buf, 'forge', seed));
      }

      if (saved.length === 0) {
        throw new Error('Forge returned no generated images.');
      }

      callbacks.onProgress({ progress: 1, statusMessage: 'Completed' });
      return saved;
    } finally {
      polling = false;
      signal.removeEventListener('abort', onAbort);
      await pollLoop.catch(() => {});
    }
  }

  async interrupt(): Promise<void> {
    await fetch(`${this.baseUrl()}/sdapi/v1/interrupt`, { method: 'POST' });
  }

  async refreshModelLists(): Promise<void> {
    const url = this.baseUrl();
    await Promise.allSettled([
      fetch(`${url}/sdapi/v1/refresh-checkpoints`, { method: 'POST', signal: AbortSignal.timeout(2000) }),
      fetch(`${url}/sdapi/v1/refresh-loras`, { method: 'POST', signal: AbortSignal.timeout(2000) }),
    ]);
  }
}
