import { create } from 'zustand';
import { commandBus } from '../core/commandBus';
import { executeOmniComposerInput, GRID_CONTEXT_ID } from '../intelligence/composerIntentRouter';
import { makeDmChannelId, useMessengerStore } from '../multiplayer/messengerSync';
import { postCardCommentBridged } from '../services/cardChatBridge';
import {
  ingestOmnichannelShare,
  SAMPLE_AI_CHAT_ITINERARY,
  SAMPLE_MAUI_REEL_SHARE,
} from '../services/omnichannelShareService';
import { useScoutBotStore } from '../services/scoutBotService';
import { useOasisStore } from '../store/oasisStore';
import { useWorkspaceStore } from '../store/workspaceStore';

export interface DirectorActDefinition {
  actNumber: 1 | 2 | 3 | 4 | 5 | 6;
  id: string;
  title: string;
  startSec: number;
  endSec: number;
  voiceoverCaption: string;
}

export const DIRECTOR_DURATION_SEC = 120;

export const DIRECTOR_ACTS: DirectorActDefinition[] = [
  {
    actNumber: 1,
    id: 'act-1-omnichannel',
    title: 'Act 1 · Omnichannel Reel & AI-Chat Share',
    startSec: 0,
    endSec: 18,
    voiceoverCaption:
      'Maya drops a Maui coastal video reel and a 4-spot AI-chat list into #trip-general — Tier X (gem2/jev) fans all venues onto the 4D mosaic.',
  },
  {
    actNumber: 2,
    id: 'act-2-halo-elimination',
    title: 'Act 2 · 3×3 Halo Search & Scoped Elimination',
    startSec: 18,
    endSec: 40,
    voiceoverCaption:
      'Location-first search loads ~300 Maui options across a 3×3 halo. Bare dismissal keeps zero profile drift; teaching [Too crowded / wrong vibe] refines live salience.',
  },
  {
    actNumber: 3,
    id: 'act-3-scout-mvc-compare',
    title: 'Act 3 · Scout Workbot & MVC Three-Ring Compare',
    startSec: 40,
    endSec: 62,
    voiceoverCaption:
      'Scout Workbot audits hidden resort fees at ~1.8k tok/min while Abound Reserve unlocks Sun–Thu Club Point split-stays inside the 2-card Compare Matrix.',
  },
  {
    actNumber: 4,
    id: 'act-4-bot-dm-sync',
    title: 'Act 4 · Private @oasis DM & Multi-Origin Sync',
    startSec: 62,
    endSec: 82,
    voiceoverCaption:
      'Alex privately DMs @oasis ("under $240/nt") — Shuttle Diplomacy enforces an anonymous room comfort cap with zero identity leak while syncing LAX, ORD & JFK flights.',
  },
  {
    actNumber: 5,
    id: 'act-5-ontrip-storm',
    title: 'Act 5 · On-Trip Vector Map, Offline QR & Kona Storm',
    startSec: 82,
    endSec: 104,
    voiceoverCaption:
      'ViewTransition morphs into On-Trip Live Route Map with offline cached QR passes, then triggers a Kona Storm Alert with Tier Z Audible A vs. B recovery plans.',
  },
  {
    actNumber: 6,
    id: 'act-6-mission-control-close',
    title: 'Act 6 · Advisor Pro Mission Control & Analytics',
    startSec: 104,
    endSec: 120,
    voiceoverCaption:
      'Advisor Pro Mission Control spotlights 14 active trips with Supervised Autopilot, Backstage ↔ Frontstage privacy, and >90% DOM token savings.',
  },
];

export function resolveActForTime(elapsedSec: number): DirectorActDefinition {
  const clamped = Math.max(0, Math.min(DIRECTOR_DURATION_SEC, elapsedSec));
  for (let i = DIRECTOR_ACTS.length - 1; i >= 0; i -= 1) {
    if (clamped >= DIRECTOR_ACTS[i].startSec) return DIRECTOR_ACTS[i];
  }
  return DIRECTOR_ACTS[0];
}

/**
 * Executes the choreographed state transitions for a given Act (1..6).
 * Safe in both live browser sessions and Vitest unit tests.
 */
export async function executeDirectorAct(actNumber: 1 | 2 | 3 | 4 | 5 | 6): Promise<void> {
  const oasis = useOasisStore.getState();
  const messenger = useMessengerStore.getState();
  const scout = useScoutBotStore.getState();

  // Clear interfering overlays between acts
  oasis.setAnalyticsModalOpen(false);
  oasis.closeCompareOverlay();
  oasis.setFocusedItem(null);
  useWorkspaceStore.getState().setArchetypeConsoleOpen(false);

  if (actNumber === 1) {
    // Ensure we start on Maui isolated trip grid and showcase omnichannel drop into Omni-Composer
    const trips = useWorkspaceStore.getState().getTripsForActiveUser();
    if (trips[0]) useWorkspaceStore.getState().switchTrip(trips[0].tripId);
    oasis.setViewMode('planning');
    oasis.setAdvisorSubView('closing_room');
    oasis.setOfflineMode(false);
    oasis.clearDisruption();
    scout.setPipOpen(false);
    messenger.setDrawerOpen(true);
    messenger.setActiveChannelId('group:trip-general');

    await ingestOmnichannelShare({
      kind: 'video_reel',
      url: SAMPLE_MAUI_REEL_SHARE.url,
      rawText: SAMPLE_MAUI_REEL_SHARE.caption,
      fileName: 'maui-coastal-reel.mp4',
      senderName: 'Maya',
      targetChannelId: 'group:trip-general',
    });
    await ingestOmnichannelShare({
      kind: 'ai_chat_text',
      rawText: SAMPLE_AI_CHAT_ITINERARY,
      senderName: 'Maya',
      targetChannelId: 'group:trip-general',
    });
    return;
  }

  if (actNumber === 2) {
    messenger.setDrawerOpen(false);
    oasis.setViewMode('planning');
    oasis.setSearchQuery('Maui oceanfront + adventures');
    await oasis.runLocationBatchSearch('Maui oceanfront + adventures');

    // Bare dismissal ([Just this one] -> 0 profile drift) + taught dismissal ([Too crowded / wrong vibe])
    const curItems = useOasisStore.getState().items;
    if (curItems.length >= 6) {
      oasis.eliminateItem(curItems[4].id);
      const rec1 = useOasisStore.getState().eliminationState.activeToastId;
      if (rec1) oasis.applyEliminationReason(rec1, 'just_this_one');

      oasis.eliminateItem(curItems[5].id);
      const rec2 = useOasisStore.getState().eliminationState.activeToastId;
      if (rec2) oasis.applyEliminationReason(rec2, 'too_crowded_wrong_vibe');
    }
    return;
  }

  if (actNumber === 3) {
    oasis.setViewMode('planning');
    scout.setPipOpen(true);
    scout.setPipExpanded(true);
    scout.setPaused(false);
    await scout.verifyShortlistNow(useOasisStore.getState().items.slice(0, 3), oasis.tripDna, false);

    // Activate Marriott Vacation Club — Abound (Reserve) in All Open Market + Member Perks mode
    oasis.upsertPartnerOverlay({
      overlayId: 'partner:mvc_abound',
      memberTier: 'Reserve',
      canvasScope: 'open_market_plus_member',
      pointBuckets: {
        holdingAccount: 1100,
        bankedExpiring: 2400,
        currentUseYear: 7500,
        borrowableNextYear: 4000,
        enrolledWeeksAvailable: 1,
        hotelLoyaltyPoints: 215000,
      },
      useYearEnd: '2026-12-31',
    });
    oasis.toggleEffectiveCostMode(true);

    const cur = useOasisStore.getState().items;
    const mvc = cur.find((i) => i.ring === 1) ?? cur[0];
    const bonvoy = cur.find((i) => i.ring === 2 && i.id !== mvc?.id) ?? cur[1];
    // Run compound Tier X -> Tier Y -> Tier Z Multi-Model DAG delegation via Omni-Composer
    await executeOmniComposerInput({
      input:
        'https://instagram.com/reel/maui-villas and filter Maui villas under $2500 and audit hidden resort fees and compare winner and post to #trip-general',
      targetChannelId: GRID_CONTEXT_ID,
    });
    messenger.setDrawerOpen(false);
    if (mvc && bonvoy) {
      oasis.openCompareOverlay([mvc.id, bonvoy.id]);
    }
    return;
  }

  if (actNumber === 4) {
    oasis.closeCompareOverlay();
    scout.setPipOpen(false);
    const dmId = makeDmChannelId('user-local', 'bot-oasis');
    messenger.setDrawerOpen(true);
    messenger.setActiveChannelId(dmId);
    await messenger.sendMessage({
      channelId: dmId,
      senderId: 'user-local',
      text: 'Need to stay under $240/nt privately please',
    });

    // Bridge a card comment straight into #trip-general + pin synchronized flight anchor
    const cur = useOasisStore.getState().items;
    const anchorItem = cur.find((i) => i.ring === 1) ?? cur[0];
    if (anchorItem) {
      postCardCommentBridged({
        itemId: anchorItem.id,
        text: 'Confirmed 2BR Lock-Off Sun–Thu points split aligns with LAX, ORD & JFK arrival window!',
        authorKind: 'bot',
        authorId: 'bot-oasis',
        authorName: '@oasis',
      });
      oasis.pinToTrip({
        itemId: anchorItem.id,
        title: `${anchorItem.title} (LAX/ORD/JFK <=75m Sync)`,
        vertical: anchorItem.vertical,
        location: anchorItem.location,
        region: anchorItem.region,
        imageUrl: anchorItem.imageUrl,
        tierName: '2BR Lock-Off · Sun–Thu Abound Split',
        adults: 4,
        children: 0,
        checkIn: '2027-03-14',
        checkOut: '2027-03-21',
        refundable: true,
        price: anchorItem.price,
        effectiveCost: anchorItem.effectiveCost,
      });
    }
    return;
  }

  if (actNumber === 5) {
    messenger.setDrawerOpen(false);
    oasis.setTripDockOpen(false);
    oasis.setViewMode('on_trip');
    oasis.setVectorMapMode(true);
    oasis.setOfflineMode(true);
    oasis.triggerDisruption('storm_charter');
    return;
  }

  // Act 6: Advisor Pro Mission Control, Backstage/Frontstage & Analytics Close
  oasis.clearDisruption();
  oasis.setOfflineMode(false);
  oasis.setVectorMapMode(false);
  oasis.setViewMode('advisor_pro');
  oasis.setAdvisorSubView('mission_control');
  oasis.simulatePortfolioIrregularOps();
  oasis.setAdvisorBackstageEnabled(true);
  oasis.setAnalyticsModalOpen(true);
}

interface DirectorStoreState {
  active: boolean;
  playing: boolean;
  elapsedSec: number;
  currentAct: 1 | 2 | 3 | 4 | 5 | 6;
  cleanChromeHidden: boolean;
  showCaptions: boolean;
  completedActNumbers: number[];

  startShowcase: () => void;
  stopShowcase: () => void;
  toggleShowcase: () => void;
  setPlaying: (playing: boolean) => void;
  toggleCleanChrome: () => void;
  setShowCaptions: (show: boolean) => void;
  jumpToAct: (actNumber: 1 | 2 | 3 | 4 | 5 | 6) => Promise<void>;
  tickSecond: (deltaSec?: number) => Promise<void>;
  cancelOnHumanBargeIn: () => void;
}

export const useDirectorStore = create<DirectorStoreState>((set, get) => ({
  active: false,
  playing: false,
  elapsedSec: 0,
  currentAct: 1,
  cleanChromeHidden: false,
  showCaptions: true,
  completedActNumbers: [],

  startShowcase: () => {
    set({
      active: true,
      playing: true,
      elapsedSec: 0,
      currentAct: 1,
      completedActNumbers: [1],
    });
    void executeDirectorAct(1);
  },

  stopShowcase: () => {
    set({ active: false, playing: false, cleanChromeHidden: false });
    useOasisStore.getState().setAnalyticsModalOpen(false);
    useMessengerStore.getState().setDrawerOpen(false);
  },

  toggleShowcase: () => {
    if (get().active) {
      get().stopShowcase();
    } else {
      get().startShowcase();
    }
  },

  setPlaying: (playing) => set({ playing }),

  toggleCleanChrome: () => set((s) => ({ cleanChromeHidden: !s.cleanChromeHidden })),

  setShowCaptions: (showCaptions) => set({ showCaptions }),

  jumpToAct: async (actNumber) => {
    const act = DIRECTOR_ACTS.find((a) => a.actNumber === actNumber) ?? DIRECTOR_ACTS[0];
    set((s) => ({
      active: true,
      elapsedSec: act.startSec,
      currentAct: act.actNumber,
      completedActNumbers: s.completedActNumbers.includes(act.actNumber)
        ? s.completedActNumbers
        : [...s.completedActNumbers, act.actNumber],
    }));
    await executeDirectorAct(act.actNumber);
  },

  tickSecond: async (deltaSec = 1) => {
    const st = get();
    if (!st.active || !st.playing) return;

    const nextSec = Math.min(DIRECTOR_DURATION_SEC, Number((st.elapsedSec + deltaSec).toFixed(2)));
    const nextAct = resolveActForTime(nextSec);
    const actChanged = nextAct.actNumber !== st.currentAct;

    if (nextSec >= DIRECTOR_DURATION_SEC) {
      set({
        elapsedSec: DIRECTOR_DURATION_SEC,
        currentAct: 6,
        playing: false,
      });
      return;
    }

    set((s) => ({
      elapsedSec: nextSec,
      currentAct: nextAct.actNumber,
      completedActNumbers: s.completedActNumbers.includes(nextAct.actNumber)
        ? s.completedActNumbers
        : [...s.completedActNumbers, nextAct.actNumber],
    }));

    if (actChanged) {
      await executeDirectorAct(nextAct.actNumber);
    }
  },

  cancelOnHumanBargeIn: () => {
    if (!get().active) return;
    commandBus.signalHumanInterrupt();
    set({ playing: false });
  },
}));
