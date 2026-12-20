import { execFile } from 'node:child_process';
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
 * xAI Grok CLI driver over ACP (`grok --no-auto-update --permission-mode default agent stdio`)
 * inside isolated `GROK_HOME`.
 */
export class GrokCliDriver implements ProviderDriver {
  public readonly id = 'grok' as const;
  public readonly displayName = 'Grok / xAI CLI';
  public readonly binaryName = 'grok';
  public readonly protocol = 'ACP stdio (grok agent stdio)';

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

  public async startSignIn(req: SignInStartRequest): Promise<SignInStartResult> {
    return {
      started: true,
      mode: req.mode,
      commandHint: `GROK_HOME="${req.homeDir}" grok --no-auto-update --permission-mode default agent stdio`,
      note: 'Connects via official Grok CLI ACP stdio inside isolated GROK_HOME.',
    };
  }

  public async pollRateLimits(accountId: string): Promise<RateLimitSnapshot> {
    const now = Date.now();
    return {
      provider: this.id,
      accountId,
      checkedAt: now,
      source: 'estimated',
      windows: [
        { label: '5h', windowMinutes: 300, remainingPct: 80, resetsAt: now + 3.1 * 3600_000 },
        { label: 'weekly', windowMinutes: 10080, remainingPct: 86, resetsAt: now + 5 * 86400_000 },
      ],
    };
  }

  public async runTurn(req: DriverTurnRequest): Promise<DriverTurnResult> {
    const t0 = Date.now();
    const env = buildIsolatedProviderEnv(
      'grok',
      req.homeDir,
      process.env,
      req.apiKey ? { XAI_API_KEY: req.apiKey } : {},
    );
    const args = [
      '--no-auto-update',
      '--permission-mode',
      'default',
      'agent',
      'stdio',
      '--prompt',
      req.systemPrompt ? `${req.systemPrompt}\n\n${req.userPrompt}` : req.userPrompt,
    ];
    const { stdout } = await execFileAsync(this.binaryName, args, { env, timeout: 45_000 });
    return { text: stdout.trim(), provider: this.id, model: req.model, latencyMs: Date.now() - t0 };
  }

  public async streamStructuredJson<T>(req: DriverTurnRequest): Promise<T> {
    const res = await this.runTurn({
      ...req,
      userPrompt: `${req.userPrompt}\n\nOutput valid JSON only.`,
    });
    const match = res.text.match(/\{[\s\S]*\}/);
    return JSON.parse(match ? match[0] : res.text) as T;
  }
}
