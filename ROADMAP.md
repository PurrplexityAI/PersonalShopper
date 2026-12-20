# Personal Shopper — Product Roadmap & Engineering Backlog

This document outlines upcoming features, UX enhancements, architectural refactors, and known technical trade-offs for Personal Shopper. It provides reviewers and contributors with insight into the project's technical direction and engineering priorities.

## 1. UX & Performance Polish

Practical refinements to eliminate latency bottlenecks, reduce perceived delay, and smooth out touch interactions.

### Optimistic UI for Item Checking
- **Status**: `Planned`
- **Context**: On slower mobile data connections, ticking an item off the shopping list experiences perceptible latency while awaiting the server API completion before the UI transitions.
- **Proposed Solution**: Implement optimistic state updates in Pinia (`usePantryStore`). Immediately flip the checked state, strike-through the item, and trigger purchase transitions client-side; rollback state with an informative toast notification only if the network request fails.

### Click Idempotency & Rapid-Click Safeguards
- **Status**: `Planned`
- **Context**: Rapidly clicking action buttons (such as check-off, item editing, or adding items to the list) has high idempotency bug potential and can dispatch duplicate asynchronous mutations.
- **Proposed Solution**: Introduce per-item mutation guards / button debouncing and attach client-generated request tokens / idempotency keys to ensure duplicate submissions are gracefully ignored by the backend.

### Confetti on Full List Completion
- **Status**: `Planned`
- **Context**: Canvas confetti currently triggers on every individual item tick-off, which diminishes its rewarding effect and feels repetitive during a long shopping run.
- **Proposed Solution**: Relocate the celebration trigger to fire exclusively when the final shopping list item is checked off, accompanied by a satisfying list completion chime.

### Mobile Pantry Filter Panel Scrolling Fix
- **Status**: `Planned` (Bug Fix)
- **Context**: On smaller mobile viewport heights, the pantry filter bar can exhibit glitchy positioning behavior (disappearing abruptly rather than naturally scrolling out of view with the document flow).
- **Proposed Solution**: Audit CSS sticky positioning and overflow rules in `PantryView.vue` and `AisleSelect.vue` to ensure natural viewport scrolling without clipping dropdowns.

### Delete Safety for Active Purchased Items
- **Status**: `Planned` (Bug Fix)
- **Context**: An edge case exists where an item that was just checked off and still displayed in the session's "Purchased items" drawer can be deleted, causing an inconsistency between session memory and database records.
- **Proposed Solution**: Add validation safeguards preventing deletion of active session-purchased items, or cascade removal cleanly from both the database and the purchased items array.

## 2. Architecture & Data Cleanliness

Refactoring technical debt, cleaning data models, and setting consistent API patterns.

### REST API Route Real Estate Standardization
- **Status**: `Planned`
- **Context**: API route namespaces currently have overlapping patterns (e.g. `/thing/:id` alongside `/thing/action` style RPC routes), which can create routing ambiguities and complicates middleware application.
- **Proposed Solution**: Restructure the Nitro API route hierarchy following strict REST conventions:
  - Resource CRUD: `GET /api/household/:householdId/pantry`, `POST /api/household/:householdId/pantry`, `GET /api/household/:householdId/pantry/:id`, `PATCH /api/household/:householdId/pantry/:id`, `DELETE /api/household/:householdId/pantry/:id`
  - Sub-resources / Actions: `POST /api/household/:householdId/pantry/:id/stock-toggle`, `POST /api/household/:householdId/shopping-list/:id/check`

### Database Access & Query Chain Optimization
- **Status**: `Planned`
- **Context**: Certain actions (like item check-off or item edits) perform sequential, daisy-chained database round-trips (fetch -> verify -> update -> recalculate frequency -> response), creating unnecessary database access overhead.
- **Proposed Solution**: Consolidate multi-step reads and writes into atomic Prisma transactions (`db.transaction()`) and optimize SQL queries to reduce network trips between Cloudflare Workers and PostgreSQL.

### Quantity Schema & Code Cleanup
- **Status**: `Planned`
- **Context**: Early prototyping included item quantities (`quantity`, `unit`), but cadence and replenishment logic is fundamentally frequency-driven. The vestigial quantity code adds maintenance friction and risks polluting downstream features.
- **Proposed Solution**: Run a structured Prisma migration to deprecate and drop unused quantity columns, simplifying the `PantryItem` DTO, component props, and database contracts.

### UK Supermarket Aisle System
- **Status**: `Shipped`
- **Context**: Initial categories were hardcoded defaults from early generation. Users need categorization that matches real-world UK supermarket aisle layouts (e.g. Produce, Chilled & Dairy, Bakery, Food Cupboard, Frozen, Household & Toiletries).
- **Implemented Solution**: Replaced generic categories with a canonical UK supermarket aisle system (`shared/aisles.ts`), migrated existing records (`20261215T1424_categories_to_aisles`), updated UI filtering (`AisleSelect.vue`), and integrated AI-powered aisle auto-completion (`server/utils/autoComplete.ts`).

## 3. AI & Edge Capabilities

Next-generation capabilities leveraging edge compute, multimodal vision, and agentic workflows.

### Multimodal Vision: Add to Pantry from Camera
- **Status**: `Shipped`
- **Context**: Entering pantry staples by hand is high friction for new users. Users should be able to snap photos of grocery receipts, their fridge shelves, or pantry cupboards to instantly populate inventory.
- **Implemented Solution**: Built a two-stage multimodal vision and pantry-reconciliation pipeline (`server/utils/aiScan.ts`, `POST /api/household/:householdId/pantry/scan`) using `strict: true` JSON Schemas, deterministic 1:1 matching/deduplication, bounded retry resilience (`server/utils/ai.ts`), and interactive review/reconciliation UI (`AiScanOverlay.vue`, `AiScanReconciliation.vue`).

### Model Context Protocol (MCP) Server
- **Status**: `Shipped`
- **Context**: Enabling external AI assistants (e.g. Claude, Gemini, ChatGPT, Cursor) to query and update the household pantry and shopping list directly.
- **Implemented Solution**: Built a remote `/mcp` server with `@nuxtjs/mcp-toolkit` 1.0 and Zod (`server/mcp/index.ts`, `server/mcp/tools/`), secured by built-in OAuth 2.1 (`accounts()`) bridged to Auth0 SPA login (`app/pages/auth/mcp-login.vue`, `server/api/auth/mcp-session.post.ts`). Exposes 6 tools (`read_pantry_items`, `dismiss_suggestion`, `add_to_shopping_list`, `check_shopping_list_item`, `remove_from_shopping_list`, `edit_pantry_item`) sharing server domain logic (`server/utils/pantryService.ts`) and burn-ratio anomaly steering (`shared/frequency.ts`), gated by an owner-only household toggle (`Household.mcpEnabled`, `app/pages/settings/mcp.vue`).

### Deepen Automated Frequency Tracking
- **Status**: `In Progress`
- **Context**: Initial smart frequency tracking was scaffolded to adjust cadence intervals based on consecutive purchases.
- **Proposed Solution**: Expand the cadence algorithm to handle irregular purchase rhythms, account for seasonal gaps, and provide user prompts when purchase cadence substantially drifts.

## 4. Productization & Platform

Platform features required to support multi-user households and control production operating costs.

### Feature Gating & AI Cost Containment
- **Status**: `Shipped`
- **Context**: Multimodal vision and AI receipt scanning incur non-trivial API costs per invocation.
- **Implemented Solution**: Implemented atomic quota metering (`server/utils/usage.ts`) backed by `SECURITY DEFINER` PostgreSQL functions with `pg_advisory_xact_lock` (`20261216T1156_usage_quota_functions`), household-owner billing attribution, consume-before-call with idempotent `usage.undo()` rollback on downstream failure, a client usage settings screen (`app/pages/settings/usage.vue`), and a project-specific agent skill (`.agents/skills/metered-features/SKILL.md`).

### Authentication & Multi-User Household Tenancy
- **Status**: `Shipped`
- **Context**: Households need shared shopping lists and pantry inventories where multiple members can view, manage, and check off items concurrently with strict tenant isolation.
- **Implemented Solution**: Integrated Auth0 Bearer JWT authentication (`resolveAuth`) with PostgreSQL Row-Level Security (`app.user_id` session context via `createRequestDb`), household-scoped API routes (`/api/household/[householdId]/...`), and invite/join flows (`/api/invites/[id]/...`).

### Desktop Navigation Menu & Sidebar Refactor
- **Status**: `Planned`
- **Context**: The existing top navbar is optimized for mobile SPA use, but desktop viewports have ample screen real estate that would benefit from a persistent sidebar navigation menu.
- **Proposed Solution**: Refactor navigation using `@nuxt/ui` `NavigationMenu`, transitioning to a collapsible desktop sidebar that will also house future user profile, household settings, and category management panels.
