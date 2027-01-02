import { errorMessage } from "./errors";

/** WhatsApp About supports up to 139 characters. */
export const CLEARCLIP_WHATSAPP_BIO =
  "ClearClip — jadikan video & fotomu lebih jernih sebelum ke Status. Cek clearclip.my.id";

export interface BrandingSocket {
  user?: { id: string } | null;
  updateProfilePicture: (jid: string, image: Buffer) => Promise<unknown>;
  updateProfileStatus: (status: string) => Promise<unknown>;
}

export interface BrandingResult {
  profilePicture: boolean;
  bio: boolean;
  error: string | null;
}

/**
 * Apply both pieces of ClearClip branding independently, so one rejected
 * WhatsApp mutation does not prevent the other from being attempted.
 */
export async function applyWhatsAppBranding(
  socket: BrandingSocket,
  profileImage: Buffer,
): Promise<BrandingResult> {
  const selfJid = socket.user?.id;
  if (!selfJid) {
    return {
      profilePicture: false,
      bio: false,
      error: "JID akun WhatsApp belum tersedia.",
    };
  }

  const results = await Promise.allSettled([
    socket.updateProfilePicture(selfJid, profileImage),
    socket.updateProfileStatus(CLEARCLIP_WHATSAPP_BIO),
  ]);
  const errors: string[] = [];
  if (results[0].status === "rejected") {
    errors.push(`foto profil: ${errorMessage(results[0].reason)}`);
  }
  if (results[1].status === "rejected") {
    errors.push(`bio: ${errorMessage(results[1].reason)}`);
  }
  return {
    profilePicture: results[0].status === "fulfilled",
    bio: results[1].status === "fulfilled",
    error: errors.length > 0 ? errors.join("; ") : null,
  };
}
