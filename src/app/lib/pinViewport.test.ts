import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import {
  STANDALONE_SHELL_BOOTSTRAP,
  caretScrollDelta,
  detectStandaloneDisplay,
  keyboardCover,
  planViewportRepair,
  repairViewport,
  syncStandaloneShell,
  type ViewportRepairInput,
} from "./pinViewport";

const full: ViewportRepairInput = {
  allowDocumentScroll: false,
  inApp: true,
  editing: false,
  visibleHeight: 844,
  scrollY: 0,
  offsetTop: 0,
  scale: 1,
};

test("the shell never follows the visual viewport, and a pan is cleared even while typing", () => {
  assert.deepEqual(planViewportRepair(full), { resetScroll: false, revealCaret: false });

  // Open keyboard, layout panned. Do not size the shell. Clear the pan and
  // reveal the caret in the page scroller.
  assert.deepEqual(
    planViewportRepair({ ...full, editing: true, visibleHeight: 520, offsetTop: 40, scrollY: 40 }),
    { resetScroll: true, revealCaret: true }
  );

  // Focused, but iOS has not panned yet. Still reveal the caret; nothing to undo.
  assert.deepEqual(
    planViewportRepair({ ...full, editing: true, visibleHeight: 520, offsetTop: 0, scrollY: 0 }),
    { resetScroll: false, revealCaret: true }
  );

  // A short window is a real viewport, not a stale keyboard height.
  assert.deepEqual(
    planViewportRepair({ ...full, visibleHeight: 774, offsetTop: 0, scrollY: 0 }),
    { resetScroll: false, revealCaret: false }
  );
  assert.deepEqual(
    planViewportRepair({ ...full, visibleHeight: 774, offsetTop: 70, scrollY: 70 }),
    { resetScroll: true, revealCaret: false }
  );
});

test("pinch zoom keeps the 1x layout and does not follow the pan", () => {
  for (const [scale, visibleHeight] of [
    [1.5, 563],
    [2, 422],
    [3, 281],
  ] as const) {
    assert.deepEqual(
      planViewportRepair({
        ...full,
        editing: true,
        scale,
        visibleHeight,
        offsetTop: 120,
        scrollY: 120,
      }),
      { resetScroll: false, revealCaret: false }
    );
  }
  assert.deepEqual(planViewportRepair({ ...full, scale: 1, visibleHeight: 844, offsetTop: 0 }), {
    resetScroll: false,
    revealCaret: false,
  });
});

test("a leftover scroll is cleared without shifting the shell, and marketing and login scroll are left alone", () => {
  assert.deepEqual(
    planViewportRepair({ ...full, scrollY: 70, offsetTop: 70, visibleHeight: 774 }),
    { resetScroll: true, revealCaret: false }
  );

  assert.deepEqual(
    planViewportRepair({
      ...full,
      allowDocumentScroll: true,
      editing: true,
      scrollY: 400,
      offsetTop: 20,
      visibleHeight: 400,
    }),
    { resetScroll: false, revealCaret: false }
  );

  // Login has no shell. Let iOS pan a focused field; clear it after blur.
  assert.deepEqual(
    planViewportRepair({ ...full, inApp: false, editing: true, scrollY: 80, offsetTop: 80, visibleHeight: 500 }),
    { resetScroll: false, revealCaret: false }
  );
  assert.deepEqual(
    planViewportRepair({ ...full, inApp: false, editing: false, scrollY: 80, offsetTop: 80, visibleHeight: 844 }),
    { resetScroll: true, revealCaret: false }
  );
});

test("the keyboard cover and the caret delta stay inside the visible band", () => {
  assert.equal(keyboardCover(844, 844, 0), 0);
  assert.equal(keyboardCover(844, 520, 0), 324);
  assert.equal(keyboardCover(844, 520, 40), 284);
  assert.equal(keyboardCover(774, 774, 0), 0);
  assert.equal(caretScrollDelta(100, 140, 12, 832), 0);
  assert.equal(caretScrollDelta(400, 560, 12, 508), 52);
  assert.equal(caretScrollDelta(0, 20, 12, 508), -12);
});

test("standalone detection treats iOS navigator.standalone and display-mode as installed", () => {
  assert.equal(detectStandaloneDisplay(true, false), true);
  assert.equal(detectStandaloneDisplay(true, false, false), true);
  assert.equal(detectStandaloneDisplay(false, true), true);
  assert.equal(detectStandaloneDisplay(undefined, false, true), true);
  assert.equal(detectStandaloneDisplay(false, false, false), false);
  assert.equal(detectStandaloneDisplay(undefined, false), false);
});

type FakeMedia = { matches: boolean };

function installShellDom(options: {
  standalone?: boolean;
  mediaStandalone?: boolean;
  mediaFullscreen?: boolean;
  inApp?: boolean;
  marketing?: boolean;
  scrollY?: number;
  offsetTop?: number;
  scale?: number;
  visibleHeight?: number;
  innerHeight?: number;
  active?: EventTarget | null;
}): {
  scrolls: Array<[number, number]>;
  html: {
    dataset: { standalone?: string };
    style: CSSStyleDeclaration;
    scrollTop: number;
  };
  restore: () => void;
} {
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    HTMLTextAreaElement: globalThis.HTMLTextAreaElement,
    getComputedStyle: globalThis.getComputedStyle,
  };

  class FakeElement {
    tagName = "DIV";
    isContentEditable = false;
    parentElement: FakeElement | null = null;
    style = { paddingBottom: "" };
    getBoundingClientRect() {
      return { top: 0, bottom: 40, width: 100, height: 40 };
    }
    contains() {
      return false;
    }
  }
  class FakeInput extends FakeElement {
    tagName = "INPUT";
    type = "text";
  }

  const props = new Map<string, string>();
  const html = {
    dataset: {} as { standalone?: string },
    scrollTop: 0,
    style: {
      setProperty(name: string, value: string) {
        props.set(name, value);
      },
      removeProperty(name: string) {
        props.delete(name);
      },
      getPropertyValue(name: string) {
        return props.get(name) ?? "";
      },
    } as unknown as CSSStyleDeclaration,
  };
  const body = { scrollTop: 0 };
  const scrolls: Array<[number, number]> = [];
  const media = (query: string): FakeMedia => {
    if (query.includes("display-mode: standalone")) return { matches: options.mediaStandalone === true };
    if (query.includes("display-mode: fullscreen")) return { matches: options.mediaFullscreen === true };
    return { matches: false };
  };

  const documentMock = {
    documentElement: html,
    body,
    activeElement: options.active ?? null,
    visibilityState: "visible",
    querySelector(selector: string) {
      if (selector === ".app-shell") return options.inApp === false ? null : {};
      if (selector === ".marketing-root") return options.marketing ? {} : null;
      return null;
    },
    addEventListener() {},
    removeEventListener() {},
  };

  const windowMock = {
    navigator: { standalone: options.standalone === true },
    matchMedia: media,
    innerHeight: options.innerHeight ?? 844,
    scrollY: options.scrollY ?? 0,
    visualViewport: {
      height: options.visibleHeight ?? 844,
      offsetTop: options.offsetTop ?? 0,
      scale: options.scale ?? 1,
      addEventListener() {},
      removeEventListener() {},
    },
    scrollTo(x: number, y: number) {
      scrolls.push([x, y]);
      windowMock.scrollY = y;
    },
    getSelection() {
      return null;
    },
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame() {
      return 0;
    },
    cancelAnimationFrame() {},
    setTimeout() {
      return 0;
    },
    clearTimeout() {},
  };

  Object.defineProperty(globalThis, "HTMLElement", { value: FakeElement, configurable: true });
  Object.defineProperty(globalThis, "HTMLInputElement", { value: FakeInput, configurable: true });
  Object.defineProperty(globalThis, "HTMLTextAreaElement", { value: FakeElement, configurable: true });
  Object.defineProperty(globalThis, "document", { value: documentMock, configurable: true });
  Object.defineProperty(globalThis, "window", { value: windowMock, configurable: true });
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: () => ({ overflowY: "visible" }),
    configurable: true,
  });

  return {
    scrolls,
    html,
    restore() {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) {
          Reflect.deleteProperty(globalThis, key);
        } else {
          Object.defineProperty(globalThis, key, { value, configurable: true });
        }
      }
    },
  };
}

test("navigator.standalone sets data-standalone and --shell-h to 100lvh", () => {
  const env = installShellDom({ standalone: true });
  try {
    syncStandaloneShell();
    assert.equal(env.html.dataset.standalone, "true");
    assert.equal(env.html.style.getPropertyValue("--shell-h"), "100lvh");
  } finally {
    env.restore();
  }
});

test("a regular browser tab leaves data-standalone unset so --shell-h stays 100dvh", () => {
  const env = installShellDom({ standalone: false, mediaStandalone: false, mediaFullscreen: false });
  try {
    env.html.dataset.standalone = "true";
    env.html.style.setProperty("--shell-h", "100lvh");
    syncStandaloneShell();
    assert.equal(env.html.dataset.standalone, undefined);
    assert.equal(env.html.style.getPropertyValue("--shell-h"), "");
  } finally {
    env.restore();
  }
});

test("display-mode standalone also marks the document without navigator.standalone", () => {
  const env = installShellDom({ standalone: false, mediaStandalone: true });
  try {
    syncStandaloneShell();
    assert.equal(env.html.dataset.standalone, "true");
    assert.equal(env.html.style.getPropertyValue("--shell-h"), "100lvh");
  } finally {
    env.restore();
  }
});

test("the pre-paint bootstrap marks iOS standalone before the first paint", () => {
  const html = {
    dataset: {} as { standalone?: string },
    style: {
      props: new Map<string, string>(),
      setProperty(name: string, value: string) {
        this.props.set(name, value);
      },
    },
  };
  vm.runInNewContext(STANDALONE_SHELL_BOOTSTRAP, {
    window: {
      navigator: { standalone: true },
      matchMedia() {
        return { matches: false };
      },
    },
    document: { documentElement: html },
  });
  assert.equal(html.dataset.standalone, "true");
  assert.equal(html.style.props.get("--shell-h"), "100lvh");

  const browserHtml = {
    dataset: {} as { standalone?: string },
    style: {
      props: new Map<string, string>(),
      setProperty(name: string, value: string) {
        this.props.set(name, value);
      },
    },
  };
  vm.runInNewContext(STANDALONE_SHELL_BOOTSTRAP, {
    window: {
      navigator: { standalone: false },
      matchMedia() {
        return { matches: false };
      },
    },
    document: { documentElement: browserHtml },
  });
  assert.equal(browserHtml.dataset.standalone, undefined);
  assert.equal(browserHtml.style.props.get("--shell-h"), undefined);
});

test("focus and blur both clear a leftover layout pan without resizing the shell", () => {
  class FakeInput {
    tagName = "INPUT";
    type = "text";
    isContentEditable = false;
    parentElement = null;
    style = { paddingBottom: "" };
    getBoundingClientRect() {
      return { top: 200, bottom: 240, width: 100, height: 40 };
    }
    contains() {
      return false;
    }
  }

  const blurred = installShellDom({
    standalone: true,
    inApp: true,
    scrollY: 48,
    offsetTop: 48,
    visibleHeight: 780,
  });
  try {
    Object.defineProperty(globalThis, "HTMLInputElement", { value: FakeInput, configurable: true });
    repairViewport();
    assert.deepEqual(blurred.scrolls[0], [0, 0]);
    assert.equal(blurred.html.style.getPropertyValue("--app-height"), "");
    assert.equal(blurred.html.style.getPropertyValue("--vv-offset"), "");
    assert.equal(blurred.html.style.getPropertyValue("--shell-h"), "100lvh");
  } finally {
    blurred.restore();
  }

  const field = new FakeInput();
  const focused = installShellDom({
    standalone: true,
    inApp: true,
    scrollY: 36,
    offsetTop: 36,
    visibleHeight: 520,
    active: field as unknown as EventTarget,
  });
  try {
    Object.defineProperty(globalThis, "HTMLElement", { value: FakeInput, configurable: true });
    Object.defineProperty(globalThis, "HTMLInputElement", { value: FakeInput, configurable: true });
    repairViewport();
    assert.deepEqual(focused.scrolls[0], [0, 0]);
    assert.equal(focused.html.style.getPropertyValue("--shell-h"), "100lvh");
    assert.equal(focused.html.style.getPropertyValue("--app-height"), "");
  } finally {
    focused.restore();
  }
});

test("pinch zoom does not clear the pan or rewrite the shell height from visualViewport", () => {
  const env = installShellDom({
    standalone: false,
    inApp: true,
    scrollY: 90,
    offsetTop: 90,
    scale: 1.5,
    visibleHeight: 563,
  });
  try {
    repairViewport();
    assert.deepEqual(env.scrolls, []);
    assert.equal(env.html.style.getPropertyValue("--shell-h"), "");
    assert.equal(env.html.dataset.standalone, undefined);
  } finally {
    env.restore();
  }
});

test("the shell uses the visible height, the canvas stays dark, and the flame and mood color stay", () => {
  const css = readFileSync(new URL("../globals.css", import.meta.url), "utf8");
  const layout = readFileSync(new URL("../layout.tsx", import.meta.url), "utf8");
  const pin = readFileSync(new URL("./pinViewport.ts", import.meta.url), "utf8");
  const shell = readFileSync(new URL("../components/AppShell.tsx", import.meta.url), "utf8");
  const reflection = readFileSync(new URL("../components/MoodReflection.tsx", import.meta.url), "utf8");
  const timeline = readFileSync(new URL("../components/MoodTimeline.tsx", import.meta.url), "utf8");
  const client = readFileSync(new URL("../components/ClientShellWrapper.tsx", import.meta.url), "utf8");

  assert.match(css, /background:\s*#0b0c0f/);
  assert.match(css, /color-scheme:\s*dark/);
  const shellRule = css.match(/\.app-shell\s*\{[^}]*\}/)?.[0] ?? "";
  assert.match(shellRule, /position:\s*relative/);
  assert.equal(/position:\s*fixed/.test(shellRule), false);
  assert.equal(/inset:\s*0/.test(shellRule), false);
  assert.match(shellRule, /height:\s*100vh/);
  assert.match(shellRule, /height:\s*var\(--shell-h,\s*100dvh\)/);
  assert.equal(shellRule.includes("--app-height"), false);
  assert.equal(shellRule.includes("--vv-offset"), false);
  assert.equal(css.includes("--app-height"), false);
  assert.equal(css.includes("--vv-offset"), false);
  assert.match(css, /--shell-h:\s*100dvh/);
  assert.match(css, /@media\s*\(display-mode:\s*standalone\)/);
  assert.match(css, /html\[data-standalone="true"\][\s\S]*--shell-h:\s*100lvh/);
  assert.match(css, /html:has\(\.app-shell\)[\s\S]*position:\s*relative/);
  assert.equal(/html:has\(\.app-shell\)[\s\S]*position:\s*fixed/.test(css), false);
  assert.match(css, /html:has\(\.app-shell\)[\s\S]*height:\s*var\(--shell-h,\s*100dvh\)/);
  assert.match(css, /\.app-bottom-nav\s*\{[^}]*position:\s*absolute/);
  assert.match(css, /\.app-bottom-nav\s*\{[^}]*bottom:\s*0/);
  assert.match(css, /min-height:\s*100dvh/);
  assert.match(css, /html:has\(\.marketing-root\)[\s\S]*position:\s*static/);
  assert.match(css, /html:has\(\.marketing-root\)[\s\S]*overflow:\s*auto/);
  assert.match(css, /\.app-page-h\s*\{[^}]*height:\s*100%/);
  assert.equal(/html\s*\{[^}]*height:\s*100%/.test(css), false);
  assert.match(layout, /themeColor:\s*"#0b0c0f"/);
  assert.match(layout, /interactiveWidget:\s*"overlays-content"/);
  assert.match(layout, /STANDALONE_SHELL_BOOTSTRAP/);
  assert.match(pin, /navigator\.standalone === true/);
  assert.match(pin, /visibilitychange/);
  assert.match(pin, /syncStandaloneShell/);
  assert.equal(pin.includes("visualViewport.height"), true);
  assert.equal(/style\.(height|top)\s*=/.test(pin), false);
  assert.match(shell, /data-mood-lit/);
  assert.equal(shell.includes("h-full"), false);
  assert.match(shell, /absolute bottom-0/);
  assert.equal(shell.includes("fixed bottom-0"), false);
  assert.match(reflection, /scheduleViewportPin/);
  assert.match(client, /installViewportPin/);
  assert.match(client, /scheduleViewportPin/);
  assert.match(timeline, /scale: \[1, 1\.08, 1\]/);
  assert.equal(timeline.includes(".scrollIntoView"), false);
  assert.match(css, /--mood-room-veil/);
});
