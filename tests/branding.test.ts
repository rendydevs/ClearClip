import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyWhatsAppBranding,
  CLEARCLIP_WHATSAPP_BIO,
} from "../wa/branding";

describe("WhatsApp ClearClip branding", () => {
  it("uses a bio that fits WhatsApp's limit and ships a profile image", () => {
    expect(CLEARCLIP_WHATSAPP_BIO).toContain("ClearClip");
    expect(CLEARCLIP_WHATSAPP_BIO.length).toBeLessThanOrEqual(139);
    expect(
      existsSync(
        path.resolve("public/images/clearclip-whatsapp-profile.jpg"),
      ),
    ).toBe(true);
  });

  it("updates both the profile photo and bio for the linked account", async () => {
    const calls: string[] = [];
    const image = Buffer.from("profile-image");
    const result = await applyWhatsAppBranding(
      {
        user: { id: "628123456789:2@s.whatsapp.net" },
        updateProfilePicture: async (jid, payload) => {
          calls.push(`photo:${jid}:${payload.length}`);
        },
        updateProfileStatus: async (status) => {
          calls.push(`bio:${status}`);
        },
      },
      image,
    );

    expect(result).toEqual({ profilePicture: true, bio: true, error: null });
    expect(calls).toEqual([
      "photo:628123456789:2@s.whatsapp.net:13",
      `bio:${CLEARCLIP_WHATSAPP_BIO}`,
    ]);
  });

  it("still updates the bio when the photo update is rejected", async () => {
    let bioUpdated = false;
    const result = await applyWhatsAppBranding(
      {
        user: { id: "628123456789@s.whatsapp.net" },
        updateProfilePicture: async () => {
          throw new Error("photo refused");
        },
        updateProfileStatus: async () => {
          bioUpdated = true;
        },
      },
      Buffer.from("profile-image"),
    );

    expect(bioUpdated).toBe(true);
    expect(result.profilePicture).toBe(false);
    expect(result.bio).toBe(true);
    expect(result.error).toContain("foto profil: photo refused");
  });

  it("does not call WhatsApp without a linked account JID", async () => {
    let called = false;
    const result = await applyWhatsAppBranding(
      {
        user: null,
        updateProfilePicture: async () => {
          called = true;
        },
        updateProfileStatus: async () => {
          called = true;
        },
      },
      Buffer.from("profile-image"),
    );
    expect(called).toBe(false);
    expect(result).toEqual({
      profilePicture: false,
      bio: false,
      error: "JID akun WhatsApp belum tersedia.",
    });
  });
});
