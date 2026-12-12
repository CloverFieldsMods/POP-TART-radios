import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CassetteTape, Download, Printer, X } from "lucide-react";
import type { AlbumPalette } from "../lib/albumPalette";
import {
  computeCassetteSplit,
  renderCassetteJCardPngDataUrl,
} from "../lib/cassetteHelper";
import { vinylSfx } from "../lib/sfx";
import type { Track } from "../types";

interface CassetteJCardModalProps {
  open: boolean;
  stationName: string;
  stationFrequency: string;
  linerNote: string;
  hostNames: string;
  tracks: Track[];
  palette: AlbumPalette;
  coverArtUrl: string | null;
  onChangeLinerNote: (note: string) => void;
  onClose: () => void;
}

type JCardPanelFocus = "all" | "front" | "spine" | "tracklist";

export default function CassetteJCardModal({
  open,
  stationName,
  stationFrequency,
  linerNote,
  hostNames,
  tracks,
  palette,
  coverArtUrl,
  onChangeLinerNote,
  onClose,
}: CassetteJCardModalProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [focusPanel, setFocusPanel] = useState<JCardPanelFocus>("all");
  const [isExportingPng, setIsExportingPng] = useState(false);

  const { sideA, sideB } = useMemo(() => computeCassetteSplit(tracks), [tracks]);

  useEffect(() => {
    if (open) setFocusPanel("all");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const handleDownloadPng = async () => {
    if (isExportingPng) return;
    vinylSfx.playSoftSwitch();
    setIsExportingPng(true);
    try {
      const dataUrl = await renderCassetteJCardPngDataUrl({
        stationName: stationName || "POP Studio Tape",
        stationFrequency: stationFrequency || "98.4 FM",
        linerNote,
        hostNames,
        tracks,
        palette,
        coverArtUrl,
      });
      if (!dataUrl) return;
      const a = document.createElement("a");
      a.href = dataUrl;
      const slug = (stationName || "pop-studio-jcard")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      a.download = `${slug || "cassette"}-jcard.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setIsExportingPng(false);
    }
  };

  const handlePrint = () => {
    vinylSfx.playSoftSwitch();
    window.print();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="jcard-backdrop"
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/45 backdrop-blur-md overflow-y-auto"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="jcard-modal-title"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl liquid-glass-surface rounded-[28px] shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-[var(--ps-ink)]"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[var(--ps-border)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bento-amber flex items-center justify-center shrink-0">
                  <CassetteTape className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="jcard-modal-title"
                    className="font-display text-base sm:text-lg font-semibold truncate"
                  >
                    Custom Cassette J-Card
                  </h2>
                  <p className="text-xs text-[var(--ps-muted)] truncate">
                    3-panel folded insert · Side A ({sideA.length}) · Side B ({sideB.length})
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDownloadPng()}
                  disabled={isExportingPng}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isExportingPng ? "Rendering…" : "Download PNG"}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close cassette J-card"
                  className="w-8 h-8 rounded-full liquid-glass-control flex items-center justify-center text-[var(--ps-muted)] hover:text-[var(--ps-ink)] shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto studio-scroll space-y-5">
              {/* Controls Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-full obsidian-dock self-start">
                  {(
                    [
                      { id: "all", label: "Full Folded Sheet" },
                      { id: "front", label: "Front Cover" },
                      { id: "spine", label: "Spine" },
                      { id: "tracklist", label: "Side A / B" },
                    ] as Array<{ id: JCardPanelFocus; label: string }>
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        vinylSfx.playSoftSwitch();
                        setFocusPanel(tab.id);
                      }}
                      className={
                        focusPanel === tab.id
                          ? "px-3 py-1 rounded-full bg-white text-[#111318] text-xs font-semibold whitespace-nowrap shrink-0"
                          : "px-3 py-1 rounded-full text-xs font-medium text-white/75 hover:text-white whitespace-nowrap shrink-0"
                      }
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex-1 min-w-0 sm:max-w-xs">
                  <input
                    type="text"
                    value={linerNote}
                    onChange={(e) => onChangeLinerNote(e.target.value)}
                    maxLength={80}
                    placeholder="Liner subtitle (e.g. Late Night CrO2 Edition)"
                    aria-label="Custom J-Card subtitle"
                    className="w-full rounded-full liquid-glass-subtle px-3.5 py-1.5 text-xs text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  />
                </div>
              </div>

              {/* Interactive Folded 3-Panel J-Card Preview */}
              <div className="jcard-printable-sheet rounded-2xl border border-[var(--ps-border)] bg-white/95 text-[#111318] shadow-md overflow-hidden">
                <div className="px-4 py-2 border-b border-black/10 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-black/55">
                  <span>POP STUDIO · C-90 J-CARD INSERT</span>
                  <span>FOLD ALONG DOTTED CREASES</span>
                </div>

                <div
                  className={`grid ${
                    focusPanel === "all"
                      ? "grid-cols-1 md:grid-cols-[1.05fr_76px_1.35fr]"
                      : "grid-cols-1"
                  }`}
                >
                  {/* Panel 1: Side A / Side B Tracklist Flap */}
                  {(focusPanel === "all" || focusPanel === "tracklist") && (
                    <div
                      onClick={() => setFocusPanel((p) => (p === "tracklist" ? "all" : "tracklist"))}
                      className="p-4 sm:p-5 border-b md:border-b-0 md:border-r-2 border-dashed border-black/20 cursor-pointer hover:bg-black/[0.015] transition-colors"
                    >
                      <div className="flex items-center justify-between pb-2 mb-3 border-b border-black/15">
                        <span className="font-mono text-xs font-bold tracking-wider uppercase">
                          SIDE A · {sideA.length} TRACKS
                        </span>
                        <span className="font-mono text-[10px] text-black/55">DOLBY HX PRO</span>
                      </div>
                      <ol className="space-y-1 text-xs">
                        {sideA.slice(0, 10).map((t, idx) => (
                          <li key={t.id} className="flex items-baseline gap-2 truncate">
                            <span className="font-mono text-[10px] text-black/50 w-4 shrink-0">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <span className="font-semibold truncate">{t.title}</span>
                            <span className="text-black/60 truncate">— {t.artist}</span>
                          </li>
                        ))}
                      </ol>

                      <div className="flex items-center justify-between pb-2 pt-4 mt-4 mb-2.5 border-t border-b border-black/15">
                        <span className="font-mono text-xs font-bold tracking-wider uppercase">
                          SIDE B · {sideB.length} TRACKS
                        </span>
                        <span className="font-mono text-[10px] text-black/55">FLIP AT MIDPOINT</span>
                      </div>
                      {sideB.length === 0 ? (
                        <p className="text-xs text-black/55 italic">
                          Add 2+ tracks to automatically split Side B.
                        </p>
                      ) : (
                        <ol className="space-y-1 text-xs">
                          {sideB.slice(0, 10).map((t, idx) => (
                            <li key={t.id} className="flex items-baseline gap-2 truncate">
                              <span className="font-mono text-[10px] text-black/50 w-4 shrink-0">
                                {String(idx + 1).padStart(2, "0")}
                              </span>
                              <span className="font-semibold truncate">{t.title}</span>
                              <span className="text-black/60 truncate">— {t.artist}</span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  )}

                  {/* Panel 2: Folded Spine */}
                  {(focusPanel === "all" || focusPanel === "spine") && (
                    <div
                      onClick={() => setFocusPanel((p) => (p === "spine" ? "all" : "spine"))}
                      className="flex md:flex-col items-center justify-center px-3 py-4 border-b md:border-b-0 md:border-r-2 border-dashed border-black/20 cursor-pointer select-none min-h-[72px] md:min-h-[340px]"
                      style={{
                        background: `linear-gradient(180deg, ${palette.progressFrom} 0%, ${palette.progressVia} 50%, ${palette.progressTo} 100%)`,
                      }}
                    >
                      <div
                        className={
                          focusPanel === "all"
                            ? "md:-rotate-90 md:whitespace-nowrap text-center"
                            : "text-center"
                        }
                      >
                        <p className="font-display text-sm font-extrabold tracking-tight text-[#111318] uppercase">
                          {stationName || "POP Studio"}
                        </p>
                        <p className="font-mono text-[10px] font-bold text-[#111318]/75">
                          {stationFrequency || "98.4 FM"} · {tracks.length} TRACKS · C-90
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Panel 3: Front Cover Art & Station Titles */}
                  {(focusPanel === "all" || focusPanel === "front") && (
                    <div
                      onClick={() => setFocusPanel((p) => (p === "front" ? "all" : "front"))}
                      className="p-5 sm:p-6 flex flex-col justify-between cursor-pointer bg-gradient-to-br from-[#F7F4FF] via-white to-[#FFF8EE]"
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-black/60">
                        <span>{stationFrequency || "98.4 FM"}</span>
                        <span>WITH {hostNames.toUpperCase()}</span>
                      </div>

                      <div className="my-4 flex justify-center">
                        <div className="w-48 h-48 sm:w-56 sm:h-56 rounded-2xl overflow-hidden border border-black/15 shadow-sm bg-[#EAE5FA] flex items-center justify-center">
                          {coverArtUrl ? (
                            <img
                              src={coverArtUrl}
                              alt={`${stationName} cover art`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <CassetteTape className="w-12 h-12 text-black/35" aria-hidden="true" />
                          )}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <h3 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-[#111318] truncate">
                          {stationName || "POP Studio Tape"}
                        </h3>
                        <p className="text-xs text-black/65 truncate">
                          {linerNote || "Recorded live in POP Studio · High Bias Stereo"}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
