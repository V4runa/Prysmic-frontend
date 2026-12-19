/**
 * On a real iPhone, focusing a field (a mood note, or a long note that is
 * taller than the screen) makes WebKit scroll the layout viewport so the
 * caret stays visible. window.scrollY and visualViewport.offsetTop stay
 * above zero, and the keyboard animation often finishes after blur, or the
 * keyboard hides while the field is still focused.
 *
 * PR 47 copied visualViewport.height onto the shell whenever the page was
 * not pinch-zoomed, so that short height stuck after the keyboard closed.
 * PR 48 stopped copying it after blur, but while the field was focused it
 * still set the fixed shell's top to visualViewport.offsetTop and its height
 * to visualViewport.height. That fights WebKit: the shell, and the tab bar
 * inside it, slide up with the pan and a black band opens underneath. The
 * shell does not scroll, so the band stays.
 *
 * PR 49 parked the shell on position:fixed; inset:0. In mobile Safari that
 * is the visible layout viewport. In an iOS Home Screen app with
 * viewport-fit=cover and a black-translucent status bar, that same fixed
 * box, 100dvh, 100svh, innerHeight, and visualViewport.height all resolve
 * ~59–62pt shorter than the physical screen (WebKit 323403 / 313800), and
 * after the keyboard opens visualViewport.height can stay short until the
 * app is force-quit (WebKit 322900). 100lvh is the full screen and stays
 * full after the keyboard closes.
 *
 * The shell is not resized or shifted from visualViewport. It sits in
 * normal document flow at --shell-h (100dvh in a browser tab, 100lvh when
 * standalone). A leftover layout scroll is cleared, including while a field
 * is focused and again after the keyboard animation. The caret is moved
 * inside the page's own scroller, so a long note can still be typed above
 * the keyboard.
 *
 * Pinch zoom is not a keyboard. While scale is away from 1 the layout box
 * stays put and the pan is not corrected.
 */

/**
 * Runs in <head> before first paint so a Home Screen launch never flashes
 * the short 100dvh box. iOS sets navigator.standalone; display-mode covers
 * other installed apps. fullscreen is included because some iOS versions
 * report that instead of standalone.
 */
export const STANDALONE_SHELL_BOOTSTRAP = `(function () {
  try {
    var standalone = window.navigator.standalone === true;
    if (!standalone && window.matchMedia) {
      standalone = window.matchMedia("(display-mode: standalone)").matches
        || window.matchMedia("(display-mode: fullscreen)").matches;
    }
    if (standalone) {
      document.documentElement.dataset.standalone = "true";
      document.documentElement.style.setProperty("--shell-h", "100lvh");
    }
  } catch (err) {}
})();`;

/** Far enough from 1 that this is a pinch, not float noise. */
const ZOOM_EPSILON = 0.01;

/** Ignore a few pixels of toolbar / subpixel disagreement. A keyboard is much taller. */
const KEYBOARD_COVER_MIN = 20;

const CARET_MARGIN = 12;

export type ViewportRepairInput = {
  allowDocumentScroll: boolean;
  /** Authenticated app shell. Login and marketing keep their own scroll. */
  inApp: boolean;
  editing: boolean;
  /** visualViewport.height. Used by the caret reveal, not to size the shell. */
  visibleHeight: number;
  scrollY: number;
  offsetTop: number;
  /** visualViewport.scale. 1 means not pinch-zoomed. */
  scale: number;
};

export type ViewportRepair = {
  /** Clear a layout-viewport pan. Never moves the shell. */
  resetScroll: boolean;
  /** Slide the caret up inside the page scroller while a field is focused. */
  revealCaret: boolean;
};

export function planViewportRepair(input: ViewportRepairInput): ViewportRepair {
  if (input.allowDocumentScroll || Math.abs(input.scale - 1) > ZOOM_EPSILON) {
    return { resetScroll: false, revealCaret: false };
  }
  const shifted = input.scrollY !== 0 || input.offsetTop >= 1;
  // Outside the app shell, iOS may pan the page to reveal a focused field.
  // There is no tab bar to drag, so that pan is left alone until blur.
  if (!input.inApp) {
    return { resetScroll: input.editing ? false : shifted, revealCaret: false };
  }
  return { resetScroll: shifted, revealCaret: input.editing };
}

/** Pixels of the layout viewport covered by the keyboard, ignoring a pan. */
export function keyboardCover(innerHeight: number, visibleHeight: number, offsetTop: number): number {
  if (!Number.isFinite(innerHeight) || !Number.isFinite(visibleHeight)) return 0;
  const covered = innerHeight - visibleHeight - Math.max(0, offsetTop);
  return covered > KEYBOARD_COVER_MIN ? Math.round(covered) : 0;
}

/** How far a scroller must move so the caret sits inside the visible band. */
export function caretScrollDelta(
  top: number,
  bottom: number,
  visibleTop: number,
  visibleBottom: number
): number {
  if (bottom > visibleBottom) return bottom - visibleBottom;
  if (top < visibleTop) return top - visibleTop;
  return 0;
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

type NavigatorWithStandalone = Navigator & { standalone?: boolean };

/** Home Screen / installed display. iOS uses navigator.standalone. */
export function detectStandaloneDisplay(
  navigatorStandalone: boolean | undefined,
  standaloneMedia: boolean,
  fullscreenMedia = false
): boolean {
  return navigatorStandalone === true || standaloneMedia || fullscreenMedia;
}

function mediaMatches(query: string): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia(query).matches;
  } catch {
    return false;
  }
}

export function readStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as NavigatorWithStandalone;
  return detectStandaloneDisplay(
    nav.standalone,
    mediaMatches("(display-mode: standalone)"),
    mediaMatches("(display-mode: fullscreen)")
  );
}

/**
 * Keep data-standalone and --shell-h aligned with the current display mode.
 * Never writes visualViewport measurements onto the shell.
 */
export function syncStandaloneShell(): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (readStandaloneDisplay()) {
    root.dataset.standalone = "true";
    root.style.setProperty("--shell-h", "100lvh");
    return;
  }
  delete root.dataset.standalone;
  if (root.style.getPropertyValue("--shell-h") === "100lvh") {
    root.style.removeProperty("--shell-h");
  }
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

function overflowYScrolls(el: HTMLElement): boolean {
  const value = getComputedStyle(el).overflowY;
  return value === "auto" || value === "scroll" || value === "overlay";
}

export function scrollContainer(active: HTMLElement): HTMLElement | null {
  let el = active.parentElement;
  while (el && el !== document.body && el !== document.documentElement) {
    if (overflowYScrolls(el)) return el;
    el = el.parentElement;
  }
  return null;
}

function caretBox(active: HTMLElement, visibleHeight: number): { top: number; bottom: number } | null {
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    const rect = active.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom };
  }
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const node = range.startContainer;
  const host = node instanceof Element ? node : node.parentElement;
  if (!host || !active.contains(host)) return null;
  const rect = range.getBoundingClientRect();
  if (rect.height > 0 || rect.width > 0 || rect.bottom > 0) {
    return { top: rect.top, bottom: rect.bottom > rect.top ? rect.bottom : rect.top + 16 };
  }
  const field = active.getBoundingClientRect();
  if (field.top > visibleHeight - 48) return { top: field.top, bottom: field.top + 24 };
  return null;
}

let paddedScroller: HTMLElement | null = null;

function clearKeyboardPad(): void {
  if (!paddedScroller) return;
  paddedScroller.style.paddingBottom = "";
  paddedScroller = null;
}

function revealFocusedCaret(visibleHeight: number, cover: number): void {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !isTextEditing(active)) {
    clearKeyboardPad();
    return;
  }
  const scroller = scrollContainer(active);
  if (!scroller) {
    clearKeyboardPad();
    return;
  }
  if (paddedScroller && paddedScroller !== scroller) clearKeyboardPad();
  if (cover > 0) {
    scroller.style.paddingBottom = `${cover}px`;
    paddedScroller = scroller;
  } else if (paddedScroller === scroller) {
    clearKeyboardPad();
  }
  // Padding changes the scroll height. Measure the caret after that layout.
  void scroller.offsetHeight;
  const caret = caretBox(active, visibleHeight);
  if (!caret) return;
  const scrollerBox = scroller.getBoundingClientRect();
  // The scroller already ends above the tab bar. A caret that is still on
  // the screen can sit on top of that bar, or under the keyboard when the
  // scroller runs behind it. Keep the caret inside both.
  const delta = caretScrollDelta(
    caret.top,
    caret.bottom,
    Math.max(CARET_MARGIN, scrollerBox.top + 4),
    Math.min(visibleHeight - CARET_MARGIN, scrollerBox.bottom - 4)
  );
  if (delta !== 0) scroller.scrollTop += delta;
}

let repairing = false;

export function repairViewport(): void {
  if (repairing) return;
  repairing = true;
  try {
    syncStandaloneShell();
    // A previous build wrote these. They must not keep sizing the shell.
    document.documentElement.style.removeProperty("--app-height");
    document.documentElement.style.removeProperty("--vv-offset");
    const box = visibleBox();
    const plan = planViewportRepair({
      allowDocumentScroll: document.querySelector(".marketing-root") != null,
      inApp: document.querySelector(".app-shell") != null,
      editing: isTextEditing(document.activeElement),
      visibleHeight: box.height,
      scrollY: Math.round(window.scrollY),
      offsetTop: box.offsetTop,
      scale: box.scale,
    });
    if (plan.revealCaret) {
      revealFocusedCaret(box.height, keyboardCover(window.innerHeight, box.height, box.offsetTop));
    } else {
      clearKeyboardPad();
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
let caretFrame = 0;
let timers: number[] = [];

export function cancelScheduledViewportPin(): void {
  if (typeof window === "undefined") return;
  if (frame) window.cancelAnimationFrame(frame);
  frame = 0;
  if (caretFrame) window.cancelAnimationFrame(caretFrame);
  caretFrame = 0;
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
  // Blur often fires before the ~350ms keyboard animation ends, and WebKit
  // can apply the layout scroll after that. Keep clearing it once the
  // animation has settled.
  for (const delay of [80, 280, 600, 1000]) {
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

function onSelectionChange(): void {
  if (!isTextEditing(document.activeElement)) return;
  if (caretFrame) return;
  caretFrame = window.requestAnimationFrame(() => {
    caretFrame = 0;
    repairViewport();
  });
}

/** Installed once for the life of the page. Marketing scroll is left alone. */
export function installViewportPin(): () => void {
  const onChange = () => {
    syncStandaloneShell();
    repairViewport();
  };
  const onVisible = () => {
    if (document.visibilityState === "hidden") return;
    syncStandaloneShell();
    scheduleViewportPin();
  };
  const standaloneMedia = typeof window.matchMedia === "function"
    ? window.matchMedia("(display-mode: standalone)")
    : null;
  const fullscreenMedia = typeof window.matchMedia === "function"
    ? window.matchMedia("(display-mode: fullscreen)")
    : null;
  window.addEventListener("scroll", onChange, { passive: true });
  window.addEventListener("resize", onChange);
  window.addEventListener("orientationchange", scheduleViewportPin);
  document.addEventListener("visibilitychange", onVisible);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  document.addEventListener("selectionchange", onSelectionChange);
  window.visualViewport?.addEventListener("scroll", onChange);
  window.visualViewport?.addEventListener("resize", scheduleViewportPin);
  standaloneMedia?.addEventListener("change", onChange);
  fullscreenMedia?.addEventListener("change", onChange);
  syncStandaloneShell();
  scheduleViewportPin();
  return () => {
    cancelScheduledViewportPin();
    clearKeyboardPad();
    window.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
    window.removeEventListener("orientationchange", scheduleViewportPin);
    document.removeEventListener("visibilitychange", onVisible);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
    document.removeEventListener("selectionchange", onSelectionChange);
    window.visualViewport?.removeEventListener("scroll", onChange);
    window.visualViewport?.removeEventListener("resize", scheduleViewportPin);
    standaloneMedia?.removeEventListener("change", onChange);
    fullscreenMedia?.removeEventListener("change", onChange);
  };
}
