import { z } from "zod";
import { defineMcpTool } from "@nuxtjs/mcp-toolkit/server";
import { addItemToShoppingList } from "../../utils/pantryService";
import {
  anomalyHandlingSchema,
  pantryItemSchema,
  runWithUserHousehold,
} from "../../utils/mcp/context";

export default defineMcpTool({
  name: "add_to_shopping_list",
  title: "Add item to shopping list",
  description:
    "Add a grocery or household item to the user's Personal Shopper shopping list. Use this tool whenever the user asks to add something to their shopping list or says they need to buy an item. Use an existing pantry item name if one already exists in the pantry. If no matching pantry item exists, a new pantry item will be created and its supermarket aisle and how often it is bought (purchase frequency) will be automatically inferred. If adding an existing item triggers frequency anomaly handling, returns success=false with an instruction to ask the user before retrying with anomalyHandling.",
  annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
  inputSchema: z.object({
    nameOrId: z
      .string()
      .min(1)
      .describe(
        "The pantry item ID or name to add to the shopping list. Prefer using an existing pantry item name if one already exists."
      ),
    quantity: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Optional quantity to add to the shopping list (defaults to 1)."),
    anomalyHandling: anomalyHandlingSchema.describe(
      "Specify if asked to adjust the purchase frequency when adding the item."
    ),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    item: pantryItemSchema,
    createdInPantry: z.boolean(),
    instruction: z.string().optional(),
  }),
  handler: (args, event) =>
    runWithUserHousehold(event, async ({ pantryRepository, useSubscription }) => {
      const result = await addItemToShoppingList({
        pantryRepository,
        nameOrId: args.nameOrId,
        quantity: args.quantity,
        autoAisle: true,
        autoCadence: true,
        checkAnomaly: true,
        anomalyHandling: args.anomalyHandling,
        useSubscription,
      });
      return {
        success: result.success,
        item: result.item,
        createdInPantry: result.createdInPantry,
        instruction: result.instruction,
      };
    }),
});
