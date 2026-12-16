/**
 * Focusing the mood note opens the keyboard. Mobile browsers then shrink the
 * layout, and iOS often leaves it short — or leaves the visual viewport
 * scrolled — after the keyboard closes. The shell was following that short
 * height (100dvh), and the tab bar was fixed to the layout viewport, so the
 * bar sat above a black band and the whole screen stayed squeezed.
 *
 * The tallest height seen while the keyboard is closed is remembered, and a
 * keyboard-sized or leftover-short measurement cannot replace it. While the
 * keyboard is open the shell matches the visible slice, so the tab bar sits
 * on that edge. When typing ends the shell returns to the remembered height.
 * The header and tab bar are positioned inside the shell, so they move with
 * it instead of staying on the short viewport.
 */

export type ViewportRepairInput = {
  allowDocumentScroll: boolean;
  editing: boolean;
  keyboardOpen: boolean;
  /** True from the moment a field is focused until the full height is back. */
  recovering: boolean;
  /** The keyboard animation is over, so a full height can end the recovery. */
  settled: boolean;
  /** Tallest screen height recorded with the keyboard closed. */
  stableHeight: number;
  /** visualViewport.height, not including its scroll offset. */
  visibleHeight: number;
  shellHeight: number;
  scrollY: number;
  offsetTop: number;
};

export type ViewportRepair = {
  stableHeight: number;
  /** Pixel height to apply. Null leaves 100dvh in charge. */
  lockHeight: number | null;
  /** Shift the shell with the visual viewport while the keyboard is open. */
  offsetTop: number;
  resetScroll: boolean;
  recovering: boolean;
};

export function planViewportRepair(input: ViewportRepairInput): ViewportRepair {
  if (input.allowDocumentScroll) {
    return {
      stableHeight: input.stableHeight,
      lockHeight: null,
      offsetTop: 0,
      resetScroll: false,
      recovering: false,
    };
  }
  // Follow the open keyboard. Never store its height.
  if (input.editing || input.keyboardOpen) {
    return {
      stableHeight: input.stableHeight,
      lockHeight: input.visibleHeight > 0 ? input.visibleHeight : null,
      offsetTop: input.offsetTop > 0 ? input.offsetTop : 0,
      resetScroll: false,
      recovering: true,
    };
  }
  const scrolled = input.scrollY !== 0 || input.offsetTop >= 1;
  if (!input.recovering) {
    return {
      stableHeight: Math.max(input.stableHeight, input.visibleHeight),
      lockHeight: null,
      offsetTop: 0,
      resetScroll: scrolled,
      recovering: false,
    };
  }
  // The keyboard closed and the viewport came back. 100dvh can take over
  // once that height has stayed, so a one-frame bounce cannot end the recovery
  // before the viewport drops short again.
  if (input.visibleHeight + 1 >= input.stableHeight) {
    return {
      stableHeight: Math.max(input.stableHeight, input.visibleHeight),
      lockHeight: null,
      offsetTop: 0,
      resetScroll: scrolled,
      recovering: !input.settled,
    };
  }
  // Still short. Hold the pre-keyboard height until the viewport actually grows.
  return {
    stableHeight: input.stableHeight,
    lockHeight: input.stableHeight > 0 ? input.stableHeight : null,
    offsetTop: 0,
    resetScroll: true,
    recovering: true,
  };
}

export type WindowResizeInput = {
  allowDocumentScroll: boolean;
  editing: boolean;
  keyboardOpen: boolean;
  recovering: boolean;
  /** Ignore the resize that iOS fires as the keyboard finishes closing. */
  ignore: boolean;
  visibleHeight: number;
  stableHeight: number;
  /** Rotation and split-screen change the width. A stuck keyboard does not. */
  widthChanged: boolean;
};

/**
 * A real resize may grow the remembered height, and a width change may shrink
 * it. While the keyboard is closing, a shorter height is the stuck viewport
 * and must not replace the remembered height.
 */
export function planWindowResize(input: WindowResizeInput): number | null {
  if (input.allowDocumentScroll || input.editing || input.keyboardOpen || input.ignore) return null;
  if (
    input.recovering &&
    !input.widthChanged &&
    input.stableHeight > input.visibleHeight + 1
  ) {
    return null;
  }
  return input.visibleHeight;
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

function keyboardOpen(): boolean {
  if (!isTextEditing(document.activeElement)) return false;
  const viewport = window.visualViewport;
  const visible = viewport ? viewport.height : window.innerHeight;
  const full = Math.max(stableHeight, window.innerHeight);
  return full - visible > 80;
}

function visibleHeight(): number {
  const viewport = window.visualViewport;
  if (!viewport) return Math.round(window.innerHeight);
  return Math.round(viewport.height);
}

function appShell(): HTMLElement | null {
  const node = document.querySelector(".app-shell");
  return node instanceof HTMLElement ? node : null;
}

let stableHeight = 0;
let lastWidth = 0;
let ignoreWindowResizeUntil = 0;
let repairing = false;
let recovering = false;

export function repairViewport(): void {
  if (repairing) return;
  repairing = true;
  try {
    repairViewportNow();
  } finally {
    repairing = false;
  }
}

function repairViewportNow(): void {
  const shellNode = appShell();
  const viewport = window.visualViewport;
  const plan = planViewportRepair({
    allowDocumentScroll: document.querySelector(".marketing-root") != null,
    editing: isTextEditing(document.activeElement),
    keyboardOpen: keyboardOpen(),
    recovering,
    settled: !isTextEditing(document.activeElement) && Date.now() >= ignoreWindowResizeUntil,
    stableHeight,
    visibleHeight: visibleHeight(),
    shellHeight: shellNode ? Math.round(shellNode.getBoundingClientRect().height) : 0,
    scrollY: Math.round(window.scrollY),
    offsetTop: viewport?.offsetTop ?? 0,
  });
  stableHeight = plan.stableHeight;
  recovering = plan.recovering;
  if (plan.offsetTop > 0) {
    document.documentElement.style.setProperty("--vv-offset", `${Math.round(plan.offsetTop)}px`);
  } else {
    document.documentElement.style.removeProperty("--vv-offset");
  }
  if (plan.lockHeight != null) {
    shellNode?.style.removeProperty("height");
    shellNode?.style.removeProperty("min-height");
    document.documentElement.style.setProperty("--app-height", `${plan.lockHeight}px`);
  } else {
    document.documentElement.style.removeProperty("--app-height");
  }
  if (!plan.resetScroll && plan.lockHeight == null && plan.offsetTop <= 0) return;
  if (plan.resetScroll) {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    if ((window.visualViewport?.offsetTop ?? 0) >= 1) {
      window.scrollTo(0, 1);
      window.scrollTo(0, 0);
    }
  }
  }

function onWindowResize(): void {
  const width = window.innerWidth;
  const widthChanged = lastWidth > 0 && Math.abs(width - lastWidth) > 40;
  if (widthChanged) lastWidth = width;
  const next = planWindowResize({
    allowDocumentScroll: document.querySelector(".marketing-root") != null,
    editing: isTextEditing(document.activeElement),
    keyboardOpen: keyboardOpen(),
    recovering,
    ignore: Date.now() < ignoreWindowResizeUntil,
    visibleHeight: visibleHeight(),
    stableHeight,
    widthChanged,
  });
  if (next != null) stableHeight = next;
  repairViewport();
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
  for (const delay of [80, 280, 600, 900]) {
    timers.push(window.setTimeout(run, delay));
  }
}

function onFocusIn(event: FocusEvent): void {
  if (!isTextEditing(event.target)) return;
  // Keep the remembered full height. The shell follows the visible slice
  // only while this field's keyboard is actually open.
  recovering = true;
  scheduleViewportPin();
}

function onFocusOut(): void {
  ignoreWindowResizeUntil = Date.now() + 800;
  scheduleViewportPin();
}

function onOrientation(): void {
  // A real rotation also fires resize with a new width, and that replaces the
  // remembered height. Zeroing it here drops the full height when the keyboard
  // resize is reported as an orientation change.
  scheduleViewportPin();
}

/** Installed once for the life of the page. Marketing scroll is left alone. */
export function installViewportPin(): () => void {
  lastWidth = window.innerWidth;
  const onScroll = () => {
    repairViewport();
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onWindowResize);
  window.addEventListener("orientationchange", onOrientation);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  window.visualViewport?.addEventListener("scroll", onScroll);
  window.visualViewport?.addEventListener("resize", scheduleViewportPin);
  scheduleViewportPin();
  return () => {
    cancelScheduledViewportPin();
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onWindowResize);
    window.removeEventListener("orientationchange", onOrientation);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
    window.visualViewport?.removeEventListener("scroll", onScroll);
    window.visualViewport?.removeEventListener("resize", scheduleViewportPin);
  };
}
