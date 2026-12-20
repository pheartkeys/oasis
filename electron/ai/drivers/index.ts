import { AntigravityCliDriver } from './antigravityDriver';
import { ClaudeCliDriver } from './claudeDriver';
import { CodexCliDriver } from './codexDriver';
import { GrokCliDriver } from './grokDriver';
import { LocalHttpDriver } from './localHttpDriver';
import type { ProviderId } from '../accountStore';
import type { DriverDetectionResult, ProviderDriver } from './types';

export const DRIVER_REGISTRY: Record<ProviderId, ProviderDriver> = {
  claude: new ClaudeCliDriver(),
  codex: new CodexCliDriver(),
  antigravity: new AntigravityCliDriver(),
  grok: new GrokCliDriver(),
  local_http: new LocalHttpDriver(),
};

export async function detectAllDrivers(): Promise<DriverDetectionResult[]> {
  return Promise.all(Object.values(DRIVER_REGISTRY).map((driver) => driver.detectBinary()));
}
