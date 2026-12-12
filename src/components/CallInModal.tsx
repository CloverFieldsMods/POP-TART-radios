import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Loader2,
  Mic,
  PhoneCall,
  Square,
  Upload,
  X,
} from "lucide-react";
import { transcribeCallInSmart } from "../lib/apiClient";
import { vinylSfx } from "../lib/sfx";
import type { CallInNote, Track } from "../types";

interface CallInModalProps {
  open: boolean;
  upcomingTracks: Array<{ track: Track; idx: number }>;
  onClose: () => void;
  onQueueCallIn: (note: CallInNote) => void;
}

const MAX_CALLIN_SEC = 45;

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read audio clip."));
    reader.readAsDataURL(blob);
  });
}

export default function CallInModal({
  open,
  upcomingTracks,
  onClose,
  onQueueCallIn,
}: CallInModalProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [callerName, setCallerName] = useState("");
  const [targetTrackId, setTargetTrackId] = useState<string>("NEXT");
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levelBars, setLevelBars] = useState<number[]>([0.12, 0.18, 0.22, 0.16, 0.24, 0.14, 0.2, 0.12]);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);
  const [audioMimeType, setAudioMimeType] = useState<string>("audio/webm");
  const [durationSec, setDurationSec] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const startTimeRef = useRef<number>(0);

  const cleanupRecording = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    recorderRef.current = null;
    setIsRecording(false);
  };

  useEffect(() => {
    if (!open) {
      cleanupRecording();
      return;
    }
    setErrorMsg(null);
    setTargetTrackId("NEXT");
  }, [open]);

  useEffect(() => {
    return () => cleanupRecording();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isRecording) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isRecording, onClose]);

  const runTranscription = async (dataUrl: string, mimeType: string) => {
    setIsTranscribing(true);
    try {
      const res = await transcribeCallInSmart(dataUrl, mimeType);
      if (res.transcript) {
        setTranscript(res.transcript);
      }
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleStartRecording = async () => {
    setErrorMsg(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg("Microphone recording is unavailable here. Upload an audio clip instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "audio/webm";

      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;
      chunksRef.current = [];
      startTimeRef.current = Date.now();
      setElapsedSec(0);
      setIsRecording(true);
      vinylSfx.playSoftSwitch();

      // Live audio level meter via Web Audio AnalyserNode
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 32;
        src.connect(analyser);
        const bins = new Uint8Array(analyser.frequencyBinCount);
        const tickMeter = () => {
          analyser.getByteFrequencyData(bins);
          const nextBars: number[] = [];
          for (let i = 0; i < 8; i++) {
            const val = (bins[i % bins.length] ?? 0) / 255;
            nextBars.push(Math.max(0.12, Math.min(1, val * 1.35)));
          }
          setLevelBars(nextBars);
          rafRef.current = window.requestAnimationFrame(tickMeter);
        };
        rafRef.current = window.requestAnimationFrame(tickMeter);
      }

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const elapsed = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        cleanupRecording();
        try {
          const dataUrl = await readBlobAsDataUrl(blob);
          setAudioDataUrl(dataUrl);
          setAudioMimeType(blob.type || "audio/webm");
          setDurationSec(elapsed);
          await runTranscription(dataUrl, blob.type || "audio/webm");
        } catch {
          setErrorMsg("Could not process recorded audio.");
        }
      };

      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        const sec = Math.floor((Date.now() - startTimeRef.current) / 1000);
        setElapsedSec(sec);
        if (sec >= MAX_CALLIN_SEC) {
          recorder.stop();
        }
      }, 250);
    } catch {
      cleanupRecording();
      setErrorMsg("Microphone access was denied. Upload a short voice file instead.");
    }
  };

  const handleStopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      cleanupRecording();
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 6.5 * 1024 * 1024) {
      setErrorMsg("Please choose an audio memo under 6.5 MB.");
      return;
    }
    try {
      const dataUrl = await readBlobAsDataUrl(file);
      setAudioDataUrl(dataUrl);
      setAudioMimeType(file.type || "audio/mpeg");
      setDurationSec(12);
      await runTranscription(dataUrl, file.type || "audio/mpeg");
    } catch {
      setErrorMsg("Could not read that audio file.");
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!audioDataUrl) return;
    vinylSfx.playSoftSwitch();
    onQueueCallIn({
      id: `call-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      callerName: callerName.trim() || "Booth Caller",
      audioDataUrl,
      mimeType: audioMimeType,
      durationSec: durationSec || 8,
      transcript: transcript.trim(),
      targetTrackId,
      createdAt: Date.now(),
      aired: false,
    });
    setAudioDataUrl(null);
    setTranscript("");
    setCallerName("");
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="callin-backdrop"
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={() => {
            if (!isRecording) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/45 backdrop-blur-md overflow-y-auto"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="callin-modal-title"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg liquid-glass-surface rounded-[28px] shadow-2xl overflow-hidden flex flex-col max-h-[88vh] text-[var(--ps-ink)]"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[var(--ps-border)] flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bento-pink flex items-center justify-center shrink-0">
                  <PhoneCall className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="callin-modal-title"
                    className="font-display text-base sm:text-lg font-semibold truncate"
                  >
                    Live Call-In Voice Note
                  </h2>
                  <p className="text-xs text-[var(--ps-muted)] truncate">
                    Your audio clip airs live, then hosts react on air before the next track
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isRecording}
                onClick={onClose}
                aria-label="Close call-in modal"
                className="w-8 h-8 rounded-full liquid-glass-control flex items-center justify-center text-[var(--ps-muted)] hover:text-[var(--ps-ink)] shrink-0 disabled:opacity-40"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto studio-scroll space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="caller-name-input"
                    className="block text-xs font-medium text-[var(--ps-muted)] mb-1"
                  >
                    Your Name
                  </label>
                  <input
                    id="caller-name-input"
                    type="text"
                    maxLength={40}
                    value={callerName}
                    onChange={(e) => setCallerName(e.target.value)}
                    placeholder="Alex from Brooklyn"
                    className="w-full rounded-2xl liquid-glass-subtle px-3.5 py-2 text-sm text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="caller-slot-select"
                    className="block text-xs font-medium text-[var(--ps-muted)] mb-1"
                  >
                    Air Before Track
                  </label>
                  <select
                    id="caller-slot-select"
                    value={targetTrackId}
                    onChange={(e) => setTargetTrackId(e.target.value)}
                    className="w-full rounded-2xl liquid-glass-subtle px-3 py-2 text-sm text-[var(--ps-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  >
                    <option value="NEXT">Next Break</option>
                    {upcomingTracks.map(({ track }) => (
                      <option key={track.id} value={track.id}>
                        Before &ldquo;{track.title}&rdquo;
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Record / Upload Box */}
              <div className="rounded-2xl liquid-glass-subtle p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {isRecording ? (
                      <button
                        type="button"
                        onClick={handleStopRecording}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-red-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>Stop ({elapsedSec}s / {MAX_CALLIN_SEC}s)</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleStartRecording()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{audioDataUrl ? "Re-record Mic" : "Record Voice Note"}</span>
                      </button>
                    )}

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/*"
                      onChange={(e) => void handleFileUpload(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isRecording}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-40"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Upload Clip</span>
                    </button>
                  </div>

                  {isRecording && (
                    <div className="flex items-end gap-1 h-6 px-2" aria-hidden="true">
                      {levelBars.map((lvl, idx) => (
                        <span
                          key={idx}
                          className="w-1 rounded-full bg-red-500 transition-[height] duration-75"
                          style={{ height: `${Math.round(lvl * 22)}px` }}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {audioDataUrl && !isRecording && (
                  <div className="pt-2 border-t border-[var(--ps-border)] space-y-2">
                    <audio controls src={audioDataUrl} className="w-full h-9" />
                  </div>
                )}

                {errorMsg && (
                  <p role="alert" className="text-xs text-red-500">
                    {errorMsg}
                  </p>
                )}
              </div>

              {/* Transcript preview / optional edit */}
              {(audioDataUrl || transcript || isTranscribing) && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="caller-transcript-input"
                      className="text-xs font-medium text-[var(--ps-muted)]"
                    >
                      Transcript for Host Reply
                    </label>
                    {isTranscribing && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ps-muted)]">
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        Transcribing clip…
                      </span>
                    )}
                  </div>
                  <textarea
                    id="caller-transcript-input"
                    rows={2}
                    maxLength={420}
                    value={transcript}
                    onChange={(e) => setTranscript(e.target.value)}
                    placeholder="Hosts will listen and respond to what you say here (optional edit)"
                    className="w-full rounded-2xl liquid-glass-subtle px-3.5 py-2 text-xs text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  />
                </div>
              )}

              <div className="pt-3 border-t border-[var(--ps-border)] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={onClose}
                  className="px-4 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!audioDataUrl || isRecording || isTranscribing}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs font-semibold disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Send to Booth Queue</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
