import { describe, it, expect, vi, beforeEach } from "vitest";
import type { H3Event } from "h3";
import { createMcpHandler } from "@nuxtjs/mcp-toolkit/server";
import type { PantryItem, SubscriptionWithQuota } from "~~/shared/types";
import type { PantryRepository } from "~~/server/utils/repository";
import * as dbModule from "~~/server/utils/db";
import * as authModule from "~~/server/utils/auth";
import * as mcpContextModule from "~~/server/utils/mcp/context";
import type { DbClient } from "~~/server/utils/prismaClient";
import readPantryItemsTool from "~~/server/mcp/tools/read-pantry-items";
import dismissSuggestionTool from "~~/server/mcp/tools/dismiss-suggestion";
import addToShoppingListTool from "~~/server/mcp/tools/add-to-shopping-list";
import checkShoppingListItemTool from "~~/server/mcp/tools/check-shopping-list-item";
import removeFromShoppingListTool from "~~/server/mcp/tools/remove-from-shopping-list";
import editPantryItemTool from "~~/server/mcp/tools/edit-pantry-item";
import householdMcpPutHandler from "~~/server/api/household/[householdId]/mcp.put";

vi.mock("~~/server/utils/auth", { spy: true });
vi.mock("~~/server/utils/db", { spy: true });
vi.mock("~~/server/utils/autoComplete", () => ({
  meteredAutoCompletePantryItem: vi.fn(),
}));

const HOUSEHOLD_ID = "00000000-0000-4000-8000-000000000001";

function makeItem(overrides: Partial<PantryItem> = {}): PantryItem {
  return {
    id: "00000000-0000-4000-8000-000000000010",
    name: "Coffee",
    aisle: "Tea, Coffee & Hot Drinks",
    inStock: true,
    quantity: 1,
    unit: "items",
    frequencyDays: 14,
    frequencyLabel: "Every 2 weeks (14d)",
    autoFrequency: true,
    lastSuggestedAt: null,
    lastPurchasedAt: "2026-12-06T12:00:00.000Z",
    lastPurchasedAtPrevious: null,
    nextDueDate: "2026-12-20T12:00:00.000Z",
    inShoppingList: true,
    shoppingListQuantity: 1,
    createdAt: "2026-12-01T12:00:00.000Z",
    updatedAt: "2026-12-06T12:00:00.000Z",
    ...overrides,
  };
}

describe("MCP tools & household access control", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("defines all 6 required MCP tools with expected names", () => {
    const tools = [
      readPantryItemsTool,
      dismissSuggestionTool,
      addToShoppingListTool,
      checkShoppingListItemTool,
      removeFromShoppingListTool,
      editPantryItemTool,
    ];

    expect(tools.map((t) => t.name)).toEqual([
      "read_pantry_items",
      "dismiss_suggestion",
      "add_to_shopping_list",
      "check_shopping_list_item",
      "remove_from_shopping_list",
      "edit_pantry_item",
    ]);
  });

  it("executes check_shopping_list_item, remove_from_shopping_list, and edit_pantry_item", async () => {
    const coffee = makeItem();
    const repo = {
      getById: vi.fn().mockResolvedValue(null),
      findByName: vi.fn().mockResolvedValue(coffee),
      checkOffShoppingItem: vi.fn().mockResolvedValue({ ...coffee, inShoppingList: false, inStock: true }),
      deleteFromShoppingList: vi.fn().mockResolvedValue({ ...coffee, inShoppingList: false }),
      update: vi.fn(async (_id, updates) => ({ ...coffee, ...updates })),
    } as unknown as PantryRepository;

    vi.spyOn(mcpContextModule, "runWithUserHousehold").mockImplementation(async (_event, fn) =>
      fn({
        pantryRepository: repo,
        useSubscription: vi.fn().mockResolvedValue({} as SubscriptionWithQuota),
      })
    );

    const mcpHandler = createMcpHandler({
      name: "Test Personal Shopper",
      version: "1.0.0",
      tools: [
        readPantryItemsTool,
        dismissSuggestionTool,
        addToShoppingListTool,
        checkShoppingListItemTool,
        removeFromShoppingListTool,
        editPantryItemTool,
      ],
    });

    async function callTool(name: string, args: Record<string, unknown>) {
      const res = await mcpHandler.fetch(
        new Request("http://localhost/mcp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "accept": "application/json, text/event-stream",
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name, arguments: args },
          }),
        })
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { result: { structuredContent: { success: boolean } } };
      return body.result.structuredContent;
    }

    const checkRes = await callTool("check_shopping_list_item", { nameOrId: "Coffee" });
    expect(checkRes.success).toBe(true);
    expect(repo.checkOffShoppingItem).toHaveBeenCalledWith(coffee.id);

    const removeRes = await callTool("remove_from_shopping_list", { nameOrId: "Coffee" });
    expect(removeRes.success).toBe(true);
    expect(repo.deleteFromShoppingList).toHaveBeenCalledWith(coffee.id);

    const editRes = await callTool("edit_pantry_item", {
      nameOrId: "Coffee",
      name: "Ground Coffee",
      aisle: "Tea, Coffee & Hot Drinks",
      frequencyDays: 21,
      autoFrequency: false,
      inStock: false,
      notes: "Medium roast",
    });
    expect(editRes.success).toBe(true);
    expect(repo.update).toHaveBeenCalledWith(coffee.id, {
      name: "Ground Coffee",
      aisle: "Tea, Coffee & Hot Drinks",
      frequencyDays: 21,
      autoFrequency: false,
      inStock: false,
      notes: "Medium roast",
    });
  });

  it("returns 403 mcpRefusal when household has mcpEnabled = false", async () => {
    const dispose = vi.fn();
    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              HouseholdMember: {
                where: vi.fn().mockReturnValue({
                  all: vi.fn().mockResolvedValue([
                    { id: "m-1", householdId: HOUSEHOLD_ID, userId: "auth0|owner" },
                  ]),
                }),
              },
              Household: {
                where: vi.fn().mockReturnValue({
                  first: vi.fn().mockResolvedValue({
                    id: HOUSEHOLD_ID,
                    ownerId: "auth0|owner",
                    mcpEnabled: false,
                  }),
                }),
              },
            },
          },
        } as unknown as DbClient,
      },
      isConnected: () => false,
      dispose,
    });

    await expect(
      mcpContextModule.authorizeUserMcpAccess("auth0|owner")
    ).rejects.toMatchObject({
      name: "McpRefusal",
      options: expect.objectContaining({
        status: 403,
        code: "MCP_DISABLED",
      }),
    });
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("allows access when household has mcpEnabled = true and caller is a member", async () => {
    const dispose = vi.fn();
    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              HouseholdMember: {
                where: vi.fn().mockReturnValue({
                  all: vi.fn().mockResolvedValue([
                    { id: "m-2", householdId: HOUSEHOLD_ID, userId: "auth0|member" },
                  ]),
                }),
              },
              Household: {
                where: vi.fn().mockReturnValue({
                  first: vi.fn().mockResolvedValue({
                    id: HOUSEHOLD_ID,
                    ownerId: "auth0|owner",
                    mcpEnabled: true,
                  }),
                }),
              },
            },
          },
        } as unknown as DbClient,
      },
      isConnected: () => false,
      dispose,
    });

    await expect(
      mcpContextModule.authorizeUserMcpAccess("auth0|member")
    ).resolves.toBe(true);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("PUT /api/household/[householdId]/mcp rejects non-owners with 403", async () => {
    const dispose = vi.fn();
    vi.spyOn(authModule, "resolveAuth").mockResolvedValueOnce({ userId: "auth0|guest" });
    vi.spyOn(dbModule, "createRequestDb").mockReturnValueOnce({
      db: {
        client: {
          orm: {
            public: {
              Household: {
                where: vi.fn().mockReturnValue({
                  first: vi.fn().mockResolvedValue({
                    id: HOUSEHOLD_ID,
                    ownerId: "auth0|owner",
                    mcpEnabled: false,
                  }),
                }),
              },
            },
          },
        } as unknown as DbClient,
      },
      isConnected: () => false,
      dispose,
    });

    const mockEvent = {
      method: "PUT",
      context: { params: { householdId: HOUSEHOLD_ID } },
      node: { req: { method: "PUT", headers: {} } },
      _requestBody: { mcpEnabled: true },
    } as unknown as H3Event;

    await expect(householdMcpPutHandler(mockEvent)).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
