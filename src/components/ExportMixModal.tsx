import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  CheckCircle2,
  Disc3,
  Download,
  Loader2,
  Mic,
  Radio,
  Trash2,
  X,
} from "lucide-react";
import {
  estimateRecordedDurationSec,
  exportSessionMixWav,
  type ExportMixResult,
} from "../lib/mixExporter";
import { vinylSfx } from "../lib/sfx";
import type { RecordedMixSegment } from "../types";

export interface FullShowTimelineItem {
  id: string;
  kind: "break" | "track";
  label: string;
  cached?: boolean;
}

interface ExportMixModalProps {
  open: boolean;
  showName: string;
  segments: RecordedMixSegment[];
  fullShowItems: FullShowTimelineItem[];
  showCompleted: boolean;
  isRecording: boolean;
  defaultIncludeSfx: boolean;
  defaultIncludeFades: boolean;
  fadeSeconds?: number;
  musicVolume?: number;
  voiceVolume?: number;
  onPrepareSegments?: () => RecordedMixSegment[];
  onPrepareFullShowSegments?: (
    onProgress: (label: string, percent: number) => void,
  ) => Promise<RecordedMixSegment[]>;
  onClose: () => void;
  onToggleRecording: () => void;
  onClearRecording: () => void;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatSizeMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ExportMixModal({
  open,
  showName,
  segments,
  fullShowItems,
  showCompleted,
  isRecording,
  defaultIncludeSfx,
  defaultIncludeFades,
  fadeSeconds = 2.8,
  musicVolume = 1,
  voiceVolume = 1,
  onPrepareSegments,
  onPrepareFullShowSegments,
  onClose,
  onToggleRecording,
  onClearRecording,
}: ExportMixModalProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [exportScope, setExportScope] = useState<"full" | "recorded">("full");
  const [includeSfx, setIncludeSfx] = useState(defaultIncludeSfx);
  const [includeFades, setIncludeFades] = useState(defaultIncludeFades);
  const [isExporting, setIsExporting] = useState(false);
  const [progressLabel, setProgressLabel] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<ExportMixResult | null>(null);

  const hasFullShow = fullShowItems.length > 0 && Boolean(onPrepareFullShowSegments);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const url = exportResult?.downloadUrl;
    return () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [exportResult?.downloadUrl]);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const hasRecordedAudio = segments.some((s) => Boolean(s.audioUrl));
      setExportScope(
        showCompleted && hasRecordedAudio
          ? "recorded"
          : hasFullShow
            ? "full"
            : "recorded",
      );
      setIncludeSfx(defaultIncludeSfx);
      setIncludeFades(defaultIncludeFades);
      setErrorMessage(null);
      setExportResult(null);
      setProgressLabel("");
      setProgressPct(0);
    } else if (!open && wasOpenRef.current) {
      setExportResult(null);
    }
    wasOpenRef.current = open;
  }, [open, defaultIncludeSfx, defaultIncludeFades, showCompleted, hasFullShow, segments]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isExporting) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isExporting, onClose]);

  const counts = useMemo(() => {
    let breaks = 0;
    let tracks = 0;
    let sfx = 0;
    for (const seg of segments) {
      if (seg.kind === "break" && seg.audioUrl) breaks += 1;
      else if (seg.kind === "track" && seg.audioUrl) tracks += 1;
      else if (
        seg.kind === "sfx-intro" ||
        seg.kind === "sfx-chime" ||
        seg.kind === "sfx-outro"
      ) {
        sfx += 1;
      }
    }
    return {
      breaks,
      tracks,
      sfx,
      audioTotal: breaks + tracks,
      estimatedSec: estimateRecordedDurationSec(segments, includeSfx),
    };
  }, [segments, includeSfx]);

  const fullShowCounts = useMemo(() => {
    let tracks = 0;
    let breaks = 0;
    for (const item of fullShowItems) {
      if (item.kind === "track") tracks += 1;
      else breaks += 1;
    }
    const estimatedSec =
      tracks * 29 + breaks * 12 + (includeSfx ? (breaks > 0 ? 4.5 : 3.2) : 0);
    return { tracks, breaks, estimatedSec };
  }, [fullShowItems, includeSfx]);

  const canExport =
    exportScope === "full"
      ? hasFullShow
      : counts.audioTotal > 0 || (includeSfx && counts.sfx > 0);

  const timelineItems = useMemo(
    () =>
      segments.filter(
        (s) =>
          (s.kind === "break" || s.kind === "track") && Boolean(s.audioUrl),
      ),
    [segments],
  );

  const handleExport = async () => {
    if (isExporting || !canExport) return;
    vinylSfx.playSoftSwitch();
    setIsExporting(true);
    setErrorMessage(null);
    setExportResult(null);
    setProgressLabel(
      exportScope === "full"
        ? "Preparing full radio show…"
        : "Preparing recorded audio…",
    );
    setProgressPct(5);

    try {
      let targetSegments: RecordedMixSegment[];
      const needsBanterBuild =
        exportScope === "full" && Boolean(onPrepareFullShowSegments);

      if (needsBanterBuild && onPrepareFullShowSegments) {
        targetSegments = await onPrepareFullShowSegments((label, pct) => {
          setProgressLabel(label);
          setProgressPct(Math.round(Math.max(0, Math.min(100, pct)) * 0.38));
        });
      } else {
        targetSegments = onPrepareSegments ? onPrepareSegments() : segments;
      }

      const result = await exportSessionMixWav({
        showName,
        segments: targetSegments,
        includeSfx,
        includeFades,
        fadeSeconds,
        musicVolume,
        voiceVolume,
        onProgress: (label, percent) => {
          setProgressLabel(label);
          if (needsBanterBuild) {
            setProgressPct(Math.round(38 + (percent / 100) * 62));
          } else {
            setProgressPct(percent);
          }
        },
      });
      setExportResult(result);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not render the session mix.",
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="export-mix-backdrop"
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={() => {
            if (!isExporting) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/45 backdrop-blur-md overflow-y-auto"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-mix-title"
            initial={
              prefersReducedMotion
                ? false
                : { opacity: 0, scale: 0.97, y: 10 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? undefined
                : { opacity: 0, scale: 0.97, y: 8 }
            }
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl liquid-glass-surface rounded-[28px] p-5 sm:p-7 text-[var(--ps-ink)] my-auto max-h-[90vh] overflow-y-auto studio-scroll"
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--ps-border)]">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--ps-muted)] mb-1">
                  <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Session Mix Tape</span>
                </div>
                <h2
                  id="export-mix-title"
                  className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[var(--ps-ink)]"
                >
                  Export Radio Show Mix
                </h2>
                <p className="text-xs text-[var(--ps-muted)] mt-1">
                  Export the entire radio show at once—or just what you&apos;ve played so far—with host banter, music, fades, and vinyl SFX as a stereo WAV.
                </p>
              </div>
              <button
                type="button"
                disabled={isExporting}
                onClick={onClose}
                aria-label="Close export modal"
                className="w-9 h-9 rounded-full liquid-glass-control flex items-center justify-center text-[var(--ps-muted)] hover:text-[var(--ps-ink)] disabled:opacity-40 shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {hasFullShow && (
              <div
                role="radiogroup"
                aria-label="Export mix scope"
                className="mt-4 grid grid-cols-2 gap-1.5 p-1.5 rounded-[22px] obsidian-dock"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={exportScope === "full"}
                  disabled={isExporting}
                  onClick={() => {
                    vinylSfx.playSoftSwitch();
                    setExportScope("full");
                    setErrorMessage(null);
                  }}
                  className={
                    exportScope === "full"
                      ? "rounded-2xl px-3.5 py-2 text-left bg-white text-[#111318] shadow-sm transition-all"
                      : "rounded-2xl px-3.5 py-2 text-left text-white/75 hover:text-white transition-colors"
                  }
                >
                  <p className="text-xs font-semibold">Full Radio Show</p>
                  <p className="text-[11px] opacity-80 truncate">
                    All {fullShowCounts.tracks} track{fullShowCounts.tracks === 1 ? "" : "s"}
                    {fullShowCounts.breaks > 0
                      ? ` + ${fullShowCounts.breaks} host breaks`
                      : ""}
                  </p>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={exportScope === "recorded"}
                  disabled={isExporting}
                  onClick={() => {
                    vinylSfx.playSoftSwitch();
                    setExportScope("recorded");
                    setErrorMessage(null);
                  }}
                  className={
                    exportScope === "recorded"
                      ? "rounded-2xl px-3.5 py-2 text-left bg-white text-[#111318] shadow-sm transition-all"
                      : "rounded-2xl px-3.5 py-2 text-left text-white/75 hover:text-white transition-colors"
                  }
                >
                  <p className="text-xs font-semibold">Played So Far</p>
                  <p className="text-[11px] opacity-80 truncate">
                    {counts.audioTotal > 0
                      ? `${counts.tracks} track${counts.tracks === 1 ? "" : "s"}, ${counts.breaks} break${counts.breaks === 1 ? "" : "s"}`
                      : "Live session clips"}
                  </p>
                </button>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl liquid-glass-subtle px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  aria-hidden="true"
                  className={
                    exportScope === "full"
                      ? "w-8 h-8 rounded-full bento-mint flex items-center justify-center shrink-0"
                      : isRecording
                        ? "w-8 h-8 rounded-full bg-rose-500/15 text-rose-600 flex items-center justify-center shrink-0"
                        : "w-8 h-8 rounded-full liquid-glass-control text-[var(--ps-muted)] flex items-center justify-center shrink-0"
                  }
                >
                  {exportScope === "full" ? (
                    <Radio className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </span>
                <div className="min-w-0">
                  {exportScope === "full" ? (
                    <>
                      <p className="text-xs font-semibold text-[var(--ps-ink)] truncate">
                        {showName || "POP Studio"} · Full Show ({fullShowCounts.tracks} track
                        {fullShowCounts.tracks === 1 ? "" : "s"}, {fullShowCounts.breaks} break
                        {fullShowCounts.breaks === 1 ? "" : "s"})
                      </p>
                      <p className="text-[11px] text-[var(--ps-muted)] font-mono tabular-nums">
                        Est. full length ~{formatDuration(fullShowCounts.estimatedSec)} · Renders unplayed breaks automatically
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-xs font-semibold text-[var(--ps-ink)] truncate">
                        {showName || "POP Studio"} · {counts.tracks} track
                        {counts.tracks === 1 ? "" : "s"}, {counts.breaks} break
                        {counts.breaks === 1 ? "" : "s"}
                        {counts.sfx > 0 ? `, ${counts.sfx} SFX` : ""}
                      </p>
                      <p className="text-[11px] text-[var(--ps-muted)] font-mono tabular-nums">
                        Estimated mix length {formatDuration(counts.estimatedSec)} ·{" "}
                        {isRecording ? "Recording active" : "Recording paused"}
                      </p>
                    </>
                  )}
                </div>
              </div>

              {exportScope === "recorded" && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => {
                      vinylSfx.playSoftSwitch();
                      onToggleRecording();
                    }}
                    className="px-3 py-1.5 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] disabled:opacity-40"
                  >
                    {isRecording ? "Pause rec" : "Resume rec"}
                  </button>
                  {segments.length > 0 && (
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => {
                        vinylSfx.playSoftSwitch();
                        setExportResult(null);
                        setErrorMessage(null);
                        onClearRecording();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full liquid-glass-control hover:text-[var(--ps-ink)] text-xs font-medium text-[var(--ps-muted)] disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="mt-4">
              <p className="text-xs font-semibold text-[var(--ps-muted)] mb-2">
                {exportScope === "full"
                  ? `Full Show Lineup (${fullShowItems.length})`
                  : `Recorded Timeline (${timelineItems.length})`}
              </p>
              {exportScope === "full" ? (
                fullShowItems.length === 0 ? (
                  <div className="rounded-2xl liquid-glass-subtle p-5 text-center text-xs text-[var(--ps-muted)]">
                    Add at least one playable song to your crate to export the full mix.
                  </div>
                ) : (
                  <ul className="max-h-48 overflow-y-auto studio-scroll divide-y divide-[var(--ps-border)] rounded-2xl liquid-glass-subtle px-3.5 py-1">
                    {fullShowItems.map((item, idx) => (
                      <li
                        key={item.id}
                        className="py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-[11px] text-[var(--ps-muted)] w-5 shrink-0">
                            {idx + 1}.
                          </span>
                          {item.kind === "break" ? (
                            <Mic
                              className="w-3.5 h-3.5 text-[#D97706] shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <Disc3
                              className="w-3.5 h-3.5 text-[#0F766E] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate font-medium text-[var(--ps-ink)]">
                            {item.label}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-[var(--ps-muted)] shrink-0">
                          {item.kind === "track"
                            ? "Full"
                            : item.cached
                              ? "Ready"
                              : "Auto"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )
              ) : timelineItems.length === 0 ? (
                <div className="rounded-2xl liquid-glass-subtle p-5 text-center text-xs text-[var(--ps-muted)] space-y-1.5">
                  <p>
                    {counts.sfx > 0
                      ? "Only studio intro/chime SFX have played so far—switch to Full Radio Show above to export everything now, or let the show keep playing."
                      : "No live clips played yet—switch to Full Radio Show above to export the whole show right now, or press Play first."}
                  </p>
                </div>
              ) : (
                <ul className="max-h-48 overflow-y-auto studio-scroll divide-y divide-[var(--ps-border)] rounded-2xl liquid-glass-subtle px-3.5 py-1">
                  {timelineItems.map((seg, idx) => (
                    <li
                      key={seg.id}
                      className="py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[11px] text-[var(--ps-muted)] w-5 shrink-0">
                          {idx + 1}.
                        </span>
                        {seg.kind === "break" ? (
                          <Mic
                            className="w-3.5 h-3.5 text-[#D97706] shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <Disc3
                            className="w-3.5 h-3.5 text-[#0F766E] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate font-medium text-[var(--ps-ink)]">
                          {seg.label}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-[var(--ps-muted)] shrink-0">
                        {seg.playedDurationSec
                          ? formatDuration(
                              seg.kind === "break" && seg.playbackRate
                                ? seg.playedDurationSec / seg.playbackRate
                                : seg.playedDurationSec,
                            )
                          : "Full"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-center justify-between gap-3 rounded-xl liquid-glass-subtle px-3.5 py-2.5 cursor-pointer text-xs font-medium">
                <span>Include vinyl SFX &amp; jingles</span>
                <input
                  type="checkbox"
                  checked={includeSfx}
                  disabled={isExporting}
                  onChange={(e) => setIncludeSfx(e.target.checked)}
                  className="accent-[var(--ps-accent)] w-4 h-4 rounded cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl liquid-glass-subtle px-3.5 py-2.5 cursor-pointer text-xs font-medium">
                <span>Smooth track fades</span>
                <input
                  type="checkbox"
                  checked={includeFades}
                  disabled={isExporting}
                  onChange={(e) => setIncludeFades(e.target.checked)}
                  className="accent-[var(--ps-accent)] w-4 h-4 rounded cursor-pointer"
                />
              </label>
            </div>

            {isExporting && (
              <div className="mt-4 rounded-2xl liquid-glass-subtle p-3.5">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-[var(--ps-ink)] truncate">
                    {progressLabel}
                  </span>
                  <span className="font-mono tabular-nums text-[var(--ps-muted)]">
                    {progressPct}%
                  </span>
                </div>
                <div className="h-2 rounded-full liquid-glass-subtle overflow-hidden">
                  <div
                    className="h-full bg-[var(--ps-accent)] transition-[width] duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            {errorMessage && (
              <p className="mt-3 text-xs text-rose-600 font-medium">
                {errorMessage}
              </p>
            )}

            {exportResult && (
              <div className="mt-4 rounded-2xl bento-mint p-3.5 text-xs space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      className="w-4 h-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      Ready: <strong>{exportResult.filename}</strong> (
                      {formatDuration(exportResult.durationSec)} ·{" "}
                      {formatSizeMb(exportResult.sizeBytes)} ·{" "}
                      {exportResult.includedAudioCount} clip
                      {exportResult.includedAudioCount === 1 ? "" : "s"}
                      {exportResult.skippedCount > 0
                        ? `, ${exportResult.skippedCount} skipped`
                        : ""}
                      )
                    </span>
                  </div>
                  <a
                    href={exportResult.downloadUrl}
                    download={exportResult.filename}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] font-semibold shrink-0 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save WAV</span>
                  </a>
                </div>
                <audio
                  controls
                  preload="metadata"
                  src={exportResult.downloadUrl}
                  className="w-full h-9"
                />
              </div>
            )}

            <div className="mt-5 pt-4 border-t border-[var(--ps-border)] flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isExporting}
                onClick={onClose}
                className="px-4 py-2 rounded-full liquid-glass-control text-xs sm:text-sm font-medium text-[var(--ps-ink)] disabled:opacity-40"
              >
                Close
              </button>
              <button
                type="button"
                disabled={isExporting || !canExport}
                onClick={() => void handleExport()}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs sm:text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Mixing WAV…</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {exportResult
                        ? "Re-render WAV Mix"
                        : exportScope === "full"
                          ? "Download Full Show WAV"
                          : "Download Recorded WAV"}
                    </span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
