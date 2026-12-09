import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  Activity, ArrowRight, Bell, BookOpen, BriefcaseBusiness, Compass,
  HandHeart, MapPin, Menu, MessageCircle, Radio, ShieldCheck,
  ShoppingBag, Users, Wrench, X, LogOut, LockKeyhole, Mail, UserRound
} from "lucide-react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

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

type AuthMode = "login" | "signup" | "reset";

export default function App() {
  const [showIntro, setShowIntro] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [session, setSession] = useState<any>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setShowIntro(false), 1800);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    let active = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError("Impossible de récupérer la session. Reconnectez-vous.");
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (authMode === "signup") {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: displayName.trim() },
            emailRedirectTo: window.location.origin
          }
        });
        if (authError) throw authError;
        if (data.session) setNotice("Compte créé. Votre session est ouverte.");
        else setNotice("Compte créé. Consultez votre boîte e-mail et confirmez votre adresse avant de vous connecter.");
      } else if (authMode === "reset") {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin
        });
        if (authError) throw authError;
        setNotice("Si cette adresse correspond à un compte, un e-mail de réinitialisation vient d'être envoyé.");
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        });
        if (authError) throw authError;
        setNotice("Connexion réussie.");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Une erreur est survenue.";
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    if (!supabase) return;
    setError("");
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError("La déconnexion a échoué. Réessayez.");
  }

  if (showIntro || !authReady) {
    return (
      <main className="intro-screen">
        <p className="intro-kicker">DE BOUAKÉ À TOUTE L’AFRIQUE</p>
        <img className="intro-logo" src="/assets/splash/kouma-logo.gif" alt="KOUMA" />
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

  if (!session) {
    const title = authMode === "signup" ? "Créer votre compte" : authMode === "reset" ? "Réinitialiser le mot de passe" : "Se connecter";
    return (
      <main className="auth-screen">
        <section className="auth-card">
          <a className="auth-brand" href="/" aria-label="KOUMA"><Radio size={25} /><span>KOUMA</span></a>
          <span className="eyebrow">LA PAROLE QUI CIRCULE</span>
          <h1>{title}</h1>
          <p className="auth-intro">Accédez à votre espace communautaire de Bouaké et des environs.</p>
          {!isSupabaseConfigured && <div className="auth-message error">La connexion au service de comptes n'est pas configurée. Réessayez plus tard.</div>}
          <form className="auth-form" onSubmit={handleAuth}>
            {authMode === "signup" && (
              <label>Nom affiché
                <span className="auth-input"><UserRound size={17} /><input value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Votre nom" minLength={1} maxLength={80} required /></span>
              </label>
            )}
            <label>Adresse e-mail
              <span className="auth-input"><Mail size={17} /><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="vous@exemple.com" autoComplete="email" required /></span>
            </label>
            {authMode !== "reset" && <label>Mot de passe
              <span className="auth-input"><LockKeyhole size={17} /><input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="8 caractères minimum" minLength={8} autoComplete={authMode === "signup" ? "new-password" : "current-password"} required /></span>
            </label>}
            {error && <p className="auth-message error" role="alert">{error}</p>}
            {notice && <p className="auth-message success" role="status">{notice}</p>}
            <button className="auth-submit" type="submit" disabled={busy || !isSupabaseConfigured}>{busy ? "Veuillez patienter…" : authMode === "signup" ? "Créer mon compte" : authMode === "reset" ? "Envoyer le lien" : "Se connecter"} <ArrowRight size={17} /></button>
          </form>
          <div className="auth-links">
            {authMode === "login" && <button type="button" onClick={() => { setAuthMode("reset"); setError(""); setNotice(""); }}>Mot de passe oublié ?</button>}
            {authMode !== "login" && <button type="button" onClick={() => { setAuthMode("login"); setError(""); setNotice(""); }}>Retour à la connexion</button>}
            {authMode === "login" && <p>Pas encore de compte ? <button type="button" onClick={() => { setAuthMode("signup"); setError(""); setNotice(""); }}>Créer un compte</button></p>}
            {authMode === "signup" && <p>Vous avez déjà un compte ? <button type="button" onClick={() => { setAuthMode("login"); setError(""); setNotice(""); }}>Se connecter</button></p>}
          </div>
          <p className="auth-footnote">Votre compte est personnel. Ne partagez jamais votre mot de passe.</p>
        </section>
        <footer className="auth-footer">KOUMA · Bouaké, Côte d’Ivoire · XpointFusion.org</footer>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#accueil" aria-label="KOUMA accueil"><span className="brand-symbol"><Radio size={22} /></span><span>KOUMA</span></a>
        <div className="city-label"><MapPin size={15} /> BOUAKÉ <span>·</span> VOTRE VILLE, VOTRE RÉSEAU</div>
        <div className="account-actions"><span className="account-email">{session.user.email}</span><button className="signout-button" onClick={handleSignOut} aria-label="Se déconnecter" title="Se déconnecter"><LogOut size={18} /></button></div>
        <button className="menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label="Ouvrir le menu">{menuOpen ? <X size={21} /> : <Menu size={21} />}</button>
      </header>
      <div className={`layout ${menuOpen ? "menu-open" : ""}`}>
        <aside className="sidebar">
          <p className="side-caption">VOTRE ESPACE</p>
          <a className="side-link active" href="#accueil"><Activity size={18} /> Vue d’ensemble</a>
          <a className="side-link" href="#modules"><Compass size={18} /> Découvrir KOUMA</a>
          <div className="sidebar-note"><span className="note-dot" /><div><strong>Écosystème en construction</strong><small>Les services seront activés après leurs tests réels.</small></div></div>
        </aside>
        <main className="content" id="accueil">
          <section className="hero">
            <div className="hero-copy"><span className="eyebrow">LA PAROLE QUI CIRCULE</span><h1>Votre ville.<br /><em>Votre réseau.</em></h1><p>KOUMA rapproche les habitants, les professionnels et les initiatives locales. Même lorsque la connexion Internet devient indisponible, notre objectif reste de maintenir le lien.</p><a className="hero-link" href="#modules">Explorer les services <ArrowRight size={17} /></a></div>
            <div className="hero-visual" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="hero-core"><Radio size={48} /></div><span className="orbit-node node-one" /><span className="orbit-node node-two" /><span className="orbit-node node-three" /><span className="visual-label">MESH READY · ARCHITECTURE EN COURS</span></div>
          </section>
          <section className="section-head" id="modules"><div><span className="eyebrow">ÉCOSYSTÈME KOUMA</span><h2>Des solutions utiles au quotidien</h2><p>Les fondations serveur existent pour plusieurs services. Leur interface et leurs tests terrain restent à réaliser.</p></div><span className="section-count">12 ESPACES</span></section>
          <section className="module-grid">{modules.map(module => { const Icon = module.icon; return <article className="module-card" key={module.name}><div className="module-icon"><Icon size={21} /></div><div className="module-body"><h3>{module.name}</h3><p>{module.description}</p></div><span className="module-status">{module.status}</span></article>; })}</section>
          {error && <p className="auth-message error">{error}</p>}
          <footer className="app-footer"><span>KOUMA · La parole qui circule.</span><span>Un projet XpointFusion · Bouaké, Côte d’Ivoire</span></footer>
        </main>
      </div>
    </div>
  );
}
