import type { H3Event } from "h3";
import { PrismaPantryRepository } from "./prismaRepository";
import type { PantryRepository } from "./repository";
import { createLazyPrismaClient, type DbClient } from "./prismaClient";

export interface AppDb {
  readonly client: DbClient;
  readonly pantryRepository: PantryRepository;
}

export interface RequestDbHandle {
  readonly db: AppDb;
  readonly isConnected: () => boolean;
  readonly dispose: () => void;
}

/**
 * Creates a lazy, request-scoped AppDb container and lifecycle handle.
 * The database connection is only opened when a query or transaction runs,
 * and cleanup is scheduled via ctx.waitUntil(…) on Cloudflare Workers.
 */
export function createRequestDb(event?: H3Event): RequestDbHandle {
  const lazy = createLazyPrismaClient(event, async () => {
    // TODO(rls): Set per-request Postgres session variables once when the connection opens.
  });
  const pantryRepository = new PrismaPantryRepository(lazy.db);

  return {
    db: {
      client: lazy.db,
      pantryRepository,
    },
    isConnected: lazy.isConnected,
    dispose: lazy.dispose,
  };
}
