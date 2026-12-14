# Personal Shopper

> A smart pantry inventory and cadence-driven shopping list web application built with Nuxt 4, Prisma 8, and deployed to  Cloudflare Workers.

Personal Shopper helps households track pantry staples, monitor stock levels, and predict replenishment needs with smart, frequency-based shopping suggestions.

## 📱 Mobile Showcase & Key Interactions

Below are live captures of key interactions running on mobile emulation:

| 1. Smart Frequency Learning | 2. Pantry Filter & Search | 3. Checklist & Trip History |
| :---: | :---: | :---: |
| ![Smart Frequency Anomaly Prompt](docs/assets/demo/anomaly-prompt.gif) | ![Pantry Filter and Search](docs/assets/demo/pantry-filter.gif) | ![Checking and Unchecking Shopping Items](docs/assets/demo/shopping-toggle.gif) |
| **Adaptive Cadence Prompt**<br>Adding an item earlier than planned triggers anomaly detection, allowing one-tap frequency learning. | **Instant Mobile Search**<br>Instant filtering across pantry inventory and categories with the illuminated mobile search action. | **One-Tap Checkoff & History**<br>Purchased items trigger celebration confetti and organize into collapsible session history. |

## Features

- **Cadence-Driven Suggestions**: Set replenishment cycles (daily, weekly, bi-weekly, monthly, or custom intervals). Personal Shopper automatically calculates when items are due or overdue.
- **Smart Frequency Learning**: Automatically tracks consumption patterns based on shopping frequency and cadence intervals.
- **Stock Tracking & Alerts**: Track in-stock vs. out-of-stock items; out-of-stock essentials are immediately flagged for purchase.
- **Interactive Shopping List**:
  - Add items directly or promote cadence suggestions with a single click.
  - Checking off an item automatically marks it in stock, records the purchase date, and resets its cadence timer.
  - Remove items without altering pantry stock history if you decide not to purchase them.
- **Full Pantry Management**: Categorize items, record custom units, specify quantities, and append item notes.
- **Responsive & Mobile Ready**: Single Page Application (SPA mode) optimized for mobile touch devices and prepared for Capacitor mobile compilation.

## Tech Stack

- **Framework**: [Nuxt 4.5.1](https://nuxt.com/) (configured in SPA mode with Nitro engine)
- **UI & Design**: [Nuxt UI 4.11.2](https://ui.nuxt.com/), [Tailwind CSS v4](https://tailwindcss.com/), [Canvas Confetti](https://github.com/catdad/canvas-confetti)
- **State Management**: [Pinia](https://pinia.vuejs.org/) via `@pinia/nuxt`
- **Database & ORM**: [Prisma 8](https://www.prisma.io/) (`@prisma/orm-postgres`) with PostgreSQL (Supabase)
- **Edge Deployment**: [Cloudflare Workers](https://workers.cloudflare.com/) via [Wrangler](https://developers.cloudflare.com/workers/wrangler/) with request-scoped DB pooling (`ctx.waitUntil(db.close())`)
- **Testing & Verification**: [Vitest](https://vitest.dev/) & [@nuxt/test-utils](https://nuxt.com/docs/getting-started/testing) with mocked Prisma client isolation, ESLint 10, and TypeScript 6


## Project Structure

```text
PersonalShopper/
├── app/                   # Nuxt 4 frontend application
│   ├── assets/css/        # Tailwind v4 and Nuxt UI styling
│   ├── components/        # Nuxt UI components (Pantry, Shopping List, Modals, Navbar)
│   ├── stores/            # Pinia state management (usePantryStore)
│   ├── utils/             # Cadence algorithms, frequency tracking, audio, formatting
│   └── app.vue            # Root UApp wrapper and view orchestration
├── migrations/            # Prisma 8 database schema migrations
├── prisma/                # Prisma contract definition (contract.prisma, contract.json)
├── public/                # Static assets, icons, and web manifest
├── server/                # Nitro server engine
│   ├── api/               # REST API endpoints (/api/household/[householdId]/..., /api/invites/...)
│   └── utils/             # Prisma client factory and repository pattern (PrismaPantryRepository)
├── shared/                # Shared TypeScript models and DTO interfaces
├── test/                  # Automated Vitest test suite with mocked Prisma context
├── nuxt.config.ts         # Nuxt 4 configuration (SPA mode, Nuxt UI, Pinia, Cloudflare preset)
├── package.json           # Dependencies and project scripts
├── prisma.config.ts       # Prisma 8 configuration
├── tsconfig.json          # TypeScript compiler configuration
├── vitest.config.ts       # Vitest configuration for Nuxt runtime environment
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

- **Unit & Component Suite (Vitest)**: Verifies cadence math, frequency algorithms, component interactions, and Pinia store state transitions against an in-memory mocked context:
  ```shell
  npm run test:unit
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
- **Secrets**: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `NUXT_DIRECT_URL` (for Prisma migrations). Worker runtime secrets such as `NUXT_DATABASE_URL` are preserved in Cloudflare across deploys.
- **Variables**: `NUXT_PUBLIC_AUTH0_DOMAIN`, `NUXT_PUBLIC_AUTH0_CLIENT_ID`, and `NUXT_PUBLIC_AUTH0_AUDIENCE` (baked into the SPA client bundle during `npm run build`).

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
