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
app.commandLine.appendSwitch("host-resolver-rules", "MAP localhost 127.0.0.1");

let mainWindow: BrowserWindow | null = null;
let watchWindow: BrowserWindow | null = null;
let watchPollTimer: NodeJS.Timeout | null = null;
let watchPollInFlight = false;
let watchLoadToken = 0;
let watchActiveVideoId: string | null = null;
let watchTargetVolume = 1;
let watchHasStarted = false;
let watchLastState: "playing" | "paused" | "ended" | "error" | null = null;
let watchLoadStartedAt = 0;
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

  const cleanChromeUserAgent = app.userAgentFallback
    .replace(/\s+Electron\/[^\s]+/gi, "")
    .replace(/\s+pop-studio\/[^\s]+/gi, "")
    .trim();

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

  win.on("closed", () => {
    stopWatchPlayer(true);
    mainWindow = null;
  });

  mainWindow = win;
  await win.loadURL(serverUrl);
}

function getCleanChromeUa(): string {
  return app.userAgentFallback
    .replace(/\s+Electron\/[^\s]+/gi, "")
    .replace(/\s+pop-studio\/[^\s]+/gi, "")
    .trim();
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

function stopWatchPlayer(destroyWindow = false): void {
  watchLoadToken += 1;
  watchActiveVideoId = null;
  watchHasStarted = false;
  watchLastState = null;
  watchPollInFlight = false;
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
          true,
        )
        .catch(() => {});
      void watchWindow.loadURL("about:blank").catch(() => {});
    }
  }
}

async function ensureWatchWindow(): Promise<BrowserWindow> {
  if (watchWindow && !watchWindow.isDestroyed()) {
    return watchWindow;
  }
  const cleanUa = getCleanChromeUa();
  const win = new BrowserWindow({
    width: 640,
    height: 360,
    show: false,
    skipTaskbar: true,
    autoHideMenuBar: true,
    webPreferences: {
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
  if (errEl && /unavailable|removed|private|sign in/i.test(errEl.textContent || "")) {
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
  stopWatchPlayer(false);
  const myToken = watchLoadToken;
  watchActiveVideoId = videoId;
  watchTargetVolume = Math.max(0, Math.min(1, volume));
  watchHasStarted = false;
  watchLastState = null;
  watchLoadStartedAt = Date.now();

  try {
    const win = await ensureWatchWindow();
    if (myToken !== watchLoadToken || win.isDestroyed()) return false;
    void win.loadURL(`https://www.youtube.com/watch?v=${videoId}&autoplay=1`);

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
        stopWatchPlayer(false);
        return;
      }

      watchPollInFlight = true;
      void watchWindow.webContents
        .executeJavaScript(WATCH_CONTROL_SCRIPT, true)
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
              stopWatchPlayer(false);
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
              stopWatchPlayer(false);
              return;
            }
            if (status === "paused" || status === "playing") {
              const cur = Number(res?.currentTime ?? 0);
              const dur = Number(res?.duration ?? 0);
              if (!watchHasStarted && status === "paused") {
                await watchWindow.webContents
                  .executeJavaScript(
                    `(() => { const v = document.querySelector('video'); if (v) { v.muted = false; v.volume = ${watchTargetVolume}; void v.play().catch(() => {}); } })();`,
                    true,
                  )
                  .catch(() => {});
                return;
              }
              if (status === "playing") {
                if (!watchHasStarted) {
                  watchHasStarted = true;
                  await watchWindow.webContents
                    .executeJavaScript(
                      `(() => { const v = document.querySelector('video'); if (v) { v.muted = false; v.volume = ${watchTargetVolume}; } })();`,
                      true,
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
    }, 250);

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
          `(() => { const v = document.querySelector('video'); if (v) { v.muted = false; v.volume = ${watchTargetVolume}; void v.play().catch(() => {}); } })();`,
          true,
        )
        .catch(() => {});
    });

    ipcMain.handle("pop-studio:watch-pause", async () => {
      if (!watchWindow || watchWindow.isDestroyed()) return;
      await watchWindow.webContents
        .executeJavaScript(
          `(() => { const v = document.querySelector('video'); if (v) v.pause(); })();`,
          true,
        )
        .catch(() => {});
    });

    ipcMain.handle("pop-studio:watch-stop", async () => {
      stopWatchPlayer(false);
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
            true,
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
        await watchWindow.webContents
          .executeJavaScript(
            `(() => { const v = document.querySelector('video'); if (v) { v.muted = false; v.volume = ${vol}; } })();`,
            true,
          )
          .catch(() => {});
      },
    );

    await createDesktopWindow(userDataDir);

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createDesktopWindow(userDataDir);
      }
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("before-quit", () => {
    stopWatchPlayer(true);
    if (serverHandle) {
      const handle = serverHandle;
      serverHandle = null;
      void handle.close();
    }
  });
}
