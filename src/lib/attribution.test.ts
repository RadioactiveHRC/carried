import { describe, expect, it } from "vitest";
import {
  attribute,
  countSessions,
  countWordChanges,
  personFromUser,
  type Person,
  type RevisionInput,
} from "./attribution";

// Fixture people. Bo's email is hidden, like Google often does.
const ava: Person = { key: "ava@school.org", name: "Ava", email: "ava@school.org" };
const bo: Person = personFromUser({ displayName: "Bo" });
const cy: Person = { key: "cy@school.org", name: "Cy", email: "cy@school.org" };

/** Make a revision at a given time (minutes after a fixed start). */
function rev(id: string, minutes: number, author: Person, text: string): RevisionInput {
  const time = new Date(Date.UTC(2026, 11, 20, 12, 0) + minutes * 60_000).toISOString();
  return { id, modifiedTime: time, author, text };
}

describe("countWordChanges", () => {
  it("counts added and removed words", () => {
    expect(countWordChanges("", "one two three")).toEqual({ added: 3, removed: 0 });
    expect(countWordChanges("one two three", "one three")).toEqual({ added: 0, removed: 1 });
    expect(countWordChanges("the cat sat", "the dog sat down")).toEqual({ added: 2, removed: 1 });
  });

  it("ignores whitespace-only changes", () => {
    expect(countWordChanges("a b", "a   b\n")).toEqual({ added: 0, removed: 0 });
  });

  it("counts a re-punctuated word as 1 removed + 1 added", () => {
    expect(countWordChanges("hello world", "hello world.")).toEqual({ added: 1, removed: 1 });
  });

  it("returns zero for identical text", () => {
    expect(countWordChanges("same text", "same text")).toEqual({ added: 0, removed: 0 });
  });
});

describe("personFromUser", () => {
  it("keys by email when Google shows it", () => {
    expect(personFromUser({ displayName: "Ava", emailAddress: "Ava@School.org" })).toEqual({
      key: "ava@school.org",
      name: "Ava",
      email: "ava@school.org",
    });
  });

  it("falls back to display name when the email is hidden", () => {
    expect(personFromUser({ displayName: "Bo" })).toEqual({ key: "Bo", name: "Bo", email: undefined });
  });

  it("handles a missing user", () => {
    expect(personFromUser(undefined).key).toBe("Unknown editor");
  });
});

describe("attribute", () => {
  const history = [
    rev("1", 0, ava, "Intro paragraph about climate"), // Ava: +4
    rev("2", 10, bo, "Intro paragraph about climate. Data shows warming"), // Bo: "climate"->"climate." (+1 -1), +3
    rev("3", 120, ava, "Intro paragraph about climate. Data shows warming. Conclusion here"), // Ava: "warming"->"warming." (+1 -1), +2
    rev("4", 130, cy, "Intro about climate. Data shows warming. Conclusion here"), // Cy: -1
  ];

  it("credits added and removed words to the right person", () => {
    const { people } = attribute(history);
    const byKey = Object.fromEntries(people.map((p) => [p.key, p]));
    expect(byKey["ava@school.org"]).toMatchObject({ wordsAdded: 7, wordsRemoved: 1, revisions: 2 });
    expect(byKey["Bo"]).toMatchObject({ wordsAdded: 4, wordsRemoved: 1, revisions: 1 });
    expect(byKey["cy@school.org"]).toMatchObject({ wordsAdded: 0, wordsRemoved: 1, revisions: 1 });
  });

  it("keys a person with a hidden email by display name", () => {
    const { people } = attribute(history);
    const boStats = people.find((p) => p.name === "Bo")!;
    expect(boStats.key).toBe("Bo");
    expect(boStats.email).toBeUndefined();
  });

  it("gives shares that add up to 1, biggest contributor first", () => {
    const { people } = attribute(history);
    const total = people.reduce((sum, p) => sum + p.share, 0);
    expect(total).toBeCloseTo(1);
    expect(people[0].key).toBe("ava@school.org");
    expect(people[0].share).toBeCloseTo(7 / 11);
  });

  it("starts a new session after a 30-minute gap", () => {
    const { people } = attribute(history);
    const avaStats = people.find((p) => p.key === "ava@school.org")!;
    expect(avaStats.editSessions).toBe(2); // minute 0 and minute 120
    expect(countSessions([0, 29 * 60_000, 58 * 60_000])).toBe(1); // gaps of 29 min each
    expect(countSessions([0, 31 * 60_000])).toBe(2);
    expect(countSessions([])).toBe(0);
  });

  it("records first and last edit times", () => {
    const { people } = attribute(history);
    const avaStats = people.find((p) => p.key === "ava@school.org")!;
    expect(avaStats.firstEdit).toBe(history[0].modifiedTime);
    expect(avaStats.lastEdit).toBe(history[2].modifiedTime);
  });

  it("sorts out-of-order revisions before diffing", () => {
    const shuffled = [history[2], history[0], history[3], history[1]];
    expect(attribute(shuffled)).toEqual(attribute(history));
  });

  it("gives nobody credit for the baseline when history is truncated", () => {
    const { people, events } = attribute(history.slice(1), { truncated: true });
    // Revision 2 is now just the starting point, so Bo gets nothing.
    expect(people.find((p) => p.name === "Bo")).toBeUndefined();
    expect(events).toHaveLength(2);
    const avaStats = people.find((p) => p.key === "ava@school.org")!;
    expect(avaStats.wordsAdded).toBe(3);
  });

  it("emits one timeline event per credited revision", () => {
    const { events } = attribute(history);
    expect(events.map((e) => [e.personKey, e.wordsAdded, e.wordsRemoved])).toEqual([
      ["ava@school.org", 4, 0],
      ["Bo", 4, 1],
      ["ava@school.org", 3, 1],
      ["cy@school.org", 0, 1],
    ]);
  });

  it("handles empty input", () => {
    expect(attribute([])).toEqual({ people: [], events: [] });
    expect(attribute([], { truncated: true })).toEqual({ people: [], events: [] });
  });
});
