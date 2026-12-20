import { useEffect } from 'react';
import { Clapperboard, Eye, EyeOff, Pause, Play, Subtitles, X } from 'lucide-react';
import { commandBus } from '../core/commandBus';
import {
  DIRECTOR_ACTS,
  DIRECTOR_DURATION_SEC,
  resolveActForTime,
  useDirectorStore,
} from '../demo/directorChoreographer';

function formatClock(sec: number): string {
  const whole = Math.floor(sec);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * `Cmd+Shift+D` 120-Second Cohesive Narrative Showcase Director Mode Bar.
 * - `Cmd+Shift+D` / `Ctrl+Shift+D`: Launch or toggle the 2-minute 6-Act showcase.
 * - `Cmd+Shift+H` / `Ctrl+Shift+H`: Clean Capture Chrome (hides bar completely during recording).
 */
export function DirectorHudBar() {
  const active = useDirectorStore((s) => s.active);
  const playing = useDirectorStore((s) => s.playing);
  const elapsedSec = useDirectorStore((s) => s.elapsedSec);
  const currentAct = useDirectorStore((s) => s.currentAct);
  const cleanChromeHidden = useDirectorStore((s) => s.cleanChromeHidden);
  const showCaptions = useDirectorStore((s) => s.showCaptions);

  const toggleShowcase = useDirectorStore((s) => s.toggleShowcase);
  const stopShowcase = useDirectorStore((s) => s.stopShowcase);
  const setPlaying = useDirectorStore((s) => s.setPlaying);
  const toggleCleanChrome = useDirectorStore((s) => s.toggleCleanChrome);
  const setShowCaptions = useDirectorStore((s) => s.setShowCaptions);
  const jumpToAct = useDirectorStore((s) => s.jumpToAct);
  const tickSecond = useDirectorStore((s) => s.tickSecond);
  const cancelOnHumanBargeIn = useDirectorStore((s) => s.cancelOnHumanBargeIn);

  // Global Cmd+Shift+D & Cmd+Shift+H hotkeys + Electron Demo Menu bridge
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        toggleShowcase();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
        if (useDirectorStore.getState().active) {
          e.preventDefault();
          toggleCleanChrome();
        }
        return;
      }
      if (e.key === 'Escape' && useDirectorStore.getState().playing) {
        cancelOnHumanBargeIn();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    const unsubDesktop = window.oasisDesktop?.director?.onToggleShowcase?.(() => {
      toggleShowcase();
    });
    const unsubCommand = commandBus.onCommand((entry) => {
      if (
        entry.source === 'human' &&
        (entry.type === 'CAMERA_DIRECT' || entry.type === 'CANCEL_AUTOMATION') &&
        useDirectorStore.getState().playing
      ) {
        cancelOnHumanBargeIn();
      }
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsubDesktop?.();
      unsubCommand();
    };
  }, [cancelOnHumanBargeIn, toggleCleanChrome, toggleShowcase]);

  // 1Hz smooth showcase clock
  useEffect(() => {
    if (!active || !playing) return;
    const id = window.setInterval(() => {
      void tickSecond(1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [active, playing, tickSecond]);

  if (!active || cleanChromeHidden) return null;

  const actDef = resolveActForTime(elapsedSec);

  return (
    <div
      data-testid="director-hud-bar"
      className="fixed bottom-4 left-1/2 z-[65] -translate-x-1/2 flex flex-col items-center gap-2 w-[min(920px,96vw)] pointer-events-none"
    >
      {/* Optional Voiceover Teleprompter Caption Strip */}
      {showCaptions && (
        <div
          data-testid="director-caption-strip"
          className="pointer-events-auto max-w-2xl rounded-2xl bg-black/82 border border-amber-400/35 px-4 py-2 text-center text-xs text-zinc-100 shadow-2xl backdrop-blur-xl"
        >
          <span className="font-bold text-amber-300 mr-1.5">{actDef.title}:</span>
          {actDef.voiceoverCaption}
        </div>
      )}

      {/* Main Director Scrubbing & Act Control Bar */}
      <div className="pointer-events-auto oasis-glass flex flex-wrap items-center justify-between gap-2 w-full rounded-2xl border border-amber-400/45 bg-[#07090f]/94 px-3.5 py-2 text-[11px] shadow-[0_24px_80px_rgba(0,0,0,0.9)]">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-2.5 py-0.5 font-bold text-black text-[10px]">
            <Clapperboard className="h-3 w-3" /> Director Mode
          </span>
          <button
            type="button"
            data-testid="director-play-pause-btn"
            onClick={() => setPlaying(!playing)}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/12 hover:bg-amber-400 hover:text-black text-white transition cursor-pointer"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <span className="font-mono-tabular text-xs font-semibold text-amber-300">
            {formatClock(elapsedSec)} / {formatClock(DIRECTOR_DURATION_SEC)}
          </span>
        </div>

        {/* 6-Act Jump Buttons */}
        <div className="flex flex-wrap items-center gap-1">
          {DIRECTOR_ACTS.map((act) => (
            <button
              key={act.id}
              type="button"
              data-testid={`director-act-${act.actNumber}-btn`}
              onClick={() => void jumpToAct(act.actNumber)}
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                currentAct === act.actNumber
                  ? 'bg-amber-400 text-black'
                  : 'bg-white/8 text-zinc-300 hover:bg-white/18 hover:text-white'
              }`}
            >
              Act {act.actNumber}
            </button>
          ))}
        </div>

        {/* Clean Chrome & Caption Toggles */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            title="Toggle voiceover teleprompter captions"
            onClick={() => setShowCaptions(!showCaptions)}
            className={`rounded-lg px-2 py-1 text-[10px] font-medium cursor-pointer ${
              showCaptions ? 'bg-white/15 text-amber-200' : 'bg-white/5 text-zinc-400'
            }`}
          >
            <Subtitles className="inline h-3 w-3 mr-1" />
            Captions
          </button>
          <button
            type="button"
            data-testid="director-clean-chrome-btn"
            title="Hide Director Bar while recording (Cmd+Shift+H)"
            onClick={toggleCleanChrome}
            className="rounded-lg bg-white/10 hover:bg-white/20 px-2 py-1 text-[10px] font-medium text-zinc-200 cursor-pointer"
          >
            {cleanChromeHidden ? <Eye className="inline h-3 w-3 mr-1" /> : <EyeOff className="inline h-3 w-3 mr-1" />}
            Clean Chrome (⌘⇧H)
          </button>
          <button
            type="button"
            aria-label="Exit Director Mode"
            onClick={stopShowcase}
            className="rounded-full bg-white/10 hover:bg-rose-500/80 p-1 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
