import { z } from "zod";
import { defineMcpTool } from "@nuxtjs/mcp-toolkit/server";
import type { UpdatePantryItemDto } from "~~/shared/types";
import { resolvePantryItem } from "../../utils/pantryService";
import {
  aisleEnumSchema,
  pantryItemSchema,
  runWithUserHousehold,
} from "../../utils/mcp/context";

export default defineMcpTool({
  name: "edit_pantry_item",
  title: "Edit pantry item",
  description:
    "Edit properties of an existing pantry item: label (name), supermarket aisle, purchase frequency in days, smart frequency tracking, stock status (in stock / out of stock), or note.",
  annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  inputSchema: z.object({
    nameOrId: z
      .string()
      .min(1)
      .describe("The pantry item ID or current exact name of the item to edit."),
    name: z.string().min(1).optional().describe("New label/name for the pantry item."),
    aisle: aisleEnumSchema
      .nullable()
      .optional()
      .describe("Supermarket aisle for the item, or null to clear."),
    frequencyDays: z
      .number()
      .positive()
      .optional()
      .describe("Purchase frequency in days (e.g. 7 for weekly, 14 for every 2 weeks)."),
    autoFrequency: z
      .boolean()
      .optional()
      .describe("Enable or disable smart frequency tracking for this item."),
    inStock: z
      .boolean()
      .optional()
      .describe("Set whether the item is currently in stock (true) or out of stock (false)."),
    notes: z
      .string()
      .nullable()
      .optional()
      .describe("Note for the pantry item, or null to clear."),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    item: pantryItemSchema,
    instruction: z.string().optional(),
  }),
  handler: (args, event) =>
    runWithUserHousehold(event, async ({ pantryRepository }) => {
      const existing = await resolvePantryItem(pantryRepository, args.nameOrId);
      const updates: UpdatePantryItemDto = {};
      if (args.name !== undefined) updates.name = args.name.trim();
      if (args.aisle !== undefined) updates.aisle = args.aisle;
      if (args.frequencyDays !== undefined) updates.frequencyDays = args.frequencyDays;
      if (args.autoFrequency !== undefined) updates.autoFrequency = args.autoFrequency;
      if (args.inStock !== undefined) updates.inStock = args.inStock;
      if (args.notes !== undefined) updates.notes = args.notes ?? "";

      const updated = await pantryRepository.update(existing.id, updates);
      return {
        success: true,
        item: updated,
        instruction: `Updated pantry item ${updated.name}.`,
      };
    }),
});
