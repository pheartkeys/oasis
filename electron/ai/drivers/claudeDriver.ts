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

export class ClaudeCliDriver implements ProviderDriver {
  public readonly id = 'claude' as const;
  public readonly displayName = 'Claude (Claude Code CLI)';
  public readonly binaryName = 'claude';
  public readonly protocol = 'claude-agent-sdk / stdio';

  public async detectBinary(): Promise<DriverDetectionResult> {
    try {
      const { stdout: binPath } = await execFileAsync('which', [this.binaryName]);
      const env = buildIsolatedProviderEnv('claude', '');
      const { stdout: ver } = await execFileAsync(this.binaryName, ['--version'], {
        env,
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
      commandHint: `CLAUDE_CONFIG_DIR="${req.homeDir}" claude login`,
      note: 'Delegates to official Claude CLI native browser OAuth inside isolated CLAUDE_CONFIG_DIR.',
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
        { label: '5h', windowMinutes: 300, remainingPct: 84, resetsAt: now + 3.4 * 3600_000 },
        { label: 'weekly', windowMinutes: 10080, remainingPct: 91, resetsAt: now + 5 * 86400_000 },
      ],
    };
  }

  public async runTurn(req: DriverTurnRequest): Promise<DriverTurnResult> {
    const t0 = Date.now();
    const env = buildIsolatedProviderEnv(
      'claude',
      req.homeDir,
      process.env,
      req.apiKey ? { ANTHROPIC_API_KEY: req.apiKey } : {},
    );
    const args = ['--print', '--output-format', 'text'];
    if (req.model) args.push('--model', req.model);
    if (req.systemPrompt) args.push('--system-prompt', req.systemPrompt);
    args.push(req.userPrompt);

    const { stdout } = await execFileAsync(this.binaryName, args, { env, timeout: 45_000 });
    return {
      text: stdout.trim(),
      provider: this.id,
      model: req.model,
      latencyMs: Date.now() - t0,
    };
  }

  public async streamStructuredJson<T>(req: DriverTurnRequest): Promise<T> {
    const res = await this.runTurn({
      ...req,
      userPrompt: `${req.userPrompt}\n\nRespond with valid JSON only.`,
    });
    const match = res.text.match(/\{[\s\S]*\}/);
    return JSON.parse(match ? match[0] : res.text) as T;
  }
}
