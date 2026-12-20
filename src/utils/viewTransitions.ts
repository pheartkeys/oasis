import { prefersReducedMotion } from './flipAnimator';

/**
 * Safe macro surface View Transitions wrapper (`document.startViewTransition`)
 * with clean synchronous fallback in unsupported, jsdom/test, or reduced-motion environments.
 */
export function runViewTransition(updateFn: () => void): { usedNativeViewTransition: boolean } {
  if (typeof document === 'undefined' || prefersReducedMotion()) {
    updateFn();
    return { usedNativeViewTransition: false };
  }

  const maybeStart = (
    document as unknown as {
      startViewTransition?: (cb: () => void | Promise<void>) => unknown;
    }
  ).startViewTransition;

  if (typeof maybeStart === 'function') {
    try {
      maybeStart.call(document, () => {
        updateFn();
      });
      return { usedNativeViewTransition: true };
    } catch {
      updateFn();
      return { usedNativeViewTransition: false };
    }
  }

  updateFn();
  return { usedNativeViewTransition: false };
}
