# Trachun

Monorepo for parsing Serbian fiscal receipts (PURS / QR) and syncing categorized expenses to [Zenmoney](https://zenmoney.ru/), with a Next.js web app, optional Telegram bot, optional QR decode microservice, and DynamoDB for per-user state.

## Prerequisites

- **Node.js** 20 or newer  
- **npm** (workspaces)  
- **Docker** (optional but recommended for DynamoDB Local and the QR service)

## Configuration

1. Copy the template and edit values:

   ```bash
   cp .env.example .env
   ```

2. Keep **`.env` at the repository root**. Next.js (`apps/web`) loads it via `@next/env` in `apps/web/next.config.ts`.

3. **`TOKEN_ENCRYPTION_KEY`** must be 64 hex characters (32 bytes). Generate one with:

   ```bash
   openssl rand -hex 32
   ```

   In **production**, this variable is required. In non-production, the app can fall back to a dev-only placeholder if unset (not safe for real data).

---

## Development (recommended: services in Docker, app on the host)

This matches a typical workflow: DynamoDB Local and the QR reader run in containers; you run the web app and bot on your machine with `localhost` URLs.

### 1. Start backing services

```bash
docker compose up -d dynamodb-local qr-reader
```

Or use the npm alias:

```bash
npm run compose:up
```

- **DynamoDB Local** listens on `http://localhost:8000`.  
- **QR reader** listens on `http://localhost:8001` (optional; set `QR_SERVICE_URL` / `QR_SERVICE_SECRET` in `.env` to match `docker-compose.yml`).

### 2. Install dependencies

From the **repository root**:

```bash
npm install
```

### 3. Configure `.env`

At minimum for a working session and encrypted tokens:

- `TOKEN_ENCRYPTION_KEY` — 64 hex chars (see above).  
- `DYNAMODB_ENDPOINT=http://localhost:8000` — use DynamoDB Local.  
- `DYNAMODB_TABLE_PREFIX=trachun_` — default; must match the table name you create.

Optional but useful:

- `OPENAI_API_KEY` — line-item categorization (otherwise categories default to a generic bucket).  
- `QR_SERVICE_URL` / `QR_SERVICE_SECRET` — enable `/api/qr/decode` when the QR compose service is up.  
- Zenmoney is usually configured through the **web UI** (personal API token) or Telegram; legacy OAuth env vars are optional.

The web app **auto-creates** the `trachun_main` table on first DynamoDB use when `DYNAMODB_ENDPOINT` is set and `NODE_ENV` is not `production`. You can still create it explicitly:

```bash
npm run ddb:create-tables
```

### 4. Run the Next.js app

```bash
npm run dev
```

Open **http://localhost:3000**. The first load hits `/api/session/bootstrap`, which provisions an anonymous user in DynamoDB.

### 5. Optional: Telegram bot (local)

The bot calls your Next.js API using `TRACHUN_WEB_BASE_URL` and a shared secret. It loads the **same repo-root `.env`** as the web app (see `apps/telegram-bot/src/load-root-env.ts`).

Set in root `.env` (or export when starting the bot):

- `TELEGRAM_BOT_TOKEN` — from [@BotFather](https://t.me/BotFather).  
- `TELEGRAM_WEBHOOK_SECRET` — long random string; must match `TELEGRAM_WEBHOOK_SECRET` used by the web app.  
- `TRACHUN_WEB_BASE_URL=http://localhost:3000` — base URL of the web app.

Then:

```bash
npm run bot:dev
```

The bot uses **long polling** (`bot.launch()`). Link a chat using a token from the web UI, then configure Zenmoney and accounts via the bot commands. A **QR photo** or **`/url`** triggers parse+categorize on the server; the bot sends a **line-by-line preview** (items and categories) before you run **`/submit`** to post to Zenmoney.

---

## Development — full stack with `docker compose` (web + DB + QR)

The `web` service in `docker-compose.yml` builds `apps/web/Dockerfile` and reads root `.env`. Inside the Compose network, **`localhost` does not reach other containers**. Use service hostnames:

| Variable | Value inside Compose |
|----------|----------------------|
| `DYNAMODB_ENDPOINT` | `http://dynamodb-local:8000` |
| `QR_SERVICE_URL` | `http://qr-reader:8001` |
| `NEXT_PUBLIC_APP_URL` | Your public URL if you expose the app, or `http://localhost:3000` for local port mapping |

Example one-off override:

```bash
DYNAMODB_ENDPOINT=http://dynamodb-local:8000 QR_SERVICE_URL=http://qr-reader:8001 docker compose up --build web
```

(Prefer a dedicated `.env` fragment or compose `environment:` block for anything you run repeatedly.)

The **Telegram bot** should still run on the host (or another host) with `TRACHUN_WEB_BASE_URL` pointing at wherever the web app is reachable.

---

## Production

### DynamoDB

- **Do not set `DYNAMODB_ENDPOINT`** so the AWS SDK uses real AWS DynamoDB in `AWS_REGION`.  
- Create a table with the same layout as local: partition key `pk` (String), sort key `sk` (String), **PAY_PER_REQUEST** billing. The physical name is `${DYNAMODB_TABLE_PREFIX}main` (default **`trachun_main`**).

Example with Terraform (see `infra/terraform/main.tf`):

```bash
cd infra/terraform
terraform init
terraform apply
```

Grant the web runtime IAM permissions for `dynamodb:GetItem`, `PutItem`, `UpdateItem`, `DeleteItem`, `Query`, etc. on that table (scope to least privilege for your access patterns).

### Environment variables (web)

| Variable | Production notes |
|----------|------------------|
| `NODE_ENV` | `production` (set by your host or container image). |
| `TOKEN_ENCRYPTION_KEY` | **Required** — 64 hex chars; no dev fallback. |
| `DYNAMODB_ENDPOINT` | **Unset** — use AWS. |
| `AWS_REGION` | Region of the DynamoDB table. |
| `NEXT_PUBLIC_APP_URL` | Public HTTPS origin of the site (OAuth redirects, links). |
| `ZENMONEY_*` / `OPENAI_*` / `QR_*` / `TELEGRAM_*` | Set as needed for the features you enable. |

Provide AWS credentials via the usual mechanisms (ECS task role, EC2 instance profile, `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`, etc.).

### Build and run the web app

From the repo root:

```bash
npm install
npm run build
npm run start -w @trachun/web
```

`next start` listens on port **3000** by default (`PORT` can override).

### Docker image (web only)

The multi-stage `apps/web/Dockerfile` builds the workspace and runs `npm run start -w @trachun/web`. Build from the **repository root** so the context includes workspaces:

```bash
docker build -f apps/web/Dockerfile -t trachun-web .
```

Pass production `.env` or orchestrator secrets at run time; ensure DynamoDB and other URLs are correct for the container network (same rule as Compose: use internal hostnames when the app talks to sidecars).

### Telegram bot in production

Build and run the bot as a separate process or container:

```bash
cd apps/telegram-bot
npm install
npm run build
TELEGRAM_BOT_TOKEN=… TELEGRAM_WEBHOOK_SECRET=… TRACHUN_WEB_BASE_URL=https://your-app.example npm run start
```

From the monorepo root (after `npm install` at root):

```bash
npm run build -w @trachun/telegram-bot
TELEGRAM_BOT_TOKEN=… TELEGRAM_WEBHOOK_SECRET=… TRACHUN_WEB_BASE_URL=https://your-app.example npm run start -w @trachun/telegram-bot
```

`TRACHUN_WEB_BASE_URL` must be the **public** base URL of the deployed Next app. The secret must match the web app’s `TELEGRAM_WEBHOOK_SECRET`.

---

## Customizing categories and OpenAI classification

### Category list

Line-item categories drive the receipt preview dropdown, the optional OpenAI classifier, DynamoDB cache keys, and the bracketed hint appended to each line in the Zenmoney transaction comment (e.g. `[groceries]`).

1. Edit **`apps/web/src/config/categories.ts`**.
2. Change the **`CATEGORIES`** array: each entry is a `CategoryDefinition` with:
   - **`id`** — stable machine id (lowercase slug is a good convention). Used in API payloads, cache, and comments.
   - **`label`** — text shown in the web UI (and should stay readable for you).
   - **`description`** (optional) — included in the classifier prompt as non-exhaustive examples for that category (see `categoryCatalog` in `classifyUnknownItems`).
3. Set **`DEFAULT_CATEGORY_ID`** to an **`id` that exists** in `CATEGORIES`. That id is used when OpenAI is disabled, the model returns invalid JSON, or a returned `categoryId` is not in the allowed set.

After you **rename or remove** an `id`, existing rows in DynamoDB may still hold the old `categoryId` in the per-item cache (`ITEM#…` keys under each user). Stale values are still accepted at submit time; refresh or ignore until natural cache turnover, or clear those items in DynamoDB if you need a hard reset.

### OpenAI prompt and model

Automatic categorization runs in **`apps/web/src/lib/categorize.ts`** (`classifyUnknownItems`).

- **Model** — `OPENAI_MODEL` in `.env` (default `gpt-4o-mini` in `apps/web/src/lib/env.ts`). Set in root `.env` like other web variables.
- **User prompt** — built in `classifyUnknownItems`: allowed ids, a category catalog (id, label, description), an explicit note that examples are **not exhaustive**, and the JSON shape `{"items":[{"name","categoryId"}]}`.
- **System message** — the `messages` array passed to `chat.completions.create`; adjust the `system` role string if you want stricter JSON, locale hints, or receipt-specific rules.
- **Temperature** — the `temperature` argument on the same call (default `0.2`).

The function receives the live **`CATEGORIES`** array from `config/categories.ts`, so new ids you add there are automatically included in the “allowed category ids” segment of the prompt. Rebuild or restart the dev server after edits.

If **`OPENAI_API_KEY`** is unset, every unknown line gets **`DEFAULT_CATEGORY_ID`** without calling the API.

---

## Useful npm scripts (repo root)

| Script | Purpose |
|--------|---------|
| `npm run dev` | Next.js dev server (`apps/web`). |
| `npm run build` | Production build of the web app. |
| `npm run lint` | Lint the web app. |
| `npm run test` | Run web workspace tests (Vitest). |
| `npm run ddb:create-tables` | Create `trachun_main` on DynamoDB Local (optional if auto-create is enabled). |
| `npm run compose:up` | Start `dynamodb-local` and `qr-reader` in the background. |
| `npm run bot:dev` | Telegram bot with `tsx watch`. |

---

## Project layout (short)

- `apps/web` — Next.js UI and API routes.  
- `apps/telegram-bot` — Telegraf bot calling the web API.  
- `services/qr-reader` — Python/FastAPI QR decode service.  
- `packages/shared` — Shared TypeScript types.  
- `scripts/create-ddb-tables.mjs` — DynamoDB Local table bootstrap.  
- `infra/terraform` — Minimal DynamoDB table sketch for AWS.
