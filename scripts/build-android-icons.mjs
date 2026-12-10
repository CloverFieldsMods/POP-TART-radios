import { Jimp } from "jimp";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

const DENSITIES = [
  { folder: "mipmap-mdpi", legacy: 48, foreground: 108 },
  { folder: "mipmap-hdpi", legacy: 72, foreground: 162 },
  { folder: "mipmap-xhdpi", legacy: 96, foreground: 216 },
  { folder: "mipmap-xxhdpi", legacy: 144, foreground: 324 },
  { folder: "mipmap-xxxhdpi", legacy: 192, foreground: 432 },
];

async function generateAndroidIcons() {
  const logoPath = path.join(
    rootDir,
    "src/assets/images/pop_studio_vinyl_logo_1796832504922.jpg",
  );
  const resDir = path.join(rootDir, "android/app/src/main/res");
  if (!fs.existsSync(logoPath) || !fs.existsSync(resDir)) {
    console.log("Skipping Android icon generation (logo or android/res missing).");
    return;
  }

  const source = await Jimp.read(logoPath);

  for (const { folder, legacy, foreground } of DENSITIES) {
    const outDir = path.join(resDir, folder);
    fs.mkdirSync(outDir, { recursive: true });

    const launcherBuf = await source
      .clone()
      .resize({ w: legacy, h: legacy })
      .getBuffer("image/png");
    fs.writeFileSync(path.join(outDir, "ic_launcher.png"), launcherBuf);
    fs.writeFileSync(path.join(outDir, "ic_launcher_round.png"), launcherBuf);

    // Place the logo cleanly inside the 66% adaptive icon safe zone
    const fgCanvas = new Jimp({
      width: foreground,
      height: foreground,
      color: 0x00000000,
    });
    const innerSize = Math.round(foreground * 0.72);
    const inset = Math.round((foreground - innerSize) / 2);
    const resizedInner = source.clone().resize({ w: innerSize, h: innerSize });
    fgCanvas.composite(resizedInner, inset, inset);
    const fgBuf = await fgCanvas.getBuffer("image/png");
    fs.writeFileSync(path.join(outDir, "ic_launcher_foreground.png"), fgBuf);
  }

  const bgColorXml = path.join(resDir, "values/ic_launcher_background.xml");
  if (fs.existsSync(bgColorXml)) {
    fs.writeFileSync(
      bgColorXml,
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <color name="ic_launcher_background">#ECE8FC</color>\n</resources>\n`,
    );
  }

  console.log("Generated Android mipmap launcher icons from POP Studio vinyl logo.");
}

await generateAndroidIcons();
