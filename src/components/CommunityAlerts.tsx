import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { AlertTriangle, Bell, CheckCircle2, Clock3, MapPin, RefreshCw, ShieldCheck, Siren, XCircle }, UserRound } from "lucide-react";
import { supabase } from "../lib/supabase";

type AlertItem = {
  id: string; author_id: string; alert_type: string; title: string; description: string;
  city: string; neighborhood_id: string | null; location_label: string | null; severity: string;
  visibility: string; status: string; verification_status: string; occurred_at: string;
  expires_at: string; created_at: string;
};
type FeedbackItem = { alert_id: string; feedback_type: string };
type Props = { userId: string; neighborhoodId: string | null; isAdmin: boolean; city?: string | null };

const panel = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20 };
const field = { width: "100%", minWidth: 0, minHeight: 43, padding: "10px 12px", border: "1px solid #d7dee8", borderRadius: 8, color: "#172033", background: "#fff", font: "inherit" };
const primary = { minHeight: 42, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "10px 14px", border: 0, borderRadius: 8, color: "#fff", background: "#1a4d8f", fontWeight: 700, cursor: "pointer" } as const;
const muted = { color: "#687386", fontSize: 12, lineHeight: 1.6 };
const types = [
  ["accident", "Accident"],
  ["road_block", "Route bloquée"],
  ["public_danger", "Danger public"],
  ["missing_person", "Personne disparue"],
  ["medical_emergency", "Urgence médicale"],
  ["other", "Autre signalement"]
];
const typeLabel = (value: string) => types.find(([key]) => key === value)?.[1] || "Signalement";
const statusLabel = (value: string) => ({ open: "En cours", being_handled: "Pris en charge", resolved: "Résolu", withdrawn: "Retiré", rejected: "Rejeté", expired: "Expiré" }[value] || value);
const severityLabel = (value: string) => ({ low: "Faible", moderate: "Modérée", high: "Élevée", critical: "Critique" }[value] || value);
const verificationLabel = (value: string) => value === "officially_confirmed" ? "Confirmation officielle" : value === "community_confirmed" ? "Confirmée par la communauté" : "Non vérifiée";

export default function CommunityAlerts({ userId, neighborhoodId, isAdmin, city: profileCity }: Props) {
  const city = profileCity?.trim() || "Bouaké";
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [authors, setAuthors] = useState<Record<string, { name: string; username: string; avatarUrl: string | null }>>({});
  const [myFeedback, setMyFeedback] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("all");
  const [alertType, setAlertType] = useState("accident");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState("moderate");
  const [location, setLocation] = useState("");
  const [visibility, setVisibility] = useState(neighborhoodId ? "neighborhood" : "city");
  const [duration, setDuration] = useState("24");

  const loadData = useCallback(async () => {
    if (!supabase) { setError("Le service de données n'est pas configuré."); setLoading(false); return; }
    setLoading(true); setError("");
    const [alertResult, feedbackResult] = await Promise.all([
      supabase.from("community_alerts")
        .select("id,author_id,alert_type,title,description,city,neighborhood_id,location_label,severity,visibility,status,verification_status,occurred_at,expires_at,created_at")
        .order("created_at", { ascending: false }).limit(100),
      supabase.from("alert_feedback").select("alert_id,feedback_type").eq("user_id", userId)
    ]);
    if (alertResult.error || feedbackResult.error) setError("Certaines alertes n'ont pas pu être chargées. Actualisez ou vérifiez vos accès.");
    setAlerts(alertResult.data || []);
    const authorIds = [...new Set((alertResult.data || []).map((item: any) => item.author_id).filter(Boolean))];
    const nextAuthors: Record<string, { name: string; username: string; avatarUrl: string | null }> = {};
    if (authorIds.length) {
      const { data: profiles } = await supabase.from("discoverable_profiles").select("id,display_name,username,avatar_path").in("id", authorIds);
      const paths = [...new Set((profiles || []).map((profile: any) => profile.avatar_path).filter(Boolean))] as string[];
      const urls: Record<string, string> = {};
      if (paths.length) { const { data: signed } = await supabase.storage.from("kouma-avatars").createSignedUrls(paths, 3600); (signed || []).forEach((entry: any) => { if (entry.path && entry.signedUrl) urls[entry.path] = entry.signedUrl; }); }
      (profiles || []).forEach((profile: any) => { nextAuthors[profile.id] = { name: profile.display_name || profile.username || "Membre KOUMA", username: profile.username || "", avatarUrl: profile.avatar_path ? urls[profile.avatar_path] || null : null }; });
    }
    setAuthors(nextAuthors);
    setMyFeedback(feedbackResult.data || []);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void loadData();
    const client = supabase;
    if (!client) return;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { void loadData(); }, 350);
    };
    const channel = client.channel(`community-alerts-live:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_alerts" }, scheduleRefresh)
      .subscribe();
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      void client.removeChannel(channel);
    };
  }, [loadData, userId]);

  const visibleAlerts = useMemo(() => alerts.filter(item => {
    const active = new Date(item.expires_at).getTime() > Date.now();
    const publicStatus = item.status === "open" || item.status === "being_handled";
    const mine = item.author_id === userId;
    const adminVisible = isAdmin;
    return (active && publicStatus) || mine || adminVisible;
  }).filter(item => filter === "all" || item.alert_type === filter), [alerts, filter, isAdmin, userId]);

  async function createAlert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || saving) return;
    setSaving(true); setError(""); setNotice("");
    const expiresAt = new Date(Date.now() + Number(duration) * 60 * 60 * 1000).toISOString();
    const { error: insertError } = await supabase.from("community_alerts").insert({
      author_id: userId, alert_type: alertType, title: title.trim(), description: description.trim(),
      city, neighborhood_id: visibility === "neighborhood" ? neighborhoodId : null,
      location_label: location.trim() || null, severity, visibility, expires_at: expiresAt
    });
    if (insertError) setError("Le signalement n'a pas été publié. Vérifiez les champs et votre connexion.");
    else {
      setNotice("Signalement transmis. Il est affiché comme non vérifié jusqu'à corroboration.");
      setTitle(""); setDescription(""); setLocation(""); setSeverity("moderate");
      await loadData();
    }
    setSaving(false);
  }

  async function sendFeedback(alert: AlertItem, feedbackType: "confirm" | "outdated" | "incorrect") {
    if (!supabase || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: feedbackError } = await supabase.from("alert_feedback").insert({
      alert_id: alert.id, user_id: userId, feedback_type: feedbackType
    });
    if (feedbackError) setError(feedbackError.code === "23505" ? "Vous avez déjà transmis un retour sur cette alerte." : "Votre retour n'a pas été enregistré.");
    else { setNotice("Votre retour a été enregistré."); await loadData(); }
    setSaving(false);
  }

  async function moderate(alert: AlertItem, changes: { status?: string; verification_status?: string; resolved_at?: string | null }) {
    if (!supabase || !isAdmin || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("community_alerts")
      .update({ ...changes, updated_at: new Date().toISOString() }).eq("id", alert.id);
    if (updateError) setError("Action refusée. Vérifiez le rôle et les autorisations de modération.");
    else { setNotice("Le statut du signalement a été mis à jour."); await loadData(); }
    setSaving(false);
  }

  const labelStyle = { display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 700 } as const;
  const remaining = (value: string) => {
    const ms = new Date(value).getTime() - Date.now();
    if (ms <= 0) return "Délai dépassé";
    const hours = Math.ceil(ms / 3600000);
    return hours < 24 ? `Expire dans ${hours} h` : `Expire dans ${Math.ceil(hours / 24)} jour(s)`;
  };

  return (
    <section id="alertes-communautaires" style={{ marginTop: 36, display: "grid", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
        <div>
          <span style={{ color: "#1a4d8f", fontSize: 10, fontWeight: 800, letterSpacing: ".15em" }}>INFORMATION DE PROXIMITÉ · {city.toLocaleUpperCase("fr")}</span>
          <h2 style={{ margin: "7px 0 5px", color: "#172033", font: "800 26px Manrope, sans-serif" }}>Alertes communautaires</h2>
          <p style={{ ...muted, margin: 0 }}>Des signalements datés, localisés et soumis aux retours de la communauté.</p>
        </div>
        <button type="button" onClick={() => void loadData()} disabled={loading} style={{ ...primary, background: "#eef3f8", color: "#1a4d8f" }}><RefreshCw size={15} /> Actualiser</button>
      </div>

      <div style={{ padding: 13, borderRadius: 10, background: "#fff8e9", border: "1px solid #f1dfb7", color: "#74551a", display: "flex", gap: 9, alignItems: "start", fontSize: 12, lineHeight: 1.6 }}>
        <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>KOUMA ne remplace pas les services d'urgence. En cas de danger immédiat, contactez les autorités ou les secours compétents. Une alerte communautaire n'est pas une confirmation officielle.</span>
      </div>
      {error && <p role="alert" style={{ margin: 0, padding: 12, borderRadius: 8, color: "#9b2626", background: "#fff0f0", fontSize: 13 }}>{error}</p>}
      {notice && <p role="status" style={{ margin: 0, padding: 12, borderRadius: 8, color: "#17633c", background: "#edf8f1", fontSize: 13 }}>{notice}</p>}

      <section style={panel}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#1a4d8f" }}><Siren size={19} /><strong>Signaler un événement</strong></div>
        <p style={muted}>Décrivez des faits observés. N'ajoutez pas de numéro privé, d'adresse personnelle complète, ni de photo ou identité d'une personne disparue sans autorisation.</p>
        <form onSubmit={createAlert} style={{ display: "grid", gap: 11 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))", gap: 10 }}>
            <label style={labelStyle}>Type de signalement
              <select value={alertType} onChange={e => setAlertType(e.target.value)} style={field}>{types.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
            </label>
            <label style={labelStyle}>Niveau de gravité
              <select value={severity} onChange={e => setSeverity(e.target.value)} style={field}><option value="low">Faible</option><option value="moderate">Modérée</option><option value="high">Élevée</option><option value="critical">Critique</option></select>
            </label>
          </div>
          <label style={labelStyle}>Titre
            <input required minLength={5} maxLength={120} value={title} onChange={e => setTitle(e.target.value)} placeholder="Ex. Route bloquée près du marché…" style={field} />
          </label>
          <label style={labelStyle}>Description factuelle
            <textarea required minLength={10} maxLength={2000} rows={4} value={description} onChange={e => setDescription(e.target.value)} placeholder="Que se passe-t-il ? Depuis quand ? Quels repères publics permettent de localiser l'événement ?" style={{ ...field, resize: "vertical" }} />
          </label>
          <label style={labelStyle}>Lieu ou repère public <span style={{ fontWeight: 400, color: "#8791a0" }}>Facultatif, 160 caractères maximum</span>
            <input maxLength={160} value={location} onChange={e => setLocation(e.target.value)} placeholder="Ex. Carrefour de la mairie, votre ville" style={field} />
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,180px),1fr))", gap: 10 }}>
            <label style={labelStyle}>Diffusion
              <select value={visibility} onChange={e => setVisibility(e.target.value)} style={field}>
                <option value="city">Toute la ville</option>
                <option value="neighborhood" disabled={!neighborhoodId}>Mon quartier</option>
              </select>
            </label>
            <label style={labelStyle}>Durée de publication
              <select value={duration} onChange={e => setDuration(e.target.value)} style={field}><option value="1">1 heure</option><option value="6">6 heures</option><option value="24">24 heures</option><option value="72">3 jours</option><option value="168">7 jours</option></select>
            </label>
          </div>
          <button type="submit" disabled={saving} style={{ ...primary, opacity: saving ? .6 : 1 }}><Bell size={16} /> {saving ? "Envoi…" : "Publier le signalement"}</button>
        </form>
      </section>

      <section style={panel}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div><strong style={{ color: "#172033" }}>Fil des alertes</strong><p style={{ ...muted, margin: "4px 0 0" }}>Les alertes expirées ne sont plus affichées au public.</p></div>
          <select aria-label="Filtrer les alertes" value={filter} onChange={e => setFilter(e.target.value)} style={{ ...field, width: "auto", minWidth: 180 }}>
            <option value="all">Tous les types</option>{types.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        {loading ? <p style={muted}>Chargement des alertes…</p> : visibleAlerts.length === 0 ? <p style={{ ...muted, padding: 14, background: "#f5f7fa", borderRadius: 8 }}>Aucune alerte accessible pour ce filtre. Les signalements apparaîtront lorsqu'ils seront publiés.</p> :
          <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
            {visibleAlerts.map(alert => {
              const feedback = myFeedback.find(item => item.alert_id === alert.id);
              const active = new Date(alert.expires_at).getTime() > Date.now() && ["open", "being_handled"].includes(alert.status);
              const own = alert.author_id === userId;
              return <article key={alert.id} style={{ padding: 15, border: "1px solid #e5eaf0", borderRadius: 11, display: "grid", gap: 9 }}>
                <div style={{ display: "flex", alignItems: "start", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
                      <span style={{ color: "#1a4d8f", fontSize: 10, fontWeight: 800 }}>{typeLabel(alert.alert_type).toUpperCase()}</span>
                      <span style={{ color: alert.severity === "critical" || alert.severity === "high" ? "#a33a32" : "#687386", fontSize: 10, fontWeight: 700 }}>{severityLabel(alert.severity)}</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7 }}>{authors[alert.author_id]?.avatarUrl ? <img src={authors[alert.author_id].avatarUrl!} alt="" style={{ width: 30, height: 30, borderRadius: "50%", objectFit: "cover" }} /> : <span style={{ width: 30, height: 30, borderRadius: "50%", display: "grid", placeItems: "center", background: "#edf3fa", color: "#1a4d8f" }}><UserRound size={15} /></span>}<span style={{ fontSize: 12, color: "#475467" }}><strong style={{ display: "block", color: "#172033" }}>{authors[alert.author_id]?.name || "Membre KOUMA"}</strong>{authors[alert.author_id]?.username ? `@${authors[alert.author_id].username}` : "Profil public non renseigné"}</span></div><h3 style={{ margin: "5px 0 3px", color: "#172033", fontSize: 16 }}>{alert.title}</h3>
                  </div>
                  <span style={{ padding: "5px 8px", borderRadius: 20, background: active ? "#edf8f1" : "#f1f3f6", color: active ? "#17633c" : "#687386", fontSize: 10, fontWeight: 700 }}>{statusLabel(alert.status)}</span>
                </div>
                <p style={{ margin: 0, color: "#4d596b", fontSize: 13, lineHeight: 1.65, whiteSpace: "pre-wrap" }}>{alert.description}</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 12, color: "#687386", fontSize: 11 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><MapPin size={13} /> {alert.location_label || alert.city}</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Clock3 size={13} /> {remaining(alert.expires_at)}</span>
                  <span>{new Date(alert.created_at).toLocaleString("fr-FR")}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", color: alert.verification_status === "unverified" ? "#8a5a12" : "#17633c", fontSize: 11 }}>
                  {alert.verification_status === "unverified" ? <AlertTriangle size={14} /> : <ShieldCheck size={14} />}
                  {verificationLabel(alert.verification_status)}
                </div>
                {active && !own && <div style={{ display: "flex", flexWrap: "wrap", gap: 7, borderTop: "1px solid #edf0f4", paddingTop: 10 }}>
                  <button type="button" disabled={saving || !!feedback} onClick={() => void sendFeedback(alert, "confirm")} style={{ ...primary, minHeight: 34, padding: "7px 10px", fontSize: 11, background: "#edf8f1", color: "#17633c" }}><CheckCircle2 size={14} /> Confirmer</button>
                  <button type="button" disabled={saving || !!feedback} onClick={() => void sendFeedback(alert, "outdated")} style={{ ...primary, minHeight: 34, padding: "7px 10px", fontSize: 11, background: "#f1f3f6", color: "#4d596b" }}><Clock3 size={14} /> Déjà terminé</button>
                  <button type="button" disabled={saving || !!feedback} onClick={() => void sendFeedback(alert, "incorrect")} style={{ ...primary, minHeight: 34, padding: "7px 10px", fontSize: 11, background: "#fff0f0", color: "#9b2626" }}><XCircle size={14} /> Information incorrecte</button>
                  {feedback && <small style={{ color: "#687386" }}>Votre retour : {feedback.feedback_type === "confirm" ? "confirmé" : feedback.feedback_type === "outdated" ? "déjà terminé" : "incorrect"}</small>}
                </div>}
                {own && alert.status === "open" && <button type="button" disabled={saving} onClick={() => void moderate(alert, { status: "withdrawn" })} style={{ justifySelf: "start", border: "1px solid #d7dee8", background: "#fff", borderRadius: 7, padding: "7px 10px", color: "#4d596b", cursor: "pointer", fontSize: 11 }}>Retirer mon signalement</button>}
                {isAdmin && <div style={{ display: "flex", flexWrap: "wrap", gap: 7, borderTop: "1px solid #edf0f4", paddingTop: 10 }}>
                  {alert.verification_status === "unverified" && <button type="button" disabled={saving} onClick={() => void moderate(alert, { verification_status: "community_confirmed" })} style={{ ...primary, minHeight: 34, padding: "7px 10px", fontSize: 11 }}><ShieldCheck size={14} /> Confirmer par modération</button>}
                  {alert.status === "open" && <button type="button" disabled={saving} onClick={() => void moderate(alert, { status: "being_handled" })} style={{ ...primary, minHeight: 34, padding: "7px 10px", fontSize: 11, background: "#eef3f8", color: "#1a4d8f" }}>Prise en charge</button>}
                  {["open", "being_handled"].includes(alert.status) && <button type="button" disabled={saving} onClick={() => void moderate(alert, { status: "resolved", resolved_at: new Date().toISOString() })} style={{ ...primary, minHeight: 34, padding: "7px 10px", fontSize: 11, background: "#edf8f1", color: "#17633c" }}>Marquer résolue</button>}
                  {alert.status === "open" && <button type="button" disabled={saving} onClick={() => void moderate(alert, { status: "rejected" })} style={{ ...primary, minHeight: 34, padding: "7px 10px", fontSize: 11, background: "#fff0f0", color: "#9b2626" }}>Rejeter</button>}
                </div>}
              </article>;
            })}
          </div>}
      </section>
      <p style={{ ...muted, margin: 0 }}>Les retours de la communauté sont limités à un par membre et par alerte. La confirmation officielle reste réservée aux informations vérifiées auprès d'une source compétente.</p>
    </section>
  );
}
