import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { failedHabitCheck, HABIT_CHECK_FAILED, habitCheckPath, habitIdForCheck } from "./habitCheck";

test("a check-in path is never built without a real habit id", () => {
  assert.equal(habitCheckPath(undefined), null);
  assert.equal(habitCheckPath(null), null);
  assert.equal(habitCheckPath("undefined"), null);
  assert.equal(habitCheckPath(""), null);
  assert.equal(habitCheckPath(0), null);
  assert.equal(habitCheckPath(-3), null);
  assert.equal(habitCheckPath(1.5), null);
  assert.equal(habitCheckPath("12abc"), null);
  assert.equal(habitIdForCheck(12), 12);
  assert.equal(habitCheckPath(12), "/habits/12/check");
  assert.equal(habitCheckPath("12"), "/habits/12/check");
});

test("a failed check-in restores the previous state and says so", () => {
  const previous = { id: 4, checkedToday: false };
  const failed = failedHabitCheck(previous);
  assert.deepEqual(failed.state, previous);
  assert.equal(failed.message, "Couldn't save that check-in. Try again.");
  assert.equal(failed.message, HABIT_CHECK_FAILED);
});

test("every habit check-in call goes through the id guard", () => {
  const files = [
    "src/app/habits/page.tsx",
    "src/app/habits/[id]/page.tsx",
    "src/app/hooks/useCalendar.ts",
    "src/app/calendar/components/DayAgenda.tsx",
  ];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.equal(source.includes("/check`"), false, file);
    assert.equal(/\/habits\/\$\{[^}]+\}\/check/.test(source), false, file);
    assert.equal(source.includes("habitCheckPath") || source.includes("toggleHabitCheck") || source.includes("habitIdForCheck"), true, file);
  }
  const calendar = readFileSync("src/app/hooks/useCalendar.ts", "utf8");
  assert.equal(calendar.includes("habitCheckPath"), true);
  const agenda = readFileSync("src/app/calendar/components/DayAgenda.tsx", "utf8");
  assert.equal(agenda.includes("HABIT_CHECK_FAILED"), true);
  const list = readFileSync("src/app/habits/page.tsx", "utf8");
  assert.equal(list.includes("failedHabitCheck"), true);
  const detail = readFileSync("src/app/habits/[id]/page.tsx", "utf8");
  assert.equal(detail.includes("failedHabitCheck"), true);
});
