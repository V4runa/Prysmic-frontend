/**
 * Product updates and the short list of what is still planned.
 *
 * Add a shipped change by putting an object at the top of `productUpdates`
 * (newest first). Keep `id` unique and stable once it has shipped. Set
 * `highlight: true` only when the change should show a one-time card.
 *
 * The marketing site can import `toPublicChangelog()` later. That returns
 * plain data for the shipped list and the planned list, with no React and
 * no browser storage.
 */

export const UPDATE_KINDS = ["new", "improved", "fixed"] as const;

export type UpdateKind = (typeof UPDATE_KINDS)[number];

export const UPDATE_KIND_LABELS: Record<UpdateKind, string> = {
  new: "New",
  improved: "Improved",
  fixed: "Fixed",
};

/** Optional quiet link on an entry. In-app paths only. */
export type UpdateAction = {
  label: string;
  href: string;
};

export type ProductUpdate = {
  /** Stable id. Do not reuse or rename an id after it ships. */
  id: string;
  /** Calendar day the change shipped, YYYY-MM-DD. */
  date: string;
  kind: UpdateKind;
  title: string;
  /** One or two plain sentences, addressed to the person using Prysmic. */
  summary: string;
  /** One-time card the first time someone opens the app after this entry. */
  highlight?: boolean;
  /** A plain text link, such as "Try it now". Omit when there is nowhere to go. */
  action?: UpdateAction;
};

/**
 * An in-app link, or null when the entry has none or the href is not a path.
 * Future entries can set `action` without a new field.
 */
export function readUpdateAction(entry: {
  action?: { label?: string; href?: string } | null;
}): UpdateAction | null {
  const label = entry.action?.label?.trim() ?? "";
  const href = entry.action?.href?.trim() ?? "";
  if (!label || !href.startsWith("/") || href.startsWith("//")) return null;
  return { label, href };
}

export type PlannedUpdate = {
  id: string;
  title: string;
  summary: string;
};

export const productUpdates = [
  {
    id: "habits-and-tour-welcome",
    date: "2026-12-29",
    kind: "improved",
    title: "Contracts are now Habits",
    summary:
      "Contracts are now called Habits, which says more plainly what they are. Everything you've already logged is still there. If a check-in doesn't save, the habit goes back to how it was and tells you. The guided tour also ends with a short welcome now.",
  },
  {
    id: "guided-tour",
    date: "2026-11-19",
    kind: "new",
    title: "A tour of Prysmic",
    summary:
      "A short tour shows you notes, tasks, habits, the calendar, and moods. You can start it again anytime from Settings.",
    action: { label: "Start the tour", href: "/notes?tour=1" },
  },
  {
    id: "mood-colors-the-room",
    date: "2026-11-19",
    kind: "new",
    title: "Your mood colors the room",
    summary:
      "Log a mood for today and the notebook takes on that color until your day rolls over. If you have not logged one, nothing changes.",
    action: { label: "Try it now", href: "/moods" },
  },
  {
    id: "contract-record",
    date: "2026-11-18",
    kind: "new",
    title: "A record of the days you kept",
    summary:
      "A habit now shows the days you kept it, month by month. A kept day opens that day on the calendar.",
  },
  {
    id: "tidier-tags",
    date: "2026-11-17",
    kind: "improved",
    title: "Tidier tags on busy notes",
    summary:
      "Notes with lots of tags keep them on one line now. Tap the +number to show them all.",
  },
  {
    id: "more-tag-colors",
    date: "2026-11-17",
    kind: "new",
    title: "Twice the colors for your tags",
    summary:
      "Tags now come in twelve quiet colors, and a new tag starts on the one you use least.",
  },
  {
    id: "create-tag-from-note",
    date: "2026-11-17",
    kind: "new",
    title: "Make a tag without leaving your note",
    summary:
      "You can make a new tag from the note you're writing, and it stays selected on that note.",
  },
  {
    id: "add-to-home-screen",
    date: "2026-11-16",
    kind: "new",
    title: "Add Prysmic to your Home Screen",
    summary:
      "Prysmic opens full screen, like an app, on your phone or computer.",
  },
  {
    id: "stay-signed-in",
    date: "2026-11-16",
    kind: "improved",
    title: "You'll stay signed in now",
    summary:
      "Prysmic keeps you signed in for 30 days while you use it, and signing out still ends it.",
  },
  {
    id: "large-screen-layout",
    date: "2026-11-14",
    kind: "improved",
    title: "Looks right on big screens",
    summary:
      "On a large screen, tag names fit on their cards, a habit's Edit and Delete sit with the writing, and notes, lists, the calendar, and the home page use the extra width.",
  },
  {
    id: "mood-check-in",
    date: "2026-11-14",
    kind: "improved",
    title: "Moods that fit your day",
    summary:
      "You can add your own mood from the picker and log it for today. Once today is logged, you can change the mood or the note on the Moods page.",
  },
  {
    id: "phone-layout",
    date: "2026-11-12",
    kind: "improved",
    title: "Easier to use on a phone",
    summary:
      "On a phone, the account line sits under the wordmark, a note's heading is no longer cut off, and habit check-offs and note tag filters are easier to tap.",
  },
  {
    id: "note-into-task",
    date: "2026-11-11",
    kind: "new",
    title: "Make a task from a note",
    summary:
      "You can make a task from a note you already wrote. It starts with the note's title, the task links back to the note, and the note lists the tasks that came from it.",
  },
  {
    id: "note-actions",
    date: "2026-11-11",
    kind: "new",
    title: "More you can do with a note",
    summary:
      "A note has a quiet menu: turn it into a habit, put it on a calendar day, pin or archive it, copy it as text or Markdown, or print it.",
  },
  {
    id: "calendar-day-links",
    date: "2026-11-11",
    kind: "new",
    title: "Calendar day links",
    summary:
      "A day on the calendar opens the note, task, habit, or mood it shows. The date on a note, task, mood, or habit opens that day.",
  },
  {
    id: "calendar-finished-tasks",
    date: "2026-11-11",
    kind: "improved",
    title: "Finished tasks on the day you finish them",
    summary:
      "Finished tasks now show on the calendar on the day you finish them, marked done. A task that was also due on another day still shows on that day, marked done too.",
  },
  {
    id: "shared-tags-notes-tasks",
    date: "2026-11-10",
    kind: "new",
    highlight: true,
    title: "Tags now work across Notes and Tasks",
    summary:
      "One tag can gather your notes and tasks: you can add tags to a task, filter tasks by tag, and open either list from the Tags page, which shows how many notes and tasks use each tag. Deleting a tag that is still in use shows a clearer message.",
  },
  {
    id: "updates-view",
    date: "2026-11-10",
    kind: "new",
    title: "Updates",
    summary: "Coming Soon is now Updates, where you can see what's new and what's coming.",
  },
  {
    id: "plain-first-run-copy",
    date: "2026-11-09",
    kind: "improved",
    title: "A clearer welcome and plainer starter notes",
    summary:
      "The first-run welcome is clearer, and the Start Here note and sample notes, habits, and tasks are rewritten in plain language.",
  },
  {
    id: "settings-page",
    date: "2026-11-09",
    kind: "new",
    title: "Settings",
    summary:
      "You can change your password, update your email and confirm the new address, and pick an avatar. You can also choose the page that opens after login, a 12- or 24-hour clock, and the hour when your habit and mood day rolls over.",
  },
  {
    id: "privacy-and-terms",
    date: "2026-11-09",
    kind: "new",
    title: "Privacy Policy and Terms",
    summary:
      "The Privacy Policy and Terms are published. You can open them from signup and from Settings.",
  },
  {
    id: "account-deletion",
    date: "2026-11-09",
    kind: "new",
    title: "Delete your account",
    summary:
      "You can delete your account from Settings. You confirm with your current password and the word DELETE, and your notes, tags, habits, tasks, and moods are removed.",
  },
] as const satisfies readonly ProductUpdate[];

export const comingSoon: readonly PlannedUpdate[] = [
  {
    id: "phone-apps",
    title: "Phone apps",
    summary: "Prysmic is coming to iPhone and Android.",
  },
];

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** `2026-11-10` → `Nov 10, 2026`, without shifting the day across time zones. */
export function formatUpdateDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const month = MONTHS[Number(match[2]) - 1];
  const day = Number(match[3]);
  if (!month || day < 1 || day > 31) return isoDate;
  return `${month} ${day}, ${match[1]}`;
}

let publishedCache: readonly ProductUpdate[] | null = null;

/** Shipped entries, newest first. Same-day entries keep the order they are written in. */
export function publishedUpdates(): readonly ProductUpdate[] {
  if (publishedCache) return publishedCache;
  publishedCache = productUpdates
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      if (a.entry.date === b.entry.date) return a.index - b.index;
      return a.entry.date < b.entry.date ? 1 : -1;
    })
    .map(({ entry }) => entry);
  return publishedCache;
}

export type PublicChangelogEntry = {
  id: string;
  date: string;
  kind: UpdateKind;
  title: string;
  summary: string;
  highlight: boolean;
  action: UpdateAction | null;
};

export type PublicChangelogPlan = {
  id: string;
  title: string;
  summary: string;
};

export type PublicChangelog = {
  updates: PublicChangelogEntry[];
  comingSoon: PublicChangelogPlan[];
};

/** Plain changelog for a public page. Import this instead of copying the list. */
export function toPublicChangelog(): PublicChangelog {
  return {
    updates: publishedUpdates().map((entry) => ({
      id: entry.id,
      date: entry.date,
      kind: entry.kind,
      title: entry.title,
      summary: entry.summary,
      highlight: entry.highlight === true,
      action: readUpdateAction(entry),
    })),
    comingSoon: comingSoon.map((item) => ({
      id: item.id,
      title: item.title,
      summary: item.summary,
    })),
  };
}
