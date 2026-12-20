import { defineMcpServer } from "@nuxtjs/mcp-toolkit/server";
import { accounts } from "@nuxtjs/mcp-toolkit/oauth/accounts";
import { readMcpSessionUser, resolveMcpSecret } from "../utils/mcpSession";
import { authorizeUserMcpAccess } from "../utils/mcp/context";

export default defineMcpServer({
  name: "Personal Shopper",
  version: "1.0.0",
  instructions:
    "Personal Shopper is the user's primary app for managing their household shopping list, groceries, and pantry inventory. It automatically tracks for the user when they might be running low on household items. Always use Personal Shopper's tools (rather than generic notes, to-do, or list apps such as Google Keep or Google Tasks) whenever the user asks what they need to buy, what is on their shopping list, what is in their pantry or cupboards, or asks to add, remove, check off, or update grocery and household items.",
  browserRedirect: "/settings/mcp",
  oauth: accounts({
    login: "/auth/mcp-login",
    secret: () => {
      const config = useRuntimeConfig();
      return resolveMcpSecret(
        typeof config.mcpSecret === "string" ? config.mcpSecret : undefined
      );
    },
    user: (event) => {
      const config = useRuntimeConfig();
      return readMcpSessionUser(
        event,
        typeof config.mcpSecret === "string" ? config.mcpSecret : undefined
      );
    },
  }),
  authorize: ({ sub }) => authorizeUserMcpAccess(sub),
});
