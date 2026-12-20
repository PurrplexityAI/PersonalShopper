import { z } from "zod";
import { defineMcpTool } from "@nuxtjs/mcp-toolkit/server";
import { readPantryAndSuggestions } from "../../utils/pantryService";
import {
  pantryItemSchema,
  runWithUserHousehold,
  suggestionSchema,
} from "../../utils/mcp/context";

export default defineMcpTool({
  name: "read_pantry_items",
  title: "Read pantry items",
  description:
    "Read the user's household shopping list, pantry inventory, and upcoming shopping suggestions from Personal Shopper. Use this tool whenever the user asks what they need to buy, what is on their shopping or grocery list, what is in their pantry, or what they might be running low on. Includes stock status, supermarket aisle, how often each item is bought (purchase frequency), notes, and whether each item is currently on the shopping list. Note: suggestions are items that may need buying soon based on how often they are bought or stock status — they are not confirmed out of stock, so remind the user to check if they have any left before adding them.",
  annotations: { readOnlyHint: true, openWorldHint: false },
  outputSchema: z.object({
    items: z.array(pantryItemSchema),
    suggestions: z.array(suggestionSchema),
  }),
  handler: (event) =>
    runWithUserHousehold(event, ({ pantryRepository }) =>
      readPantryAndSuggestions(pantryRepository)
    ),
});
