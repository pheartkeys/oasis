import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const OBK1_MAGIC = Buffer.from('obk1', 'ascii'); // 4 bytes
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

export interface SafeStorageLike {
  isEncryptionAvailable: () => boolean;
  encryptString: (plainText: string) => Buffer;
  decryptString: (encrypted: Buffer) => string;
}

interface CredentialEnvelope {
  version: 1;
  backend: 'safeStorage' | 'obk1';
  secrets: Record<string, string>; // key -> base64 encoded payload
}

/**
 * Encrypts plaintext using the `obk1` AES-256-GCM wire format:
 *   [4B magic "obk1"][12B random IV][16B GCM auth tag][ciphertext]
 */
export function encryptObk1(plaintext: string, key32: Buffer): Buffer {
  if (key32.length !== 32) {
    throw new Error('AES-256-GCM key must be exactly 32 bytes');
  }
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key32, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([OBK1_MAGIC, iv, authTag, ciphertext]);
}

export function decryptObk1(payload: Buffer, key32: Buffer): string {
  if (key32.length !== 32) {
    throw new Error('AES-256-GCM key must be exactly 32 bytes');
  }
  if (payload.length < OBK1_MAGIC.length + IV_BYTES + AUTH_TAG_BYTES) {
    throw new Error('Invalid obk1 payload: truncated buffer');
  }
  const magic = payload.subarray(0, 4);
  if (!magic.equals(OBK1_MAGIC)) {
    throw new Error('Invalid obk1 payload: bad magic header');
  }
  const iv = payload.subarray(4, 4 + IV_BYTES);
  const authTag = payload.subarray(4 + IV_BYTES, 4 + IV_BYTES + AUTH_TAG_BYTES);
  const ciphertext = payload.subarray(4 + IV_BYTES + AUTH_TAG_BYTES);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key32, iv);
  decipher.setAuthTag(authTag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plain.toString('utf8');
}

const KNOWN_SECRET_PATTERNS: RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{12,}/g,
  /sk-(?:proj-)?[A-Za-z0-9_-]{16,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /xai-[A-Za-z0-9_-]{12,}/g,
  /duffel_(?:live|test)_[A-Za-z0-9_-]{12,}/g,
];

/**
 * Redacts raw provider keys, tokens, and known registered secrets from logs or errors.
 */
export function redactSecretsFromText(text: string, extraSecrets: string[] = []): string {
  let out = text;
  for (const pattern of KNOWN_SECRET_PATTERNS) {
    out = out.replace(pattern, '[REDACTED_SECRET]');
  }
  for (const sec of extraSecrets) {
    if (sec && sec.length >= 6) {
      out = out.split(sec).join('[REDACTED_SECRET]');
    }
  }
  return out;
}

export class OasisSecretVault {
  private readonly credFilePath: string;
  private readonly keyFilePath: string;
  private readonly safeStorage?: SafeStorageLike;
  private knownSecrets = new Set<string>();

  constructor(userDataDir: string, safeStorage?: SafeStorageLike) {
    this.credFilePath = path.join(userDataDir, 'oasis-provider-credentials-v1.json');
    this.keyFilePath = path.join(userDataDir, 'secret-storage.key');
    this.safeStorage = safeStorage;
    fs.mkdirSync(userDataDir, { recursive: true });
  }

  private getOrCreateKey32(): Buffer {
    if (fs.existsSync(this.keyFilePath)) {
      const raw = fs.readFileSync(this.keyFilePath);
      if (raw.length === 32) return raw;
      const hexDecoded = Buffer.from(raw.toString('utf8').trim(), 'hex');
      if (hexDecoded.length === 32) return hexDecoded;
    }

    const key = crypto.randomBytes(32);
    const tmpPath = `${this.keyFilePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, key, { mode: 0o600 });
    fs.chmodSync(tmpPath, 0o600);
    fs.renameSync(tmpPath, this.keyFilePath);
    fs.chmodSync(this.keyFilePath, 0o600);
    return key;
  }

  private useSafeStorage(): boolean {
    return Boolean(this.safeStorage && this.safeStorage.isEncryptionAvailable());
  }

  private loadEnvelope(): CredentialEnvelope {
    if (!fs.existsSync(this.credFilePath)) {
      return {
        version: 1,
        backend: this.useSafeStorage() ? 'safeStorage' : 'obk1',
        secrets: {},
      };
    }
    try {
      return JSON.parse(fs.readFileSync(this.credFilePath, 'utf8')) as CredentialEnvelope;
    } catch {
      return {
        version: 1,
        backend: this.useSafeStorage() ? 'safeStorage' : 'obk1',
        secrets: {},
      };
    }
  }

  private saveEnvelope(env: CredentialEnvelope): void {
    const tmpPath = `${this.credFilePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(env, null, 2), { mode: 0o600 });
    fs.chmodSync(tmpPath, 0o600);
    fs.renameSync(tmpPath, this.credFilePath);
  }

  public setSecret(name: string, plaintext: string): void {
    const env = this.loadEnvelope();
    const useSafe = this.useSafeStorage();
    env.backend = useSafe ? 'safeStorage' : 'obk1';
    const buf = useSafe
      ? this.safeStorage!.encryptString(plaintext)
      : encryptObk1(plaintext, this.getOrCreateKey32());
    env.secrets[name] = buf.toString('base64');
    this.knownSecrets.add(plaintext);
    this.saveEnvelope(env);
  }

  public getSecret(name: string): string | null {
    const env = this.loadEnvelope();
    const b64 = env.secrets[name];
    if (!b64) return null;
    const buf = Buffer.from(b64, 'base64');
    if (env.backend === 'safeStorage' && this.useSafeStorage()) {
      const val = this.safeStorage!.decryptString(buf);
      this.knownSecrets.add(val);
      return val;
    }
    const val = decryptObk1(buf, this.getOrCreateKey32());
    this.knownSecrets.add(val);
    return val;
  }

  public deleteSecret(name: string): void {
    const env = this.loadEnvelope();
    delete env.secrets[name];
    this.saveEnvelope(env);
  }

  public listSecretNames(): string[] {
    return Object.keys(this.loadEnvelope().secrets).sort();
  }

  public redact(text: string): string {
    return redactSecretsFromText(text, Array.from(this.knownSecrets));
  }

  public getKeyFilePath(): string {
    return this.keyFilePath;
  }
}
