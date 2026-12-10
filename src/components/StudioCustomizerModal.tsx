import React, { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AudioLines,
  Car,
  CassetteTape,
  Check,
  Disc,
  Disc3,
  Mic,
  Palette,
  Radio,
  RotateCcw,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import {
  CUSTOM_ACCENT_SWATCHES,
  DEFAULT_STUDIO_SETTINGS,
  STUDIO_THEME_OPTIONS,
  VINYL_COLOR_OPTIONS,
  sanitizeStudioSettings,
} from "../lib/studioSettings";
import { vinylSfx } from "../lib/sfx";
import type {
  BanterLength,
  EqualizerStyle,
  HostFormat,
  PlayerDeckMode,
  StudioSettings,
} from "../types";

interface StudioCustomizerModalProps {
  open: boolean;
  settings: StudioSettings;
  playlistName: string;
  onClose: () => void;
  onApply: (next: StudioSettings) => void;
  onOpenHostModal: () => void;
}

type CustomizerTab = "station" | "look" | "audio" | "talk";

export default function StudioCustomizerModal({
  open,
  settings,
  playlistName,
  onClose,
  onApply,
  onOpenHostModal,
}: StudioCustomizerModalProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [activeTab, setActiveTab] = useState<CustomizerTab>("station");
  const [draft, setDraft] = useState<StudioSettings>(settings);

  useEffect(() => {
    if (open) {
      setDraft({ ...settings });
    }
  }, [open, settings]);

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

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    vinylSfx.playSoftSwitch();
    onApply(sanitizeStudioSettings(draft));
  };

  const handleReset = () => {
    vinylSfx.playSoftSwitch();
    setDraft({ ...DEFAULT_STUDIO_SETTINGS });
  };

  const tabs: Array<{
    id: CustomizerTab;
    label: string;
    Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  }> = [
    { id: "station", label: "Station & Deck", Icon: Radio },
    { id: "look", label: "Theme & Visuals", Icon: Palette },
    { id: "audio", label: "Audio & Mix", Icon: AudioLines },
    { id: "talk", label: "Hosts & Talk", Icon: Mic },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="studio-customizer-backdrop"
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/45 backdrop-blur-md overflow-y-auto"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="customizer-modal-title"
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
            className="w-full max-w-2xl liquid-glass-surface rounded-[28px] p-5 sm:p-7 text-[var(--ps-ink)] my-auto max-h-[90vh] overflow-y-auto studio-scroll"
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--ps-border)]">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--ps-muted)] mb-1">
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Studio Preferences</span>
                </div>
                <h2
                  id="customizer-modal-title"
                  className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[var(--ps-ink)]"
                >
                  Customize your radio booth
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[var(--ps-muted)]">
                  Tailor your station identity, player deck, visual theme, sound mix, and commentary style.
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close studio customizer"
                className="w-9 h-9 rounded-full liquid-glass-control flex items-center justify-center text-[var(--ps-muted)] hover:text-[var(--ps-ink)] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Section Tabs */}
            <div
              role="tablist"
              aria-label="Studio customization sections"
              className="mt-4 flex items-center gap-1 p-1 rounded-full obsidian-dock overflow-x-auto"
            >
              {tabs.map(({ id, label, Icon }) => {
                const selected = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      vinylSfx.playSoftSwitch();
                      setActiveTab(id);
                    }}
                    className={
                      selected
                        ? "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#111318] shadow-sm text-xs font-semibold whitespace-nowrap shrink-0"
                        : "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white whitespace-nowrap shrink-0 transition-colors"
                    }
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-5">
              {activeTab === "station" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="station-name-input"
                        className="block text-xs font-medium text-[var(--ps-muted)] mb-1"
                      >
                        Station / Show Name
                      </label>
                      <input
                        id="station-name-input"
                        type="text"
                        maxLength={48}
                        value={draft.stationName}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            stationName: e.target.value,
                          }))
                        }
                        placeholder={playlistName || "POP Studio"}
                        className="w-full rounded-2xl liquid-glass-subtle px-3.5 py-2.5 text-sm text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="station-freq-input"
                        className="block text-xs font-medium text-[var(--ps-muted)] mb-1"
                      >
                        FM Dial / Channel
                      </label>
                      <input
                        id="station-freq-input"
                        type="text"
                        maxLength={16}
                        value={draft.stationFrequency}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            stationFrequency: e.target.value,
                          }))
                        }
                        placeholder="98.4 FM"
                        className="w-full rounded-2xl liquid-glass-subtle px-3.5 py-2.5 text-sm font-mono text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="station-tagline-input"
                      className="block text-xs font-medium text-[var(--ps-muted)] mb-1"
                    >
                      Station Tagline
                    </label>
                    <input
                      id="station-tagline-input"
                      type="text"
                      maxLength={64}
                      value={draft.stationTagline}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          stationTagline: e.target.value,
                        }))
                      }
                      placeholder="Late Night Vinyl & Stories"
                      className="w-full rounded-2xl liquid-glass-subtle px-3.5 py-2.5 text-sm text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                    />
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-[var(--ps-muted)] mb-2">
                      Player Deck Look
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          { id: "vinyl", label: "Vinyl Deck", desc: "33⅓ RPM & tonearm", Icon: Disc3 },
                          { id: "cassette", label: "Cassette", desc: "Analog tape deck", Icon: CassetteTape },
                          { id: "cd", label: "CD Player", desc: "Spinning jewel disc", Icon: Disc },
                          { id: "radio", label: "Radio LCD", desc: "FM RDS tuner display", Icon: Radio },
                          { id: "carplay", label: "CarPlay", desc: "In-dash touchscreen", Icon: Car },
                        ] as Array<{
                          id: PlayerDeckMode;
                          label: string;
                          desc: string;
                          Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
                        }>
                      ).map(({ id, label, desc, Icon }) => {
                        const selected = draft.deckMode === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              vinylSfx.playSoftSwitch();
                              setDraft((prev) => ({ ...prev, deckMode: id }));
                            }}
                            className={
                              selected
                                ? "text-left p-3.5 rounded-2xl bento-lavender ring-2 ring-[var(--ps-accent)] transition-all"
                                : "text-left p-3.5 rounded-2xl liquid-glass-subtle hover:border-[var(--ps-ink)]/20 transition-all"
                            }
                          >
                            <Icon className="w-4 h-4 mb-1.5 text-[var(--ps-ink)]" aria-hidden={true} />
                            <p className="text-xs font-semibold text-[var(--ps-ink)]">
                              {label}
                            </p>
                            <p className={selected ? "text-[11px] text-[var(--ps-ink)]/75 mt-0.5" : "text-[11px] text-[var(--ps-muted)] mt-0.5"}>
                              {desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-[var(--ps-muted)] mb-2">
                      Vinyl Pressing Color
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {VINYL_COLOR_OPTIONS.map((opt) => {
                        const selected = draft.vinylColorMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              vinylSfx.playSoftSwitch();
                              setDraft((prev) => ({
                                ...prev,
                                vinylColorMode: opt.id,
                              }));
                            }}
                            className={
                              selected
                                ? "flex items-center gap-2 px-3 py-2 rounded-2xl bento-lavender ring-2 ring-[var(--ps-accent)] text-left text-xs font-semibold text-[var(--ps-ink)]"
                                : "flex items-center gap-2 px-3 py-2 rounded-2xl liquid-glass-subtle text-left text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)]"
                            }
                          >
                            <span
                              aria-hidden="true"
                              className="w-3.5 h-3.5 rounded-full border border-white/70 shrink-0"
                              style={{ background: opt.swatch }}
                            />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "look" && (
                <div className="space-y-5">
                  <div>
                    <p className="text-xs font-semibold text-[var(--ps-muted)] mb-2.5">
                      Studio Theme Palette
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {STUDIO_THEME_OPTIONS.map((theme) => {
                        const selected = draft.themePreset === theme.id;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => {
                              vinylSfx.playSoftSwitch();
                              setDraft((prev) => ({
                                ...prev,
                                themePreset: theme.id,
                              }));
                            }}
                            className={
                              selected
                                ? "text-left p-3.5 rounded-2xl bento-lavender ring-2 ring-[var(--ps-accent)] transition-all"
                                : "text-left p-3.5 rounded-2xl liquid-glass-subtle hover:border-[var(--ps-ink)]/20 transition-all"
                            }
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-[var(--ps-ink)]">
                                {theme.label}
                              </span>
                              <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                                {theme.swatches.map((hex) => (
                                  <span
                                    key={hex}
                                    className="w-3 h-3 rounded-full border border-white/70"
                                    style={{ backgroundColor: hex }}
                                  />
                                ))}
                              </div>
                            </div>
                            <p className={selected ? "text-xs text-[var(--ps-ink)]/75 mt-1" : "text-xs text-[var(--ps-muted)] mt-1"}>
                              {theme.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <p className="text-xs font-semibold text-[var(--ps-muted)]">
                        Custom Accent Color
                      </p>
                      {draft.customAccent && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({ ...prev, customAccent: null }))
                          }
                          className="text-xs text-[var(--ps-muted)] hover:text-[var(--ps-ink)] underline"
                        >
                          Use theme default
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {CUSTOM_ACCENT_SWATCHES.map((swatch) => {
                        const selected =
                          draft.customAccent?.toLowerCase() ===
                          swatch.hex.toLowerCase();
                        return (
                          <button
                            key={swatch.hex}
                            type="button"
                            onClick={() => {
                              vinylSfx.playSoftSwitch();
                              setDraft((prev) => ({
                                ...prev,
                                customAccent: swatch.hex,
                              }));
                            }}
                            className={
                              selected
                                ? "inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border-2 border-[var(--ps-ink)] liquid-glass-control text-xs font-semibold text-[var(--ps-ink)]"
                                : "inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full liquid-glass-subtle text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)]"
                            }
                          >
                            <span
                              aria-hidden="true"
                              className="w-3.5 h-3.5 rounded-full border border-white/80"
                              style={{ backgroundColor: swatch.hex }}
                            />
                            <span>{swatch.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-[var(--ps-muted)] mb-2">
                      Equalizer Spectrum Style
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          {
                            id: "bars",
                            label: "Classic LED Bars",
                            desc: "12-segment retro VFD peaks",
                          },
                          {
                            id: "mirrored",
                            label: "Mirrored Spectrum",
                            desc: "Center-outward stereo bars",
                          },
                          {
                            id: "minimal",
                            label: "Minimal Glow",
                            desc: "Smooth fluid waveform",
                          },
                        ] as Array<{
                          id: EqualizerStyle;
                          label: string;
                          desc: string;
                        }>
                      ).map((opt) => {
                        const selected = draft.eqStyle === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              vinylSfx.playSoftSwitch();
                              setDraft((prev) => ({ ...prev, eqStyle: opt.id }));
                            }}
                            className={
                              selected
                                ? "text-left p-3.5 rounded-2xl bento-lavender ring-2 ring-[var(--ps-accent)] transition-all"
                                : "text-left p-3.5 rounded-2xl liquid-glass-subtle hover:border-[var(--ps-ink)]/20 transition-all"
                            }
                          >
                            <p className="text-xs font-semibold text-[var(--ps-ink)]">
                              {opt.label}
                            </p>
                            <p className={selected ? "text-[11px] text-[var(--ps-ink)]/75 mt-0.5" : "text-[11px] text-[var(--ps-muted)] mt-0.5"}>
                              {opt.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "audio" && (
                <div className="space-y-4">
                  <div className="rounded-2xl liquid-glass-subtle p-4 space-y-4">
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <label
                          htmlFor="fade-seconds-range"
                          className="font-medium text-[var(--ps-ink)]"
                        >
                          Smooth Track Fade Duration
                        </label>
                        <span className="font-mono tabular-nums text-[var(--ps-muted)]">
                          {draft.fadeSeconds.toFixed(1)}s
                        </span>
                      </div>
                      <input
                        id="fade-seconds-range"
                        type="range"
                        min={1}
                        max={6}
                        step={0.2}
                        value={draft.fadeSeconds}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            fadeSeconds: parseFloat(e.target.value),
                          }))
                        }
                        className="w-full accent-[var(--ps-accent)] cursor-pointer"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <label
                            htmlFor="music-volume-range"
                            className="font-medium text-[var(--ps-ink)]"
                          >
                            Music Level
                          </label>
                          <span className="font-mono tabular-nums text-[var(--ps-muted)]">
                            {Math.round(draft.musicVolume * 100)}%
                          </span>
                        </div>
                        <input
                          id="music-volume-range"
                          type="range"
                          min={0.3}
                          max={1}
                          step={0.05}
                          value={draft.musicVolume}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              musicVolume: parseFloat(e.target.value),
                            }))
                          }
                          className="w-full accent-[var(--ps-accent)] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <label
                            htmlFor="voice-volume-range"
                            className="font-medium text-[var(--ps-ink)]"
                          >
                            Host Voice Level
                          </label>
                          <span className="font-mono tabular-nums text-[var(--ps-muted)]">
                            {Math.round(draft.voiceVolume * 100)}%
                          </span>
                        </div>
                        <input
                          id="voice-volume-range"
                          type="range"
                          min={0.4}
                          max={1}
                          step={0.05}
                          value={draft.voiceVolume}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              voiceVolume: parseFloat(e.target.value),
                            }))
                          }
                          className="w-full accent-[var(--ps-accent)] cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[var(--ps-muted)]">
                      Full-Song Playback
                    </p>
                    <label className="flex items-start justify-between gap-3 p-3 rounded-2xl liquid-glass-subtle cursor-pointer">
                      <div>
                        <p className="text-xs font-semibold text-[var(--ps-ink)]">
                          Full Songs via YouTube
                        </p>
                        <p className="text-[11px] text-[var(--ps-muted)] mt-0.5">
                          Stream full-length matched tracks through the YouTube player instead of 30s previews (local MP3/WAV files always play locally; WAV mix export uses 30s previews or local files)
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={draft.youtubeFullSongs}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            youtubeFullSongs: e.target.checked,
                          }))
                        }
                        className="mt-0.5 w-4 h-4 accent-[var(--ps-accent)] cursor-pointer shrink-0"
                      />
                    </label>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[var(--ps-muted)]">
                      Studio Sound Effects
                    </p>
                    {(
                      [
                        {
                          key: "sfxIntroEnabled",
                          title: "Show Intro & Outro Jingles",
                          desc: "Play warm Rhodes studio stingers when opening and wrapping a show",
                        },
                        {
                          key: "sfxChimeEnabled",
                          title: "Transition Radio Chimes",
                          desc: "Play subtle studio chimes before host commentary breaks",
                        },
                        {
                          key: "sfxNeedleEnabled",
                          title: "Vinyl Needle Drop & Mechanical Clicks",
                          desc: "Play tactile needle drop, tonearm lift, and switch clicks",
                        },
                      ] as const
                    ).map((item) => (
                      <label
                        key={item.key}
                        className="flex items-start justify-between gap-3 p-3 rounded-2xl liquid-glass-subtle cursor-pointer"
                      >
                        <div>
                          <p className="text-xs font-semibold text-[var(--ps-ink)]">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-[var(--ps-muted)] mt-0.5">
                            {item.desc}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={draft[item.key]}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              [item.key]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 w-4 h-4 accent-[var(--ps-accent)] cursor-pointer shrink-0"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === "talk" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl liquid-glass-subtle">
                    <div>
                      <p className="text-xs font-semibold text-[var(--ps-ink)]">
                        Broadcast Format
                      </p>
                      <p className="text-[11px] text-[var(--ps-muted)] mt-0.5">
                        Choose between a two-host duo conversation or a single solo DJ.
                      </p>
                    </div>
                    <div className="inline-flex items-center p-1 rounded-full obsidian-dock">
                      {(
                        [
                          { id: "duo", label: "Duo" },
                          { id: "solo", label: "Solo DJ" },
                        ] as Array<{ id: HostFormat; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            vinylSfx.playSoftSwitch();
                            setDraft((prev) => ({ ...prev, hostFormat: opt.id }));
                          }}
                          className={
                            draft.hostFormat === opt.id
                              ? "px-3.5 py-1.5 rounded-full bg-white text-[#111318] shadow-sm text-xs font-semibold whitespace-nowrap shrink-0"
                              : "px-3.5 py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white whitespace-nowrap shrink-0"
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-[var(--ps-muted)] mb-2">
                      Commentary Length &amp; Depth
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          {
                            id: "short",
                            label: "Short & Punchy",
                            desc: "~8s quick track drop-ins",
                          },
                          {
                            id: "balanced",
                            label: "Balanced Banter",
                            desc: "~15s natural studio chat",
                          },
                          {
                            id: "deep",
                            label: "Deep-Dive Trivia",
                            desc: "~22s gear, sample & story notes",
                          },
                        ] as Array<{
                          id: BanterLength;
                          label: string;
                          desc: string;
                        }>
                      ).map((opt) => {
                        const selected = draft.banterLength === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              vinylSfx.playSoftSwitch();
                              setDraft((prev) => ({
                                ...prev,
                                banterLength: opt.id,
                              }));
                            }}
                            className={
                              selected
                                ? "text-left p-3.5 rounded-2xl bento-lavender ring-2 ring-[var(--ps-accent)] transition-all"
                                : "text-left p-3.5 rounded-2xl liquid-glass-subtle hover:border-[var(--ps-ink)]/20 transition-all"
                            }
                          >
                            <p className="text-xs font-semibold text-[var(--ps-ink)]">
                              {opt.label}
                            </p>
                            <p className={selected ? "text-[11px] text-[var(--ps-ink)]/75 mt-0.5" : "text-[11px] text-[var(--ps-muted)] mt-0.5"}>
                              {opt.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="custom-vibe-prompt"
                      className="block text-xs font-medium text-[var(--ps-muted)] mb-1"
                    >
                      Custom Topic or Vibe Note (optional)
                    </label>
                    <textarea
                      id="custom-vibe-prompt"
                      rows={3}
                      maxLength={160}
                      value={draft.customVibePrompt}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          customVibePrompt: e.target.value,
                        }))
                      }
                      placeholder="Example: Talk about 90s analog drum machines, roast cheesy lyrics playfully, or keep a late-night chill mood..."
                      className="w-full rounded-2xl liquid-glass-subtle px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-[var(--ps-muted)]">
                      Want to audition voices, change names, or tune speed &amp; pitch?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onApply(sanitizeStudioSettings(draft));
                        onOpenHostModal();
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                    >
                      <Users className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Edit Voices &amp; Hosts</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-[var(--ps-border)] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full liquid-glass-control text-xs sm:text-sm font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset defaults</span>
                </button>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-full liquid-glass-control text-xs sm:text-sm font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs sm:text-sm font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Save studio settings</span>
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
