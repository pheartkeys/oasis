import { useEffect, useState } from 'react';
import { Film, Image, Share2 } from 'lucide-react';
import { useMessengerStore } from '../multiplayer/messengerSync';
import { ingestOmnichannelShare } from '../services/omnichannelShareService';

/**
 * Global Window Drag-and-Drop + Cmd+V / Ctrl+V + Electron `oasis://` Deep-Link Share Receiver.
 * Drops images, videos, URLs, or pasted AI-chat lists straight into Tier X fan-out.
 */
export function ShareDropOverlay() {
  const [draggingOver, setDraggingOver] = useState(false);

  useEffect(() => {
    let dragCounter = 0;

    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragCounter += 1;
      setDraggingOver(true);
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) setDraggingOver(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragCounter = 0;
      setDraggingOver(false);

      const channelId = useMessengerStore.getState().activeChannelId;
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length > 0) {
        for (const file of files.slice(0, 3)) {
          const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name);
          void ingestOmnichannelShare({
            kind: isVideo ? 'video_reel' : 'image_screenshot',
            fileName: file.name,
            file,
            senderName: 'You',
            targetChannelId: channelId,
          });
        }
        return;
      }

      const droppedText = e.dataTransfer?.getData('text/plain')?.trim();
      if (droppedText) {
        const isUrl = /^https?:\/\//i.test(droppedText);
        void ingestOmnichannelShare({
          kind: isUrl ? 'url_link' : 'ai_chat_text',
          url: isUrl ? droppedText : undefined,
          rawText: isUrl ? undefined : droppedText,
          senderName: 'You',
          targetChannelId: channelId,
        });
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const channelId = useMessengerStore.getState().activeChannelId;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length > 0) {
        const f = files[0];
        const isVideo = f.type.startsWith('video/');
        void ingestOmnichannelShare({
          kind: isVideo ? 'video_reel' : 'image_screenshot',
          fileName: f.name || 'pasted-media.png',
          file: f,
          senderName: 'You',
          targetChannelId: channelId,
        });
        return;
      }
      const text = e.clipboardData?.getData('text/plain')?.trim();
      if (text && text.length >= 12) {
        const isUrl = /^https?:\/\//i.test(text);
        void ingestOmnichannelShare({
          kind: isUrl ? 'url_link' : 'ai_chat_text',
          url: isUrl ? text : undefined,
          rawText: isUrl ? undefined : text,
          senderName: 'You',
          targetChannelId: channelId,
        });
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onPaste);

    const unsubIncoming = window.oasisDesktop?.share?.onIncomingShare?.((payload) => {
      void ingestOmnichannelShare({
        kind: payload.url ? 'url_link' : 'ai_chat_text',
        url: payload.url,
        rawText: payload.text,
        senderName: payload.sender ?? 'oasis:// Share',
        targetChannelId: payload.channel ?? 'group:trip-general',
      });
    });

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onPaste);
      unsubIncoming?.();
    };
  }, []);

  if (!draggingOver) return null;

  return (
    <div
      data-testid="share-drop-overlay"
      className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-xl"
    >
      <div className="oasis-glass flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-amber-400/75 px-10 py-8 text-center shadow-[0_0_80px_rgba(245,158,11,0.3)]">
        <div className="flex items-center gap-3 text-amber-300">
          <Image className="h-7 w-7" />
          <Film className="h-7 w-7" />
          <Share2 className="h-7 w-7" />
        </div>
        <div className="text-base font-bold text-white">
          Drop Images, Video Reels, URLs, or AI-Chat Lists Into Oasis
        </div>
        <div className="text-xs text-zinc-300">
          Tier X (gem2/jev) samples up to 4 keyframes &amp; fans all venues onto your 4D mosaic
        </div>
      </div>
    </div>
  );
}
