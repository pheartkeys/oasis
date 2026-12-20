import { describe, expect, it } from 'vitest';
import { computeLodWithHysteresis } from '../src/core/lod';
import { createOasisMcpBridge } from '../src/core/mcpBridge';
import { matchReflexCommand } from '../src/voice/reflexGrammar';
import { useOasisStore } from '../src/store/oasisStore';

describe('Semantic Zoom Hysteresis Dead-Zone', () => {
  it('prevents LOD flicker inside the 0.12x exit dead-zone', () => {
    // Enter LOD 2 at 1.45x
    expect(computeLodWithHysteresis(1.45, 1)).toBe(2);
    // Slightly drop below 1.45x (inside 0.12x dead-zone -> stays LOD 2)
    expect(computeLodWithHysteresis(1.36, 2)).toBe(2);
    // Drop below 1.33x -> cleanly exits to LOD 1
    expect(computeLodWithHysteresis(1.32, 2)).toBe(1);

    // Enter LOD 4 at 3.4x, hold at 3.31x, exit at 3.25x
    expect(computeLodWithHysteresis(3.42, 3)).toBe(4);
    expect(computeLodWithHysteresis(3.31, 4)).toBe(4);
    expect(computeLodWithHysteresis(3.25, 4)).toBe(3);
  });
});

describe('Zero-Model Reflex Voice Grammar', () => {
  it('matches navigation reflex commands locally in <50ms', () => {
    const cases = [
      ['zoom in', 'ZOOM_IN'],
      ['zoom out', 'ZOOM_OUT'],
      ['pan left', 'PAN_LEFT'],
      ['pan right', 'PAN_RIGHT'],
      ['reset view', 'RESET_VIEW'],
      ['switch to effective cost', 'EFFECTIVE_COST_ON'],
      ['open trip dock', 'OPEN_TRIP_DOCK'],
      ['spotlight mode', 'SPOTLIGHT_MODE'],
      ['reflow mode', 'REFLOW_MODE'],
    ] as const;

    for (const [phrase, expected] of cases) {
      const res = matchReflexCommand(phrase);
      expect(res.matched).toBe(true);
      expect(res.action).toBe(expected);
      expect(res.latencyMs).toBeLessThan(50);
    }

    // Non-reflex natural travel query falls through to 4D search parser
    const natural = matchReflexCommand('warm beach resort in Amalfi under $2,500');
    expect(natural.matched).toBe(false);
  });
});

describe('MCP Action Bridge & Guide Mode', () => {
  it('exposes deterministic MCP actions and Guide Mode highlights', () => {
    const bridge = createOasisMcpBridge();

    const axesRes = bridge.set_axes({ x: 'effectiveCost', y: 'avgTempF' });
    expect(axesRes.ok).toBe(true);
    expect(useOasisStore.getState().xAxis).toBe('effectiveCost');
    expect(useOasisStore.getState().yAxis).toBe('avgTempF');

    const guideRes = bridge.guide_highlight({
      callouts: [
        {
          itemId: 'hero-alaskan-glacier-cruise',
          label: 'Recommended',
          note: 'Top Anniversary Fit',
        },
      ],
    });
    expect(guideRes.ok).toBe(true);
    expect(useOasisStore.getState().guideModeActive).toBe(true);
    expect(useOasisStore.getState().guideCallouts).toHaveLength(1);

    bridge.clear_guide();
    expect(useOasisStore.getState().guideModeActive).toBe(false);

    const pinRes = bridge.pin_to_trip({ itemId: 'hero-overwater-bungalow' });
    expect(pinRes.ok).toBe(true);
    expect(useOasisStore.getState().tripDock.some((s) => s.itemId === 'hero-overwater-bungalow')).toBe(
      true,
    );
  });
});
