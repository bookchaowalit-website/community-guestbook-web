# Design

Since 2026-11-19 the guestbook uses the shared **App shell** (see `APP-SHELL.md`; `app/app-shell.css`
and `components/app-shell.tsx` are copied byte for byte from the reference app). It replaced the
earlier paper-ledger look, whose small uppercase labels, Avenir fallback fonts and low-contrast
placeholders failed the design floor.

- One column (`.as-page`): head (h1, count, **Sign the book**), the composer in place, the entries
  newest first, a note that everything stays in this browser.
- Geist via `next/font`, variable on `<html>`. Text ≥ 12px, controls ≥ 44px, 4.5:1 text contrast in
  light and dark, 3px focus ring, forced-colors support.
- Sign stays disabled until both fields have text; a rejected entry shows an error under the fields.
- Remove is undoable for a few seconds (toast with Undo); no confirm dialog.
- Site-only additions live at the end of `app/globals.css` (entry name as h2, hint and error lines).
