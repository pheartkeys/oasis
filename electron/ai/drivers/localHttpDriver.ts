import type {
  DriverDetectionResult,
  DriverTurnRequest,
  DriverTurnResult,
  ProviderDriver,
  RateLimitSnapshot,
  SignInStartRequest,
  SignInStartResult,
} from './types';

export const DEFAULT_LOCAL_OPENAI_URL = 'http://localhost:11434/v1';

/**
 * OpenAI-compatible local server driver (Ollama / LM Studio at http://localhost:11434/v1)
 * plus optional encrypted API-key fallback (ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, XAI_API_KEY).
 */
export class LocalHttpDriver implements ProviderDriver {
  public readonly id = 'local_http' as const;
  public readonly displayName = 'Local Models (Ollama / LM Studio) & API Key';
  public readonly binaryName = 'ollama';
  public readonly protocol = 'OpenAI-Compatible HTTP (/v1/chat/completions)';

  public async detectBinary(): Promise<DriverDetectionResult> {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 1200);
      const resp = await fetch(`${DEFAULT_LOCAL_OPENAI_URL}/models`, { signal: controller.signal });
      clearTimeout(t);
      if (resp.ok) {
        return {
          provider: this.id,
          displayName: this.displayName,
          binaryName: this.binaryName,
          installed: true,
          version: 'localhost:11434/v1 online',
          path: DEFAULT_LOCAL_OPENAI_URL,
          protocol: this.protocol,
        };
      }
    } catch {
      // Offline / not running
    }

    return {
      provider: this.id,
      displayName: this.displayName,
      binaryName: this.binaryName,
      installed: false,
      path: DEFAULT_LOCAL_OPENAI_URL,
      protocol: this.protocol,
    };
  }

  public async startSignIn(req: SignInStartRequest): Promise<SignInStartResult> {
    return {
      started: true,
      mode: req.mode,
      commandHint: `ollama serve (or set encrypted API key in OasisSecretVault)`,
      note: 'Local OpenAI-compatible servers require no OAuth; optional API keys are encrypted via safeStorage / obk1.',
    };
  }

  public async pollRateLimits(accountId: string): Promise<RateLimitSnapshot> {
    const now = Date.now();
    return {
      provider: this.id,
      accountId,
      checkedAt: now,
      source: 'local_unlimited',
      windows: [
        { label: '5h', windowMinutes: 300, remainingPct: 100, resetsAt: now + 5 * 3600_000 },
        { label: 'weekly', windowMinutes: 10080, remainingPct: 100, resetsAt: now + 7 * 86400_000 },
      ],
    };
  }

  public async runTurn(req: DriverTurnRequest): Promise<DriverTurnResult> {
    const t0 = Date.now();
    const baseUrl = (req.baseUrl ?? DEFAULT_LOCAL_OPENAI_URL).replace(/\/$/, '');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (req.apiKey) headers.Authorization = `Bearer ${req.apiKey}`;

    const messages = [];
    if (req.systemPrompt) messages.push({ role: 'system', content: req.systemPrompt });
    messages.push({ role: 'user', content: req.userPrompt });

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: req.model || 'llama3.2',
        messages,
        temperature: 0.2,
      }),
    });

    if (!resp.ok) {
      throw new Error(`Local HTTP provider returned HTTP ${resp.status}`);
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content ?? '';
    return {
      text: text.trim(),
      provider: this.id,
      model: req.model || 'llama3.2',
      latencyMs: Date.now() - t0,
    };
  }

  public async streamStructuredJson<T>(req: DriverTurnRequest): Promise<T> {
    const res = await this.runTurn({
      ...req,
      userPrompt: `${req.userPrompt}\n\nReturn strictly valid JSON only.`,
    });
    const match = res.text.match(/\{[\s\S]*\}/);
    return JSON.parse(match ? match[0] : res.text) as T;
  }
}
