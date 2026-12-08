import postgres from "@prisma/orm-postgres/runtime";
import type { H3Event } from "h3";
import { Client } from "pg";
import type { Contract } from "~~/prisma/contract.d";
import contractJson from "~~/prisma/contract.json" with { type: "json" };

export interface CloudflareEnv {
  NUXT_DATABASE_URL?: string;
  DATABASE_URL?: string;
  [key: string]: unknown;
}

export interface CloudflareExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  [key: string]: unknown;
}

export interface CloudflareContext {
  env?: CloudflareEnv;
  context?: CloudflareExecutionContext;
  ctx?: CloudflareExecutionContext;
}

export function getCloudflareContext(event?: H3Event): {
  env?: CloudflareEnv;
  ctx?: CloudflareExecutionContext;
} {
  const cf = event?.context?.cloudflare as CloudflareContext | undefined;
  const env = cf?.env;
  const ctx = cf?.context || cf?.ctx;
  return { env, ctx };
}

export function getDatabaseUrl(event?: H3Event): string {
  const { env } = getCloudflareContext(event);
  if (env?.NUXT_DATABASE_URL) return env.NUXT_DATABASE_URL;
  if (env?.DATABASE_URL) return env.DATABASE_URL;
  if (typeof process !== "undefined" && process.env) {
    if (process.env.NUXT_DATABASE_URL) return process.env.NUXT_DATABASE_URL;
    if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  }
  return "";
}

export function createPrismaClient(url?: string) {
  return postgres<Contract>({
    contractJson,
    url: url || getDatabaseUrl(),
  });
}

export type DbClient = ReturnType<typeof createPrismaClient>;

export function scheduleWaitUntil(
  promise: Promise<unknown>,
  event?: H3Event,
  errorLabel = "Error in waitUntil task"
): void {
  const { ctx } = getCloudflareContext(event);
  const safePromise = promise.catch((err) => {
    console.error(`${errorLabel}:`, err);
  });

  if (ctx && typeof ctx.waitUntil === "function") {
    try {
      ctx.waitUntil(safePromise);
    } catch (err) {
      console.error("Failed to register task with ctx.waitUntil:", err);
    }
    return;
  }

  const anyEvent = event as unknown as { waitUntil?: (p: Promise<unknown>) => void } | undefined;
  if (anyEvent && typeof anyEvent.waitUntil === "function") {
    try {
      anyEvent.waitUntil(safePromise);
    } catch (err) {
      console.error("Failed to register task with event.waitUntil:", err);
    }
    return;
  }

  // Fallback for non-Worker runtime environments (e.g. Node / Vitest)
  void safePromise;
}

export function closeDb(db: DbClient, event?: H3Event): void {
  scheduleWaitUntil(db.close(), event, "Error closing Prisma client in ctx.waitUntil");
}

export interface LazyPrismaClientHandle {
  readonly db: DbClient;
  readonly isConnected: () => boolean;
  readonly dispose: () => void;
}

/**
 * Creates a request-scoped Prisma client backed by a lazy pg.Client.
 * No network connection is opened until a query or transaction actually executes,
 * and onConnect runs once when the connection opens.
 */
export function createLazyPrismaClient(
  event?: H3Event,
  onConnect?: (pgClient: Client) => Promise<void> | void
): LazyPrismaClientHandle {
  const url = getDatabaseUrl(event);
  const pgClient = new Client({ connectionString: url || undefined });
  const baseConnect = pgClient.connect.bind(pgClient);

  let connectPromise: Promise<Client> | null = null;
  let connected = false;

  const ensureConnected = (): Promise<Client> => {
    if (connected) return Promise.resolve(pgClient);
    if (!connectPromise) {
      connectPromise = (async () => {
        await baseConnect();
        await onConnect?.(pgClient);
        connected = true;
        return pgClient;
      })().catch((err) => {
        connectPromise = null;
        throw err;
      });
    }
    return connectPromise;
  };

  function connect(): Promise<Client>;
  function connect(callback: ((err: Error) => void) | ((err: null, c: Client) => void)): void;
  function connect(
    callback?: ((err: Error) => void) | ((err: null, c: Client) => void)
  ): Promise<Client> | void {
    const promise = ensureConnected();
    if (typeof callback === "function") {
      promise.then(
        (client) => (callback as (err: null, c: Client) => void)(null, client),
        (err) => (callback as (err: Error) => void)(err as Error)
      );
      return;
    }
    return promise;
  }

  pgClient.connect = connect;

  const db = postgres<Contract>({
    contractJson,
    pg: pgClient,
  });

  const dispose = (): void => {
    if (!connected && !connectPromise) {
      return;
    }
    const pendingConnect = connectPromise;
    scheduleWaitUntil(
      (async () => {
        await pendingConnect?.catch(() => {});
        await db.close().catch(() => {});
        await pgClient.end();
      })(),
      event,
      "Error closing lazy database client in ctx.waitUntil"
    );
  };

  return {
    db,
    isConnected: () => connected,
    dispose,
  };
}

export function getDb(event?: H3Event): DbClient {
  return createPrismaClient(getDatabaseUrl(event));
}
