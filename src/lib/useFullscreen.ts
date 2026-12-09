import { useCallback, useEffect, useState } from "react";

type FsElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

/** Track fullscreen state and toggle it for an element (default: the app). */
export function useFullscreen() {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggle = useCallback(async (target?: Element | null) => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      const el = (target ?? document.documentElement) as FsElement;
      if (typeof el.requestFullscreen === "function") await el.requestFullscreen();
      else el.webkitRequestFullscreen?.();
    } catch {
      // fullscreen requires a user gesture and may be unavailable (e.g. iframe)
    }
  }, []);

  return { isFullscreen, toggle };
}
