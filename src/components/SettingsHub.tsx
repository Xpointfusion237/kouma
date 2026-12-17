import { useEffect, useState } from "react";
import {
  UserRound, ShieldCheck, Bell, Palette, Accessibility, Database,
  Smartphone, ChevronRight, Check, Monitor, Moon, Eye, LockKeyhole,
  Info
} from "lucide-react";

type SettingsSection = "account" | "privacy" | "notifications" | "appearance" | "accessibility" | "data" | "security" | "devices";

type Props = {
  accountLabel: string;
  isDiscoverable: boolean;
  onEditProfile: () => void;
  onOpenNotifications: () => void;
  onOpenSecurity: () => void;
};

function getCurrentDeviceLabel() {
  if (typeof navigator === "undefined") return "Appareil actuel";
  const ua = navigator.userAgent;
  const platform = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Macintosh|Mac OS/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "Appareil";
  const browser = /Edg\//i.test(ua) ? "Microsoft Edge" : /OPR\//i.test(ua) ? "Opera" : /Chrome\//i.test(ua) ? "Google Chrome" : /Firefox\//i.test(ua) ? "Firefox" : /Safari\//i.test(ua) ? "Safari" : "Navigateur";
  return platform + " · " + browser;
}

const sections: { id: SettingsSection; label: string; description: string; icon: typeof UserRound }[] = [
  { id: "account", label: "Compte", description: "Profil et informations personnelles", icon: UserRound },
  { id: "privacy", label: "Confidentialité", description: "Visibilité et présence sur KOUMA", icon: Eye },
  { id: "notifications", label: "Notifications", description: "Alertes et activité", icon: Bell },
  { id: "appearance", label: "Apparence", description: "Affichage de l’application", icon: Palette },
  { id: "accessibility", label: "Accessibilité", description: "Confort de lecture et mouvements", icon: Accessibility },
  { id: "data", label: "Données et stockage", description: "Utilisation et gestion des données", icon: Database },
  { id: "security", label: "Confiance & sécurité", description: "Signalements et protection de la communauté", icon: ShieldCheck },
  { id: "devices", label: "Appareils connectés", description: "Sessions et appareils", icon: Smartphone }
];

export default function SettingsHub({ accountLabel, isDiscoverable, onEditProfile, onOpenNotifications, onOpenSecurity }: Props) {
  const [active, setActive] = useState<SettingsSection>("account");
  const [darkMode, setDarkMode] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [compactView, setCompactView] = useState(false);
  const [textScale, setTextScale] = useState<"normal" | "large" | "xlarge">("normal");
  const [highContrast, setHighContrast] = useState(false);
  const currentDeviceLabel = getCurrentDeviceLabel();

  useEffect(() => {
    try {
      const dark = localStorage.getItem("kouma-pref-dark") === "true";
      const reduced = localStorage.getItem("kouma-pref-reduced-motion") === "true";
      const compact = localStorage.getItem("kouma-pref-compact") === "true";
      const scale = localStorage.getItem("kouma-pref-text-size");
      const contrast = localStorage.getItem("kouma-pref-high-contrast") === "true";
      setDarkMode(dark);
      setReducedMotion(reduced);
      setCompactView(compact);
      setTextScale(scale === "large" || scale === "xlarge" ? scale : "normal");
      setHighContrast(contrast);
      document.documentElement.dataset.koumaTheme = dark ? "dark" : "light";
      document.documentElement.classList.toggle("kouma-reduced-motion", reduced);
      document.documentElement.classList.toggle("kouma-compact", compact);
      document.documentElement.dataset.koumaTextSize = scale === "large" || scale === "xlarge" ? scale : "normal";
      document.documentElement.classList.toggle("kouma-high-contrast", contrast);
    } catch { /* Les préférences restent simplement locales si le stockage est indisponible. */ }
  }, []);

  function savePreference(key: string, value: boolean | string) {
    try { localStorage.setItem(key, String(value)); } catch { /* Stockage local indisponible. */ }
  }

  const current = sections.find(section => section.id === active) || sections[0];
  const CurrentIcon = current.icon;

  return <section className="settings-center" aria-label="Centre des paramètres KOUMA">
    <header className="settings-center-header">
      <div><span className="eyebrow">CENTRE DE CONTRÔLE</span><h2>Paramètres</h2><p>Gérez votre compte, votre confidentialité et votre expérience sur KOUMA.</p></div>
      <div className="settings-account-chip"><span className="settings-account-avatar"><UserRound size={19}/></span><span><small>Connecté en tant que</small><strong>{accountLabel}</strong></span></div>
    </header>
    <div className="settings-center-layout">
      <nav className="settings-sidebar" aria-label="Catégories des paramètres">
        {sections.map(section => {
          const Icon = section.icon;
          return <button key={section.id} type="button" className={active === section.id ? "settings-nav-item active" : "settings-nav-item"} onClick={() => setActive(section.id)} aria-current={active === section.id ? "page" : undefined}>
            <Icon size={18}/><span><strong>{section.label}</strong><small>{section.description}</small></span><ChevronRight size={15}/>
          </button>;
        })}
      </nav>
      <div className="settings-detail" key={active}>
        <div className="settings-detail-heading"><span className="settings-detail-icon"><CurrentIcon size={22}/></span><div><h3>{current.label}</h3><p>{current.description}</p></div></div>

        {active === "account" && <div className="settings-option-list">
          <button className="settings-option" type="button" onClick={onEditProfile}><span><strong>Informations du profil</strong><small>Nom, identifiant, photo, biographie, ville et site web.</small></span><ChevronRight size={18}/></button>
          <div className="settings-info-row"><span>Identifiant de connexion</span><strong>{accountLabel}</strong></div>
          <div className="settings-info-row"><span>État du compte</span><strong className="settings-state-ok"><Check size={14}/> Session active</strong></div>
        </div>}

        {active === "privacy" && <div className="settings-option-list">
          <div className="settings-status-card"><span className="settings-status-symbol"><Eye size={19}/></span><div><strong>Visibilité dans l’annuaire</strong><p>{isDiscoverable ? "Votre profil peut être découvert par les autres membres." : "Votre profil n’est pas proposé dans l’annuaire."}</p></div><span className="settings-status-pill">{isDiscoverable ? "Visible" : "Masqué"}</span></div>
          <button className="settings-option" type="button" onClick={onEditProfile}><span><strong>Modifier la visibilité et le profil</strong><small>Le réglage de découverte se trouve dans les informations du profil.</small></span><ChevronRight size={18}/></button>
          <div className="settings-honest-note"><Info size={16}/> Les contrôles avancés des messages, du statut en ligne et du partage de données ne sont pas encore disponibles.</div>
        </div>}

        {active === "notifications" && <div className="settings-option-list">
          <button className="settings-option" type="button" onClick={onOpenNotifications}><span><strong>Ouvrir le centre de notifications</strong><small>Consulter les alertes reçues et votre activité.</small></span><ChevronRight size={18}/></button>
          <div className="settings-honest-note"><Info size={16}/> Dans le centre de notifications, vous pouvez activer ou suspendre les alertes, choisir les catégories reçues et programmer une pause temporaire. Ces réglages sont enregistrés sur votre compte.</div>
        </div>}

        {active === "appearance" && <div className="settings-option-list">
          <div className="settings-toggle-row"><span className="settings-toggle-icon"><Moon size={18}/></span><span><strong>Mode sombre</strong><small>Préférence enregistrée sur cet appareil.</small></span><button type="button" role="switch" aria-checked={darkMode} className={darkMode ? "settings-switch on" : "settings-switch"} onClick={() => { const next = !darkMode; setDarkMode(next); savePreference("kouma-pref-dark", next); document.documentElement.dataset.koumaTheme = next ? "dark" : "light"; }}><span/></button></div>
          <div className="settings-toggle-row"><span className="settings-toggle-icon"><Monitor size={18}/></span><span><strong>Affichage compact</strong><small>Réduit l’espacement de certaines zones compatibles.</small></span><button type="button" role="switch" aria-checked={compactView} className={compactView ? "settings-switch on" : "settings-switch"} onClick={() => { const next = !compactView; setCompactView(next); savePreference("kouma-pref-compact", next); document.documentElement.classList.toggle("kouma-compact", next); }}><span/></button></div>
          <p className="settings-local-note">Ces préférences sont stockées dans le navigateur de cet appareil. Elles ne sont pas encore synchronisées entre vos appareils.</p>
        </div>}

        {active === "accessibility" && <div className="settings-option-list">
          <div className="settings-toggle-row"><span className="settings-toggle-icon"><Accessibility size={18}/></span><span><strong>Réduire les animations</strong><small>Limite les mouvements décoratifs compatibles.</small></span><button type="button" role="switch" aria-checked={reducedMotion} className={reducedMotion ? "settings-switch on" : "settings-switch"} onClick={() => { const next = !reducedMotion; setReducedMotion(next); savePreference("kouma-pref-reduced-motion", next); document.documentElement.classList.toggle("kouma-reduced-motion", next); }}><span/></button></div>
          <div className="settings-accessibility-control">
            <div><strong>Taille du texte</strong><small>Adaptez la lecture à votre confort.</small></div>
            <div className="settings-text-size-options" role="group" aria-label="Taille du texte">
              {(["normal", "large", "xlarge"] as const).map((size) => <button key={size} type="button" aria-pressed={textScale === size} className={textScale === size ? "active" : ""} onClick={() => { setTextScale(size); savePreference("kouma-pref-text-size", size); document.documentElement.dataset.koumaTextSize = size; }}>{size === "normal" ? "Standard" : size === "large" ? "Grand" : "Très grand"}</button>)}
            </div>
          </div>
          <div className="settings-toggle-row"><span className="settings-toggle-icon"><Eye size={18}/></span><span><strong>Contraste renforcé</strong><small>Renforce les contours et la lisibilité des éléments interactifs.</small></span><button type="button" role="switch" aria-checked={highContrast} className={highContrast ? "settings-switch on" : "settings-switch"} onClick={() => { const next = !highContrast; setHighContrast(next); savePreference("kouma-pref-high-contrast", next); document.documentElement.classList.toggle("kouma-high-contrast", next); }}><span/></button></div>
        </div>}

        {active === "data" && <div className="settings-option-list">
          <div className="settings-status-card"><span className="settings-status-symbol"><Database size={19}/></span><div><strong>Gestion des données personnelles</strong><p>Les outils de téléchargement d’archive et de suppression complète ne sont pas encore reliés.</p></div><span className="settings-status-pill pending">À venir</span></div>
          <div className="settings-honest-note"><Info size={16}/> Aucun bouton d’export ou de suppression fictif : ces actions seront proposées lorsqu’elles seront sécurisées et opérationnelles.</div>
        </div>}

        {active === "security" && <div className="settings-option-list">
          <button className="settings-option" type="button" onClick={onOpenSecurity}><span><strong>Ouvrir l’espace Confiance & sécurité</strong><small>Consulter les outils de signalement et les dossiers accessibles.</small></span><ChevronRight size={18}/></button>
          <div className="settings-honest-note"><LockKeyhole size={16}/> La protection du compte (authentification à deux facteurs, liste des sessions et déconnexion à distance) reste à intégrer. Cet espace concerne actuellement les signalements et la sécurité de la communauté.</div>
        </div>}

        {active === "devices" && <div className="settings-option-list">
          <div className="settings-status-card"><span className="settings-status-symbol"><Smartphone size={19}/></span><div><strong>Appareil utilisé actuellement</strong><p>{currentDeviceLabel}</p></div><span className="settings-status-pill">Actif</span></div>
          <div className="settings-honest-note"><Info size={16}/> La liste des autres appareils, leur localisation approximative et la déconnexion à distance ne sont pas encore disponibles.</div>
        </div>}
      </div>
    </div>
  </section>;
}
