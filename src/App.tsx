import { useEffect } from 'react';
import { A11yMirror } from './components/A11yMirror';
import { CommandPill } from './components/CommandPill';
import { LoyaltyWalletModal } from './components/LoyaltyWalletModal';
import { ProviderHubModal } from './components/ProviderHubModal';
import { SpatialCanvas } from './components/SpatialCanvas';
import { SpatialHud } from './components/SpatialHud';
import { TripDock } from './components/TripDock';
import { installMcpBridge } from './core/mcpBridge';
import { useTreemapWorker } from './hooks/useTreemapWorker';
import { useMultiplayerStore } from './store/multiplayerStore';
import { useOasisStore } from './store/oasisStore';

export function App() {
  useTreemapWorker();
  const hydrateCanonicalState = useOasisStore((s) => s.hydrateCanonicalState);
  const initRoomSync = useMultiplayerStore((s) => s.initRoomSync);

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
      <CommandPill />
      <TripDock />
      <ProviderHubModal />
      <LoyaltyWalletModal />
      <A11yMirror />
    </main>
  );
}

export default App;
