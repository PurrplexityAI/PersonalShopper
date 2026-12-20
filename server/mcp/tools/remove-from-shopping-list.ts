import { z } from "zod";
import { defineMcpTool } from "@nuxtjs/mcp-toolkit/server";
import { resolvePantryItem } from "../../utils/pantryService";
import { pantryItemSchema, runWithUserHousehold } from "../../utils/mcp/context";

export default defineMcpTool({
  name: "remove_from_shopping_list",
  title: "Remove item from shopping list",
  description:
    "Remove an item from the Personal Shopper shopping list without marking it as purchased or changing its purchase history.",
  annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  inputSchema: z.object({
    nameOrId: z
      .string()
      .min(1)
      .describe("The pantry item ID or exact name of the item to remove from the shopping list."),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    item: pantryItemSchema,
    instruction: z.string().optional(),
  }),
  handler: (args, event) =>
    runWithUserHousehold(event, async ({ pantryRepository }) => {
      const existing = await resolvePantryItem(pantryRepository, args.nameOrId);
      const updated = await pantryRepository.deleteFromShoppingList(existing.id);
      return {
        success: true,
        item: updated,
        instruction: `${updated.name} was removed from the shopping list.`,
      };
    }),
});
