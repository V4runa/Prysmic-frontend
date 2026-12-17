import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { planViewportRepair, type ViewportRepairInput } from "./pinViewport";

const full: ViewportRepairInput = {
  allowDocumentScroll: false,
  editing: false,
  visibleHeight: 844,
  scrollY: 0,
  offsetTop: 0,
  scale: 1,
};

test("a closed keyboard leaves the static shell, and an open one follows the visible slice", () => {
  assert.deepEqual(planViewportRepair(full), {
    lockHeight: null,
    offsetTop: 0,
    resetScroll: false,
  });

  const keyboard = planViewportRepair({
    ...full,
    editing: true,
    visibleHeight: 520,
    offsetTop: 40,
    scrollY: 40,
  });
  assert.deepEqual(keyboard, { lockHeight: 520, offsetTop: 40, resetScroll: false });

  // A short window is a real viewport. The shell stays on 100dvh
  // instead of locking a pixel height from visualViewport.
  const short = planViewportRepair({ ...full, visibleHeight: 774, offsetTop: 0, scrollY: 0 });
  assert.deepEqual(short, { lockHeight: null, offsetTop: 0, resetScroll: false });

  const shifted = planViewportRepair({ ...full, visibleHeight: 774, offsetTop: 70, scrollY: 70 });
  assert.deepEqual(shifted, { lockHeight: null, offsetTop: 0, resetScroll: true });
});

test("pinch zoom keeps the 1x layout and does not follow the pan", () => {
  for (const [scale, visibleHeight] of [
    [1.5, 563],
    [2, 422],
    [3, 281],
  ] as const) {
    assert.deepEqual(
      planViewportRepair({ ...full, scale, visibleHeight, offsetTop: 120, scrollY: 120 }),
      { lockHeight: null, offsetTop: 0, resetScroll: false }
    );
  }
  const back = planViewportRepair({ ...full, scale: 1, visibleHeight: 844, offsetTop: 0 });
  assert.deepEqual(back, { lockHeight: null, offsetTop: 0, resetScroll: false });
});

test("a leftover scroll is cleared without shifting the shell, and marketing scroll is left alone", () => {
  const scrolled = planViewportRepair({ ...full, scrollY: 70, offsetTop: 70, visibleHeight: 774 });
  assert.deepEqual(scrolled, { lockHeight: null, offsetTop: 0, resetScroll: true });

  assert.deepEqual(
    planViewportRepair({ ...full, allowDocumentScroll: true, scrollY: 400, offsetTop: 20, visibleHeight: 400 }),
    { lockHeight: null, offsetTop: 0, resetScroll: false }
  );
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
  assert.match(css, /position:\s*fixed/);
  assert.match(css, /height:\s*100svh/);
  assert.match(css, /height:\s*var\(--app-height,\s*100dvh\)/);
  assert.match(css, /inset:\s*0/);
  assert.equal(/\.app-shell\s*\{[^}]*100lvh/.test(css), false);
  assert.match(css, /top:\s*var\(--vv-offset,\s*0px\)/);
  assert.match(css, /min-height:\s*100dvh/);
  assert.match(css, /html:has\(\.marketing-root\)[\s\S]*overflow:\s*auto/);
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
