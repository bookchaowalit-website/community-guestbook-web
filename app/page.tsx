"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { AppFoot, AppTop, PlusIcon } from "@/components/app-shell";
import { MAX_ENTRIES, MAX_MESSAGE, MAX_NAME, entriesNoun, formatSigned, parseEntries, restoreEntry, signEntry, type Entry } from "@/lib/guestbook";
import { useStoredState } from "@/lib/use-stored-state";

const EMPTY: Entry[] = [];
const STORAGE_KEY = "guestbook-v2";

// beforeId: the entry that followed it when it was removed. nextId / prevId: the rows shown around it, for focus.
type RemovedEntry = { entry: Entry; beforeId: string | null; nextId?: string; prevId?: string };
type RemovedBatch = { entries: RemovedEntry[]; viaKeyboard: boolean };
const removedLabel = (entries: RemovedEntry[]) => (entries.length === 1 ? `Removed ${entries[0].entry.name}` : `Removed ${entries.length} entries`);

// randomUUID only exists in secure contexts (HTTPS/localhost) and newer browsers.
function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `entry-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// One line of the note per row (App shell rule); a longer note gets Show more.
function EntryNote({ body }: { body: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => { if (el.dataset.expanded !== "true") setClipped(el.scrollWidth > el.clientWidth); };
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    measure();
    // A web font that loads later can widen the text without resizing the box, so measure again then.
    let live = true;
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    const remeasure = () => { if (live) measure(); };
    fonts?.ready?.then(remeasure, () => {});
    fonts?.addEventListener?.("loadingdone", remeasure);
    return () => {
      live = false;
      observer?.disconnect();
      fonts?.removeEventListener?.("loadingdone", remeasure);
    };
  }, [body]);
  const long = expanded || clipped || body.includes("\n");
  return (
    <>
      <p ref={ref} id={id} className="as-row-detail" data-expanded={expanded ? "true" : undefined}>{body}</p>
      {long ? (
        <button type="button" className="as-plain as-row-more" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show less" : "Show more"}
        </button>
      ) : null}
    </>
  );
}

export default function Home() {
  const [entries, setEntries] = useStoredState(STORAGE_KEY, EMPTY, parseEntries);
  const [composing, setComposing] = useState(false);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  // Every removal still inside the Undo window: one Undo puts them all back where they were.
  const [removed, setRemovedState] = useState<RemovedBatch | null>(null);
  // The latest batch, so two removals before a re-render still both land in it.
  const removedRef = useRef<RemovedBatch | null>(null);
  const setRemoved = (batch: RemovedBatch | null) => { removedRef.current = batch; setRemovedState(batch); };
  const [toastFocused, setToastFocused] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const signRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const toastRef = useRef<HTMLDivElement>(null);
  const wasComposing = useRef(false);
  const focusNext = useRef<string[] | null>(null);

  // Opening the composer focuses the name; closing it returns focus to Sign the book.
  useEffect(() => {
    if (composing) nameRef.current?.focus();
    else if (wasComposing.current) signRef.current?.focus();
    wasComposing.current = composing;
  }, [composing]);
  useEffect(() => { if (removed?.viaKeyboard) undoRef.current?.focus(); }, [removed]);
  // After the toast closes, focus goes to the nearest row still shown, else Sign the book.
  useEffect(() => {
    const ids = focusNext.current;
    if (removed || !ids) return;
    focusNext.current = null;
    const rows = [...document.querySelectorAll<HTMLElement>(".as-row[data-entry]")];
    const row = ids.map((id) => rows.find((r) => r.dataset.entry === id)).find(Boolean);
    (row?.querySelector<HTMLButtonElement>(".as-danger") ?? signRef.current ?? nameRef.current)?.focus();
  }, [removed, entries]);
  // Reserve the toast's height at the bottom so a control focused behind it scrolls clear.
  const toastShown = removed !== null;
  useLayoutEffect(() => {
    const toast = toastRef.current;
    if (!toastShown || !toast) return;
    const rootStyle = document.documentElement.style;
    const reserve = () => rootStyle.setProperty("--as-toast-space", `${toast.offsetHeight + 32}px`);
    reserve();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(reserve) : null;
    observer?.observe(toast);
    return () => { observer?.disconnect(); rootStyle.removeProperty("--as-toast-space"); };
  }, [toastShown]);
  // The toast closes 6 s after the latest removal (each removal restarts it), but never while it holds focus.
  useEffect(() => {
    if (!removed || toastFocused) return;
    const timer = window.setTimeout(() => { removedRef.current = null; setRemovedState(null); }, 6000);
    return () => window.clearTimeout(timer);
  }, [removed, toastFocused]);

  function cancel() {
    setComposing(false);
    setName("");
    setMessage("");
    setError("");
  }
  function sign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = signEntry(entries, name, message, createId(), Date.now());
    if ("error" in next) { setError(next.error); return; }
    setEntries(next);
    setAnnouncement(`Signed as ${next[0].name}. Saved on this device.`);
    cancel();
  }
  function remove(entry: Entry, viaKeyboard: boolean) {
    const index = entries.findIndex((item) => item.id === entry.id);
    if (index < 0) return;
    setEntries((current) => current.filter((item) => item.id !== entry.id));
    const removal: RemovedEntry = { entry, beforeId: entries[index + 1]?.id ?? null, nextId: entries[index + 1]?.id, prevId: entries[index - 1]?.id };
    const removals = [...(removedRef.current?.entries ?? []), removal];
    setRemoved({ entries: removals, viaKeyboard });
    setAnnouncement(removals.length === 1 ? `Removed the entry signed by ${entry.name}. Undo is available for a few seconds.` : `Removed ${removals.length} entries. Undo is available for a few seconds.`);
  }
  function closeToast(ids?: string[]) {
    const last = removedRef.current?.entries.at(-1);
    // Dismissed: the row after the removed one, else the one before it.
    focusNext.current = ids ?? [last?.nextId, last?.prevId].filter((id): id is string => Boolean(id));
    setRemoved(null);
    setToastFocused(false);
  }
  function undo() {
    const removals = removedRef.current?.entries;
    if (!removals?.length) return;
    // Latest removal first: each goes back before the entry that followed it when it was removed. The book keeps
    // only the newest MAX_ENTRIES, so on a full book an entry older than all of them cannot come back: count
    // what really did, and say so.
    let back = new Set<string>();
    setEntries((current) => {
      const next = removals.reduceRight((list, { entry, beforeId }) => restoreEntry(list, entry, beforeId), current);
      back = new Set(removals.filter(({ entry }) => next.some((item) => item.id === entry.id) && !current.some((item) => item.id === entry.id)).map(({ entry }) => entry.id));
      return back.size ? next : current;
    });
    const restored = removals.filter(({ entry }) => back.has(entry.id));
    const full = `The book keeps only the newest ${MAX_ENTRIES} entries.`;
    if (!restored.length) setAnnouncement(removals.length === 1 ? `Could not restore the entry signed by ${removals[0].entry.name}. ${full}` : `Could not restore the ${removals.length} entries. ${full}`);
    else if (restored.length < removals.length) setAnnouncement(`Restored ${restored.length} of ${removals.length} entries. ${full}`);
    else setAnnouncement(removals.length === 1 ? `Restored the entry signed by ${restored[0].entry.name}.` : `Restored ${removals.length} entries.`);
    // Undone: back to the restored row the user removed last; nothing came back: next to where it was.
    const latest = restored.at(-1);
    closeToast(latest ? [latest.entry.id] : undefined);
  }

  const ready = name.trim() !== "" && message.trim() !== "";

  return (
    <div className="as">
      <a className="as-skip" href="#main">Skip to content</a>
      <AppTop name="Guestbook" tagline="Leave a note on this device" />

      <main id="main" className="as-page">
        <div className="as-head">
          <div>
            <h1>Guestbook</h1>
            <p>{`${entries.length} ${entriesNoun(entries.length)} on this device · newest ${MAX_ENTRIES} kept`}</p>
          </div>
          <div className="as-tools">
            {composing ? null : <button ref={signRef} type="button" className="as-button" onClick={() => setComposing(true)}><PlusIcon />Sign the book</button>}
          </div>
        </div>

        {composing ? (
          <form className="as-composer" onSubmit={sign} aria-label="Sign the book" noValidate>
            <label className="as-field">Your name
              <input ref={nameRef} value={name} onChange={(event) => { setName(event.target.value); setError(""); }} placeholder="How should we remember you?" maxLength={MAX_NAME} autoComplete="name" required aria-describedby={error ? "sign-error" : undefined} />
            </label>
            <label className="as-field">Your note
              <textarea value={message} onChange={(event) => { setMessage(event.target.value); setError(""); }} placeholder="Leave a sentence worth finding later" rows={3} maxLength={MAX_MESSAGE} required aria-describedby={error ? "sign-error" : undefined} />
            </label>
            {error ? <p id="sign-error" className="as-error" role="alert">{error}</p> : null}
            <div className="as-composer-foot">
              <span className="as-hint">Both fields are required. Up to {MAX_MESSAGE} characters.</span>
              <div className="as-composer-actions">
                <button type="button" className="as-plain" onClick={cancel}>Cancel</button>
                <button type="submit" className="as-button" disabled={!ready}>Sign</button>
              </div>
            </div>
          </form>
        ) : null}

        {entries.length ? (
          <ol className="as-list" aria-label="Entries, newest first">
            {entries.map((entry) => (
              <li className="as-row" key={entry.id} data-entry={entry.id}>
                <div>
                  <h2 className="as-entry-name">{entry.name}</h2>
                  <EntryNote body={entry.message} />
                  <p className="as-row-meta"><time dateTime={new Date(entry.at).toISOString()} suppressHydrationWarning>{formatSigned(entry.at)}</time></p>
                </div>
                <button type="button" className="as-plain as-danger" aria-label={`Remove the entry signed by ${entry.name}`} onClick={(event) => remove(entry, event.detail === 0)}>Remove</button>
              </li>
            ))}
          </ol>
        ) : (
          <div className="as-list as-empty">
            <strong>No entries yet</strong>
            Press Sign the book to leave the first note.
          </div>
        )}

        <p className="as-note">Saved in this browser only. No account, no inbox, no shared wall: entries are not sent anywhere.</p>
      </main>

      <p className="as-sr" role="status" aria-live="polite">{announcement}</p>
      {removed ? (
        <div
          ref={toastRef}
          className="as-toast"
          role="group"
          aria-label="Undo remove"
          onFocus={() => setToastFocused(true)}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setToastFocused(false); }}
          onKeyDown={(event) => { if (event.key === "Escape") closeToast(); }}
        >
          <span>{removedLabel(removed.entries)}</span>
          <button ref={undoRef} type="button" className="as-plain" onClick={undo} aria-label={removed.entries.length === 1 ? "Undo remove" : `Undo remove of ${removed.entries.length} entries`}>Undo</button>
        </div>
      ) : null}

      <AppFoot source="https://github.com/bookchaowalit-website/community-guestbook-web" />
    </div>
  );
}
