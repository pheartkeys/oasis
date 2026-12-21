import { useEffect } from 'react';
import { A11yMirror } from './components/A11yMirror';
import { AdvisorLedgerModal } from './components/AdvisorLedgerModal';
import { AdvisorWorkspaceDrawer } from './components/AdvisorWorkspaceDrawer';
import { AnalyticsInspectorModal } from './components/AnalyticsInspectorModal';
import { ArchetypeConsoleDrawer } from './components/archetypes/ArchetypeConsoleDrawer';
import { ConciergeCommsDrawer } from './components/ConciergeCommsDrawer';
import { DirectorHudBar } from './components/DirectorHudBar';
import { EliminationToast } from './components/EliminationToast';
import { GroupMediatorModal } from './components/GroupMediatorModal';
import { LoyaltyWalletModal } from './components/LoyaltyWalletModal';
import { OmniComposer } from './components/OmniComposer';
import { ProviderHubModal } from './components/ProviderHubModal';
import { ScoutBotPipMonitor } from './components/ScoutBotPipMonitor';
import { ShareDropOverlay } from './components/ShareDropOverlay';
import { SpatialCanvas } from './components/SpatialCanvas';
import { SpatialHud } from './components/SpatialHud';
import { Tier3ApprovalModal } from './components/Tier3ApprovalModal';
import { TripDock } from './components/TripDock';
import { installMcpBridge } from './core/mcpBridge';
import { useSpatialShortcuts } from './hooks/useSpatialShortcuts';
import { useTreemapWorker } from './hooks/useTreemapWorker';
import { useMultiplayerStore } from './store/multiplayerStore';
import { useOasisStore } from './store/oasisStore';

export function App() {
  useTreemapWorker();
  useSpatialShortcuts();
  const hydrateCanonicalState = useOasisStore((s) => s.hydrateCanonicalState);
  const initRoomSync = useMultiplayerStore((s) => s.initRoomSync);
  const mediatorOpen = useMultiplayerStore((s) => s.mediatorOpen);
  const setMediatorOpen = useMultiplayerStore((s) => s.setMediatorOpen);
  const privateSubmissions = useMultiplayerStore((s) => s.privateSubmissions);
  const addPrivateSubmission = useMultiplayerStore((s) => s.addPrivateSubmission);
  const surpriseMasks = useMultiplayerStore((s) => s.surpriseMasks);
  const addSurpriseMask = useMultiplayerStore((s) => s.addSurpriseMask);
  const travelerOrigins = useMultiplayerStore((s) => s.travelerOrigins);
  const setTravelerOrigins = useMultiplayerStore((s) => s.setTravelerOrigins);
  const splitBlocks = useMultiplayerStore((s) => s.splitBlocks);
  const addSplitBlock = useMultiplayerStore((s) => s.addSplitBlock);

  useEffect(() => {
    void hydrateCanonicalState();
    const unsubRoom = initRoomSync();
    const uninstall = installMcpBridge();
    return () => {
      unsubRoom();
      uninstall();
    };
  }, [hydrateCanonicalState, initRoomSync]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#060709] text-zinc-100">
      <SpatialCanvas />
      <SpatialHud />
      <OmniComposer />
      <TripDock />
      <ProviderHubModal />
      <LoyaltyWalletModal />
      <GroupMediatorModal
        open={mediatorOpen}
        onClose={() => setMediatorOpen(false)}
        submissions={privateSubmissions}
        onAddSubmission={addPrivateSubmission}
        surpriseMasks={surpriseMasks}
        onAddSurpriseMask={addSurpriseMask}
        origins={travelerOrigins}
        onUpdateOrigins={setTravelerOrigins}
        splitBlocks={splitBlocks}
        onAddSplitBlock={addSplitBlock}
      />
      <ConciergeCommsDrawer />
      <AdvisorWorkspaceDrawer />
      <AdvisorLedgerModal />
      <AnalyticsInspectorModal />
      <ArchetypeConsoleDrawer />
      <EliminationToast />
      <ScoutBotPipMonitor />
      <ShareDropOverlay />
      <DirectorHudBar />
      <Tier3ApprovalModal />
      <A11yMirror />
    </main>
  );
}

export default App;
