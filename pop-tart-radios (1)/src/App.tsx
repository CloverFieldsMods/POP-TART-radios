import { useEffect, useState } from "react";
import MiniBroadcastPlayer from "./components/MiniBroadcastPlayer";
import PopStudio from "./components/PopStudio";
import type {
  MiniBroadcastAction,
  MiniBroadcastState,
  PopStudioDesktopBridge,
} from "./types";

function MiniWindowHost() {
  const [miniState, setMiniState] = useState<MiniBroadcastState | null>(null);

  useEffect(() => {
    const bridge = (
      window as Window & { popStudioDesktop?: PopStudioDesktopBridge }
    ).popStudioDesktop?.miniPlayer;
    if (!bridge) return;
    return bridge.onState((nextState) => {
      setMiniState(nextState);
    });
  }, []);

  const handleAction = (action: MiniBroadcastAction) => {
    const bridge = (
      window as Window & { popStudioDesktop?: PopStudioDesktopBridge }
    ).popStudioDesktop?.miniPlayer;
    bridge?.sendAction(action);
  };

  return (
    <MiniBroadcastPlayer
      state={miniState}
      onAction={handleAction}
      variant="window"
    />
  );
}

export default function App() {
  const isMiniMode =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("mini") === "1";

  if (isMiniMode) {
    return <MiniWindowHost />;
  }

  return <PopStudio />;
}

