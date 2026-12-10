import React, { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Bookmark,
  Check,
  Disc3,
  Play,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { vinylSfx } from "../lib/sfx";
import type { SavedStation } from "../types";

interface SavedStationsModalProps {
  open: boolean;
  stations: SavedStation[];
  currentShowName: string;
  currentTrackCount: number;
  portableTrackCount: number;
  onClose: () => void;
  onSaveCurrent: (name: string) => void;
  onLoadStation: (station: SavedStation) => void;
  onShareStation: (station: SavedStation) => Promise<void> | void;
  onShareCurrent: () => Promise<void> | void;
  onDeleteStation: (id: string) => void;
}

function formatSavedDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
    }).format(new Date(ts));
  } catch {
    return "Saved";
  }
}

export default function SavedStationsModal({
  open,
  stations,
  currentShowName,
  currentTrackCount,
  portableTrackCount,
  onClose,
  onSaveCurrent,
  onLoadStation,
  onShareStation,
  onShareCurrent,
  onDeleteStation,
}: SavedStationsModalProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [stationNameInput, setStationNameInput] = useState(currentShowName);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStationNameInput(currentShowName);
      setCopiedId(null);
      setSavedNotice(null);
    }
  }, [open, currentShowName]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const handleSaveSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (portableTrackCount === 0) return;
    vinylSfx.playSoftSwitch();
    const label = stationNameInput.trim() || currentShowName || "My Radio Show";
    onSaveCurrent(label);
    setSavedNotice(`Saved "${label}" to your station library.`);
  };

  const handleShareClick = async (id: string, fn: () => Promise<void> | void) => {
    vinylSfx.playSoftSwitch();
    await fn();
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 2200);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="saved-stations-backdrop"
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
            aria-labelledby="saved-stations-title"
            initial={
              prefersReducedMotion
                ? false
                : { opacity: 0, scale: 0.97, y: 10 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? undefined
                : { opacity: 0, scale: 0.97, y: 10 }
            }
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl liquid-glass-surface rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[var(--ps-border)] flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl liquid-glass-control flex items-center justify-center text-[var(--ps-accent)] shrink-0">
                  <Bookmark className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="saved-stations-title"
                    className="font-display text-base sm:text-lg font-semibold text-[var(--ps-ink)] truncate"
                  >
                    Saved Stations
                  </h2>
                  <p className="text-xs text-[var(--ps-muted)] truncate">
                    Save broadcasts, reload crates anytime, or share a station link
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close saved stations"
                className="w-8 h-8 rounded-full liquid-glass-control flex items-center justify-center text-[var(--ps-muted)] hover:text-[var(--ps-ink)] shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto studio-scroll space-y-6">
              {/* Save / Share Current Broadcast */}
              {currentTrackCount > 0 && (
                <section
                  aria-label="Save current broadcast"
                  className="pb-5 border-b border-[var(--ps-border)] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[var(--ps-ink)]">
                      Current Broadcast
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-[var(--ps-muted)]">
                      {portableTrackCount} shareable tracks
                    </span>
                  </div>

                  {portableTrackCount > 0 ? (
                    <form
                      onSubmit={handleSaveSubmit}
                      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
                    >
                      <input
                        type="text"
                        value={stationNameInput}
                        onChange={(e) => setStationNameInput(e.target.value)}
                        maxLength={64}
                        placeholder="Station or show name"
                        aria-label="Name for saved station"
                        className="flex-1 min-w-0 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-[var(--ps-border)] px-3.5 py-2 text-sm text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="submit"
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                        >
                          <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Save Show</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShareClick("current", onShareCurrent)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                        >
                          {copiedId === "current" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                          ) : (
                            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedId === "current" ? "Copied Link" : "Share"}</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className="text-xs text-[var(--ps-muted)]">
                      Local audio files uploaded from your computer cannot be stored across browser reloads or shared links.
                    </p>
                  )}

                  {currentTrackCount > portableTrackCount && portableTrackCount > 0 && (
                    <p className="text-[11px] text-[var(--ps-muted)]">
                      {currentTrackCount - portableTrackCount} uploaded local file
                      {currentTrackCount - portableTrackCount === 1 ? "" : "s"} will be skipped in saved/shared crates.
                    </p>
                  )}

                  {savedNotice && (
                    <p role="status" className="text-xs text-emerald-600 dark:text-emerald-400">
                      {savedNotice}
                    </p>
                  )}
                </section>
              )}

              {/* Saved Library */}
              <section aria-label="Station library" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[var(--ps-ink)]">
                    Station Library
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-[var(--ps-muted)]">
                    {stations.length} saved
                  </span>
                </div>

                {stations.length === 0 ? (
                  <div className="py-10 text-center space-y-2 border border-dashed border-[var(--ps-border)] rounded-2xl px-4">
                    <Disc3
                      className="w-7 h-7 mx-auto text-[var(--ps-muted)]/55"
                      aria-hidden="true"
                    />
                    <p className="text-sm font-medium text-[var(--ps-ink)]">
                      No saved stations yet
                    </p>
                    <p className="text-xs text-[var(--ps-muted)] max-w-sm mx-auto">
                      Build any playlist crate and save it here to keep your lineup, host voices, and studio rig ready anytime.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-[var(--ps-border)]">
                    {stations.map((station) => {
                      const coverArt = station.tracks.find((t) => Boolean(t.art))?.art;
                      const hostSummary =
                        station.settings.hostFormat === "solo"
                          ? station.hosts[0].name
                          : `${station.hosts[0].name} & ${station.hosts[1].name}`;

                      return (
                        <li
                          key={station.id}
                          className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-11 h-11 rounded-xl overflow-hidden border border-[var(--ps-border)] bg-black/5 dark:bg-white/10 shrink-0 flex items-center justify-center">
                              {coverArt ? (
                                <img
                                  src={coverArt}
                                  alt={`${station.name} cover`}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Disc3
                                  className="w-5 h-5 text-[var(--ps-muted)]/60"
                                  aria-hidden="true"
                                />
                              )}
                            </div>

                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[var(--ps-ink)] truncate">
                                {station.name}
                              </p>
                              <p className="mt-0.5 text-xs text-[var(--ps-muted)] truncate">
                                <span className="font-mono tabular-nums">
                                  {station.tracks.length} tracks
                                </span>
                                <span className="mx-1.5" aria-hidden="true">
                                  ·
                                </span>
                                <span>{station.settings.stationFrequency || "98.4 FM"}</span>
                                <span className="mx-1.5" aria-hidden="true">
                                  ·
                                </span>
                                <span>{hostSummary}</span>
                                <span className="mx-1.5" aria-hidden="true">
                                  ·
                                </span>
                                <span>{formatSavedDate(station.savedAt)}</span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                            <button
                              type="button"
                              onClick={() => {
                                vinylSfx.playSoftSwitch();
                                onLoadStation(station);
                                onClose();
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                            >
                              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                              <span>Load</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                void handleShareClick(station.id, () =>
                                  onShareStation(station),
                                )
                              }
                              aria-label={`Copy share link for ${station.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                            >
                              {copiedId === station.id ? (
                                <Check
                                  className="w-3.5 h-3.5 text-emerald-500"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>
                                {copiedId === station.id ? "Copied" : "Share"}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                vinylSfx.playSoftSwitch();
                                onDeleteStation(station.id);
                              }}
                              aria-label={`Delete ${station.name}`}
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--ps-muted)] hover:text-red-500 hover:bg-red-500/10 transition-colors shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
