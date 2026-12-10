import type { H3Event } from "h3";
import { createLazyPrismaClient, type DbClient } from "./prismaClient";

export interface AppDb {
  readonly client: DbClient;
}

export interface RequestDbContext {
  readonly userId?: string | null;
}

export interface RequestDbHandle {
  readonly db: AppDb;
  readonly isConnected: () => boolean;
  readonly dispose: () => void;
}

const SESSION_CONTEXT_SQL = "SELECT set_config('app.user_id', $1, false)";

/**
 * Creates a lazy, request-scoped AppDb container and lifecycle handle.
 * The database connection is only opened when a query or transaction runs,
 * at which point `app.user_id` is applied once for Postgres RLS,
 * and cleanup is scheduled via ctx.waitUntil(…) on Cloudflare Workers.
 */
export function createRequestDb(
  event?: H3Event,
  context?: RequestDbContext
): RequestDbHandle {
  const userId = context?.userId ?? "";

  const lazy = createLazyPrismaClient(event, async (pgClient) => {
    await pgClient.query(SESSION_CONTEXT_SQL, [userId]);
  });

  return {
    db: {
      client: lazy.db,
    },
    isConnected: lazy.isConnected,
    dispose: lazy.dispose,
  };
}
