"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import { cn } from "@/lib/cn";
import {
  classifyMedia,
  formatDuration,
  isHeicLike,
  normalizeWhatsAppPhone,
} from "@/lib/whatsapp";
import {
  ArrowRightIcon,
  CheckIcon,
  FilmIcon,
  UploadIcon,
} from "@/components/icons";
import { UploadTipToast } from "@/components/upload-tip-toast";

const STATUS_SEGMENT_SECONDS = 90;
const MAX_VIDEO_SECONDS = 180;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
/** Below the ±4.5 MB request-body limit of Vercel Functions. */
const DIRECT_UPLOAD_THRESHOLD = 3_500_000;

type Phase = "idle" | "uploading" | "processing" | "done" | "error";

const PROGRESS_STEPS = [
  "Mengunggah file",
  "Memproses media",
  "Mengirim ke WhatsApp",
  "Selesai",
];

function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

function stepFor(phase: Phase, jobStatus: string | null): number {
  if (phase === "uploading") return 0;
  if (phase === "done") return 3;
  if (jobStatus === "ready" || jobStatus === "sending") return 2;
  if (jobStatus === "completed") return 3;
  return 1;
}

async function submitUpload({
  file,
  phone,
  splitConsent,
}: {
  file: File;
  phone: string;
  splitConsent: boolean;
}): Promise<Response> {
  const buildForm = () => {
    const form = new FormData();
    form.append("file", file);
    form.append("phone", phone);
    form.append("splitConsent", splitConsent ? "true" : "false");
    return form;
  };

  if (file.size > DIRECT_UPLOAD_THRESHOLD) {
    const ticketResponse = await fetch("/api/uploads/ticket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
    if (ticketResponse.ok) {
      const ticketData = (await ticketResponse.json().catch(() => ({}))) as {
        ticket?: string;
        uploadUrl?: string;
      };
      if (!ticketData.ticket || !ticketData.uploadUrl) {
        throw new Error("Respons tiket upload tidak valid.");
      }
      const directForm = buildForm();
      directForm.append("ticket", ticketData.ticket);
      try {
        return await fetch(ticketData.uploadUrl, {
          method: "POST",
          body: directForm,
        });
      } catch {
        throw new Error(
          "Upload langsung ke server bot gagal. Pastikan server bot bisa dijangkau lalu coba lagi.",
        );
      }
    }
    if (ticketResponse.status !== 404) {
      const ticketError = (await ticketResponse.json().catch(() => ({}))) as {
        error?: string;
      };
      throw new Error(
        ticketError.error || "Gagal menyiapkan upload langsung.",
      );
    }
  }

  return fetch("/api/uploads", { method: "POST", body: buildForm() });
}

export function UploadForm() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [splitConsent, setSplitConsent] = useState(false);
  const [serverConsentRequired, setServerConsentRequired] = useState(false);
  const [jobParts, setJobParts] = useState(1);
  const [jobMediaType, setJobMediaType] = useState<
    "video" | "image" | null
  >(null);
  const [phone, setPhone] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const tipTimerRef = useRef<number | null>(null);
  const [tipVisible, setTipVisible] = useState(false);

  const normalizedPhone = normalizeWhatsAppPhone(phone);
  const mediaKind = file ? classifyMedia(file.type, file.name) : null;
  const heicPreview = file ? isHeicLike(file.type, file.name) : false;
  const busy = phase === "uploading" || phase === "processing";
  const durationTooLong =
    mediaKind === "video" &&
    duration !== null &&
    duration > MAX_VIDEO_SECONDS + 0.25;
  const needsSplit =
    mediaKind === "video" &&
    duration !== null &&
    duration > STATUS_SEGMENT_SECONDS + 0.25 &&
    !durationTooLong;
  const consentRequired = serverConsentRequired || needsSplit;
  const durationKnown =
    mediaKind === "image" || duration !== null || serverConsentRequired;
  const canSubmit =
    Boolean(file) &&
    Boolean(normalizedPhone) &&
    !busy &&
    !durationTooLong &&
    durationKnown &&
    (!consentRequired || splitConsent) &&
    phase !== "done";

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      if (tipTimerRef.current !== null) {
        window.clearTimeout(tipTimerRef.current);
      }
    };
  }, []);

  function hideUploadTip() {
    if (tipTimerRef.current !== null) {
      window.clearTimeout(tipTimerRef.current);
      tipTimerRef.current = null;
    }
    setTipVisible(false);
  }

  function showUploadTip() {
    if (tipTimerRef.current !== null) {
      window.clearTimeout(tipTimerRef.current);
    }
    setTipVisible(true);
    tipTimerRef.current = window.setTimeout(() => {
      tipTimerRef.current = null;
      setTipVisible(false);
    }, 4000);
  }

  useEffect(() => {
    if (phase !== "processing" || !jobId) return;
    let cancelled = false;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const response = await fetch(`/api/jobs/${jobId}`, {
          cache: "no-store",
        });
        const data = (await response.json().catch(() => ({}))) as {
          status?: string;
          message?: string;
          error?: string;
          mediaType?: "video" | "image";
          parts?: number;
        };
        if (cancelled) return;
        if (!response.ok) {
          throw new Error(data.error || "Gagal memeriksa status media.");
        }

        setJobStatus(data.status ?? null);
        setStatusMessage(data.message ?? null);
        if (data.mediaType) setJobMediaType(data.mediaType);
        if (typeof data.parts === "number") setJobParts(data.parts);
        if (data.status === "completed") {
          setPhase("done");
          return;
        }
        if (data.status === "failed") {
          setPhase("error");
          setError(data.message || "Media gagal diproses. Silakan coba lagi.");
          return;
        }
      } catch (pollError) {
        if (!cancelled) {
          setPhase("error");
          setError(
            pollError instanceof Error
              ? pollError.message
              : "Gagal memeriksa status media.",
          );
          return;
        }
      }
      if (!cancelled) timer = window.setTimeout(poll, 2500);
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [phase, jobId]);

  function releasePreview() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }

  function resetForm() {
    hideUploadTip();
    releasePreview();
    setFile(null);
    setPreviewUrl(null);
    setDuration(null);
    setSplitConsent(false);
    setServerConsentRequired(false);
    setJobParts(1);
    setJobMediaType(null);
    setPhone("");
    setPhase("idle");
    setJobId(null);
    setJobStatus(null);
    setStatusMessage(null);
    setError(null);
    setDragging(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function chooseFile(next: File | null) {
    if (busy) return;
    setError(null);
    setJobId(null);
    setJobStatus(null);
    setStatusMessage(null);
    setPhase("idle");

    if (!next) {
      releasePreview();
      setFile(null);
      setPreviewUrl(null);
      setDuration(null);
      return;
    }
    const nextKind = classifyMedia(next.type, next.name);
    if (!nextKind) {
      releasePreview();
      setFile(null);
      setPreviewUrl(null);
      setDuration(null);
      setError(
        "Format harus video (MP4, MOV, 3GP, WebM) atau gambar (JPG, PNG, WebP, HEIC).",
      );
      return;
    }
    const sizeLimit =
      nextKind === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
    if (next.size > sizeLimit) {
      releasePreview();
      setFile(null);
      setPreviewUrl(null);
      setDuration(null);
      setError(
        nextKind === "image"
          ? "Ukuran gambar melebihi batas 25 MB."
          : "Ukuran video melebihi batas 100 MB.",
      );
      return;
    }

    releasePreview();
    const url = URL.createObjectURL(next);
    previewUrlRef.current = url;
    setPreviewUrl(url);
    setFile(next);
    setDuration(null);
    setSplitConsent(false);
    setServerConsentRequired(false);
    setJobParts(1);
    setJobMediaType(nextKind);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    chooseFile(event.target.files?.[0] ?? null);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    chooseFile(event.dataTransfer.files?.[0] ?? null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !normalizedPhone || busy) return;
    if (mediaKind === "video" && duration === null && !serverConsentRequired) {
      setError("Durasi video belum terbaca. Tunggu preview selesai dimuat.");
      return;
    }
    if (durationTooLong) {
      setError(
        "Durasi video melebihi batas 180 detik (2 bagian × 90 detik). Potong dulu videonya.",
      );
      return;
    }
    if (consentRequired && !splitConsent) {
      setError(
        "Centang persetujuan agar video dapat dibagi menjadi dua bagian.",
      );
      return;
    }

    showUploadTip();
    setPhase("uploading");
    setError(null);
    setJobStatus(null);
    setStatusMessage("Mengunggah file ke server…");

    try {
      const response = await submitUpload({
        file,
        phone,
        splitConsent:
          mediaKind === "video" && consentRequired && splitConsent,
      });
      const data = (await response.json().catch(() => ({}))) as {
        jobId?: string;
        error?: string;
        code?: string;
      };
      if (response.status === 422 && data.code === "SPLIT_CONSENT_REQUIRED") {
        setServerConsentRequired(true);
        setPhase("error");
        setError(
          data.error ||
            "Video lebih dari 90 detik dan akan dibagi menjadi dua bagian. Centang persetujuan lalu kirim ulang.",
        );
        return;
      }
      if (!response.ok || !data.jobId) {
        throw new Error(data.error || "Upload gagal. Coba lagi.");
      }
      setJobId(data.jobId);
      setJobStatus("queued");
      setStatusMessage("File masuk antrean pemrosesan.");
      setPhase("processing");
    } catch (submitError) {
      setPhase("error");
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Upload gagal. Coba lagi.",
      );
    }
  }

  const doneIsImage = (jobMediaType ?? mediaKind) === "image";

  if (phase === "done") {
    return (
      <>
        <div className="rounded-card border border-rule bg-sand p-6 md:p-8">
        <div className="flex h-11 w-11 items-center justify-center rounded-btn bg-charcoal text-lime">
          <CheckIcon className="h-5 w-5" />
        </div>
        <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
          Terkirim
        </p>
        <h2 className="mt-3 font-display text-[clamp(1.8rem,3vw,2.4rem)] font-normal leading-[1.08] tracking-[-0.02em] text-ink">
          Selesai. Cek WhatsApp Anda.
        </h2>
        <p className="mt-4 max-w-[52ch] text-[15px] leading-relaxed text-ink-soft">
          {doneIsImage ? (
            <>
              Gambar HD dikirim sebagai <strong>dokumen</strong> di chat
              WhatsApp. Unduh dan simpan ke galeri. Gambar preview juga dikirim
              di chat yang sama.
            </>
          ) : jobParts > 1 ? (
            <>
              Video dikirim dalam <strong>{jobParts} bagian berurutan</strong>{" "}
              (masing-masing maksimal 90 detik) agar bisa diunggah sebagai
              Status. Setiap bagian dikirim sebagai dokumen HD dan video
              preview.
            </>
          ) : (
            <>
              File master HD dikirim sebagai <strong>dokumen</strong> di chat
              WhatsApp. Unduh dan simpan ke galeri untuk kualitas terbaik.
              Video preview juga dikirim di chat yang sama agar mudah ditonton
              atau di-forward.
            </>
          )}
        </p>
        <p className="mt-4 max-w-[52ch] text-xs leading-relaxed text-muted">
          Kualitas akhir saat diunggah ke Status tetap mengikuti kompresi
          WhatsApp. Gunakan file dokumen HD untuk hasil paling jernih.
        </p>
        <button
          type="button"
          onClick={resetForm}
          className="mt-7 inline-flex h-12 items-center justify-center gap-2 rounded-btn bg-charcoal px-5 text-sm font-medium text-cream transition-colors duration-300 ease-standard hover:bg-void focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink active:translate-y-px"
        >
          Unggah media lain
          <ArrowRightIcon className="h-4 w-4" />
        </button>
        </div>
        <UploadTipToast visible={tipVisible} onClose={hideUploadTip} />
      </>
    );
  }

  const activeStep = stepFor(phase, jobStatus);

  return (
    <>
      <form
        onSubmit={handleSubmit}
        className="rounded-card border border-rule bg-sand p-5 sm:p-7 md:p-8"
      >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-ink-soft">
            Form unggah
          </p>
          <h2 className="mt-3 font-display text-[clamp(1.75rem,3vw,2.35rem)] font-normal leading-[1.08] tracking-[-0.02em] text-ink">
            Pilih video atau gambar &amp; nomor tujuan.
          </h2>
        </div>
        <span className="inline-flex h-7 items-center rounded-pill border border-rule px-3 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft">
          Video 90 dtk/bagian
        </span>
      </div>

      <div className="mt-7 space-y-6">
        <div>
          <label
            htmlFor="upload-video"
            className="mb-2 block text-sm font-medium text-ink"
          >
            Video atau gambar
          </label>
          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!busy) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={cn(
              "relative rounded-card border border-dashed bg-paper/70 transition-colors duration-300 ease-standard focus-within:border-ink focus-within:ring-2 focus-within:ring-ink/20",
              dragging ? "border-ink bg-paper" : "border-rule/70",
              busy && "opacity-70",
            )}
          >
            <input
              ref={fileInputRef}
              id="upload-video"
              name="file"
              type="file"
              accept="video/mp4,video/quicktime,video/3gpp,video/webm,image/jpeg,image/png,image/webp,image/heic,image/heif,.mp4,.mov,.3gp,.webm,.mkv,.jpg,.jpeg,.png,.webp,.heic,.heif"
              onChange={handleFileChange}
              disabled={busy}
              className="sr-only"
            />

            {file && previewUrl ? (
              <div className="p-3 sm:p-4">
                {mediaKind === "image" ? (
                  heicPreview ? (
                    <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-btn bg-void px-6 py-10 text-center text-cream">
                      <span className="inline-flex h-12 w-12 items-center justify-center rounded-btn bg-charcoal text-lime">
                        <FilmIcon className="h-5 w-5" />
                      </span>
                      <div>
                        <p className="text-sm font-medium">Pratinjau HEIC</p>
                        <p className="mt-1.5 max-w-[40ch] font-mono text-[10px] uppercase leading-relaxed tracking-[0.1em] text-sand/70">
                          Browser mungkin tidak menampilkan HEIC. File tetap
                          dikonversi ke JPG atau PNG oleh server.
                        </p>
                      </div>
                    </div>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewUrl}
                      alt="Pratinjau gambar yang akan diproses"
                      className="mx-auto max-h-[420px] w-full rounded-btn bg-void object-contain"
                    />
                  )
                ) : (
                  <video
                    src={previewUrl}
                    controls
                    muted
                    playsInline
                    preload="metadata"
                    onLoadedMetadata={(event) => {
                      const value = event.currentTarget.duration;
                      if (Number.isFinite(value)) setDuration(value);
                    }}
                    className="mx-auto max-h-[420px] w-full rounded-btn bg-void object-contain"
                  />
                )}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 truncate font-mono text-[11px] uppercase tracking-[0.05em] text-ink">
                      <FilmIcon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{file.name}</span>
                    </p>
                    <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
                      {formatBytes(file.size)}
                      {mediaKind === "image"
                        ? " · gambar"
                        : duration !== null
                          ? ` · ${formatDuration(duration)}`
                          : " · membaca durasi…"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={busy}
                    className="inline-flex min-h-10 items-center rounded-btn border border-rule bg-paper px-3 font-mono text-[10px] uppercase tracking-[0.12em] text-ink transition-colors duration-300 ease-standard hover:border-ink disabled:opacity-50"
                  >
                    Ganti file
                  </button>
                </div>
              </div>
            ) : (
              <label
                htmlFor="upload-video"
                className="flex min-h-[230px] cursor-pointer flex-col items-center justify-center gap-4 px-6 py-10 text-center"
              >
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-btn bg-charcoal text-lime">
                  <UploadIcon className="h-5 w-5" />
                </span>
                <span>
                  <span className="block text-[15px] font-medium text-ink">
                    Tarik video atau gambar ke sini, atau klik untuk memilih
                  </span>
                  <span className="mt-1.5 block font-mono text-[10px] uppercase leading-relaxed tracking-[0.12em] text-muted">
                    MP4 · MOV · 3GP · JPG · PNG · WebP · HEIC — maks. 100 MB video / 25 MB gambar
                  </span>
                </span>
              </label>
            )}
          </div>
          {durationTooLong && (
            <p className="mt-2 text-sm text-orange">
              Durasi {formatDuration(duration ?? 0)} melebihi batas 180 detik
              (2 bagian × 90 detik). Potong dulu videonya sebelum diunggah.
            </p>
          )}
          {consentRequired && !durationTooLong && (
            <div className="mt-3 rounded-btn border border-orange/40 bg-orange/5 p-4">
              <p className="text-sm leading-relaxed text-ink">
                {duration !== null
                  ? `Video ini ${formatDuration(duration)}. Status WhatsApp dibatasi 90 detik per unggahan, jadi video akan dibagi menjadi 2 bagian (masing-masing ±${formatDuration(duration / 2)}).`
                  : "Video ini lebih dari 90 detik. Status WhatsApp dibatasi 90 detik per unggahan, jadi video akan dibagi menjadi 2 bagian."}
              </p>
              <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-ink-soft">
                <input
                  type="checkbox"
                  checked={splitConsent}
                  onChange={(event) => setSplitConsent(event.target.checked)}
                  disabled={busy}
                  className="mt-1 h-4 w-4 shrink-0 accent-ink"
                />
                <span>
                  Saya setuju video ini dibagi menjadi dua bagian untuk
                  diunggah ke Status WhatsApp.
                </span>
              </label>
            </div>
          )}
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Gunakan file asli dari galeri, bukan hasil forward WhatsApp, agar
            detail terbaik ikut diproses.
          </p>
        </div>

        <div>
          <label
            htmlFor="upload-phone"
            className="mb-2 block text-sm font-medium text-ink"
          >
            Nomor WhatsApp tujuan
          </label>
          <input
            id="upload-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="08123456789 atau +628123456789"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            disabled={busy}
            aria-invalid={Boolean(phone) && !normalizedPhone}
            aria-describedby="upload-phone-help"
            className="h-12 w-full rounded-btn border border-rule bg-paper px-4 text-base text-ink placeholder:text-muted/80 transition-colors duration-300 ease-standard focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/25 disabled:opacity-60"
          />
          <p
            id="upload-phone-help"
            className="mt-2 text-xs leading-relaxed text-muted"
          >
            Hasil diproses dikirim dari nomor WhatsApp server ke nomor ini.
            Kamu tidak perlu chat ke bot.
          </p>
          {phone && !normalizedPhone && (
            <p className="mt-2 text-sm text-orange">
              Nomor belum valid. Gunakan format Indonesia (08…) atau awali
              dengan kode negara (+62…).
            </p>
          )}
        </div>
      </div>

      {(busy || phase === "error") && (
        <div
          aria-live="polite"
          className="mt-6 rounded-btn border border-rule/60 bg-paper p-4"
        >
          {phase === "error" ? (
            <p role="alert" className="text-sm leading-relaxed text-orange">
              {error ?? "Terjadi kesalahan. Coba lagi."}
            </p>
          ) : (
            <>
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin rounded-pill border-2 border-ink/25 border-t-ink"
                />
                <p className="text-sm text-ink">
                  {statusMessage ?? "Sedang memproses…"}
                </p>
              </div>
              <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PROGRESS_STEPS.map((label, index) => {
                  const isActive = index === activeStep;
                  const isDone = index < activeStep;
                  return (
                    <li
                      key={label}
                      className={cn(
                        "rounded-btn border px-2.5 py-2 font-mono text-[9px] uppercase leading-snug tracking-[0.08em]",
                        isDone
                          ? "border-ink/25 bg-ink/5 text-ink-soft"
                          : isActive
                            ? "border-ink text-ink"
                            : "border-rule/30 text-muted",
                      )}
                    >
                      {String(index + 1).padStart(2, "0")} / {label}
                    </li>
                  );
                })}
              </ol>
              <p className="mt-3 text-xs leading-relaxed text-muted">
                Biarkan halaman ini terbuka sampai proses selesai. Gambar
                biasanya selesai dalam hitungan detik. Video low-res ≤30 detik
                memakai AI upscale dan bisa memerlukan beberapa menit; video
                lebih dari 90 detik diproses menjadi dua bagian.
              </p>
            </>
          )}
        </div>
      )}

      {phase === "error" && (
        <button
          type="button"
          onClick={() => {
            setError(null);
            setPhase("idle");
            setJobStatus(null);
            setStatusMessage(null);
          }}
          className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-ink underline decoration-rule underline-offset-4 transition-colors duration-300 ease-standard hover:decoration-ink"
        >
          Coba lagi
        </button>
      )}

      <button
        type="submit"
        disabled={!canSubmit}
        className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-btn border border-lime bg-lime px-5 text-sm font-semibold text-ink transition-colors duration-300 ease-standard hover:bg-sage focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45"
      >
        {busy ? "Sedang diproses…" : "Proses & Kirim ke WhatsApp"}
        {!busy && <ArrowRightIcon className="h-4 w-4" />}
      </button>
      <p className="mt-3 text-xs leading-relaxed text-muted">
        Hasil dikirim lewat WhatsApp: file HD sebagai dokumen, lalu preview di
        chat yang sama. Video lebih dari 90 detik dikirim per bagian setelah
        kamu menyetujui pemecahannya.
      </p>
      </form>
      <UploadTipToast visible={tipVisible} onClose={hideUploadTip} />
    </>
  );
}
