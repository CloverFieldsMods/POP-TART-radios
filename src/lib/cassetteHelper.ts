import type { AlbumPalette } from "./albumPalette";
import type { ClockWeatherContext, Track } from "../types";

export interface CassetteSplit {
  splitIndex: number;
  sideA: Track[];
  sideB: Track[];
}

export function computeCassetteSplit(tracks: Track[]): CassetteSplit {
  if (tracks.length <= 1) {
    return {
      splitIndex: tracks.length,
      sideA: tracks,
      sideB: [],
    };
  }
  const splitIndex = Math.ceil(tracks.length / 2);
  return {
    splitIndex,
    sideA: tracks.slice(0, splitIndex),
    sideB: tracks.slice(splitIndex),
  };
}

export function getCassetteSideForIndex(
  index: number,
  tracks: Track[],
): "A" | "B" {
  const { splitIndex } = computeCassetteSplit(tracks);
  return index < splitIndex ? "A" : "B";
}

export interface ShowChapterMarker {
  trackIndex: number;
  chapterNumber: number;
  label: string;
  timeLabel: string;
}

/**
 * Generates ~18-minute chapter dividers across the lineup using an estimated
 * 3.5-minute average track runtime (5 tracks per chapter after the opener).
 */
export function computeShowChapters(
  tracks: Track[],
  clockContext?: ClockWeatherContext,
  startTimeMs = Date.now(),
): Map<number, ShowChapterMarker> {
  const map = new Map<number, ShowChapterMarker>();
  if (tracks.length < 4) return map;

  const avgTrackMs = 3.5 * 60_000;
  const tracksPerChapter = 5; // ~17.5 min per chapter block

  for (let idx = 0; idx < tracks.length; idx++) {
    if (idx === 0 || idx % tracksPerChapter === 0) {
      const chapterNumber = Math.floor(idx / tracksPerChapter) + 1;
      const estimatedAt = new Date(startTimeMs + idx * avgTrackMs);
      let timeLabel = clockContext?.timeLabel ?? "";
      try {
        timeLabel = new Intl.DateTimeFormat(undefined, {
          hour: "numeric",
          minute: "2-digit",
        }).format(estimatedAt);
      } catch {
        // Keep default
      }
      const partName =
        chapterNumber === 1
          ? "Opening Hour"
          : `Chapter ${chapterNumber}`;
      map.set(idx, {
        trackIndex: idx,
        chapterNumber,
        label: partName,
        timeLabel,
      });
    }
  }

  return map;
}

function loadCanvasImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
) {
  let out = text;
  if (ctx.measureText(out).width > maxWidth) {
    while (out.length > 3 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    out = `${out}…`;
  }
  ctx.fillText(out, x, y);
}

export async function renderCassetteJCardPngDataUrl(options: {
  stationName: string;
  stationFrequency: string;
  linerNote: string;
  hostNames: string;
  tracks: Track[];
  palette: AlbumPalette;
  coverArtUrl: string | null;
}): Promise<string> {
  const width = 1620;
  const height = 1040;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const isDark = options.palette.isDarkAmbient;
  const bg = isDark ? "#121218" : "#FAF8FF";
  const ink = isDark ? "#F5F5F7" : "#111318";
  const muted = isDark ? "#A1A1AA" : "#6B6D7C";
  const accent = options.palette.accent || "#7C66F5";
  const panelBg = isDark ? "#1B1B24" : "#FFFFFF";
  const borderCol = isDark ? "rgba(255,255,255,0.16)" : "rgba(17,19,24,0.14)";

  // Backdrop sheet
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Trim & Fold header strip
  ctx.fillStyle = muted;
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText("POP STUDIO  ·  CUSTOM CASSETTE J-CARD LINER  ·  FOLD ALONG DOTTED CREASES", 56, 48);

  const cardX = 56;
  const cardY = 76;
  const cardH = 890;
  const flapW = 470;
  const spineW = 148;
  const frontW = 890;

  // Card Outer Frame
  ctx.fillStyle = panelBg;
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 3;
  ctx.fillRect(cardX, cardY, flapW + spineW + frontW, cardH);
  ctx.strokeRect(cardX, cardY, flapW + spineW + frontW, cardH);

  // Fold Lines
  ctx.save();
  ctx.setLineDash([10, 10]);
  ctx.strokeStyle = muted;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX + flapW, cardY);
  ctx.lineTo(cardX + flapW, cardY + cardH);
  ctx.moveTo(cardX + flapW + spineW, cardY);
  ctx.lineTo(cardX + flapW + spineW, cardY + cardH);
  ctx.stroke();
  ctx.restore();

  const { sideA, sideB } = computeCassetteSplit(options.tracks);

  // PANEL 1: Tracklist Flap (Side A + Side B)
  ctx.fillStyle = accent;
  ctx.fillRect(cardX, cardY, flapW, 64);
  ctx.fillStyle = options.palette.accentInk || "#FFFFFF";
  ctx.font = '700 22px "Outfit", sans-serif';
  ctx.fillText("SIDE A / SIDE B TRACKLIST", cardX + 24, cardY + 40);

  let yCursor = cardY + 106;
  ctx.fillStyle = ink;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillText("SIDE A", cardX + 24, yCursor);
  yCursor += 28;

  ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
  for (let i = 0; i < Math.min(sideA.length, 10); i++) {
    const t = sideA[i];
    ctx.fillStyle = muted;
    ctx.fillText(`${String(i + 1).padStart(2, "0")}.`, cardX + 24, yCursor);
    ctx.fillStyle = ink;
    drawTruncatedText(
      ctx,
      `${t.title} — ${t.artist}`,
      cardX + 64,
      yCursor,
      flapW - 88,
    );
    yCursor += 30;
  }

  yCursor = Math.max(yCursor + 20, cardY + 455);
  ctx.fillStyle = accent;
  ctx.fillRect(cardX + 24, yCursor - 24, flapW - 48, 2);
  ctx.fillStyle = ink;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillText("SIDE B", cardX + 24, yCursor + 6);
  yCursor += 34;

  ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
  if (sideB.length === 0) {
    ctx.fillStyle = muted;
    ctx.fillText("Add 2+ tracks to populate Side B.", cardX + 24, yCursor);
  } else {
    for (let i = 0; i < Math.min(sideB.length, 10); i++) {
      const t = sideB[i];
      ctx.fillStyle = muted;
      ctx.fillText(`${String(i + 1).padStart(2, "0")}.`, cardX + 24, yCursor);
      ctx.fillStyle = ink;
      drawTruncatedText(
        ctx,
        `${t.title} — ${t.artist}`,
        cardX + 64,
        yCursor,
        flapW - 88,
      );
      yCursor += 30;
    }
  }

  // PANEL 2: Cassette Spine (vertical text)
  const spineX = cardX + flapW;
  const spineGrad = ctx.createLinearGradient(spineX, cardY, spineX + spineW, cardY + cardH);
  spineGrad.addColorStop(0, options.palette.progressFrom || "#9E8CF9");
  spineGrad.addColorStop(0.5, options.palette.progressVia || "#78B7FA");
  spineGrad.addColorStop(1, options.palette.progressTo || "#F8A8F5");
  ctx.fillStyle = spineGrad;
  ctx.fillRect(spineX + 2, cardY + 2, spineW - 4, cardH - 4);

  ctx.save();
  ctx.translate(spineX + spineW / 2, cardY + cardH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = "#111318";
  ctx.textAlign = "center";
  ctx.font = '800 32px "Outfit", sans-serif';
  drawTruncatedText(
    ctx,
    options.stationName.toUpperCase(),
    0,
    -6,
    cardH - 180,
  );
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(
    `${options.stationFrequency}  ·  ${options.tracks.length} TRACKS  ·  C-90`,
    0,
    28,
  );
  ctx.restore();

  // PANEL 3: Front Cover Panel
  const frontX = spineX + spineW;
  const coverGrad = ctx.createLinearGradient(frontX, cardY, frontX + frontW, cardY + cardH);
  coverGrad.addColorStop(0, isDark ? "#1E1D2B" : "#F3EFFF");
  coverGrad.addColorStop(1, isDark ? "#13131A" : "#FFF8EE");
  ctx.fillStyle = coverGrad;
  ctx.fillRect(frontX + 2, cardY + 2, frontW - 4, cardH - 4);

  // Header metadata row on front cover
  ctx.fillStyle = muted;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(
    `${options.stationFrequency}  ·  HOSTED BY ${options.hostNames.toUpperCase()}`,
    frontX + 56,
    cardY + 64,
  );

  // Square artwork frame
  const artSize = 520;
  const artX = frontX + (frontW - artSize) / 2;
  const artY = cardY + 108;

  ctx.fillStyle = isDark ? "#282836" : "#E5E0FA";
  ctx.fillRect(artX, artY, artSize, artSize);

  if (options.coverArtUrl) {
    const img = await loadCanvasImage(options.coverArtUrl);
    if (img) {
      ctx.drawImage(img, artX, artY, artSize, artSize);
    }
  }
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 3;
  ctx.strokeRect(artX, artY, artSize, artSize);

  // Cover title & liner note
  ctx.fillStyle = ink;
  ctx.font = '800 46px "Outfit", sans-serif';
  drawTruncatedText(
    ctx,
    options.stationName || "POP Studio Tape",
    frontX + 56,
    artY + artSize + 84,
    frontW - 112,
  );

  ctx.fillStyle = muted;
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  drawTruncatedText(
    ctx,
    options.linerNote || "Recorded live in POP Studio · Type II CrO2 Mix",
    frontX + 56,
    artY + artSize + 128,
    frontW - 112,
  );

  ctx.fillStyle = muted;
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(
    `SIDE A (${sideA.length})  ·  SIDE B (${sideB.length})  ·  HIGH BIAS STEREO`,
    frontX + 56,
    cardY + cardH - 42,
  );

  return canvas.toDataURL("image/png");
}
