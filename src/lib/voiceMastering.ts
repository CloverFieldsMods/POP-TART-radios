import { computeBufferLoudnessGain, softLimitSample } from "./audioLeveling";

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeMonoOrStereoWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataByteLength = numFrames * blockAlign;
  const totalBytes = 44 + dataByteLength;

  const arrayBuffer = new ArrayBuffer(totalBytes);
  const view = new DataView(arrayBuffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataByteLength, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  // Normalize by gated active speech RMS to broadcast target (-14.2 dBFS)
  // so soft and energetic host voices match songs seamlessly, with soft-knee limiting.
  const { gain: normScale } = computeBufferLoudnessGain(buffer, "voice");

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const amplified = channels[ch][i] * normScale;
      const sample = Math.max(-1, Math.min(1, softLimitSample(amplified, 0.95, 0.8)));
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true,
      );
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

/**
 * Applies a fast, zero-latency-impact FM broadcast microphone mastering chain
 * (warmth EQ + vocal presence + studio leveling compressor + active RMS normalization)
 * to synthesized speech, returning a crisp WAV blob URL matching broadcast music loudness.
 */
export async function masterVoiceAudioToBlobUrl(
  base64: string,
  mimeType: string,
): Promise<string> {
  const rawBytes = base64ToUint8Array(base64);
  const rawBlobUrl = () =>
    URL.createObjectURL(
      new Blob([rawBytes.slice().buffer], { type: mimeType || "audio/mpeg" }),
    );

  if (typeof window === "undefined" || typeof OfflineAudioContext === "undefined") {
    return rawBlobUrl();
  }

  try {
    const decodeOfflineCtx = new OfflineAudioContext(1, 1, 24000);
    const decoded = await decodeOfflineCtx.decodeAudioData(
      rawBytes.slice().buffer,
    );
    if (!decoded || decoded.length === 0) {
      return rawBlobUrl();
    }

    const offlineCtx = new OfflineAudioContext(
      Math.min(2, decoded.numberOfChannels),
      decoded.length,
      decoded.sampleRate,
    );

    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;

    // 1. Clean sub-bass rumble below 85Hz
    const highPass = offlineCtx.createBiquadFilter();
    highPass.type = "highpass";
    highPass.frequency.setValueAtTime(85, 0);
    highPass.Q.setValueAtTime(0.7, 0);

    // 2. Close-mic studio booth chest warmth around 185Hz
    const warmth = offlineCtx.createBiquadFilter();
    warmth.type = "peaking";
    warmth.frequency.setValueAtTime(185, 0);
    warmth.Q.setValueAtTime(0.9, 0);
    warmth.gain.setValueAtTime(2.0, 0);

    // 3. Vocal clarity & intelligibility around 3.1kHz
    const presence = offlineCtx.createBiquadFilter();
    presence.type = "peaking";
    presence.frequency.setValueAtTime(3100, 0);
    presence.Q.setValueAtTime(1.0, 0);
    presence.gain.setValueAtTime(2.4, 0);

    // 4. Condenser mic air shimmer above 9.5kHz
    const air = offlineCtx.createBiquadFilter();
    air.type = "highshelf";
    air.frequency.setValueAtTime(9500, 0);
    air.gain.setValueAtTime(1.5, 0);

    // 5. Studio vocal compressor to even out syllables and plosive spikes before RMS leveling
    const compressor = offlineCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-21, 0);
    compressor.knee.setValueAtTime(9, 0);
    compressor.ratio.setValueAtTime(3.0, 0);
    compressor.attack.setValueAtTime(0.004, 0);
    compressor.release.setValueAtTime(0.12, 0);

    const makeup = offlineCtx.createGain();
    makeup.gain.setValueAtTime(1.22, 0);

    source.connect(highPass);
    highPass.connect(warmth);
    warmth.connect(presence);
    presence.connect(air);
    air.connect(compressor);
    compressor.connect(makeup);
    makeup.connect(offlineCtx.destination);

    source.start(0);
    const rendered = await offlineCtx.startRendering();
    const wavBlob = encodeMonoOrStereoWav(rendered);
    return URL.createObjectURL(wavBlob);
  } catch {
    return rawBlobUrl();
  }
}
