import { describe, expect, it } from "vitest";
import {
  buildImageMasterCaption,
  buildImagePreviewCaption,
  buildMasterCaption,
  buildPreviewCaption,
  classifyMedia,
  computeVideoBitrateKbps,
  extensionForImage,
  extensionForVideo,
  formatDuration,
  formatWait,
  isAllowedSender,
  isDirectChatJid,
  isHeicLike,
  isImageLike,
  isVideoLike,
  normalizeJid,
  normalizePhone,
  normalizeWhatsAppPhone,
  parseRecipientCommand,
  phoneCandidatesFromJids,
  phoneToJid,
  senderNumber,
} from "../lib/whatsapp";

describe("computeVideoBitrateKbps", () => {
  it("fits a 60 second video with audio into 15 MB", () => {
    // 15 MB = 120 Mb; 120000 kb / 60 s = 2000 kbps total.
    // (2000 - 128) * 0.97 = 1815.84 kbps
    expect(
      computeVideoBitrateKbps({
        durationSeconds: 60,
        targetBytes: 15_000_000,
        audioKbps: 128,
        maxKbps: 8000,
        minKbps: 600,
      }),
    ).toBe(1815);
  });

  it("uses the full audio budget only when the video has audio", () => {
    expect(
      computeVideoBitrateKbps({
        durationSeconds: 60,
        targetBytes: 15_000_000,
        audioKbps: 0,
        maxKbps: 8000,
        minKbps: 600,
      }),
    ).toBe(1940);
  });

  it("caps short clips at the configured maximum bitrate", () => {
    expect(
      computeVideoBitrateKbps({
        durationSeconds: 10,
        targetBytes: 15_000_000,
        audioKbps: 128,
        maxKbps: 8000,
        minKbps: 600,
      }),
    ).toBe(8000);
  });

  it("keeps at least the minimum bitrate", () => {
    expect(
      computeVideoBitrateKbps({
        durationSeconds: 60,
        targetBytes: 1_000_000,
        audioKbps: 128,
        maxKbps: 8000,
        minKbps: 600,
      }),
    ).toBe(600);
  });
});

describe("WhatsApp identifiers", () => {
  it("strips device suffixes and formatting", () => {
    expect(senderNumber("628123456789:12@s.whatsapp.net")).toBe(
      "628123456789",
    );
    expect(normalizeJid("628123456789:12@s.whatsapp.net")).toBe(
      "628123456789@s.whatsapp.net",
    );
    expect(normalizePhone("+62 812-3456-789")).toBe("628123456789");
  });

  it("identifies direct chats and ignores groups/broadcasts", () => {
    expect(isDirectChatJid("628123456789@s.whatsapp.net")).toBe(true);
    expect(isDirectChatJid("abc123@lid")).toBe(true);
    expect(isDirectChatJid("12345@g.us")).toBe(false);
    expect(isDirectChatJid("status@broadcast")).toBe(false);
  });

  it("supports an optional sender allowlist", () => {
    expect(isAllowedSender("628123456789@s.whatsapp.net", [])).toBe(true);
    expect(
      isAllowedSender("628123456789@s.whatsapp.net", ["628123456789"]),
    ).toBe(true);
    expect(
      isAllowedSender("628123456789@s.whatsapp.net", ["+62 812-3456-789"]),
    ).toBe(true);
    expect(
      isAllowedSender("628111111111@s.whatsapp.net", ["628123456789"]),
    ).toBe(false);
  });
});

describe("video metadata helpers", () => {
  it("formats durations as mm:ss", () => {
    expect(formatDuration(0)).toBe("00:00");
    expect(formatDuration(59.9)).toBe("00:59");
    expect(formatDuration(65)).toBe("01:05");
    expect(formatDuration(Number.NaN)).toBe("00:00");
  });

  it("detects video mime types and file extensions", () => {
    expect(isVideoLike("video/mp4", null)).toBe(true);
    expect(isVideoLike("application/octet-stream", "clip.MP4")).toBe(true);
    expect(isVideoLike("application/octet-stream", "clip.mov")).toBe(true);
    expect(isVideoLike("application/pdf", "notes.pdf")).toBe(false);
    expect(isVideoLike("image/jpeg", "photo.jpg")).toBe(false);
  });

  it("picks a safe extension for the stored input file", () => {
    expect(extensionForVideo("video/mp4", "a.mp4")).toBe(".mp4");
    expect(extensionForVideo("video/quicktime", "a.bin")).toBe(".mov");
    expect(extensionForVideo("video/3gpp", null)).toBe(".3gp");
    expect(extensionForVideo("application/octet-stream", "clip.mkv")).toBe(
      ".mkv",
    );
  });

  it("builds Indonesian captions for the preview and HD master", () => {
    const preview = buildPreviewCaption(24);
    expect(preview).toContain("dokumen");
    expect(preview).toContain("00:24");
    expect(preview).toContain("1080×1920");

    const master = buildMasterCaption(24);
    expect(master).toContain("File HD");
    expect(master).toContain("Status WhatsApp");
    expect(master).toContain("00:24");
  });

  it("normalizes Indonesian WhatsApp numbers typed on the web form", () => {
    expect(normalizeWhatsAppPhone("0812-3456-789")).toBe("628123456789");
    expect(normalizeWhatsAppPhone("+62 812 3456 789")).toBe("628123456789");
    expect(normalizeWhatsAppPhone("628123456789")).toBe("628123456789");
    expect(normalizeWhatsAppPhone("123")).toBeNull();
    expect(normalizeWhatsAppPhone("abc")).toBeNull();
    expect(phoneToJid("628123456789")).toBe("628123456789@s.whatsapp.net");
  });

  it("classifies images and picks safe extensions", () => {
    expect(classifyMedia("image/jpeg", "foto.jpg")).toBe("image");
    expect(classifyMedia("image/png", null)).toBe("image");
    expect(classifyMedia("application/octet-stream", "FOTO.WEBP")).toBe("image");
    expect(classifyMedia("image/heic", "IMG_0001.HEIC")).toBe("image");
    expect(classifyMedia("image/heif", null)).toBe("image");
    expect(classifyMedia("application/octet-stream", "IMG_0002.heic")).toBe(
      "image",
    );
    expect(classifyMedia("video/mp4", "klip.mp4")).toBe("video");
    expect(classifyMedia("application/pdf", "notes.pdf")).toBeNull();
    expect(isImageLike("image/jpeg", null)).toBe(true);
    expect(isImageLike("image/heic", null)).toBe(true);
    expect(isHeicLike("image/heif", null)).toBe(true);
    expect(isHeicLike("image/jpeg", "foto.jpg")).toBe(false);
    expect(isImageLike("image/gif", "anim.gif")).toBe(false);
    expect(extensionForImage("image/png", null)).toBe(".png");
    expect(extensionForImage("image/webp", "x.bin")).toBe(".webp");
    expect(extensionForImage("image/heic", null)).toBe(".heic");
    expect(extensionForImage("image/heif", "foto.heic")).toBe(".heif");
    expect(extensionForImage("image/jpeg", null)).toBe(".jpg");
  });

  it("adds part labels to captions for split videos", () => {
    const preview = buildPreviewCaption(45, { index: 1, total: 2 });
    expect(preview).toContain("Bagian 1 dari 2");
    const master = buildMasterCaption(45, { index: 2, total: 2 });
    expect(master).toContain("Bagian 2 dari 2");
    expect(master).toContain("berurutan");
    expect(buildPreviewCaption(30)).not.toContain("Bagian");
  });

  it("builds captions for processed images", () => {
    expect(buildImagePreviewCaption()).toContain("Gambar");
    expect(buildImagePreviewCaption()).toContain("dokumen");
    expect(buildImageMasterCaption()).toContain("gambar");
  });
});

describe("recipient verification command helpers", () => {
  it("parses verification, STOP, and MULAI commands", () => {
    expect(parseRecipientCommand("VERIFIKASI 123456")).toEqual({
      kind: "verify",
      code: "123456",
    });
    expect(parseRecipientCommand("  verifikasi   654321 ")).toEqual({
      kind: "verify",
      code: "654321",
    });
    expect(parseRecipientCommand("STOP")).toEqual({ kind: "stop" });
    expect(parseRecipientCommand("berhenti")).toEqual({ kind: "stop" });
    expect(parseRecipientCommand("MULAI")).toEqual({ kind: "resume" });
    expect(parseRecipientCommand("start")).toEqual({ kind: "resume" });
    expect(parseRecipientCommand("VERIFIKASI 12345")).toBeNull();
    expect(parseRecipientCommand("halo bot")).toBeNull();
  });

  it("extracts phone-number JIDs but never treats a LID as a phone", () => {
    expect(
      phoneCandidatesFromJids([
        "123456789012345@lid",
        "628123456789:4@s.whatsapp.net",
        "628123456789@c.us",
        null,
      ]),
    ).toEqual(["628123456789"]);
    expect(phoneCandidatesFromJids(["123456789012345@lid"])).toEqual([]);
    expect(phoneCandidatesFromJids(["not-a-number@s.whatsapp.net"])).toEqual([]);
  });

  it("formats quota waits in seconds, minutes, and hours", () => {
    expect(formatWait(45)).toBe("45 detik");
    expect(formatWait(61)).toBe("2 menit");
    expect(formatWait(3_600)).toBe("1 jam");
    expect(formatWait(7_200)).toBe("2 jam");
  });
});
