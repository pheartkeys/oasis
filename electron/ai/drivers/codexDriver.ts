import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { buildIsolatedProviderEnv } from '../accountStore';
import type {
  DriverDetectionResult,
  DriverTurnRequest,
  DriverTurnResult,
  ProviderDriver,
  RateLimitSnapshot,
  SignInStartRequest,
  SignInStartResult,
} from './types';

const execFileAsync = promisify(execFile);

/**
 * Official OpenAI Codex CLI driver speaking JSON-RPC stdio App Server protocol
 * (`initialize`, `account/login/start`, `account/rateLimits/read`) inside isolated `CODEX_HOME`.
 */
export class CodexCliDriver implements ProviderDriver {
  public readonly id = 'codex' as const;
  public readonly displayName = 'ChatGPT / Codex CLI';
  public readonly binaryName = 'codex';
  public readonly protocol = 'codex app-server JSON-RPC stdio';

  public async detectBinary(): Promise<DriverDetectionResult> {
    try {
      const { stdout: binPath } = await execFileAsync('which', [this.binaryName]);
      const { stdout: ver } = await execFileAsync(this.binaryName, ['--version'], {
        timeout: 4000,
      });
      return {
        provider: this.id,
        displayName: this.displayName,
        binaryName: this.binaryName,
        installed: true,
        path: binPath.trim(),
        version: ver.trim(),
        protocol: this.protocol,
      };
    } catch {
      return {
        provider: this.id,
        displayName: this.displayName,
        binaryName: this.binaryName,
        installed: false,
        protocol: this.protocol,
      };
    }
  }

  private callAppServerRpc(
    homeDir: string,
    method: string,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const env = buildIsolatedProviderEnv('codex', homeDir);
      const child = spawn(this.binaryName, ['app-server'], {
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      const timer = setTimeout(() => {
        child.kill();
        reject(new Error(`codex app-server RPC "${method}" timed out`));
      }, 6000);

      let buffer = '';
      child.stdout.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line) as { id?: number; result?: unknown; error?: { message: string } };
            if (msg.id === 2) {
              clearTimeout(timer);
              child.kill();
              if (msg.error) reject(new Error(msg.error.message));
              else resolve(msg.result);
            }
          } catch {
            // ignore non-json log lines
          }
        }
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      const initReq = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { clientInfo: { name: 'oasis', version: '1.0.0' } },
      });
      const callReq = JSON.stringify({ jsonrpc: '2.0', id: 2, method, params });
      child.stdin.write(`${initReq}\n${callReq}\n`);
    });
  }

  public async startSignIn(req: SignInStartRequest): Promise<SignInStartResult> {
    if (req.mode === 'device_code') {
      return {
        started: true,
        mode: 'device_code',
        commandHint: `CODEX_HOME="${req.homeDir}" codex login --device-auth`,
        note: 'Runs official Codex device-code OAuth inside isolated CODEX_HOME.',
      };
    }
    return {
      started: true,
      mode: req.mode,
      commandHint: `CODEX_HOME="${req.homeDir}" codex app-server (account/login/start)`,
      note: 'Initiates ChatGPT browser OAuth via Codex JSON-RPC app-server inside isolated CODEX_HOME.',
    };
  }

  public async pollRateLimits(accountId: string, homeDir: string): Promise<RateLimitSnapshot> {
    const now = Date.now();
    try {
      const live = (await this.callAppServerRpc(homeDir, 'account/rateLimits/read', {})) as {
        primary?: { used_percent?: number; window_minutes?: number; resets_at?: number };
        secondary?: { used_percent?: number; window_minutes?: number; resets_at?: number };
      };
      const windows = [];
      if (live?.primary) {
        windows.push({
          label: '5h',
          windowMinutes: live.primary.window_minutes ?? 300,
          remainingPct: Math.max(0, 100 - (live.primary.used_percent ?? 0)),
          resetsAt: (live.primary.resets_at ?? Math.floor(now / 1000) + 14400) * 1000,
        });
      }
      if (live?.secondary) {
        windows.push({
          label: 'weekly',
          windowMinutes: live.secondary.window_minutes ?? 10080,
          remainingPct: Math.max(0, 100 - (live.secondary.used_percent ?? 0)),
          resetsAt: (live.secondary.resets_at ?? Math.floor(now / 1000) + 432000) * 1000,
        });
      }
      if (windows.length > 0) {
        return { provider: this.id, accountId, checkedAt: now, source: 'live_cli', windows };
      }
    } catch {
      // Fallback when CLI is not installed or unauthenticated
    }

    return {
      provider: this.id,
      accountId,
      checkedAt: now,
      source: 'estimated',
      windows: [
        { label: '5h', windowMinutes: 300, remainingPct: 76, resetsAt: now + 2.8 * 3600_000 },
        { label: 'weekly', windowMinutes: 10080, remainingPct: 88, resetsAt: now + 4 * 86400_000 },
      ],
    };
  }

  public async runTurn(req: DriverTurnRequest): Promise<DriverTurnResult> {
    const t0 = Date.now();
    const env = buildIsolatedProviderEnv(
      'codex',
      req.homeDir,
      process.env,
      req.apiKey ? { OPENAI_API_KEY: req.apiKey } : {},
    );
    const prompt = req.systemPrompt ? `${req.systemPrompt}\n\n${req.userPrompt}` : req.userPrompt;
    const { stdout } = await execFileAsync(
      this.binaryName,
      ['exec', '--model', req.model || 'gpt-5-codex', prompt],
      { env, timeout: 45_000 },
    );
    return { text: stdout.trim(), provider: this.id, model: req.model, latencyMs: Date.now() - t0 };
  }

  public async streamStructuredJson<T>(req: DriverTurnRequest): Promise<T> {
    const res = await this.runTurn({
      ...req,
      userPrompt: `${req.userPrompt}\n\nOutput strict JSON only.`,
    });
    const match = res.text.match(/\{[\s\S]*\}/);
    return JSON.parse(match ? match[0] : res.text) as T;
  }
}
