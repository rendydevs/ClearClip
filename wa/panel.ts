import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import http, {
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import path from "node:path";
import QRCode from "qrcode";
import { config } from "./config";
import { errorMessage } from "./errors";
import type { JobRecord, JobStore } from "./job-store";
import type { BotState } from "./state";
import { handleConnectionApi, isConnectionApiPath } from "./connection-api";
import { handleJobsApi } from "./jobs-api";
import {
  handleRecipientApi,
  isRecipientApiPath,
} from "./recipient-api";
import type { RecipientStore } from "./recipient-store";

export interface PanelDeps {
  getState: () => BotState;
  store: JobStore;
  recipientStore: RecipientStore;
  restartConnection: () => Promise<void>;
  resetConnection: () => Promise<void>;
}

export interface PanelHandle {
  url: string;
  close: () => Promise<void>;
}

function outputFiles(job: JobRecord): string[] {
  if (!job.outputPath) return [];
  const files = [job.outputPath];
  if (job.partsJson) {
    try {
      const parsed: unknown = JSON.parse(job.partsJson);
      if (Array.isArray(parsed)) {
        for (let index = 1; index < parsed.length; index += 1) {
          const item = parsed[index] as { outputPath?: unknown } | undefined;
          if (item && typeof item.outputPath === "string") {
            files.push(item.outputPath);
          }
        }
      }
    } catch {
      // Keep the first output only.
    }
  }
  return files;
}

const PUBLIC_JOB_FIELDS = (job: JobRecord) => ({
  id: job.id,
  status: job.status,
  senderName: job.senderName,
  senderJid: job.senderJid,
  mimeType: job.mimeType,
  source: job.source,
  originalName: job.originalName,
  inputBytes: job.inputBytes,
  outputBytes: job.outputBytes,
  durationSeconds: job.durationSeconds,
  mediaType: job.mediaType,
  parts: job.parts,
  splitConsent: job.splitConsent,
  error: job.error,
  createdAt: job.createdAt,
  updatedAt: job.updatedAt,
  outputUrls: outputFiles(job).map(
    (_, index) => `/files/${job.id}/${index + 1}`,
  ),
});

function sendJson(
  response: ServerResponse,
  status: number,
  payload: unknown,
): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(body);
}

function applySecurityHeaders(response: ServerResponse): void {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  response.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; media-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
}

function isLoopbackHost(hostHeader: string | undefined, port: number): boolean {
  if (!hostHeader) return false;
  const host = hostHeader.toLowerCase();
  const names = ["127.0.0.1", "localhost", "[::1]"];
  return names.some(
    (name) => host === `${name}:${port}` || (port === 80 && host === name),
  );
}

function hostnameOf(hostHeader: string): string {
  const value = hostHeader.trim().toLowerCase();
  if (value.startsWith("[")) {
    const closing = value.indexOf("]");
    return closing >= 0 ? value.slice(0, closing + 1) : value;
  }
  return value.split(":")[0];
}

/** Control API may be reached through a tunnel only on explicit public hosts. */
function isPublicControlHost(hostHeader: string | undefined): boolean {
  if (!hostHeader || config.publicHosts.length === 0) return false;
  const hostname = hostnameOf(hostHeader);
  return config.publicHosts.some(
    (entry) => hostnameOf(entry.replace(/^https?:\/\//, "")) === hostname,
  );
}

function escapeHtml(value: string | null): string {
  if (!value) return "";
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );
}

function renderPage(panelUrl: string): string {
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ClearClip × WhatsApp</title>
  <style>
    :root {
      --bg: #13110d;
      --panel: #222221;
      --panel-soft: #282828;
      --line: #575859;
      --lime: #d8ff8f;
      --lime-soft: #b9d5c3;
      --cream: #fffffa;
      --sand: #f1eee7;
      --muted: #a3a39f;
      --danger: #f46d2f;
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body {
      background: var(--bg);
      color: var(--cream);
      font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    .wrap { width: 100%; max-width: 1080px; margin: 0 auto; padding: 24px; }
    header {
      display: flex; align-items: center; justify-content: space-between;
      gap: 16px; padding-bottom: 22px; border-bottom: 1px solid rgba(255,255,250,.12);
    }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 600; letter-spacing: -.02em; font-size: 18px; }
    .brand svg { display: block; width: 30px; height: 30px; }
    .brand small { color: var(--lime-soft); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; letter-spacing: .14em; text-transform: uppercase; font-weight: 500; }
    .pill {
      display: inline-flex; align-items: center; gap: 8px;
      padding: 6px 12px; border-radius: 999px; border: 1px solid var(--line);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px;
      letter-spacing: .14em; text-transform: uppercase; white-space: nowrap;
    }
    .pill::before { content: ""; width: 7px; height: 7px; border-radius: 999px; background: var(--muted); }
    .pill[data-status="open"] { border-color: var(--lime); color: var(--lime); }
    .pill[data-status="open"]::before { background: var(--lime); }
    .pill[data-status="waiting_qr"] { border-color: var(--lime); color: var(--lime); }
    .pill[data-status="waiting_qr"]::before { background: var(--lime); }
    .pill[data-status="reconnecting"]::before,
    .pill[data-status="starting"]::before,
    .pill[data-status="connecting"]::before { background: var(--danger); }
    .pill[data-status="replaced"]::before { background: var(--danger); }
    h1 { margin: 26px 0 0; font-size: clamp(32px, 5vw, 54px); line-height: 1.04; letter-spacing: -.035em; font-weight: 500; max-width: 16ch; }
    .eyebrow { margin: 0; color: var(--lime); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; letter-spacing: .18em; text-transform: uppercase; }
    .muted { color: var(--muted); }
    .hero { display: grid; gap: 32px; grid-template-columns: minmax(0, 1fr) 360px; align-items: start; padding: 20px 0 32px; }
    .lead { margin: 18px 0 0; max-width: 54ch; color: var(--sand); font-size: 15px; }
    .info { margin-top: 18px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; letter-spacing: .04em; color: var(--lime-soft); min-height: 18px; }
    .warn { margin: 22px 0 0; padding: 12px 14px; border-left: 2px solid var(--danger); background: rgba(244,109,47,.08); color: #e8c4ae; font-size: 12px; line-height: 1.6; max-width: 58ch; }
    .qr-card { background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 18px; }
    .qr-card .qr-head { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 14px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; letter-spacing: .14em; text-transform: uppercase; color: var(--lime-soft); }
    .qr-frame { display: flex; align-items: center; justify-content: center; min-height: 320px; background: var(--cream); border-radius: 5px; overflow: hidden; }
    .qr-frame img { display: block; width: 320px; height: 320px; max-width: 100%; height: auto; }
    .qr-placeholder { color: #282828; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; letter-spacing: .08em; text-align: center; padding: 28px; }
    .qr-help { margin: 14px 0 0; font-size: 12px; color: var(--muted); line-height: 1.6; }
    .hidden { display: none !important; }
    .jobs-card { background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 20px; }
    .jobs-card h2 { margin: 0; font-size: 18px; font-weight: 500; letter-spacing: -.01em; }
    .jobs-card > p { margin: 6px 0 16px; font-size: 12px; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--lime-soft); font-size: 11px; }
    .jobs { display: flex; flex-direction: column; }
    .job { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px 18px; align-items: center; padding: 14px 0; border-top: 1px solid rgba(255,255,250,.1); }
    .job:first-child { border-top: 0; }
    .job-id { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: var(--cream); }
    .job-meta { margin-top: 4px; color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
    .job-error { margin-top: 4px; color: #f0a37d; font-size: 12px; overflow-wrap: anywhere; }
    .job-side { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
    .badge { display: inline-flex; padding: 3px 8px; border: 1px solid var(--line); border-radius: 999px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 9px; letter-spacing: .12em; text-transform: uppercase; white-space: nowrap; }
    .badge[data-status="completed"] { border-color: var(--lime); color: var(--lime); }
    .badge[data-status="failed"] { border-color: var(--danger); color: #f0a37d; }
    .badge[data-status="processing"], .badge[data-status="sending"] { border-color: var(--lime-soft); color: var(--lime-soft); }
    .job-side a { color: var(--lime); font-size: 12px; text-decoration: underline; text-underline-offset: 3px; }
    .empty { padding: 20px 0 8px; color: var(--muted); font-size: 13px; }
    footer { margin-top: 20px; padding-top: 16px; border-top: 1px solid rgba(255,255,250,.12); color: var(--muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; line-height: 1.7; letter-spacing: .04em; }
    a { color: var(--lime); }
    @media (max-width: 820px) {
      .hero { grid-template-columns: 1fr; }
      .qr-card { max-width: 420px; }
      .wrap { padding: 18px; }
    }
    @media (max-width: 520px) {
      .job { grid-template-columns: 1fr; }
      .job-side { align-items: flex-start; }
      header { align-items: flex-start; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="brand">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path fill="#d8ff8f" d="M0 5a5 5 0 0 1 5-5h17l10 10v17a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5V5Z"/>
          <path fill="none" stroke="#222221" stroke-width="2.75" d="M20.75 7.75h-9.5v16.5h9.5"/>
          <path fill="#222221" d="M22.5 12.25 27 16l-4.5 3.75z"/>
        </svg>
        <span>ClearClip</span>
        <small>/ WA Bot</small>
      </div>
      <span class="pill" id="status" data-status="starting">Menyiapkan…</span>
    </header>

    <section class="hero">
      <div>
        <p class="eyebrow">WhatsApp Web / QR · Uji coba lokal</p>
        <h1>Hubungkan nomor WhatsApp Anda.</h1>
        <p class="lead">Setelah tertaut, video dan gambar yang diunggah lewat halaman web ClearClip diproses server lalu dikirim balik dari nomor ini. Lewat chat bot, kirim video MP4/MOV/3GP maks. 90 detik. Video sampai 180 detik (dibagi dua bagian) dan gambar diproses lewat halaman unggah web.</p>
        <p class="info" id="connection-info">Menyiapkan koneksi…</p>
        <p class="warn">Mode ini memakai WhatsApp Web/QR melalui Baileys, bukan API resmi Meta. Automasi semacam ini melanggar ketentuan WhatsApp dan berisiko membuat nomor dibatasi atau dibanned — sebaiknya gunakan nomor cadangan.</p>
      </div>
      <div class="qr-card" id="qr-box">
        <div class="qr-head"><span>Pindai QR</span><span id="qr-stamp">—</span></div>
        <div class="qr-frame">
          <img id="qr-img" alt="Kode QR untuk menautkan perangkat WhatsApp" class="hidden" />
          <span class="qr-placeholder" id="qr-placeholder">Menyiapkan kode QR…</span>
        </div>
        <p class="qr-help">Di HP: <strong>WhatsApp → Pengaturan → Perangkat Tertaut → Tautkan Perangkat</strong>, lalu pindai QR di atas. QR diperbarui otomatis.</p>
      </div>
    </section>

    <section class="jobs-card">
      <h2>Media di server</h2>
      <p class="muted">Tersimpan di <code>${escapeHtml(path.relative(process.cwd(), config.storageDir) || config.storageDir)}/jobs</code>. Daftar job terbaru:</p>
      <div class="jobs" id="jobs"><div class="empty">Memuat…</div></div>
    </section>

    <footer>
      Panel lokal ${escapeHtml(panelUrl)} — hanya bisa dibuka dari komputer ini.<br />
      Jangan bagikan QR atau folder sesi. Hasil di Status tetap mengikuti kompresi WhatsApp.
    </footer>
  </div>
  <script>
    (function () {
      var labels = {
        starting: 'Menyiapkan…',
        waiting_qr: 'Menunggu QR',
        connecting: 'Menghubungkan…',
        open: 'Terhubung',
        reconnecting: 'Menyambung ulang…',
        replaced: 'Sesi diganti',
        stopped: 'Berhenti'
      };
      var statusLabels = {
        receiving: 'Menerima',
        queued: 'Antre',
        processing: 'Memproses',
        ready: 'Siap dikirim',
        sending: 'Mengirim',
        completed: 'Terkirim',
        failed: 'Gagal'
      };
      var lastQrAt = -1;

      function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = text;
        return node;
      }

      function formatDuration(seconds) {
        if (!seconds) return '—';
        var total = Math.round(seconds);
        var m = Math.floor(total / 60);
        var s = total % 60;
        return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
      }

      function formatBytes(bytes) {
        if (!bytes) return '—';
        return (bytes / 1000000).toFixed(1) + ' MB';
      }

      function renderJobs(jobs) {
        var container = document.getElementById('jobs');
        container.textContent = '';
        if (!jobs || jobs.length === 0) {
          container.appendChild(el('div', 'empty', 'Belum ada media yang masuk.'));
          return;
        }
        jobs.forEach(function (job) {
          var row = el('div', 'job');
          var main = el('div', '');
          main.appendChild(el('div', 'job-id', job.id.slice(0, 8) + ' · ' + (job.senderName || job.senderJid || 'pengguna WhatsApp')));
          var meta = [
            job.mediaType === 'image' ? 'Gambar' : formatDuration(job.durationSeconds),
            job.parts > 1 ? job.parts + ' bagian' : null,
            formatBytes(job.inputBytes),
            job.status === 'completed' || job.status === 'ready' ? formatBytes(job.outputBytes) + ' hasil' : null
          ].filter(Boolean).join(' · ');
          main.appendChild(el('div', 'job-meta', meta));
          if (job.error) main.appendChild(el('div', 'job-error', job.error));
          row.appendChild(main);
          var side = el('div', 'job-side');
          var badge = el('span', 'badge', statusLabels[job.status] || job.status);
          badge.setAttribute('data-status', job.status);
          side.appendChild(badge);
          (job.outputUrls || []).forEach(function (outputUrl, index) {
            var link = el('a', '', job.outputUrls.length > 1 ? 'Buka bagian ' + (index + 1) : 'Buka hasil');
            link.href = outputUrl;
            link.target = '_blank';
            link.rel = 'noopener';
            side.appendChild(link);
          });
          row.appendChild(side);
          container.appendChild(row);
        });
      }

      function update(data) {
        var s = data.state;
        var status = document.getElementById('status');
        status.setAttribute('data-status', s.status);
        status.textContent = labels[s.status] || s.status;

        var info = [];
        if (s.status === 'open') {
          info.push('Terhubung sebagai ' + (s.selfName || s.selfNumber || 'WhatsApp'));
          if (s.connectedAt) info.push('sejak ' + new Date(s.connectedAt).toLocaleString('id-ID'));
        } else if (s.lastError) {
          info.push(s.lastError);
        }
        document.getElementById('connection-info').textContent = info.join(' · ') || 'Belum terhubung.';

        var box = document.getElementById('qr-box');
        var img = document.getElementById('qr-img');
        var placeholder = document.getElementById('qr-placeholder');
        if (s.status === 'waiting_qr' && s.qrUpdatedAt) {
          box.classList.remove('hidden');
          placeholder.classList.add('hidden');
          img.classList.remove('hidden');
          if (s.qrUpdatedAt !== lastQrAt) {
            lastQrAt = s.qrUpdatedAt;
            img.src = '/qr.png?t=' + s.qrUpdatedAt;
            document.getElementById('qr-stamp').textContent = new Date(s.qrUpdatedAt).toLocaleTimeString('id-ID');
          }
        } else {
          img.src = '';
          img.classList.add('hidden');
          placeholder.classList.remove('hidden');
          placeholder.textContent = s.status === 'open'
            ? 'Sudah terhubung. Tidak perlu memindai QR.'
            : s.status === 'reconnecting' || s.status === 'starting' || s.status === 'connecting'
              ? 'Menyambungkan ulang… QR baru akan muncul jika diperlukan.'
              : s.status === 'replaced'
                ? 'Sesi diganti perangkat lain. Mulai ulang bot untuk menautkan ulang.'
                : 'QR belum tersedia.';
          document.getElementById('qr-stamp').textContent = '—';
        }
        renderJobs(data.jobs);
      }

      function refresh() {
        fetch('/api/state', { cache: 'no-store' })
          .then(function (response) { return response.json(); })
          .then(update)
          .catch(function () {
            var status = document.getElementById('status');
            status.setAttribute('data-status', 'reconnecting');
            status.textContent = 'Panel terputus';
          });
      }

      refresh();
      setInterval(refresh, 1800);
    })();
  </script>
</body>
</html>`;
}

async function serveOutputFile(
  request: IncomingMessage,
  response: ServerResponse,
  store: JobStore,
  jobId: string,
  part: number,
): Promise<void> {
  if (!/^[a-zA-Z0-9-]+$/.test(jobId)) {
    sendJson(response, 400, { error: "ID job tidak valid." });
    return;
  }
  const job = store.getJob(jobId);
  const relative = job ? outputFiles(job)[part - 1] : undefined;
  if (!job || !relative) {
    sendJson(response, 404, { error: "Hasil belum tersedia." });
    return;
  }
  const filePath = path.resolve(config.storageDir, relative);
  if (!filePath.startsWith(path.resolve(config.storageDir, "jobs") + path.sep)) {
    sendJson(response, 400, { error: "Path file tidak valid." });
    return;
  }
  let info;
  try {
    info = await stat(filePath);
  } catch {
    sendJson(response, 404, { error: "Hasil belum tersedia." });
    return;
  }

  const size = info.size;
  let start = 0;
  let end = size - 1;
  let status = 200;
  const extension = path.extname(filePath).toLowerCase();
  const contentType =
    extension === ".png"
      ? "image/png"
      : extension === ".jpg" || extension === ".jpeg"
        ? "image/jpeg"
        : "video/mp4";
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `inline; filename="clearclip-${jobId.slice(0, 8)}-${part}${extension || ".mp4"}"`,
  };

  const range = request.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (match[1] === "" && match[2] === "")) {
      response.writeHead(416, { "Content-Range": `bytes */${size}` });
      response.end();
      return;
    }
    if (match[1] === "") {
      const suffix = Number(match[2]);
      start = Math.max(0, size - suffix);
    } else {
      start = Number(match[1]);
    }
    if (match[2] !== "") end = Math.min(size - 1, Number(match[2]));
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      start > end ||
      start >= size
    ) {
      response.writeHead(416, { "Content-Range": `bytes */${size}` });
      response.end();
      return;
    }
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }

  headers["Content-Length"] = String(end - start + 1);
  response.writeHead(status, headers);
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  createReadStream(filePath, { start, end })
    .on("error", () => response.destroy())
    .pipe(response);
}

export async function startPanel(deps: PanelDeps): Promise<PanelHandle> {
  let cachedQr: { stamp: number; buffer: Buffer } | null = null;
  let panelPort = config.panelPort;

  async function handle(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const method = request.method ?? "GET";

    applySecurityHeaders(response);
    const loopback = isLoopbackHost(request.headers.host, panelPort);
    const publicHost = !loopback && isPublicControlHost(request.headers.host);
    if (!loopback && !publicHost) {
      sendJson(response, 403, { error: "Host tidak diizinkan." });
      return;
    }

    const isJobsApi =
      url.pathname === "/api/jobs" ||
      url.pathname.startsWith("/api/jobs/") ||
      url.pathname.startsWith("/api/admin/jobs");
    const isConnectionApi = isConnectionApiPath(url.pathname);
    const isRecipientApi = isRecipientApiPath(url.pathname);
    if (!loopback && !isJobsApi && !isConnectionApi && !isRecipientApi) {
      // A tunnel only exposes the token-protected APIs, never the QR panel.
      sendJson(response, 404, { error: "Tidak ditemukan." });
      return;
    }

    const origin = request.headers.origin?.toLowerCase();
    if (
      origin &&
      config.allowedOrigins.some((entry) => entry.toLowerCase() === origin)
    ) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Vary", "Origin");
      response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      response.setHeader(
        "Access-Control-Allow-Headers",
        "content-type, x-clearclip-token",
      );
      response.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, DELETE, OPTIONS",
      );
      if (method === "OPTIONS") {
        response.writeHead(204);
        response.end();
        return;
      }
    }

    if (isJobsApi) {
      const handled = await handleJobsApi({
        request,
        response,
        url,
        store: deps.store,
        recipientStore: deps.recipientStore,
      });
      if (handled) return;
    }

    if (isRecipientApi) {
      const handled = await handleRecipientApi({
        request,
        response,
        url,
        getState: deps.getState,
        recipientStore: deps.recipientStore,
      });
      if (handled) return;
    }

    if (isConnectionApi) {
      const handled = await handleConnectionApi({
        request,
        response,
        url,
        deps: {
          getState: deps.getState,
          restartConnection: deps.restartConnection,
          resetConnection: deps.resetConnection,
        },
      });
      if (handled) return;
    }

    if (method !== "GET" && method !== "HEAD") {
      sendJson(response, 405, { error: "Metode tidak didukung." });
      return;
    }

    if (url.pathname === "/") {
      const html = renderPage(panelUrl);
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": Buffer.byteLength(html),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.end(method === "HEAD" ? undefined : html);
      return;
    }

    if (url.pathname === "/api/state") {
      const state = deps.getState();
      sendJson(response, 200, {
        state: {
          status: state.status,
          qrUpdatedAt: state.qrUpdatedAt,
          selfName: state.selfName,
          selfNumber: state.selfNumber,
          connectedAt: state.connectedAt,
          lastError: state.lastError,
          lastMessageAt: state.lastMessageAt,
        },
        jobs: deps.store.listRecent(20).map(PUBLIC_JOB_FIELDS),
      });
      return;
    }

    if (url.pathname === "/qr.png") {
      const state = deps.getState();
      if (!state.qr || !state.qrUpdatedAt) {
        sendJson(response, 404, { error: "QR belum tersedia." });
        return;
      }
      if (!cachedQr || cachedQr.stamp !== state.qrUpdatedAt) {
        const buffer = await QRCode.toBuffer(state.qr, {
          type: "png",
          width: 360,
          margin: 1,
          errorCorrectionLevel: "M",
          color: { dark: "#13110d", light: "#fffffa" },
        });
        cachedQr = { stamp: state.qrUpdatedAt, buffer };
      }
      response.writeHead(200, {
        "Content-Type": "image/png",
        "Content-Length": cachedQr.buffer.length,
        "Cache-Control": "no-store",
      });
      response.end(method === "HEAD" ? undefined : cachedQr.buffer);
      return;
    }

    const legacyFileMatch = /^\/files\/([^/]+)\/enhanced\.mp4$/.exec(
      url.pathname,
    );
    if (legacyFileMatch) {
      await serveOutputFile(request, response, deps.store, legacyFileMatch[1], 1);
      return;
    }

    const fileMatch = /^\/files\/([^/]+)\/(\d+)$/.exec(url.pathname);
    if (fileMatch) {
      await serveOutputFile(
        request,
        response,
        deps.store,
        fileMatch[1],
        Number(fileMatch[2]),
      );
      return;
    }

    sendJson(response, 404, { error: "Tidak ditemukan." });
  }

  let panelUrl = `http://${config.panelHost}:${config.panelPort}`;

  const server = http.createServer((request, response) => {
    void handle(request, response).catch((error: unknown) => {
      console.error(`[panel] ${errorMessage(error)}`);
      if (!response.headersSent) {
        sendJson(response, 500, { error: "Kesalahan panel." });
      } else {
        response.destroy();
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.panelPort, config.panelHost, () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address();
  if (address && typeof address === "object") {
    panelPort = address.port;
    panelUrl = `http://${config.panelHost}:${address.port}`;
  }

  return {
    url: panelUrl,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
