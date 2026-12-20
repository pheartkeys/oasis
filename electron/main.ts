import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, Menu, safeStorage } from 'electron';
import { ScoutBotComputer } from './bot/scoutBotComputer';
import { OasisSqliteStore } from './db/sqliteStore';
import { OASIS_MCP_TOOLS, OasisMcpServer } from './mcp/oasisMcpServer';
import { ProviderAccountStore, type ProviderId } from './ai/accountStore';
import { detectAllDrivers } from './ai/drivers';
import { runLiveByosHealthCheck } from './ai/liveHealthCheck';
import { OasisPipelineRouter, type PipelineRole } from './ai/pipelineRouter';
import { OasisSecretVault } from './ai/secretStorage';
import { resolveSkillsRoot } from './ai/skillAssembler';
import type { PoolStrategy } from './ai/accountPool';
import { DuffelV2Adapter } from './travel/duffelAdapter';
import { runLiveSupplierDiagnostics } from './travel/liveSupplierBridge';
import { OasisWsRelayServer } from './multiplayer/wsRelayServer';
import { registerMacOsShareBridge, type MacOsShareBridgeHandle } from './share/macosShareBridge';
import { TRAVEL_CATALOG_BY_ID } from '../src/data/catalog';
import type {
  PersistedTravelerProfile,
  PersistedTripRoomRecord,
  PersistedTripSegmentRecord,
  PersistedTripWorkspaceRecord,
  TripDnaState,
} from '../src/types/oasis';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isMcpStdioMode = process.argv.includes('--mcp-stdio');

let mainWindow: BrowserWindow | null = null;
let sqliteStore: OasisSqliteStore | null = null;
let mcpServer: OasisMcpServer | null = null;
let wsRelayServer: OasisWsRelayServer | null = null;
let shareBridgeHandle: MacOsShareBridgeHandle | null = null;
let mcpUrl = 'http://127.0.0.1:3847';

const pendingMcpCalls = new Map<
  string,
  { resolve: (val: unknown) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
>();

function getSkillsRoot(): string {
  const fallbackSibling = path.resolve(__dirname, '../skills/oasis-trip-orchestrator');
  return resolveSkillsRoot(fs.existsSync(fallbackSibling) ? fallbackSibling : undefined, {
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    cwd: process.cwd(),
  });
}

function listFilesRecursive(root: string, prefix = ''): string[] {
  if (!fs.existsSync(root)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, rel));
    } else if (entry.isFile()) {
      results.push(rel);
    }
  }
  return results.sort();
}

function forwardToolToRenderer(tool: string, args: Record<string, unknown>): Promise<unknown> {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return Promise.resolve({
      ok: false,
      error: 'Renderer window not ready',
      tool,
    });
  }

  const callId = `mcp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingMcpCalls.delete(callId);
      reject(new Error(`MCP tool "${tool}" timed out waiting for renderer`));
    }, 8000);

    pendingMcpCalls.set(callId, { resolve, reject, timer });
    mainWindow!.webContents.send('oasis:mcp:call', { callId, tool, args });
  });
}

function registerIpcHandlers(
  db: OasisSqliteStore,
  accountStore: ProviderAccountStore,
  secretVault: OasisSecretVault,
  pipelineRouter: OasisPipelineRouter,
): void {
  ipcMain.handle('oasis:db:getRoom', (_e, roomId: string) => db.getTripRoom(roomId));
  ipcMain.handle('oasis:db:upsertRoom', (_e, room: PersistedTripRoomRecord) => {
    db.upsertTripRoom(room);
    return { ok: true };
  });
  ipcMain.handle('oasis:db:listSegments', (_e, roomId: string) => db.listTripSegments(roomId));
  ipcMain.handle('oasis:db:upsertSegment', (_e, segment: PersistedTripSegmentRecord) => {
    db.upsertTripSegment(segment);
    return { ok: true };
  });
  ipcMain.handle('oasis:db:deleteSegment', (_e, segmentId: string) => {
    db.deleteTripSegment(segmentId);
    return { ok: true };
  });
  ipcMain.handle('oasis:db:getProfile', (_e, userId: string) => db.getTravelerProfile(userId));
  ipcMain.handle('oasis:db:upsertProfile', (_e, profile: PersistedTravelerProfile) => {
    db.upsertTravelerProfile(profile);
    return { ok: true };
  });

  ipcMain.handle('oasis:skills:listFiles', () => listFilesRecursive(getSkillsRoot()));
  ipcMain.handle('oasis:skills:readFile', (_e, relativePath: string) => {
    const root = getSkillsRoot();
    const target = path.resolve(root, relativePath);
    if (!target.startsWith(root) || !fs.existsSync(target)) return null;
    return fs.readFileSync(target, 'utf8');
  });

  ipcMain.handle('oasis:mcp:getServerInfo', () => ({
    url: mcpUrl,
    tools: OASIS_MCP_TOOLS.map((t) => t.name),
  }));

  ipcMain.handle(
    'oasis:db:appendTelemetry',
    (
      _e,
      event: { id: string; eventType: string; payload: Record<string, unknown>; createdAt: number },
    ) => {
      db.appendTelemetryEvent(event);
      return { ok: true };
    },
  );
  ipcMain.handle('oasis:db:listTelemetry', (_e, limit?: number) =>
    db.listTelemetryEvents(limit ?? 200),
  );
  ipcMain.handle('oasis:db:listWorkspaces', (_e, userId?: string) =>
    db.listTripWorkspaces(userId),
  );
  ipcMain.handle('oasis:db:upsertWorkspace', (_e, ws: PersistedTripWorkspaceRecord) => {
    db.upsertTripWorkspace(ws);
    return { ok: true };
  });
  ipcMain.handle('oasis:db:deleteWorkspace', (_e, tripId: string) => {
    db.deleteTripWorkspace(tripId);
    return { ok: true };
  });

  // Phase 2B BYOS AI Harness IPC channels
  ipcMain.handle('oasis:ai:detectDrivers', () => detectAllDrivers());
  ipcMain.handle('oasis:ai:listAccounts', async () => {
    const accounts = accountStore.listAccounts();
    const pooled = await pipelineRouter.getAllPooledCandidates();
    return {
      poolStrategy: pipelineRouter.getPoolStrategy(),
      routes: pipelineRouter.getRoutes(),
      secretNames: secretVault.listSecretNames(),
      accounts: accounts.map((acc) => ({
        ...acc,
        windows: pooled.find((p) => p.accountId === acc.accountId)?.windows ?? [],
      })),
    };
  });
  ipcMain.handle(
    'oasis:ai:addAccount',
    (_e, req: { provider: ProviderId; label: string; authMode?: 'oauth' | 'device_code' | 'api_key' | 'local' }) => {
      const created = accountStore.allocateAccount(req.provider, req.label, req.authMode ?? 'oauth');
      db.upsertProviderAccount({
        accountId: created.accountId,
        provider: created.provider,
        label: created.label,
        homeDir: created.homeDir,
        authMode: created.authMode,
        poolStrategy: pipelineRouter.getPoolStrategy(),
        rateLimits: {},
        updatedAt: Date.now(),
      });
      return created;
    },
  );
  ipcMain.handle('oasis:ai:setApiKey', (_e, req: { keyName: string; plaintext: string }) => {
    secretVault.setSecret(req.keyName, req.plaintext);
    return { ok: true, keyName: req.keyName };
  });
  ipcMain.handle('oasis:ai:setPoolStrategy', (_e, strategy: PoolStrategy) => {
    pipelineRouter.setPoolStrategy(strategy);
    return { ok: true, strategy };
  });
  ipcMain.handle(
    'oasis:ai:setRoleRoute',
    (_e, req: { role: PipelineRole; provider: ProviderId; model: string }) => {
      pipelineRouter.setRoleRoute(req.role, req.provider, req.model);
      return { ok: true, routes: pipelineRouter.getRoutes() };
    },
  );
  ipcMain.handle('oasis:ai:assembleSkill', (_e, tripDna: TripDnaState) =>
    pipelineRouter.assembleSkill(tripDna),
  );
  ipcMain.handle('oasis:ai:classifyTripDna', (_e, query: string, currentDna: TripDnaState) =>
    pipelineRouter.classifyTripDna(query, currentDna),
  );

  // Phase 2C Two-Tier Live Offer Gateway (Duffel API v2 + Sandbox fallback)
  const duffelAdapter = new DuffelV2Adapter(() => secretVault.getSecret('DUFFEL_ACCESS_TOKEN'));
  ipcMain.handle('oasis:travel:hydrateLiveOffer', (_e, itemId: string) => {
    const item = TRAVEL_CATALOG_BY_ID[itemId];
    if (!item) return null;
    return duffelAdapter.hydrateOffer(item);
  });

  // Phase 5C Sandboxed Scout Workbot Read-Only Browser
  const scoutComputer = new ScoutBotComputer(app.getPath('userData'));
  ipcMain.handle('oasis:scout:fetchReadOnly', (_e, url: string) =>
    scoutComputer.fetchPageReadOnly(url),
  );

  // Phase 5E Live BYOS & Supplier Diagnostics
  ipcMain.handle('oasis:diagnostics:runLiveHealthCheck', async () => {
    const [byos, suppliers] = await Promise.all([
      runLiveByosHealthCheck(),
      runLiveSupplierDiagnostics({
        getSecret: (k) => secretVault.getSecret(k),
      }),
    ]);
    return { byos, suppliers };
  });

  ipcMain.on(
    'oasis:mcp:result',
    (_e, payload: { callId: string; ok: boolean; result?: unknown; error?: string }) => {
      const pending = pendingMcpCalls.get(payload.callId);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingMcpCalls.delete(payload.callId);
      if (payload.ok) {
        pending.resolve(payload.result);
      } else {
        pending.reject(new Error(payload.error ?? 'MCP tool call rejected'));
      }
    },
  );
}

function createWindow(): void {
  const preloadPath = path.resolve(__dirname, 'preload.cjs');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 680,
    backgroundColor: '#060709',
    vibrancy: process.platform === 'darwin' ? 'under-window' : undefined,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 14 } : undefined,
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  });

  // Native macOS Application Menu including Demo -> Launch 2-Minute Narrative Showcase (Cmd+Shift+D)
  if (process.platform === 'darwin') {
    const appMenu = Menu.buildFromTemplate([
      {
        label: 'Oasis',
        submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'quit' }],
      },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      {
        label: 'Share',
        submenu: [
          {
            label: 'Share Sample Maui AI-Chat List',
            click: () => {
              mainWindow?.webContents.send('oasis:share:incoming', {
                text: '1. Hotel Wailea — Maui\n2. Mama Fish House — Paia, Maui',
                channel: 'group:trip-general',
                sender: 'macOS Share Menu',
              });
            },
          },
        ],
      },
      {
        label: 'Demo',
        submenu: [
          {
            label: 'Launch 2-Minute Narrative Showcase',
            accelerator: 'CmdOrCtrl+Shift+D',
            click: () => {
              mainWindow?.webContents.send('oasis:director:toggle');
            },
          },
        ],
      },
    ]);
    Menu.setApplicationMenu(appMenu);
  }

  mainWindow.webContents.on('did-finish-load', () => {
    if (process.env.OASIS_SMOKE_TEST === '1') {
      console.log('[OASIS_SMOKE] renderer_did_finish_load');
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(
      `[Oasis] Renderer failed to load (${errorCode}): ${errorDescription} [${validatedURL}]`,
    );
  });

  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.resolve(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  const userDataDir = app.getPath('userData');
  const dbPath = path.join(userDataDir, 'oasis-v1.sqlite');
  sqliteStore = new OasisSqliteStore(dbPath);
  const skillsRoot = getSkillsRoot();
  if (process.env.OASIS_SMOKE_TEST === '1') {
    console.log(`[OASIS_SMOKE] sqlite_ready=${dbPath}`);
    console.log(`[OASIS_SMOKE] skills_root=${skillsRoot} exists=${fs.existsSync(path.join(skillsRoot, 'SKILL.md'))}`);
  }
  const accountStore = new ProviderAccountStore(userDataDir);
  const secretVault = new OasisSecretVault(userDataDir, safeStorage);
  const pipelineRouter = new OasisPipelineRouter(accountStore, secretVault, skillsRoot);
  registerIpcHandlers(sqliteStore, accountStore, secretVault, pipelineRouter);

  mcpServer = new OasisMcpServer((tool, args) => forwardToolToRenderer(tool, args));
  if (isMcpStdioMode) {
    mcpServer.startStdio();
  } else {
    const info = await mcpServer.startHttp(3847);
    mcpUrl = info.url;
    wsRelayServer = new OasisWsRelayServer();
    await wsRelayServer.start(3848);
    createWindow();
    shareBridgeHandle = registerMacOsShareBridge(() => mainWindow);
  }

  app.on('activate', () => {
    if (!isMcpStdioMode && BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', async () => {
  shareBridgeHandle?.dispose();
  if (wsRelayServer) await wsRelayServer.stop();
  if (mcpServer) await mcpServer.stop();
  if (sqliteStore) sqliteStore.close();
});
