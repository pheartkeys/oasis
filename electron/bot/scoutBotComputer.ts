import fs from 'node:fs';
import path from 'node:path';
import {
  validateScoutUrlSafety,
  type ScoutUrlSafetyResult,
} from '../../src/services/scoutUrlGuard';

export { validateScoutUrlSafety, type ScoutUrlSafetyResult };

export interface ScoutBrowserFetchResult {
  ok: boolean;
  url: string;
  domain: string;
  html: string;
  title: string;
  screenshotDataUrl?: string;
  blockedReason?: string;
  durationMs: number;
}

/**
 * Isolated Electron Background Worker Browser (`BrowserWindow` with `show: false`,
 * `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`,
 * `partition: 'persist:oasis-scout-bot'`, 12s navigation timeout) + Jailed Scratch Directory.
 */
export class ScoutBotComputer {
  public readonly workspaceDir: string;
  public readonly partition = 'persist:oasis-scout-bot';
  public readonly navigationTimeoutMs = 12_000;

  constructor(userDataDir: string) {
    this.workspaceDir = path.join(userDataDir, 'scout-workspace');
    fs.mkdirSync(this.workspaceDir, { recursive: true, mode: 0o700 });
  }

  /**
   * Saves a distilled JSON snapshot safely inside `<userData>/scout-workspace/`.
   */
  public writeJailedSnapshot(filename: string, data: Record<string, unknown>): string {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const fullPath = path.resolve(this.workspaceDir, safeName);
    if (!fullPath.startsWith(this.workspaceDir)) {
      throw new Error('Path traversal outside scout-workspace rejected');
    }
    fs.writeFileSync(fullPath, JSON.stringify(data, null, 2), { mode: 0o600 });
    return fullPath;
  }

  /**
   * Fetches read-only HTML inside a sandboxed Electron BrowserWindow (when Electron is active),
   * strictly enforcing `validateScoutUrlSafety` and a 12-second navigation timeout.
   */
  public async fetchPageReadOnly(url: string): Promise<ScoutBrowserFetchResult> {
    const t0 = performance.now();
    const safety = validateScoutUrlSafety(url, 'GET');
    if (!safety.allowed) {
      return {
        ok: false,
        url,
        domain: 'blocked',
        html: '',
        title: 'Blocked by Safety Guard',
        blockedReason: safety.reason,
        durationMs: Number((performance.now() - t0).toFixed(2)),
      };
    }

    try {
      // Dynamic Electron import so unit tests in pure Node/Vitest never crash
      const electronMod = await import('electron').catch(() => null);
      const BrowserWindowCtor = electronMod?.BrowserWindow;
      if (!BrowserWindowCtor) {
        return {
          ok: false,
          url,
          domain: safety.normalizedDomain ?? '',
          html: '',
          title: 'Electron BrowserWindow unavailable in headless Node',
          durationMs: Number((performance.now() - t0).toFixed(2)),
        };
      }

      const win = new BrowserWindowCtor({
        show: false,
        width: 1024,
        height: 680,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          partition: this.partition,
          javascript: true,
          images: false,
        },
      });

      // Intercept & block any sub-frame or checkout/POST mutation requests inside the worker session
      win.webContents.session.webRequest.onBeforeRequest((details, callback) => {
        const subCheck = validateScoutUrlSafety(details.url, details.method);
        callback({ cancel: !subCheck.allowed });
      });

      try {
        await Promise.race([
          win.loadURL(url),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Scout navigation timeout (12s)')), this.navigationTimeoutMs),
          ),
        ]);
        const html = (await win.webContents.executeJavaScript(
          'document.documentElement ? document.documentElement.outerHTML : ""',
        )) as string;
        const title = win.webContents.getTitle();
        return {
          ok: true,
          url,
          domain: safety.normalizedDomain ?? '',
          html: typeof html === 'string' ? html : '',
          title,
          durationMs: Number((performance.now() - t0).toFixed(2)),
        };
      } finally {
        if (!win.isDestroyed()) win.destroy();
      }
    } catch (err) {
      return {
        ok: false,
        url,
        domain: safety.normalizedDomain ?? '',
        html: '',
        title: err instanceof Error ? err.message : 'Scout fetch error',
        durationMs: Number((performance.now() - t0).toFixed(2)),
      };
    }
  }
}
