import { commandBus } from '../core/commandBus';
import { parse4DSearchIntent } from '../core/intentParser';
import { analyticsService } from '../services/analyticsService';
import { useMessengerStore } from '../multiplayer/messengerSync';
import {
  postCardCommentBridged,
  pullCardFromChatToGrid,
  sendCardToChatChannel,
} from '../services/cardChatBridge';
import { ingestOmnichannelShare, SAMPLE_AI_CHAT_ITINERARY } from '../services/omnichannelShareService';
import { useScoutBotStore } from '../services/scoutBotService';
import { useOasisStore } from '../store/oasisStore';

export type ReflexActionType =
  | 'ZOOM_IN'
  | 'ZOOM_OUT'
  | 'PAN_LEFT'
  | 'PAN_RIGHT'
  | 'PAN_UP'
  | 'PAN_DOWN'
  | 'RESET_VIEW'
  | 'EFFECTIVE_COST_ON'
  | 'EFFECTIVE_COST_OFF'
  | 'OPEN_TRIP_DOCK'
  | 'CLOSE_TRIP_DOCK'
  | 'SPOTLIGHT_MODE'
  | 'REFLOW_MODE'
  | 'SWITCH_ON_TRIP'
  | 'SWITCH_TO_MAP'
  | 'SWITCH_TO_MOSAIC'
  | 'SWITCH_PLANNING'
  | 'SWITCH_ADVISOR'
  | 'STOP_AGENT'
  | 'COMPARE_TOP_TWO'
  | 'COMPARE_SELECTED'
  | 'EXIT_COMPARE'
  | 'GRID_CAP'
  | 'NOW_LOCKED'
  | 'APPLY_AUDIBLE_A'
  | 'APPLY_AUDIBLE_B'
  | 'MISSION_CONTROL'
  | 'CLIENT_FRONTSTAGE'
  | 'ADVISOR_BACKSTAGE'
  | 'OPEN_SCOUT_BOT'
  | 'PAUSE_SCOUT_BOT'
  | 'OPEN_CHAT'
  | 'DM_OASIS'
  | 'SHARE_CLIPBOARD'
  | 'SEND_CARD_TO_CHAT'
  | 'PULL_CARD_TO_GRID'
  | 'COMMENT_ON_CARD';

export interface ReflexMatch {
  matched: boolean;
  action?: ReflexActionType;
  latencyMs: number;
}

const REFLEX_RULES: Array<{ pattern: RegExp; action: ReflexActionType }> = [
  { pattern: /^(?:stop|halt|cancel|freeze|pause)$/i, action: 'STOP_AGENT' },
  { pattern: /\b(zoom\s+in|closer|magnify)\b/i, action: 'ZOOM_IN' },
  { pattern: /\b(zoom\s+out|step\s+back|farther|further)\b/i, action: 'ZOOM_OUT' },
  { pattern: /\b(pan\s+left|move\s+left|go\s+left|cheaper)\b/i, action: 'PAN_LEFT' },
  { pattern: /\b(pan\s+right|move\s+right|go\s+right)\b/i, action: 'PAN_RIGHT' },
  { pattern: /\b(pan\s+up|move\s+up|go\s+up)\b/i, action: 'PAN_UP' },
  { pattern: /\b(pan\s+down|move\s+down|go\s+down)\b/i, action: 'PAN_DOWN' },
  { pattern: /\b(reset\s+view|center\s+view|home\s+view|reset\s+camera)\b/i, action: 'RESET_VIEW' },
  { pattern: /\b(switch\s+to\s+effective\s+cost|effective\s+cost|net\s+cost|show\s+points)\b/i, action: 'EFFECTIVE_COST_ON' },
  { pattern: /\b(raw\s+price|list\s+price|disable\s+effective\s+cost)\b/i, action: 'EFFECTIVE_COST_OFF' },
  { pattern: /\b(open\s+trip\s+dock|show\s+trip\s+dock|my\s+trip|open\s+dock)\b/i, action: 'OPEN_TRIP_DOCK' },
  { pattern: /\b(close\s+trip\s+dock|hide\s+trip\s+dock)\b/i, action: 'CLOSE_TRIP_DOCK' },
  { pattern: /\b(spotlight\s+mode|switch\s+to\s+spotlight)\b/i, action: 'SPOTLIGHT_MODE' },
  { pattern: /\b(reflow\s+mode|switch\s+to\s+reflow)\b/i, action: 'REFLOW_MODE' },
  { pattern: /\b(switch\s+to\s+map|live\s+route\s+map|open\s+map)\b/i, action: 'SWITCH_TO_MAP' },
  { pattern: /\b(switch\s+to\s+mosaic|timeline\s+mosaic|back\s+to\s+mosaic)\b/i, action: 'SWITCH_TO_MOSAIC' },
  { pattern: /\b(on[\s-]trip\s+mode|on\s+trip)\b/i, action: 'SWITCH_ON_TRIP' },
  { pattern: /\b(compare\s+top\s+(?:two|2))\b/i, action: 'COMPARE_TOP_TWO' },
  { pattern: /\b(compare\s+selected|compare\s+tray|launch\s+compare)\b/i, action: 'COMPARE_SELECTED' },
  { pattern: /\b(exit\s+compare|close\s+compare|leave\s+compare)\b/i, action: 'EXIT_COMPARE' },
  { pattern: /\b(now[\s-]locked|lock\s+now)\b/i, action: 'NOW_LOCKED' },
  { pattern: /\b(apply\s+audible\s+a|audible\s+a)\b/i, action: 'APPLY_AUDIBLE_A' },
  { pattern: /\b(apply\s+audible\s+b|audible\s+b)\b/i, action: 'APPLY_AUDIBLE_B' },
  { pattern: /\b(grid\s+cap|four\s+to\s+six\s+grid|4\s*[-–]\s*6\s+grid)\b/i, action: 'GRID_CAP' },
  { pattern: /\b(open\s+scout\s+bot|show\s+scout\s+bot|scout\s+monitor)\b/i, action: 'OPEN_SCOUT_BOT' },
  { pattern: /\b(pause\s+scout\s+bot|stop\s+scout\s+bot)\b/i, action: 'PAUSE_SCOUT_BOT' },
  { pattern: /\b(open\s+chat|show\s+chat|spatial\s+messenger)\b/i, action: 'OPEN_CHAT' },
  { pattern: /\b(dm\s+oasis|whisper\s+oasis|private\s+oasis)\b/i, action: 'DM_OASIS' },
  { pattern: /\b(share\s+clipboard|paste\s+clipboard|drop\s+clipboard)\b/i, action: 'SHARE_CLIPBOARD' },
  { pattern: /\b(send\s+card\s+to\s+chat|drop\s+(?:focused\s+)?card\s+in\s+(?:group\s+)?chat|share\s+card\s+to\s+chat)\b/i, action: 'SEND_CARD_TO_CHAT' },
  { pattern: /\b(move\s+chat\s+card\s+to\s+grid|pull\s+card\s+from\s+chat|bring\s+chat\s+card\s+to\s+grid)\b/i, action: 'PULL_CARD_TO_GRID' },
  { pattern: /^comment\s+on\s+this\s+card\b/i, action: 'COMMENT_ON_CARD' },
  { pattern: /\b(mission\s+control|duty\s+of\s+care)\b/i, action: 'MISSION_CONTROL' },
  { pattern: /\b(client\s+frontstage|frontstage\s+preview|frontstage\s+mode)\b/i, action: 'CLIENT_FRONTSTAGE' },
  { pattern: /\b(advisor\s+backstage|backstage\s+hud|backstage\s+on)\b/i, action: 'ADVISOR_BACKSTAGE' },
  { pattern: /\b(planning\s+mode)\b/i, action: 'SWITCH_PLANNING' },
  { pattern: /\b(advisor\s+mode|advisor\s+pro)\b/i, action: 'SWITCH_ADVISOR' },
];

/**
 * Pure <50ms zero-model reflex matcher for high-frequency spatial navigation commands.
 * Zero LLM latency, zero quota burn.
 */
export function matchReflexCommand(utterance: string): ReflexMatch {
  const t0 = performance.now();
  const clean = utterance.trim();
  for (const rule of REFLEX_RULES) {
    if (rule.pattern.test(clean)) {
      return {
        matched: true,
        action: rule.action,
        latencyMs: Number((performance.now() - t0).toFixed(2)),
      };
    }
  }
  return {
    matched: false,
    latencyMs: Number((performance.now() - t0).toFixed(2)),
  };
}

/**
 * Executes a matched reflex command via the PriorityCommandBus ('voice' lane),
 * or routes non-reflex natural utterances straight to the 4D search parser.
 */
export function dispatchVoiceUtterance(utterance: string): ReflexMatch {
  const clean = utterance.trim();
  if (!clean) return { matched: false, latencyMs: 0 };

  const match = matchReflexCommand(clean);
  const store = useOasisStore.getState();

  if (!match.matched || !match.action) {
    // Route non-reflex utterance to 4D natural-language search parser
    commandBus.dispatch('voice', 'SEARCH', () => {
      store.setSearchQuery(clean);
      const intent = parse4DSearchIntent(clean);
      store.applyParsedIntent(intent);
      if (intent.spatialBounds.suggestedYAxis) {
        store.setYAxis(intent.spatialBounds.suggestedYAxis);
      }
      store.pushNotification({
        title: '4D Voice Search Executed',
        body: `"${clean}" (${intent.chips.length} spatial/filter rules applied)`,
        channel: 'voice',
      });
    });
    return match;
  }

  const cur = store.camera;
  const vw = store.viewport.width;
  const vh = store.viewport.height;
  const panStep = 380;

  const zoomBy = (factor: number) => {
    const cap = store.maxGridScale;
    const nextScale = Math.max(0.4, Math.min(cap, cur.scale * factor));
    const cx = vw / 2;
    const cy = vh / 2;
    const wx = (cx - cur.x) / cur.scale;
    const wy = (cy - cur.y) / cur.scale;
    store.requestCameraGlide({
      x: cx - wx * nextScale,
      y: cy - wy * nextScale,
      scale: nextScale,
      source: 'voice',
      durationMs: 300,
    });
  };

  const getTopVisiblePair = (): string[] => {
    const viewMinX = -cur.x / Math.max(0.01, cur.scale);
    const viewMinY = -cur.y / Math.max(0.01, cur.scale);
    const viewMaxX = (vw - cur.x) / Math.max(0.01, cur.scale);
    const viewMaxY = (vh - cur.y) / Math.max(0.01, cur.scale);
    const visible = Object.values(store.layout.rectsById)
      .filter(
        (r) =>
          r.x + r.width >= viewMinX &&
          r.x <= viewMaxX &&
          r.y + r.height >= viewMinY &&
          r.y <= viewMaxY,
      )
      .sort((a, b) => a.rank - b.rank);
    const pool = visible.length >= 2 ? visible : Object.values(store.layout.rectsById).sort((a, b) => a.rank - b.rank);
    return pool.slice(0, 2).map((r) => r.id);
  };

  switch (match.action) {
    case 'STOP_AGENT':
      commandBus.signalHumanInterrupt();
      store.clearGuideCallouts();
      break;
    case 'ZOOM_IN':
      zoomBy(1.35);
      break;
    case 'ZOOM_OUT':
      if (store.focusedItemId && store.focusedLod === 4) {
        store.setFocusedItem(store.focusedItemId, 3);
      } else if (store.focusedItemId || store.compareOverlayOpen) {
        store.setFocusedItem(null);
        store.closeCompareOverlay();
        zoomBy(store.maxGridScale / Math.max(0.01, cur.scale));
      } else {
        zoomBy(0.7);
      }
      break;
    case 'COMPARE_TOP_TWO':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        const pair = getTopVisiblePair();
        if (pair.length >= 2) store.openCompareOverlay(pair);
      });
      break;
    case 'COMPARE_SELECTED':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        const ids = store.compareTrayIds.length >= 2 ? store.compareTrayIds : getTopVisiblePair();
        if (ids.length >= 2) store.openCompareOverlay(ids);
      });
      break;
    case 'EXIT_COMPARE':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        store.closeCompareOverlay();
        const cap = store.maxGridScale;
        const cx = vw / 2;
        const cy = vh / 2;
        const wx = (cx - cur.x) / cur.scale;
        const wy = (cy - cur.y) / cur.scale;
        store.requestCameraGlide({
          x: cx - wx * cap,
          y: cy - wy * cap,
          scale: cap,
          source: 'voice',
          durationMs: 280,
        });
      });
      break;
    case 'NOW_LOCKED':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        store.setViewMode('on_trip');
        store.setNowLockedMode(!store.nowLockedMode);
      });
      break;
    case 'APPLY_AUDIBLE_A':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        store.applyAudiblePlan('audible_a', { callerSource: 'voice' });
      });
      break;
    case 'APPLY_AUDIBLE_B':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        store.applyAudiblePlan('audible_b', { callerSource: 'voice' });
      });
      break;
    case 'GRID_CAP':
      commandBus.dispatch('voice', 'CAMERA_GLIDE', () => {
        store.setFocusedItem(null);
        store.closeCompareOverlay();
        const cap = store.maxGridScale;
        const cx = vw / 2;
        const cy = vh / 2;
        const wx = (cx - cur.x) / cur.scale;
        const wy = (cy - cur.y) / cur.scale;
        store.requestCameraGlide({
          x: cx - wx * cap,
          y: cy - wy * cap,
          scale: cap,
          source: 'voice',
          durationMs: 320,
        });
      });
      break;
    case 'PAN_LEFT':
      store.requestCameraGlide({
        x: cur.x + panStep,
        y: cur.y,
        scale: cur.scale,
        source: 'voice',
        durationMs: 320,
      });
      break;
    case 'PAN_RIGHT':
      store.requestCameraGlide({
        x: cur.x - panStep,
        y: cur.y,
        scale: cur.scale,
        source: 'voice',
        durationMs: 320,
      });
      break;
    case 'PAN_UP':
      store.requestCameraGlide({
        x: cur.x,
        y: cur.y + panStep,
        scale: cur.scale,
        source: 'voice',
        durationMs: 320,
      });
      break;
    case 'PAN_DOWN':
      store.requestCameraGlide({
        x: cur.x,
        y: cur.y - panStep,
        scale: cur.scale,
        source: 'voice',
        durationMs: 320,
      });
      break;
    case 'RESET_VIEW': {
      const hero =
        store.layout.rectsById['hero-alaskan-glacier-cruise'] ??
        store.layout.tiles[0]?.items[0];
      const scale = 0.92;
      const cx = hero ? hero.x + hero.width / 2 : store.layout.worldWidth / 2;
      const cy = hero ? hero.y + hero.height / 2 : store.layout.worldHeight / 2;
      store.setFocusedItem(null);
      store.requestCameraGlide({
        x: vw / 2 - cx * scale,
        y: vh / 2 - cy * scale,
        scale,
        source: 'voice',
        durationMs: 420,
      });
      break;
    }
    case 'EFFECTIVE_COST_ON':
      commandBus.dispatch('voice', 'SET_AXES', () => store.toggleEffectiveCostMode(true));
      break;
    case 'EFFECTIVE_COST_OFF':
      commandBus.dispatch('voice', 'SET_AXES', () => store.toggleEffectiveCostMode(false));
      break;
    case 'OPEN_TRIP_DOCK':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => store.setTripDockOpen(true));
      break;
    case 'CLOSE_TRIP_DOCK':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => store.setTripDockOpen(false));
      break;
    case 'SPOTLIGHT_MODE':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => store.setSearchMode('spotlight'));
      break;
    case 'REFLOW_MODE':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => store.setSearchMode('reflow'));
      break;
    case 'SWITCH_ON_TRIP':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => store.setViewMode('on_trip'));
      break;
    case 'SWITCH_TO_MAP':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        store.setViewMode('on_trip');
        store.setVectorMapMode(true);
      });
      break;
    case 'SWITCH_TO_MOSAIC':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        store.setVectorMapMode(false);
      });
      break;
    case 'SWITCH_PLANNING':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => store.setViewMode('planning'));
      break;
    case 'SWITCH_ADVISOR':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => store.setViewMode('advisor_pro'));
      break;
    case 'MISSION_CONTROL':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        store.setViewMode('advisor_pro');
        store.setAdvisorSubView('mission_control');
      });
      break;
    case 'CLIENT_FRONTSTAGE':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        store.setViewMode('advisor_pro');
        store.setAdvisorBackstageEnabled(false);
      });
      break;
    case 'ADVISOR_BACKSTAGE':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        store.setViewMode('advisor_pro');
        store.setAdvisorBackstageEnabled(true);
      });
      break;
    case 'OPEN_SCOUT_BOT':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        useScoutBotStore.getState().setPipOpen(true);
        useScoutBotStore.getState().setPipExpanded(true);
      });
      break;
    case 'PAUSE_SCOUT_BOT':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        useScoutBotStore.getState().setPaused(true);
      });
      break;
    case 'OPEN_CHAT':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        useMessengerStore.getState().setDrawerOpen(true);
      });
      break;
    case 'DM_OASIS':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        useMessengerStore.getState().openDmWithBot('bot-oasis');
      });
      break;
    case 'SHARE_CLIPBOARD':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        void ingestOmnichannelShare({
          kind: 'ai_chat_text',
          rawText: SAMPLE_AI_CHAT_ITINERARY,
          senderName: 'Voice Share',
          targetChannelId: useMessengerStore.getState().activeChannelId,
        });
      });
      break;
    case 'SEND_CARD_TO_CHAT':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        sendCardToChatChannel({
          channelId: 'group:trip-general',
        });
      });
      break;
    case 'PULL_CARD_TO_GRID':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        pullCardFromChatToGrid({});
      });
      break;
    case 'COMMENT_ON_CARD':
      commandBus.dispatch('voice', 'UI_TOGGLE', () => {
        const body = clean.replace(/^comment\s+on\s+this\s+card[:,\s-]*/i, '').trim() || 'Voice note pinned from grid';
        const targetId = store.focusedItemId ?? store.hoveredItemId ?? store.items[0]?.id;
        if (targetId) {
          postCardCommentBridged({
            itemId: targetId,
            text: body,
            authorKind: 'human',
          });
        }
      });
      break;
  }

  store.pushNotification({
    title: `Reflex Voice (${match.latencyMs}ms)`,
    body: `${match.action.replace(/_/g, ' ')} — "${clean}"`,
    channel: 'voice',
  });

  analyticsService.recordModelRouted({
    tier: 'tier_0_reflex_zero',
    objective: 'reflex_voice',
    modelId: 'local-reflex-grammar',
    ttftMs: match.latencyMs,
    contextTokens: 0,
  });

  return match;
}

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

class VoiceSessionController {
  private recognition: SpeechRecognitionLike | null = null;
  private active = false;

  public isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as Record<string, unknown>;
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }

  public start(continuous = true): boolean {
    const store = useOasisStore.getState();
    if (!this.isSupported()) {
      store.setVoiceState(true, 'Listening (simulated — type or click quick voice commands)');
      this.active = true;
      return false;
    }

    const w = window as unknown as Record<string, new () => SpeechRecognitionLike>;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    const rec = new Ctor();
    rec.continuous = continuous;
    rec.interimResults = true;
    rec.lang = 'en-US';

    rec.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      if (!last) return;
      const transcript = last[0].transcript.trim();
      useOasisStore.getState().setVoiceState(true, transcript);
      if (last.isFinal) {
        dispatchVoiceUtterance(transcript);
      }
    };

    rec.onerror = () => {
      this.active = false;
      useOasisStore.getState().setVoiceState(false, '');
    };

    rec.onend = () => {
      if (this.active && continuous) {
        try {
          rec.start();
          return;
        } catch {
          // ignore restart error
        }
      }
      this.active = false;
      useOasisStore.getState().setVoiceState(false);
    };

    this.recognition = rec;
    this.active = true;
    store.setVoiceState(true, 'Listening for reflex or 4D query...');
    try {
      rec.start();
    } catch {
      // Browser may block if already running
    }
    return true;
  }

  public stop(): void {
    this.active = false;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    useOasisStore.getState().setVoiceState(false, '');
  }

  public toggle(continuous = true): void {
    if (this.active || useOasisStore.getState().voiceListening) {
      this.stop();
    } else {
      this.start(continuous);
    }
  }
}

export const voiceController = new VoiceSessionController();

/**
 * 250ms Speculative Transcript Stabilizer:
 * Pre-warms cached search metadata silently on partial transcripts without thrashing the
 * visual layout, committing a single animated treemap reflow once speech stabilizes.
 */
export class SpeculativeTranscriptStabilizer {
  private readonly stabilizeMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private latestPartial = '';
  private prewarmedQueries: string[] = [];
  private readonly onPrewarm: (partial: string) => void;
  private readonly onCommit: (finalTranscript: string) => void;

  constructor(
    onPrewarm: (partial: string) => void,
    onCommit: (finalTranscript: string) => void,
    stabilizeMs = 250,
  ) {
    this.onPrewarm = onPrewarm;
    this.onCommit = onCommit;
    this.stabilizeMs = stabilizeMs;
  }

  public pushPartial(transcript: string): void {
    const clean = transcript.trim();
    if (!clean) return;
    this.latestPartial = clean;
    this.prewarmedQueries.push(clean);
    this.onPrewarm(clean);

    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.onCommit(this.latestPartial);
    }, this.stabilizeMs);
  }

  public getPrewarmedCount(): number {
    return this.prewarmedQueries.length;
  }

  public cancel(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

/**
 * Loads `/vadWorklet.js` inside a dedicated Lane 3 AudioWorklet to detect speech
 * barge-in off the 60-120fps main thread and preempt lower-priority AI/MCP glides.
 */
export async function attachLane3VadWorklet(): Promise<() => void> {
  if (
    typeof window === 'undefined' ||
    typeof AudioContext === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    return () => {};
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioContext();
    const workletUrl = new URL('./vadWorklet.js', window.location.href).href;
    await ctx.audioWorklet.addModule(workletUrl);
    const source = ctx.createMediaStreamSource(stream);
    const vadNode = new AudioWorkletNode(ctx, 'oasis-vad-processor');
    vadNode.port.onmessage = (ev: MessageEvent<{ type: string; rms: number }>) => {
      if (ev.data?.type === 'speech_start') {
        commandBus.dispatch('voice', 'CANCEL_AUTOMATION', () => {
          useOasisStore.getState().clearPendingGlide();
        });
      }
    };
    source.connect(vadNode);

    return () => {
      vadNode.disconnect();
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => {});
    };
  } catch {
    return () => {};
  }
}
