import { z } from "zod";
import { defineMcpTool } from "@nuxtjs/mcp-toolkit/server";
import { dismissSuggestedItem } from "../../utils/pantryService";
import {
  anomalyHandlingSchema,
  pantryItemSchema,
  runWithUserHousehold,
} from "../../utils/mcp/context";

export default defineMcpTool({
  name: "dismiss_suggestion",
  title: "Dismiss suggested item",
  description:
    "Ignore or dismiss a suggested item in Personal Shopper when the user confirms they still have enough in stock. Marks the item as in stock and resets when it will next be suggested. If dismissing triggers a frequency anomaly, returns success=false with an instruction asking the user whether to adjust or keep the usual frequency.",
  annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
  inputSchema: z.object({
    nameOrId: z
      .string()
      .min(1)
      .describe("The pantry item ID or exact name of the suggested item to dismiss."),
    anomalyHandling: anomalyHandlingSchema.describe(
      "Specify if asked to adjust the purchase frequency when dismissing the item."
    ),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    item: pantryItemSchema,
    instruction: z.string().optional(),
  }),
  handler: (args, event) =>
    runWithUserHousehold(event, async ({ pantryRepository }) => {
      const result = await dismissSuggestedItem({
        pantryRepository,
        nameOrId: args.nameOrId,
        anomalyHandling: args.anomalyHandling,
      });
      return {
        success: result.success,
        item: result.item,
        instruction: result.instruction,
      };
    }),
});
