import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  Activity, ArrowRight, Bell, BookOpen, BriefcaseBusiness, Compass,
  HandHeart, MapPin, Menu, MessageCircle, Radio, ShieldCheck, CalendarDays,
  ShoppingBag, Users, Wrench, X, LogOut, LockKeyhole, Mail, Phone, UserRound, Save, AtSign, Search
} from "lucide-react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import NeighborhoodAdmin from "./components/NeighborhoodAdmin";
import NeighborhoodPreference from "./components/NeighborhoodPreference";
import ServiceHub from "./components/ServiceHub";
import NeighborhoodMarket from "./components/NeighborhoodMarket";
import CommunityAlerts from "./components/CommunityAlerts";
import CommunityMobility from "./components/CommunityMobility";
import SolidarityHub from "./components/SolidarityHub";
import OpportunitiesHub from "./components/OpportunitiesHub";
import AroundYou from "./components/AroundYou";
import CommunityBoard from "./components/CommunityBoard";
import KnowledgeHub from "./components/KnowledgeHub";
import TrustSafetyHub from "./components/TrustSafetyHub";
import NotificationsHub from "./components/NotificationsHub";
import TrendingNow from "./components/TrendingNow";
import CommunityComposer from "./components/CommunityComposer";
import MemberDirectory from "./components/MemberDirectory";
import { getNativeMeshDiscoveryState, onNativeMeshPeer, startNativeMeshDiscovery, stopNativeMeshDiscovery } from "./lib/nativeMesh";



type AuthMode = "login" | "signup" | "reset";

// Liste blanche des espaces : un ancien lien ou un hash invalide revient à l'accueil.
const KOUMA_VIEWS = new Set([
  "accueil", "explorer", "messages", "notifications", "marche-quartier",
  "annonces-evenements", "entraide", "opportunites", "services", "alertes",
  "mobilite", "savoirs", "communaute", "securite", "autour-de-vous", "mesh", "kouma-ai"
]);

function getSafeView() {
  const requestedView = window.location.hash.replace(/^#/, "");
  return KOUMA_VIEWS.has(requestedView) ? requestedView : "accueil";
}

function HomeRightRail({ userId, neighborhoodId, onNavigate }: { userId: string; neighborhoodId: string | null; onNavigate: (view: string) => void }) {
  const [events, setEvents] = useState<Array<{id:string;title:string;venue:string;starts_at:string}>>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventResponses, setEventResponses] = useState<Record<string, string>>({});
  const [eventMessage, setEventMessage] = useState("");
  const [savingEvent, setSavingEvent] = useState<string | null>(null);
  const [meshState, setMeshState] = useState<"starting"|"running"|"stopped">("stopped");
  const [peers, setPeers] = useState<Record<string, number>>({});
  const [meshMessage, setMeshMessage] = useState("");
  const nativeAvailable = typeof window !== "undefined" && Boolean(window.koumaNative);

  useEffect(() => {
    let active = true;
    const client = supabase;
    if (!client) { setEventsLoading(false); return; }
    async function loadEvents() {
      const { data, error: loadError } = await client!
        .from("community_events")
        .select("id,title,venue,starts_at,neighborhood_id,visibility")
        .eq("city", "Bouaké")
        .eq("status", "published")
        .gt("ends_at", new Date().toISOString())
        .order("starts_at", { ascending: true })
        .limit(12);
      if (!active) return;
      if (loadError) {
        setEventMessage("Impossible de charger les événements pour le moment.");
        setEventsLoading(false);
        return;
      }
      const visible = (data || []).filter(event =>
        event.visibility === "city" || (neighborhoodId && event.neighborhood_id === neighborhoodId)
      ).slice(0, 3);
      setEvents(visible);
      if (visible.length) {
        const { data: responses } = await client!
          .from("community_event_rsvps")
          .select("event_id,response")
          .eq("user_id", userId)
          .in("event_id", visible.map(event => event.id));
        if (!active) return;
        setEventResponses(Object.fromEntries((responses || []).map(item => [item.event_id, item.response])));
      }
      setEventsLoading(false);
    }
    void loadEvents();
    return () => { active = false; };
  }, [neighborhoodId, userId]);

  useEffect(() => {
    if (!nativeAvailable) return;
    let active = true;
    void getNativeMeshDiscoveryState().then(state => { if (active) setMeshState(state); }).catch(() => {});
    const unsubscribe = onNativeMeshPeer(peer => {
      if (active) setPeers(current => ({ ...current, [peer.nonce]: peer.rssi }));
    });
    return () => { active = false; unsubscribe(); };
  }, [nativeAvailable]);

  async function respondToEvent(eventId: string, response: "going" | "interested") {
    const client = supabase;
    if (!client || savingEvent) return;
    setSavingEvent(eventId);
    setEventMessage("");
    try {
      const { error: saveError } = await client!
        .from("community_event_rsvps")
        .upsert(
          { event_id: eventId, user_id: userId, response },
          { onConflict: "event_id,user_id" }
        );
      if (saveError) throw saveError;
      setEventResponses(current => ({ ...current, [eventId]: response }));
    } catch {
      setEventMessage("Votre réponse n’a pas pu être enregistrée. Réessayez.");
    } finally {
      setSavingEvent(null);
    }
  }

  async function toggleMesh() {
    setMeshMessage("");
    try {
      if (meshState === "running") {
        setMeshState(await stopNativeMeshDiscovery());
        setPeers({});
      } else {
        setMeshState(await startNativeMeshDiscovery());
      }
    } catch (error) {
      setMeshMessage(error instanceof Error ? error.message : "Service Mesh indisponible.");
    }
  }

  return (
    <aside className="home-right-rail" aria-label="Découvrir KOUMA">
      <section className="rail-panel rail-events">
        <div className="rail-panel-heading"><div><span className="rail-kicker">VIE LOCALE</span><h2>Événements à venir</h2></div><CalendarDays size={19}/></div>
        {eventsLoading ? <p className="rail-empty">Chargement des événements…</p> : events.length ? (
          <div className="rail-event-list">{events.map(event => (
            <article className="rail-event" key={event.id}>
              <time dateTime={event.starts_at}>{new Intl.DateTimeFormat("fr-FR",{day:"2-digit",month:"short"}).format(new Date(event.starts_at))}</time>
              <div className="rail-event-content"><strong>{event.title}</strong><span><MapPin size={12}/>{event.venue || "Bouaké"}</span><div className="rail-event-actions"><button type="button" disabled={savingEvent === event.id} className={eventResponses[event.id] === "going" ? "is-selected" : ""} onClick={() => void respondToEvent(event.id, "going")}>{eventResponses[event.id] === "going" ? "Je participe ✓" : "Participer"}</button><button type="button" disabled={savingEvent === event.id} className={eventResponses[event.id] === "interested" ? "is-selected" : ""} onClick={() => void respondToEvent(event.id, "interested")}>{eventResponses[event.id] === "interested" ? "Intéressé ✓" : "Intéressé"}</button></div></div>
            </article>
          ))}</div>
        ) : <p className="rail-empty">Aucun événement publié à venir pour le moment.</p>}\n        {eventMessage && <p className="rail-message" role="status">{eventMessage}</p>}
        <button className="rail-link" type="button" onClick={() => onNavigate("annonces-evenements")}>Tous les événements <ArrowRight size={14}/></button>
      </section>

      <section className="rail-panel rail-mesh">
        <div className="rail-panel-heading"><div><span className="rail-kicker">PROXIMITÉ SANS INTERNET</span><h2>Réseau Mesh</h2></div><Radio size={19}/></div>
        <p>Les téléphones proches peuvent se détecter directement par Bluetooth dans l’application Android.</p>
        <div className="rail-mesh-status"><i className={meshState === "running" ? "is-live" : ""}/><strong>{nativeAvailable ? (meshState === "running" ? "Détection active" : "Détection arrêtée") : "Application Android requise"}</strong><span>{Object.keys(peers).length} appareil(s)</span></div>
        {nativeAvailable && <button className="rail-action" type="button" onClick={() => void toggleMesh()}>{meshState === "running" ? "Arrêter la détection" : "Activer la détection"}</button>}
        {meshMessage && <p className="rail-message" role="status">{meshMessage}</p>}
        <small>La détection Bluetooth ne signifie pas encore que les messages peuvent être relayés hors ligne.</small>
        <button className="rail-link" type="button" onClick={() => onNavigate("mesh")}>Espace Mesh <ArrowRight size={14}/></button>
      </section>

      <section className="rail-panel rail-ai">
        <div className="rail-panel-heading"><div><span className="rail-kicker">ASSISTANCE INTELLIGENTE</span><h2>KOUMA AI</h2></div><Activity size={19}/></div>
        <p>L’assistant local est en cours de construction. Il ne donnera pas de réponses inventées ni de fausses informations sur les services de Bouaké.</p>
        <button className="rail-link" type="button" onClick={() => onNavigate("kouma-ai")}>Découvrir KOUMA AI <ArrowRight size={14}/></button>
      </section>
    </aside>
  );
}

export default function App() {
  const [showIntro, setShowIntro] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeView, setActiveView] = useState(getSafeView);
  const [openDropdown, setOpenDropdown] = useState<"notifications" | "profile" | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [notificationPreview, setNotificationPreview] = useState<any[]>([]);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<any>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [authMethod, setAuthMethod] = useState<"email" | "phone">("email");
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);
  const [phoneOtp, setPhoneOtp] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [profile, setProfile] = useState<any>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileAvatarUrl, setProfileAvatarUrl] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileUsername, setProfileUsername] = useState("");
  const [profileBio, setProfileBio] = useState("");
  const [profileError, setProfileError] = useState("");
  const [canManageNeighborhoods, setCanManageNeighborhoods] = useState(false);
  const [isTrustStaff, setIsTrustStaff] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  useEffect(() => {
    const syncView = () => setActiveView(getSafeView());
    window.addEventListener("hashchange", syncView);
    return () => window.removeEventListener("hashchange", syncView);
  }, []);

  function navigateToView(view: string) {
    setActiveView(view);
    setMenuOpen(false);
    window.location.hash = view === "accueil" ? "accueil" : view;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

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

  useEffect(() => {
    if (!session?.user?.id || !supabase) {
      setProfile(null);
      return;
    }
    const client = supabase;
    let active = true;
    setProfileLoading(true);
    client.from("profiles")
      .select("id, username, display_name, bio, avatar_path, city, neighborhood_id")
      .eq("id", session.user.id)
      .maybeSingle()
      .then(async ({ data, error: profileLoadError }) => {
        if (!active) return;
        if (profileLoadError) {
          setProfileError("Impossible de charger votre profil. Actualisez la page pour réessayer.");
        } else {
          setProfile(data);
          setProfileAvatarUrl(null);
          if (data?.avatar_path) {
            const { data: avatarData } = await client.storage.from("kouma-avatars").createSignedUrl(data.avatar_path, 3600);
            if (active && avatarData?.signedUrl) setProfileAvatarUrl(avatarData.signedUrl);
          }
          setProfileName(data?.display_name || "");
          setProfileUsername(data?.username || "");
          setProfileBio(data?.bio || "");
          setProfileError("");
        }
        setProfileLoading(false);
      });
    return () => { active = false; };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!session?.user?.id || !supabase) {
      setCanManageNeighborhoods(false);
      return;
    }
    let active = true;
    supabase.from("user_roles").select("role").eq("user_id", session.user.id)
      .in("role", ["admin", "super_admin"])
      .then(({ data, error: roleError }) => {
        if (!active) return;
        setCanManageNeighborhoods(!roleError && (data || []).length > 0);
      });
    return () => { active = false; };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!session?.user?.id || !supabase) {
      setIsTrustStaff(false);
      return;
    }
    let active = true;
    supabase.from("user_roles").select("role").eq("user_id", session.user.id)
      .in("role", ["moderator", "admin", "super_admin"])
      .then(({ data, error: roleError }) => {
        if (!active) return;
        setIsTrustStaff(!roleError && (data || []).length > 0);
      });
    return () => { active = false; };
  }, [session?.user?.id]);

  // Ferme les menus au clic extérieur et au clavier, sans interférer avec leurs boutons.
  useEffect(() => {
    if (!openDropdown) return;
    const onPointerDown = (event: PointerEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) setOpenDropdown(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenDropdown(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openDropdown]);

  // Une modale ouverte bloque le défilement de la page et se ferme avec Échap.
  useEffect(() => {
    if (!showProfileModal) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowProfileModal(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showProfileModal]);

  // Compteur du badge de notifications, synchronisé avec les événements en direct.
  useEffect(() => {
    const client = supabase;
    const userId = session?.user?.id;
    if (!client || !userId) {
      setUnreadNotifications(0);
      return;
    }
    let active = true;
    const refreshCount = async () => {
      const [{ count, error: countError }, { data: preview, error: previewError }] = await Promise.all([
        client.from("notifications").select("id", { count: "exact", head: true }).eq("recipient_id", userId).is("read_at", null),
        client.from("notifications").select("id,title,body,action_path,created_at,read_at").eq("recipient_id", userId).order("created_at", { ascending: false }).limit(5)
      ]);
      if (!active) return;
      if (!countError) setUnreadNotifications(count || 0);
      if (!previewError) setNotificationPreview(preview || []);
    };
    void refreshCount();
    const channel = client
      .channel(`notification-count:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` }, () => {
        void refreshCount();
      })
      .subscribe();
    return () => {
      active = false;
      void client.removeChannel(channel);
    };
  }, [session?.user?.id]);

  async function handleProfileSave(event: FormEvent<HTMLFormElement>): Promise<boolean> {
    event.preventDefault();
    if (!supabase || !session?.user?.id || profileSaving) return false;
    const username = profileUsername.trim().toLowerCase();
    const name = profileName.trim();
    if (!/^[a-z0-9_.]{3,30}$/.test(username)) {
      setProfileError("L'identifiant doit contenir 3 à 30 caractères : lettres, chiffres, point ou tiret bas.");
      return false;
    }
    if (name.length < 1 || name.length > 80 || profileBio.length > 500) {
      setProfileError("Vérifiez le nom affiché (1 à 80 caractères) et la présentation (500 caractères maximum).");
      return false;
    }
    setProfileSaving(true);
    setProfileError("");
    const { data, error: saveError } = await supabase.from("profiles")
      .update({ username, display_name: name, bio: profileBio.trim(), updated_at: new Date().toISOString() })
      .eq("id", session.user.id)
      .select("id, username, display_name, bio, city, neighborhood_id")
      .single();
    if (saveError) {
      setProfileError(saveError.code === "23505"
        ? "Cet identifiant est déjà utilisé. Choisissez-en un autre."
        : "Enregistrement impossible pour le moment. Réessayez.");
    } else {
      setProfile(data);
    }
    setProfileSaving(false);
    return !saveError;
  }

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const normalizedPhone = phone.replace(/[\s().-]/g, "");
      if (authMode !== "reset" && authMethod === "phone" && !/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
        throw new Error("Saisissez le numéro au format international, par exemple +2250700000000.");
      }

      if (authMode === "signup" && authMethod === "phone" && phoneOtpSent) {
        const { error: verifyError } = await supabase.auth.verifyOtp({
          phone: normalizedPhone,
          token: phoneOtp.trim(),
          type: "sms"
        });
        if (verifyError) throw verifyError;
        setPhoneOtpSent(false);
        setPhoneOtp("");
        setNotice("Numéro vérifié. Votre compte KOUMA est activé.");
      } else if (authMode === "signup" && authMethod === "phone") {
        const { data, error: authError } = await supabase.auth.signUp({
          phone: normalizedPhone,
          password,
          options: { data: { display_name: displayName.trim() } }
        });
        if (authError) throw authError;
        if (data.session) setNotice("Compte créé. Votre session est ouverte.");
        else {
          setPhoneOtpSent(true);
          setNotice("Code de vérification envoyé par SMS. Saisissez-le pour activer votre compte.");
        }
      } else if (authMode === "signup") {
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
        const credentials = authMethod === "phone"
          ? { phone: normalizedPhone, password }
          : { email: email.trim(), password };
        const { error: authError } = await supabase.auth.signInWithPassword(credentials);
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

  async function handleResendPhoneOtp() {
    if (!supabase || busy || authMode !== "signup" || authMethod !== "phone" || !phoneOtpSent) return;
    const normalizedPhone = phone.replace(/[\s().-]/g, "");
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: "sms",
        phone: normalizedPhone
      });
      if (resendError) throw resendError;
      setNotice("Un nouveau code de vérification vient d'être envoyé par SMS.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de renvoyer le code. Réessayez.");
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
          {authMode !== "reset" && (
            <div className="auth-method-switch" aria-label="Mode d'authentification">
              <button type="button" className={authMethod === "email" ? "active" : ""} onClick={() => { setAuthMethod("email"); setPhoneOtpSent(false); setPhoneOtp(""); setError(""); setNotice(""); }}>E-mail</button>
              <button type="button" className={authMethod === "phone" ? "active" : ""} onClick={() => { setAuthMethod("phone"); setPhoneOtpSent(false); setPhoneOtp(""); setError(""); setNotice(""); }}>Téléphone</button>
            </div>
          )}
          <form className="auth-form" onSubmit={handleAuth}>
            {authMode === "signup" && (
              <label>Nom affiché
                <span className="auth-input"><UserRound size={17} /><input value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Votre nom" minLength={1} maxLength={80} required /></span>
              </label>
            )}
            {(authMode === "reset" || authMethod === "email") ? (
              <label>Adresse e-mail
                <span className="auth-input"><Mail size={17} /><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="vous@exemple.com" autoComplete="email" required /></span>
              </label>
            ) : (
              <label>Numéro de téléphone
                <span className="auth-input"><Phone size={17} /><input type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+2250700000000" autoComplete="tel" required disabled={phoneOtpSent} /></span>
                <small className="auth-hint">Format international avec indicatif du pays, par exemple +225 pour la Côte d’Ivoire.</small>
              </label>
            )}
            {authMode === "signup" && authMethod === "phone" && phoneOtpSent && (
              <>
                <label>Code reçu par SMS
                  <span className="auth-input"><Phone size={17} /><input type="text" inputMode="numeric" autoComplete="one-time-code" value={phoneOtp} onChange={e => setPhoneOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Code à 6 chiffres" minLength={6} maxLength={6} required /></span>
                </label>
                <div className="auth-links">
                  <button type="button" onClick={handleResendPhoneOtp} disabled={busy}>Renvoyer le code SMS</button>
                  <button type="button" onClick={() => { setPhoneOtpSent(false); setPhoneOtp(""); setNotice(""); setError(""); }}>Modifier le numéro</button>
                </div>
              </>
            )}
            {authMode !== "reset" && !(authMode === "signup" && authMethod === "phone" && phoneOtpSent) && <label>Mot de passe
              <span className="auth-input"><LockKeyhole size={17} /><input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="8 caractères minimum" minLength={8} autoComplete={authMode === "signup" ? "new-password" : "current-password"} required /></span>
            </label>}
            {error && <p className="auth-message error" role="alert">{error}</p>}
            {notice && <p className="auth-message success" role="status">{notice}</p>}
            <button className="auth-submit" type="submit" disabled={busy || !isSupabaseConfigured}>{busy ? "Veuillez patienter…" : authMode === "signup" && authMethod === "phone" && phoneOtpSent ? "Vérifier le numéro" : authMode === "signup" ? "Créer mon compte" : authMode === "reset" ? "Envoyer le lien" : "Se connecter"} <ArrowRight size={17} /></button>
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

  if (session && profileLoading) {
    return <main className="profile-screen"><section className="profile-card"><div className="profile-loading" /><h1>Chargement de votre profil</h1><p>Vérification de vos informations de compte…</p></section></main>;
  }

  if (session && profileError && !profile) {
    return <main className="profile-screen"><section className="profile-card"><span className="eyebrow">COMPTE KOUMA</span><h1>Profil indisponible</h1><p>{profileError}</p><button className="auth-submit" onClick={() => window.location.reload()}>Réessayer</button></section></main>;
  }

  if (session && profile && !profile.username) {
    return (
      <main className="profile-screen">
        <section className="profile-card">
          <span className="eyebrow">VOTRE IDENTITÉ KOUMA</span>
          <h1>Complétez votre profil</h1>
          <p>Choisissez votre nom public et votre identifiant. Ces informations permettront aux autres membres de vous reconnaître.</p>
          <form className="profile-form" onSubmit={handleProfileSave}>
            <label>Nom affiché
              <input value={profileName} onChange={e => setProfileName(e.target.value)} minLength={1} maxLength={80} required />
            </label>
            <label>Identifiant public
              <span className="profile-username"><AtSign size={17} /><input value={profileUsername} onChange={e => setProfileUsername(e.target.value.replace(/[^a-zA-Z0-9_.]/g, "").slice(0, 30))} placeholder="exemple.nom" minLength={3} maxLength={30} required /></span>
              <small>3 à 30 caractères : lettres, chiffres, point ou tiret bas. L'identifiant doit être unique.</small>
            </label>
            <label>Présentation <span className="profile-optional">Facultatif</span>
              <textarea value={profileBio} onChange={e => setProfileBio(e.target.value.slice(0, 500))} rows={4} maxLength={500} placeholder="Quelques mots sur vous…" />
              <small>{profileBio.length}/500 caractères</small>
            </label>
            {profileError && <p className="auth-message error" role="alert">{profileError}</p>}
            <button className="auth-submit" type="submit" disabled={profileSaving}>{profileSaving ? "Enregistrement…" : "Enregistrer mon profil"} <Save size={17} /></button>
          </form>
          <p className="auth-footnote">Vous pourrez compléter les autres informations de votre profil plus tard.</p>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-search" role="search">
          <Search size={18} />
          <input type="search" aria-label="Rechercher sur KOUMA" placeholder="Rechercher sur KOUMA…" />
          <Search size={18} className="topbar-search-submit" />
        </div>
        <div className="topbar-actions" ref={dropdownRef}>
          <div className="topbar-dropdown-anchor">
            <button type="button" className="topbar-icon" aria-expanded={openDropdown === "notifications"} aria-controls="kouma-notification-dropdown" onClick={() => setOpenDropdown(value => value === "notifications" ? null : "notifications")} aria-label={unreadNotifications ? `Notifications, ${unreadNotifications} non lues` : "Notifications"} title="Notifications">
              <Bell size={19} />{unreadNotifications > 0 && <span aria-hidden="true" className="topbar-unread-badge">{unreadNotifications > 99 ? "99+" : unreadNotifications}</span>}
            </button>
            {openDropdown === "notifications" && <section className="topbar-dropdown notification-dropdown" id="kouma-notification-dropdown" aria-label="Notifications récentes">
              <div className="dropdown-heading"><strong>Notifications</strong><span>{unreadNotifications} non lue(s)</span></div>
              {notificationPreview.length === 0 ? <p className="dropdown-empty">Aucune notification pour le moment.</p> : notificationPreview.map(item => <a className={`dropdown-notification ${item.read_at ? "" : "unread"}`} key={item.id} href={item.action_path && item.action_path.startsWith("/") && !item.action_path.startsWith("//") ? item.action_path : "#notifications"} onClick={async event => {
                setOpenDropdown(null);
                if (!item.read_at && supabase) {
                  event.preventDefault();
                  const { error: updateError } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", item.id).eq("recipient_id", session.user.id);
                  if (!updateError && item.action_path && item.action_path.startsWith("/") && !item.action_path.startsWith("//")) window.location.assign(item.action_path);
                  else if (!updateError) window.location.hash = "notifications";
                }
              }}>
                <span className="dropdown-notification-dot" aria-hidden="true" />
                <span><strong>{item.title}</strong>{item.body && <small>{item.body}</small>}<time>{new Date(item.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</time></span>
              </a>)}
              <a className="dropdown-view-all" href="#notifications" onClick={() => setOpenDropdown(null)}>Voir toutes les notifications</a>
            </section>}
          </div>
          <a className="topbar-icon" href="#messages" aria-label="Messages" title="Messages"><MessageCircle size={19} /></a>
          <div className="topbar-dropdown-anchor">
            <button type="button" className="topbar-avatar" aria-expanded={openDropdown === "profile"} aria-controls="kouma-profile-dropdown" onClick={() => setOpenDropdown(value => value === "profile" ? null : "profile")} aria-label="Ouvrir le menu du profil" title="Mon profil">{profileAvatarUrl ? <img src={profileAvatarUrl} alt="" /> : <UserRound size={20} />}</button>
            {openDropdown === "profile" && <section className="topbar-dropdown profile-dropdown" id="kouma-profile-dropdown" aria-label="Menu du profil">
              <div className="profile-dropdown-summary"><strong>{profile?.display_name || "Membre KOUMA"}</strong><small>@{profile?.username || "identifiant à définir"}</small></div>
              <button type="button" onClick={() => { setOpenDropdown(null); setShowProfileModal(true); }}>Modifier mon profil</button>
              <button type="button" onClick={() => { setOpenDropdown(null); setShowProfileModal(true); }}>Voir mon profil</button>
              <button type="button" className="dropdown-signout" onClick={() => { setOpenDropdown(null); void handleSignOut(); }}><LogOut size={15} /> Se déconnecter</button>
            </section>}
          </div>
          <span className="account-email">{session.user.email || session.user.phone || "Compte KOUMA"}</span>
          <button className="signout-button" onClick={handleSignOut} aria-label="Se déconnecter" title="Se déconnecter"><LogOut size={18} /></button>
          <button className="menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label="Ouvrir le menu">{menuOpen ? <X size={21} /> : <Menu size={21} />}</button>
        </div>
      </header>
      <div className={`layout ${menuOpen ? "menu-open" : ""}`}>
        <aside className="sidebar">
          <a className="sidebar-brand" href="#accueil" aria-label="KOUMA accueil">
            <span className="sidebar-brand-mark"><Radio size={30} /></span>
            <span><strong>KOUMA</strong><small>La parole qui circule.</small></span>
          </a>
          <div className="sidebar-city-label"><MapPin size={13} /> BOUAKÉ · VOTRE VILLE, VOTRE RÉSEAU</div>
          <p className="side-caption">NAVIGATION</p>
          {[
            ["accueil","Accueil",Activity],["explorer","Explorer",Compass],["messages","Messages",MessageCircle],
            ["notifications","Notifications",Bell],["marche-quartier","Marché de quartier",ShoppingBag],
            ["annonces-evenements","Annonces & événements",CalendarDays],["entraide","Entraide",HandHeart],
            ["opportunites","Opportunités",BriefcaseBusiness],["services","Services",Wrench],
            ["alertes","Alertes proximité",Bell],["mobilite","Mobilité",Compass],
            ["savoirs","Savoirs pratiques",BookOpen],["communaute","Communauté",Users],
            ["securite","Confiance & sécurité",ShieldCheck],["autour-de-vous","Autour de vous",MapPin],
            ["mesh","Mesh communautaire",Radio],["kouma-ai","KOUMA AI",Activity]
          ].map(([key,label,Icon]: any) => (
            <button type="button" key={key} className={`side-link ${activeView === key ? "active" : ""}`} onClick={() => navigateToView(key)}>
              <Icon size={18} /> <span>{label}</span>
              {["messages","mesh","kouma-ai"].includes(key) && <span className="coming-soon">Bientôt</span>}
            </button>
          ))}
          <div className="sidebar-note"><span className="note-dot" /><div><strong>Mesh communautaire</strong><small>La proximité continue de se développer, même sans Internet.</small></div></div>
          <div className="sidebar-city"><div className="sidebar-city-visual" aria-hidden="true"><MapPin size={28} /></div><strong>Bouaké</strong><small>Notre ville, notre force</small></div>
        </aside>
        <main className="content" id="page-content">
          {activeView === "accueil" && <>
            <section className="home-hero">
              <div className="home-hero-copy">
                <span>BOUAKÉ · VOTRE VILLE, VOTRE RÉSEAU</span>
                <h1>La parole <em>qui circule.</em></h1>
                <p>Connecter les personnes, les professionnels et les initiatives locales, même lorsque Internet devient indisponible.</p>
                <button type="button" className="hero-cta" onClick={() => navigateToView("explorer")}>Explorer les services <ArrowRight size={16} /></button>
              </div>
            </section>
            <div className="home-columns">
              <section className="home-main-column" aria-label="Fil communautaire">
                <TrendingNow />
                <CommunityComposer userId={session.user.id} isModerator={isTrustStaff} profile={profile} avatarUrl={profileAvatarUrl} neighborhoodId={profile.neighborhood_id || null} />
                <div className="home-section-title"><div><span className="eyebrow">VIE LOCALE</span><h2>Votre communauté à Bouaké</h2></div></div>
                <CommunityBoard userId={session.user.id} neighborhoodId={profile.neighborhood_id || null} isModerator={isTrustStaff} />
                <MemberDirectory userId={session.user.id} profile={profile} avatarUrl={profileAvatarUrl} />
              </section>
              <aside className="home-context-column" aria-label="À découvrir">
                <AroundYou neighborhoodId={profile.neighborhood_id || null} compact />
                <NeighborhoodPreference userId={session.user.id} currentNeighborhoodId={profile.neighborhood_id || null} onSaved={neighborhoodId => setProfile((current: any) => current ? { ...current, neighborhood_id: neighborhoodId } : current)} />
                <HomeRightRail userId={session.user.id} neighborhoodId={profile.neighborhood_id || null} onNavigate={navigateToView} />
              </aside>
            </div>
          </>}

          {activeView !== "accueil" && <section className="workspace-page">
            <div className="workspace-heading">
              <span className="eyebrow">ESPACE KOUMA</span>
              <h1>{({
                explorer:"Explorer autour de vous",messages:"Messages",notifications:"Centre de notifications",
                "marche-quartier":"Marché de quartier","annonces-evenements":"Annonces & événements",
                entraide:"Entraide",opportunites:"Opportunités",services:"Services de proximité",
                alertes:"Alertes de proximité",mobilite:"Mobilité communautaire",savoirs:"Savoirs pratiques",
                communaute:"Communauté",securite:"Confiance & sécurité","autour-de-vous":"Autour de vous",
                mesh:"Mesh communautaire","kouma-ai":"KOUMA AI"
              } as Record<string,string>)[activeView] || "Espace KOUMA"}</h1>
              <p>Un espace dédié. Retrouvez ici les outils et les informations de cette rubrique.</p>
            </div>
            {activeView === "explorer" && <><AroundYou neighborhoodId={profile.neighborhood_id || null} /><NeighborhoodPreference userId={session.user.id} currentNeighborhoodId={profile.neighborhood_id || null} onSaved={neighborhoodId => setProfile((current: any) => current ? { ...current, neighborhood_id: neighborhoodId } : current)} /></>}
            {activeView === "autour-de-vous" && <AroundYou neighborhoodId={profile.neighborhood_id || null} />}
            {activeView === "notifications" && <NotificationsHub userId={session.user.id} />}
            {activeView === "marche-quartier" && <NeighborhoodMarket userId={session.user.id} neighborhoodId={profile.neighborhood_id || null} isAdmin={canManageNeighborhoods} />}
            {activeView === "annonces-evenements" && <CommunityBoard userId={session.user.id} neighborhoodId={profile.neighborhood_id || null} isModerator={isTrustStaff} />}
            {activeView === "communaute" && <><CommunityComposer userId={session.user.id} isModerator={isTrustStaff} profile={profile} avatarUrl={profileAvatarUrl} neighborhoodId={profile.neighborhood_id || null} /><CommunityBoard userId={session.user.id} neighborhoodId={profile.neighborhood_id || null} isModerator={isTrustStaff} /><MemberDirectory userId={session.user.id} profile={profile} avatarUrl={profileAvatarUrl} /></>}
            {activeView === "entraide" && <SolidarityHub userId={session.user.id} neighborhoodId={profile.neighborhood_id || null} />}
            {activeView === "opportunites" && <OpportunitiesHub userId={session.user.id} neighborhoodId={profile.neighborhood_id || null} />}
            {activeView === "services" && <ServiceHub userId={session.user.id} neighborhoodId={profile.neighborhood_id || null} isAdmin={canManageNeighborhoods} />}
            {activeView === "alertes" && <CommunityAlerts userId={session.user.id} neighborhoodId={profile.neighborhood_id || null} isAdmin={canManageNeighborhoods} />}
            {activeView === "mobilite" && <CommunityMobility userId={session.user.id} neighborhoodId={profile.neighborhood_id || null} isAdmin={canManageNeighborhoods} />}
            {activeView === "savoirs" && <KnowledgeHub userId={session.user.id} />}
            {activeView === "securite" && <TrustSafetyHub userId={session.user.id} isTrustStaff={isTrustStaff} />}
            {activeView === "messages" && <div className="workspace-placeholder"><MessageCircle size={30}/><h2>Messagerie en préparation</h2><p>La messagerie sera affichée ici lorsqu’elle sera reliée à ses conversations et à la synchronisation sécurisée.</p><span>Bientôt disponible</span></div>}
            {activeView === "mesh" && <div className="workspace-placeholder"><Radio size={30}/><h2>Mesh communautaire</h2><p>La découverte Bluetooth est en cours d’intégration. Le transport réel des messages entre téléphones n’est pas encore activé.</p><span>Développement natif en cours</span></div>}
            {activeView === "kouma-ai" && <div className="workspace-placeholder"><Activity size={30}/><h2>KOUMA AI</h2><p>L’assistant sera disponible dans cet espace lorsque ses fonctions seront connectées à des services réels.</p><span>Bientôt disponible</span></div>}
            {canManageNeighborhoods && activeView === "securite" && <NeighborhoodAdmin userId={session.user.id} />}
          </section>}
          {error && <p className="auth-message error">{error}</p>}
          <footer className="app-footer">
            <div className="footer-brand"><span className="footer-mark"><Radio size={31} /></span><div><strong>KOUMA</strong><small>La parole qui circule.</small></div></div>
            <div className="footer-column"><strong>Liens utiles</strong><button type="button" onClick={() => navigateToView("accueil")}>Accueil</button><button type="button" onClick={() => navigateToView("explorer")}>Explorer</button><button type="button" onClick={() => setShowProfileModal(true)}>Mon profil</button></div>
            <div className="footer-column"><strong>Nos partenaires</strong><a href="https://xpointfusion.org" target="_blank" rel="noreferrer">XpointFusion.org</a><a href="https://glovoapp.com" target="_blank" rel="noreferrer">Glovo</a><a href="https://yango.com" target="_blank" rel="noreferrer">Yango</a></div>
            <div className="footer-column"><strong>KOUMA</strong><span>Bouaké · Côte d’Ivoire</span><span>Connecter les personnes, même sans Internet.</span></div>
            <div className="footer-bottom"><span>© {new Date().getFullYear()} KOUMA</span><span>Ensemble, faisons de KOUMA un réseau utile à tous.</span></div>
          </footer>
        </main>
      </div>
      {showProfileModal && (
        <div className="kouma-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setShowProfileModal(false); }}>
          <section className="kouma-modal" role="dialog" aria-modal="true" aria-labelledby="profile-modal-title">
            <div className="kouma-modal-header"><div><span>ESPACE PERSONNEL</span><h2 id="profile-modal-title">Modifier mon profil</h2></div><button type="button" className="kouma-modal-close" onClick={() => setShowProfileModal(false)} aria-label="Fermer"><X size={19} /></button></div>
            <form className="profile-modal-form" onSubmit={async event => { const saved = await handleProfileSave(event); if (saved) setShowProfileModal(false); }}>
              <label>Nom affiché<input value={profileName} onChange={event => setProfileName(event.target.value)} minLength={1} maxLength={80} required /></label>
              <label>Identifiant KOUMA<input value={profileUsername} onChange={event => setProfileUsername(event.target.value)} minLength={3} maxLength={30} required /></label>
              <label>Présentation<textarea value={profileBio} onChange={event => setProfileBio(event.target.value)} maxLength={500} rows={4} /></label>
              {profileError && <p className="auth-message error" role="alert">{profileError}</p>}
              <div className="kouma-modal-actions"><button type="button" className="modal-secondary" onClick={() => setShowProfileModal(false)}>Annuler</button><button type="submit" className="modal-primary" disabled={profileSaving}>{profileSaving ? "Enregistrement…" : "Enregistrer"}</button></div>
            </form>
          </section>
        </div>
      )}
      <nav className="mobile-nav" aria-label="Navigation principale">
        <button type="button" className={activeView === "accueil" ? "active" : ""} onClick={() => navigateToView("accueil")}><Activity size={19}/><span>Accueil</span></button>
        <button type="button" className={activeView === "explorer" ? "active" : ""} onClick={() => navigateToView("explorer")}><Compass size={19}/><span>Explorer</span></button>
        <button type="button" className="mobile-publish" onClick={() => navigateToView("communaute")} aria-label="Publier"><span>+</span></button>
        <button type="button" className={activeView === "messages" ? "active" : ""} onClick={() => navigateToView("messages")}><MessageCircle size={19}/><span>Messages</span></button>
        <button type="button" onClick={() => setShowProfileModal(true)}><UserRound size={19}/><span>Profil</span></button>
      </nav>
    </div>
  );
}
