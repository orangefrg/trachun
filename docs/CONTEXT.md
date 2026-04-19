# Trachun — project context for future work

Serbian fiscal verification (PURS) → parse receipt → categorize → **Zenmoney** (tags, merchants, one transaction per merged line item). Monorepo: Next.js web app, Telegram bot, shared types, optional QR service, DynamoDB.

## Repo layout

| Path | Role |
|------|------|
| `apps/web/` | Next.js 15: UI, API routes, Zenmoney + receipt logic |
| `apps/telegram-bot/` | Telegraf; calls same APIs with shared secrets |
| `packages/shared/` | `ParsedReceipt`, `LineItem`, `CategoryDefinition`, etc. |
| `example.html` | **Root QA fixture**: English PURS shell + Cyrillic journal `<pre>` (Knockout spec table empty → journal parser). Regression test: `apps/web/src/lib/receipt/parse-example-html.test.ts` |
| `.env.example` | Env template; web loads via `@next/env` from **repo root** |

## Receipt parsing

- **Entry**: `apps/web/src/lib/receipt/fetch.ts` → `parsePursHtml` (`parse-html.ts`).
- **Paths**: (1) `table.invoice-table` with real `<td>` rows → `html-v1` + items from table. (2) Else longest `<pre>` → `parseJournalPreBlock` (`parse-journal-pre.ts`, version `journal-pre-v2`).
- **Journal lines**: Name line, next line three amounts (`цена`, `кол`, `укупно`). Product names **may start with digits** (`10G …`); do **not** skip them. Skip only **numeric-only** lines (`/^[\d.,:\s]+$/`) for pending names (PIB row, etc.).
- **Datetime**: `apps/web/src/lib/receipt/purs-datetime.ts` — Serbian `d.m.yyyy. H:mm:ss`, US-style SDC strings, ISO; `extractPurchasedAtFromJournalPre` reads `ПФР време:` from journal if label missing. `parse-html.ts` merges label + journal for `purchasedAt`. Wrong/missing parse used to default to **now** and broke Zenmoney transaction times.

## Zenmoney integration

- **Auth**: Personal API token (preferred) or OAuth; `apps/web/src/lib/repos/users.ts`, `resolveZenmoneyBearer` (`bearer.ts`).
- **Posting**: `apps/web/src/lib/zenmoney/client.ts` — `pushReceiptForZenmoneyUser`: merge lines by normalized name (`merge-lines.ts`), ensure tags (`category-sync.ts` + `tags-merchants.ts`), create/find merchant for shop, post **multiple** `transaction` objects in one `/v8/diff/`.
- **Fields**: `date` = local calendar day from `purchasedAt`; `created` / `changed` = receipt unix seconds (not “now”). `comment` + `payee` = item name; `merchant` = shop UUID; `tag` = `[uuid]` expense tag.
- **Bank IDs**: `incomeBankID` / `outcomeBankID` as strings; `opIncomeInstrument` / `opOutcomeInstrument` required — see `client.ts` / Zenmoney wiki.
- **Category map**: `UserRecord.zenmoneyTagMap` (`zm_tag_map` in Dynamo); cleared when token changes. Diff UI: `GET /api/zenmoney/category-diff`, `POST /api/zenmoney/category-sync`. Zen-only tag delete uses **`tag` array with `deleted: true`**, not only `deletion` envelope.
- **Debug HTTP**: `ZENMONEY_DEBUG_HTTP=1` — pretty-logs `/v8/diff` bodies + OAuth token responses (`bearer.ts`, `oauth.ts`). **Do not enable in prod** with sensitive logs.

## DynamoDB / idempotency

- Tables via `apps/web/src/lib/ddb.ts`, `tableName()` from `DYNAMODB_TABLE_PREFIX`.
- Receipt dedupe: `receiptFingerprint` (`fingerprint.ts`) — invoice + total + `purchasedAt` + URL (not full line list).

## API routes (web, selective)

- `/api/receipts/parse`, `/api/receipts/submit`
- `/api/zenmoney/*` — status, accounts, account save, OAuth, category-diff/sync
- Telegram: `/api/telegram/*` — webhook secret header checks

## Tests / tooling

- **Vitest**: `apps/web` may hit `ERR_REQUIRE_ESM` loading `vitest.config.ts` in some Node/workspace setups; `npx tsc --noEmit` is reliable. Quick parse checks: `npx tsx -e "…"` importing `./src/lib/receipt/parse-html.ts`.
- **Playwright**: `RECEIPT_USE_PLAYWRIGHT` for fetch when static HTML insufficient.

## Conventions (from user / project)

- Focused diffs; match existing style; avoid drive-by refactors.
- Code citations in chat: `` `start:end:path` `` fences on their own line.
- Year in user info is authoritative (e.g. 2026).

## Open / fragile areas

- Zenmoney `deletion` object class names vs `tag` soft-delete — validated for tags via `deleted: true`.
- `currentClientTimestamp` on diff body stays **wall now**; transaction times come from receipt.
- Journal `<pre>` with unusual HTML inside: cheerio `.text()` behavior is the source of truth for line splits.

---

*Update this file when architecture or env behavior changes materially.*
