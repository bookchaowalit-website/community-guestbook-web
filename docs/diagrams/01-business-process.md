# 01 — Business process (As-Is / To-Be)

Guestbook คือเดโมสมุดเยี่ยมที่เก็บเฉพาะใน localStorage ของเบราว์เซอร์ผู้เยี่ยมชม: เซ็นชื่อ (ไม่เกิน 60 ตัวอักษร) พร้อมข้อความ (ไม่เกิน 500) เก็บล่าสุด 40 รายการ และลบได้ ผู้เยี่ยมชมคนอื่นไม่เห็นรายการ และ `/api/mcp` (edge runtime) มี tool เดียวคือ `get_app_info`

Last reviewed: 2026-11-28 · commit `d089393`

## As-Is (จากโค้ดวันนี้)

```mermaid
flowchart LR
  PUSH["push to main"] --> CI["CI: shared Node workflow + security scan"]
  PUSH -->|"Vercel Git link builds main, production updates when the build succeeds, verified 2026-11-28"| VERCEL["Vercel project"]
  VERCEL -->|"production = main HEAD 26d06f9, latest deploy via Vercel Git, verified 2026-11-28"| SITE["live site"]
  SITE --> PAGE["app/page.tsx client page, as in main"]
  PAGE --> LOAD{"localStorage guestbook-v2 readable and valid?"}
  LOAD -->|"no, bad JSON or blocked"| EMPTYB["empty book"]
  LOAD -->|yes| LIST["entries via parseEntries: bad shape, repeated ids dropped, max 40"]
  EMPTYB --> VIEW["entries newest first with date"]
  LIST --> VIEW
  VIEW --> SIGN["visitor enters name and note"]
  SIGN --> VAL{"signEntry: both visible after trim and invisible-char strip?"}
  VAL -->|no| ERR["error: add both a name and a note"]
  VAL -->|yes| ADDN["clip to 60 and 500, new entry first, keep newest 40"]
  ADDN --> WRITE["save book to localStorage"]
  VIEW --> RM["Remove, toast with Undo: restoreEntry"]
  RM --> DEL["remove: filter by id"]
  DEL --> WRITE
  DEL --> UNDO["Undo in toast: restoreEntry before its old neighbour, else at the end"]
  UNDO --> WRITE
  WRITE --> STALE["no storage listener: other open tabs keep their copy until reload and may overwrite"]
  WRITE -->|"storage blocked or full"| MEM["kept in memory for this visit only"]
  SRV["server request error: instrumentation onRequestError"] -. "only if DSN set, same scrub" .-> SENTRY
  PAGE -. "error, only if NEXT_PUBLIC_SENTRY_DSN set" .-> SENTRY["Sentry, errors only: beforeSend drops request, user, breadcrumbs, extra, stack vars and URL queries"]
  MCPCALL["MCP client POST /api/mcp, edge runtime"] --> MCP{"handleRpc in lib/mcp.ts"}
  MCP -->|"initialize, ping, tools/list"| INFO["answers"]
  MCP -->|"tools/call get_app_info"| APP["static app descriptor, no entries"]
  MCP -->|"unknown tool or method, bad JSON, invalid request"| RPCERR["JSON-RPC error"]
```

Sources: `app/page.tsx`, `lib/guestbook.ts`, `lib/use-stored-state.ts`, `lib/mcp.ts`, `app/api/mcp/route.ts`, `lib/sentry.ts`, `PRODUCT.md`, `docs/UPGRADE-PLAN.md`

ข้อเท็จจริงสำคัญจากโค้ด:

- ไม่มีกำแพงสาธารณะ การดูแล (moderation) หรือบัญชี: การล้างข้อมูลไซต์ลบสมุดทั้งหมด (`PRODUCT.md`)
- key ของ localStorage คือ `guestbook-v2` (`STORAGE_KEY` ใน `app/page.tsx`)
- ข้อยกเว้นของ "อยู่ในเบราว์เซอร์เท่านั้น": ถ้าตั้ง `NEXT_PUBLIC_SENTRY_DSN` รายงานข้อผิดพลาดที่ผ่าน `scrubEvent` ใน `lib/sentry.ts` จะถูกส่งไป Sentry; ไม่ส่ง tracing หรือ replay

## To-Be

To-Be จาก `docs/UPGRADE-PLAN.md` §Backlog (ไม่มี diagram ใหม่ เพราะเป็นรายการปรับปรุงเล็ก ไม่เปลี่ยนโครงสร้างกระบวนการ):

- P2: แก้ entry ในที่เดิม (ปัจจุบันลบได้อย่างเดียว)
- P1: Playwright smoke test การเซ็นสมุด เมื่อ CI มี browser runner
- P2: export สมุดเป็น JSON หรือหน้าพิมพ์

## Gap

| ID | As-Is → To-Be | Status | Owner | Evidence |
|---|---|---|---|---|
| G1 | push ไป main ไม่ deploy (Vercel link ชี้ repo เดิม deploy ด้วย CLI) → Vercel Git เชื่อม repo นี้ push แล้ว deploy | done | owner | `PRODUCT.md` §Live URL and deploy state (owner action D9, เขียนไว้ 2026-10-23); Vercel API 2026-11-28: project `bookchaowalit-guestbook-frontend` Git link → `bookchaowalit-website/community-guestbook-web`, production branch `main` |
| G2 | ลบได้อย่างเดียว → แก้ entry ในที่เดิม | todo | claude | `docs/UPGRADE-PLAN.md` §Backlog P2 |
| G3 | ไม่มี browser smoke test ใน CI → Playwright smoke การเซ็นสมุด | todo | claude | `docs/UPGRADE-PLAN.md` §Backlog P1; ไม่มี playwright ใน `package.json` |
| G4 | ไม่มี export → export สมุดเป็น JSON หรือหน้าพิมพ์ | todo | claude | `docs/UPGRADE-PLAN.md` §Backlog P2 |

## Open questions

- เรื่อง deploy ไม่มีคำถามค้าง: Vercel Git link ชี้ repo นี้ branch `main` (ตรวจ 2026-11-28) production = main HEAD 26d06f9
