import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Activity, Bus, CheckCircle2, Clock3, MapPin, RefreshCw, ShieldCheck, Signpost, XCircle, UserRound } from "lucide-react";
import { supabase } from "../lib/supabase";

type Report = {
  id: string; user_id: string; report_type: string; title: string; description: string | null;
  city: string; neighborhood_id: string | null; location_label: string | null;
  severity: string; status: string; occurred_at: string; expires_at: string; created_at: string;
  public_latitude: number | null; public_longitude: number | null;
};
type Feedback = { report_id: string; feedback_type: string };
type PublicAuthor = { name: string; username: string; avatarUrl: string | null };
type Props = { userId: string; neighborhoodId: string | null; isAdmin: boolean; city?: string | null };

const types = [
  ["traffic", "Circulation ralentie"],
  ["road_damage", "Route endommagée"],
  ["road_closed", "Route barrée"],
  ["flooding", "Inondation"],
  ["obstacle", "Obstacle sur la chaussée"],
  ["transport_availability", "Transport disponible"],
  ["other", "Autre information routière"]
];
const typeName = (v: string) => types.find(([key]) => key === v)?.[1] || "Information mobilité";
const statusName = (v: string) => ({ open: "En cours", confirmed: "Confirmé", resolved: "Terminé", withdrawn: "Retiré", rejected: "Rejeté", expired: "Expiré" }[v] || v);
const severityName = (v: string) => ({ low: "Faible", moderate: "Modérée", high: "Élevée", critical: "Critique" }[v] || v);
const panel = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 19 };
const field = { width: "100%", minWidth: 0, minHeight: 42, padding: "10px 12px", border: "1px solid #d7dee8", borderRadius: 8, color: "#172033", background: "#fff", font: "inherit" };
const primary = { minHeight: 40, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "9px 13px", border: 0, borderRadius: 8, color: "#fff", background: "#1a4d8f", fontWeight: 700, cursor: "pointer" } as const;
const muted = { color: "#687386", fontSize: 12, lineHeight: 1.6 };

export default function CommunityMobility({ userId, neighborhoodId, isAdmin, city: profileCity }: Props) {
  const city = profileCity?.trim() || "Bouaké";
  const [reports, setReports] = useState<Report[]>([]);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [authors, setAuthors] = useState<Record<string, PublicAuthor>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("all");
  const [reportType, setReportType] = useState("traffic");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [severity, setSeverity] = useState("moderate");
  const [duration, setDuration] = useState("24");
  const [scope, setScope] = useState(neighborhoodId ? "neighborhood" : "city");
  const [publicGps, setPublicGps] = useState<{ lat: number; lon: number } | null>(null);
  const [gpsMessage, setGpsMessage] = useState("");

  const load = useCallback(async () => {
    if (!supabase) { setError("Le service de données n'est pas configuré."); setLoading(false); return; }
    setLoading(true); setError("");
    const [r, f] = await Promise.all([
      supabase.from("mobility_reports")
        .select("id,user_id,report_type,title,description,city,neighborhood_id,location_label,severity,status,occurred_at,expires_at,created_at,public_latitude,public_longitude")
        .order("created_at", { ascending: false }).limit(100),
      supabase.from("mobility_feedback").select("report_id,feedback_type").eq("user_id", userId)
    ]);
    if (r.error || f.error) setError("Impossible de charger toutes les informations mobilité. Vérifiez les accès puis actualisez.");
    setReports(r.data || []); setFeedbacks(f.data || []);
    const authorIds = [...new Set((r.data || []).map((report: any) => report.user_id).filter(Boolean))];
    const nextAuthors: Record<string, PublicAuthor> = {};
    if (authorIds.length) {
      const { data: profiles } = await supabase.from("discoverable_profiles").select("id,display_name,username,avatar_path").in("id", authorIds);
      const paths = [...new Set((profiles || []).map((profile: any) => profile.avatar_path).filter(Boolean))] as string[];
      const urls: Record<string, string> = {};
      if (paths.length) { const { data: signed } = await supabase.storage.from("kouma-avatars").createSignedUrls(paths, 3600); (signed || []).forEach((item: any) => { if (item.path && item.signedUrl) urls[item.path] = item.signedUrl; }); }
      (profiles || []).forEach((profile: any) => { nextAuthors[profile.id] = { name: profile.display_name || profile.username || "Membre KOUMA", username: profile.username || "", avatarUrl: profile.avatar_path ? urls[profile.avatar_path] || null : null }; });
    }
    setAuthors(nextAuthors); setLoading(false);
  }, [userId]);

  useEffect(() => {
    void load();
    const client = supabase;
    if (!client) return;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { void load(); }, 350);
    };
    const channel = client.channel(`community-mobility-live:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "mobility_reports" }, scheduleRefresh)
      .subscribe();
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      void client.removeChannel(channel);
    };
  }, [load, userId]);

  const visible = useMemo(() => reports.filter(r => {
    const active = new Date(r.expires_at).getTime() > Date.now();
    return (active && ["open", "confirmed"].includes(r.status)) || r.user_id === userId || isAdmin;
  }).filter(r => filter === "all" || r.report_type === filter), [reports, filter, userId, isAdmin]);

  function capturePublicGps() {
    setGpsMessage("");
    if (!navigator.geolocation) { setGpsMessage("La géolocalisation n’est pas disponible sur cet appareil."); return; }
    navigator.geolocation.getCurrentPosition(
      p => { setPublicGps({ lat: p.coords.latitude, lon: p.coords.longitude }); setGpsMessage("Position obtenue. Elle sera publiée avec ce signalement."); },
      e => setGpsMessage(e.code === 1 ? "Autorisation refusée. Vous pouvez publier sans GPS." : "Position indisponible. Vous pouvez publier sans GPS."),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supabase || busy) return;
    setBusy(true); setError(""); setNotice("");
    const expires = new Date(Date.now() + Number(duration) * 3600000).toISOString();
    const { error: e1 } = await supabase.from("mobility_reports").insert({
      user_id: userId, report_type: reportType, title: title.trim(), description: description.trim() || null,
      city, neighborhood_id: scope === "neighborhood" ? neighborhoodId : null,
      location_label: location.trim() || null, severity, expires_at: expires,
      // Approximation à ~100 m : évite de publier la position GPS exacte d'un membre.
      public_latitude: publicGps ? Number(publicGps.lat.toFixed(3)) : null,
      public_longitude: publicGps ? Number(publicGps.lon.toFixed(3)) : null
    });
    if (e1) setError("Publication impossible. Vérifiez le formulaire et votre connexion.");
    else { setNotice("Information mobilité publiée. Elle reste non confirmée jusqu'à vérification."); setTitle(""); setDescription(""); setLocation(""); setPublicGps(null); setGpsMessage(""); await load(); }
    setBusy(false);
  }

  async function sendFeedback(report: Report, feedbackType: "still_valid" | "cleared" | "contradicted") {
    if (!supabase || busy) return;
    setBusy(true); setError(""); setNotice("");
    const { error: e1 } = await supabase.from("mobility_feedback").insert({ report_id: report.id, user_id: userId, feedback_type: feedbackType });
    if (e1) setError(e1.code === "23505" ? "Vous avez déjà donné votre avis sur cette information." : "Votre retour n'a pas été enregistré.");
    else { setNotice("Retour communautaire enregistré."); await load(); }
    setBusy(false);
  }

  async function updateStatus(report: Report, status: string) {
    if (!supabase || busy) return;
    setBusy(true); setError(""); setNotice("");
    const { error: e1 } = await supabase.from("mobility_reports").update({ status, updated_at: new Date().toISOString() }).eq("id", report.id);
    if (e1) setError("Modification refusée par les règles de sécurité.");
    else { setNotice("Statut mis à jour."); await load(); }
    setBusy(false);
  }

  const remaining = (date: string) => {
    const hours = Math.ceil((new Date(date).getTime() - Date.now()) / 3600000);
    return hours <= 0 ? "Expiré" : hours < 24 ? `Expire dans ${hours} h` : `Expire dans ${Math.ceil(hours / 24)} jour(s)`;
  };
  const label = { display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 700 } as const;

  return <section id="mobilite-communautaire" style={{ marginTop: 36, display: "grid", gap: 17 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <div><span style={{ color: "#1a4d8f", fontSize: 10, fontWeight: 800, letterSpacing: ".14em" }}>DÉPLACEMENTS · {city.toLocaleUpperCase("fr")}</span><h2 style={{ margin: "7px 0 5px", color: "#172033", font: "800 26px Manrope, sans-serif" }}>Mobilité communautaire</h2><p style={{ ...muted, margin: 0 }}>Informations routières et disponibilités de transport partagées par les membres.</p></div>
      <button type="button" onClick={() => void load()} disabled={loading} style={{ ...primary, background: "#eef3f8", color: "#1a4d8f" }}><RefreshCw size={15} /> Actualiser</button>
    </div>
    <div style={{ padding: 12, borderRadius: 9, background: "#f1f6fb", color: "#40536b", fontSize: 12, lineHeight: 1.6 }}>Ces informations sont déclaratives et peuvent évoluer rapidement. Vérifiez les conditions sur place avant de vous déplacer. Une disponibilité publiée ne constitue pas une réservation de transport.</div>
    {error && <p role="alert" style={{ margin: 0, padding: 11, borderRadius: 8, background: "#fff0f0", color: "#9b2626", fontSize: 13 }}>{error}</p>}
    {notice && <p role="status" style={{ margin: 0, padding: 11, borderRadius: 8, background: "#edf8f1", color: "#17633c", fontSize: 13 }}>{notice}</p>}
    <section style={panel}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#1a4d8f" }}><Signpost size={19} /><strong>Partager une information</strong></div>
      <p style={muted}>Signalez l'état d'un axe ou indiquez une disponibilité de transport. Ne publiez pas de numéro privé sans consentement.</p>
      <form onSubmit={submit} style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,210px),1fr))", gap: 10 }}>
          <label style={label}>Catégorie<select value={reportType} onChange={e => setReportType(e.target.value)} style={field}>{types.map(([v,n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label style={label}>Gravité<select value={severity} onChange={e => setSeverity(e.target.value)} style={field}><option value="low">Faible</option><option value="moderate">Modérée</option><option value="high">Élevée</option><option value="critical">Critique</option></select></label>
        </div>
        <label style={label}>Titre<input required minLength={5} maxLength={120} value={title} onChange={e => setTitle(e.target.value)} placeholder="Ex. Circulation ralentie sur…" style={field} /></label>
        <label style={label}>Détails facultatifs<textarea maxLength={1200} rows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder="Sens concerné, repère public, heure observée…" style={{ ...field, resize: "vertical" }} /></label>
        <label style={label}>Lieu ou repère public<input maxLength={160} value={location} onChange={e => setLocation(e.target.value)} placeholder="Ex. Carrefour de la mairie, votre ville" style={field} /></label>
        <div style={{ display: "grid", gap: 6 }}><div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button type="button" onClick={capturePublicGps} style={{ ...primary, justifySelf: "start", background: publicGps ? "#edf8f1" : "#eef3f8", color: publicGps ? "#17633c" : "#1a4d8f" }}><MapPin size={15} /> {publicGps ? "Actualiser la position" : "Ajouter la position GPS du lieu"}</button>{publicGps && <button type="button" onClick={() => { setPublicGps(null); setGpsMessage("Position GPS retirée. Le signalement sera publié sans coordonnées."); }} style={{ ...primary, background: "#fff0f0", color: "#9b2626" }}>Retirer la position</button>}</div><small style={muted}>Facultatif. La position publiée est volontairement arrondie à environ 100 mètres pour limiter l'exposition de votre emplacement exact. Activez-la uniquement si vous êtes sur un lieu public, jamais à votre domicile.</small>{gpsMessage && <small role="status" style={muted}>{gpsMessage}</small>}</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,180px),1fr))", gap: 10 }}>
          <label style={label}>Diffusion<select value={scope} onChange={e => setScope(e.target.value)} style={field}><option value="city">Toute la ville</option><option value="neighborhood" disabled={!neighborhoodId}>Mon quartier</option></select></label>
          <label style={label}>Durée<select value={duration} onChange={e => setDuration(e.target.value)} style={field}><option value="1">1 heure</option><option value="6">6 heures</option><option value="24">24 heures</option><option value="72">3 jours</option><option value="168">7 jours</option></select></label>
        </div>
        <button type="submit" disabled={busy} style={{ ...primary, opacity: busy ? .6 : 1 }}><Activity size={16} /> {busy ? "Publication…" : "Publier l'information"}</button>
      </form>
    </section>
    <section style={panel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}><div><strong style={{ color: "#172033" }}>État des déplacements</strong><p style={{ ...muted, margin: "4px 0 0" }}>Les informations expirées disparaissent du fil public.</p></div><select aria-label="Filtrer les informations" value={filter} onChange={e => setFilter(e.target.value)} style={{ ...field, width: "auto", minWidth: 180 }}><option value="all">Toutes les catégories</option>{types.map(([v,n]) => <option key={v} value={v}>{n}</option>)}</select></div>
      {loading ? <p style={muted}>Chargement…</p> : visible.length === 0 ? <p style={{ ...muted, padding: 13, background: "#f5f7fa", borderRadius: 8 }}>Aucune information mobilité disponible pour ce filtre.</p> :
        <div style={{ display: "grid", gap: 11, marginTop: 14 }}>{visible.map(report => {
          const active = new Date(report.expires_at).getTime() > Date.now() && ["open", "confirmed"].includes(report.status);
          const own = report.user_id === userId; const feedback = feedbacks.find(f => f.report_id === report.id);
          return <article key={report.id} style={{ padding: 14, border: "1px solid #e5eaf0", borderRadius: 10, display: "grid", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 9, flexWrap: "wrap" }}><div><span style={{ color: "#1a4d8f", fontSize: 10, fontWeight: 800 }}>{typeName(report.report_type).toUpperCase()}</span><h3 style={{ margin: "5px 0", color: "#172033", fontSize: 16 }}>{report.title}</h3></div><span style={{ padding: "5px 8px", borderRadius: 20, background: active ? "#edf8f1" : "#f1f3f6", color: active ? "#17633c" : "#687386", fontSize: 10, fontWeight: 700 }}>{statusName(report.status)}</span></div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {authors[report.user_id]?.avatarUrl ? <img src={authors[report.user_id].avatarUrl!} alt="" style={{ width: 30, height: 30, borderRadius: "50%", objectFit: "cover" }} /> : <span style={{ width: 30, height: 30, borderRadius: "50%", display: "grid", placeItems: "center", background: "#edf3fa", color: "#1a4d8f" }}><UserRound size={15} /></span>}
              <span style={{ fontSize: 12, color: "#475467" }}><strong style={{ display: "block", color: "#172033" }}>{authors[report.user_id]?.name || "Membre KOUMA"}</strong>{authors[report.user_id]?.username ? `@${authors[report.user_id].username}` : "Profil public non renseigné"}</span>
            </div>
            {report.description && <p style={{ margin: 0, color: "#4d596b", fontSize: 13, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{report.description}</p>}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, color: "#687386", fontSize: 11 }}><span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><MapPin size={13} /> {report.location_label || report.city}</span>{Number.isFinite(report.public_latitude) && Number.isFinite(report.public_longitude) && <a href={`https://www.openstreetmap.org/?mlat=${report.public_latitude}&mlon=${report.public_longitude}#map=17/${report.public_latitude}/${report.public_longitude}`} target="_blank" rel="noreferrer" style={{ color: "#1a4d8f", fontWeight: 700 }}>Voir le point GPS</a>}<span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Clock3 size={13} /> {remaining(report.expires_at)}</span><span>Gravité : {severityName(report.severity)}</span><span>{new Date(report.created_at).toLocaleString("fr-FR")}</span></div>
            {active && !own && <div style={{ display: "flex", gap: 7, flexWrap: "wrap", borderTop: "1px solid #edf0f4", paddingTop: 9 }}>
              <button type="button" disabled={busy || !!feedback} onClick={() => void sendFeedback(report,"still_valid")} style={{ ...primary, minHeight: 33, padding: "6px 9px", fontSize: 11, background: "#edf8f1", color: "#17633c" }}><CheckCircle2 size={14} /> Toujours valable</button>
              <button type="button" disabled={busy || !!feedback} onClick={() => void sendFeedback(report,"cleared")} style={{ ...primary, minHeight: 33, padding: "6px 9px", fontSize: 11, background: "#eef3f8", color: "#1a4d8f" }}>Voie dégagée</button>
              <button type="button" disabled={busy || !!feedback} onClick={() => void sendFeedback(report,"contradicted")} style={{ ...primary, minHeight: 33, padding: "6px 9px", fontSize: 11, background: "#fff0f0", color: "#9b2626" }}><XCircle size={14} /> Information erronée</button>
              {feedback && <small style={{ color: "#687386" }}>Votre retour est enregistré.</small>}
            </div>}
            {own && report.status === "open" && <button type="button" disabled={busy} onClick={() => void updateStatus(report,"withdrawn")} style={{ justifySelf: "start", border: "1px solid #d7dee8", borderRadius: 7, background: "#fff", padding: "7px 10px", cursor: "pointer", color: "#4d596b", fontSize: 11 }}>Retirer mon information</button>}
            {isAdmin && <div style={{ display: "flex", flexWrap: "wrap", gap: 7, borderTop: "1px solid #edf0f4", paddingTop: 9 }}>
              {report.status === "open" && <button type="button" disabled={busy} onClick={() => void updateStatus(report,"confirmed")} style={{ ...primary, minHeight: 33, padding: "6px 9px", fontSize: 11 }}><ShieldCheck size={14} /> Confirmer</button>}
              {["open","confirmed"].includes(report.status) && <button type="button" disabled={busy} onClick={() => void updateStatus(report,"resolved")} style={{ ...primary, minHeight: 33, padding: "6px 9px", fontSize: 11, background: "#edf8f1", color: "#17633c" }}>Marquer terminé</button>}
              {report.status === "open" && <button type="button" disabled={busy} onClick={() => void updateStatus(report,"rejected")} style={{ ...primary, minHeight: 33, padding: "6px 9px", fontSize: 11, background: "#fff0f0", color: "#9b2626" }}>Rejeter</button>}
            </div>}
          </article>;
        })}</div>}
    </section>
    <p style={{ ...muted, margin: 0 }}><Bus size={14} style={{ display: "inline", verticalAlign: "middle" }} /> Les annonces de transport sont des informations communautaires. La réservation, le paiement et le suivi GPS des véhicules ne sont pas encore activés.</p>
  </section>;
}
