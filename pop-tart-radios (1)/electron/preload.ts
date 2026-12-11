import { contextBridge, ipcRenderer } from "electron";

export interface DesktopWatchEvent {
  videoId: string;
  state: "playing" | "paused" | "ended" | "error";
  currentTime: number;
  duration: number;
}

contextBridge.exposeInMainWorld("popStudioDesktop", {
  isDesktop: true,
  platform: process.platform,
  openConfigFolder: (): Promise<string> =>
    ipcRenderer.invoke("pop-studio:open-config-folder"),
  setFullScreen: (enabled: boolean): Promise<boolean> =>
    ipcRenderer.invoke("pop-studio:set-fullscreen", { enabled: Boolean(enabled) }),
  watchPlayer: {
    loadAndPlay: (videoId: string, volume: number): Promise<boolean> =>
      ipcRenderer.invoke("pop-studio:watch-load", { videoId, volume }),
    play: (): Promise<void> => ipcRenderer.invoke("pop-studio:watch-play"),
    pause: (): Promise<void> => ipcRenderer.invoke("pop-studio:watch-pause"),
    stop: (): Promise<void> => ipcRenderer.invoke("pop-studio:watch-stop"),
    seekTo: (seconds: number): Promise<void> =>
      ipcRenderer.invoke("pop-studio:watch-seek", { seconds }),
    setVolume: (volume: number): Promise<void> =>
      ipcRenderer.invoke("pop-studio:watch-volume", { volume }),
    onEvent: (listener: (event: DesktopWatchEvent) => void): (() => void) => {
      const handler = (
        _ipcEvent: Electron.IpcRendererEvent,
        payload: DesktopWatchEvent,
      ) => {
        if (payload && typeof payload === "object") {
          listener(payload);
        }
      };
      ipcRenderer.on("pop-studio:watch-event", handler);
      return () => {
        ipcRenderer.removeListener("pop-studio:watch-event", handler);
      };
    },
  },
  miniPlayer: {
    open: (): Promise<boolean> => ipcRenderer.invoke("pop-studio:mini-open"),
    close: (focusMain?: boolean): Promise<void> =>
      ipcRenderer.invoke("pop-studio:mini-close", { focusMain: Boolean(focusMain) }),
    sendState: (state: unknown): void => {
      ipcRenderer.send("pop-studio:mini-state", state);
    },
    onState: (listener: (state: unknown) => void): (() => void) => {
      const handler = (_ipcEvent: Electron.IpcRendererEvent, state: unknown) => {
        if (state && typeof state === "object") {
          listener(state);
        }
      };
      ipcRenderer.on("pop-studio:mini-state", handler);
      return () => {
        ipcRenderer.removeListener("pop-studio:mini-state", handler);
      };
    },
    sendAction: (action: string): void => {
      ipcRenderer.send("pop-studio:mini-action", action);
    },
    onAction: (listener: (action: string) => void): (() => void) => {
      const handler = (_ipcEvent: Electron.IpcRendererEvent, action: unknown) => {
        if (typeof action === "string") {
          listener(action);
        }
      };
      ipcRenderer.on("pop-studio:mini-action", handler);
      return () => {
        ipcRenderer.removeListener("pop-studio:mini-action", handler);
      };
    },
    onClosed: (listener: () => void): (() => void) => {
      const handler = () => {
        listener();
      };
      ipcRenderer.on("pop-studio:mini-closed", handler);
      return () => {
        ipcRenderer.removeListener("pop-studio:mini-closed", handler);
      };
    },
  },
});
