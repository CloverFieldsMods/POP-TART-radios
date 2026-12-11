import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  shell,
  type MenuItemConstructorOptions,
} from "electron";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { createPopStudioServer, type PopStudioServerHandle } from "../server/app.ts";

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
app.commandLine.appendSwitch("host-resolver-rules", "MAP localhost 127.0.0.1");

let mainWindow: BrowserWindow | null = null;
let miniWindow: BrowserWindow | null = null;
let watchWindow: BrowserWindow | null = null;
let latestMiniState: unknown = null;
let watchPollTimer: NodeJS.Timeout | null = null;
let watchPollInFlight = false;
let watchLoadToken = 0;
let watchActiveVideoId: string | null = null;
let watchTargetVolume = 1;
let watchAppliedVolume = -1;
let watchHasStarted = false;
let watchLastState: "playing" | "paused" | "ended" | "error" | null = null;
let watchLoadStartedAt = 0;
let watchLastPlayNudgeAt = 0;
let watchQualityTrimmed = false;
let serverHandle: PopStudioServerHandle | null = null;
let serverUrl = "";

function loadDesktopEnv(): string {
  const userDataDir = app.getPath("userData");
  fs.mkdirSync(userDataDir, { recursive: true });

  const starterExamplePath = path.join(userDataDir, ".env.example");
  if (!fs.existsSync(starterExamplePath)) {
    fs.writeFileSync(
      starterExamplePath,
      [
        "# Rename a copy of this file to .env and add your Gemini API key",
        "# OR set POP_STUDIO_API_URL to your deployed POP Studio backend URL.",
        'GEMINI_API_KEY=""',
        '# POP_STUDIO_API_URL="https://your-pop-studio-deployment.vercel.app"',
        "",
      ].join("\n"),
      "utf8",
    );
  }

  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
  const candidateEnvPaths = [
    path.join(userDataDir, ".env"),
    ...(portableDir ? [path.join(portableDir, ".env")] : []),
    ...(app.isPackaged ? [path.join(path.dirname(process.execPath), ".env")] : []),
    path.resolve(__dirname, "../.env"),
  ];

  for (const envPath of candidateEnvPaths) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath, override: false });
    }
  }

  return userDataDir;
}

function getAppIconPath(): string | undefined {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, "build", "icon.ico"),
        path.join(app.getAppPath(), "build", "icon.png"),
      ]
    : [
        path.resolve(__dirname, "../build/icon.ico"),
        path.resolve(__dirname, "../build/icon.png"),
      ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function buildDesktopMenu(userDataDir: string): Menu {
  const template: MenuItemConstructorOptions[] = [
    {
      label: "POP Studio",
      submenu: [
        {
          label: "Open Config Folder (.env)",
          click: () => {
            void shell.openPath(userDataDir);
          },
        },
        { type: "separator" },
        {
          label: "Reload Station",
          accelerator: "CmdOrCtrl+R",
          click: () => {
            mainWindow?.webContents.reload();
          },
        },
        {
          label: "Toggle Full Screen",
          accelerator: "F11",
          click: () => {
            if (mainWindow) {
              mainWindow.setFullScreen(!mainWindow.isFullScreen());
            }
          },
        },
        { type: "separator" },
        { role: "quit", label: "Exit POP Studio" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" as const }]),
      ],
    },
  ];

  return Menu.buildFromTemplate(template);
}

function getCleanChromeUa(): string {
  return app.userAgentFallback
    .replace(/\s+Electron\/[^\s]+/gi, "")
    .replace(/\s+pop-studio\/[^\s]+/gi, "")
    .trim();
}

async function createDesktopWindow(userDataDir: string): Promise<void> {
  const distDir = app.isPackaged
    ? path.join(app.getAppPath(), "dist")
    : path.resolve(__dirname, "../dist");

  if (!serverHandle) {
    serverHandle = await createPopStudioServer({
      port: 0,
      host: "127.0.0.1",
      distDir,
      enableViteDev: false,
    });
    serverUrl = `http://localhost:${serverHandle.port}`;
  }

  Menu.setApplicationMenu(buildDesktopMenu(userDataDir));

  const cleanChromeUserAgent = getCleanChromeUa();

  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 920,
    minHeight: 640,
    title: "POP Studio",
    backgroundColor: "#0b0c10",
    autoHideMenuBar: true,
    icon: getAppIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (cleanChromeUserAgent) {
    win.webContents.userAgent = cleanChromeUserAgent;
  }

  const ytSession = win.webContents.session;
  ytSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        "*://*.youtube.com/*",
        "*://*.youtube-nocookie.com/*",
        "*://*.ytimg.com/*",
        "*://*.googlevideo.com/*",
      ],
    },
    (details, callback) => {
      const requestHeaders = { ...details.requestHeaders };
      if (cleanChromeUserAgent) {
        requestHeaders["User-Agent"] = cleanChromeUserAgent;
      }
      if (
        (details.url.includes("youtube.com/embed") ||
          details.url.includes("youtube-nocookie.com/embed")) &&
        serverUrl
      ) {
        const currentRef =
          requestHeaders["Referer"] || requestHeaders["referer"] || "";
        if (!currentRef || currentRef.includes("127.0.0.1")) {
          delete requestHeaders["referer"];
          requestHeaders["Referer"] = `${serverUrl}/`;
        }
      }
      callback({ requestHeaders });
    },
  );

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  win.webContents.on("will-navigate", (event, targetUrl) => {
    if (!targetUrl.startsWith(serverUrl)) {
      event.preventDefault();
      if (targetUrl.startsWith("https://") || targetUrl.startsWith("http://")) {
        void shell.openExternal(targetUrl);
      }
    }
  });

  win.webContents.on("render-process-gone", () => {
    if (!win.isDestroyed()) {
      void win.loadURL(serverUrl).catch(() => {});
    }
  });

  win.on("closed", () => {
    stopWatchPlayer(true, false);
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.destroy();
      miniWindow = null;
    }
    mainWindow = null;
  });

  mainWindow = win;
  await win.loadURL(serverUrl);
}

function closeMiniWindow(focusMain = false): void {
  if (focusMain && mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  }
  if (miniWindow && !miniWindow.isDestroyed()) {
    miniWindow.close();
  }
}

async function createOrFocusMiniWindow(): Promise<boolean> {
  if (!serverUrl) return false;
  if (miniWindow && !miniWindow.isDestroyed()) {
    if (miniWindow.isMinimized()) {
      miniWindow.restore();
    }
    miniWindow.show();
    miniWindow.focus();
    if (latestMiniState) {
      miniWindow.webContents.send("pop-studio:mini-state", latestMiniState);
    }
    return true;
  }

  const win = new BrowserWindow({
    width: 420,
    height: 184,
    minWidth: 340,
    minHeight: 164,
    maxWidth: 640,
    maxHeight: 280,
    frame: false,
    resizable: true,
    alwaysOnTop: true,
    maximizable: false,
    fullscreenable: false,
    backgroundColor: "#14161e",
    title: "POP Studio · Mini Deck",
    icon: getAppIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  try {
    win.setAlwaysOnTop(true, "floating");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {
    // Ignore platform-specific workspace flags
  }

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, targetUrl) => {
    if (!targetUrl.startsWith(serverUrl)) {
      event.preventDefault();
    }
  });

  win.webContents.once("did-finish-load", () => {
    if (!win.isDestroyed() && latestMiniState) {
      win.webContents.send("pop-studio:mini-state", latestMiniState);
    }
  });

  win.on("closed", () => {
    miniWindow = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("pop-studio:mini-closed");
    }
  });

  miniWindow = win;
  await win.loadURL(`${serverUrl}/?mini=1`);
  return true;
}

function emitWatchEvent(payload: {
  videoId: string;
  state: "playing" | "paused" | "ended" | "error";
  currentTime: number;
  duration: number;
}): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("pop-studio:watch-event", payload);
  }
}

function stopWatchPlayer(destroyWindow = false, clearPage = true): void {
  watchLoadToken += 1;
  watchActiveVideoId = null;
  watchHasStarted = false;
  watchLastState = null;
  watchPollInFlight = false;
  watchAppliedVolume = -1;
  watchLastPlayNudgeAt = 0;
  watchQualityTrimmed = false;
  if (watchPollTimer) {
    clearInterval(watchPollTimer);
    watchPollTimer = null;
  }
  if (watchWindow && !watchWindow.isDestroyed()) {
    if (destroyWindow) {
      watchWindow.destroy();
      watchWindow = null;
    } else {
      void watchWindow.webContents
        .executeJavaScript(
          `(() => { const v = document.querySelector('video'); if (v) { v.pause(); v.muted = true; } })();`,
          false,
        )
        .catch(() => {});
      if (clearPage) {
        const stopToken = watchLoadToken;
        void watchWindow.loadURL("about:blank").catch(() => {
          if (stopToken !== watchLoadToken) return;
        });
      }
    }
  }
}

async function ensureWatchWindow(): Promise<BrowserWindow> {
  if (watchWindow && !watchWindow.isDestroyed()) {
    return watchWindow;
  }
  const cleanUa = getCleanChromeUa();
  const win = new BrowserWindow({
    width: 480,
    height: 270,
    show: false,
    skipTaskbar: true,
    autoHideMenuBar: true,
    paintWhenInitiallyHidden: true,
    webPreferences: {
      preload: path.join(__dirname, "watch-preload.cjs"),
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (cleanUa) {
    win.webContents.userAgent = cleanUa;
  }
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, targetUrl) => {
    if (
      targetUrl !== "about:blank" &&
      !targetUrl.startsWith("https://www.youtube.com/") &&
      !targetUrl.startsWith("https://consent.youtube.com/") &&
      !targetUrl.startsWith("https://m.youtube.com/")
    ) {
      event.preventDefault();
    }
  });
  win.webContents.on(
    "did-fail-load",
    (_event, errorCode, _errorDesc, _validatedUrl, isMainFrame) => {
      // Ignore ERR_ABORTED (-3) caused by switching tracks mid-navigation
      if (!isMainFrame || errorCode === -3) return;
      const failedVideoId = watchActiveVideoId;
      if (failedVideoId) {
        emitWatchEvent({
          videoId: failedVideoId,
          state: "error",
          currentTime: 0,
          duration: 0,
        });
        stopWatchPlayer(false, true);
      }
    },
  );
  win.webContents.on("render-process-gone", () => {
    const crashedVideoId = watchActiveVideoId;
    watchWindow = null;
    if (crashedVideoId) {
      emitWatchEvent({
        videoId: crashedVideoId,
        state: "error",
        currentTime: 0,
        duration: 0,
      });
      stopWatchPlayer(false, false);
    }
  });
  win.on("closed", () => {
    watchWindow = null;
  });

  // Set EU consent cookie so European users skip consent.youtube.com interstitials
  try {
    await win.webContents.session.cookies.set({
      url: "https://www.youtube.com",
      name: "SOCS",
      value: "CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg",
      domain: ".youtube.com",
      path: "/",
      secure: true,
    });
  } catch {
    // Ignore cookie error
  }

  watchWindow = win;
  return win;
}

const WATCH_CONTROL_SCRIPT = `(() => {
  const host = location.hostname || "";
  if (host.includes("consent.youtube")) {
    const btn = document.querySelector('form button[aria-label*="Reject"], form button[aria-label*="Accept"], button[jsname="tWT92d"]');
    if (btn && typeof btn.click === "function") btn.click();
    return { status: "consent" };
  }
  const consentBtn = document.querySelector('ytd-consent-bump-v2-lightbox button[aria-label*="Reject"], ytd-consent-bump-v2-lightbox button[aria-label*="Accept"]');
  if (consentBtn && typeof consentBtn.click === "function") consentBtn.click();

  const autonav = document.querySelector('.ytp-autonav-toggle-button[aria-checked="true"]');
  if (autonav && typeof autonav.click === "function") autonav.click();

  if (!window.__popSetWatchVolume) {
    window.__popSetWatchVolume = (vol) => {
      const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 1));
      window.__popTargetWatchVol = clamped;
      const v = document.querySelector('video');
      const bus = window.__popAudioBus;
      if (bus && bus.ctx && bus.ctx.state !== "closed") {
        if (bus.ctx.state === "suspended") {
          void bus.ctx.resume().catch(() => {});
        }
        try {
          bus.outputGain.gain.setTargetAtTime(clamped, bus.ctx.currentTime, 0.025);
          if (v) {
            v.muted = false;
            if (Math.abs(v.volume - 1) > 0.01) v.volume = 1;
          }
          return;
        } catch {}
      }
      if (v) {
        v.muted = false;
        v.volume = clamped;
      }
    };
  }

  if (!window.__popEnsureBroadcastLeveler) {
    window.__popEnsureBroadcastLeveler = (v, initialVol) => {
      if (!v) return;
      if (typeof initialVol === "number" && Number.isFinite(initialVol)) {
        window.__popTargetWatchVol = Math.max(0, Math.min(1, initialVol));
      }
      const targetVol = typeof window.__popTargetWatchVol === "number" ? window.__popTargetWatchVol : 1;
      try {
        if (!v.__popAttachedBus) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) return;
          const ctx = new AudioCtx();
          const source = ctx.createMediaElementSource(v);
          const agcGain = ctx.createGain();
          const comp = ctx.createDynamicsCompressor();
          comp.threshold.setValueAtTime(-17, ctx.currentTime);
          comp.knee.setValueAtTime(12, ctx.currentTime);
          comp.ratio.setValueAtTime(2.6, ctx.currentTime);
          comp.attack.setValueAtTime(0.008, ctx.currentTime);
          comp.release.setValueAtTime(0.16, ctx.currentTime);

          const limiter = ctx.createDynamicsCompressor();
          limiter.threshold.setValueAtTime(-1.2, ctx.currentTime);
          limiter.knee.setValueAtTime(2, ctx.currentTime);
          limiter.ratio.setValueAtTime(14, ctx.currentTime);
          limiter.attack.setValueAtTime(0.002, ctx.currentTime);
          limiter.release.setValueAtTime(0.06, ctx.currentTime);

          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;

          const outputGain = ctx.createGain();
          outputGain.gain.setValueAtTime(targetVol, ctx.currentTime);

          source.connect(agcGain);
          agcGain.connect(comp);
          comp.connect(limiter);
          limiter.connect(analyser);
          analyser.connect(outputGain);
          outputGain.connect(ctx.destination);

          let currentGain = 0.85;
          try {
            const mp = document.getElementById('movie_player');
            const resp = (mp && typeof mp.getPlayerResponse === 'function' ? mp.getPlayerResponse() : null) || window.ytInitialPlayerResponse;
            const ldb = resp && resp.playerConfig && resp.playerConfig.audioConfig && resp.playerConfig.audioConfig.loudnessDb;
            if (typeof ldb === 'number' && Number.isFinite(ldb)) {
              currentGain = Math.max(0.32, Math.min(2.6, Math.pow(10, -ldb / 20) * 0.88));
            }
          } catch {}
          agcGain.gain.setValueAtTime(currentGain, ctx.currentTime);

          const td = new Float32Array(analyser.fftSize);
          const TARGET_RMS = 0.162;
          setInterval(() => {
            if (!v || v.paused || v.ended || ctx.state !== 'running') return;
            analyser.getFloatTimeDomainData(td);
            let sum = 0;
            for (let i = 0; i < td.length; i++) sum += td[i] * td[i];
            const rms = Math.sqrt(sum / td.length);
            if (rms < 0.015) return;
            const desired = Math.max(0.3, Math.min(3.0, currentGain * (TARGET_RMS / rms)));
            currentGain = currentGain * 0.9 + desired * 0.1;
            agcGain.gain.setTargetAtTime(currentGain, ctx.currentTime, 0.08);
          }, 120);

          v.__popAttachedBus = { ctx, agcGain, outputGain };
          window.__popAudioBus = v.__popAttachedBus;
        }
        const bus = window.__popAudioBus;
        if (bus && bus.ctx && bus.ctx.state === "suspended") {
          void bus.ctx.resume().catch(() => {});
        }
        v.muted = false;
        if (Math.abs(v.volume - 1) > 0.01) v.volume = 1;
        if (bus && bus.outputGain) {
          bus.outputGain.gain.setTargetAtTime(targetVol, bus.ctx.currentTime, 0.025);
        }
      } catch {
        v.muted = false;
        v.volume = targetVol;
      }
    };
  }

  const player = document.querySelector('.html5-video-player');
  const isAd = Boolean(player && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting')));
  const video = document.querySelector('video');
  if (isAd) {
    const skipBtn = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button-container button');
    if (skipBtn && typeof skipBtn.click === "function") skipBtn.click();
    if (video) {
      video.muted = true;
      try { if (Number.isFinite(video.duration) && video.duration > 0 && video.duration < 90) video.playbackRate = 8; } catch {}
      if (video.paused) void video.play().catch(() => {});
    }
    return { status: "ad" };
  }

  const errEl = document.querySelector('.ytp-error .ytp-error-content-wrap-reason, ytd-background-promo-renderer #promo-title');
  if (errEl && /unavailable|removed|private|sign in|not a bot/i.test(errEl.textContent || "")) {
    return { status: "error" };
  }
  if (!video) return { status: "loading" };

  try { if (video.playbackRate !== 1) video.playbackRate = 1; } catch {}
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
  if (video.ended) {
    return { status: "ended", currentTime, duration };
  }
  return {
    status: video.paused ? "paused" : "playing",
    currentTime,
    duration,
    readyState: video.readyState
  };
})()`;

async function startWatchPlayer(videoId: string, volume: number): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return false;
  // Do not navigate to about:blank right before loading the new video URL
  stopWatchPlayer(false, false);
  const myToken = watchLoadToken;
  watchActiveVideoId = videoId;
  watchTargetVolume = Math.max(0, Math.min(1, volume));
  watchAppliedVolume = -1;
  watchHasStarted = false;
  watchLastState = null;
  watchLoadStartedAt = Date.now();
  watchLastPlayNudgeAt = 0;
  watchQualityTrimmed = false;

  try {
    const win = await ensureWatchWindow();
    if (myToken !== watchLoadToken || win.isDestroyed()) return false;
    void win.loadURL(`https://www.youtube.com/watch?v=${videoId}&autoplay=1`).catch(() => {});

    watchPollTimer = setInterval(() => {
      if (
        watchPollInFlight ||
        myToken !== watchLoadToken ||
        !watchWindow ||
        watchWindow.isDestroyed() ||
        watchActiveVideoId !== videoId
      ) {
        return;
      }

      if (!watchHasStarted && Date.now() - watchLoadStartedAt > 18000) {
        emitWatchEvent({ videoId, state: "error", currentTime: 0, duration: 0 });
        stopWatchPlayer(false, true);
        return;
      }

      watchPollInFlight = true;
      void watchWindow.webContents
        .executeJavaScript(WATCH_CONTROL_SCRIPT, false)
        .then(
          async (res: {
            status?: string;
            currentTime?: number;
            duration?: number;
            readyState?: number;
          }) => {
            if (myToken !== watchLoadToken || !watchWindow || watchWindow.isDestroyed()) {
              return;
            }
            const status = res?.status;
            if (status === "error") {
              emitWatchEvent({ videoId, state: "error", currentTime: 0, duration: 0 });
              stopWatchPlayer(false, true);
              return;
            }
            if (status === "ended") {
              const cur = Number(res?.currentTime ?? 0);
              const dur = Number(res?.duration ?? 0);
              emitWatchEvent({
                videoId,
                state: "ended",
                currentTime: cur,
                duration: dur,
              });
              stopWatchPlayer(false, true);
              return;
            }
            if (status === "paused" || status === "playing") {
              const cur = Number(res?.currentTime ?? 0);
              const dur = Number(res?.duration ?? 0);
              if (!watchHasStarted && status === "paused") {
                const now = Date.now();
                if (now - watchLastPlayNudgeAt >= 1100) {
                  watchLastPlayNudgeAt = now;
                  await watchWindow.webContents
                    .executeJavaScript(
                      `(() => { const v = document.querySelector('video'); if (v) { if (window.__popEnsureBroadcastLeveler) window.__popEnsureBroadcastLeveler(v, ${watchTargetVolume}); else { v.muted = false; v.volume = ${watchTargetVolume}; } void v.play().catch(() => {}); } })();`,
                      true,
                    )
                    .catch(() => {});
                }
                return;
              }
              if (status === "playing") {
                if (!watchHasStarted) {
                  watchHasStarted = true;
                  watchAppliedVolume = watchTargetVolume;
                  await watchWindow.webContents
                    .executeJavaScript(
                      `(() => {
                        const v = document.querySelector('video');
                        if (v) {
                          if (window.__popEnsureBroadcastLeveler) window.__popEnsureBroadcastLeveler(v, ${watchTargetVolume});
                          else { v.muted = false; v.volume = ${watchTargetVolume}; }
                        }
                        const mp = document.getElementById('movie_player');
                        if (mp && typeof mp.setPlaybackQualityRange === 'function') {
                          try { mp.setPlaybackQualityRange('tiny', 'small'); } catch {}
                        }
                      })();`,
                      false,
                    )
                    .catch(() => {});
                  watchQualityTrimmed = true;
                } else if (
                  !watchQualityTrimmed ||
                  Math.abs(watchTargetVolume - watchAppliedVolume) >= 0.008
                ) {
                  watchAppliedVolume = watchTargetVolume;
                  watchQualityTrimmed = true;
                  await watchWindow.webContents
                    .executeJavaScript(
                      `(() => {
                        if (window.__popSetWatchVolume) { window.__popSetWatchVolume(${watchTargetVolume}); }
                        else { const v = document.querySelector('video'); if (v) { v.muted = false; v.volume = ${watchTargetVolume}; } }
                      })();`,
                      false,
                    )
                    .catch(() => {});
                }
                watchLastState = "playing";
                emitWatchEvent({
                  videoId,
                  state: "playing",
                  currentTime: cur,
                  duration: dur,
                });
              } else if (watchHasStarted && status === "paused") {
                if (watchLastState !== "paused") {
                  watchLastState = "paused";
                  emitWatchEvent({
                    videoId,
                    state: "paused",
                    currentTime: cur,
                    duration: dur,
                  });
                }
              }
            }
          },
        )
        .catch(() => {})
        .finally(() => {
          watchPollInFlight = false;
        });
    }, 450);

    return true;
  } catch {
    return false;
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const userDataDir = loadDesktopEnv();

    ipcMain.handle("pop-studio:open-config-folder", async () => {
      return shell.openPath(userDataDir);
    });

    ipcMain.handle(
      "pop-studio:set-fullscreen",
      async (_event, payload?: { enabled?: boolean }) => {
        if (!mainWindow || mainWindow.isDestroyed()) return false;
        const target = Boolean(payload?.enabled);
        mainWindow.setFullScreen(target);
        return mainWindow.isFullScreen();
      },
    );

    ipcMain.handle(
      "pop-studio:watch-load",
      async (_event, payload: { videoId?: string; volume?: number }) => {
        const videoId = typeof payload?.videoId === "string" ? payload.videoId : "";
        const volume =
          typeof payload?.volume === "number" && Number.isFinite(payload.volume)
            ? payload.volume
            : 1;
        return startWatchPlayer(videoId, volume);
      },
    );

    ipcMain.handle("pop-studio:watch-play", async () => {
      if (!watchWindow || watchWindow.isDestroyed()) return;
      await watchWindow.webContents
        .executeJavaScript(
          `(() => { const v = document.querySelector('video'); if (v) { if (window.__popEnsureBroadcastLeveler) window.__popEnsureBroadcastLeveler(v, ${watchTargetVolume}); else { v.muted = false; v.volume = ${watchTargetVolume}; } void v.play().catch(() => {}); } })();`,
          true,
        )
        .catch(() => {});
    });

    ipcMain.handle("pop-studio:watch-pause", async () => {
      if (!watchWindow || watchWindow.isDestroyed()) return;
      await watchWindow.webContents
        .executeJavaScript(
          `(() => { const v = document.querySelector('video'); if (v) v.pause(); })();`,
          false,
        )
        .catch(() => {});
    });

    ipcMain.handle("pop-studio:watch-stop", async () => {
      stopWatchPlayer(false, true);
    });

    ipcMain.handle(
      "pop-studio:watch-seek",
      async (_event, payload: { seconds?: number }) => {
        if (!watchWindow || watchWindow.isDestroyed()) return;
        const seconds =
          typeof payload?.seconds === "number" && Number.isFinite(payload.seconds)
            ? Math.max(0, payload.seconds)
            : 0;
        await watchWindow.webContents
          .executeJavaScript(
            `(() => { const v = document.querySelector('video'); if (v) v.currentTime = ${seconds}; })();`,
            false,
          )
          .catch(() => {});
      },
    );

    ipcMain.handle(
      "pop-studio:watch-volume",
      async (_event, payload: { volume?: number }) => {
        const vol =
          typeof payload?.volume === "number" && Number.isFinite(payload.volume)
            ? Math.max(0, Math.min(1, payload.volume))
            : 1;
        watchTargetVolume = vol;
        if (!watchWindow || watchWindow.isDestroyed()) return;
        if (Math.abs(vol - watchAppliedVolume) < 0.008 && vol !== 0) {
          return;
        }
        watchAppliedVolume = vol;
        await watchWindow.webContents
          .executeJavaScript(
            `(() => {
              if (window.__popSetWatchVolume) { window.__popSetWatchVolume(${vol}); }
              else { const v = document.querySelector('video'); if (v) { v.muted = false; v.volume = ${vol}; } }
            })();`,
            false,
          )
          .catch(() => {});
      },
    );

    ipcMain.handle("pop-studio:mini-open", async () => {
      return createOrFocusMiniWindow();
    });

    ipcMain.handle(
      "pop-studio:mini-close",
      async (_event, payload?: { focusMain?: boolean }) => {
        closeMiniWindow(Boolean(payload?.focusMain));
      },
    );

    ipcMain.on("pop-studio:mini-state", (_event, state: unknown) => {
      latestMiniState = state;
      if (miniWindow && !miniWindow.isDestroyed()) {
        miniWindow.webContents.send("pop-studio:mini-state", state);
      }
    });

    ipcMain.on("pop-studio:mini-action", (_event, action: unknown) => {
      if (typeof action !== "string") return;
      if (action === "close") {
        closeMiniWindow(false);
        return;
      }
      if (action === "dock") {
        closeMiniWindow(true);
        return;
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("pop-studio:mini-action", action);
      }
    });

    await createDesktopWindow(userDataDir);

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createDesktopWindow(userDataDir);
      }
    });
  });

  app.on("window-all-closed", () => {
    stopWatchPlayer(true, false);
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.destroy();
      miniWindow = null;
    }
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("before-quit", () => {
    stopWatchPlayer(true, false);
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.destroy();
      miniWindow = null;
    }
    if (serverHandle) {
      const handle = serverHandle;
      serverHandle = null;
      void handle.close();
    }
  });
}
