import {
  BotUnavailableError,
  botRequest,
  errorText,
  jsonError,
  relayJson,
} from "@/lib/bot-api";
import {
  requestIp,
  uploadIpLimiter,
} from "@/lib/upload-limits";
import { classifyMedia, normalizeWhatsAppPhone } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function limitFromEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ip = requestIp(request);

    const ipQuota = uploadIpLimiter.consume(ip);
    if (!ipQuota.allowed) {
      return jsonError(
        429,
        `Terlalu banyak unggahan dari alamat ini. Coba lagi dalam ${Math.ceil(ipQuota.retryAfterSeconds / 60)} menit.`,
        { "Retry-After": String(ipQuota.retryAfterSeconds) },
      );
    }

    const maxVideoMb = limitFromEnv("WA_MAX_INPUT_MB", 100);
    const maxImageMb = limitFromEnv("WA_MAX_IMAGE_MB", 25);
    const maxDeclaredBytes =
      Math.max(maxVideoMb, maxImageMb) * 1024 * 1024;
    const declared = Number(request.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxDeclaredBytes + 2_000_000) {
      return jsonError(413, "Ukuran file melebihi batas server.");
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return jsonError(400, "Format upload tidak valid.");
    }

    const phoneRaw = form.get("phone");
    const phone = normalizeWhatsAppPhone(
      typeof phoneRaw === "string" ? phoneRaw : "",
    );
    if (!phone) {
      return jsonError(
        400,
        "Nomor WhatsApp tidak valid. Contoh: 08123456789 atau +628123456789.",
      );
    }

    const videoEntry = form.get("file") ?? form.get("video");
    if (
      !videoEntry ||
      typeof videoEntry === "string" ||
      typeof (videoEntry as File).arrayBuffer !== "function"
    ) {
      return jsonError(400, "Pilih file video atau gambar terlebih dahulu.");
    }
    const video = videoEntry as File;
    const fileName = video.name || "video.mp4";
    const mediaKind = classifyMedia(video.type, fileName);
    if (!mediaKind) {
      return jsonError(
        415,
        "Format harus video (MP4, MOV, 3GP, WebM) atau gambar (JPG, PNG, WebP, HEIC).",
      );
    }
    if (video.size <= 0) return jsonError(400, "File kosong.");
    const maxMb = mediaKind === "image" ? maxImageMb : maxVideoMb;
    const maxBytes = maxMb * 1024 * 1024;
    if (video.size > maxBytes) {
      return jsonError(
        413,
        `Ukuran ${mediaKind === "image" ? "gambar" : "video"} melebihi batas ${maxMb} MB.`,
      );
    }

    const verificationTokenRaw = form.get("verificationToken");
    const verificationToken =
      typeof verificationTokenRaw === "string" ? verificationTokenRaw : "";
    if (!verificationToken) {
      return jsonError(
        403,
        "Verifikasi nomor WhatsApp diperlukan. Buat kode di halaman unggah, lalu kirim kode itu dari WhatsApp Anda ke Licita.",
      );
    }

    const outbound = new FormData();
    outbound.append("phone", phone);
    outbound.append("file", video, fileName);
    outbound.append("verificationToken", verificationToken);
    outbound.append(
      "splitConsent",
      form.get("splitConsent") === "true" ? "true" : "false",
    );

    let upstream: Response;
    try {
      upstream = await botRequest("/api/jobs", {
        method: "POST",
        headers: { "x-clearclip-client-ip": ip },
        body: outbound,
      });
    } catch (error) {
      if (error instanceof BotUnavailableError) {
        return jsonError(503, error.message);
      }
      throw error;
    }
    return relayJson(upstream);
  } catch (error) {
    console.error(`[api/uploads] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}
