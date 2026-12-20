import { URL } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';

/**
 * Loopback / LAN WebSocket relay for Electron desktop windows & browser tabs
 * sharing the same Oasis multiplayer room code.
 */
export class OasisWsRelayServer {
  private wss: WebSocketServer | null = null;
  private rooms = new Map<string, Set<WebSocket>>();
  private port = 0;

  public async start(preferredPort = 3848): Promise<{ url: string; port: number }> {
    if (this.wss) {
      return { url: `ws://127.0.0.1:${this.port}`, port: this.port };
    }

    const wss = new WebSocketServer({ host: '127.0.0.1', port: preferredPort });
    await new Promise<void>((resolve) => {
      wss.once('listening', () => resolve());
      wss.once('error', () => {
        // Fallback to ephemeral port if 3848 is busy
        const fallback = new WebSocketServer({ host: '127.0.0.1', port: 0 });
        fallback.once('listening', () => {
          this.wss = fallback;
          resolve();
        });
      });
    });

    if (!this.wss) this.wss = wss;
    const addr = this.wss.address();
    this.port = typeof addr === 'object' && addr ? addr.port : preferredPort;

    this.wss.on('connection', (socket, req) => {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      const room = reqUrl.searchParams.get('room') ?? 'room-default';

      let peers = this.rooms.get(room);
      if (!peers) {
        peers = new Set();
        this.rooms.set(room, peers);
      }
      peers.add(socket);

      socket.on('message', (data, isBinary) => {
        const roomPeers = this.rooms.get(room);
        if (!roomPeers) return;
        for (const peer of roomPeers) {
          if (peer !== socket && peer.readyState === peer.OPEN) {
            peer.send(data, { binary: isBinary });
          }
        }
      });

      socket.on('close', () => {
        const roomPeers = this.rooms.get(room);
        if (!roomPeers) return;
        roomPeers.delete(socket);
        if (roomPeers.size === 0) this.rooms.delete(room);
      });
    });

    return { url: `ws://127.0.0.1:${this.port}`, port: this.port };
  }

  public async stop(): Promise<void> {
    if (!this.wss) return;
    await new Promise<void>((resolve) => this.wss!.close(() => resolve()));
    this.rooms.clear();
    this.wss = null;
  }
}
