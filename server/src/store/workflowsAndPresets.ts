import crypto from 'node:crypto';
import type { SavedWorkflow, StudioPreset } from '@matrixhub/shared';
import { extractWorkflowFields } from '../backends/comfyui.js';
import { readJsonState, writeJsonState } from '../config.js';

const WORKFLOWS_FILE = 'workflows.json';
const PRESETS_FILE = 'presets.json';

const STARTER_SDXL_GRAPH: Record<string, unknown> = {
  '1': {
    class_type: 'CheckpointLoaderSimple',
    _meta: { title: 'Load Checkpoint' },
    inputs: { ckpt_name: 'Illustrious/waiNSFWIllustrious_v140.safetensors' },
  },
  '2': {
    class_type: 'CLIPTextEncode',
    _meta: { title: 'Positive Prompt' },
    inputs: {
      text: 'masterpiece, best quality, cyberpunk rooftop portrait at dusk, volumetric neon lighting, intricate detail',
      clip: ['1', 1],
    },
  },
  '3': {
    class_type: 'CLIPTextEncode',
    _meta: { title: 'Negative Prompt' },
    inputs: {
      text: 'lowres, bad anatomy, bad hands, worst quality, low quality, blurry, watermark',
      clip: ['1', 1],
    },
  },
  '4': {
    class_type: 'EmptyLatentImage',
    _meta: { title: 'Canvas Size' },
    inputs: { width: 832, height: 1216, batch_size: 1 },
  },
  '5': {
    class_type: 'KSampler',
    _meta: { title: 'KSampler' },
    inputs: {
      model: ['1', 0],
      positive: ['2', 0],
      negative: ['3', 0],
      latent_image: ['4', 0],
      seed: -1,
      steps: 24,
      cfg: 6.5,
      sampler_name: 'euler_ancestral',
      scheduler: 'normal',
      denoise: 1,
    },
  },
  '6': {
    class_type: 'VAEDecode',
    _meta: { title: 'VAE Decode' },
    inputs: { samples: ['5', 0], vae: ['1', 2] },
  },
  '7': {
    class_type: 'SaveImage',
    _meta: { title: 'Save Image' },
    inputs: { images: ['6', 0], filename_prefix: 'MatrixHub_WF' },
  },
};

const STARTER_HIRES_GRAPH: Record<string, unknown> = {
  ...STARTER_SDXL_GRAPH,
  '8': {
    class_type: 'LatentUpscale',
    _meta: { title: 'Hires Latent Upscale' },
    inputs: {
      samples: ['5', 0],
      upscale_method: 'bislerp',
      width: 1248,
      height: 1824,
      crop: 'disabled',
    },
  },
  '9': {
    class_type: 'KSampler',
    _meta: { title: 'Hires Refine Pass' },
    inputs: {
      model: ['1', 0],
      positive: ['2', 0],
      negative: ['3', 0],
      latent_image: ['8', 0],
      seed: -1,
      steps: 14,
      cfg: 6.0,
      sampler_name: 'dpmpp_2m',
      scheduler: 'karras',
      denoise: 0.45,
    },
  },
  '6': {
    class_type: 'VAEDecode',
    _meta: { title: 'VAE Decode' },
    inputs: { samples: ['9', 0], vae: ['1', 2] },
  },
};

const DEFAULT_WORKFLOWS: SavedWorkflow[] = [
  {
    id: 'starter-sdxl-portrait',
    name: 'SDXL / Illustrious Fast Portrait',
    description: 'Clean 1-pass ComfyUI API graph tuned for Illustrious-XL & SDXL vertical portraits.',
    tags: ['SDXL', 'Illustrious', 'Portrait'],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    graph: STARTER_SDXL_GRAPH,
    fields: extractWorkflowFields(STARTER_SDXL_GRAPH),
  },
  {
    id: 'starter-sdxl-hires',
    name: 'SDXL 2-Pass Hires Refine',
    description: 'Generates base composition then runs a 1.5x bislerp latent upscale refinement pass.',
    tags: ['SDXL', 'Hires.fix', 'High Detail'],
    createdAt: '2026-12-02T00:00:00.000Z',
    updatedAt: '2026-12-02T00:00:00.000Z',
    graph: STARTER_HIRES_GRAPH,
    fields: extractWorkflowFields(STARTER_HIRES_GRAPH),
  },
];

const DEFAULT_PRESETS: StudioPreset[] = [
  {
    id: 'preset-illustrious-anime',
    name: 'Illustrious Anime Portrait',
    description: '832×1216 · Euler a · 24 steps · CFG 6.5 · Clip Skip 2',
    createdAt: '2026-12-01T00:00:00.000Z',
    params: {
      aspectPreset: 'portrait',
      width: 832,
      height: 1216,
      sampler: 'euler_ancestral',
      scheduler: 'normal',
      steps: 24,
      cfgScale: 6.5,
      clipSkip: 2,
      prompt: 'masterpiece, best quality, amazing quality, ',
      negativePrompt: 'lowres, bad anatomy, bad hands, text, error, worst quality, low quality, jpeg artifacts, blurry',
    },
  },
  {
    id: 'preset-sdxl-cinematic',
    name: 'SDXL Cinematic Photoreal',
    description: '1152×768 · DPM++ 2M Karras · 28 steps · CFG 5.5',
    createdAt: '2026-12-01T00:00:00.000Z',
    params: {
      aspectPreset: 'landscape',
      width: 1152,
      height: 768,
      sampler: 'dpmpp_2m',
      scheduler: 'karras',
      steps: 28,
      cfgScale: 5.5,
      clipSkip: 1,
      prompt: 'cinematic film still, 35mm lens, shallow depth of field, natural lighting, ',
      negativePrompt: 'cartoon, anime, 3d render, plastic skin, oversaturated, blurry, low quality',
    },
  },
  {
    id: 'preset-flux-editorial',
    name: 'Flux.1 Dev Editorial',
    description: '1024×1024 · Euler Simple · 20 steps · CFG 1.0',
    createdAt: '2026-12-01T00:00:00.000Z',
    params: {
      aspectPreset: 'square',
      width: 1024,
      height: 1024,
      sampler: 'euler',
      scheduler: 'simple',
      steps: 20,
      cfgScale: 1.0,
      clipSkip: 1,
      negativePrompt: '',
    },
  },
];

export class WorkflowPresetStore {
  private workflows: SavedWorkflow[];
  private presets: StudioPreset[];

  constructor() {
    this.workflows = readJsonState<SavedWorkflow[]>(WORKFLOWS_FILE, DEFAULT_WORKFLOWS);
    this.presets = readJsonState<StudioPreset[]>(PRESETS_FILE, DEFAULT_PRESETS);
  }

  listWorkflows(): SavedWorkflow[] {
    return this.workflows;
  }

  getWorkflow(id: string): SavedWorkflow | undefined {
    return this.workflows.find((w) => w.id === id);
  }

  saveWorkflow(input: {
    name: string;
    description?: string;
    tags?: string[];
    graph: Record<string, unknown>;
  }): SavedWorkflow {
    const now = new Date().toISOString();
    const wf: SavedWorkflow = {
      id: crypto.randomUUID(),
      name: input.name.trim() || 'Untitled Workflow',
      description: input.description?.trim() || '',
      tags: input.tags || ['Custom'],
      createdAt: now,
      updatedAt: now,
      graph: input.graph,
      fields: extractWorkflowFields(input.graph),
    };
    this.workflows.unshift(wf);
    writeJsonState(WORKFLOWS_FILE, this.workflows);
    return wf;
  }

  deleteWorkflow(id: string): boolean {
    const before = this.workflows.length;
    this.workflows = this.workflows.filter((w) => w.id !== id);
    if (this.workflows.length !== before) {
      writeJsonState(WORKFLOWS_FILE, this.workflows);
      return true;
    }
    return false;
  }

  listPresets(): StudioPreset[] {
    return this.presets;
  }

  savePreset(input: { name: string; description?: string; params: StudioPreset['params'] }): StudioPreset {
    const preset: StudioPreset = {
      id: crypto.randomUUID(),
      name: input.name.trim() || 'My Preset',
      description: input.description?.trim(),
      createdAt: new Date().toISOString(),
      params: input.params,
    };
    this.presets.unshift(preset);
    writeJsonState(PRESETS_FILE, this.presets);
    return preset;
  }

  deletePreset(id: string): boolean {
    const before = this.presets.length;
    this.presets = this.presets.filter((p) => p.id !== id);
    if (this.presets.length !== before) {
      writeJsonState(PRESETS_FILE, this.presets);
      return true;
    }
    return false;
  }
}
