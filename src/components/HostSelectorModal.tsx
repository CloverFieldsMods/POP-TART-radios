import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Check,
  Mic,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  User,
  Users,
  Volume2,
  X,
} from "lucide-react";
import {
  DEFAULT_HOST_DUO,
  HOST_DUO_PRESETS,
  HOST_VOICE_OPTIONS,
  computeBrowserSpeechProsody,
  getVoiceOption,
  pickBrowserSpeechVoice,
  sanitizeHostDuo,
} from "../lib/hosts";
import { previewHostVoiceSmart } from "../lib/apiClient";
import {
  speakNativeAndroidTurn,
  stopNativeAndroidTts,
  waitForNativeAndroidTtsReady,
} from "../lib/nativeTts";
import { vinylSfx } from "../lib/sfx";
import type { HostDuo, HostFormat, HostVoiceName } from "../types";

interface HostSelectorModalProps {
  open: boolean;
  hosts: HostDuo;
  hostFormat: HostFormat;
  stationName?: string;
  onClose: () => void;
  onApply: (nextHosts: HostDuo, nextFormat: HostFormat) => void;
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || "audio/wav" });
  return URL.createObjectURL(blob);
}

export default function HostSelectorModal({
  open,
  hosts,
  hostFormat,
  stationName = "POP Studio",
  onClose,
  onApply,
}: HostSelectorModalProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [draft, setDraft] = useState<HostDuo>(hosts);
  const [draftFormat, setDraftFormat] = useState<HostFormat>(hostFormat);
  const [previewSlot, setPreviewSlot] = useState<0 | 1 | null>(null);
  const [loadingPreviewSlot, setLoadingPreviewSlot] = useState<0 | 1 | null>(
    null,
  );
  const [previewNote, setPreviewNote] = useState<string | null>(null);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const previewRunRef = useRef<number>(0);

  const stopPreview = useCallback(() => {
    previewRunRef.current += 1;
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.removeAttribute("src");
      previewAudioRef.current = null;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    stopNativeAndroidTts();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech errors
      }
    }
    setPreviewSlot(null);
    setLoadingPreviewSlot(null);
  }, []);

  useEffect(() => {
    if (open) {
      setDraft([{ ...hosts[0] }, { ...hosts[1] }]);
      setDraftFormat(hostFormat);
      setPreviewNote(null);
    } else {
      stopPreview();
    }
  }, [open, hosts, hostFormat, stopPreview]);

  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, [stopPreview]);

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

  const updateHostField = (
    slot: 0 | 1,
    field: "name" | "persona" | "voice" | "speed" | "pitch",
    value: string | number,
  ) => {
    setDraft((prev) => {
      const next: HostDuo = [{ ...prev[0] }, { ...prev[1] }];
      if (field === "voice") {
        next[slot].voice = value as HostVoiceName;
      } else if (field === "speed" || field === "pitch") {
        next[slot][field] = Number(value);
      } else {
        next[slot][field] = String(value);
      }
      return next;
    });
  };

  const handleSelectPreset = (presetHosts: HostDuo) => {
    vinylSfx.playSoftSwitch();
    setDraft([{ ...presetHosts[0] }, { ...presetHosts[1] }]);
  };

  const handlePreviewVoice = async (slot: 0 | 1) => {
    if (previewSlot === slot || loadingPreviewSlot === slot) {
      stopPreview();
      return;
    }

    stopPreview();
    const runId = previewRunRef.current;
    const host = sanitizeHostDuo(draft)[slot];
    const speed = host.speed ?? 1.0;
    const pitch = host.pitch ?? 1.0;
    setLoadingPreviewSlot(slot);
    setPreviewNote(null);

    const sampleLine = `Hey, it's ${host.name} on ${stationName.trim() || "POP Studio"}. Drop a record and let's spin.`;

    const playBrowserFallback = async () => {
      if (previewRunRef.current !== runId) return;

      const useNativeTts = await waitForNativeAndroidTtsReady();
      if (previewRunRef.current !== runId) return;
      if (useNativeTts) {
        try {
          const voiceOpt = getVoiceOption(host.voice);
          setLoadingPreviewSlot(null);
          setPreviewSlot(slot);
          await speakNativeAndroidTurn({
            text: sampleLine,
            rate: Math.max(0.78, Math.min(1.32, voiceOpt.browserRate * speed)),
            pitch: Math.max(0.74, Math.min(1.35, voiceOpt.browserPitch * pitch)),
            gender: voiceOpt.gender,
            slotIndex: slot,
            maxWaitMs: 9000,
          });
        } catch {
          // Ignore preview failure
        } finally {
          if (previewRunRef.current === runId) {
            setPreviewSlot(null);
            setLoadingPreviewSlot(null);
          }
        }
        return;
      }

      if (
        typeof window === "undefined" ||
        !("speechSynthesis" in window)
      ) {
        setLoadingPreviewSlot(null);
        setPreviewSlot(null);
        setPreviewNote("Voice preview unavailable in this browser.");
        return;
      }
      try {
        let voices = window.speechSynthesis.getVoices();
        if (voices.length === 0) {
          await new Promise<void>((resolve) => {
            const finish = () => {
              window.speechSynthesis.removeEventListener?.("voiceschanged", finish);
              resolve();
            };
            window.speechSynthesis.addEventListener?.("voiceschanged", finish);
            window.setTimeout(finish, 300);
          });
          voices = window.speechSynthesis.getVoices();
        }
        if (previewRunRef.current !== runId) return;

        const chosen = pickBrowserSpeechVoice(voices, host);

        if (!chosen) {
          setLoadingPreviewSlot(null);
          setPreviewSlot(null);
          setPreviewNote("No English preview voice available offline.");
          return;
        }

        window.speechSynthesis.resume();
        const utterance = new SpeechSynthesisUtterance(sampleLine);
        utterance.voice = chosen;
        utterance.lang = chosen.lang || "en-US";
        const { rate, pitch: finalPitch } = computeBrowserSpeechProsody(
          host,
          chosen,
          false,
          slot === 0 ? "A" : "B",
        );
        utterance.rate = rate;
        utterance.pitch = finalPitch;
        utterance.onstart = () => {
          if (previewRunRef.current === runId) {
            setLoadingPreviewSlot(null);
            setPreviewSlot(slot);
          }
        };
        utterance.onend = () => {
          if (previewRunRef.current === runId) {
            setPreviewSlot(null);
            setLoadingPreviewSlot(null);
          }
        };
        utterance.onerror = () => {
          if (previewRunRef.current === runId) {
            setPreviewSlot(null);
            setLoadingPreviewSlot(null);
          }
        };
        window.speechSynthesis.speak(utterance);
      } catch {
        setLoadingPreviewSlot(null);
        setPreviewSlot(null);
      }
    };

    try {
      const data = await previewHostVoiceSmart(
        host,
        stationName.trim() || "POP Studio",
      );
      if (previewRunRef.current !== runId) return;

      if (!data.audio) {
        void playBrowserFallback();
        return;
      }

      const blobUrl = base64ToBlobUrl(data.audio, data.mimeType || "audio/wav");
      previewUrlRef.current = blobUrl;
      const audio = new Audio(blobUrl);
      previewAudioRef.current = audio;
      audio.playbackRate = Math.max(0.85, Math.min(1.2, speed));
      audio.onended = () => {
        if (previewRunRef.current === runId) {
          stopPreview();
        }
      };
      audio.onerror = () => {
        if (previewRunRef.current === runId) {
          void playBrowserFallback();
        }
      };

      setLoadingPreviewSlot(null);
      setPreviewSlot(slot);
      await audio.play();
    } catch {
      if (previewRunRef.current === runId) {
        void playBrowserFallback();
      }
    }
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    stopPreview();
    onApply(sanitizeHostDuo(draft), draftFormat);
  };

  const handleResetDefault = () => {
    vinylSfx.playSoftSwitch();
    setDraft([{ ...DEFAULT_HOST_DUO[0] }, { ...DEFAULT_HOST_DUO[1] }]);
    setDraftFormat("duo");
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="host-selector-backdrop"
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
            aria-labelledby="host-modal-title"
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
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Studio Booth Casting</span>
                </div>
                <h2
                  id="host-modal-title"
                  className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[var(--ps-ink)]"
                >
                  Choose your radio hosts
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[var(--ps-muted)]">
                  Switch between Duo or Solo DJ mode, preview voices, and tune speed, pitch, and vibe.
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close commenter settings"
                className="w-9 h-9 rounded-full liquid-glass-control flex items-center justify-center text-[var(--ps-muted)] hover:text-[var(--ps-ink)] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-6">
              {/* Duo vs Solo DJ Format */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[var(--ps-ink)]">
                    Broadcast Format
                  </p>
                  <p className="text-xs text-[var(--ps-muted)]">
                    Host as a two-person banter duo or a single solo DJ.
                  </p>
                </div>

                <div
                  role="radiogroup"
                  aria-label="Host broadcast format"
                  className="inline-flex items-center p-1 rounded-full obsidian-dock"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={draftFormat === "duo"}
                    onClick={() => {
                      vinylSfx.playSoftSwitch();
                      setDraftFormat("duo");
                    }}
                    className={
                      draftFormat === "duo"
                        ? "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#111318] shadow-sm text-xs font-semibold whitespace-nowrap"
                        : "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white whitespace-nowrap"
                    }
                  >
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Duo (2 Hosts)</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={draftFormat === "solo"}
                    onClick={() => {
                      vinylSfx.playSoftSwitch();
                      setDraftFormat("solo");
                    }}
                    className={
                      draftFormat === "solo"
                        ? "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#111318] shadow-sm text-xs font-semibold whitespace-nowrap"
                        : "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white whitespace-nowrap"
                    }
                  >
                    <User className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Solo DJ</span>
                  </button>
                </div>
              </div>

              {/* Quick Presets */}
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[var(--ps-muted)] mb-2.5">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Quick Duo Presets</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {HOST_DUO_PRESETS.map((preset) => {
                    const isSelected =
                      draft[0].name.trim().toLowerCase() ===
                        preset.hosts[0].name.toLowerCase() &&
                      draft[1].name.trim().toLowerCase() ===
                        preset.hosts[1].name.toLowerCase() &&
                      draft[0].voice === preset.hosts[0].voice &&
                      draft[1].voice === preset.hosts[1].voice;

                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset.hosts)}
                        className={
                          isSelected
                            ? "text-left p-3.5 rounded-2xl bento-lavender ring-2 ring-[var(--ps-accent)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                            : "text-left p-3.5 rounded-2xl liquid-glass-subtle hover:border-[var(--ps-ink)]/20 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                        }
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[var(--ps-ink)]">
                            {preset.title}
                          </span>
                          {isSelected && (
                            <Check
                              className="w-4 h-4 text-[var(--ps-ink)] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <p className={isSelected ? "text-xs text-[var(--ps-ink)]/75 mt-0.5" : "text-xs text-[var(--ps-muted)] mt-0.5"}>
                          {preset.tagline}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {previewNote && (
                <p className="text-xs text-[var(--ps-muted)] rounded-xl liquid-glass-subtle px-3 py-2">
                  {previewNote}
                </p>
              )}

              {/* Custom Co-Hosts Editor */}
              <div
                className={
                  draftFormat === "solo"
                    ? "grid grid-cols-1 gap-4"
                    : "grid grid-cols-1 sm:grid-cols-2 gap-4"
                }
              >
                {([0, 1] as const).map((slot) => {
                  if (draftFormat === "solo" && slot === 1) {
                    return null;
                  }
                  const host = draft[slot];
                  const isFirst = slot === 0;
                  const inputPrefix = `host-${slot}`;
                  const speed = host.speed ?? 1.0;
                  const pitch = host.pitch ?? 1.0;
                  const isPlayingPreview = previewSlot === slot;
                  const isLoadingPreview = loadingPreviewSlot === slot;

                  return (
                    <div
                      key={slot}
                      className="rounded-2xl liquid-glass-subtle p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Mic
                            className="w-3.5 h-3.5 text-[var(--ps-muted)]"
                            aria-hidden="true"
                          />
                          <span className="text-xs font-semibold text-[var(--ps-ink)]">
                            {draftFormat === "solo"
                              ? "Solo Host"
                              : isFirst
                                ? "Commenter 1"
                                : "Commenter 2"}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handlePreviewVoice(slot)}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full liquid-glass-control text-[11px] font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                        >
                          {isPlayingPreview ? (
                            <>
                              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                              <span>Stop</span>
                            </>
                          ) : isLoadingPreview ? (
                            <>
                              <Volume2 className="w-3 h-3" aria-hidden="true" />
                              <span>Loading…</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                              <span>Preview voice</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div>
                        <label
                          htmlFor={`${inputPrefix}-name`}
                          className="block text-xs font-medium text-[var(--ps-muted)] mb-1"
                        >
                          Name
                        </label>
                        <input
                          id={`${inputPrefix}-name`}
                          type="text"
                          maxLength={24}
                          value={host.name}
                          onChange={(e) =>
                            updateHostField(slot, "name", e.target.value)
                          }
                          placeholder={isFirst ? "Alex" : "Sam"}
                          className="w-full rounded-2xl liquid-glass-control px-3 py-2 text-sm text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`${inputPrefix}-voice`}
                          className="block text-xs font-medium text-[var(--ps-muted)] mb-1"
                        >
                          Studio Voice
                        </label>
                        <select
                          id={`${inputPrefix}-voice`}
                          value={host.voice}
                          onChange={(e) =>
                            updateHostField(slot, "voice", e.target.value)
                          }
                          className="w-full rounded-2xl liquid-glass-control px-3 py-2 text-sm text-[var(--ps-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                        >
                          {HOST_VOICE_OPTIONS.map((opt) => (
                            <option
                              key={opt.value}
                              value={opt.value}
                              className="bg-white text-[#111318] dark:bg-[#1C1C1E] dark:text-white"
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <p className="mt-1 text-[11px] text-[var(--ps-muted)]">
                          {getVoiceOption(host.voice).gender === "male"
                            ? "Male voice profile"
                            : "Female voice profile"}{" "}
                          · {getVoiceOption(host.voice).description}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-0.5">
                        <div>
                          <div className="flex items-center justify-between text-[11px] text-[var(--ps-muted)] mb-1">
                            <label htmlFor={`${inputPrefix}-speed`}>Speed</label>
                            <span className="font-mono tabular-nums text-[var(--ps-ink)]">
                              {speed.toFixed(2)}x
                            </span>
                          </div>
                          <input
                            id={`${inputPrefix}-speed`}
                            type="range"
                            min={0.85}
                            max={1.2}
                            step={0.05}
                            value={speed}
                            onChange={(e) =>
                              updateHostField(
                                slot,
                                "speed",
                                parseFloat(e.target.value),
                              )
                            }
                            className="w-full accent-[var(--ps-accent)] cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-[11px] text-[var(--ps-muted)] mb-1">
                            <label htmlFor={`${inputPrefix}-pitch`}>Pitch</label>
                            <span className="font-mono tabular-nums text-[var(--ps-ink)]">
                              {pitch.toFixed(2)}x
                            </span>
                          </div>
                          <input
                            id={`${inputPrefix}-pitch`}
                            type="range"
                            min={0.85}
                            max={1.2}
                            step={0.05}
                            value={pitch}
                            onChange={(e) =>
                              updateHostField(
                                slot,
                                "pitch",
                                parseFloat(e.target.value),
                              )
                            }
                            className="w-full accent-[var(--ps-accent)] cursor-pointer"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={`${inputPrefix}-persona`}
                          className="block text-xs font-medium text-[var(--ps-muted)] mb-1"
                        >
                          Personality &amp; Vibe
                        </label>
                        <textarea
                          id={`${inputPrefix}-persona`}
                          rows={3}
                          maxLength={260}
                          value={host.persona}
                          onChange={(e) =>
                            updateHostField(slot, "persona", e.target.value)
                          }
                          placeholder="Describe how this host talks, their humor, stories they tell, and quirks..."
                          className="w-full rounded-2xl liquid-glass-control px-3 py-2 text-xs leading-relaxed text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-[var(--ps-border)] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleResetDefault}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full liquid-glass-control text-xs sm:text-sm font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset to Alex &amp; Sam</span>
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
                    <span>Apply hosts</span>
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
