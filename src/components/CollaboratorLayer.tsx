import type { PeerPresence } from '../multiplayer/roomSync';
import type { CameraState } from '../types/oasis';

interface WorldCollaboratorCursorsProps {
  peers: PeerPresence[];
  committedScale: number;
}

/**
 * Renders smooth collaborator world-space cursors with name + active-LOD pills
 * inside the counter-scaled SpatialCanvas world layer.
 */
export function WorldCollaboratorCursors({
  peers,
  committedScale,
}: WorldCollaboratorCursorsProps) {
  if (peers.length === 0) return null;

  return (
    <>
      {peers.map((peer) => (
        <div
          key={peer.userId}
          style={{
            left: `${peer.cursor.x * committedScale}px`,
            top: `${peer.cursor.y * committedScale}px`,
          }}
          className="pointer-events-none absolute z-35 transition-[left,top] duration-200 ease-out"
        >
          {/* Crisp pointer arrow SVG */}
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            className="-translate-x-0.5 -translate-y-0.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
          >
            <path
              d="M2 1.5L15 7.5L9.2 9.4L7.2 15.2L2 1.5Z"
              fill={peer.color}
              stroke="#060709"
              strokeWidth="1.2"
            />
          </svg>
          <div
            style={{ backgroundColor: peer.color }}
            className="ml-3 -mt-1 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold text-black shadow-lg"
          >
            <span>{peer.name}</span>
            <span className="rounded-full bg-black/25 px-1.5 py-0.2 font-mono-tabular text-[9px] text-black">
              {peer.currentLod}
            </span>
          </div>
        </div>
      ))}
    </>
  );
}

interface OffscreenCollaboratorRadarPipsProps {
  peers: PeerPresence[];
  camera: CameraState;
  viewport: { width: number; height: number };
  onTeleportToPeer: (peer: PeerPresence) => void;
}

/**
 * Renders off-screen collaborator avatar radar pips clamped along viewport edges.
 * Clicking a pip smoothly teleports the local camera to that collaborator.
 */
export function OffscreenCollaboratorRadarPips({
  peers,
  camera,
  viewport,
  onTeleportToPeer,
}: OffscreenCollaboratorRadarPipsProps) {
  const margin = 48;

  const offscreenPeers = peers
    .map((peer) => {
      const sx = peer.cursor.x * camera.scale + camera.x;
      const sy = peer.cursor.y * camera.scale + camera.y;
      const isOffscreen =
        sx < margin ||
        sx > viewport.width - margin ||
        sy < margin ||
        sy > viewport.height - margin;
      return {
        peer,
        isOffscreen,
        clampedX: Math.max(58, Math.min(viewport.width - 58, sx)),
        clampedY: Math.max(76, Math.min(viewport.height - 96, sy)),
      };
    })
    .filter((entry) => entry.isOffscreen);

  if (offscreenPeers.length === 0) return null;

  return (
    <>
      {offscreenPeers.map(({ peer, clampedX, clampedY }) => (
        <button
          key={`radar-${peer.userId}`}
          type="button"
          title={`Teleport to ${peer.name} (${peer.currentLod})`}
          onClick={(e) => {
            e.stopPropagation();
            onTeleportToPeer(peer);
          }}
          style={{
            left: `${clampedX}px`,
            top: `${clampedY}px`,
            borderColor: peer.color,
          }}
          className="fixed z-30 -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 rounded-full bg-black/80 px-2.5 py-1 text-[10.5px] font-semibold text-white border-2 backdrop-blur-xl shadow-lg hover:scale-105 transition cursor-pointer"
        >
          <span
            style={{ backgroundColor: peer.color }}
            className="flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-black"
          >
            {peer.name[0]}
          </span>
          <span>{peer.name}</span>
          <span className="font-mono-tabular text-[9.5px] text-zinc-400">{peer.currentLod}</span>
        </button>
      ))}
    </>
  );
}
