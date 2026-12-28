"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import styles from "./pwa-install.module.css";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export default function PwaInstall() {
  const path = usePathname();
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [manual, setManual] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const checkStandalone = () => setInstalled(standalone.matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true);
    checkStandalone();
    standalone.addEventListener?.("change", checkStandalone);
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallEvent);
      setDismissed(false);
    };
    const onInstalled = () => { setPrompt(null); setInstalled(true); setShowHelp(false); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    setManual(ios);
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Installation and notification registration remain optional.
      });
    }
    return () => {
      standalone.removeEventListener?.("change", checkStandalone);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || dismissed || (!prompt && !manual && !showHelp) ||
    (path !== "/sign-in" && path !== "/settings" && path !== "/install")) return null;

  const install = async () => {
    if (!prompt) { setShowHelp(true); return; }
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      setDismissed(choice.outcome === "dismissed");
    } catch {
      setShowHelp(true);
    } finally {
      setPrompt(null);
    }
  };

  return (
    <aside className={styles.install} aria-label="Install Chat73">
      <div className={styles.actions}>
        <button type="button" onClick={install} className={styles.primary}>
          Install Chat73
        </button>
        <button type="button" aria-label="Dismiss install suggestion" className={styles.close}
          onClick={() => { setDismissed(true); setShowHelp(false); }}>×</button>
      </div>
      {showHelp && <p role="status" className={styles.help}>
        Open your browser’s Share menu and choose Add to Home Screen or Install app, if available.
      </p>}
    </aside>
  );
}
