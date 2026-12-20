import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { resolveSkillsRoot } from '../../electron/ai/skillAssembler';
import {
  assertLod3LiveSupplierAllowed,
  runLiveSupplierDiagnostics,
} from '../../electron/travel/liveSupplierBridge';
import {
  DIRECTOR_ACTS,
  DIRECTOR_DURATION_SEC,
  resolveActForTime,
  useDirectorStore,
} from '../demo/directorChoreographer';
import { useMessengerStore } from '../multiplayer/messengerSync';
import { useScoutBotStore } from '../services/scoutBotService';
import { useOasisStore } from '../store/oasisStore';

describe('Phase 5E: Live Supplier Boundaries, macOS Packaging Config & 120s Showcase Director Mode', () => {
  beforeEach(() => {
    useDirectorStore.getState().stopShowcase();
    useMessengerStore.getState().resetForTesting();
    useScoutBotStore.setState({ pipOpen: false, paused: false, recentFindings: [], findingsByItemId: {} });
    useOasisStore.getState().setViewMode('planning');
    useOasisStore.getState().clearDisruption();
  });

  it('strictly enforces LOD 0-2B zero live Duffel boundary and supports live vs deterministic sandbox diagnostics', async () => {
    expect(assertLod3LiveSupplierAllowed(0).allowed).toBe(false);
    expect(assertLod3LiveSupplierAllowed(1).allowed).toBe(false);
    expect(assertLod3LiveSupplierAllowed(2).allowed).toBe(false);
    expect(assertLod3LiveSupplierAllowed(3).allowed).toBe(true);
    expect(assertLod3LiveSupplierAllowed(4).allowed).toBe(true);

    // Without keys -> deterministic sandbox fallback (zero network fetch)
    const mockFetch = vi.fn();
    const sandboxDiag = await runLiveSupplierDiagnostics({
      getSecret: () => null,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(sandboxDiag.duffel.mode).toBe('sandbox_fallback');
    expect(sandboxDiag.googleMapsGrounding.mode).toBe('sandbox_fallback');
    expect(mockFetch).not.toHaveBeenCalled();

    // With encrypted Duffel + Maps keys -> live smoke check passes cleanly
    const okFetch = vi.fn(async () => ({ ok: true, status: 200 }));
    const liveDiag = await runLiveSupplierDiagnostics({
      getSecret: (k) => (k === 'DUFFEL_ACCESS_TOKEN' ? 'duffel_test_ok' : k === 'GOOGLE_MAPS_API_KEY' ? 'AIzaTest' : null),
      fetchImpl: okFetch as unknown as typeof fetch,
    });
    expect(liveDiag.duffel.mode).toBe('live_connected');
    expect(liveDiag.googleMapsGrounding.mode).toBe('live_connected');
    expect(okFetch).toHaveBeenCalledTimes(1);
  });

  it('progresses cleanly across all 6 Director Mode acts (0s -> 120s) and honors clean-chrome & human barge-in pause', async () => {
    expect(DIRECTOR_ACTS.length).toBe(6);
    expect(DIRECTOR_DURATION_SEC).toBe(120);
    expect(resolveActForTime(0).actNumber).toBe(1);
    expect(resolveActForTime(25).actNumber).toBe(2);
    expect(resolveActForTime(50).actNumber).toBe(3);
    expect(resolveActForTime(70).actNumber).toBe(4);
    expect(resolveActForTime(90).actNumber).toBe(5);
    expect(resolveActForTime(112).actNumber).toBe(6);

    const dir = useDirectorStore.getState();

    // Walk all 6 acts explicitly
    await dir.jumpToAct(1);
    expect(useMessengerStore.getState().drawerOpen).toBe(true);

    await dir.jumpToAct(2);
    expect(useOasisStore.getState().lastSearchHaulCount).toBeGreaterThanOrEqual(240);

    await dir.jumpToAct(3);
    expect(useScoutBotStore.getState().pipOpen).toBe(true);
    expect(useOasisStore.getState().compareOverlayOpen).toBe(true);

    await dir.jumpToAct(4);
    expect(useOasisStore.getState().tripDock.length).toBeGreaterThanOrEqual(1);

    await dir.jumpToAct(5);
    expect(useOasisStore.getState().viewMode).toBe('on_trip');
    expect(useOasisStore.getState().vectorMapMode).toBe(true);
    expect(useOasisStore.getState().activeDisruption?.kind).toBe('storm_charter');

    await dir.jumpToAct(6);
    expect(useOasisStore.getState().viewMode).toBe('advisor_pro');
    expect(useOasisStore.getState().advisorSubView).toBe('mission_control');
    expect(useOasisStore.getState().analyticsModalOpen).toBe(true);

    // Clean Chrome toggle (Cmd+Shift+H) & human barge-in pause (commandBus priority)
    useDirectorStore.getState().setPlaying(true);
    useDirectorStore.getState().toggleCleanChrome();
    expect(useDirectorStore.getState().cleanChromeHidden).toBe(true);

    useDirectorStore.getState().cancelOnHumanBargeIn();
    expect(useDirectorStore.getState().playing).toBe(false);
  });

  it('builds dist-electron/main.mjs with createRequire ESM shim so bundled CJS ws loads without Dynamic require errors, and resolves packaged extraResources skills', () => {
    const repoRoot = process.cwd();
    execFileSync(process.execPath, [path.join(repoRoot, 'scripts/build-electron.mjs')], {
      cwd: repoRoot,
      stdio: 'pipe',
    });

    const mainBundlePath = path.join(repoRoot, 'dist-electron/main.mjs');
    const preloadBundlePath = path.join(repoRoot, 'dist-electron/preload.cjs');
    expect(fs.existsSync(mainBundlePath)).toBe(true);
    expect(fs.existsSync(preloadBundlePath)).toBe(true);

    const mainSrc = fs.readFileSync(mainBundlePath, 'utf8');
    expect(mainSrc).toContain("import { createRequire as __oasisCreateRequire } from 'node:module'");
    expect(mainSrc).toContain('globalThis.require = __oasisCreateRequire(import.meta.url)');

    // Execute an isolated ESM bundle of OasisWsRelayServer (which bundles `ws`) built with the same shim
    // under Node's native ESM loader to prove `Dynamic require of "events"` cannot regress.
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-esm-ws-check-'));
    try {
      const wsBundle = path.join(tmpDir, 'ws-smoke.mjs');
      execFileSync(
        process.execPath,
        [
          '-e',
          `import('esbuild').then(({ build }) => build({
            entryPoints: ['electron/multiplayer/wsRelayServer.ts'],
            outfile: ${JSON.stringify(wsBundle)},
            bundle: true,
            platform: 'node',
            format: 'esm',
            target: 'node22',
            banner: { js: "import { createRequire as __oasisCreateRequire } from 'node:module'; globalThis.require = __oasisCreateRequire(import.meta.url);" },
            external: ['bufferutil', 'utf-8-validate'],
          }))`,
        ],
        { cwd: repoRoot, stdio: 'pipe' },
      );

      const smokeOut = execFileSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `const mod = await import(${JSON.stringify(`file://${wsBundle}`)});
           const relay = new mod.OasisWsRelayServer();
           const info = await relay.start(0);
           await relay.stop();
           console.log('WS_ESM_OK:' + info.port);`,
        ],
        { cwd: repoRoot, encoding: 'utf8' },
      );
      expect(smokeOut).toContain('WS_ESM_OK:');

      // Verify packaged extraResources resolution when cwd has no skills directory
      const fakeResources = path.join(tmpDir, 'Resources');
      const packagedSkills = path.join(fakeResources, 'skills/oasis-trip-orchestrator');
      fs.mkdirSync(packagedSkills, { recursive: true });
      fs.writeFileSync(path.join(packagedSkills, 'SKILL.md'), '# Oasis Packaged Skill');

      const resolved = resolveSkillsRoot(undefined, {
        isPackaged: true,
        resourcesPath: fakeResources,
        cwd: tmpDir,
      });
      expect(resolved).toBe(packagedSkills);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
