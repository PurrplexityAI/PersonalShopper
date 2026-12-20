import { describe, it, expect, vi, beforeEach } from "vitest";
import { mountSuspended, registerEndpoint } from "@nuxt/test-utils/runtime";
import SettingsPage from "~~/app/pages/settings/index.vue";
import SharePage from "~~/app/pages/settings/share.vue";
import JoinPage from "~~/app/pages/join/[id].vue";
import type { HouseholdSummary, HouseholdInviteDto, InviteValidationDto } from "~~/shared/types";

describe("Household Sharing & Settings Pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Settings Page", () => {
    it("renders Share and Make a fresh start for household owner", async () => {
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
        expect(wrapper.text()).toContain("Share");
      });

      expect(wrapper.text()).toContain("Household");
      expect(wrapper.text()).toContain("Share your shopping list and pantry with someone else.");
      expect(wrapper.text()).toContain("Make a fresh start");
      expect(wrapper.text()).toContain("Start again");
      expect(wrapper.text()).not.toContain("Leave household");
      expect(wrapper.text()).toContain("Usage limits");
      expect(wrapper.text()).toContain("Check your AI feature usage.");

      const usageIndex = wrapper.text().indexOf("Usage limits");
      const logoutIndex = wrapper.text().indexOf("Log out of Personal Shopper");
      expect(usageIndex).toBeGreaterThan(-1);
      expect(logoutIndex).toBeGreaterThan(usageIndex);

      const usageLink = wrapper.find("a[href='/settings/usage']");
      expect(usageLink.exists()).toBe(true);
    });

    it("renders Leave {household name} for household guest", async () => {
      registerEndpoint("/api/household", () => ({
        success: true,
        data: {
          householdId: "00000000-0000-4000-8000-000000000002",
          name: "Partner's household",
          ownerId: "other-user",
          isOwner: false,
          hasOtherMembers: true,
          mcpEnabled: false,
        } satisfies HouseholdSummary,
      }));

      const wrapper = await mountSuspended(SettingsPage);

      await vi.waitFor(() => {
        expect(wrapper.text()).toContain("Leave Partner's household");
      });

      expect(wrapper.text()).toContain("Leave household");
      expect(wrapper.text()).not.toContain("Make a fresh start");
    });
  });

  describe("Share Page", () => {
    it("displays invite link and expiration countdown for owner", async () => {
      const hId = "00000000-0000-4000-8000-000000000001";
      const inviteId = "00000000-0000-4000-8000-000000000099";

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

      registerEndpoint(`/api/household/${hId}/invite`, {
        method: "POST",
        handler: () => ({
          success: true,
          data: {
            id: inviteId,
            householdId: hId,
            householdName: "Alex's household",
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          } satisfies HouseholdInviteDto,
        }),
      });

      const wrapper = await mountSuspended(SharePage);

      await vi.waitFor(() => {
        expect(wrapper.text()).toContain("This invite expires in");
      });

      expect(wrapper.text()).toContain("Share your household");
      expect(wrapper.text()).toContain(
        "Share your shopping list and pantry with family/friends and manage your household together. Simply send them this link to get started."
      );
      const input = wrapper.find("input");
      expect(input.exists()).toBe(true);
      expect((input.element as HTMLInputElement).value).toContain(`/join/${inviteId}`);
    });
  });

  describe("Join Page", () => {
    it("displays centered error message and Return to homepage button for expired invites", async () => {
      const inviteId = "00000000-0000-4000-8000-000000000077";
      registerEndpoint(`/api/invites/${inviteId}`, () => ({
        success: true,
        data: { status: "expired" } satisfies InviteValidationDto,
      }));

      const wrapper = await mountSuspended(JoinPage, {
        route: `/join/${inviteId}`,
      });

      await vi.waitFor(() => {
        expect(wrapper.text()).toContain("This invite link has expired.");
      });

      expect(wrapper.text()).toContain("Return to homepage");
    });

    it("prompts user when current solo household has pantry items", async () => {
      const inviteId = "00000000-0000-4000-8000-000000000088";
      registerEndpoint(`/api/invites/${inviteId}`, () => ({
        success: true,
        data: {
          status: "valid",
          inviteId,
          householdId: "00000000-0000-4000-8000-000000000002",
          householdName: "Partner's household",
          needsConfirmation: true,
          hasOtherMembers: false,
        } satisfies InviteValidationDto,
      }));

      const wrapper = await mountSuspended(JoinPage, {
        route: `/join/${inviteId}`,
      });

      await vi.waitFor(() => {
        expect(wrapper.text()).toContain("Join Partner's household");
      });

      expect(wrapper.text()).toContain(
        "Would you like to join Partner's household? Your current shopping list and pantry data will be deleted."
      );
      expect(wrapper.text()).toContain("Cancel");
    });
  });
});
