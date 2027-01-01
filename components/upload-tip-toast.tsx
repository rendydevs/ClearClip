"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { CloseIcon } from "@/components/icons";

/**
 * Fixed toast shown when a valid upload is submitted. The parent owns the
 * four-second timer; Motion handles the smooth enter/exit animation.
 */
export function UploadTipToast({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <AnimatePresence>
      {visible && (
        <m.div
          key="upload-tip"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: 0.35, ease: [0.16, 0.9, 0.2, 1] }}
          className="fixed inset-x-4 bottom-4 z-[60] mx-auto max-w-[480px] sm:bottom-6"
        >
          <div className="flex items-start gap-3 rounded-card border border-lime/35 bg-charcoal p-4 pr-3 text-cream shadow-modal">
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-pill border border-lime/40 font-mono text-[11px] text-lime"
            >
              !
            </span>
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase leading-none tracking-[0.14em] text-lime">
                Tips Status WhatsApp
              </p>
              <p className="mt-2 text-sm leading-relaxed text-cream/90">
                Pastikan Anda mengunggah status dengan cara{" "}
                <strong className="font-semibold text-cream">
                  forward atau teruskan
                </strong>{" "}
                agar gambar atau video tetap jernih. Jangan tambahkan elemen
                atau stiker apa pun saat mengunggah.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup notifikasi"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-btn text-cream/60 transition-colors duration-300 ease-standard hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
