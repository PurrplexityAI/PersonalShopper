import { describe, it, expect, vi, beforeEach } from "vitest";
import { mountSuspended, registerEndpoint } from "@nuxt/test-utils/runtime";
import SettingsPage from "~~/app/pages/settings/index.vue";
import McpSettingsPage from "~~/app/pages/settings/mcp.vue";
import type { HouseholdSummary } from "~~/shared/types";

describe("MCP Settings UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders 'Connect your AI agent (MCP)' after Share on Settings for owners", async () => {
    registerEndpoint("/api/household", () => ({
      success: true,
      data: {
        householdId: "00000000-0000-4000-8000-000000000001",
        name: "Alex's household",
        ownerId: "auth0|test-user",
        isOwner: true,
        hasOtherMembers: false,
        mcpEnabled: false,
      } satisfies HouseholdSummary,
    }));

    const wrapper = await mountSuspended(SettingsPage);
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain("Connect your AI agent (MCP)");
    });

    const text = wrapper.text();
    const shareIdx = text.indexOf("Share");
    const mcpIdx = text.indexOf("Connect your AI agent (MCP)");
    const freshIdx = text.indexOf("Make a fresh start");
    expect(shareIdx).toBeGreaterThan(-1);
    expect(mcpIdx).toBeGreaterThan(shareIdx);
    expect(freshIdx).toBeGreaterThan(mcpIdx);
    expect(wrapper.find("a[href='/settings/mcp']").exists()).toBe(true);
  });

  it("shows enabled toggle for owner, hides URL when off, and reveals URL + prompt when toggled on", async () => {
    const hId = "00000000-0000-4000-8000-000000000001";
    let savedValue: boolean | null = null;

    registerEndpoint("/api/household", () => ({
      success: true,
      data: {
        householdId: hId,
        name: "Alex's household",
        ownerId: "auth0|test-user",
        isOwner: true,
        hasOtherMembers: false,
        mcpEnabled: false,
      } satisfies HouseholdSummary,
    }));

    registerEndpoint(`/api/household/${hId}/mcp`, {
      method: "PUT",
      handler: () => {
        savedValue = true;
        return { success: true, data: { mcpEnabled: true } };
      },
    });

    const wrapper = await mountSuspended(McpSettingsPage);
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain("Connect AI agents to Personal Shopper");
    });

    expect(wrapper.text()).toContain(
      "Allow AI agents to connect to Personal Shopper using model context protocol (MCP)."
    );
    expect(wrapper.text()).not.toContain("Connecting your AI agent");

    const switchBtn = wrapper.find("button[role='switch']");
    expect(switchBtn.exists()).toBe(true);
    expect(switchBtn.attributes("disabled")).toBeUndefined();

    await switchBtn.trigger("click");

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain("Connecting your AI agent");
    });

    expect(savedValue).toBe(true);
    expect(wrapper.text()).toContain("Connect your agent using MCP.");
    expect(wrapper.text()).toContain("Copy prompt");

    const urlInput = wrapper.find("input[aria-label='MCP server URL']");
    expect(urlInput.exists()).toBe(true);
    expect((urlInput.element as HTMLInputElement).value).toMatch(/\/mcp$/);

    const promptArea = wrapper.find("textarea[aria-label='Agent connection prompt']");
    expect(promptArea.exists()).toBe(true);
    expect((promptArea.element as HTMLTextAreaElement).value).toContain("/mcp");
  });

  it("disables the toggle with owner-only copy for non-owners, while showing URL when enabled", async () => {
    const hId = "00000000-0000-4000-8000-000000000002";

    registerEndpoint("/api/household", () => ({
      success: true,
      data: {
        householdId: hId,
        name: "Partner's household",
        ownerId: "auth0|owner",
        isOwner: false,
        hasOtherMembers: true,
        mcpEnabled: true,
      } satisfies HouseholdSummary,
    }));

    const wrapper = await mountSuspended(McpSettingsPage);
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain("Connect AI agents to Personal Shopper");
    });

    expect(wrapper.text()).toContain(
      "Your household owner can enable AI agents to connect to Personal Shopper using model context protocol (MCP)."
    );

    const switchBtn = wrapper.find("button[role='switch']");
    expect(switchBtn.exists()).toBe(true);
    expect(switchBtn.attributes("disabled")).toBeDefined();

    // Non-owner can still view URL and prompt when owner has enabled MCP
    expect(wrapper.text()).toContain("Connecting your AI agent");
    const urlInput = wrapper.find("input[aria-label='MCP server URL']");
    expect((urlInput.element as HTMLInputElement).value).toMatch(/\/mcp$/);
  });
});
