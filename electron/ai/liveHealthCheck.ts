import { detectAllDrivers } from './drivers';
import type { ProviderId } from './accountStore';

export interface LiveProviderHealthItem {
  provider: ProviderId;
  displayName: string;
  mode: 'live_connected' | 'sandbox_fallback';
  binaryInstalled: boolean;
  version?: string;
  latencyMs: number;
  modelsDetected?: string[];
  detail: string;
}

export interface LiveByosHealthReport {
  checkedAt: number;
  runtime: 'electron_desktop' | 'browser_sandbox';
  providers: LiveProviderHealthItem[];
  liveCount: number;
}

/**
 * Probes local PATH CLI binaries (`antigravity`, `claude`, `codex`, `grok`) and local
 * OpenAI-compatible Ollama/LM Studio (`http://127.0.0.1:11434/v1/models`) without blocking UI.
 */
export async function runLiveByosHealthCheck(options?: {
  ollamaBaseUrl?: string;
  timeoutMs?: number;
}): Promise<LiveByosHealthReport> {
  const timeoutMs = options?.timeoutMs ?? 1200;
  const ollamaUrl = `${(options?.ollamaBaseUrl ?? 'http://127.0.0.1:11434/v1').replace(/\/$/, '')}/models`;

  const detected = await detectAllDrivers();
  const providers: LiveProviderHealthItem[] = [];

  for (const d of detected) {
    const t0 = performance.now();
    if (d.provider === 'local_http') {
      let modelsDetected: string[] = [];
      let live = false;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const res = await fetch(ollamaUrl, { signal: controller.signal });
        clearTimeout(timer);
        if (res.ok) {
          const json = (await res.json()) as { data?: Array<{ id?: string }> };
          modelsDetected = (json.data ?? []).map((m) => String(m.id ?? '')).filter(Boolean).slice(0, 8);
          live = true;
        }
      } catch {
        live = false;
      }
      providers.push({
        provider: 'local_http',
        displayName: d.displayName,
        mode: live ? 'live_connected' : 'sandbox_fallback',
        binaryInstalled: live || d.installed,
        version: live ? `${modelsDetected.length} local model(s)` : d.version,
        latencyMs: Number((performance.now() - t0).toFixed(1)),
        modelsDetected,
        detail: live
          ? `HTTP handshake OK (${modelsDetected.slice(0, 3).join(', ') || 'ready'})`
          : 'Local Ollama/LM Studio offline — Deterministic Sandbox Fallback active',
      });
      continue;
    }

    providers.push({
      provider: d.provider,
      displayName: d.displayName,
      mode: d.installed ? 'live_connected' : 'sandbox_fallback',
      binaryInstalled: d.installed,
      version: d.version,
      latencyMs: Number((performance.now() - t0).toFixed(1)),
      detail: d.installed
        ? `${d.binaryName} CLI detected (${d.version ?? 'ready'})`
        : `${d.binaryName} CLI not in PATH — Deterministic Sandbox Fallback active`,
    });
  }

  return {
    checkedAt: Date.now(),
    runtime: 'electron_desktop',
    providers,
    liveCount: providers.filter((p) => p.mode === 'live_connected').length,
  };
}
