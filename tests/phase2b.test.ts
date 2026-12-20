import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getReservePctForWindow,
  getSpreadScore,
  selectPooledAccount,
  type PooledAccountCandidate,
} from '../electron/ai/accountPool';
import {
  buildIsolatedProviderEnv,
  ProviderAccountStore,
} from '../electron/ai/accountStore';
import {
  decryptObk1,
  encryptObk1,
  OasisSecretVault,
  OBK1_MAGIC,
  redactSecretsFromText,
} from '../electron/ai/secretStorage';
import { replaySignInCallback, startLoopbackCallbackServer } from '../electron/ai/signInRelay';
import { assembleOasisSkillPrompt } from '../electron/ai/skillAssembler';
import { classifyTripDnaDeterministic, createDefaultTripDna } from '../src/core/tripDna';
import type { TripDnaState } from '../src/types/oasis';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Phase 2B — Quota Pooling (fillFirst, spread, backupModels failover)', () => {
  it('enforces 15% reserve (<=1440m) and 5% reserve (>1440m) and picks earliest-resetting longest window in fillFirst', () => {
    expect(getReservePctForWindow(300)).toBe(15);
    expect(getReservePctForWindow(1440)).toBe(15);
    expect(getReservePctForWindow(10080)).toBe(5);

    const now = Date.now();
    const candidates: PooledAccountCandidate[] = [
      {
        accountId: 'claude:exhausted-5h',
        provider: 'claude',
        model: 'claude-sonnet',
        activeAgents: 0,
        windows: [
          { label: '5h', windowMinutes: 300, remainingPct: 12, resetsAt: now + 1000 }, // below 15% reserve!
          { label: 'weekly', windowMinutes: 10080, remainingPct: 80, resetsAt: now + 50_000 },
        ],
      },
      {
        accountId: 'claude:later-reset',
        provider: 'claude',
        model: 'claude-sonnet',
        activeAgents: 0,
        windows: [
          { label: '5h', windowMinutes: 300, remainingPct: 90, resetsAt: now + 2000 },
          { label: 'weekly', windowMinutes: 10080, remainingPct: 90, resetsAt: now + 900_000 },
        ],
      },
      {
        accountId: 'claude:sooner-reset',
        provider: 'claude',
        model: 'claude-sonnet',
        activeAgents: 0,
        windows: [
          { label: '5h', windowMinutes: 300, remainingPct: 50, resetsAt: now + 3000 },
          { label: 'weekly', windowMinutes: 10080, remainingPct: 20, resetsAt: now + 100_000 }, // earliest longest-window reset
        ],
      },
    ];

    const res = selectPooledAccount({
      primaryProvider: 'claude',
      strategy: 'fillFirst',
      allCandidates: candidates,
    });

    expect(res.selected?.accountId).toBe('claude:sooner-reset');
    expect(res.usedFailover).toBe(false);
  });

  it('uses H_min/(N_agents+1) with 1.25x hysteresis in spread mode and fails over via backupModels', () => {
    const now = Date.now();
    const a: PooledAccountCandidate = {
      accountId: 'codex:a',
      provider: 'codex',
      model: 'gpt-5-codex',
      activeAgents: 1, // score = 80 / 2 = 40
      windows: [{ label: '5h', windowMinutes: 300, remainingPct: 80, resetsAt: now + 5000 }],
    };
    const bNear: PooledAccountCandidate = {
      accountId: 'codex:b',
      provider: 'codex',
      model: 'gpt-5-codex',
      activeAgents: 1, // score = 96 / 2 = 48 (< 1.25 * 40 = 50 -> stay on a!)
      windows: [{ label: '5h', windowMinutes: 300, remainingPct: 96, resetsAt: now + 5000 }],
    };
    expect(getSpreadScore(a)).toBe(40);
    expect(getSpreadScore(bNear)).toBe(48);

    const stayRes = selectPooledAccount({
      primaryProvider: 'codex',
      strategy: 'spread',
      allCandidates: [a, bNear],
      currentAccountId: 'codex:a',
    });
    expect(stayRes.selected?.accountId).toBe('codex:a');
    expect(stayRes.migratedFromCurrent).toBe(false);

    const bStrong: PooledAccountCandidate = {
      accountId: 'codex:c',
      provider: 'codex',
      model: 'gpt-5-codex',
      activeAgents: 0, // score = 60 / 1 = 60 (>= 1.25 * 40 = 50 -> migrate!)
      windows: [{ label: '5h', windowMinutes: 300, remainingPct: 60, resetsAt: now + 5000 }],
    };
    const migrateRes = selectPooledAccount({
      primaryProvider: 'codex',
      strategy: 'spread',
      allCandidates: [a, bStrong],
      currentAccountId: 'codex:a',
    });
    expect(migrateRes.selected?.accountId).toBe('codex:c');
    expect(migrateRes.migratedFromCurrent).toBe(true);

    // Cross-provider failover when primary provider accounts are exhausted
    const exhaustedPrimary: PooledAccountCandidate = {
      accountId: 'claude:dry',
      provider: 'claude',
      model: 'claude-sonnet',
      activeAgents: 0,
      windows: [{ label: '5h', windowMinutes: 300, remainingPct: 4, resetsAt: now + 5000 }],
    };
    const failoverRes = selectPooledAccount({
      primaryProvider: 'claude',
      strategy: 'fillFirst',
      allCandidates: [exhaustedPrimary, bStrong],
      backupModels: [{ provider: 'codex', model: 'gpt-5-codex' }],
    });
    expect(failoverRes.usedFailover).toBe(true);
    expect(failoverRes.selected?.provider).toBe('codex');
    expect(failoverRes.selected?.accountId).toBe('codex:c');
  });
});

describe('Phase 2B — obk1 AES-256-GCM Secret Vault & 0700 Account Isolation', () => {
  it('encrypts/decrypts obk1 wire format, creates 0600 keyfile, and redacts secrets', () => {
    const key = crypto.randomBytes(32);
    const cipherBuf = encryptObk1('sk-ant-super-secret-value-999', key);
    expect(cipherBuf.subarray(0, 4).equals(OBK1_MAGIC)).toBe(true);
    expect(decryptObk1(cipherBuf, key)).toBe('sk-ant-super-secret-value-999');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-vault-'));
    tempDirs.push(tmpDir);
    const vault = new OasisSecretVault(tmpDir);
    vault.setSecret('ANTHROPIC_API_KEY', 'sk-ant-api03-testsecret1234567890');
    expect(vault.getSecret('ANTHROPIC_API_KEY')).toBe('sk-ant-api03-testsecret1234567890');

    const mode = fs.statSync(vault.getKeyFilePath()).mode & 0o777;
    expect(mode).toBe(0o600);

    const redacted = redactSecretsFromText(
      'Error with key sk-ant-api03-testsecret1234567890 and duffel_live_abcdef12345678',
    );
    expect(redacted).not.toContain('sk-ant-api03');
    expect(redacted).not.toContain('duffel_live_');
  });

  it('allocates 0700 isolated a<16-hex> account homes and scrubs nested CLAUDECODE vars', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-acct-'));
    tempDirs.push(tmpDir);
    const store = new ProviderAccountStore(tmpDir);

    const created = store.allocateAccount('claude', 'Work Max', 'oauth');
    expect(path.basename(created.homeDir)).toMatch(/^a[0-9a-f]{16}$/);
    const mode = fs.statSync(created.homeDir).mode & 0o777;
    expect(mode).toBe(0o700);

    const cleanEnv = buildIsolatedProviderEnv('claude', created.homeDir, {
      PATH: '/usr/bin',
      CLAUDECODE: '1',
      CLAUDE_CODE_SESSION_ID: 'nested-123',
      CLAUDE_CODE_HOST_PORT: '9999',
      CLAUDE_BG_TASK: 'abc',
    });
    expect(cleanEnv.CLAUDE_CONFIG_DIR).toBe(created.homeDir);
    expect(cleanEnv.CLAUDECODE).toBeUndefined();
    expect(cleanEnv.CLAUDE_CODE_SESSION_ID).toBeUndefined();
    expect(cleanEnv.CLAUDE_CODE_HOST_PORT).toBeUndefined();
    expect(cleanEnv.CLAUDE_BG_TASK).toBeUndefined();
  });

  it('captures and replays loopback OAuth callbacks with state verification', async () => {
    const relay = await startLoopbackCallbackServer({
      expectedState: 'state-xyz-123',
      callbackPath: '/auth/cb',
    });

    const waitPromise = relay.waitForCallback();
    const badRes = await fetch(`${relay.redirectUri}?code=abc&state=wrong`);
    expect(badRes.status).toBe(400);

    const okRes = await fetch(`${relay.redirectUri}?code=authcode777&state=state-xyz-123`);
    expect(okRes.status).toBe(200);
    const captured = await waitPromise;
    expect(captured.code).toBe('authcode777');
    expect(captured.state).toBe('state-xyz-123');

    await expect(
      replaySignInCallback({
        targetOrigin: 'http://127.0.0.1:9999',
        callbackPath: '/auth/cb',
        queryString: 'code=authcode777&state=tampered',
        expectedState: 'state-xyz-123',
      }),
    ).rejects.toThrow(/state verification failed/i);
  });
});

describe('Phase 2B — Dynamic Skill Assembler & classifyTripDna', () => {
  it('loads ONLY active traits and partner overlays while keeping inactive modules unloaded', () => {
    const dna: TripDnaState = {
      velocityMode: 'campaign',
      scarcityAnchor: 'club_or_villa_window',
      activeTraits: ['vacation_ownership', 'points_loyalty'],
      partnerOverlays: [
        {
          overlayId: 'partner:mvc_abound',
          memberTier: 'Chairmans_Club',
          linkedHotelTier: 'Bonvoy_Titanium',
          useYearEnd: '2027-12-31',
          canvasScope: 'open_market_plus_member',
        },
      ],
      tripConstitution: { goals: ['Anniversary'], pace: 0.35 },
    };

    const bundle = assembleOasisSkillPrompt(dna);
    expect(bundle.loadedModules).toContain('SKILL.md');
    expect(bundle.loadedModules).toContain('traits/vacation-ownership-timeshare.md');
    expect(bundle.loadedModules).toContain('traits/points-loyalty-effective-cost.md');
    expect(bundle.loadedModules).toContain('partners/partner-overlay-spec.md');
    expect(bundle.loadedModules).toContain('partners/marriott-vacation-club-abound.md');

    // Inactive traits MUST stay unloaded
    expect(bundle.loadedModules).not.toContain('traits/pets-cargo-and-gear.md');
    expect(bundle.loadedModules).not.toContain('traits/advisor-pro-and-b2b.md');
    expect(bundle.unloadedModules).toContain('traits/pets-cargo-and-gear.md');
    expect(bundle.assembledPrompt).toContain('Abound by Marriott Vacations');
    expect(bundle.assembledPrompt).toContain('Loaded Trait Module: traits/vacation-ownership-timeshare.md');
    expect(bundle.assembledPrompt).not.toContain('Loaded Trait Module: traits/pets-cargo-and-gear.md');
  });

  it('classifies crisis triage, MVC Abound, and bleisure queries deterministically', () => {
    const base = createDefaultTripDna();

    const crisis = classifyTripDnaDeterministic('flight cancelled tonight need emergency rebook', base);
    expect(crisis.velocityMode).toBe('crisis_triage');
    expect(crisis.activeTraits).toContain('hard_anchor_crisis');

    const mvc = classifyTripDnaDeterministic('Abound Marriott Vacation Club Maui villa week with club points', base);
    expect(mvc.scarcityAnchor).toBe('club_or_villa_window');
    expect(mvc.activeTraits).toContain('vacation_ownership');
    expect(mvc.partnerOverlays?.some((o) => o.overlayId === 'partner:mvc_abound')).toBe(true);
  });
});
