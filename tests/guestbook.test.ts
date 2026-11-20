import { describe, expect, it } from "vitest";
import { MAX_ENTRIES, MAX_NAME, entriesNoun, parseEntries, signEntry, type Entry, removeEntry } from "@/lib/guestbook";

describe("signEntry", () => {
  it("rejects blank names or notes", () => {
    expect(signEntry([], " ", "hi", "1", 0)).toHaveProperty("error");
    expect(signEntry([], "Ann", "  ", "1", 0)).toHaveProperty("error");
  });

  it("trims, truncates, and prepends the newest entry", () => {
    const first = signEntry([], " Ann ", " hello ", "1", 10) as Entry[];
    const second = signEntry(first, "x".repeat(MAX_NAME + 20), "again", "2", 20) as Entry[];
    expect(first).toEqual([{ id: "1", name: "Ann", message: "hello", at: 10 }]);
    expect(second[0].id).toBe("2");
    expect(second[0].name).toHaveLength(MAX_NAME);
  });

  it("keeps at most MAX_ENTRIES entries", () => {
    let entries: Entry[] = [];
    for (let i = 0; i < MAX_ENTRIES + 5; i++) entries = signEntry(entries, "A", "B", String(i), i) as Entry[];
    expect(entries).toHaveLength(MAX_ENTRIES);
    expect(entries[0].id).toBe(String(MAX_ENTRIES + 4));
  });
});

describe("parseEntries", () => {
  it("handles missing, corrupt, and partially invalid storage", () => {
    expect(parseEntries(null)).toBeNull();
    expect(parseEntries("nope")).toBeNull();
    expect(parseEntries(JSON.stringify([{ id: "1", name: "A", message: "B", at: 1 }, { id: 2 }]))).toEqual([{ id: "1", name: "A", message: "B", at: 1 }]);
  });
});

describe("removeEntry", () => {
  it("removes only the matching entry and keeps order", () => {
    const entries = [
      { id: "a", name: "A", message: "1", at: 1 },
      { id: "b", name: "B", message: "2", at: 2 },
      { id: "c", name: "C", message: "3", at: 3 },
    ];
    expect(removeEntry(entries, "b").map((entry) => entry.id)).toEqual(["a", "c"]);
    expect(removeEntry(entries, "missing")).toEqual(entries);
  });
});

describe("edge cases", () => {
  it("drops stored entries whose timestamp would make toISOString() throw", () => {
    const raw = JSON.stringify([
      { id: "a", name: "A", message: "hi", at: 1e20 },
      { id: "b", name: "B", message: "hi", at: 1710000000000 },
    ]);
    const parsed = parseEntries(raw) ?? [];
    expect(parsed.map((entry) => entry.id)).toEqual(["b"]);
    expect(() => parsed.forEach((entry) => new Date(entry.at).toISOString())).not.toThrow();
  });

  it("drops repeated ids and accepts a leading BOM", () => {
    const one = { id: "a", name: "A", message: "hi", at: 1 };
    expect(parseEntries(`﻿${JSON.stringify([one, one])}`)).toEqual([one]);
  });

  it("rejects invisible-only names or notes and never clips an emoji in half", () => {
    expect(signEntry([], "​", "hello", "x", 1)).toHaveProperty("error");
    expect(signEntry([], "Ann", "﻿‍", "x", 1)).toHaveProperty("error");
    const signed = signEntry([], `${"n".repeat(MAX_NAME - 1)}😀`, "hi", "x", 1) as Entry[];
    expect(signed[0].name).toBe("n".repeat(MAX_NAME - 1));
  });

  it("pluralizes the device counter", () => {
    expect(entriesNoun(1)).toBe("entry");
    expect(entriesNoun(0)).toBe("entries");
  });
});

describe("restoreEntry and formatSigned", () => {
  const a = { id: "a", name: "A", message: "1", at: 0 };
  const b = { id: "b", name: "B", message: "2", at: 0 };
  const c = { id: "c", name: "C", message: "3", at: 0 };
  it("puts an entry back before its old neighbour, at the end when it had none, and never twice", async () => {
    const { restoreEntry } = await import("@/lib/guestbook");
    expect(restoreEntry([a, c], b, "c").map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(restoreEntry([a, b], c, null).map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(restoreEntry([a, b], c, "gone").map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(restoreEntry([a, b], b, null)).toEqual([a, b]);
  });
  it("formats a timestamp as a calendar date in the browser's own time zone", async () => {
    const { formatSigned } = await import("@/lib/guestbook");
    const saved = process.env.TZ;
    try {
      // 00:30 on 19 Nov in Bangkok is still 18 Nov in UTC: the reader sees the day they signed.
      process.env.TZ = "Asia/Bangkok";
      expect(formatSigned(Date.UTC(2026, 10, 18, 17, 30))).toBe("19 Nov 2026");
      process.env.TZ = "America/New_York";
      expect(formatSigned(Date.UTC(2026, 10, 18, 3, 0))).toBe("17 Nov 2026");
    } finally {
      if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved;
    }
  });
});
