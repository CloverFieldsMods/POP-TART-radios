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
});
