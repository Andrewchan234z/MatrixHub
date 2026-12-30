import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import type { AppConfig } from '@matrixhub/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..');
export const CONFIG_FILE_PATH =
  process.env.MATRIXHUB_CONFIG_PATH || path.join(WORKSPACE_ROOT, 'matrixhub.config.json');
export const STATE_DIR =
  process.env.MATRIXHUB_STATE_DIR || path.join(WORKSPACE_ROOT, '.matrixhub-data');
export const GENERATED_DIR = path.join(STATE_DIR, 'outputs');

export const DEFAULT_CONFIG: AppConfig = {
  port: Number(process.env.PORT) || 3188,
  host: process.env.HOST || '0.0.0.0',
  stabilityMatrixDataDir: '',
  activeBackend: 'auto',
  backends: {
    comfyui: {
      url: process.env.COMFYUI_URL || 'http://127.0.0.1:8188',
      enabled: true,
    },
    forge: {
      url: process.env.FORGE_URL || 'http://127.0.0.1:7860',
      enabled: true,
    },
  },
  auth: {
    requirePairingOnLan: true,
    trustLocalhost: true,
  },
  remote: {
    publicBaseUrl: process.env.PUBLIC_BASE_URL || '',
  },
  civitai: {
    apiKey: process.env.CIVITAI_API_KEY || '',
  },
  huggingface: {
    token: process.env.HF_TOKEN || '',
  },
  llm: {
    provider: 'auto',
    ollamaUrl: process.env.OLLAMA_URL || 'http://127.0.0.1:11434',
    lmStudioUrl: process.env.LM_STUDIO_URL || 'http://127.0.0.1:1234',
    model: '',
  },
  defaultLanguage: 'en',
};

export function ensureStateDirs(): void {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
}

export function isValidStabilityMatrixDir(dirPath: string): boolean {
  if (!dirPath) return false;
  try {
    if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) return false;
    const hasSettings = fs.existsSync(path.join(dirPath, 'settings.json'));
    const hasModels = fs.existsSync(path.join(dirPath, 'Models'));
    const hasPackages = fs.existsSync(path.join(dirPath, 'Packages'));
    return hasSettings || (hasModels && hasPackages) || hasModels;
  } catch {
    return false;
  }
}

export function detectStabilityMatrixDataDir(configuredPath?: string): string {
  const candidates: string[] = [];
  if (configuredPath) candidates.push(configuredPath);
  if (process.env.STABILITY_MATRIX_DATA_DIR) {
    candidates.push(process.env.STABILITY_MATRIX_DATA_DIR);
  }

  const appData = process.env.APPDATA;
  const localAppData = process.env.LOCALAPPDATA;
  const home = os.homedir();

  if (appData) {
    // Check Stability Matrix global.json / app.log for portable library paths
    try {
      const globalJsonPath = path.join(appData, 'StabilityMatrix', 'global.json');
      if (fs.existsSync(globalJsonPath)) {
        const g = JSON.parse(fs.readFileSync(globalJsonPath, 'utf8')) as Record<string, unknown>;
        if (typeof g.LibraryDir === 'string' && g.LibraryDir) candidates.push(g.LibraryDir);
        if (typeof g.DataDirectory === 'string' && g.DataDirectory) candidates.push(g.DataDirectory);
      }
    } catch {
      // Ignore unreadable global.json
    }

    try {
      const logPath = path.join(appData, 'StabilityMatrix', 'Logs', 'app.log');
      if (fs.existsSync(logPath)) {
        const logText = fs.readFileSync(logPath, 'utf8');
        const imgMatch = logText.match(/Refreshing images index at ([^\r\n]+)/i);
        if (imgMatch?.[1]) {
          const imagesPath = imgMatch[1].trim();
          const idx = imagesPath.toLowerCase().lastIndexOf(`${path.sep}images`);
          if (idx > 0) {
            candidates.push(imagesPath.slice(0, idx));
          }
        }
      }
    } catch {
      // Ignore unreadable log
    }

    candidates.push(path.join(appData, 'StabilityMatrix'));
    candidates.push(path.join(appData, 'StabilityMatrix', 'Data'));
  }
  if (localAppData) {
    candidates.push(path.join(localAppData, 'StabilityMatrix'));
    candidates.push(path.join(localAppData, 'StabilityMatrix', 'Data'));
  }

  candidates.push(
    path.join(home, 'Desktop', 'Data'),
    path.join(home, 'Desktop', 'StabilityMatrix', 'Data'),
    path.join(home, 'StabilityMatrix', 'Data'),
    path.join(home, 'StabilityMatrix'),
    'C:\\StabilityMatrix\\Data',
    'D:\\StabilityMatrix\\Data',
    'E:\\StabilityMatrix\\Data'
  );

  for (const candidate of candidates) {
    if (isValidStabilityMatrixDir(candidate)) {
      return candidate;
    }
  }
  return configuredPath || '';
}

export function listInstalledPackages(dataDir: string): string[] {
  if (!dataDir) return [];
  const packagesDir = path.join(dataDir, 'Packages');
  try {
    if (!fs.existsSync(packagesDir)) return [];
    return fs
      .readdirSync(packagesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
}

export function getLanUrls(port: number): string[] {
  const interfaces = os.networkInterfaces();
  const urls: string[] = [];
  for (const ifaceList of Object.values(interfaces)) {
    if (!ifaceList) continue;
    for (const info of ifaceList) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  // Prefer typical private LAN ranges (192.168.*, 10.*, 172.16-31.*)
  urls.sort((a, b) => {
    const score = (u: string) =>
      u.includes('192.168.') ? 0 : u.includes('10.') ? 1 : u.includes('172.') ? 2 : 3;
    return score(a) - score(b);
  });
  return urls;
}

export class ConfigStore {
  private config: AppConfig;

  constructor() {
    ensureStateDirs();
    this.config = this.load();
  }

  private load(): AppConfig {
    let loaded: Partial<AppConfig> = {};
    try {
      if (fs.existsSync(CONFIG_FILE_PATH)) {
        loaded = JSON.parse(fs.readFileSync(CONFIG_FILE_PATH, 'utf8'));
      }
    } catch {
      // Fall back to defaults
    }

    const merged: AppConfig = {
      ...DEFAULT_CONFIG,
      ...loaded,
      backends: {
        comfyui: { ...DEFAULT_CONFIG.backends.comfyui, ...loaded.backends?.comfyui },
        forge: { ...DEFAULT_CONFIG.backends.forge, ...loaded.backends?.forge },
      },
      auth: { ...DEFAULT_CONFIG.auth, ...loaded.auth },
      remote: { ...DEFAULT_CONFIG.remote, ...loaded.remote },
      civitai: {
        apiKey: loaded.civitai?.apiKey ?? DEFAULT_CONFIG.civitai?.apiKey ?? '',
      },
      huggingface: {
        token: loaded.huggingface?.token ?? DEFAULT_CONFIG.huggingface?.token ?? '',
      },
      llm: {
        provider: loaded.llm?.provider ?? DEFAULT_CONFIG.llm?.provider ?? 'auto',
        ollamaUrl: loaded.llm?.ollamaUrl ?? DEFAULT_CONFIG.llm?.ollamaUrl ?? 'http://127.0.0.1:11434',
        lmStudioUrl: loaded.llm?.lmStudioUrl ?? DEFAULT_CONFIG.llm?.lmStudioUrl ?? 'http://127.0.0.1:1234',
        model: loaded.llm?.model ?? DEFAULT_CONFIG.llm?.model ?? '',
      },
    };

    if (!merged.stabilityMatrixDataDir) {
      merged.stabilityMatrixDataDir = detectStabilityMatrixDataDir();
    }
    return merged;
  }

  get(): AppConfig {
    return structuredClone(this.config);
  }

  update(patch: Partial<AppConfig>): AppConfig {
    this.config = {
      ...this.config,
      ...patch,
      backends: {
        comfyui: { ...this.config.backends.comfyui, ...patch.backends?.comfyui },
        forge: { ...this.config.backends.forge, ...patch.backends?.forge },
      },
      auth: { ...this.config.auth, ...patch.auth },
      remote: { ...this.config.remote, ...patch.remote },
      civitai: {
        apiKey: patch.civitai?.apiKey ?? this.config.civitai?.apiKey ?? '',
      },
      huggingface: {
        token: patch.huggingface?.token ?? this.config.huggingface?.token ?? '',
      },
      llm: {
        provider: patch.llm?.provider ?? this.config.llm?.provider ?? 'auto',
        ollamaUrl: patch.llm?.ollamaUrl ?? this.config.llm?.ollamaUrl ?? 'http://127.0.0.1:11434',
        lmStudioUrl: patch.llm?.lmStudioUrl ?? this.config.llm?.lmStudioUrl ?? 'http://127.0.0.1:1234',
        model: patch.llm?.model ?? this.config.llm?.model ?? '',
      },
    };
    this.save();
    return this.get();
  }

  private save(): void {
    try {
      fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(this.config, null, 2), 'utf8');
    } catch {
      // Ignore write errors in restricted environments
    }
  }
}

export function readJsonState<T>(fileName: string, fallback: T): T {
  const fullPath = path.join(STATE_DIR, fileName);
  try {
    if (!fs.existsSync(fullPath)) return fallback;
    return JSON.parse(fs.readFileSync(fullPath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonState<T>(fileName: string, data: T): void {
  ensureStateDirs();
  const fullPath = path.join(STATE_DIR, fileName);
  try {
    fs.writeFileSync(fullPath, JSON.stringify(data, null, 2), 'utf8');
  } catch {
    // Ignore write failure
  }
}
