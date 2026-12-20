import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type ProviderId = 'claude' | 'codex' | 'antigravity' | 'grok' | 'local_http';

export const MAX_ACCOUNTS_PER_PROVIDER = 100;

export const PROVIDER_ENV_HOME_VARS: Record<Exclude<ProviderId, 'local_http'>, string> = {
  claude: 'CLAUDE_CONFIG_DIR',
  codex: 'CODEX_HOME',
  antigravity: 'GEMINI_HOME',
  grok: 'GROK_HOME',
};

export interface IsolatedAccountConfig {
  accountId: string;
  provider: ProviderId;
  label: string;
  isDefault: boolean;
  homeDir: string;
  authMode: 'oauth' | 'device_code' | 'api_key' | 'local';
  createdAt: number;
}

const NESTED_CLAUDE_ENV_PREFIXES = [
  'CLAUDE_CODE_SESSION_',
  'CLAUDE_CODE_HOST_',
  'CLAUDE_BG_',
];

/**
 * Scrubs inherited nested-session environment variables (such as CLAUDECODE,
 * CLAUDE_CODE_SESSION_*, CLAUDE_CODE_HOST_*, CLAUDE_BG_*) and injects the
 * isolated provider home directory variable for the selected account.
 */
export function buildIsolatedProviderEnv(
  provider: ProviderId,
  homeDir: string,
  baseEnv: NodeJS.ProcessEnv = process.env,
  extraEnv: Record<string, string> = {},
): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = {};

  for (const [k, v] of Object.entries(baseEnv)) {
    if (v === undefined) continue;
    if (k === 'CLAUDECODE') continue;
    if (NESTED_CLAUDE_ENV_PREFIXES.some((prefix) => k.startsWith(prefix))) continue;
    clean[k] = v;
  }

  if (provider !== 'local_http') {
    const homeVar = PROVIDER_ENV_HOME_VARS[provider];
    clean[homeVar] = homeDir;
  }

  for (const [k, v] of Object.entries(extraEnv)) {
    clean[k] = v;
  }

  return clean;
}

export function getDefaultCliHomeDir(provider: ProviderId): string {
  const home = os.homedir();
  switch (provider) {
    case 'claude':
      return path.join(home, '.claude');
    case 'codex':
      return path.join(home, '.codex');
    case 'antigravity':
      return path.join(home, '.gemini');
    case 'grok':
      return path.join(home, '.grok');
    case 'local_http':
      return path.join(home, '.ollama');
  }
}

export class ProviderAccountStore {
  private readonly accountsRoot: string;
  private readonly manifestPath: string;
  private accounts: IsolatedAccountConfig[] = [];

  constructor(userDataDir: string) {
    this.accountsRoot = path.join(userDataDir, 'provider-accounts');
    this.manifestPath = path.join(userDataDir, 'provider-accounts-manifest.json');
    fs.mkdirSync(this.accountsRoot, { recursive: true, mode: 0o700 });
    try {
      fs.chmodSync(this.accountsRoot, 0o700);
    } catch {
      // Windows ignore
    }
    this.load();
  }

  private load(): void {
    if (fs.existsSync(this.manifestPath)) {
      try {
        this.accounts = JSON.parse(fs.readFileSync(this.manifestPath, 'utf8')) as IsolatedAccountConfig[];
        return;
      } catch {
        this.accounts = [];
      }
    }

    // Seed "default" accounts mapped to each user's standard CLI config home
    const providers: ProviderId[] = ['claude', 'codex', 'antigravity', 'grok', 'local_http'];
    this.accounts = providers.map((provider) => ({
      accountId: `${provider}:default`,
      provider,
      label: provider === 'local_http' ? 'Local Ollama / LM Studio' : 'Default CLI Profile',
      isDefault: true,
      homeDir: getDefaultCliHomeDir(provider),
      authMode: provider === 'local_http' ? 'local' : 'oauth',
      createdAt: Date.now(),
    }));
    this.save();
  }

  private save(): void {
    fs.writeFileSync(this.manifestPath, JSON.stringify(this.accounts, null, 2), { mode: 0o600 });
  }

  public listAccounts(provider?: ProviderId): IsolatedAccountConfig[] {
    if (!provider) return [...this.accounts];
    return this.accounts.filter((a) => a.provider === provider);
  }

  /**
   * Allocates a new isolated `0700` directory under `<userData>/provider-accounts/a<16-hex>`
   * enforcing the 100-accounts-per-provider limit.
   */
  public allocateAccount(
    provider: ProviderId,
    label: string,
    authMode: IsolatedAccountConfig['authMode'] = 'oauth',
  ): IsolatedAccountConfig {
    const existingCount = this.accounts.filter((a) => a.provider === provider).length;
    if (existingCount >= MAX_ACCOUNTS_PER_PROVIDER) {
      throw new Error(
        `Maximum of ${MAX_ACCOUNTS_PER_PROVIDER} accounts reached for provider "${provider}"`,
      );
    }

    const dirName = `a${crypto.randomBytes(8).toString('hex')}`;
    const homeDir = path.join(this.accountsRoot, dirName);
    fs.mkdirSync(homeDir, { recursive: true, mode: 0o700 });
    try {
      fs.chmodSync(homeDir, 0o700);
    } catch {
      // Windows ignore
    }

    const account: IsolatedAccountConfig = {
      accountId: `${provider}:${dirName}`,
      provider,
      label: label.trim() || `${provider} account #${existingCount + 1}`,
      isDefault: false,
      homeDir,
      authMode,
      createdAt: Date.now(),
    };

    this.accounts.push(account);
    this.save();
    return account;
  }

  public removeAccount(accountId: string): boolean {
    const target = this.accounts.find((a) => a.accountId === accountId);
    if (!target || target.isDefault) return false;
    this.accounts = this.accounts.filter((a) => a.accountId !== accountId);
    this.save();
    if (target.homeDir.startsWith(this.accountsRoot) && fs.existsSync(target.homeDir)) {
      fs.rmSync(target.homeDir, { recursive: true, force: true });
    }
    return true;
  }
}
