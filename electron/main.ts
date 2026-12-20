import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain } from 'electron';
import { OasisSqliteStore } from './db/sqliteStore';
import { OASIS_MCP_TOOLS, OasisMcpServer } from './mcp/oasisMcpServer';
import type {
  PersistedTravelerProfile,
  PersistedTripRoomRecord,
  PersistedTripSegmentRecord,
} from '../src/types/oasis';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isMcpStdioMode = process.argv.includes('--mcp-stdio');

let mainWindow: BrowserWindow | null = null;
let sqliteStore: OasisSqliteStore | null = null;
let mcpServer: OasisMcpServer | null = null;
let mcpUrl = 'http://127.0.0.1:3847';

const pendingMcpCalls = new Map<
  string,
  { resolve: (val: unknown) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
>();

function getSkillsRoot(): string {
  const cwdCandidate = path.resolve(process.cwd(), 'skills/oasis-trip-orchestrator');
  if (fs.existsSync(cwdCandidate)) return cwdCandidate;
  return path.resolve(__dirname, '../skills/oasis-trip-orchestrator');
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

function registerIpcHandlers(db: OasisSqliteStore): void {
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
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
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
  const dbPath = path.join(app.getPath('userData'), 'oasis-v1.sqlite');
  sqliteStore = new OasisSqliteStore(dbPath);
  registerIpcHandlers(sqliteStore);

  mcpServer = new OasisMcpServer((tool, args) => forwardToolToRenderer(tool, args));
  if (isMcpStdioMode) {
    mcpServer.startStdio();
  } else {
    const info = await mcpServer.startHttp(3847);
    mcpUrl = info.url;
    createWindow();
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
  if (mcpServer) await mcpServer.stop();
  if (sqliteStore) sqliteStore.close();
});
