import type { ProviderId } from '../accountStore';
import type { RateLimitWindow } from '../accountPool';

export interface DriverDetectionResult {
  provider: ProviderId;
  displayName: string;
  binaryName: string;
  installed: boolean;
  version?: string;
  path?: string;
  protocol: string;
}

export interface SignInStartRequest {
  homeDir: string;
  mode: 'browser_oauth' | 'device_code' | 'api_key';
  apiKey?: string;
}

export interface SignInStartResult {
  started: boolean;
  mode: SignInStartRequest['mode'];
  commandHint: string;
  verificationUrl?: string;
  userCode?: string;
  note: string;
}

export interface RateLimitSnapshot {
  provider: ProviderId;
  accountId: string;
  windows: RateLimitWindow[];
  checkedAt: number;
  source: 'live_cli' | 'local_unlimited' | 'estimated';
}

export interface DriverTurnRequest {
  accountId: string;
  homeDir: string;
  model: string;
  systemPrompt?: string;
  userPrompt: string;
  apiKey?: string;
  baseUrl?: string;
}

export interface DriverTurnResult {
  text: string;
  provider: ProviderId;
  model: string;
  latencyMs: number;
}

export interface ProviderDriver {
  readonly id: ProviderId;
  readonly displayName: string;
  readonly binaryName: string;
  readonly protocol: string;
  detectBinary: () => Promise<DriverDetectionResult>;
  startSignIn: (req: SignInStartRequest) => Promise<SignInStartResult>;
  pollRateLimits: (accountId: string, homeDir: string) => Promise<RateLimitSnapshot>;
  runTurn: (req: DriverTurnRequest) => Promise<DriverTurnResult>;
  streamStructuredJson: <T>(req: DriverTurnRequest) => Promise<T>;
}
