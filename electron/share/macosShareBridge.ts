import { app, clipboard, Menu, nativeImage, Tray, type BrowserWindow } from 'electron';
import { parseOasisShareUrl } from '../../src/services/shareUrlParser';

export interface MacOsShareBridgeHandle {
  tray: Tray | null;
  dispose: () => void;
}

/**
 * Registers the `oasis://` desktop protocol handler (`oasis://share?url=...&text=...&channel=...`)
 * and a lightweight macOS Menu-Bar Tray Quick-Share item that forwards clipboard content
 * directly into the renderer's `omnichannelShareService`.
 */
export function registerMacOsShareBridge(
  getMainWindow: () => BrowserWindow | null,
): MacOsShareBridgeHandle {
  try {
    app.setAsDefaultProtocolClient('oasis');
  } catch {
    // Non-fatal in unpackaged dev mode
  }

  const forwardShare = (payload: {
    url?: string;
    text?: string;
    channel?: string;
    sender?: string;
  }) => {
    const win = getMainWindow();
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    win.webContents.send('oasis:share:incoming', payload);
  };

  app.on('open-url', (event, rawUrl) => {
    event.preventDefault();
    const parsed = parseOasisShareUrl(rawUrl);
    if (parsed.valid) {
      forwardShare({
        url: parsed.url,
        text: parsed.text,
        channel: parsed.channel,
        sender: parsed.sender,
      });
    }
  });

  // Lightweight menu-bar Tray with 1-click "Quick-Share Clipboard to Oasis"
  let tray: Tray | null = null;
  try {
    const icon = nativeImage.createEmpty();
    tray = new Tray(icon);
    tray.setTitle('O');
    tray.setToolTip('Oasis — Quick-Share to 4D Mosaic');
    const menu = Menu.buildFromTemplate([
      {
        label: 'Quick-Share Clipboard to Oasis',
        click: async () => {
          const text = (await Promise.resolve(clipboard.readText())).trim();
          if (!text) return;
          const isUrl = /^https?:\/\//i.test(text);
          forwardShare({
            url: isUrl ? text : undefined,
            text: isUrl ? undefined : text,
            channel: 'group:trip-general',
            sender: 'Clipboard Quick-Share',
          });
        },
      },
      { type: 'separator' },
      {
        label: 'Show Oasis Window',
        click: () => {
          const win = getMainWindow();
          if (win && !win.isDestroyed()) win.show();
        },
      },
    ]);
    tray.setContextMenu(menu);
  } catch {
    tray = null;
  }

  return {
    tray,
    dispose: () => {
      tray?.destroy();
      tray = null;
    },
  };
}
