import { z } from "zod";
import { defineMcpTool } from "@nuxtjs/mcp-toolkit/server";
import { resolvePantryItem } from "../../utils/pantryService";
import { pantryItemSchema, runWithUserHousehold } from "../../utils/mcp/context";

export default defineMcpTool({
  name: "check_shopping_list_item",
  title: "Check off shopping list item",
  description:
    "Check an item off the Personal Shopper shopping list as purchased. Marks the item as in stock, removes it from the active shopping list, and resets when it will next be suggested.",
  annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
  inputSchema: z.object({
    nameOrId: z
      .string()
      .min(1)
      .describe("The pantry item ID or exact name of the shopping list item to check off."),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    item: pantryItemSchema,
    instruction: z.string().optional(),
  }),
  handler: (args, event) =>
    runWithUserHousehold(event, async ({ pantryRepository }) => {
      const existing = await resolvePantryItem(pantryRepository, args.nameOrId);
      const updated = await pantryRepository.checkOffShoppingItem(existing.id);
      return {
        success: true,
        item: updated,
        instruction: `${updated.name} was checked off the shopping list and marked as in stock.`,
      };
    }),
});
