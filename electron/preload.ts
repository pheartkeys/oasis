import { contextBridge, ipcRenderer } from 'electron';
import type {
  OasisDesktopBridge,
  PersistedTravelerProfile,
  PersistedTripRoomRecord,
  PersistedTripSegmentRecord,
  PersistedTripWorkspaceRecord,
  TripDnaState,
} from '../src/types/oasis';

const desktopBridge: OasisDesktopBridge = {
  isDesktop: true,
  platform: process.platform,
  db: {
    getRoom: (roomId: string) => ipcRenderer.invoke('oasis:db:getRoom', roomId),
    upsertRoom: (room: PersistedTripRoomRecord) => ipcRenderer.invoke('oasis:db:upsertRoom', room),
    listSegments: (roomId: string) => ipcRenderer.invoke('oasis:db:listSegments', roomId),
    upsertSegment: (segment: PersistedTripSegmentRecord) =>
      ipcRenderer.invoke('oasis:db:upsertSegment', segment),
    deleteSegment: (segmentId: string) => ipcRenderer.invoke('oasis:db:deleteSegment', segmentId),
    getProfile: (userId: string) => ipcRenderer.invoke('oasis:db:getProfile', userId),
    upsertProfile: (profile: PersistedTravelerProfile) =>
      ipcRenderer.invoke('oasis:db:upsertProfile', profile),
    appendTelemetry: (event) => ipcRenderer.invoke('oasis:db:appendTelemetry', event),
    listTelemetry: (limit?: number) => ipcRenderer.invoke('oasis:db:listTelemetry', limit),
    listWorkspaces: (userId?: string) => ipcRenderer.invoke('oasis:db:listWorkspaces', userId),
    upsertWorkspace: (ws: PersistedTripWorkspaceRecord) =>
      ipcRenderer.invoke('oasis:db:upsertWorkspace', ws),
    deleteWorkspace: (tripId: string) => ipcRenderer.invoke('oasis:db:deleteWorkspace', tripId),
  },
  skills: {
    listFiles: () => ipcRenderer.invoke('oasis:skills:listFiles'),
    readFile: (relativePath: string) => ipcRenderer.invoke('oasis:skills:readFile', relativePath),
  },
  mcp: {
    getServerInfo: () => ipcRenderer.invoke('oasis:mcp:getServerInfo'),
    onToolCall: (handler) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: { callId: string; tool: string; args: Record<string, unknown> },
      ) => handler(payload);
      ipcRenderer.on('oasis:mcp:call', listener);
      return () => {
        ipcRenderer.removeListener('oasis:mcp:call', listener);
      };
    },
    sendToolResult: (payload) => {
      ipcRenderer.send('oasis:mcp:result', payload);
    },
  },
  ai: {
    detectDrivers: () => ipcRenderer.invoke('oasis:ai:detectDrivers'),
    listAccounts: () => ipcRenderer.invoke('oasis:ai:listAccounts'),
    addAccount: (req: unknown) => ipcRenderer.invoke('oasis:ai:addAccount', req),
    setApiKey: (req: unknown) => ipcRenderer.invoke('oasis:ai:setApiKey', req),
    setPoolStrategy: (req: unknown) => ipcRenderer.invoke('oasis:ai:setPoolStrategy', req),
    setRoleRoute: (req: unknown) => ipcRenderer.invoke('oasis:ai:setRoleRoute', req),
    assembleSkill: (tripDna: TripDnaState) =>
      ipcRenderer.invoke('oasis:ai:assembleSkill', tripDna),
    classifyTripDna: (query: string, currentDna: TripDnaState) =>
      ipcRenderer.invoke('oasis:ai:classifyTripDna', query, currentDna),
    hydrateLiveOffer: (itemId: string) =>
      ipcRenderer.invoke('oasis:travel:hydrateLiveOffer', itemId),
  },
  scout: {
    fetchReadOnly: (url: string) => ipcRenderer.invoke('oasis:scout:fetchReadOnly', url),
  },
  share: {
    onIncomingShare: (handler) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: { url?: string; text?: string; channel?: string; sender?: string },
      ) => handler(payload);
      ipcRenderer.on('oasis:share:incoming', listener);
      return () => {
        ipcRenderer.removeListener('oasis:share:incoming', listener);
      };
    },
  },
  diagnostics: {
    runLiveHealthCheck: () => ipcRenderer.invoke('oasis:diagnostics:runLiveHealthCheck'),
  },
  director: {
    onToggleShowcase: (handler) => {
      const listener = () => handler();
      ipcRenderer.on('oasis:director:toggle', listener);
      return () => {
        ipcRenderer.removeListener('oasis:director:toggle', listener);
      };
    },
  },
};

contextBridge.exposeInMainWorld('oasisDesktop', desktopBridge);
