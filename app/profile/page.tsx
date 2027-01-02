import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ProfileView } from "@/components/profile-view";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Profil — ClearClip",
  description:
    "Lihat sesi verifikasi ClearClip, sisa kuota, paket gratis mode grup, dan status pengiriman lewat Hermes.",
  alternates: { canonical: "/profile" },
};

export default function ProfilePage() {
  const configuredInvite = process.env.CLEARCLIP_GROUP_INVITE_URL?.trim() || "";
  const groupInviteUrl = configuredInvite.startsWith(
    "https://chat.whatsapp.com/",
  )
    ? configuredInvite
    : null;
  const rawDeleteSeconds = Number(
    process.env.CLEARCLIP_GROUP_DELETE_SECONDS || "300",
  );
  const deleteAfterSeconds =
    Number.isFinite(rawDeleteSeconds) && rawDeleteSeconds >= 30
      ? Math.floor(rawDeleteSeconds)
      : 300;

  return (
    <div className="min-h-screen bg-paper">
      <PageHeader active="profile" />
      <main>
        <ProfileView
          groupInviteUrl={groupInviteUrl}
          deleteAfterSeconds={deleteAfterSeconds}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
