"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowUpRight, FileText } from "lucide-react";

/** Every way out goes through the native close(): it returns focus to the opener, which
    unmounting an open dialog does not. */
export default function ResumeDialog({
  pdfHref,
  onClose,
}: {
  pdfHref: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState(1);
  const close = () => ref.current?.close();

  useEffect(() => {
    // StrictMode runs this twice, and showModal() can throw on an open dialog.
    if (!ref.current?.open) ref.current?.showModal();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <motion.dialog
      ref={ref}
      className="fixed inset-0 m-0 h-full w-full max-h-none max-w-none overflow-hidden bg-transparent text-inherit backdrop:bg-transparent flex items-center justify-center p-4 sm:p-6 md:p-10"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
      onClick={close}
      onClose={onClose}
      aria-label="Resume preview"
    >
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-br from-black/60 via-black/70 to-black/80 backdrop-blur-md"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.25 }}
      />
      <motion.div
        className="relative w-full max-w-5xl h-[88vh] flex flex-col rounded-2xl overflow-hidden border border-white/10 dark:border-white/5 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.6)] bg-white dark:bg-zinc-950"
        initial={{ scale: 0.94, y: 24, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* macOS-style title bar */}
        <div className="relative flex items-center px-4 py-3 border-b border-gray-200/80 dark:border-white/[0.08] bg-gradient-to-b from-gray-50 to-white dark:from-zinc-900 dark:to-zinc-950">
          <div className="flex items-center gap-2 group/dots">
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="w-6 h-6 -m-1.5 rounded-full flex items-center justify-center"
            >
              <span className="w-3 h-3 rounded-full bg-[#ff5f57] flex items-center justify-center">
                <span className="opacity-0 group-hover/dots:opacity-100 text-[8px] leading-none text-black/60 font-bold transition-opacity">
                  ✕
                </span>
              </span>
            </button>
            <span className="w-3 h-3 rounded-full bg-[#febc2e]" />
            <span className="w-3 h-3 rounded-full bg-[#28c840]" />
          </div>

          <div className="flex-1 min-w-0 px-3 lg:px-0 lg:absolute lg:left-1/2 lg:-translate-x-1/2 flex items-center justify-center gap-2 text-[12.5px] font-mono text-gray-600 dark:text-white/60 lg:max-w-[60%]">
            <FileText className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400 flex-shrink-0" />
            <span className="truncate">KaichenQu — Resume.pdf</span>
          </div>

          <div className="ml-auto flex-shrink-0 flex items-center gap-1">
            <div className="hidden sm:inline-flex items-center gap-0.5 mr-2 rounded-md border border-gray-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-0.5">
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))
                }
                aria-label="Zoom out"
                className="inline-flex items-center justify-center w-6 h-6 rounded text-gray-600 dark:text-white/60 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="inline-flex items-center justify-center min-w-[3rem] h-6 px-1.5 rounded text-[11px] font-mono tabular-nums text-gray-700 dark:text-white/70 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
                aria-label="Reset zoom"
                title="Reset zoom"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.min(2.5, +(z + 0.1).toFixed(2)))
                }
                aria-label="Zoom in"
                className="inline-flex items-center justify-center w-6 h-6 rounded text-gray-600 dark:text-white/60 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                +
              </button>
            </div>
            <a
              href={pdfHref}
              download
              className="group/dl inline-flex items-center gap-1.5 text-[11.5px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-md text-gray-600 dark:text-white/60 hover:text-sky-700 dark:hover:text-sky-400 transition-colors"
              aria-label="Download resume"
            >
              <span
                aria-hidden
                className="inline-block transition-transform group-hover/dl:translate-y-0.5"
              >
                ↓
              </span>
              Download
            </a>
            <a
              href={pdfHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center w-7 h-7 rounded-md text-gray-500 dark:text-white/50 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
              aria-label="Open in new tab"
              title="Open in new tab"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* PDF body */}
        <div className="relative flex-1 overflow-auto bg-[#f3f3f3] dark:bg-zinc-900 flex">
          {/* A transform adds nothing to the scroll area above or left of its box, so the
              outer box takes the zoomed size and the page scales from its corner. */}
          <div
            className="m-auto shrink-0"
            style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}
          >
            <div
              className="origin-top-left transition-transform duration-200 ease-out"
              style={{
                transform: `scale(${zoom})`,
                width: `${100 / zoom}%`,
                height: `${100 / zoom}%`,
              }}
            >
              <iframe
                src={`${pdfHref}#view=Fit&toolbar=0&navpanes=0&scrollbar=0`}
                title="Resume"
                className="w-full h-full block"
              />
            </div>
          </div>
        </div>
      </motion.div>
    </motion.dialog>
  );
}
