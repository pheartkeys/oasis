import { useEffect } from 'react';
import { A11yMirror } from './components/A11yMirror';
import { CommandPill } from './components/CommandPill';
import { SpatialCanvas } from './components/SpatialCanvas';
import { SpatialHud } from './components/SpatialHud';
import { TripDock } from './components/TripDock';
import { installMcpBridge } from './core/mcpBridge';
import { useTreemapWorker } from './hooks/useTreemapWorker';

export function App() {
  useTreemapWorker();

  useEffect(() => {
    const uninstall = installMcpBridge();
    return uninstall;
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#060709] text-zinc-100">
      <SpatialCanvas />
      <SpatialHud />
      <CommandPill />
      <TripDock />
      <A11yMirror />
    </main>
  );
}

export default App;
