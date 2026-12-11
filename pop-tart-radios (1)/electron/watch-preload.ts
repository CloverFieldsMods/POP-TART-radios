import { webFrame } from "electron";

// Prevent YouTube's watch page from pausing or throttling playback in a hidden window
void webFrame
  .executeJavaScript(
    `(() => {
      try {
        Object.defineProperty(document, "hidden", {
          configurable: true,
          get: () => false,
        });
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => "visible",
        });
        document.hasFocus = () => true;
        const stopVis = (e) => {
          e.stopImmediatePropagation();
        };
        document.addEventListener("visibilitychange", stopVis, true);
        window.addEventListener("visibilitychange", stopVis, true);
      } catch {}

      const injectTrimCss = () => {
        try {
          if (document.getElementById("pop-studio-watch-trim")) return;
          const style = document.createElement("style");
          style.id = "pop-studio-watch-trim";
          style.textContent = \`
            #secondary, #comments, #related, #chat,
            ytd-watch-next-secondary-results-renderer,
            ytd-comments, ytd-merch-shelf-renderer,
            ytd-live-chat-frame {
              display: none !important;
            }
          \`;
          (document.head || document.documentElement)?.appendChild(style);
        } catch {}
      };
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", injectTrimCss, { once: true });
      } else {
        injectTrimCss();
      }
    })();`,
    false,
  )
  .catch(() => {});
