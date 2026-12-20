import { describe, expect, it, vi } from 'vitest';
import { PriorityCommandBus } from '../src/core/commandBus';

describe('Priority Command Bus Arbitration', () => {
  it('enforces Direct Human > Voice Barge-In > AI/MCP > Background Reflow precedence', () => {
    const bus = new PriorityCommandBus();
    const cancelSpy = vi.fn();
    bus.onCancelGlide(cancelSpy);

    // 1. AI/MCP starts a camera glide
    const aiRes = bus.dispatch('ai_mcp', 'CAMERA_GLIDE', () => {}, null, 1000);
    expect(aiRes.accepted).toBe(true);
    expect(bus.getActiveGlideSource()).toBe('ai_mcp');

    // 2. Background reflow cannot preempt AI glide
    const bgRes = bus.dispatch('background', 'CAMERA_GLIDE', () => {}, null, 1010);
    expect(bgRes.accepted).toBe(false);
    expect(bus.getActiveGlideSource()).toBe('ai_mcp');

    // 3. Voice barge-in preempts AI glide
    const voiceRes = bus.dispatch('voice', 'CAMERA_GLIDE', () => {}, null, 1020);
    expect(voiceRes.accepted).toBe(true);
    expect(voiceRes.cancelledActiveGlide).toBe(true);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(bus.getActiveGlideSource()).toBe('voice');

    // 4. Direct human touch immediately cancels voice glide and locks out AI/voice briefly
    const interrupted = bus.signalHumanInterrupt(1050);
    expect(interrupted).toBe(true);
    expect(bus.getActiveGlideSource()).toBeNull();
    expect(cancelSpy).toHaveBeenCalledTimes(2);

    const blockedAi = bus.dispatch('ai_mcp', 'CAMERA_GLIDE', () => {}, null, 1100);
    expect(blockedAi.accepted).toBe(false);

    // 5. After human lock expires (> 350ms), AI can act again
    const allowedAi = bus.dispatch('ai_mcp', 'CAMERA_GLIDE', () => {}, null, 1500);
    expect(allowedAi.accepted).toBe(true);
  });

  it('halts active automation on double-Esc within 450ms', () => {
    const bus = new PriorityCommandBus();
    const cancelSpy = vi.fn();
    bus.onCancelGlide(cancelSpy);

    bus.dispatch('ai_mcp', 'CAMERA_GLIDE', () => {}, null, 2000);
    expect(bus.handleEscapePress(2100).isDoubleEsc).toBe(false);
    expect(bus.handleEscapePress(2320).isDoubleEsc).toBe(true);
    expect(bus.getActiveGlideSource()).toBeNull();
    expect(cancelSpy).toHaveBeenCalledTimes(1);
  });
});
