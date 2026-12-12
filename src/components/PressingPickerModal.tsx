import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Disc3, RotateCcw, Sparkles, X } from "lucide-react";
import { vinylSfx } from "../lib/sfx";
import { buildSplatterVisuals, hexToRgba, RAINBOW_SPLATTER_HEXES } from "../lib/vinylAppearance";
import type { DiscArtMetadata, PressingVariant, Track } from "../types";

interface PressingPickerModalProps {
  open: boolean;
  track: Track | null;
  discInfo: DiscArtMetadata | null;
  selectedVariant: PressingVariant | null;
  isLoadingDiscArt?: boolean;
  onClose: () => void;
  onSelectVariant: (variant: PressingVariant) => void;
  onResetAuto: () => void;
}

type PressingFilter = "all" | "liquid" | "splatter" | "vaults" | "exclusives" | "color";

const VAULT_KEYWORDS = /bad world|blood records/i;

export default function PressingPickerModal({
  open,
  track,
  discInfo,
  selectedVariant,
  isLoadingDiscArt = false,
  onClose,
  onSelectVariant,
  onResetAuto,
}: PressingPickerModalProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [filter, setFilter] = useState<PressingFilter>("all");

  useEffect(() => {
    if (open) {
      setFilter("all");
    }
  }, [open, track?.id]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const variants = useMemo<PressingVariant[]>(() => {
    const rawList = discInfo?.variants ?? [];
    if (rawList.length > 0) return rawList;
    if (discInfo?.vinylColorLabel || discInfo?.vinylColorHex || discInfo?.pressingType) {
      return [
        {
          id: "auto-primary",
          label: discInfo.vinylColorLabel || "Auto Pressing",
          pressingType: discInfo.pressingType ?? "color",
          primaryHex: discInfo.vinylColorHex || "#181422",
          secondaryHex: discInfo.vinylSecondaryHex ?? null,
          splatterColors: discInfo.splatterColors ?? null,
          splatterStyle: discInfo.splatterStyle ?? null,
          isTranslucent: discInfo.isTranslucent,
          format: discInfo.pressingFormat || "Vinyl LP",
          vaultTag: null,
          artUrl: discInfo.discArtUrl ?? null,
          source: discInfo.source || "auto",
        },
      ];
    }
    return [];
  }, [discInfo]);

  const filtered = useMemo(() => {
    return variants.filter((v) => {
      if (filter === "all") return true;
      if (filter === "liquid") return v.pressingType === "liquid";
      if (filter === "splatter") return v.pressingType === "splatter";
      if (filter === "color") return v.pressingType === "color";
      if (filter === "vaults") return Boolean(v.vaultTag && VAULT_KEYWORDS.test(v.vaultTag));
      if (filter === "exclusives") return Boolean(v.vaultTag);
      return true;
    });
  }, [variants, filter]);

  const filterTabs: Array<{ id: PressingFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: variants.length },
    { id: "liquid", label: "Liquid", count: variants.filter((v) => v.pressingType === "liquid").length },
    { id: "splatter", label: "Splatter", count: variants.filter((v) => v.pressingType === "splatter").length },
    { id: "vaults", label: "Vaults", count: variants.filter((v) => Boolean(v.vaultTag && VAULT_KEYWORDS.test(v.vaultTag))).length },
    { id: "exclusives", label: "Exclusives", count: variants.filter((v) => Boolean(v.vaultTag)).length },
    { id: "color", label: "Color", count: variants.filter((v) => v.pressingType === "color").length },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="pressing-picker-backdrop"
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
            aria-labelledby="pressing-picker-title"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl liquid-glass-surface rounded-[28px] shadow-2xl overflow-hidden flex flex-col max-h-[86vh] text-[var(--ps-ink)]"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[var(--ps-border)] flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bento-sky flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="pressing-picker-title"
                    className="font-display text-base sm:text-lg font-semibold truncate"
                  >
                    Pressing Picker &amp; Vaults
                  </h2>
                  <p className="text-xs text-[var(--ps-muted)] truncate">
                    {track ? `${track.title} · ${track.artist}` : "Choose an official vinyl pressing edition"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {selectedVariant && (
                  <button
                    type="button"
                    onClick={() => {
                      vinylSfx.playSoftSwitch();
                      onResetAuto();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full liquid-glass-control text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset to Auto</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close pressing picker"
                  className="w-8 h-8 rounded-full liquid-glass-control flex items-center justify-center text-[var(--ps-muted)] hover:text-[var(--ps-ink)] shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Filter Bar */}
            <div className="px-6 py-3 border-b border-[var(--ps-border)] flex items-center gap-1.5 overflow-x-auto">
              {filterTabs.map((tab) => {
                const active = filter === tab.id;
                const disabled = tab.id !== "all" && tab.count === 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      vinylSfx.playSoftSwitch();
                      setFilter(tab.id);
                    }}
                    className={
                      active
                        ? "px-3 py-1.5 rounded-full bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0"
                        : "px-3 py-1.5 rounded-full liquid-glass-subtle text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] disabled:opacity-40 whitespace-nowrap shrink-0"
                    }
                  >
                    {tab.label}
                    <span className="ml-1 font-mono tabular-nums opacity-75">
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto studio-scroll flex-1">
              {isLoadingDiscArt && variants.length === 0 ? (
                <div className="py-12 text-center text-xs text-[var(--ps-muted)]">
                  Searching Discogs, Bad World, Blood Records, and MusicBrainz vaults…
                </div>
              ) : filtered.length === 0 ? (
                <div className="py-10 text-center space-y-2 border border-dashed border-[var(--ps-border)] rounded-2xl px-4">
                  <Disc3 className="w-7 h-7 mx-auto text-[var(--ps-muted)]/60" aria-hidden="true" />
                  <p className="text-sm font-medium text-[var(--ps-ink)]">
                    No matching pressings in this filter
                  </p>
                  <p className="text-xs text-[var(--ps-muted)] max-w-sm mx-auto">
                    Switch filter tabs above or click Reset to Auto to let POP Studio match the release automatically.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[var(--ps-border)]">
                  {filtered.map((variant) => {
                    const isSelected = selectedVariant
                      ? selectedVariant.id === variant.id
                      : discInfo?.vinylColorLabel === variant.label &&
                        discInfo?.pressingType === variant.pressingType;
                    const swatchPalette =
                      variant.splatterColors && variant.splatterColors.length > 0
                        ? variant.splatterColors
                        : variant.secondaryHex === "rainbow"
                          ? RAINBOW_SPLATTER_HEXES
                          : [variant.secondaryHex || "#EC4899"];
                    const swatchSplatter =
                      variant.pressingType === "splatter"
                        ? buildSplatterVisuals(
                            swatchPalette,
                            variant.splatterStyle ?? "streaks",
                            variant.label.length * 97 + variant.primaryHex.length * 31,
                            true,
                          )
                        : null;
                    const swatchBg =
                      variant.pressingType === "liquid"
                        ? `radial-gradient(circle at 35% 35%, rgba(255,255,255,0.65) 0%, ${hexToRgba(variant.secondaryHex || "#38BDF8", 0.72)} 78%)`
                        : variant.isTranslucent
                          ? `radial-gradient(circle at 38% 36%, rgba(255,255,255,0.45) 0%, ${hexToRgba(variant.primaryHex, 0.74)} 78%)`
                          : variant.primaryHex;

                    const metaParts = [
                      variant.vaultTag,
                      variant.pressingType
                        ? `${variant.pressingType.charAt(0).toUpperCase()}${variant.pressingType.slice(1)} pressing`
                        : null,
                      variant.format,
                      variant.source,
                    ].filter(Boolean);

                    return (
                      <li key={variant.id} className="py-3 first:pt-0 last:pb-0">
                        <button
                          type="button"
                          onClick={() => {
                            vinylSfx.playSoftSwitch();
                            onSelectVariant(variant);
                            onClose();
                          }}
                          className={`w-full text-left flex items-center justify-between gap-3 p-3 rounded-2xl transition-colors ${
                            isSelected
                              ? "bento-lavender ring-2 ring-[var(--ps-accent)]"
                              : "hover:bg-[var(--ps-ink)]/[0.04]"
                          }`}
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div
                              className="relative w-11 h-11 rounded-full shrink-0 border border-white/75 shadow-sm overflow-hidden flex items-center justify-center"
                              style={{ background: swatchBg }}
                            >
                              {swatchSplatter && (
                                <svg
                                  viewBox="0 0 200 200"
                                  className="pointer-events-none absolute inset-0 w-full h-full"
                                  aria-hidden="true"
                                >
                                  {swatchSplatter.filaments.map((f) => (
                                    <path key={f.id} d={f.d} fill={f.color} opacity={f.opacity} />
                                  ))}
                                  {swatchSplatter.blobs.map((b) => (
                                    <ellipse
                                      key={b.id}
                                      cx={b.cx}
                                      cy={b.cy}
                                      rx={b.rx}
                                      ry={b.ry}
                                      transform={`rotate(${b.rotate} ${b.cx} ${b.cy})`}
                                      fill={b.color}
                                      opacity={b.opacity}
                                    />
                                  ))}
                                </svg>
                              )}
                              <span
                                aria-hidden="true"
                                className="relative z-10 w-3 h-3 rounded-full bg-white/90 border border-black/20 shadow-xs"
                              />
                            </div>

                            {variant.artUrl && (
                              <img
                                src={variant.artUrl}
                                alt={`${variant.label} sleeve`}
                                referrerPolicy="no-referrer"
                                className="w-10 h-10 rounded-xl object-cover shrink-0 border border-[var(--ps-border)]"
                              />
                            )}

                            <div className="min-w-0">
                              <p className="text-sm font-semibold truncate">
                                {variant.label}
                              </p>
                              <p
                                className={`text-xs truncate mt-0.5 ${
                                  isSelected ? "opacity-80" : "text-[var(--ps-muted)]"
                                }`}
                              >
                                {metaParts.join(" · ")}
                              </p>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isSelected ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-[#111318] text-[11px] font-semibold whitespace-nowrap">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Active
                              </span>
                            ) : (
                              <span className="px-3 py-1 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap">
                                Apply
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
