import { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  Compass,
  HandHeart,
  MapPin,
  Menu,
  MessageCircle,
  Radio,
  ShieldCheck,
  ShoppingBag,
  Users,
  Wrench,
  X
} from "lucide-react";

const modules = [
  { name: "Messages", description: "Échanges privés et conversations de groupe", icon: MessageCircle, status: "En préparation" },
  { name: "Mesh communautaire", description: "Relais de proximité et synchronisation hors connexion", icon: Radio, status: "Développement natif requis" },
  { name: "Services de proximité", description: "Trouver un professionnel ou proposer son savoir-faire", icon: Wrench, status: "Fondation prête" },
  { name: "Entraide", description: "Demandes et propositions d'aide non monétaire", icon: HandHeart, status: "Fondation prête" },
  { name: "Alertes communautaires", description: "Signaler un danger, un accident ou une route bloquée", icon: Bell, status: "Fondation prête" },
  { name: "Mobilité", description: "Partager l'état des routes et les disponibilités de transport", icon: Compass, status: "Fondation prête" },
  { name: "Marché de quartier", description: "Commerces, produits et prix locaux", icon: ShoppingBag, status: "Fondation prête" },
  { name: "Opportunités", description: "Emplois, stages, formations et missions", icon: BriefcaseBusiness, status: "Fondation prête" },
  { name: "Savoirs pratiques", description: "Guides, tutoriels et réponses utiles", icon: BookOpen, status: "Fondation prête" },
  { name: "Communauté", description: "Un espace local pour les habitants et initiatives", icon: Users, status: "En préparation" },
  { name: "Confiance & sécurité", description: "Signalements, modération et vérification", icon: ShieldCheck, status: "Fondation prête" },
  { name: "Autour de vous", description: "Découvrir les ressources proches sur une carte", icon: MapPin, status: "En préparation" }
];

export default function App() {
  const [showIntro, setShowIntro] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowIntro(false), 2600);
    return () => window.clearTimeout(timer);
  }, []);

  if (showIntro) {
    return (
      <main className="intro-screen">
        <p className="intro-kicker">DE BOUAKÉ À TOUTE L’AFRIQUE</p>
        <div className="intro-mark"><Radio size={54} strokeWidth={1.4} /></div>
        <h1>KOUMA</h1>
        <p className="intro-slogan">La parole qui circule.</p>
        <div className="network-line">MESH <span>•</span> 2G <span>•</span> 3G <span>•</span> 4G <span>•</span> 5G</div>
        <p className="intro-caption">Connecter les personnes, même sans Internet.</p>
        <div className="intro-loader"><span /></div>
        <p className="intro-init">Initialisation de KOUMA…</p>
        <footer>XpointFusion.org</footer>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#accueil" aria-label="KOUMA accueil">
          <span className="brand-symbol"><Radio size={22} /></span>
          <span>KOUMA</span>
        </a>
        <div className="city-label"><MapPin size={15} /> BOUAKÉ <span>·</span> VOTRE VILLE, VOTRE RÉSEAU</div>
        <button className="menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label="Ouvrir le menu">
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
      </header>

      <div className={`layout ${menuOpen ? "menu-open" : ""}`}>
        <aside className="sidebar">
          <p className="side-caption">VOTRE ESPACE</p>
          <a className="side-link active" href="#accueil"><Activity size={18} /> Vue d’ensemble</a>
          <a className="side-link" href="#modules"><Compass size={18} /> Découvrir KOUMA</a>
          <div className="sidebar-note">
            <span className="note-dot" />
            <div><strong>Écosystème en construction</strong><small>Les services seront activés après leurs tests réels.</small></div>
          </div>
        </aside>

        <main className="content" id="accueil">
          <section className="hero">
            <div className="hero-copy">
              <span className="eyebrow">LA PAROLE QUI CIRCULE</span>
              <h1>Votre ville.<br /><em>Votre réseau.</em></h1>
              <p>KOUMA rapproche les habitants, les professionnels et les initiatives locales. Même lorsque la connexion Internet devient indisponible, notre objectif reste de maintenir le lien.</p>
              <a className="hero-link" href="#modules">Explorer les services <ArrowRight size={17} /></a>
            </div>
            <div className="hero-visual" aria-hidden="true">
              <div className="orbit orbit-one" /><div className="orbit orbit-two" />
              <div className="hero-core"><Radio size={48} /></div>
              <span className="orbit-node node-one" /><span className="orbit-node node-two" /><span className="orbit-node node-three" />
              <span className="visual-label">MESH READY · ARCHITECTURE EN COURS</span>
            </div>
          </section>

          <section className="section-head" id="modules">
            <div><span className="eyebrow">ÉCOSYSTÈME KOUMA</span><h2>Des solutions utiles au quotidien</h2><p>Les fondations serveur existent pour plusieurs services. Leur interface et leurs tests terrain restent à réaliser.</p></div>
            <span className="section-count">12 ESPACES</span>
          </section>

          <section className="module-grid">
            {modules.map((module) => {
              const Icon = module.icon;
              return (
                <article className="module-card" key={module.name}>
                  <div className="module-icon"><Icon size={21} /></div>
                  <div className="module-body"><h3>{module.name}</h3><p>{module.description}</p></div>
                  <span className="module-status">{module.status}</span>
                </article>
              );
            })}
          </section>

          <footer className="app-footer"><span>KOUMA · La parole qui circule.</span><span>Un projet XpointFusion · Bouaké, Côte d’Ivoire</span></footer>
        </main>
      </div>
    </div>
  );
}
