# POP Studio

An interactive vinyl radio station powered by two AI co-hosts. Turn any song list, public Spotify/Apple Music link, or local audio files into a live broadcast with custom host personas, album-adaptive glass visuals, deep-dive music trivia, and crossfading playback.

## Use POP Studio (For Everyone)

### Option 1: Download the Android App (`.apk`)

1. Go to this repository's **Releases** page on GitHub (`../../releases/latest`).
2. Download **`POP-Studio-1.0.0-Android.apk`** onto your Android phone or tablet and tap it to install (enable *Install unknown apps* if prompted).
3. Launch **POP Studio**:
   - **Works immediately out of the box:** Search tracks, spin 30-second Apple catalog previews, pick local audio files from your phone, get live Wikipedia-backed track trivia and co-host stories, and hear hosts with Android's built-in voices.
   - **Optional Gemini AI Studio Voices on Mobile:** To point built APKs to your hosted POP Studio server (for Gemini AI banter & studio multi-speaker voices), set the repository variable `POP_STUDIO_API_URL=https://your-server.example.com` in GitHub (**Settings → Secrets and variables → Actions → Variables**) before triggering the release build.

### Option 2: Download the Windows App (`.exe`)

1. Go to this repository's **Releases** page on GitHub (`../../releases/latest`).
2. Download either:
   - **`POP-Studio-1.0.0-Setup.exe`** (standard Windows installer), or
   - **`POP-Studio-1.0.0-Portable.exe`** (single-file portable app — just double-click to run).
3. Launch **POP Studio**.
   - **Works immediately with no API key:** Drag and drop local audio files, paste song titles (`Artist - Title`), or import public Spotify / Apple Music links. Browser voices and built-in radio transitions work out of the box.
   - **Optional AI Studio Voices:** To enable Gemini-written banter and multi-speaker studio voices, open **POP Studio → Open Config Folder (.env)** in the app menu, copy `.env.example` to `.env`, and add your `GEMINI_API_KEY` (or set `POP_STUDIO_API_URL` to a hosted POP Studio backend).

### Option 3: Run the Web App Locally

**Prerequisites:** Node.js 22+

```bash
npm install
# Optional: create .env and add GEMINI_API_KEY=... for Gemini AI banter & voices
npm run dev
```

Open `http://localhost:3000`.

### Build the Android Project Locally

```bash
npm run android:build
npx cap open android
```

From Android Studio, run on an emulator/device or select **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

---

## Publish This Repo & Create a Public GitHub Release (`.apk` + `.exe`)

Follow these steps from your computer to publish a repository with an automatic GitHub Release containing both Android `.apk` and Windows `.exe` downloads:

### 1. Push to GitHub

Using the [GitHub CLI](https://cli.github.com/):

```bash
git init -b main
git add .
git commit -m "Add POP Studio Android app and release workflow"
gh repo create pop-studio --public --source=. --remote=origin --push
```

Or push to an existing repo (like `CloverFieldsMods/POP-TART-radios`):

```bash
git add .
git commit -m "Add POP Studio Android app and GitHub release APK workflow"
git push origin main
```

### 2. Trigger the Public Release (`.apk` + `.exe`)

Push a version tag to automatically run `.github/workflows/release.yml`:

```bash
git tag v1.1.0
git push origin v1.1.0
```

Alternatively, open the **Actions** tab on GitHub → **Build & Publish Release** → **Run workflow**.

In a few minutes, GitHub Actions will build **`POP-Studio-1.0.0-Android.apk`**, **`POP-Studio-1.0.0-Setup.exe`**, and **`POP-Studio-1.0.0-Portable.exe`** and attach all of them to the GitHub Release. *(Optional: add `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` in repository Secrets to sign a Play Store / release keystore build instead of the default installable APK.)*
