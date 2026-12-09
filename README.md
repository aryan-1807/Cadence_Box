# CadenceBox — Distributed Email Scheduler & Campaign Automation

CadenceBox is a full-stack **Distributed Email Scheduler & Campaign Automation** platform built with **TypeScript, Express.js, BullMQ, Redis, PostgreSQL (Prisma), Elasticsearch, Nodemailer (Ethereal & custom SMTP), Google OAuth 2.0, Slack OAuth v2, and Next.js 14 + Tailwind CSS**.

Designed around **zero-cron delayed job scheduling**, **crash-safe restart persistence**, **atomic Redis Lua rate limiting**, **race-free sender spacing**, **horizontal worker concurrency**, and **real-time Slack alerts on quota exhaustion**.

---

## Architecture Overview

```
                      ┌──────────────────────────────────────────────┐
                      │              Next.js 14 Web App              │
                      │  (Dashboard, Compose, RichText, CSV Parser)  │
                      └──────────────────────┬───────────────────────┘
                                             │ HTTP / REST + Cookies
                                             ▼
                      ┌──────────────────────────────────────────────┐
                      │           CadenceBox Express API             │
                      │  - Google OAuth 2.0 & Local Auth             │
                      │  - Slack OAuth v2 Integration                │
                      │  - Multi-Sender Mailbox Provisioning         │
                      │  - Batch Scheduling & Attachment Ingestion   │
                      │  - BullMQ Dashboard (/ops/queues)            │
                      └──────────────┬───────────────┬───────────────┘
                                     │               │
               Prisma PostgreSQL tx  │               │ Enqueue Delayed Job
                                     ▼               ▼
                 ┌───────────────────────┐       ┌────────────────────────┐
                 │     PostgreSQL 16     │       │     Redis 7 (AOF)      │
                 │  - users              │       │  - BullMQ Delayed ZSET │
                 │  - sender_mailboxes   │       │  - Lua Spacing Locks   │
                 │  - dispatch_batches   │       │  - Lua Hourly Windows  │
                 │  - outbound_messages  │       │  - Dedup Alert Keys    │
                 │  - rate_limit_events  │       └───────────┬────────────┘
                 └───────────▲───────────┘                   │
                             │                               │ Worker Pop
                             │                               ▼
                      ┌──────┴───────────────────────────────────────┐
                      │            BullMQ Outbound Worker            │
                      │                                              │
                      │ 1. Atomic SQL Claim (SCHEDULED -> PROCESSING)│
                      │ 2. SpacingCoordinator (Redis Lua inter-delay)│
                      │ 3. QuotaWindowGuard (Redis Lua hourly limit) │
                      │    └─ On Limit: Reschedule + Slack Alert     │
                      │ 4. Ethereal Multi-Sender SMTP Dispatch       │
                      │ 5. Elasticsearch Document Synchronization    │
                      └──────────────┬───────────────────────────────┘
                                     │
                    ┌────────────────┴────────────────┐
                    ▼                                 ▼
         ┌─────────────────────┐           ┌─────────────────────┐
         │ Ethereal Mailer API │           │ Elasticsearch 8.15  │
         │ (SMTP + Test Links) │           │ (Fuzzy Multi-Match) │
         └─────────────────────┘           └─────────────────────┘
```

### 1. Strict Zero-Cron Scheduling
- **No cron libraries or recurring polling loops:** `node-cron`, `agenda`, `crontab`, and `node-schedule` are completely absent from both dependencies and application code.
- When `POST /api/dispatches` schedules a campaign of $N$ recipients, PostgreSQL persists a parent `DispatchBatch` and $N$ individual `OutboundMessage` rows inside a single database transaction.
- The dispatch time for recipient $i$ ($0 \le i < N$) is mathematically calculated as:
  $$\text{scheduledFor}_i = \max(\text{now}, \text{scheduledStartAt}) + i \times \text{effectiveDelayMs}$$
- Each message is enqueued directly into BullMQ (`outbound-dispatch`) as a native delayed job with `jobId = outboundMessage.id` and `delay = Math.max(0, scheduledFor - Date.now())`. BullMQ manages delayed execution internally in Redis via sorted sets (`ZSET`) evaluated by Redis event notifications without any cron runner.

### 2. Restart Persistence & Crash Recovery
- **Redis AOF Durability:** `docker-compose.yml` configures Redis with `--appendonly yes --appendfsync everysec`. All delayed and waiting BullMQ jobs survive abrupt host crashes, Redis restarts, and container restarts.
- **Boot Reconciliation (`reconcileInterruptedJobs`):** On process startup (`backend/src/server.ts` and `backend/src/worker.ts`), a one-time boot recovery engine runs before traffic is accepted:
  1. Identifies any `PROCESSING` rows in PostgreSQL that were interrupted by an ungraceful shutdown (stale cutoff > 2 minutes) and resets them back to `SCHEDULED`.
  2. Scans all `SCHEDULED` messages in PostgreSQL and verifies their existence in BullMQ via `dispatchQueue.getJob(msg.id)`. Any missing job is immediately re-attached with its remaining delay and its original database UUID as `jobId`.
- **Atomic Idempotency Claim:** Before any email is transmitted via SMTP, the worker runs an atomic conditional PostgreSQL transition:
  ```sql
  UPDATE outbound_messages
  SET status = 'PROCESSING', updated_at = NOW()
  WHERE id = $outboundMessageId AND status = 'SCHEDULED'
  ```
  If zero rows are updated (e.g. concurrent worker collision or re-delivery), the worker aborts immediately. This guarantees **exactly-once execution**.

### 3. Concurrency, Inter-Email Spacing & Hourly Rate Limiting
- **Worker Concurrency:** Handled natively by BullMQ with `WORKER_CONCURRENCY` (default `5` parallel workers per node).
- **Inter-Email Spacing (`MIN_SEND_DELAY_MS`):** The system enforces a mandatory minimum delay (default `2000ms` / 2 seconds, or higher if configured per batch) between emails dispatched from the same sender mailbox.
  - `SpacingCoordinator` (`backend/src/engines/queue/spacing.coordinator.ts`) evaluates an atomic Redis Lua script against `cadence:spacing:{senderMailboxId}`.
  - If concurrent workers pick up jobs for the same sender, sequential timestamps are reserved atomically. If the gap exceeds 5 seconds, the worker releases the job back to BullMQ via `job.moveToDelayed(...)` and throws `DelayedError()`, freeing worker threads to process other mailboxes without blocking. Short gaps ($\le 5\text{s}$) sleep inline.
- **Atomic Redis Hourly Rate Limiting:**
  - `QuotaWindowGuard` (`backend/src/engines/queue/quota-window.guard.ts`) uses an atomic Redis Lua script (`CHECK_AND_INCREMENT_QUOTA_LUA`) to check and increment quotas in real-time across two keys:
    1. Per-sender hour window: `cadence:quota:sender:{senderMailboxId}:{YYYYMMDDHH}`
    2. Global system hour window: `cadence:quota:global:{YYYYMMDDHH}`
  - Both keys expire with a 2-hour TTL (`7200s`).
  - **Graceful Deferral (Never Drop Jobs):** When a sender reaches their hourly limit (e.g. 200/hr or custom batch limit), subsequent jobs are **not failed or discarded**. Instead, they are returned to `SCHEDULED` status, assigned sequential slots in the subsequent UTC hour bucket via an atomic overflow counter (`cadence:overflow:{senderId}:{nextHourBucket}`), and rescheduled with `job.moveToDelayed(rescheduleAt.getTime())`.

### 4. Live Slack OAuth Alerts on Rate Limit Hit
- Users can connect their Slack workspace through **Slack OAuth v2** (`/api/slack/connect` $\to$ `/api/slack/callback`).
- Encrypted bot tokens and incoming webhooks are securely stored in `slack_integrations`.
- The moment a sender mailbox exhausts its hourly allowance, `QuotaWindowGuard` fires `slackService.notifyRateLimitHit()`.
- **Deduplication:** A Redis key `cadence:slack-alerted:{senderId}:{hourBucket}` with `SET NX EX 3600` ensures that a Slack channel receives exactly **one alert per hourly window per sender**, preventing webhook throttling or channel spam when processing batches of 1,000+ emails.
- If Slack is disconnected or unconfigured, the scheduler continues operating flawlessly without throwing errors.

### 5. Multi-Sender Ethereal SMTP & Tracking
- **Multi-Sender Support:** Users can configure multiple sender mailboxes with distinct display names, SMTP hosts, ports, credentials, and custom hourly limits.
- **Automatic Provisioning:** On first login or through the Mailbox modal, CadenceBox automatically provisions real test accounts from [ethereal.email](https://ethereal.email) via the Nodemailer API if custom credentials are not provided.
- **AES-256-GCM Encryption:** All SMTP passwords and OAuth tokens are encrypted at rest using AES-256-GCM with authenticated tags.
- **Ethereal Preview URL:** Every sent message records its Nodemailer test preview URL (`https://ethereal.email/message/...`), viewable directly in the web UI.

### 6. Elasticsearch Full-Text Search with PostgreSQL Fallback
- Every scheduled, sent, and failed email is indexed in Elasticsearch (`cadence_messages`) with fields: `subject`, `recipientEmail`, `recipientName`, `senderEmail`, `textSnippet`, `trackingCode`, `status`, and timestamps.
- Dashboard searches execute multi-match fuzzy queries (`AUTO` fuzziness with field boost: `subject^3`, `recipientEmail^2`, `trackingCode^2`).
- If Elasticsearch is temporarily unreachable, the search service gracefully falls back to PostgreSQL `ILIKE` filtering without failing user requests.

### 7. Real-Time Queue Observability
- `@bull-board/express` is mounted at `/ops/queues`, providing a live UI to inspect active, waiting, delayed, completed, and failed BullMQ jobs.

---

## Features List

### Frontend (Next.js 14 App Router + Tailwind CSS)
- **Google OAuth 2.0 & Local Auth:** Clean login screen supporting both single-click Google Sign-In (with signed OAuth state and CSRF nonce cookie) and local email/password authentication.
- **Dashboard Workspace:**
  - Folders for **Scheduled** and **Sent** dispatches with real-time counters.
  - Live search input powered by Elasticsearch (with indicator badge).
  - Filter by sender mailbox and starred emails.
  - Message rows displaying recipient name, email, subject, text snippet, scheduled/sent timestamps, and status chips (`SCHEDULED`, `PROCESSING`, `SENT`, `FAILED`).
  - Star / unstar and archive actions with optimistic UI updates.
- **Rich Compose Workspace:**
  - Multi-sender `From:` dropdown selector with sender display name and email.
  - Multi-recipient chip input with validation, keyboard shortcuts (Enter/Comma), and overflow counting (`+N more`).
  - **Upload List (CSV/TXT):** Modal supporting drag-and-drop or file selection, displaying total valid emails parsed before importing into the recipient list.
  - **Inter-Email Delay & Hourly Limit:** Granular inputs for custom send delay in seconds (minimum 2s enforced) and maximum hourly volume per campaign.
  - **Schedule Later Popover:** Date and time picker to schedule campaigns into the future, or send immediately.
  - **TipTap Rich-Text Editor:** Toolbar supporting Bold, Italic, Underline, Strikethrough, Headings (H1/H2), Bullet/Numbered Lists, Text Alignment (Left/Center/Right), and raw HTML mode.
  - **File Attachments:** Multi-file drag-and-drop uploader with file size badges, deletion, and upload progress.
- **Sender Mailbox Manager:**
  - Modal to view all connected mailboxes.
  - One-click "Auto-provision Ethereal Account" or custom SMTP credential setup (Host, Port, User, Password, Hourly Limit Override).
- **Message Detail View:**
  - Header with sender avatar, recipient chip, and human-readable schedule/sent badges.
  - Full rendered HTML body inside a sandboxed container.
  - Attachment download chips.
  - Direct **"Open in Ethereal"** preview link for delivered messages.
  - Cancel / delete action for pending scheduled emails.

### Backend (Express + BullMQ + PostgreSQL + Redis + ES)
- Complete REST API with modular controllers, services, and route definitions.
- Zod schema validation on all inputs.
- Centralized error-handling middleware with structured error codes.
- Cookie-based JWT session authentication with HTTP-only cookies.
- BullMQ delayed job dispatcher with exponential retry backoff.
- Redis Lua spacing and hourly rate-limit guards.
- Boot recovery worker reconciliation.
- Multi-mailbox SMTP pooling with Nodemailer.
- Ethereal account auto-provisioning via API.
- ElasticSearch 8.x indexing and search client.
- Slack OAuth v2 client and rate-limit alert dispatcher.
- Full Bull-Board queue metrics dashboard at `/ops/queues`.

---

## Environment Variables Reference

A pre-configured template is available in `.env.example`. Create `.env` in the root (or `backend/.env`) and `frontend/.env.local`:

```bash
cp .env.example .env
```

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `NODE_ENV` | Application environment (`development` or `production`) | `development` |
| `PORT` | Backend HTTP port | `4000` |
| `BACKEND_URL` | Full backend URL | `http://localhost:4000` |
| `FRONTEND_URL` | Frontend URL (CORS origin & redirects) | `http://localhost:3000` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://cadence:cadence_dev_pass@localhost:5432/cadencebox?schema=public` |
| `REDIS_URL` | Redis connection string (BullMQ & Lua guards) | `redis://localhost:6379` |
| `ELASTICSEARCH_URL` | Elasticsearch endpoint | `http://localhost:9200` |
| `ELASTICSEARCH_INDEX` | Elasticsearch index name | `cadence_messages` |
| `JWT_SECRET` | Secret for signing user sessions and Slack state tokens (min 32 chars) | `replace_with_a_long_random_jwt_secret_at_least_32_chars` |
| `ENCRYPTION_KEY` | Hex or 32-char key for AES-256-GCM encryption of SMTP/OAuth secrets | `replace_with_a_32_char_secret_key_for_aes_gcm` |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID | `your_google_client_id.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 Client Secret | `your_google_client_secret` |
| `GOOGLE_REDIRECT_URI` | Google OAuth Redirect URI | `http://localhost:4000/api/auth/google/callback` |
| `SLACK_CLIENT_ID` | Slack App OAuth Client ID | `your_slack_client_id` |
| `SLACK_CLIENT_SECRET` | Slack App OAuth Client Secret | `your_slack_client_secret` |
| `SLACK_REDIRECT_URI` | Slack App OAuth Redirect URI | `http://localhost:4000/api/slack/callback` |
| `QUEUE_NAME` | BullMQ queue name | `outbound-dispatch` |
| `WORKER_CONCURRENCY` | Maximum concurrent worker jobs | `5` |
| `MIN_SEND_DELAY_MS` | Minimum milliseconds between sends from the same sender | `2000` |
| `MAX_EMAILS_PER_HOUR_PER_SENDER` | Default max hourly emails per sender | `200` |
| `GLOBAL_MAX_EMAILS_PER_HOUR` | Global safety cap across all senders | `1000` |
| `UPLOAD_DIR` | Directory for attachment uploads | `./uploads` |
| `RUN_EMBEDDED_WORKER` | Whether to run BullMQ worker inside the API process | `true` |
| `ETHEREAL_DEFAULT_USER` | (Optional) Seed Ethereal mailbox username | Leave empty to auto-provision |
| `ETHEREAL_DEFAULT_PASS` | (Optional) Seed Ethereal mailbox password | Leave empty to auto-provision |
| `ETHEREAL_SECOND_USER` | (Optional) Seed secondary Ethereal mailbox user | Leave empty to auto-provision |
| `ETHEREAL_SECOND_PASS` | (Optional) Seed secondary Ethereal mailbox pass | Leave empty to auto-provision |
| `NEXT_PUBLIC_API_URL` | Frontend API client base URL | `http://localhost:4000` |

---

## Setup & Running Locally

### Step 1: Start Core Infrastructure Services
Launch PostgreSQL 16, Redis 7 (with AOF enabled), and Elasticsearch 8.15 using Docker Compose:

```bash
docker compose up -d
```

Verify services are healthy:
```bash
docker compose ps
```

### Step 2: Configure Environment
Copy `.env.example` into `.env` (backend) and `frontend/.env.local`:
```bash
cp .env.example .env
cp .env.example backend/.env
echo "NEXT_PUBLIC_API_URL=http://localhost:4000" > frontend/.env.local
```

### Step 3: Setup & Launch Backend
```bash
cd backend
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run prisma:seed
npm run dev
```

*Note on BullMQ Worker:* By default, `RUN_EMBEDDED_WORKER=true` starts the worker within the main API server. If you prefer running the worker as a separate decoupled service (recommended in production), set `RUN_EMBEDDED_WORKER=false` and run:
```bash
npm run dev:worker
```

### Step 4: Setup & Launch Frontend
In a new terminal:
```bash
cd frontend
npm install
npm run dev
```

Visit the application at:
- **Web App:** [http://localhost:3000](http://localhost:3000)
- **API Health:** [http://localhost:4000/health](http://localhost:4000/health)
- **Live BullMQ Queue Dashboard:** [http://localhost:4000/ops/queues](http://localhost:4000/ops/queues)

---

## OAuth & Integration Setup Guides

### Google OAuth 2.0 Setup
1. Open the [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
2. Create an **OAuth 2.0 Client ID** of type **Web Application**.
3. Add **Authorized JavaScript origins**: `http://localhost:3000` and `http://localhost:4000`.
4. Add **Authorized redirect URIs**: `http://localhost:4000/api/auth/google/callback`.
5. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`.
6. Users can click **"Sign in with Google"** on the login page. (A local email/password login is also pre-seeded: `oliver.brown@cadencebox.demo` / `CadenceDemo#2026`).

### Slack OAuth v2 Setup (Rate Limit Alerts)
1. Open [Slack API Apps](https://api.slack.com/apps) and create a new App from scratch.
2. Under **OAuth & Permissions**, add the following **Bot Token Scopes**:
   - `chat:write`
   - `incoming-webhook`
3. Add the **Redirect URL**: `http://localhost:4000/api/slack/callback`.
4. Install the App to your workspace and copy the **Client ID** and **Client Secret** into `SLACK_CLIENT_ID` and `SLACK_CLIENT_SECRET` in `.env`.
5. In the CadenceBox web UI, click **"Connect Slack"** in the sidebar. Select a channel to authorize.
6. When an hourly rate limit is hit, an automated alert will be sent immediately to the selected channel with the sender name, hourly quota, UTC window, and the rescheduled timestamp.

### Multi-Sender Ethereal SMTP Testing
- CadenceBox connects to [Ethereal Email](https://ethereal.email), Nodemailer's fake SMTP service for testing.
- When new users log in or run `prisma:seed`, CadenceBox invokes the Nodemailer API to auto-generate unique Ethereal credentials.
- After an email is sent, the message detail page in the web app provides a direct link to view the rendered email, headers, and attachments on Ethereal.

---

## Deployment

For production deployments, run the API server and the BullMQ worker as separate processes against managed PostgreSQL, Redis (with AOF persistence enabled), and Elasticsearch.

### 1. Build Backend & Frontend
```bash
# Backend
cd backend
npm ci
npx prisma generate
npm run build

# Frontend
cd ../frontend
npm ci
npm run build
```

### 2. Configure Production Environment
Set `NODE_ENV=production` and provide strong, non-default secrets (the backend enforces explicit secrets in production and refuses to boot with development defaults):
- `JWT_SECRET` (minimum 16 characters; 32+ recommended)
- `ENCRYPTION_KEY` (minimum 16 characters; 32-char or 64-hex key for AES-256-GCM)
- `DATABASE_URL`, `REDIS_URL`, `ELASTICSEARCH_URL`
- `BACKEND_URL` and `FRONTEND_URL` set to your public HTTPS origins
- `GOOGLE_REDIRECT_URI` and `SLACK_REDIRECT_URI` updated to match `BACKEND_URL`
- `RUN_EMBEDDED_WORKER=false` on the API service so workers scale independently
- `NEXT_PUBLIC_API_URL` set to your public `BACKEND_URL` at frontend build time

### 3. Run Database Migrations & Start Services
```bash
# Apply migrations
cd backend
npx prisma migrate deploy

# Start API server
npm run start

# Start standalone BullMQ worker (separate container/process)
npm run start:worker

# Start Next.js frontend
cd ../frontend
npm run start
```

### 4. Reverse Proxy & Health Checks
- Route `/api/*`, `/ops/queues`, and `/health` to the backend service (`PORT`, default `4000`).
- Route all other traffic to the Next.js frontend (`3000`).
- Use `GET /health` for liveness/readiness probes.

---

## Architecture Notes & Trade-Offs

1. **Fixed UTC Hour Windows:** Rate limiting uses aligned UTC hour buckets (`YYYYMMDDHH`) rather than rolling sliding windows. This enables atomic, deterministic Redis counter management with automated TTL cleanup and zero clock drift issues across horizontal worker nodes.
2. **Slack Alert Deduplication:** Slack notifications are emitted once per `(senderMailbox, hourBucket)` when the limit threshold is crossed, rather than firing for every single overflowed email. This prevents hitting Slack API rate limits during large 1,000+ recipient dispatches.
3. **Local Filesystem for Attachments:** Attachment binaries are stored in the local `./uploads` directory with unique UUID prefixes and streamed through authenticated API routes. In multi-server production environments, this storage adapter can be swapped with AWS S3 or Google Cloud Storage without modifying database schemas or dispatch logic.
4. **Graceful Search Fallback:** Elasticsearch is used for high-performance fuzzy search and relevance ranking. If Elasticsearch is ever unreachable or indexing experiences latency, the search service transparently falls back to PostgreSQL `ILIKE` pattern queries so users never experience application downtime.

---

## Contributors

CadenceBox was co-created through joint engineering work across the distributed backend scheduler, Redis Lua rate-limiting engine, and full-stack Next.js dashboard:

- **[Aryan Anand](https://github.com/aryan-1807)** — Co-Creator
- **[Progoti Saha](https://github.com/progoti-saha)** — Co-Creator
