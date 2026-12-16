/**
 * The tab bar has to sit on the bottom edge the user can actually see.
 *
 * On iPhone, after the keyboard closes, innerHeight, visualViewport.height,
 * and 100dvh all report the same short number (about 70px under the screen
 * the page started with). That short number is the visible viewport. A shell
 * kept at the old taller height draws the tab bar past that edge, so the bar
 * disappears and the dark panel shows at the bottom.
 *
 * visualViewport.offsetTop can also stay above zero while the height is
 * innerHeight minus that offset. Fixed elements drawn against the layout
 * viewport then sit above the visible bottom, which is the black band.
 *
 * At scale 1 the shell is the visual viewport: its height is
 * visualViewport.height and its top is visualViewport.offsetTop. The header
 * and tab bar live inside the shell, so the bar is on the visible bottom
 * while the keyboard is open, after it closes, when the viewport is short,
 * and when it grows back.
 *
 * Pinch zoom is different. visualViewport.height shrinks to the zoomed slice
 * and offsetTop follows the pan, but the layout itself stays full size.
 * While scale is away from 1 the shell stays on that 1x box and does not
 * follow the pan. Production does the same.
 */

/** Far enough from 1 that this is a pinch, not float noise. */
const ZOOM_EPSILON = 0.01;

export type ViewportRepairInput = {
  allowDocumentScroll: boolean;
  editing: boolean;
  /** visualViewport.height. The visible height at scale 1, including a short one. */
  visibleHeight: number;
  scrollY: number;
  offsetTop: number;
  /** visualViewport.scale. 1 means not pinch-zoomed. */
  scale: number;
};

export type ViewportRepair = {
  /** Pixel height of the visible viewport. Null leaves 100dvh, the 1x layout, in charge. */
  lockHeight: number | null;
  /** visualViewport.offsetTop at scale 1. Zero while pinch-zoomed. */
  offsetTop: number;
  resetScroll: boolean;
};

export function planViewportRepair(input: ViewportRepairInput): ViewportRepair {
  if (input.allowDocumentScroll) {
    return { lockHeight: null, offsetTop: 0, resetScroll: false };
  }
  // A pinch shrinks the visual viewport and pans it. The layout box does not
  // change, so keep 100dvh and do not follow offsetTop.
  if (Math.abs(input.scale - 1) > ZOOM_EPSILON) {
    return { lockHeight: null, offsetTop: 0, resetScroll: false };
  }
  return {
    lockHeight: input.visibleHeight > 0 ? input.visibleHeight : null,
    offsetTop: input.offsetTop > 0 ? input.offsetTop : 0,
    // Don't fight the caret. Once typing ends, drop a leftover window scroll.
    resetScroll: !input.editing && (input.scrollY !== 0 || input.offsetTop >= 1),
  };
}

const TEXT_INPUT_TYPES = new Set([
  "text",
  "search",
  "email",
  "password",
  "tel",
  "url",
  "number",
  "",
]);

export function isTextEditing(node: EventTarget | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  if (node.isContentEditable) return true;
  const tag = node.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag !== "INPUT") return false;
  return TEXT_INPUT_TYPES.has((node as HTMLInputElement).type.toLowerCase());
}

function visibleBox(): { height: number; offsetTop: number; scale: number } {
  const viewport = window.visualViewport;
  if (!viewport) return { height: Math.round(window.innerHeight), offsetTop: 0, scale: 1 };
  return {
    height: Math.round(viewport.height),
    offsetTop: viewport.offsetTop,
    scale: viewport.scale || 1,
  };
}

let repairing = false;

export function repairViewport(): void {
  if (repairing) return;
  repairing = true;
  try {
    const box = visibleBox();
    const plan = planViewportRepair({
      allowDocumentScroll: document.querySelector(".marketing-root") != null,
      editing: isTextEditing(document.activeElement),
      visibleHeight: box.height,
      scrollY: Math.round(window.scrollY),
      offsetTop: box.offsetTop,
      scale: box.scale,
    });
    if (plan.offsetTop > 0) {
      document.documentElement.style.setProperty("--vv-offset", `${Math.round(plan.offsetTop)}px`);
    } else {
      document.documentElement.style.removeProperty("--vv-offset");
    }
    if (plan.lockHeight != null) {
      document.documentElement.style.setProperty("--app-height", `${plan.lockHeight}px`);
    } else {
      document.documentElement.style.removeProperty("--app-height");
    }
    if (!plan.resetScroll) return;
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    if ((window.visualViewport?.offsetTop ?? 0) >= 1) {
      window.scrollTo(0, 1);
      window.scrollTo(0, 0);
    }
  } finally {
    repairing = false;
  }
}

let frame = 0;
let timers: number[] = [];

export function cancelScheduledViewportPin(): void {
  if (typeof window === "undefined") return;
  if (frame) window.cancelAnimationFrame(frame);
  frame = 0;
  for (const id of timers) window.clearTimeout(id);
  timers = [];
}

/** Repair now, on the next frame, and again after the iOS keyboard animation. */
export function scheduleViewportPin(): void {
  if (typeof window === "undefined") return;
  cancelScheduledViewportPin();
  const run = () => {
    repairViewport();
  };
  run();
  frame = window.requestAnimationFrame(run);
  for (const delay of [80, 280, 600]) {
    timers.push(window.setTimeout(run, delay));
  }
}

function onFocusIn(event: FocusEvent): void {
  if (!isTextEditing(event.target)) return;
  scheduleViewportPin();
}

function onFocusOut(): void {
  scheduleViewportPin();
}

/** Installed once for the life of the page. Marketing scroll is left alone. */
export function installViewportPin(): () => void {
  const onChange = () => {
    repairViewport();
  };
  window.addEventListener("scroll", onChange, { passive: true });
  window.addEventListener("resize", onChange);
  window.addEventListener("orientationchange", scheduleViewportPin);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  window.visualViewport?.addEventListener("scroll", onChange);
  window.visualViewport?.addEventListener("resize", scheduleViewportPin);
  scheduleViewportPin();
  return () => {
    cancelScheduledViewportPin();
    window.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
    window.removeEventListener("orientationchange", scheduleViewportPin);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
    window.visualViewport?.removeEventListener("scroll", onChange);
    window.visualViewport?.removeEventListener("resize", scheduleViewportPin);
  };
}
