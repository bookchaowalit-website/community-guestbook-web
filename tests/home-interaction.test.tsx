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
