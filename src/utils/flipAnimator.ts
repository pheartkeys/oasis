export interface FlipRectSnapshot {
  left: number;
  top: number;
  width: number;
  height: number;
}

const activeAnimations = new Set<Animation>();

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Cancels all in-flight GPU FLIP Web Animations immediately on direct pointer drag/wheel input
 * so Direct Human Camera Control always wins with zero visual lag.
 */
export function cancelActiveFlipAnimations(): number {
  let cancelled = 0;
  for (const anim of activeAnimations) {
    try {
      anim.cancel();
      cancelled += 1;
    } catch {
      // Ignore already finished animation
    }
  }
  activeAnimations.clear();
  return cancelled;
}

export function getActiveFlipAnimationCount(): number {
  return activeAnimations.size;
}

/**
 * Snapshots current visible `[data-item-id]` bounding rectangles before a treemap reflow.
 */
export function captureCardRects(
  containerEl: HTMLElement | null,
): Map<string, FlipRectSnapshot> {
  const map = new Map<string, FlipRectSnapshot>();
  if (!containerEl) return map;
  const nodes = containerEl.querySelectorAll<HTMLElement>('[data-item-id]');
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    const id = el.dataset.itemId;
    if (!id) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    map.set(id, { left: r.left, top: r.top, width: r.width, height: r.height });
  }
  return map;
}

/**
 * GPU-composited FLIP reflow animator (`280ms`, `cubic-bezier(0.22, 1, 0.36, 1)`).
 * Animates `(dx, dy, scaleX, scaleY)` cleanly via Web Animations API and honors `prefers-reduced-motion`.
 */
export function animateFlipReflow(
  containerEl: HTMLElement | null,
  previousRects: Map<string, FlipRectSnapshot>,
  options?: {
    durationMs?: number;
    maxAnimatedCards?: number;
    respectReducedMotion?: boolean;
  },
): number {
  if (!containerEl || previousRects.size === 0) return 0;
  if (options?.respectReducedMotion !== false && prefersReducedMotion()) return 0;

  const duration = options?.durationMs ?? 280;
  const cap = options?.maxAnimatedCards ?? 48;
  const nodes = containerEl.querySelectorAll<HTMLElement>('[data-item-id]');
  let animatedCount = 0;

  for (let i = 0; i < nodes.length && animatedCount < cap; i += 1) {
    const el = nodes[i];
    const id = el.dataset.itemId;
    if (!id) continue;
    const prev = previousRects.get(id);
    if (!prev || typeof el.animate !== 'function') continue;

    const next = el.getBoundingClientRect();
    if (next.width <= 0 || next.height <= 0) continue;

    const dx = prev.left - next.left;
    const dy = prev.top - next.top;
    const sx = prev.width / next.width;
    const sy = prev.height / next.height;

    // Skip imperceptible sub-pixel deltas
    if (
      Math.abs(dx) < 1.5 &&
      Math.abs(dy) < 1.5 &&
      Math.abs(1 - sx) < 0.015 &&
      Math.abs(1 - sy) < 0.015
    ) {
      continue;
    }

    const anim = el.animate(
      [
        {
          transformOrigin: 'top left',
          transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
        },
        {
          transformOrigin: 'top left',
          transform: 'translate3d(0px, 0px, 0) scale(1, 1)',
        },
      ],
      {
        duration,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'none',
      },
    );

    activeAnimations.add(anim);
    anim.onfinish = () => activeAnimations.delete(anim);
    anim.oncancel = () => activeAnimations.delete(anim);
    animatedCount += 1;
  }

  return animatedCount;
}
