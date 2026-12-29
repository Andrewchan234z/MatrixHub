import crypto from 'node:crypto';
import QRCode from 'qrcode';
import type { FastifyRequest } from 'fastify';
import type { PairedDevice } from '@matrixhub/shared';
import { ConfigStore, getLanUrls, readJsonState, writeJsonState } from './config.js';

interface StoredDevice extends PairedDevice {
  tokenHash: string;
}

const DEVICES_FILE = 'paired-devices.json';

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generatePin(): string {
  return String(crypto.randomInt(100000, 999999));
}

function generatePairSecret(): string {
  return crypto.randomBytes(16).toString('base64url');
}

export function isLocalhostIp(ip?: string): boolean {
  if (!ip) return false;
  return (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip === '::ffff:127.0.0.1' ||
    ip === 'localhost'
  );
}

export class AuthManager {
  private devices: StoredDevice[];
  private pin: string;
  private pairSecret: string;

  constructor(private readonly configStore: ConfigStore) {
    this.devices = readJsonState<StoredDevice[]>(DEVICES_FILE, []);
    this.pin = generatePin();
    this.pairSecret = generatePairSecret();
  }

  getPin(): string {
    return this.pin;
  }

  rotatePairing(): { pin: string; pairSecret: string } {
    this.pin = generatePin();
    this.pairSecret = generatePairSecret();
    return { pin: this.pin, pairSecret: this.pairSecret };
  }

  getPairingBaseUrl(): string {
    const cfg = this.configStore.get();
    if (cfg.remote.publicBaseUrl) {
      return cfg.remote.publicBaseUrl.replace(/\/+$/, '');
    }
    const lanUrls = getLanUrls(cfg.port);
    return lanUrls[0] || `http://127.0.0.1:${cfg.port}`;
  }

  getPairingUrl(): string {
    const base = this.getPairingBaseUrl();
    return `${base}/?pair=${encodeURIComponent(this.pairSecret)}`;
  }

  async getPairingQrDataUrl(): Promise<string> {
    return QRCode.toDataURL(this.getPairingUrl(), {
      margin: 2,
      width: 280,
      color: {
        dark: '#111214',
        light: '#FFFFFF',
      },
    });
  }

  async getPairingTerminalQr(): Promise<string> {
    return QRCode.toString(this.getPairingUrl(), {
      type: 'terminal',
      small: true,
    });
  }

  pair(input: { pin?: string; pairCode?: string; deviceName?: string; ip?: string }): {
    token: string;
    device: PairedDevice;
  } | null {
    const pinValid = Boolean(input.pin && input.pin.trim() === this.pin);
    const codeValid = Boolean(input.pairCode && input.pairCode.trim() === this.pairSecret);
    if (!pinValid && !codeValid) return null;

    const token = `mh_${crypto.randomBytes(24).toString('base64url')}`;
    const now = new Date().toISOString();
    const stored: StoredDevice = {
      id: crypto.randomUUID(),
      name: (input.deviceName || 'Android Device').slice(0, 64),
      createdAt: now,
      lastSeenAt: now,
      ip: input.ip,
      tokenHash: hashToken(token),
    };
    this.devices.push(stored);
    this.persist();

    return {
      token,
      device: this.stripHash(stored),
    };
  }

  extractToken(req: FastifyRequest): string | null {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    const q = req.query as Record<string, unknown> | undefined;
    if (q && typeof q.token === 'string' && q.token.trim()) {
      return q.token.trim();
    }
    return null;
  }

  isAuthorized(req: FastifyRequest): boolean {
    const cfg = this.configStore.get();
    const isLocal = isLocalhostIp(req.ip) && !req.headers['x-forwarded-for'];
    if (cfg.auth.trustLocalhost && isLocal) return true;
    if (!cfg.auth.requirePairingOnLan) return true;

    const token = this.extractToken(req);
    if (!token) return false;
    return this.verifyToken(token, req.ip);
  }

  verifyToken(token: string, ip?: string): boolean {
    const targetHash = hashToken(token);
    const match = this.devices.find((d) => d.tokenHash === targetHash);
    if (!match) return false;
    match.lastSeenAt = new Date().toISOString();
    if (ip) match.ip = ip;
    this.persist();
    return true;
  }

  listDevices(): PairedDevice[] {
    return this.devices.map((d) => this.stripHash(d));
  }

  revokeDevice(id: string): boolean {
    const before = this.devices.length;
    this.devices = this.devices.filter((d) => d.id !== id);
    if (this.devices.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  private stripHash(d: StoredDevice): PairedDevice {
    return {
      id: d.id,
      name: d.name,
      createdAt: d.createdAt,
      lastSeenAt: d.lastSeenAt,
      ip: d.ip,
    };
  }

  private persist(): void {
    writeJsonState(DEVICES_FILE, this.devices);
  }
}
