import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, Check, CheckCheck, ExternalLink, RefreshCw, Trash2, UserRound } from "lucide-react";
import { supabase } from "../lib/supabase";

type NotificationRow = {
  id: string;
  recipient_id: string;
  actor_id: string | null;
  category: string;
  event_type: string;
  title: string;
  body: string;
  action_path: string | null;
  created_at: string;
  read_at: string | null;
};

const categoryLabels: Record<string, string> = {
  messages: "Messages",
  services: "Services",
  solidarity: "Entraide",
  alerts: "Alertes",
  mobility: "Mobilité",
  market: "Marché",
  opportunities: "Opportunités",
  knowledge: "Savoirs pratiques",
  trust: "Confiance & sécurité",
  community: "Communauté",
  system: "Système",
};

type Filter = "all" | "unread";
type NotificationPreferences = { in_app_enabled: boolean; category_settings: Record<string, boolean>; muted_until: string | null };
type ActorProfile = { id: string; display_name: string | null; username: string | null; avatar_path: string | null; is_discoverable: boolean };
const preferenceCategories = Object.keys(categoryLabels);

export default function NotificationsHub({ userId }: { userId: string }) {
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [actors, setActors] = useState<Record<string, { name: string; username: string | null; avatarUrl: string | null }>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [category, setCategory] = useState("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [preferences, setPreferences] = useState<NotificationPreferences>({ in_app_enabled: true, category_settings: {}, muted_until: null });
  const [preferencesSaving, setPreferencesSaving] = useState(false);

  const load = useCallback(async () => {
    if (!supabase || !userId) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const { data, error: queryError } = await supabase
      .from("notifications")
      .select("id,recipient_id,actor_id,category,event_type,title,body,action_path,created_at,read_at")
      .eq("recipient_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (queryError) {
      setError("Impossible de charger vos notifications. Vérifiez votre connexion puis réessayez.");
    } else {
      const rows = (data || []) as NotificationRow[];
      setItems(rows);
      const actorIds = [...new Set(rows.filter(row => row.event_type === "member_followed" && row.actor_id).map(row => row.actor_id!))];
      if (actorIds.length) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id,display_name,username,avatar_path,is_discoverable")
          .in("id", actorIds)
          .eq("is_discoverable", true);
        const visibleProfiles = (profiles || []) as ActorProfile[];
        const avatarEntries = await Promise.all(visibleProfiles.filter(profile => profile.avatar_path).map(async profile => {
          const { data: avatar } = await supabase!.storage.from("kouma-avatars").createSignedUrl(profile.avatar_path!, 3600);
          return [profile.id, avatar?.signedUrl || null] as const;
        }));
        const avatarMap = Object.fromEntries(avatarEntries);
        setActors(Object.fromEntries(visibleProfiles.map(profile => [profile.id, {
          name: profile.display_name || (profile.username ? "@" + profile.username : "Un membre KOUMA"),
          username: profile.username,
          avatarUrl: avatarMap[profile.id] || null
        }])));
      } else {
        setActors({});
      }
    }
    const { data: preferenceData, error: preferenceError } = await supabase
      .from("notification_preferences")
      .select("in_app_enabled,category_settings,muted_until")
      .eq("user_id", userId)
      .maybeSingle();
    if (preferenceError) {
      setError("Vos préférences de notification n'ont pas pu être chargées.");
    } else if (preferenceData) {
      setPreferences({
        in_app_enabled: preferenceData.in_app_enabled,
        category_settings: (preferenceData.category_settings || {}) as Record<string, boolean>,
        muted_until: preferenceData.muted_until
      });
    } else {
      setPreferences({ in_app_enabled: true, category_settings: {}, muted_until: null });
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId) return;
    const channel = client
      .channel(`notifications-inbox:${userId}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}`
      }, (payload) => {
        if (payload.eventType === "DELETE") {
          const removed = payload.old as Partial<NotificationRow>;
          if (removed.id) setItems(current => current.filter(item => item.id !== removed.id));
          else void load();
          return;
        }
        const incoming = payload.new as NotificationRow;
        if (!incoming?.id || incoming.recipient_id !== userId) return;
        if (incoming.event_type === "member_followed" && incoming.actor_id) void load();
        setItems(current => {
          const exists = current.some(item => item.id === incoming.id);
          const next = exists
            ? current.map(item => item.id === incoming.id ? incoming : item)
            : [incoming, ...current];
          return next.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 100);
        });
      })
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [userId, load]);

  const unreadCount = useMemo(() => items.filter(item => !item.read_at).length, [items]);
  const categories = useMemo(() => [...new Set(items.map(item => item.category))].sort(), [items]);
  const visibleItems = useMemo(() => items.filter(item =>
    (filter === "all" || !item.read_at) && (category === "all" || item.category === category)
  ), [items, filter, category]);

  const markRead = async (id: string, read: boolean) => {
    if (!supabase || saving) return false;
    setSaving(id);
    setError("");
    setNotice("");
    const readAt = read ? new Date().toISOString() : null;
    const { data, error: updateError } = await supabase
      .from("notifications")
      .update({ read_at: readAt })
      .eq("id", id)
      .eq("recipient_id", userId)
      .select("id")
      .maybeSingle();
    if (updateError || !data) {
      setError("Le statut de lecture n'a pas pu être enregistré.");
      setSaving(null);
      return false;
    }
    setItems(current => current.map(item => item.id === id ? { ...item, read_at: readAt } : item));
    setSaving(null);
    return true;
  };

  const markAllRead = async () => {
    if (!supabase || unreadCount === 0 || saving) return;
    setSaving("all");
    setError("");
    setNotice("");
    const readAt = new Date().toISOString();
    const { error: updateError } = await supabase
      .from("notifications")
      .update({ read_at: readAt })
      .eq("recipient_id", userId)
      .is("read_at", null);
    if (updateError) {
      setError("Impossible de marquer toutes les notifications comme lues.");
    } else {
      setItems(current => current.map(item => item.read_at ? item : { ...item, read_at: readAt }));
      setNotice("Toutes vos notifications non lues ont été marquées comme lues.");
    }
    setSaving(null);
  };

  const deleteOne = async (item: NotificationRow) => {
    if (!supabase || saving) return;
    if (!window.confirm("Supprimer définitivement cette notification ?")) return;
    setSaving(item.id);
    setError("");
    setNotice("");
    const { data, error: deleteError } = await supabase
      .from("notifications")
      .delete()
      .eq("id", item.id)
      .eq("recipient_id", userId)
      .select("id")
      .maybeSingle();
    if (deleteError || !data) {
      setError("Cette notification n'a pas pu être supprimée.");
    } else {
      setItems(current => current.filter(row => row.id !== item.id));
      setNotice("Notification supprimée.");
    }
    setSaving(null);
  };

  const clearRead = async () => {
    if (!supabase || saving || !items.some(item => item.read_at)) return;
    if (!window.confirm("Supprimer définitivement toutes les notifications déjà lues de cette liste ?")) return;
    setSaving("clear");
    setError("");
    setNotice("");
    const { data, error: deleteError } = await supabase
      .from("notifications")
      .delete()
      .eq("recipient_id", userId)
      .not("read_at", "is", null)
      .select("id");
    if (deleteError) {
      setError("Impossible de supprimer les notifications lues.");
    } else {
      const deleted = new Set((data || []).map(row => row.id));
      setItems(current => current.filter(item => !deleted.has(item.id)));
      setNotice(`${deleted.size} notification(s) lue(s) supprimée(s).`);
    }
    setSaving(null);
  };

  const savePreferences = async (next: NotificationPreferences) => {
    if (!supabase || preferencesSaving) return;
    setPreferencesSaving(true);
    setError("");
    setNotice("");
    const { error: saveError } = await supabase
      .from("notification_preferences")
      .upsert({
        user_id: userId,
        in_app_enabled: next.in_app_enabled,
        category_settings: next.category_settings,
        muted_until: next.muted_until,
        updated_at: new Date().toISOString()
      }, { onConflict: "user_id" });
    if (saveError) {
      setError("Impossible d'enregistrer vos préférences. Réessayez.");
    } else {
      setPreferences(next);
      setNotice("Préférences de notification enregistrées.");
    }
    setPreferencesSaving(false);
  };

  const localAction = (path: string | null) => !!path && path.startsWith("/") && !path.startsWith("//");

  return (
    <section className="kouma-section" id="notifications" style={{ margin: "0 0 28px", padding: 22, border: "1px solid #dce4ee", borderRadius: 18, background: "#fff" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div>
          <span style={{ color: "#1A4D8F", fontSize: 11, fontWeight: 800, letterSpacing: 1.2 }}>VOTRE ACTIVITÉ</span>
          <h2 style={{ margin: "5px 0", color: "#111827", fontSize: 23 }}>Centre de notifications</h2>
          <p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>Suivez les réactions, les commentaires, les abonnements et les activités qui vous concernent.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={() => void load()} disabled={loading || saving !== null} style={actionButton}>
            <RefreshCw size={15} /> Actualiser
          </button>
          <button type="button" onClick={() => void markAllRead()} disabled={saving !== null || unreadCount === 0} style={actionButton}>
            <CheckCheck size={15} /> Tout lire
          </button>
          <button type="button" onClick={() => void clearRead()} disabled={saving !== null || !items.some(item => item.read_at)} style={dangerButton}>
            <Trash2 size={14} /> Effacer les lues
          </button>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <button type="button" onClick={() => setFilter("all")} aria-pressed={filter === "all"} style={filterButton(filter === "all")}>Toutes ({items.length})</button>
        <button type="button" onClick={() => setFilter("unread")} aria-pressed={filter === "unread"} style={filterButton(filter === "unread")}>Non lues ({unreadCount})</button>
      </div>

      {categories.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", marginBottom: 15 }}>
          <span style={{ color: "#64748b", fontSize: 12, fontWeight: 700 }}>Catégorie :</span>
          <button type="button" onClick={() => setCategory("all")} aria-pressed={category === "all"} style={filterButton(category === "all")}>Toutes</button>
          {categories.map(value => (
            <button key={value} type="button" onClick={() => setCategory(value)} aria-pressed={category === value} style={filterButton(category === value)}>
              {categoryLabels[value] || "KOUMA"}
            </button>
          ))}
        </div>
      )}

      <details style={{ margin: "0 0 16px", border: "1px solid #e2e8f0", borderRadius: 12, padding: 13 }}>
        <summary style={{ cursor: "pointer", color: "#1A4D8F", fontWeight: 800, fontSize: 13 }}>Préférences de notification</summary>
        <div style={{ display: "grid", gap: 11, marginTop: 13 }}>
          <label style={preferenceRow}>
            <span><strong>Notifications dans KOUMA</strong><small style={preferenceHint}>Activer ou suspendre toutes les notifications de cette boîte.</small></span>
            <input type="checkbox" checked={preferences.in_app_enabled} disabled={preferencesSaving} onChange={event => void savePreferences({ ...preferences, in_app_enabled: event.target.checked })} />
          </label>
          <div>
            <strong style={{ color: "#334155", fontSize: 12 }}>Choisir les catégories reçues</strong>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 8, marginTop: 8 }}>
              {preferenceCategories.map(key => (
                <label key={key} style={preferenceRow}>
                  <span style={{ fontSize: 12 }}>{categoryLabels[key]}</span>
                  <input type="checkbox" checked={preferences.category_settings[key] !== false} disabled={preferencesSaving || !preferences.in_app_enabled} onChange={event => void savePreferences({ ...preferences, category_settings: { ...preferences.category_settings, [key]: event.target.checked } })} />
                </label>
              ))}
            </div>
          </div>
          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <span><strong style={{ fontSize: 12, color: "#334155" }}>Mettre en pause</strong><small style={preferenceHint}>Suspendre temporairement toutes les catégories.</small></span>
            <select value={preferences.muted_until && Date.parse(preferences.muted_until) > Date.now() ? (Date.parse(preferences.muted_until) - Date.now() <= 3600000 ? "1" : Date.parse(preferences.muted_until) - Date.now() <= 28800000 ? "8" : "24") : "0"} disabled={preferencesSaving || !preferences.in_app_enabled} onChange={event => {
              const hours = Number(event.target.value);
              const muted_until = hours ? new Date(Date.now() + hours * 3600000).toISOString() : null;
              void savePreferences({ ...preferences, muted_until });
            }} style={{ border: "1px solid #cbd5e1", borderRadius: 8, padding: "7px 9px", color: "#1f2937", background: "#fff" }}>
              <option value="0">Aucune pause</option><option value="1">1 heure</option><option value="8">8 heures</option><option value="24">24 heures</option>
            </select>
          </label>
          {preferencesSaving && <small style={{ color: "#64748b" }}>Enregistrement…</small>}
        </div>
      </details>

      {error && <p role="alert" style={{ color: "#b42318", fontSize: 13 }}>{error}</p>}
      {notice && <p role="status" style={{ color: "#17663a", fontSize: 13 }}>{notice}</p>}
      {loading ? (
        <p style={{ color: "#64748b", padding: 18 }}>Chargement de vos notifications…</p>
      ) : visibleItems.length === 0 ? (
        <div style={{ textAlign: "center", padding: "30px 12px", border: "1px dashed #cbd5e1", borderRadius: 14 }}>
          <Bell size={26} color="#64748b" />
          <h3 style={{ color: "#1f2937", margin: "10px 0 5px", fontSize: 16 }}>
            {filter === "unread" ? "Aucune notification non lue" : "Aucune notification dans cette sélection"}
          </h3>
          <p style={{ color: "#64748b", margin: 0, fontSize: 13 }}>Les nouvelles informations apparaîtront ici automatiquement.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 9 }}>
          {visibleItems.map(item => (
            <article key={item.id} style={{ padding: 14, border: "1px solid #e2e8f0", borderLeft: item.read_at ? "3px solid #cbd5e1" : "3px solid #FF8C00", borderRadius: 12, background: item.read_at ? "#fff" : "#f8fafc" }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 5 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: "#1A4D8F", textTransform: "uppercase" }}>{categoryLabels[item.category] || "KOUMA"}</span>
                    {!item.read_at && <span style={{ fontSize: 10, color: "#9a4b00", background: "#fff0d9", borderRadius: 20, padding: "3px 7px", fontWeight: 700 }}>NOUVEAU</span>}
                  </div>
                  {item.event_type === "member_followed" && item.actor_id && (
                    <div style={{ display: "flex", alignItems: "center", gap: 9, margin: "3px 0 8px" }}>
                      <span style={{ width: 34, height: 34, borderRadius: "50%", overflow: "hidden", display: "grid", placeItems: "center", flex: "0 0 34px", background: "#eaf0f7", color: "#1A4D8F" }}>
                        {actors[item.actor_id]?.avatarUrl ? <img src={actors[item.actor_id].avatarUrl!} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <UserRound size={17} />}
                      </span>
                      <span style={{ minWidth: 0 }}>
                        <strong style={{ display: "block", color: "#172033", fontSize: 13 }}>{actors[item.actor_id]?.name || "Un membre KOUMA"}</strong>
                        {actors[item.actor_id]?.username && <small style={{ color: "#64748b", fontSize: 11 }}>@{actors[item.actor_id].username}</small>}
                      </span>
                    </div>
                  )}
                  <h3 style={{ margin: "0 0 5px", color: "#111827", fontSize: 15 }}>{item.title}</h3>
                  {item.body && <p style={{ margin: "0 0 8px", color: "#475569", fontSize: 13, whiteSpace: "pre-wrap" }}>{item.body}</p>}
                  <time dateTime={item.created_at} style={{ color: "#64748b", fontSize: 11 }}>{new Date(item.created_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</time>
                  {localAction(item.action_path) && (
                    <div style={{ marginTop: 9 }}>
                      <a href={item.action_path!} onClick={async event => {
                        event.preventDefault();
                        if (!item.read_at && !(await markRead(item.id, true))) return;
                        window.location.assign(item.action_path!);
                      }} style={{ color: "#1A4D8F", fontWeight: 700, fontSize: 12, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}>
                        Ouvrir <ExternalLink size={13} />
                      </a>
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end" }}>
                  <button type="button" onClick={() => void markRead(item.id, !item.read_at)} disabled={saving !== null} aria-label={item.read_at ? "Marquer comme non lue" : "Marquer comme lue"} title={item.read_at ? "Marquer non lue" : "Marquer comme lue"} style={iconButton}>
                    {saving === item.id ? "…" : item.read_at ? <Bell size={15} /> : <Check size={15} />}
                  </button>
                  <button type="button" onClick={() => void deleteOne(item)} disabled={saving !== null} aria-label="Supprimer la notification" title="Supprimer" style={iconDangerButton}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <p style={{ color: "#64748b", fontSize: 11, margin: "14px 0 0" }}>Les 100 notifications les plus récentes sont affichées. Vous pouvez supprimer vos notifications sans affecter celles des autres membres.</p>
    </section>
  );
}

const actionButton: React.CSSProperties = {
  border: "1px solid #cbd5e1", borderRadius: 9, background: "#fff", color: "#1A4D8F",
  padding: "8px 11px", fontSize: 12, fontWeight: 700, cursor: "pointer",
  display: "inline-flex", alignItems: "center", gap: 6,
};
const dangerButton: React.CSSProperties = {
  ...actionButton, color: "#b42318", borderColor: "#f1c6c3",
};
const iconButton: React.CSSProperties = {
  border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", color: "#1A4D8F",
  width: 32, height: 32, display: "grid", placeItems: "center", cursor: "pointer",
};
const iconDangerButton: React.CSSProperties = {
  ...iconButton, color: "#b42318", borderColor: "#f1c6c3",
};
const filterButton = (active: boolean): React.CSSProperties => ({
  border: active ? "1px solid #1A4D8F" : "1px solid #cbd5e1",
  borderRadius: 20, background: active ? "#eaf1f9" : "#fff",
  color: active ? "#1A4D8F" : "#475569", padding: "7px 12px",
  fontSize: 12, fontWeight: 700, cursor: "pointer",
});

const preferenceRow: React.CSSProperties = {
  display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
  border: "1px solid #e2e8f0", borderRadius: 9, padding: "8px 10px", color: "#334155",
};
const preferenceHint: React.CSSProperties = {
  display: "block", color: "#64748b", fontSize: 11, fontWeight: 400, marginTop: 3,
};
