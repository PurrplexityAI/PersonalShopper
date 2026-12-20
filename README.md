# Personal Shopper

> A multi-tenant pantry inventory, cadence-driven shopping list, and multimodal AI grocery assistant built with Nuxt 4, Prisma 8 (PostgreSQL RLS), Auth0, and Cloudflare Workers.

Personal Shopper helps shared households track pantry staples, scan receipts and cupboards with vision AI, predict replenishment needs with adaptive frequency learning, and manage supermarket runs from a mobile-first PWA.

## Architecture & Engineering Highlights

- **Applied AI with Deterministic Guardrails**:
  - **Two-Stage Vision & Reconciliation Pipeline** (`server/utils/aiScan.ts`): Extracts UK grocery items from receipt/cupboard photos using strict JSON schemas (structured response), short-circuits reconciliation when the pantry is empty, and deterministically enforces 1:1 matching and deduplication.
  - **Batched Auto-Completion** (`server/utils/autoComplete.ts`): Classifies pantry items into UK supermarket aisles and standard cadences in a single batched LLM call to minimise RPM.
  - **Resilience & Observability** (`server/utils/ai.ts`): Implements bounded exponential backoff + jitter on upstream `503` demand spikes, paired with gated structured token-usage telemetry.
- **Model Context Protocol (MCP) for AI Agents** Uses `@nuxtjs/mcp-toolkit` 1.0 and Zod, protected by built-in OAuth 2.1.
- **Atomic AI Cost Containment & Metering** (`server/utils/usage.ts`, `migrations/`):
  - Enforces per-user and global free-tier ceilings inside `SECURITY DEFINER` PostgreSQL functions using `pg_advisory_xact_lock` so concurrent requests cannot race past quotas.
  - Attributes household member usage to the household owner (`billingUserId` vs. `consumingUserId`), consumes quota *before* invoking external AI APIs with idempotent `usage.undo()` rollback on failure, and serialises client telemetry to `{ percentUsed }`.
- **Multi-Tenant Security & Edge Lifecycle** (`prisma/contract.prisma`, `server/utils/prismaClient.ts`, `app/utils/apiFetch.ts`):
  - Enforces tenant isolation at the database layer via PostgreSQL Row-Level Security (`@@rls`) and a least-privilege `web_app` role bound lazily per request (`set_config('app.user_id', $1, false)`).
  - Uses a lazy `pg.Client` interceptor so non-DB requests never open a socket, with deterministic `ctx.waitUntil` cleanup on Cloudflare Workers.
  - Cookie-free Auth0 Bearer JWT authentication with in-flight token refresh deduplication and single `401` retry to keep future Capacitor/native builds viable.
- **Agentic SDLC Guardrails**:
  - Project-specific agent skill (`.agents/skills/metered-features/SKILL.md`) codifying the exact patterns for adding metered AI features without introducing quota races or RLS leaks.
  - Mechanical ESLint rules (`vue/no-restricted-class` in `eslint.config.mjs`) banning raw Tailwind colour utilities and sub-scale text classes so coding agents stay on Nuxt UI design tokens.

## 📱 Mobile Showcase & Key Interactions

Below are live captures of key interactions running on mobile emulation:

| 1. Smart Frequency Learning | 2. Pantry Filter & Search | 3. Checklist & Trip History |
| :---: | :---: | :---: |
| ![Smart Frequency Anomaly Prompt](docs/assets/demo/anomaly-prompt.gif) | ![Pantry Filter and Search](docs/assets/demo/pantry-filter.gif) | ![Checking and Unchecking Shopping Items](docs/assets/demo/shopping-toggle.gif) |
| **Adaptive Cadence Prompt**<br>Adding an item earlier than planned triggers anomaly detection, allowing one-tap frequency learning. | **Instant Mobile Search**<br>Instant filtering across pantry inventory and aisles with the illuminated mobile search action. | **One-Tap Checkoff & History**<br>Purchased items trigger celebration confetti and organize into collapsible session history. |

## Features

- **AI Receipt & Cupboard Scanning**: Snap photos of grocery receipts, fridge shelves, or cupboards to extract items, reconcile against existing pantry stock, and batch-update inventory.
- **AI Item Auto-Completion**: Automatically infers the UK supermarket aisle and typical replenishment cadence when adding new items.
- **Cadence-Driven Suggestions & Smart Frequency Learning**: Tracks replenishment cycles (daily through annual) and uses burn-ratio EWMA + anomaly prompts to adapt cadences to real consumption.
- **AI Agent Integration (MCP)**: Connect external AI assistants (Claude, Gemini, ChatGPT, Cursor, etc.) via OAuth 2.1 to read pantry/suggestions, add/check off/remove shopping list items (with smart frequency anomaly steering), dismiss suggestions, and edit pantry items — controlled per household from Settings.
- **Multi-User Shared Households**: Invite household members via QR code or shareable link, with full PostgreSQL RLS tenant isolation and member leave/lifecycle management.
- **Metered AI Usage Dashboard**: Tracks monthly AI quota consumption with graceful limit alerts and zero raw-limit leakage to the client.
- **Interactive Shopping List & Pantry**: Organised by UK supermarket aisles with stock alerts, one-tap check-off, session history, and undo support.
- **Mobile-First PWA & Onboarding**: Installable SPA with an extensible onboarding flow, in-app Messenger webview detection, and Capacitor mobile readiness.

## Tech Stack

- **Framework**: [Nuxt 4.7.1](https://nuxt.com/) (SPA mode with Nitro server engine)
- **UI & Design**: [Nuxt UI 4.11.2](https://ui.nuxt.com/), [Tailwind CSS v4](https://tailwindcss.com/), [Canvas Confetti](https://github.com/catdad/canvas-confetti)
- **State Management**: [Pinia](https://pinia.vuejs.org/) via `@pinia/nuxt`
- **AI & Agent Integration**: OpenAI-compatible SDK (`openai`) with structured JSON Schema outputs, multimodal vision, and custom retry/telemetry wrappers; [@nuxtjs/mcp-toolkit](https://mcp-toolkit.nuxt.dev/) (`1.0` beta) + [Zod](https://zod.dev/) for OAuth 2.1 MCP tools
- **Authentication**: [Auth0](https://auth0.com/) (`@auth0/auth0-vue` + `@auth0/auth0-api-js`) cookie-free Bearer JWT flow
- **Database & ORM**: [Prisma 8](https://www.prisma.io/) (`@prisma/orm-postgres`) with PostgreSQL Row-Level Security & Supabase local dev
- **Edge Deployment & CI/CD**: [Cloudflare Workers](https://workers.cloudflare.com/) via [Wrangler](https://developers.cloudflare.com/workers/wrangler/) + GitHub Actions
- **Testing & Verification**: [Vitest](https://vitest.dev/) (`unit` + `nuxt` projects), [Playwright](https://playwright.dev/) (`e2e`), ESLint 10, and TypeScript 6


## Project Structure

```text
PersonalShopper/
├── .agents/skills/        # Project-specific coding agent skills (manage-mcp, metered-features, prisma-8)
├── .github/workflows/     # Production build, test, migration, and Cloudflare deploy workflow
├── app/                   # Nuxt 4 frontend application
│   ├── components/        # Nuxt UI components (Pantry, Shopping List, AI Scan, Onboarding, Modals)
│   ├── middleware/        # Global auth & Messenger webview detection middleware
│   ├── pages/             # Household, Invite/Join, Auth callback, and Settings/Usage pages
│   ├── stores/            # Pinia stores (pantry, aiScan, onboarding)
│   └── utils/             # Cadence & EWMA frequency math, API fetch client, PWA helpers
├── migrations/            # Prisma 8 migrations (RLS policies, web_app role, advisory-locked quota RPCs)
├── prisma/                # Prisma 8 contract definition (contract.prisma, contract.json)
├── server/                # Nitro server engine
│   ├── api/               # Household-scoped, invite, AI scan/auto-complete, auth bridge, and usage API routes
│   ├── assets/prompts/    # Versioned system prompt templates for vision, reconciliation, and classification
│   ├── mcp/               # Nuxt MCP Toolkit server config (OAuth 2.1) and auto-discovered agent tools
│   └── utils/             # Shared pantry services, AI pipelines, atomic usage metering, Auth0 & MCP auth, lazy edge DB client
├── shared/                # Shared TypeScript models, DTOs, UK supermarket aisles, and burn-ratio/anomaly math
├── supabase/              # Local Supabase development configuration
├── test/                  # Separated Vitest suites: unit/, nuxt/, and e2e/ (Playwright)
├── nuxt.config.ts         # Nuxt 4 configuration (SPA mode, runtimeConfig, Cloudflare preset)
├── eslint.config.mjs      # ESLint 10 rules including design-token guardrails
└── wrangler.json          # Cloudflare Workers deployment configuration
```

## Getting Started

These instructions assume a Windows development environment using `cmd` as the terminal.

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- `npm`

### Installation

Clone the repository and install dependencies:

```shell
git clone https://github.com/PurrplexityAI/PersonalShopper.git
cd PersonalShopper
npm install
npx nuxt prepare
npx playwright install
```

### Environment Configuration

Copy the example environment configuration:

```shell
copy .env.example .env
copy .env.example .env.test
```

`.env` is used by the application and `.env.test` is used by the test suite. Configure both if you are running the test suite.

Configure your PostgreSQL connection strings:

- `NUXT_DATABASE_URL`: Session-capable PostgreSQL connection string for the application. See 'Database Security' below before configuring.
- `NUXT_DIRECT_URL`: Direct PostgreSQL connection (port 5432) used by Prisma 8 CLI for contracts and migrations.

#### Auth0 Setup

Create an Auth0 **API** (`RS256`, offline access enabled) and an **SPA Application** (`authorization_code` + rotating `refresh_token`, callback URL `<origin>/auth/callback`, allowed logout/web origin `<origin>`), then set:
- `NUXT_PUBLIC_AUTH0_DOMAIN`
- `NUXT_PUBLIC_AUTH0_CLIENT_ID`
- `NUXT_PUBLIC_AUTH0_AUDIENCE`

#### MCP (AI Agents) Setup

For remote MCP OAuth 2.1 discovery and token signing in production (optional in local dev):
- `NUXT_PUBLIC_SITE_URL`: Public origin URL advertised in RFC 9728 / RFC 8414 metadata.
- `NUXT_MCP_SECRET`: Random secret (>= 32 characters) used to sign MCP OAuth tokens and the short-lived browser session bridge cookie.

### Database Setup & Migrations

Once your `.env` connection strings are configured, apply the committed Prisma 8 migrations to provision your database tables:

```shell
npx prisma db migrate
```

To verify that your database schema and contract marker are in sync:

```shell
npx prisma db verify
```

#### Database Security

Once the database has been deployed, create the application database user.

```sql
CREATE USER app WITH PASSWORD '<strong-password>';
GRANT web_app TO app;
```

Use that login in `NUXT_DATABASE_URL` on a session-capable pooler (port `5432`).

#### Modifying the Schema (Development)

If you modify the data model in `prisma/contract.prisma`:

1. **Emit contract artifacts** (re-generates TypeScript types and contract JSON):
   ```shell
   npx prisma contract emit
   ```
2. **Plan and apply a new migration**:
   ```shell
   npx prisma migration plan --name <migration_name>
   npx prisma db migrate
   ```
   *(For rapid local prototyping without committing migration packages, use `npx prisma db update`).*

### Development Mode

Start the Nuxt 4 development server:

```shell
npm run dev
```

- Accessible at: `http://localhost:3000`

### Running Automated Tests

Run the complete test suite (unit + E2E browser tests):

```shell
npm test
```

You can also run specific test suites individually:

- **Unit Suite (Vitest — Node)**: Verifies pure cadence math, frequency algorithms, repository logic, and household invite/lifecycle services:
  ```shell
  npm run test:unit
  ```
- **Nuxt Runtime & Component Suite (Vitest + `@nuxt/test-utils`)**: Verifies AI vision/reconciliation pipelines, batched auto-completion, quota metering, Cloudflare Workers DB lifecycle, Pinia stores, and component interactions:
  ```shell
  npm run test:nuxt
  ```
- **End-to-End Mobile Suite (Vitest + Playwright)**: Verifies live mobile browser flows, user interactions, and UI reactivity using `@nuxt/test-utils/e2e`:
  ```shell
  npm run test:e2e
  ```

  For running the E2E test suite, create a dedicated test user in Auth0, add `http://localhost:3001/auth/callback` to **Allowed Callback URLs**, and set `TEST_AUTH_EMAIL` and `TEST_AUTH_PASSWORD` in `.env.test`.
  
- **Regenerate Showcase GIFs**: Re-records the key interaction flows on mobile emulation and compiles high-quality, palette-optimized GIFs for the documentation:
  ```shell
  npm run showcase:generate
  ```

### Code Quality & Type Checking

Run ESLint and TypeScript compilation checks:

```shell
npm run lint
npm run typecheck
```

### Production Build & Edge Deployment

Production deployments are triggered manually from the GitHub Actions UI (**Actions → Deploy Production → Run workflow**) via [`.github/workflows/deploy-production.yml`](.github/workflows/deploy-production.yml).

Configure a **`production`** GitHub Environment (**Settings → Environments**) with:
- **Secrets**: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `NUXT_DIRECT_URL` (for Prisma migrations). Worker runtime secrets such as `NUXT_DATABASE_URL` and `NUXT_MCP_SECRET` are preserved in Cloudflare across deploys.
- **Variables**: `NUXT_PUBLIC_AUTH0_DOMAIN`, `NUXT_PUBLIC_AUTH0_CLIENT_ID`, `NUXT_PUBLIC_AUTH0_AUDIENCE`, and `NUXT_PUBLIC_SITE_URL` (baked into the build / runtime configuration).

For local builds or dev Worker deploys:

```shell
npm run build
npm run deploy:dev
```


## Roadmap

For upcoming features, UX improvements, architectural refactoring, and known technical trade-offs, see [ROADMAP.md](ROADMAP.md).

## Copyright & License

Copyright (C) 2026 Alexander Ali.

This project is licensed under the terms of the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0).
