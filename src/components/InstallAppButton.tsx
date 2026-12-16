import { useEffect, useState } from "react";
import { Download, Share2, Smartphone, X } from "lucide-react";
import "./InstallAppButton.css";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export default function InstallAppButton() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setInstalled(standalone);
    setIsIOS(/iphone|ipad|ipod/i.test(navigator.userAgent));

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setShowHelp(false);
      setInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function handleInstall() {
    if (!installPrompt) {
      setShowHelp((current) => !current);
      return;
    }

    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setShowHelp(false);
    setInstallPrompt(null);
  }

  if (installed) return null;

  return (
    <div className="kouma-install-widget">
      {showHelp && (
        <section className="kouma-install-help" role="dialog" aria-label="Comment installer KOUMA">
          <button className="kouma-install-close" type="button" onClick={() => setShowHelp(false)} aria-label="Fermer">
            <X size={17} />
          </button>
          <div className="kouma-install-help-icon"><Smartphone size={21} /></div>
          <strong>Installer KOUMA sur votre appareil</strong>
          {isIOS ? (
            <p>Dans Safari, touchez <Share2 size={14} /> <b>Partager</b>, puis <b>Sur l’écran d’accueil</b> et confirmez.</p>
          ) : (
            <p>Ouvrez le menu de votre navigateur (⋮ ou ⋯), puis choisissez <b>Installer l’application</b> ou <b>Ajouter à l’écran d’accueil</b>.</p>
          )}
          <small>KOUMA s’ouvrira ensuite comme une application. Une connexion Internet reste nécessaire pour les fonctions en ligne.</small>
        </section>
      )}
      <button
        className="kouma-install-floating"
        type="button"
        onClick={() => void handleInstall()}
        aria-expanded={showHelp}
        aria-label="Installer l’application KOUMA"
      >
        <Download size={18} strokeWidth={2.4} />
        <span>Installer KOUMA</span>
      </button>
    </div>
  );
}
