/**
 * On a real iPhone the mood note opens the keyboard, and WebKit then does
 * two things Chrome emulation does not. It scrolls the layout viewport so
 * the field stays visible (window.scrollY and visualViewport.offsetTop stay
 * above zero after blur), and in Safari or the home-screen app
 * (display: standalone) visualViewport.height can stay at the keyboard size.
 * interactive-widget=overlays-content is ignored there. Copying that stale
 * height onto the shell leaves the tab bar short of the screen, with a black
 * band underneath and the page squeezed to the top. It does not recover.
 *
 * With no field focused the shell is the dynamic viewport (100dvh), which
 * is the visible area while Safari's toolbar is showing and grows when that
 * toolbar hides. 100svh is the fallback. 100lvh is the screen with the
 * toolbar retracted, so it would park the tab bar behind the toolbar, and
 * the shell does not scroll. In the home-screen app there is no toolbar, so
 * the dynamic viewport is that full screen. Any leftover scroll is cleared.
 * visualViewport is used only while a text field is focused. Pinch zoom is
 * not a keyboard: while scale is away from 1 the 1x box stays put.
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
  /** Pixel height while a field is focused. Null leaves 100dvh in charge. */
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
  // Only the open keyboard may shrink or shift the shell.
  if (input.editing) {
    return {
      lockHeight: input.visibleHeight > 0 ? input.visibleHeight : null,
      offsetTop: input.offsetTop > 0 ? input.offsetTop : 0,
      resetScroll: false,
    };
  }
  return {
    lockHeight: null,
    offsetTop: 0,
    resetScroll: input.scrollY !== 0 || input.offsetTop >= 1,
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
