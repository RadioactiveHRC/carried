// Pure logic for "who wrote what". No Drive calls in here, so every
// function can be unit-tested with made-up revisions.
import { diff_match_patch, DIFF_DELETE, DIFF_INSERT } from "diff-match-patch";

/** One teammate. `key` is how we tell people apart. */
export type Person = {
  key: string;
  name: string;
  email?: string;
};

/** The user info Google attaches to each revision. */
export type GoogleUser = {
  displayName?: string | null;
  emailAddress?: string | null;
};

/** One saved version of the doc: who saved it, when, and the full text. */
export type RevisionInput = {
  id: string;
  modifiedTime: string; // ISO date, e.g. "2026-12-20T15:04:00Z"
  author: Person;
  text: string;
};

/** What changed in one revision, credited to the person who saved it. */
export type EditEvent = {
  time: string;
  personKey: string;
  wordsAdded: number;
  wordsRemoved: number;
};

export type PersonStats = Person & {
  wordsAdded: number;
  wordsRemoved: number;
  share: number; // this person's part of all words added, from 0 to 1
  revisions: number;
  editSessions: number;
  firstEdit: string;
  lastEdit: string;
};

export type Analysis = {
  file: { id: string; name: string };
  revisionCount: number;
  truncated: boolean;
  people: PersonStats[];
  events: EditEvent[];
};

/** A gap longer than this starts a new edit session. */
export const SESSION_GAP_MS = 30 * 60 * 1000;

/**
 * Turn Google's user info into a Person.
 * Google often hides other people's email addresses, so we key people
 * by email when we have it and fall back to their display name.
 */
export function personFromUser(user: GoogleUser | null | undefined): Person {
  const email = user?.emailAddress?.trim().toLowerCase() || undefined;
  const name = user?.displayName?.trim() || email || "Unknown editor";
  return { key: email || name, name, email };
}

// ---------------------------------------------------------------------------
// Word diff
// ---------------------------------------------------------------------------

/** Split text into words and the whitespace between them. */
function tokenize(text: string): string[] {
  return text.match(/\s+|\S+/g) ?? [];
}

const isWord = (token: string) => !/^\s+$/.test(token);

// diff-match-patch compares characters. To compare *words*, we give each
// different word its own made-up character, diff those, then count words.
// (Characters 0xD800-0xDFFF are special in JavaScript strings, so we skip them.)
const MAX_UNIQUE_TOKENS = 55_000;
const codeFor = (index: number) => (index + 1 < 0xd800 ? index + 1 : index + 1 + 0x800);

/** Count words added and removed going from `before` to `after`. */
export function countWordChanges(before: string, after: string): { added: number; removed: number } {
  if (before === after) return { added: 0, removed: 0 };

  const dmp = new diff_match_patch();
  dmp.Diff_Timeout = 2; // seconds; big docs get a "good enough" diff

  const beforeTokens = tokenize(before);
  const afterTokens = tokenize(after);

  // Give every unique token a single character.
  const tokenToChar = new Map<string, string>();
  const charIsWord = new Map<string, boolean>();
  const encode = (tokens: string[]) =>
    tokens
      .map((token) => {
        let ch = tokenToChar.get(token);
        if (ch === undefined) {
          ch = String.fromCharCode(codeFor(tokenToChar.size));
          tokenToChar.set(token, ch);
          charIsWord.set(ch, isWord(token));
        }
        return ch;
      })
      .join("");

  const a = encode(beforeTokens);
  const b = encode(afterTokens);

  let added = 0;
  let removed = 0;

  if (tokenToChar.size < MAX_UNIQUE_TOKENS) {
    // Normal case: each character in the diff stands for one token.
    for (const [op, chunk] of dmp.diff_main(a, b, false)) {
      if (op === 0) continue;
      let words = 0;
      for (const ch of chunk) if (charIsWord.get(ch)) words++;
      if (op === DIFF_INSERT) added += words;
      if (op === DIFF_DELETE) removed += words;
    }
  } else {
    // Huge doc with too many different words: diff letters instead,
    // then count the words in each changed piece (a rough estimate).
    for (const [op, chunk] of dmp.diff_main(before, after)) {
      const words = chunk.split(/\s+/).filter(Boolean).length;
      if (op === DIFF_INSERT) added += words;
      if (op === DIFF_DELETE) removed += words;
    }
  }
  return { added, removed };
}

// ---------------------------------------------------------------------------
// Attribution
// ---------------------------------------------------------------------------

/**
 * Credit every revision's changes to the person who saved it.
 *
 * @param truncated true if older revisions were cut off. Then the first
 *   revision we have is just a starting point (a "baseline") and nobody
 *   gets credit for the text already in it.
 */
export function attribute(
  input: RevisionInput[],
  options: { truncated?: boolean } = {},
): { people: PersonStats[]; events: EditEvent[] } {
  // Google should send revisions in order, but sort to be safe.
  const revisions = [...input].sort((a, b) => a.modifiedTime.localeCompare(b.modifiedTime));

  const events: EditEvent[] = [];
  const people = new Map<string, PersonStats>();
  const editTimes = new Map<string, number[]>();

  // With a truncated history, start from the first revision's text.
  let previousText = "";
  let start = 0;
  if (options.truncated && revisions.length > 0) {
    previousText = revisions[0].text;
    start = 1;
  }

  for (const rev of revisions.slice(start)) {
    const { added, removed } = countWordChanges(previousText, rev.text);
    previousText = rev.text;

    events.push({ time: rev.modifiedTime, personKey: rev.author.key, wordsAdded: added, wordsRemoved: removed });

    let stats = people.get(rev.author.key);
    if (!stats) {
      stats = {
        ...rev.author,
        wordsAdded: 0,
        wordsRemoved: 0,
        share: 0,
        revisions: 0,
        editSessions: 0,
        firstEdit: rev.modifiedTime,
        lastEdit: rev.modifiedTime,
      };
      people.set(rev.author.key, stats);
      editTimes.set(rev.author.key, []);
    }
    stats.wordsAdded += added;
    stats.wordsRemoved += removed;
    stats.revisions += 1;
    stats.lastEdit = rev.modifiedTime; // revisions are sorted, so this is the latest
    editTimes.get(rev.author.key)!.push(Date.parse(rev.modifiedTime));
  }

  const totalAdded = [...people.values()].reduce((sum, p) => sum + p.wordsAdded, 0);
  for (const stats of people.values()) {
    stats.share = totalAdded > 0 ? stats.wordsAdded / totalAdded : 0;
    stats.editSessions = countSessions(editTimes.get(stats.key)!);
  }

  // Biggest contributor first.
  const sorted = [...people.values()].sort((a, b) => b.wordsAdded - a.wordsAdded);
  return { people: sorted, events };
}

// ---------------------------------------------------------------------------
// Timeline and "last-minute" flag (run in the browser)
// ---------------------------------------------------------------------------

/** One day on the timeline: words added that day, per person. */
export type DayRow = { day: string; total: number; byPerson: Record<string, number> };

/** The calendar day ("2026-12-20") a moment falls on in a time zone. */
export function dayIn(iso: string, timeZone: string): string {
  // The "en-CA" format happens to be YYYY-MM-DD, which sorts nicely.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(iso),
  );
}

/** The day after "YYYY-MM-DD". */
function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/**
 * Add up words per person per day, using the viewer's time zone so a
 * 11 PM edit lands on the right day. Days with no edits are filled in with 0.
 */
export function wordsPerDay(events: EditEvent[], timeZone: string): DayRow[] {
  if (events.length === 0) return [];
  const rows = new Map<string, DayRow>();
  for (const event of events) {
    const day = dayIn(event.time, timeZone);
    const row = rows.get(day) ?? { day, total: 0, byPerson: {} };
    row.byPerson[event.personKey] = (row.byPerson[event.personKey] ?? 0) + event.wordsAdded;
    row.total += event.wordsAdded;
    rows.set(day, row);
  }

  // Walk from the first day to the last, filling gaps.
  const days = [...rows.keys()].sort();
  const result: DayRow[] = [];
  for (let day = days[0]; day <= days[days.length - 1]; day = nextDay(day)) {
    result.push(rows.get(day) ?? { day, total: 0, byPerson: {} });
  }
  return result;
}

/** Flag someone if at least this share of their words came in the final 24 hours. */
export const LAST_MINUTE_SHARE = 0.5;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * For each person, what share of their added words came in the 24 hours
 * before the due date (from 0 to 1). People who added nothing get 0.
 */
export function lastMinuteShares(events: EditEvent[], due: Date): Map<string, number> {
  const dueMs = due.getTime();
  const total = new Map<string, number>();
  const late = new Map<string, number>();
  for (const event of events) {
    total.set(event.personKey, (total.get(event.personKey) ?? 0) + event.wordsAdded);
    const t = Date.parse(event.time);
    if (t > dueMs - DAY_MS && t <= dueMs) {
      late.set(event.personKey, (late.get(event.personKey) ?? 0) + event.wordsAdded);
    }
  }
  const shares = new Map<string, number>();
  for (const [key, words] of total) shares.set(key, words > 0 ? (late.get(key) ?? 0) / words : 0);
  return shares;
}

/** The keys of everyone who did 50%+ of their writing in the final 24 hours. */
export function lastMinuteFlags(events: EditEvent[], due: Date): Set<string> {
  const flagged = new Set<string>();
  for (const [key, share] of lastMinuteShares(events, due)) {
    if (share >= LAST_MINUTE_SHARE) flagged.add(key);
  }
  return flagged;
}

/** Count sessions: a new one starts after a gap of more than 30 minutes. */
export function countSessions(times: number[]): number {
  const sorted = [...times].sort((a, b) => a - b);
  let sessions = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (i === 0 || sorted[i] - sorted[i - 1] > SESSION_GAP_MS) sessions++;
  }
  return sessions;
}
