import type { H3Event } from "h3";

export interface AuthContext {
  userId: string | null;
}

/**
 * Resolves the caller's authentication context for an incoming request.
 *
 * STUB: Claims the caller is logged in with the fixed ID "stub_24601".
 * This will be replaced later with a proper auth implementation.
 */
export async function resolveAuth(_event: H3Event): Promise<AuthContext> {
  return { userId: "stub_24601" };
}
