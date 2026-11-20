// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import { resetStoredCache } from "@/lib/use-stored-state";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
const $ = <T extends Element = HTMLElement>(selector: string) => host.querySelector(selector) as T | null;
const button = (text: string, scope: ParentNode = host) => [...scope.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(text)) as HTMLButtonElement;
const names = () => [...host.querySelectorAll(".as-row .as-entry-name")].map((h) => h.textContent);
const press = (el: Element, detail = 0) => act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true, detail })); });
function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function signAs(name: string, note: string) {
  press(button("Sign the book"));
  type($<HTMLInputElement>(".as-composer input")!, name);
  type($<HTMLTextAreaElement>(".as-composer textarea")!, note);
  press(button("Sign", $(".as-composer")!));
}

beforeEach(() => {
  localStorage.clear();
  resetStoredCache();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Home />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("signing", () => {
  it("opens focused, keeps Sign disabled until both fields have text, files the entry and returns focus", () => {
    press(button("Sign the book"));
    expect(document.activeElement).toBe($(".as-composer input"));
    const submit = button("Sign", $(".as-composer")!);
    expect(submit.disabled).toBe(true);
    type($<HTMLInputElement>(".as-composer input")!, "Ann");
    expect(submit.disabled).toBe(true);
    type($<HTMLTextAreaElement>(".as-composer textarea")!, "Hello from Bangkok");
    press(button("Sign", $(".as-composer")!));
    expect(names()).toEqual(["Ann"]);
    expect(host.textContent).toContain("1 entry on this device");
    expect(document.activeElement?.textContent).toContain("Sign the book");
    expect(JSON.parse(localStorage.getItem("guestbook-v2")!)[0]).toMatchObject({ name: "Ann", message: "Hello from Bangkok" });
  });

  it("shows an error instead of failing silently when the text is only invisible characters", () => {
    press(button("Sign the book"));
    type($<HTMLInputElement>(".as-composer input")!, "​");
    type($<HTMLTextAreaElement>(".as-composer textarea")!, "note");
    act(() => { $<HTMLFormElement>(".as-composer")!.requestSubmit(); });
    expect($('[role="alert"]')!.textContent).toContain("Add both a name and a note");
    expect(names()).toEqual([]);
    type($<HTMLInputElement>(".as-composer input")!, "Bo");
    expect($('[role="alert"]')).toBeNull();
  });

  it("Cancel closes without filing", () => {
    press(button("Sign the book"));
    type($<HTMLInputElement>(".as-composer input")!, "Never");
    press(button("Cancel"));
    expect($(".as-composer")).toBeNull();
    expect(host.textContent).toContain("No entries yet");
  });

  it("still signs without crypto.randomUUID (plain HTTP, older browsers)", () => {
    vi.stubGlobal("crypto", {});
    try {
      signAs("Cy", "no secure context");
      expect(JSON.parse(localStorage.getItem("guestbook-v2")!)[0].id).toMatch(/^entry-\d+-[a-z0-9]+$/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("removing", () => {
  it("removes with an Undo toast that puts the entry back in place and focuses it", () => {
    signAs("First", "one");
    signAs("Second", "two");
    signAs("Third", "three");
    press($('[aria-label="Remove the entry signed by Second"]')!);
    expect(names()).toEqual(["Third", "First"]);
    expect(document.activeElement).toBe(button("Undo"));
    press(button("Undo"));
    expect(names()).toEqual(["Third", "Second", "First"]);
    expect($(".as-toast")).toBeNull();
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Remove the entry signed by Second");
  });

  it("Escape dismisses the toast and focus moves to the next row", () => {
    signAs("A", "1");
    signAs("B", "2");
    press($('[aria-label="Remove the entry signed by B"]')!);
    act(() => { $(".as-toast")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect($(".as-toast")).toBeNull();
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Remove the entry signed by A");
  });

  it("the toast closes by itself after a few seconds when removed with the mouse", () => {
    vi.useFakeTimers();
    signAs("Only", "entry");
    press($('[aria-label="Remove the entry signed by Only"]')!, 1);
    expect($(".as-toast")).not.toBeNull();
    act(() => { vi.advanceTimersByTime(6100); });
    expect($(".as-toast")).toBeNull();
    expect(host.textContent).toContain("No entries yet");
    expect(document.activeElement?.textContent).toContain("Sign the book");
  });

  it("a note with a line break gets Show more / Show less", () => {
    signAs("Long", "line one\nline two");
    const more = button("Show more");
    expect(more.getAttribute("aria-expanded")).toBe("false");
    press(more);
    expect(button("Show less").getAttribute("aria-expanded")).toBe("true");
  });
});

describe("batch Undo", () => {
  afterEach(() => { vi.useRealTimers(); });
  // The book starts empty: sign three entries, so there are enough rows to remove two.
  beforeEach(() => {
    act(() => root.unmount());
    localStorage.setItem("guestbook-v2", JSON.stringify([1, 2, 3].map((n) => ({ id: `entry-${n}`, name: `Guest ${n}`, message: `Hello ${n}`, at: 1710000000000 + n }))));
    resetStoredCache();
    root = createRoot(host);
    act(() => root.render(<Home />));
  });
  // detail 0 = keyboard (Enter/Space) click, 1 = pointer click.
  const click = (el: Element, detail: number) => act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true, detail })); });
  const shownRows = () => [...host.querySelectorAll<HTMLElement>(".as-row[data-entry]")];
  const rowIds = () => shownRows().map((row) => row.getAttribute("data-entry"));
  const removeButton = (i: number) => shownRows()[i].querySelector<HTMLButtonElement>(".as-danger")!;
  const undoButton = () => host.querySelector<HTMLButtonElement>(".as-toast button")!;

  it("consecutive removes restore together with one Undo", () => {
    vi.useFakeTimers();
    const before = rowIds();
    expect(before.length).toBeGreaterThanOrEqual(3);
    click(removeButton(1), 1);
    act(() => { vi.advanceTimersByTime(4000); });
    click(removeButton(0), 1);
    expect(rowIds()).toEqual(before.slice(2));
    expect(host.querySelector(".as-toast span")!.textContent).toBe("Removed 2 entries");
    expect(undoButton().getAttribute("aria-label")).toBe("Undo remove of 2 entries");
    // The second removal restarted the 6 s window: 4 s later it is still open.
    act(() => { vi.advanceTimersByTime(4000); });
    click(undoButton(), 1);
    expect(rowIds()).toEqual(before);
    expect(host.querySelector(".as-toast")).toBeNull();
    expect(host.querySelector(".as-sr[role=status]")!.textContent).toBe("Restored 2 entries.");
  });

  it("keyboard remove focuses Undo", () => {
    const before = rowIds();
    click(removeButton(0), 0);
    expect(document.activeElement).toBe(undoButton());
    click(removeButton(0), 0);
    expect(document.activeElement).toBe(undoButton());
    click(undoButton(), 0);
    expect(rowIds()).toEqual(before);
    // Back on the restored row removed last (it was second in the list).
    expect(document.activeElement).toBe(removeButton(1));
  });

  it("Undo on a full book never claims a restore that did not happen", () => {
    act(() => root.unmount());
    // A full book: 40 entries, newest first.
    localStorage.setItem("guestbook-v2", JSON.stringify(Array.from({ length: 40 }, (_, i) => ({ id: `full-${i}`, name: `Guest ${i}`, message: "Hi", at: 1710000000000 - i }))));
    resetStoredCache();
    root = createRoot(host);
    act(() => root.render(<Home />));
    // Remove the oldest, then sign a new one: the book is full again with newer entries.
    click(removeButton(39), 1);
    signAs("Newcomer", "Fresh note");
    expect(rowIds()).toHaveLength(40);
    click(undoButton(), 1);
    expect(rowIds()).not.toContain("full-39");
    const status = host.querySelector(".as-sr[role=status]")!.textContent!;
    expect(status).not.toMatch(/^Restored/);
    expect(status).toContain("newest 40");
    expect(host.querySelector(".as-toast")).toBeNull();
  });

  it("a partial restore on a full book says how many came back", () => {
    act(() => root.unmount());
    localStorage.setItem("guestbook-v2", JSON.stringify(Array.from({ length: 40 }, (_, i) => ({ id: `full-${i}`, name: `Guest ${i}`, message: "Hi", at: 1710000000000 - i }))));
    resetStoredCache();
    root = createRoot(host);
    act(() => root.render(<Home />));
    click(removeButton(0), 1);
    click(removeButton(38), 1);
    signAs("Newcomer", "Fresh note");
    click(undoButton(), 1);
    expect(rowIds()).toContain("full-0");
    expect(rowIds()).not.toContain("full-39");
    expect(host.querySelector(".as-sr[role=status]")!.textContent).toMatch(/^Restored 1 of 2 entries\./);
  });
});

describe("no-op writes and late fonts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, "fonts");
  });
  const seed = (entries: object[]) => {
    act(() => root.unmount());
    localStorage.setItem("guestbook-v2", JSON.stringify(entries));
    resetStoredCache();
    root = createRoot(host);
    act(() => root.render(<Home />));
  };

  it("an Undo that restores nothing writes nothing (another tab's save survives)", () => {
    seed(Array.from({ length: 40 }, (_, i) => ({ id: `full-${i}`, name: `Guest ${i}`, message: "Hi", at: 1710000000000 - i })));
    const rows = () => [...host.querySelectorAll<HTMLElement>(".as-row[data-entry]")];
    act(() => { rows()[39].querySelector<HTMLButtonElement>(".as-danger")!.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })); });
    signAs("Newcomer", "Fresh note");
    const setItem = vi.spyOn(localStorage, "setItem");
    press(host.querySelector<HTMLButtonElement>(".as-toast button")!, 1);
    expect(setItem).not.toHaveBeenCalled();
  });

  it("measures again when fonts are ready or finish loading, so text a late font clips gets Show more", async () => {
    let fontsReady!: () => void;
    const ready = new Promise<void>((resolve) => { fontsReady = resolve; });
    const listeners: Record<string, () => void> = {};
    Object.defineProperty(document, "fonts", { configurable: true, value: { ready, addEventListener: vi.fn((type: string, fn: () => void) => { listeners[type] = fn; }), removeEventListener: vi.fn() } });
    let wide = 200;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("as-row-detail") ? wide : 200;
    });
    seed([{ id: "a", name: "Ann", message: "A note that fits with the fallback font", at: 1710000000000 }]);
    expect(button("Show more")).toBeUndefined();
    wide = 260;
    await act(async () => { fontsReady(); await ready; });
    expect(button("Show more")).toBeDefined();
    // A font that loads later still triggers a measure through loadingdone.
    seed([{ id: "b", name: "Bo", message: "Another note", at: 1710000000001 }]);
    wide = 200;
    act(() => { listeners.loadingdone(); });
    expect(button("Show more")).toBeUndefined();
    wide = 260;
    act(() => { listeners.loadingdone(); });
    expect(button("Show more")).toBeDefined();
  });
});

