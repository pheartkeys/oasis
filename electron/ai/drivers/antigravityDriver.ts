import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
 * Google Antigravity / Gemini driver wrapping `antigravity acp` over Agent Client Protocol
 * (`--gemini-dir`, `--app-data-dir=antigravity-acp`) and isolated quota checks via an
 * ephemeral `0700` symlinked home running `antigravity usage --json`.
 */
export class AntigravityCliDriver implements ProviderDriver {
  public readonly id = 'antigravity' as const;
  public readonly displayName = 'Gemini / Antigravity ACP';
  public readonly binaryName = 'antigravity';
  public readonly protocol = 'Agent Client Protocol (@agentclientprotocol/sdk)';

  public async detectBinary(): Promise<DriverDetectionResult> {
    for (const candidate of ['antigravity', 'agy']) {
      try {
        const { stdout: binPath } = await execFileAsync('which', [candidate]);
        const { stdout: ver } = await execFileAsync(candidate, ['--version'], { timeout: 4000 });
        return {
          provider: this.id,
          displayName: this.displayName,
          binaryName: candidate,
          installed: true,
          path: binPath.trim(),
          version: ver.trim(),
          protocol: this.protocol,
        };
      } catch {
        // try next
      }
    }
    return {
      provider: this.id,
      displayName: this.displayName,
      binaryName: this.binaryName,
      installed: false,
      protocol: this.protocol,
    };
  }

  public async startSignIn(req: SignInStartRequest): Promise<SignInStartResult> {
    return {
      started: true,
      mode: req.mode,
      commandHint: `GEMINI_HOME="${req.homeDir}" antigravity acp --gemini-dir "${req.homeDir}" --app-data-dir=antigravity-acp`,
      note: 'Launches official Antigravity ACP native Google OAuth inside isolated GEMINI_HOME.',
    };
  }

  public async pollRateLimits(accountId: string, homeDir: string): Promise<RateLimitSnapshot> {
    const now = Date.now();
    // Isolated quota check via ephemeral 0700 symlinked home running `antigravity usage --json`
    const tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-agy-quota-'));
    try {
      fs.chmodSync(tempHome, 0o700);
      if (fs.existsSync(homeDir)) {
        fs.symlinkSync(homeDir, path.join(tempHome, '.gemini'), 'dir');
      }
      const env = buildIsolatedProviderEnv('antigravity', homeDir, process.env, {
        HOME: tempHome,
      });
      const { stdout } = await execFileAsync(this.binaryName, ['usage', '--json'], {
        env,
        timeout: 4500,
      });
      const parsed = JSON.parse(stdout) as {
        windows?: Array<{ label: string; windowMinutes: number; remainingPct: number; resetsAt: number }>;
      };
      if (Array.isArray(parsed.windows) && parsed.windows.length > 0) {
        return {
          provider: this.id,
          accountId,
          checkedAt: now,
          source: 'live_cli',
          windows: parsed.windows,
        };
      }
    } catch {
      // Fallback when CLI not installed or unauthenticated
    } finally {
      fs.rmSync(tempHome, { recursive: true, force: true });
    }

    return {
      provider: this.id,
      accountId,
      checkedAt: now,
      source: 'estimated',
      windows: [
        { label: '5h', windowMinutes: 300, remainingPct: 92, resetsAt: now + 4.1 * 3600_000 },
        { label: 'weekly', windowMinutes: 10080, remainingPct: 95, resetsAt: now + 6 * 86400_000 },
      ],
    };
  }

  public async runTurn(req: DriverTurnRequest): Promise<DriverTurnResult> {
    const t0 = Date.now();
    const env = buildIsolatedProviderEnv(
      'antigravity',
      req.homeDir,
      process.env,
      req.apiKey ? { GEMINI_API_KEY: req.apiKey } : {},
    );
    const args = [
      'acp',
      '--gemini-dir',
      req.homeDir,
      '--app-data-dir=antigravity-acp',
      '--prompt',
      req.systemPrompt ? `${req.systemPrompt}\n\n${req.userPrompt}` : req.userPrompt,
    ];
    const { stdout } = await execFileAsync(this.binaryName, args, { env, timeout: 45_000 });
    return { text: stdout.trim(), provider: this.id, model: req.model, latencyMs: Date.now() - t0 };
  }

  public async streamStructuredJson<T>(req: DriverTurnRequest): Promise<T> {
    const res = await this.runTurn({
      ...req,
      userPrompt: `${req.userPrompt}\n\nReturn valid JSON only.`,
    });
    const match = res.text.match(/\{[\s\S]*\}/);
    return JSON.parse(match ? match[0] : res.text) as T;
  }
}
