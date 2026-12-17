import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { caretScrollDelta, keyboardCover, planViewportRepair, type ViewportRepairInput } from "./pinViewport";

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

test("the shell uses the visible height, the canvas stays dark, and the flame and mood color stay", () => {
  const css = readFileSync(new URL("../globals.css", import.meta.url), "utf8");
  const layout = readFileSync(new URL("../layout.tsx", import.meta.url), "utf8");
  const shell = readFileSync(new URL("../components/AppShell.tsx", import.meta.url), "utf8");
  const reflection = readFileSync(new URL("../components/MoodReflection.tsx", import.meta.url), "utf8");
  const timeline = readFileSync(new URL("../components/MoodTimeline.tsx", import.meta.url), "utf8");
  const client = readFileSync(new URL("../components/ClientShellWrapper.tsx", import.meta.url), "utf8");

  assert.match(css, /background:\s*#0b0c0f/);
  assert.match(css, /color-scheme:\s*dark/);
  const shellRule = css.match(/\.app-shell\s*\{[^}]*\}/)?.[0] ?? "";
  assert.match(shellRule, /position:\s*fixed/);
  assert.match(shellRule, /inset:\s*0/);
  assert.equal(/height\s*:/.test(shellRule), false);
  assert.equal(shellRule.includes("--app-height"), false);
  assert.equal(shellRule.includes("--vv-offset"), false);
  assert.equal(css.includes("--app-height"), false);
  assert.equal(css.includes("--vv-offset"), false);
  assert.match(css, /html:has\(\.app-shell\)[\s\S]*position:\s*fixed/);
  assert.match(css, /min-height:\s*100dvh/);
  assert.match(css, /html:has\(\.marketing-root\)[\s\S]*position:\s*static/);
  assert.match(css, /html:has\(\.marketing-root\)[\s\S]*overflow:\s*auto/);
  assert.match(css, /\.app-page-h\s*\{[^}]*height:\s*100%/);
  assert.equal(/html\s*\{[^}]*height:\s*100%/.test(css), false);
  assert.match(layout, /themeColor:\s*"#0b0c0f"/);
  assert.match(layout, /interactiveWidget:\s*"overlays-content"/);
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
