import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import type {
  BackendHealth,
  GeneratedImage,
  SavedWorkflow,
  StudioParams,
  WorkflowField,
} from '@matrixhub/shared';
import {
  decodeDataUrl,
  registerExistingImageFile,
  resolveSeed,
  saveGeneratedImageBuffer,
  type GenerateCallbacks,
  type InferenceBackend,
} from './adapter.js';

const A1111_TO_COMFY_SAMPLER: Record<string, string> = {
  'Euler': 'euler',
  'Euler a': 'euler_ancestral',
  'DPM++ 2M': 'dpmpp_2m',
  'DPM++ 2M Karras': 'dpmpp_2m',
  'DPM++ 2M SDE': 'dpmpp_2m_sde',
  'DPM++ SDE': 'dpmpp_sde',
  'DPM++ 3M SDE': 'dpmpp_3m_sde',
  'DDIM': 'ddim',
  'UniPC': 'uni_pc',
  'Heun': 'heun',
  'LCM': 'lcm',
};

export function normalizeComfySampler(sampler: string): string {
  if (A1111_TO_COMFY_SAMPLER[sampler]) return A1111_TO_COMFY_SAMPLER[sampler];
  return sampler.toLowerCase().replace(/\s+/g, '_') || 'euler_ancestral';
}

export function normalizeComfyScheduler(scheduler: string): string {
  const map: Record<string, string> = {
    automatic: 'normal',
    karras: 'karras',
    exponential: 'exponential',
    'sgm uniform': 'sgm_uniform',
    simple: 'simple',
    beta: 'beta',
    ddim: 'ddim_uniform',
  };
  const key = scheduler.toLowerCase().trim();
  return map[key] || key || 'normal';
}

export function buildComfyUiGraph(
  params: StudioParams,
  uploadedImages?: { initImage?: string; controlImage?: string }
): { graph: Record<string, unknown>; seed: number } {
  const seed = resolveSeed(params.seed);
  const graph: Record<string, unknown> = {};
  let nextId = 1;
  const alloc = () => String(nextId++);

  // 1. Model Loader (Standard Checkpoint vs Diffusion/UNET such as Anima or Flux)
  let modelRef: [string, number];
  let clipRef: [string, number];
  let vaeRef: [string, number];

  if (params.loaderType === 'unet') {
    const unetId = alloc();
    graph[unetId] = {
      class_type: 'UNETLoader',
      inputs: {
        unet_name: params.checkpoint || 'anima_baseV10.safetensors',
        weight_dtype: 'default',
      },
    };
    const clipId = alloc();
    graph[clipId] = {
      class_type: 'CLIPLoader',
      inputs: {
        clip_name: params.textEncoder || 'qwen_3_06b_base.safetensors',
        type: params.clipType || 'qwen_image',
      },
    };
    const vaeId = alloc();
    graph[vaeId] = {
      class_type: 'VAELoader',
      inputs: {
        vae_name:
          params.vae && params.vae !== 'Automatic'
            ? params.vae
            : 'qwen_image_vae.safetensors',
      },
    };
    modelRef = [unetId, 0];
    clipRef = [clipId, 0];
    vaeRef = [vaeId, 0];
  } else {
    const ckptId = alloc();
    graph[ckptId] = {
      class_type: 'CheckpointLoaderSimple',
      inputs: {
        ckpt_name: params.checkpoint || 'model.safetensors',
      },
    };

    modelRef = [ckptId, 0];
    clipRef = [ckptId, 1];
    vaeRef = [ckptId, 2];

    // 2. Optional VAE Override
    if (params.vae && params.vae !== 'Automatic') {
      const vaeId = alloc();
      graph[vaeId] = {
        class_type: 'VAELoader',
        inputs: { vae_name: params.vae },
      };
      vaeRef = [vaeId, 0];
    }
  }

  // 3. Optional Clip Skip
  if (params.clipSkip && params.clipSkip > 1) {
    const clipSkipId = alloc();
    graph[clipSkipId] = {
      class_type: 'CLIPSetLastLayer',
      inputs: {
        clip: clipRef,
        stop_at_clip_layer: -Math.abs(params.clipSkip),
      },
    };
    clipRef = [clipSkipId, 0];
  }

  // 4. LoRA chain (skip temporarily paused LoRAs)
  for (const lora of params.loras) {
    if (lora.enabled === false) continue;
    const loraId = alloc();
    graph[loraId] = {
      class_type: 'LoraLoader',
      inputs: {
        model: modelRef,
        clip: clipRef,
        lora_name: lora.relativePath || lora.name,
        strength_model: lora.weight,
        strength_clip: lora.clipWeight ?? lora.weight,
      },
    };
    modelRef = [loraId, 0];
    clipRef = [loraId, 1];
  }

  // 5. Positive & Negative Prompts
  const posId = alloc();
  graph[posId] = {
    class_type: 'CLIPTextEncode',
    inputs: {
      text: params.prompt || '',
      clip: clipRef,
    },
  };
  let posRef: [string, number] = [posId, 0];

  const negId = alloc();
  graph[negId] = {
    class_type: 'CLIPTextEncode',
    inputs: {
      text: params.negativePrompt || '',
      clip: clipRef,
    },
  };
  let negRef: [string, number] = [negId, 0];

  // 6. Optional ControlNet
  if (params.controlNet?.enabled && params.controlNet.model && uploadedImages?.controlImage) {
    const cnLoaderId = alloc();
    graph[cnLoaderId] = {
      class_type: 'ControlNetLoader',
      inputs: { control_net_name: params.controlNet.model },
    };

    const cnImgId = alloc();
    graph[cnImgId] = {
      class_type: 'LoadImage',
      inputs: { image: uploadedImages.controlImage },
    };

    const cnApplyId = alloc();
    graph[cnApplyId] = {
      class_type: 'ControlNetApplyAdvanced',
      inputs: {
        positive: posRef,
        negative: negRef,
        control_net: [cnLoaderId, 0],
        image: [cnImgId, 0],
        strength: params.controlNet.weight,
        start_percent: params.controlNet.startPercent,
        end_percent: params.controlNet.endPercent,
      },
    };
    posRef = [cnApplyId, 0];
    negRef = [cnApplyId, 1];
  }

  // 7. Latent Source (Txt2Img vs Img2Img)
  let latentRef: [string, number];
  let denoise = 1.0;

  if (params.mode === 'img2img' && uploadedImages?.initImage) {
    const loadId = alloc();
    graph[loadId] = {
      class_type: 'LoadImage',
      inputs: { image: uploadedImages.initImage },
    };
    const encId = alloc();
    graph[encId] = {
      class_type: 'VAEEncode',
      inputs: {
        pixels: [loadId, 0],
        vae: vaeRef,
      },
    };
    latentRef = [encId, 0];
    denoise = Math.min(1, Math.max(0.05, params.denoisingStrength ?? 0.55));
  } else {
    const emptyId = alloc();
    graph[emptyId] = {
      class_type: 'EmptyLatentImage',
      inputs: {
        width: params.width,
        height: params.height,
        batch_size: Math.max(1, Math.min(8, params.batchSize || 1)),
      },
    };
    latentRef = [emptyId, 0];
  }

  // 8. KSampler
  const samplerId = alloc();
  graph[samplerId] = {
    class_type: 'KSampler',
    inputs: {
      model: modelRef,
      positive: posRef,
      negative: negRef,
      latent_image: latentRef,
      seed,
      steps: params.steps,
      cfg: params.cfgScale,
      sampler_name: normalizeComfySampler(params.sampler),
      scheduler: normalizeComfyScheduler(params.scheduler),
      denoise,
    },
  };
  let finalLatentRef: [string, number] = [samplerId, 0];

  // 9. Optional Hires.fix
  if (params.hiresFix?.enabled && params.hiresFix.scale > 1) {
    const targetWidth = Math.round((params.width * params.hiresFix.scale) / 8) * 8;
    const targetHeight = Math.round((params.height * params.hiresFix.scale) / 8) * 8;

    const upLatentId = alloc();
    graph[upLatentId] = {
      class_type: 'LatentUpscale',
      inputs: {
        samples: finalLatentRef,
        upscale_method: 'bislerp',
        width: targetWidth,
        height: targetHeight,
        crop: 'disabled',
      },
    };

    const hiresSamplerId = alloc();
    graph[hiresSamplerId] = {
      class_type: 'KSampler',
      inputs: {
        model: modelRef,
        positive: posRef,
        negative: negRef,
        latent_image: [upLatentId, 0],
        seed,
        steps: params.hiresFix.steps || 14,
        cfg: params.cfgScale,
        sampler_name: normalizeComfySampler(params.sampler),
        scheduler: normalizeComfyScheduler(params.scheduler),
        denoise: params.hiresFix.denoisingStrength || 0.45,
      },
    };
    finalLatentRef = [hiresSamplerId, 0];
  }

  // 10. Decode & Save
  const decodeId = alloc();
  graph[decodeId] = {
    class_type: 'VAEDecode',
    inputs: {
      samples: finalLatentRef,
      vae: vaeRef,
    },
  };

  const saveId = alloc();
  graph[saveId] = {
    class_type: 'SaveImage',
    inputs: {
      images: [decodeId, 0],
      filename_prefix: 'MatrixHub',
    },
  };

  return { graph, seed };
}

/**
 * Automatically extracts editable mobile/desktop form fields from a ComfyUI API workflow JSON.
 */
export function extractWorkflowFields(graph: Record<string, unknown>): WorkflowField[] {
  const fields: WorkflowField[] = [];

  for (const [nodeId, rawNode] of Object.entries(graph)) {
    if (!rawNode || typeof rawNode !== 'object') continue;
    const node = rawNode as {
      class_type?: string;
      _meta?: { title?: string };
      inputs?: Record<string, unknown>;
    };
    const nodeType = String(node.class_type || '');
    const nodeTitle = node._meta?.title || nodeType || `Node ${nodeId}`;
    const inputs = node.inputs || {};

    for (const [key, val] of Object.entries(inputs)) {
      if (Array.isArray(val)) continue; // Linked node output, not an editable scalar
      if (typeof val !== 'string' && typeof val !== 'number' && typeof val !== 'boolean') continue;

      const id = `${nodeId}.${key}`;
      if (
        (nodeType.includes('CLIPTextEncode') || nodeType.includes('Text')) &&
        (key === 'text' || key === 'text_g' || key === 'text_l' || key === 'prompt') &&
        typeof val === 'string'
      ) {
        fields.push({
          id,
          nodeId,
          nodeTitle,
          nodeType,
          inputKey: key,
          label: `${nodeTitle} (${key})`,
          fieldType: 'textarea',
          defaultValue: val,
        });
      } else if (key === 'ckpt_name' && typeof val === 'string') {
        fields.push({
          id,
          nodeId,
          nodeTitle,
          nodeType,
          inputKey: key,
          label: 'Checkpoint',
          fieldType: 'checkpoint',
          defaultValue: val,
        });
      } else if (key === 'lora_name' && typeof val === 'string') {
        fields.push({
          id,
          nodeId,
          nodeTitle,
          nodeType,
          inputKey: key,
          label: `${nodeTitle} LoRA`,
          fieldType: 'lora',
          defaultValue: val,
        });
      } else if ((key === 'seed' || key === 'noise_seed') && typeof val === 'number') {
        fields.push({
          id,
          nodeId,
          nodeTitle,
          nodeType,
          inputKey: key,
          label: 'Seed (-1 random)',
          fieldType: 'seed',
          defaultValue: val,
        });
      } else if (
        (key === 'steps' || key === 'cfg' || key === 'denoise' || key === 'width' || key === 'height' || key === 'strength_model') &&
        typeof val === 'number'
      ) {
        fields.push({
          id,
          nodeId,
          nodeTitle,
          nodeType,
          inputKey: key,
          label: `${nodeTitle} · ${key}`,
          fieldType: 'number',
          defaultValue: val,
          min: key === 'denoise' ? 0 : key === 'width' || key === 'height' ? 256 : 1,
          max: key === 'denoise' ? 1 : key === 'width' || key === 'height' ? 2048 : 100,
          step: key === 'denoise' || key === 'cfg' || key === 'strength_model' ? 0.05 : 1,
        });
      } else if (key === 'sampler_name' && typeof val === 'string') {
        fields.push({
          id,
          nodeId,
          nodeTitle,
          nodeType,
          inputKey: key,
          label: 'Sampler',
          fieldType: 'sampler',
          defaultValue: val,
        });
      } else if (key === 'scheduler' && typeof val === 'string') {
        fields.push({
          id,
          nodeId,
          nodeTitle,
          nodeType,
          inputKey: key,
          label: 'Scheduler',
          fieldType: 'scheduler',
          defaultValue: val,
        });
      } else if (nodeType === 'LoadImage' && key === 'image' && typeof val === 'string') {
        fields.push({
          id,
          nodeId,
          nodeTitle,
          nodeType,
          inputKey: key,
          label: `${nodeTitle} Image`,
          fieldType: 'image',
          defaultValue: val,
        });
      }
    }
  }

  return fields;
}

export function applyWorkflowInputs(
  workflow: SavedWorkflow,
  overrides: Record<string, string | number | boolean> = {}
): Record<string, unknown> {
  const cloned = structuredClone(workflow.graph) as Record<
    string,
    { inputs?: Record<string, unknown> }
  >;

  for (const field of workflow.fields) {
    const node = cloned[field.nodeId];
    if (!node?.inputs) continue;
    const rawVal = overrides[field.id] ?? field.defaultValue;
    if (field.fieldType === 'seed') {
      node.inputs[field.inputKey] = resolveSeed(Number(rawVal));
    } else {
      node.inputs[field.inputKey] = rawVal;
    }
  }

  return cloned;
}

export class ComfyUIAdapter implements InferenceBackend {
  readonly type = 'comfyui' as const;

  constructor(
    private readonly getBaseUrl: () => string,
    private readonly getDataDir?: () => string
  ) {}

  private baseUrl(): string {
    return this.getBaseUrl().replace(/\/+$/, '');
  }

  private async fetchChoiceList(nodeType: string, inputKey: string): Promise<string[]> {
    try {
      const res = await fetch(`${this.baseUrl()}/object_info/${nodeType}`, {
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) return [];
      const json = (await res.json()) as Record<
        string,
        { input?: { required?: Record<string, [string[]]> } }
      >;
      const list = json[nodeType]?.input?.required?.[inputKey]?.[0];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  private matchExactName(requested: string, available: string[]): string {
    if (!requested || available.length === 0) return requested;
    if (available.includes(requested)) return requested;
    const norm = (s: string) => s.replace(/\\/g, '/').toLowerCase();
    const reqNorm = norm(requested);
    const exactSlash = available.find((a) => norm(a) === reqNorm);
    if (exactSlash) return exactSlash;
    const reqBase = reqNorm.split('/').pop() || reqNorm;
    const byBase = available.find((a) => (norm(a).split('/').pop() || '') === reqBase);
    return byBase || requested;
  }

  async checkHealth(): Promise<BackendHealth> {
    const url = this.baseUrl();
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`${url}/system_stats`, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) {
        return {
          type: 'comfyui',
          name: 'ComfyUI',
          url,
          online: false,
          error: `HTTP ${res.status}`,
        };
      }

      let samplers: string[] | undefined;
      let schedulers: string[] | undefined;
      try {
        const infoRes = await fetch(`${url}/object_info/KSampler`, {
          signal: AbortSignal.timeout(2500),
        });
        if (infoRes.ok) {
          const info = (await infoRes.json()) as {
            KSampler?: { input?: { required?: { sampler_name?: [string[]]; scheduler?: [string[]] } } };
          };
          samplers = info.KSampler?.input?.required?.sampler_name?.[0];
          schedulers = info.KSampler?.input?.required?.scheduler?.[0];
        }
      } catch {
        // Optional object_info fetch
      }

      return {
        type: 'comfyui',
        name: 'ComfyUI',
        url,
        online: true,
        latencyMs: Date.now() - start,
        samplers,
        schedulers,
      };
    } catch (err) {
      return {
        type: 'comfyui',
        name: 'ComfyUI',
        url,
        online: false,
        error: err instanceof Error ? err.message : 'Unreachable',
      };
    }
  }

  private async uploadImage(dataUrl: string, prefix: string): Promise<string> {
    const { buffer, mimeType, ext } = decodeDataUrl(dataUrl);
    const form = new FormData();
    const fileName = `${prefix}_${Date.now()}.${ext}`;
    form.append('image', new Blob([new Uint8Array(buffer)], { type: mimeType }), fileName);
    form.append('overwrite', 'true');

    const res = await fetch(`${this.baseUrl()}/upload/image`, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      throw new Error(`ComfyUI image upload failed (${res.status})`);
    }
    const json = (await res.json()) as { name: string };
    return json.name;
  }

  async generate(
    params: StudioParams,
    callbacks: GenerateCallbacks,
    signal: AbortSignal,
    customGraph?: Record<string, unknown>
  ): Promise<GeneratedImage[]> {
    const url = this.baseUrl();
    const clientId = crypto.randomUUID();
    const wsUrl = `${url.replace(/^http/, 'ws')}/ws?clientId=${clientId}`;

    let graph: Record<string, unknown>;
    let usedSeed = resolveSeed(params.seed);

    if (customGraph) {
      graph = structuredClone(customGraph);
      // Upload any data URL images placed into LoadImage nodes
      for (const node of Object.values(graph)) {
        const n = node as { class_type?: string; inputs?: Record<string, unknown> };
        if (n?.class_type === 'LoadImage' && typeof n.inputs?.image === 'string' && n.inputs.image.startsWith('data:')) {
          n.inputs.image = await this.uploadImage(n.inputs.image, 'wf_input');
        }
      }
    } else {
      const [availCkpts, availUnets, availClips, availLoras, availVaes] = await Promise.all([
        this.fetchChoiceList('CheckpointLoaderSimple', 'ckpt_name'),
        this.fetchChoiceList('UNETLoader', 'unet_name'),
        this.fetchChoiceList('CLIPLoader', 'clip_name'),
        this.fetchChoiceList('LoraLoader', 'lora_name'),
        this.fetchChoiceList('VAELoader', 'vae_name'),
      ]);

      const isUnet =
        params.loaderType === 'unet' ||
        (Boolean(params.checkpoint) &&
          !availCkpts.includes(params.checkpoint) &&
          availUnets.some((u) => u.toLowerCase() === params.checkpoint.toLowerCase()));

      if (isUnet && availClips.length === 0) {
        throw new Error(
          `Diffusion/UNET model "${params.checkpoint}" requires a Text Encoder in ComfyUI (e.g. qwen_3_06b_base.safetensors inside Models/TextEncoders) and compatible VAE in Models/VAE.`
        );
      }

      const alignedParams: StudioParams = {
        ...params,
        loaderType: isUnet ? 'unet' : 'checkpoint',
        checkpoint: isUnet
          ? this.matchExactName(params.checkpoint, availUnets) || availUnets[0] || params.checkpoint
          : this.matchExactName(params.checkpoint, availCkpts) || availCkpts[0] || params.checkpoint,
        textEncoder: isUnet
          ? this.matchExactName(params.textEncoder || availClips[0] || '', availClips)
          : params.textEncoder,
        vae:
          params.vae && params.vae !== 'Automatic'
            ? this.matchExactName(params.vae, availVaes)
            : isUnet && availVaes.length > 0
              ? availVaes[0]
              : 'Automatic',
        loras: params.loras.map((l) => ({
          ...l,
          relativePath: this.matchExactName(l.relativePath || l.name, availLoras),
        })),
      };

      const uploadedImages: { initImage?: string; controlImage?: string } = {};
      if (alignedParams.mode === 'img2img' && alignedParams.initImageDataUrl) {
        uploadedImages.initImage = await this.uploadImage(alignedParams.initImageDataUrl, 'img2img');
      }
      if (alignedParams.controlNet?.enabled && alignedParams.controlNet.imageDataUrl) {
        uploadedImages.controlImage = await this.uploadImage(alignedParams.controlNet.imageDataUrl, 'cn');
      }
      const built = buildComfyUiGraph(alignedParams, uploadedImages);
      graph = built.graph;
      usedSeed = built.seed;
    }

    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('ComfyUI WebSocket connection timed out')), 5000);
      ws.once('open', () => {
        clearTimeout(timer);
        resolve();
      });
      ws.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    const onAbort = () => {
      this.interrupt().catch(() => {});
      ws.close();
    };
    signal.addEventListener('abort', onAbort, { once: true });

    try {
      callbacks.onProgress({ progress: 0.02, statusMessage: 'Queued on ComfyUI...' });
      const promptRes = await fetch(`${url}/prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: graph, client_id: clientId }),
      });

      if (!promptRes.ok) {
        const errBody = await promptRes.text();
        throw new Error(`ComfyUI rejected prompt (${promptRes.status}): ${errBody.slice(0, 260)}`);
      }
      const { prompt_id: promptId } = (await promptRes.json()) as { prompt_id: string };

      let latestProgress = 0.05;
      let latestStep = 0;
      let latestMax = params.steps || 20;

      await new Promise<void>((resolve, reject) => {
        ws.on('message', (raw, isBinary) => {
          if (isBinary) {
            const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as ArrayBuffer);
            // ComfyUI binary preview format: 8-byte header (type + format), followed by JPEG/PNG bytes
            if (buf.length > 8) {
              const format = buf.readUInt32BE(4);
              const mime = format === 2 ? 'image/png' : 'image/jpeg';
              const previewDataUrl = `data:${mime};base64,${buf.subarray(8).toString('base64')}`;
              callbacks.onProgress({
                progress: latestProgress,
                currentStep: latestStep,
                totalSteps: latestMax,
                previewDataUrl,
              });
            }
            return;
          }

          try {
            const msg = JSON.parse(raw.toString('utf8')) as {
              type: string;
              data?: Record<string, unknown>;
            };
            if (msg.type === 'progress' && msg.data) {
              const val = Number(msg.data.value || 0);
              const max = Number(msg.data.max || 1);
              latestStep = val;
              latestMax = max;
              latestProgress = Math.min(0.98, Math.max(0.05, val / Math.max(1, max)));
              callbacks.onProgress({
                progress: latestProgress,
                currentStep: val,
                totalSteps: max,
                statusMessage: `Sampling step ${val}/${max}`,
              });
            } else if (msg.type === 'executing' && msg.data) {
              if (msg.data.prompt_id === promptId && msg.data.node === null) {
                resolve();
              } else if (msg.data.node) {
                callbacks.onProgress({
                  progress: latestProgress,
                  statusMessage: `Executing node #${msg.data.node}`,
                });
              }
            } else if (msg.type === 'execution_error' && msg.data?.prompt_id === promptId) {
              reject(new Error(String(msg.data.exception_message || 'ComfyUI execution error')));
            }
          } catch {
            // Ignore non-JSON messages
          }
        });

        ws.once('close', () => {
          if (signal.aborted) {
            reject(new Error('Generation cancelled'));
          } else {
            resolve();
          }
        });
        ws.once('error', reject);
      });

      if (signal.aborted) {
        throw new Error('Generation cancelled');
      }

      // Fetch completed output filenames from /history/<promptId>
      const historyRes = await fetch(`${url}/history/${promptId}`);
      if (!historyRes.ok) {
        throw new Error(`Failed to fetch ComfyUI history (${historyRes.status})`);
      }
      const historyJson = (await historyRes.json()) as Record<
        string,
        { outputs?: Record<string, { images?: Array<{ filename: string; subfolder: string; type: string }> }> }
      >;

      const outputs = historyJson[promptId]?.outputs || {};
      const images: GeneratedImage[] = [];

      for (const nodeOutput of Object.values(outputs)) {
        if (!Array.isArray(nodeOutput.images)) continue;
        for (const img of nodeOutput.images) {
          // Prefer referencing ComfyUI's real output file directly inside Stability Matrix's Data/Images
          // so phone & PC Stability Matrix share one single synced file with zero duplicates
          const smDir = this.getDataDir?.();
          if (smDir && (img.type || 'output') === 'output') {
            const candidates = [
              path.join(smDir, 'Packages', 'ComfyUI', 'output', img.subfolder || '', img.filename),
              path.join(smDir, 'Images', img.subfolder || '', img.filename),
            ];
            const existing = candidates.find((p) => fs.existsSync(p));
            if (existing) {
              images.push(registerExistingImageFile(existing, usedSeed));
              continue;
            }
          }

          const viewUrl = new URL(`${url}/view`);
          viewUrl.searchParams.set('filename', img.filename);
          if (img.subfolder) viewUrl.searchParams.set('subfolder', img.subfolder);
          viewUrl.searchParams.set('type', img.type || 'output');

          const imgRes = await fetch(viewUrl);
          if (!imgRes.ok) continue;
          const arrayBuf = await imgRes.arrayBuffer();
          images.push(saveGeneratedImageBuffer(Buffer.from(arrayBuf), 'comfyui', usedSeed));
        }
      }

      if (images.length === 0) {
        throw new Error('ComfyUI finished without producing output images.');
      }

      callbacks.onProgress({ progress: 1, statusMessage: 'Completed' });
      return images;
    } finally {
      signal.removeEventListener('abort', onAbort);
      try {
        ws.close();
      } catch {
        // Ignore close error
      }
    }
  }

  async interrupt(): Promise<void> {
    await fetch(`${this.baseUrl()}/interrupt`, { method: 'POST' });
  }
}
