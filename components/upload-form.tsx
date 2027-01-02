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
const VERIFICATION_STORAGE_KEY = "clearclip_upload_verification";

type Phase = "idle" | "uploading" | "processing" | "done" | "error";
type VerificationPhase =
  | "idle"
  | "sending"
  | "awaiting_code"
  | "verified"
  | "error";

interface VerificationSession {
  phone: string;
  token: string;
  codeExpiresAt: number;
  resendAt: number;
  uploadLimit: number;
  verificationCode: string;
  command: string;
  waMeUrl: string | null;
  groupInviteUrl: string | null;
}

const PROGRESS_STEPS = [
  "Mengunggah file",
  "Memproses media",
  "Mengirim lewat Hermes",
  "Selesai",
];

function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

function formatCountdown(milliseconds: number): string {
  const total = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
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
  verificationToken,
  splitConsent,
}: {
  file: File;
  phone: string;
  verificationToken: string;
  splitConsent: boolean;
}): Promise<Response> {
  const buildForm = () => {
    const form = new FormData();
    form.append("file", file);
    form.append("phone", phone);
    form.append("verificationToken", verificationToken);
    form.append("splitConsent", splitConsent ? "true" : "false");
    return form;
  };

  if (file.size > DIRECT_UPLOAD_THRESHOLD) {
    const ticketResponse = await fetch("/api/uploads/ticket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, verificationToken }),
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
        code?: string;
      };
      const error = new Error(
        ticketError.error || "Gagal menyiapkan upload langsung.",
      ) as Error & { code?: string };
      error.code = ticketError.code;
      throw error;
    }
  }

  return fetch("/api/uploads", { method: "POST", body: buildForm() });
}

export function UploadForm({
  groupInviteUrl: initialGroupInviteUrl = null,
}: {
  groupInviteUrl?: string | null;
}) {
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
  const [verification, setVerification] =
    useState<VerificationSession | null>(null);
  const [verificationPhase, setVerificationPhase] =
    useState<VerificationPhase>("idle");
  const [verificationError, setVerificationError] = useState<string | null>(
    null,
  );
  const [groupInviteUrl, setGroupInviteUrl] = useState<string | null>(
    initialGroupInviteUrl,
  );
  const [verifiedName, setVerifiedName] = useState<string | null>(null);
  const [copiedCommand, setCopiedCommand] = useState(false);
  const [verifiedUntil, setVerifiedUntil] = useState<number | null>(null);
  const [remainingUploads, setRemainingUploads] = useState<number | null>(null);
  const [activeVerificationUntil, setActiveVerificationUntil] = useState<
    number | null
  >(null);
  const [clock, setClock] = useState(() => Date.now());
  const [restoringVerification, setRestoringVerification] = useState(true);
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
  const verificationConfirmed =
    verificationPhase === "verified" &&
    verification?.phone === normalizedPhone &&
    verifiedUntil !== null &&
    clock < verifiedUntil &&
    remainingUploads !== 0;
  const codeExpired =
    verificationPhase === "awaiting_code" &&
    verification !== null &&
    clock >= verification.codeExpiresAt;
  const resendRemaining = verification
    ? Math.max(0, verification.resendAt - clock)
    : 0;
  const verifiedRemaining = verifiedUntil
    ? Math.max(0, verifiedUntil - clock)
    : 0;
  const activeVerificationRemaining = activeVerificationUntil
    ? Math.max(0, activeVerificationUntil - clock)
    : 0;
  const canSubmit =
    Boolean(file) &&
    Boolean(normalizedPhone) &&
    verificationConfirmed &&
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

  useEffect(() => {
    if (
      verificationPhase !== "awaiting_code" &&
      verificationPhase !== "verified" &&
      !activeVerificationUntil
    ) {
      return;
    }
    const tick = () => setClock(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [activeVerificationUntil, verificationPhase]);

  useEffect(() => {
    if (!activeVerificationUntil || clock < activeVerificationUntil) return;
    setActiveVerificationUntil(null);
  }, [activeVerificationUntil, clock]);

  useEffect(() => {
    if (
      verificationPhase !== "verified" ||
      !verifiedUntil ||
      clock < verifiedUntil
    ) {
      return;
    }
    setVerification(null);
    setVerificationPhase("error");
    setVerificationError(
      "Masa verifikasi 10 menit sudah habis. Minta kode verifikasi baru.",
    );
    setVerifiedUntil(null);
    setRemainingUploads(null);
    setVerifiedName(null);
  }, [clock, verificationPhase, verifiedUntil]);

  // The inbound code flow has no "confirm" button. Poll the challenge started
  // by this browser until Licita receives the user's WhatsApp message and the
  // backend marks the session verified.
  useEffect(() => {
    if (
      verificationPhase !== "awaiting_code" ||
      !verification ||
      !verification.phone ||
      !verification.token
    ) {
      return;
    }
    let cancelled = false;
    let timer: number | undefined;

    const poll = async () => {
      if (Date.now() >= verification.codeExpiresAt) return;
      try {
        const response = await fetch("/api/verify/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phone: verification.phone,
            verificationToken: verification.token,
          }),
          signal: AbortSignal.timeout(8000),
        });
        const data = (await response.json().catch(() => ({}))) as {
          status?: string;
          expiresAt?: number;
          remainingUploads?: number;
          identity?: { displayName?: string };
        };
        if (!cancelled && response.ok) {
          if (
            data.status === "verified" &&
            typeof data.expiresAt === "number" &&
            data.expiresAt > Date.now()
          ) {
            setVerifiedUntil(data.expiresAt);
            setRemainingUploads(
              typeof data.remainingUploads === "number"
                ? data.remainingUploads
                : verification.uploadLimit,
            );
            setVerifiedName(
              typeof data.identity?.displayName === "string"
                ? data.identity.displayName
                : null,
            );
            setVerificationError(null);
            setVerificationPhase("verified");
            setClock(Date.now());
            return;
          }
          if (data.status === "invalid") {
            setVerification(null);
            setVerificationPhase("error");
            setVerificationError(
              "Sesi verifikasi tidak valid. Buat kode baru dari halaman ini.",
            );
            return;
          }
        }
      } catch {
        // Network hiccups are retried until the code expires.
      }
      if (!cancelled) timer = window.setTimeout(poll, 1600);
    };

    timer = window.setTimeout(poll, 1200);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [verification, verificationPhase]);

  useEffect(() => {
    let cancelled = false;
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(VERIFICATION_STORAGE_KEY);
      window.localStorage.removeItem(VERIFICATION_STORAGE_KEY);
    } catch {
      // Storage can be disabled by browser privacy settings.
    }
    if (!raw) {
      setRestoringVerification(false);
      return;
    }

    let saved: {
      phone?: unknown;
      token?: unknown;
      expiresAt?: unknown;
      remainingUploads?: unknown;
      uploadLimit?: unknown;
    };
    try {
      saved = JSON.parse(raw) as typeof saved;
    } catch {
      setRestoringVerification(false);
      return;
    }
    const savedPhone =
      typeof saved.phone === "string"
        ? normalizeWhatsAppPhone(saved.phone)
        : null;
    const savedToken = typeof saved.token === "string" ? saved.token : "";
    const savedExpiry =
      typeof saved.expiresAt === "number" ? saved.expiresAt : 0;
    if (
      !savedPhone ||
      !savedToken ||
      savedToken.length > 512 ||
      savedExpiry <= Date.now()
    ) {
      setRestoringVerification(false);
      return;
    }

    const restore = async () => {
      try {
        const response = await fetch("/api/verify/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phone: savedPhone,
            verificationToken: savedToken,
          }),
          signal: AbortSignal.timeout(8000),
        });
        const data = (await response.json().catch(() => ({}))) as {
          status?: string;
          expiresAt?: number;
          remainingUploads?: number;
          identity?: { displayName?: string };
        };
        if (
          cancelled ||
          !response.ok ||
          data.status !== "verified" ||
          typeof data.expiresAt !== "number" ||
          data.expiresAt <= Date.now()
        ) {
          return;
        }
        setPhone(savedPhone);
        setVerification({
          phone: savedPhone,
          token: savedToken,
          codeExpiresAt: 0,
          resendAt: 0,
          uploadLimit:
            typeof saved.uploadLimit === "number" ? saved.uploadLimit : 4,
          verificationCode: "",
          command: "",
          waMeUrl: null,
          groupInviteUrl: null,
        });
        setVerifiedUntil(data.expiresAt);
        setRemainingUploads(
          typeof data.remainingUploads === "number"
            ? data.remainingUploads
            : typeof saved.remainingUploads === "number"
              ? saved.remainingUploads
              : null,
        );
        setVerifiedName(
          typeof data.identity?.displayName === "string"
            ? data.identity.displayName
            : null,
        );
        setVerificationError(null);
        setVerificationPhase("verified");
        setClock(Date.now());
      } catch {
        // The saved session is simply ignored when the bot cannot be reached.
      } finally {
        if (!cancelled) setRestoringVerification(false);
      }
    };
    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      if (
        verificationPhase === "verified" &&
        verification &&
        verifiedUntil &&
        remainingUploads !== null
      ) {
        window.localStorage.setItem(
          VERIFICATION_STORAGE_KEY,
          JSON.stringify({
            phone: verification.phone,
            token: verification.token,
            expiresAt: verifiedUntil,
            remainingUploads,
            uploadLimit: verification.uploadLimit,
          }),
        );
      } else {
        window.localStorage.removeItem(VERIFICATION_STORAGE_KEY);
      }
    } catch {
      // Storage can be disabled by browser privacy settings.
    }
  }, [remainingUploads, verification, verificationPhase, verifiedUntil]);

  function resetVerification() {
    setVerification(null);
    setVerificationPhase("idle");
    setVerificationError(null);
    setVerifiedUntil(null);
    setRemainingUploads(null);
    setActiveVerificationUntil(null);
    setGroupInviteUrl(initialGroupInviteUrl);
    setVerifiedName(null);
    setCopiedCommand(false);
  }

  async function startVerification() {
    if (
      !normalizedPhone ||
      busy ||
      verificationPhase === "sending" ||
      activeVerificationRemaining > 0 ||
      restoringVerification
    ) {
      return;
    }
    setVerificationError(null);
    setVerification(null);
    setVerifiedUntil(null);
    setRemainingUploads(null);
    setVerifiedName(null);
    setCopiedCommand(false);
    setVerificationPhase("sending");
    try {
      const response = await fetch("/api/verify/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: normalizedPhone }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        verificationToken?: string;
        expiresAt?: number;
        resendAfterSeconds?: number;
        uploadLimit?: number;
        deliveryMode?: string;
        verificationCode?: string;
        verificationCommand?: string;
        waMeUrl?: string | null;
        groupInviteUrl?: string | null;
        error?: string;
        code?: string;
      };
      const inviteFromServer =
        typeof data.groupInviteUrl === "string" &&
        data.groupInviteUrl.startsWith("https://chat.whatsapp.com/")
          ? data.groupInviteUrl
          : null;
      if (inviteFromServer) setGroupInviteUrl(inviteFromServer);
      if (
        data.code === "VERIFICATION_ACTIVE" &&
        typeof data.expiresAt === "number" &&
        data.expiresAt > Date.now()
      ) {
        setActiveVerificationUntil(data.expiresAt);
      }
      if (
        !response.ok ||
        !data.verificationToken ||
        typeof data.expiresAt !== "number" ||
        typeof data.verificationCode !== "string" ||
        typeof data.verificationCommand !== "string"
      ) {
        throw new Error(
          data.error || "Gagal membuat challenge verifikasi. Coba lagi.",
        );
      }
      setVerification({
        phone: normalizedPhone,
        token: data.verificationToken,
        codeExpiresAt: data.expiresAt,
        resendAt:
          Date.now() + Math.max(30, data.resendAfterSeconds ?? 60) * 1000,
        uploadLimit: data.uploadLimit ?? 4,
        verificationCode: data.verificationCode,
        command: data.verificationCommand,
        waMeUrl:
          typeof data.waMeUrl === "string" &&
          data.waMeUrl.startsWith("https://wa.me/")
            ? data.waMeUrl
            : null,
        groupInviteUrl: inviteFromServer,
      });
      setActiveVerificationUntil(null);
      setVerificationPhase("awaiting_code");
      setClock(Date.now());
    } catch (startError) {
      setVerification(null);
      setVerificationPhase("error");
      setVerificationError(
        startError instanceof Error
          ? startError.message
          : "Gagal membuat challenge verifikasi.",
      );
    }
  }

  async function copyVerificationCommand() {
    if (!verification?.command) return;
    try {
      await navigator.clipboard.writeText(verification.command);
      setCopiedCommand(true);
    } catch {
      setCopiedCommand(false);
    }
  }

  function handlePhoneChange(next: string) {
    setPhone(next);
    if (activeVerificationUntil) {
      setActiveVerificationUntil(null);
      setVerificationError(null);
    }
    if (
      verification &&
      normalizeWhatsAppPhone(next) !== verification.phone
    ) {
      resetVerification();
    }
  }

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

  function resetForm({ keepVerification = false } = {}) {
    hideUploadTip();
    releasePreview();
    const canKeepVerification =
      keepVerification &&
      verification !== null &&
      verificationPhase === "verified" &&
      verifiedUntil !== null &&
      Date.now() < verifiedUntil;
    if (!canKeepVerification) {
      resetVerification();
    } else {
      setVerificationError(null);
      setCopiedCommand(false);
    }
    setFile(null);
    setPreviewUrl(null);
    setDuration(null);
    setSplitConsent(false);
    setServerConsentRequired(false);
    setJobParts(1);
    setJobMediaType(null);
    if (!keepVerification) setPhone("");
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
    if (
      verificationPhase !== "verified" ||
      !verification ||
      verification.phone !== normalizedPhone ||
      !verifiedUntil ||
      Date.now() >= verifiedUntil
    ) {
      setError(
        "Verifikasi nomor WhatsApp terlebih dahulu. Buat kode di halaman ini, lalu kirim kode itu dari WhatsApp kamu ke Licita.",
      );
      return;
    }
    if (remainingUploads === 0) {
      setError(
        "Batas 4 unggahan untuk verifikasi ini sudah tercapai. Tunggu masa verifikasi berakhir lalu minta kode baru.",
      );
      return;
    }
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
        verificationToken: verification.token,
        splitConsent:
          mediaKind === "video" && consentRequired && splitConsent,
      });
      const data = (await response.json().catch(() => ({}))) as {
        jobId?: string;
        error?: string;
        code?: string;
        groupInviteUrl?: string | null;
        verification?: {
          expiresAt?: number;
          remainingUploads?: number;
          limit?: number;
        };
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
      if (
        typeof data.groupInviteUrl === "string" &&
        data.groupInviteUrl.startsWith("https://chat.whatsapp.com/")
      ) {
        setGroupInviteUrl(data.groupInviteUrl);
      }
      if (!response.ok || !data.jobId) {
        if (
          response.status === 403 &&
          (data.code === "RECIPIENT_VERIFICATION_REQUIRED" ||
            data.code === "RECIPIENT_OPTED_OUT")
        ) {
          resetVerification();
        }
        if (data.code === "VERIFICATION_UPLOAD_LIMIT") {
          setRemainingUploads(0);
        }
        throw new Error(data.error || "Upload gagal. Coba lagi.");
      }
      if (data.verification) {
        if (typeof data.verification.expiresAt === "number") {
          setVerifiedUntil(data.verification.expiresAt);
        }
        if (typeof data.verification.remainingUploads === "number") {
          setRemainingUploads(data.verification.remainingUploads);
        }
      } else if (remainingUploads !== null) {
        setRemainingUploads(Math.max(0, remainingUploads - 1));
      }
      setJobId(data.jobId);
      setJobStatus("queued");
      setStatusMessage("File masuk antrean pemrosesan.");
      setPhase("processing");
    } catch (submitError) {
      const errorCode = (submitError as { code?: string } | null)?.code;
      if (errorCode === "VERIFICATION_UPLOAD_LIMIT") {
        setRemainingUploads(0);
      } else if (
        errorCode === "RECIPIENT_VERIFICATION_REQUIRED" ||
        errorCode === "RECIPIENT_OPTED_OUT"
      ) {
        resetVerification();
      }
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
          Selesai. Cek grup ClearClip.
        </h2>
        <p className="mt-4 max-w-[52ch] text-[15px] leading-relaxed text-ink-soft">
          {doneIsImage
            ? "Gambar hasil ClearClip sudah dikirim Licita ke grup ClearClip."
            : jobParts > 1
              ? `Video dikirim dalam ${jobParts} bagian berurutan ke grup ClearClip.`
              : "Video hasil ClearClip sudah dikirim Licita ke grup ClearClip."}{" "}
          Nama kamu ditandai di setiap pesan, jadi tidak tertukar dengan
          kiriman anggota lain. Buka grup dan simpan hasilnya sebelum pesan
          dihapus.
        </p>
        <p className="mt-4 max-w-[52ch] text-xs leading-relaxed text-muted">
          Setiap pesan hasil di grup dilengkapi pemberitahuan dan dihapus
          otomatis dalam 5 menit. File sementara di server sudah dihapus
          setelah pengiriman berhasil.
        </p>
        {verificationPhase === "verified" && remainingUploads !== null && (
          <p
            className={cn(
              "mt-3 max-w-[52ch] text-xs leading-relaxed",
              remainingUploads > 0 ? "text-ink-soft" : "text-orange",
            )}
          >
            {remainingUploads > 0
              ? `Verifikasi masih berlaku ${formatCountdown(verifiedRemaining)}. Sisa ${remainingUploads} dari ${verification?.uploadLimit ?? 4} unggahan untuk nomor dan koneksi ini.`
              : `Batas 4 unggahan untuk verifikasi ini sudah tercapai. Tunggu ${formatCountdown(verifiedRemaining)} sampai masa verifikasi berakhir, lalu minta kode baru.`}
          </p>
        )}
        <button
          type="button"
          onClick={() => resetForm({ keepVerification: true })}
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
            Pilih media, verifikasi, lalu kirim ke grup.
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
            Nomor WhatsApp kamu
          </label>
          <input
            id="upload-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="08123456789 atau +628123456789"
            value={phone}
            onChange={(event) => handlePhoneChange(event.target.value)}
            disabled={
              busy ||
              verificationPhase === "sending"
            }
            aria-invalid={Boolean(phone) && !normalizedPhone}
            aria-describedby="upload-phone-help"
            className="h-12 w-full rounded-btn border border-rule bg-paper px-4 text-base text-ink placeholder:text-muted/80 transition-colors duration-300 ease-standard focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/25 disabled:opacity-60"
          />
          <p
            id="upload-phone-help"
            className="mt-2 text-xs leading-relaxed text-muted"
          >
            Nomor ini dipakai untuk memastikan kamu anggota grup ClearClip.
            Hasil gratis dikirim Licita ke grup, bukan ke chat pribadi.
          </p>
          {phone && !normalizedPhone && (
            <p className="mt-2 text-sm text-orange">
              Nomor belum valid. Gunakan format Indonesia (08…) atau awali
              dengan kode negara (+62…).
            </p>
          )}
          <div
            data-verification-card
            className="mt-4 rounded-btn border border-rule/60 bg-paper p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                  Verifikasi nomor
                </p>
                <p className="mt-2 max-w-[54ch] text-sm leading-relaxed text-ink-soft">
                  Mode gratis memakai grup ClearClip. Masuk ke grup, lalu
                  kirim kode dari WhatsApp nomormu ke Licita. Tidak ada OTP
                  yang dikirim ke kamu dan Licita tidak membalas pesan
                  verifikasi; halaman ini mengecek sendiri.
                </p>
              </div>
              {verificationPhase === "verified" && (
                <span className="inline-flex h-6 items-center gap-1.5 rounded-pill bg-charcoal px-2.5 font-mono text-[9px] uppercase tracking-[0.12em] text-lime">
                  <CheckIcon className="h-3 w-3" />
                  Terverifikasi
                </span>
              )}
            </div>

            {verification && verificationPhase === "awaiting_code" ? (
              <div
                className="mt-4 rounded-btn border border-rule/60 bg-sand p-4"
                aria-live="polite"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-ink">
                    Mengirim dari WhatsApp{" "}
                    <span className="font-mono text-[13px]">
                      +{verification.phone}
                    </span>
                  </p>
                  <span
                    className={cn(
                      "font-mono text-[10px] uppercase tracking-[0.1em]",
                      codeExpired ? "text-orange" : "text-ink-soft",
                    )}
                  >
                    {codeExpired
                      ? "Kode kedaluwarsa"
                      : `Berlaku ${formatCountdown(
                          verification.codeExpiresAt - clock,
                        )}`}
                  </span>
                </div>
                {!codeExpired ? (
                  <>
                    <div className="mt-4 rounded-btn border border-rule/70 bg-paper px-3.5 py-3">
                      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted">
                        Pesan untuk dikirim ke Licita
                      </p>
                      <p className="mt-1.5 break-all font-mono text-xl font-semibold tracking-[0.06em] text-ink">
                        {verification.command}
                      </p>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {verification.waMeUrl ? (
                        <a
                          href={verification.waMeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-11 items-center justify-center rounded-btn bg-charcoal px-4 text-sm font-medium text-cream transition-colors duration-300 ease-standard hover:bg-void focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
                        >
                          Buka WhatsApp &amp; kirim
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void copyVerificationCommand()}
                        className="inline-flex h-11 items-center justify-center rounded-btn border border-rule bg-paper px-4 text-sm font-medium text-ink transition-colors duration-300 ease-standard hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
                      >
                        {copiedCommand ? "Pesan tersalin" : "Salin pesan"}
                      </button>
                      {verification.groupInviteUrl ? (
                        <a
                          href={verification.groupInviteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-11 items-center justify-center rounded-btn border border-rule bg-paper px-4 text-sm font-medium text-ink transition-colors duration-300 ease-standard hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
                        >
                          Masuk grup ClearClip
                        </a>
                      ) : null}
                    </div>
                    <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted">
                      <span
                        aria-hidden="true"
                        className="mt-1 h-3.5 w-3.5 shrink-0 animate-spin rounded-pill border-2 border-ink/20 border-t-ink"
                      />
                      Menunggu pesan dari WhatsApp nomor ini. Halaman akan
                      terverifikasi otomatis; jangan tutup halaman.
                    </p>
                  </>
                ) : (
                  <p className="mt-4 text-sm leading-relaxed text-ink-soft">
                    Kode ini sudah kedaluwarsa. Buat kode baru, lalu kirim
                    pesannya dari WhatsApp nomor ini.
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="max-w-[46ch] text-xs leading-relaxed text-muted">
                    Grup hanya bisa diisi admin. Anggota grup dapat saling
                    melihat nomor, jadi jangan unggah media sensitif.
                  </p>
                  <button
                    type="button"
                    onClick={() => void startVerification()}
                    disabled={busy || resendRemaining > 0}
                    className="inline-flex h-9 items-center justify-center rounded-btn border border-rule bg-paper px-3 text-xs font-medium text-ink transition-colors duration-300 ease-standard hover:border-ink disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {resendRemaining > 0
                      ? `Kode baru dalam ${formatCountdown(resendRemaining)}`
                      : "Buat kode baru"}
                  </button>
                </div>
                {verificationError && (
                  <p
                    role="alert"
                    className="mt-3 text-sm leading-relaxed text-orange"
                  >
                    {verificationError}
                  </p>
                )}
              </div>
            ) : verificationPhase === "verified" ? (
              <div className="mt-4 rounded-btn border border-ink/20 bg-sand px-3.5 py-3">
                <p className="flex items-start gap-2 text-sm leading-relaxed text-ink">
                  <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" />
                  {verifiedName ? `${verifiedName} ` : "Nomor ini "}
                  terverifikasi dan tercatat di grup ClearClip. Berlaku{" "}
                  {formatCountdown(verifiedRemaining)}, sisa{" "}
                  {remainingUploads ?? verification?.uploadLimit ?? 4} dari{" "}
                  {verification?.uploadLimit ?? 4} unggahan.
                </p>
                {remainingUploads === 0 ? (
                  <p className="mt-2 text-xs leading-relaxed text-orange">
                    Batas 4 unggahan sudah tercapai. Tunggu masa verifikasi
                    berakhir, lalu minta kode baru.
                  </p>
                ) : (
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Setelah 10 menit atau 4 unggahan, minta kode baru. Kamu
                    dapat mengunggah media lain tanpa verifikasi ulang selama
                    masa ini masih berlaku.
                  </p>
                )}
                {groupInviteUrl ? (
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Cek hasil nanti di{" "}
                    <a
                      href={groupInviteUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-ink underline decoration-rule underline-offset-4 hover:decoration-ink"
                    >
                      grup ClearClip
                    </a>
                    .
                  </p>
                ) : null}
              </div>
            ) : (
              <>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void startVerification()}
                    disabled={
                      !normalizedPhone ||
                      busy ||
                      verificationPhase === "sending" ||
                      activeVerificationRemaining > 0 ||
                      restoringVerification
                    }
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-btn bg-charcoal px-4 text-xs font-medium text-cream transition-colors duration-300 ease-standard hover:bg-void disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {restoringVerification
                      ? "Memeriksa verifikasi tersimpan…"
                      : verificationPhase === "sending"
                        ? "Membuat kode…"
                        : verificationPhase === "error"
                          ? "Coba lagi"
                          : "Buat kode verifikasi"}
                  </button>
                  {groupInviteUrl && !verification ? (
                    <a
                      href={groupInviteUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-10 items-center justify-center rounded-btn border border-rule bg-paper px-4 text-xs font-medium text-ink transition-colors duration-300 ease-standard hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
                    >
                      Masuk grup ClearClip
                    </a>
                  ) : null}
                  {!normalizedPhone && (
                    <p className="text-xs text-muted">
                      Masukkan nomor yang valid untuk mulai verifikasi.
                    </p>
                  )}
                </div>
                {activeVerificationRemaining > 0 && (
                  <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                    Nomor dan koneksi ini masih memiliki verifikasi aktif.
                    Tunggu {formatCountdown(activeVerificationRemaining)}{" "}
                    sebelum meminta kode baru.
                  </p>
                )}
                {verificationError && (
                  <p
                    role="alert"
                    className="mt-3 text-sm leading-relaxed text-orange"
                  >
                    {verificationError}
                  </p>
                )}
                {groupInviteUrl && (
                  <p className="mt-3 text-xs leading-relaxed text-muted">
                    Belum masuk?{" "}
                    <a
                      href={groupInviteUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-ink underline decoration-rule underline-offset-4 hover:decoration-ink"
                    >
                      Gabung grup ClearClip
                    </a>{" "}
                    dulu, lalu buat kode lagi.
                  </p>
                )}
              </>
            )}
          </div>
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
        {busy ? "Sedang diproses…" : "Proses & Kirim ke Grup"}
        {!busy && <ArrowRightIcon className="h-4 w-4" />}
      </button>
      <p className="mt-3 text-xs leading-relaxed text-muted">
        Hasil diproses di server lalu dikirim Licita ke grup ClearClip dengan
        mention nama kamu. Pesan di grup dihapus otomatis dalam 5 menit. Video
        lebih dari 90 detik dikirim per bagian setelah kamu menyetujui
        pemecahannya.
      </p>
      </form>
      <UploadTipToast visible={tipVisible} onClose={hideUploadTip} />
    </>
  );
}
