---
name: metered-features
description: >-
  Use when implementing a new metered or AI-backed feature, adding a new Feature
  enum value and feature weight, enforcing quota with useSubscription().consumeQuota(),
  rolling back failed calls via undo(), or exposing quota telemetry to the client.
---

# Implementing Metered Features

## Architecture Overview

- **Billing attribution**: `defineApiHandler` bills `userId`; `defineHouseholdApiHandler` inherits from `BaseApiContext` and overrides `getBillingUserId()` to bill the household `ownerId` while logging `consumingUserId = userId` and `householdId`.
- **Anonymous access**: Calling `useSubscription()` on an `allowAnonymous: true` route with `userId === null` throws an `Error`. Metered features must require authentication.
- **Atomic metering**: `consumeQuota(feature)` calls the `SECURITY DEFINER` Postgres function `public.consume_feature_quota(...)` (with `pg_advisory_xact_lock`) so concurrent requests cannot race past per-user or global free ceilings.
- **Client telemetry**: `quota.toJSON()` serializes strictly to `{ percentUsed }` (clamped `0`–`1`) so raw counts and limits stay server-side.

## Step 1: Register a New Feature (Skip if Using an Existing `FeatureCode`)

1. Add the feature value to `enum Feature` in `prisma/contract.prisma` and emit artifacts:
   ```shell
   npx prisma contract emit
   npx prisma migration plan --name add_<feature>_enum
   ```
2. Add the feature string to `FeatureCode` in `shared/types.ts`.
3. Add its default integer weight in `nuxt.config.ts` under `runtimeConfig.usage.featureWeights` (and map it in `getUsageConfig()` in `server/utils/usage.ts`). Document the optional `NUXT_USAGE_FEATURE_WEIGHTS_<NAME>` override in `.env.example`.

## Step 2: Consume Quota in an Endpoint

Use `defineHouseholdApiHandler` (for household-scoped features) or `defineApiHandler` (for user-scoped features). Call `consumeQuota(feature)` **before** invoking the expensive/external AI work, and `await usage.undo()` if that work fails:

```ts
import { createError } from "h3";
import { defineHouseholdApiHandler } from "~~/server/utils/apiHandler";

export default defineHouseholdApiHandler(async (_event, { useSubscription }) => {
  const subscription = await useSubscription();
  const usage = await subscription.consumeQuota("image_recognition");

  if (!usage.success) {
    throw createError({
      statusCode: 429,
      statusMessage: "Usage quota exceeded",
    });
  }

  try {
    // Perform AI / metered operation here
    return { success: true };
  } catch (err) {
    // Idempotent rollback of this specific feature_usage row
    await usage.undo();
    throw err;
  }
});
```

### Rules for Endpoint Authors

- **Do not check quota before calling `consumeQuota()`**: checking and inserting separately introduces a race condition. Call `consumeQuota(feature)` directly.
- **Always call `usage.undo()` on downstream failure**: `undo()` invokes `public.undo_feature_quota(usageId)` (restricted to the same `consumingUserId`) and is safe/idempotent to call multiple times or after `success: false`.
- **Do not query `feature_usage` directly for totals**: RLS prevents reading other household members' rows and global free usage. Use `useSubscription({ includeQuota: true })` instead.

## Step 3: Expose Quota Telemetry (Optional)

Pass `{ includeQuota: true }` only when the endpoint needs to report usage status (it defaults to `false`, leaving `subscription.quota === null`):

```ts
const subscription = await useSubscription({ includeQuota: true });

// Server-side checks can read:
// subscription.quota?.total
// subscription.quota?.used
// subscription.quota?.remaining()
// subscription.quota?.asPercentUsed()

// Safe to return directly to the client: toJSON() outputs { percentUsed } only.
return {
  success: true,
  data: {
    plan: subscription.plan,
    quota: subscription.quota,
  },
};
```