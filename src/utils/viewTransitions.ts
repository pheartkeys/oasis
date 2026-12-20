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
      startViewTransition?: (cb: () => void | Promise<void>) => {
        ready?: Promise<unknown>;
        finished?: Promise<unknown>;
        updateCallbackDone?: Promise<unknown>;
      };
    }
  ).startViewTransition;

  if (typeof maybeStart === 'function') {
    try {
      const vt = maybeStart.call(document, () => {
        updateFn();
      });
      // Silence benign AbortError rejections when rapid consecutive mode switches preempt an active transition
      vt?.ready?.catch(() => {});
      vt?.finished?.catch(() => {});
      vt?.updateCallbackDone?.catch(() => {});
      return { usedNativeViewTransition: true };
    } catch {
      updateFn();
      return { usedNativeViewTransition: false };
    }
  }

  updateFn();
  return { usedNativeViewTransition: false };
}
