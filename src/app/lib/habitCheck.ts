import { parseResourceId } from "./calendarDay";

/** Shown when a check-in or undo does not save. The UI puts the habit back. */
export const HABIT_CHECK_FAILED = "Couldn't save that check-in. Try again.";

/**
 * A habit id that is safe to put in `/habits/:id/check`.
 * Missing, zero, and the literal "undefined" are rejected so that URL is never requested.
 */
export function habitIdForCheck(id: unknown): number | null {
  if (typeof id === "number") {
    if (!Number.isInteger(id) || id <= 0 || id > 2147483647) return null;
    return id;
  }
  if (typeof id === "string") return parseResourceId(id);
  return null;
}

/** Check-in URL, or null when the habit is not loaded or saved yet. */
export function habitCheckPath(id: unknown): string | null {
  const habitId = habitIdForCheck(id);
  return habitId == null ? null : `/habits/${habitId}/check`;
}

/** Previous state and the plain failure line, after a check-in does not save. */
export function failedHabitCheck<T>(previous: T): { state: T; message: string } {
  return { state: previous, message: HABIT_CHECK_FAILED };
}
