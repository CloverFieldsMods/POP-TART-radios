# POP Studio

An interactive vinyl radio station powered by two AI co-hosts. Turn any song list, public Spotify/Apple Music link, or local audio files into a live broadcast with custom host personas, album-adaptive glass visuals, deep-dive music trivia, and crossfading playback.

## Use POP Studio

### Option 1: Download the Windows App (`.exe`)

1. Go to this repository's **Releases** page on GitHub (`../../releases/latest`).
2. Download either:
   - **`POP-Studio-1.0.0-Setup.exe`** (standard Windows installer), or
   - **`POP-Studio-1.0.0-Portable.exe`** (single-file portable app — just double-click to run).
3. Launch **POP Studio**.
   - **Works immediately with no API key:** Drag and drop local audio files, paste song titles (`Artist - Title`), or import public Spotify / Apple Music links. Browser voices and built-in radio transitions work out of the box.
   - **Optional AI Studio Voices:** To enable Gemini-written banter and multi-speaker studio voices, open **POP Studio → Open Config Folder (.env)** in the app menu, copy `.env.example` to `.env`, and add your `GEMINI_API_KEY` (or set `POP_STUDIO_API_URL` to a hosted POP Studio backend).

### Option 2: Run the Web App Locally

**Prerequisites:** Node.js 22+

```bash
npm install
# Optional: create .env and add GEMINI_API_KEY=... for Gemini AI banter & voices
npm run dev
```

Open `http://localhost:3000`.

### Build the Windows `.exe` Locally

```bash
npm install
npm run build:exe
```

Or double-click `build-exe.bat` on Windows. Installers are written to `release/`.
