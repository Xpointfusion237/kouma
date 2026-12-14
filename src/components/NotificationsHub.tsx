import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, CheckCheck, ExternalLink, RefreshCw } from "lucide-react";
import { supabase } from "../lib/supabase";

type NotificationRow = {
  id: string;
  recipient_id: string;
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

export default function NotificationsHub({ userId }: { userId: string }) {
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!supabase || !userId) return;
    setLoading(true);
    setError("");
    const { data, error: queryError } = await supabase
      .from("notifications")
      .select("id,category,event_type,title,body,action_path,created_at,read_at")
      .eq("recipient_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (queryError) {
      setError("Impossible de charger vos notifications. Réessayez.");
    } else {
      setItems((data || []) as NotificationRow[]);
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => { void load(); }, [load]);

  // Notifications en direct : la publication supabase_realtime contient déjà
  // cette table et la politique RLS limite chaque membre à ses propres lignes.
  useEffect(() => {
    const client = supabase;
    if (!client || !userId) return;

    const channel = client
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` },
        (payload) => {
          const incoming = payload.new as NotificationRow;
          if (!incoming?.id || incoming.recipient_id !== userId) return;
          setItems((current) => current.some((item) => item.id === incoming.id)
            ? current
            : [incoming, ...current].slice(0, 100));
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` },
        (payload) => {
          const updated = payload.new as NotificationRow;
          if (!updated?.id || updated.recipient_id !== userId) return;
          setItems((current) => current.map((item) => item.id === updated.id ? updated : item));
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [userId]);

  const unreadCount = useMemo(() => items.filter(item => !item.read_at).length, [items]);
  const visibleItems = useMemo(
    () => filter === "unread" ? items.filter(item => !item.read_at) : items,
    [items, filter]
  );

  const markRead = async (id: string) => {
    if (!supabase) return;
    setSaving(id);
    setError("");
    const { error: updateError } = await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", id)
      .eq("recipient_id", userId)
      .is("read_at", null);
    if (updateError) {
      setError("Le statut de lecture n'a pas pu être enregistré.");
      setSaving(null);
      return false;
    }
    const readAt = new Date().toISOString();
    setItems(current => current.map(item => item.id === id ? { ...item, read_at: readAt } : item));
    setSaving(null);
    return true;
  };

  const markAllRead = async () => {
    if (!supabase || unreadCount === 0) return;
    setSaving("all");
    setError("");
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
      setNotice("Toutes vos notifications ont été marquées comme lues.");
    }
    setSaving(null);
  };

  const localAction = (path: string | null) => !!path && path.startsWith("/") && !path.startsWith("//");

  return (
    <section className="kouma-section" id="notifications" style={{ margin: "0 0 28px", padding: 22, border: "1px solid #dce4ee", borderRadius: 18, background: "#fff" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div>
          <span style={{ color: "#1A4D8F", fontSize: 11, fontWeight: 800, letterSpacing: 1.2 }}>VOTRE ACTIVITÉ</span>
          <h2 style={{ margin: "5px 0", color: "#111827", fontSize: 23 }}>Centre de notifications</h2>
          <p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>Vos informations personnelles liées aux activités KOUMA.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={() => void load()} disabled={loading} style={actionButton}>
            <RefreshCw size={15} /> Actualiser
          </button>
          <button type="button" onClick={() => void markAllRead()} disabled={saving !== null || unreadCount === 0} style={actionButton}>
            <CheckCheck size={15} /> Tout lire
          </button>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <button type="button" onClick={() => setFilter("all")} aria-pressed={filter === "all"} style={filterButton(filter === "all")}>Toutes ({items.length})</button>
        <button type="button" onClick={() => setFilter("unread")} aria-pressed={filter === "unread"} style={filterButton(filter === "unread")}>Non lues ({unreadCount})</button>
      </div>

      {error && <p role="alert" style={{ color: "#b42318", fontSize: 13 }}>{error}</p>}
      {notice && <p role="status" style={{ color: "#17663a", fontSize: 13 }}>{notice}</p>}
      {loading ? (
        <p style={{ color: "#64748b", padding: 18 }}>Chargement de vos notifications…</p>
      ) : visibleItems.length === 0 ? (
        <div style={{ textAlign: "center", padding: "30px 12px", border: "1px dashed #cbd5e1", borderRadius: 14 }}>
          <Bell size={26} color="#64748b" />
          <h3 style={{ color: "#1f2937", margin: "10px 0 5px", fontSize: 16 }}>{filter === "unread" ? "Aucune notification non lue" : "Aucune notification pour le moment"}</h3>
          <p style={{ color: "#64748b", margin: 0, fontSize: 13 }}>Les notifications apparaîtront ici lorsqu'une activité vous concernera.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 9 }}>
          {visibleItems.map(item => (
            <article key={item.id} style={{ padding: 14, border: "1px solid #e2e8f0", borderLeft: item.read_at ? "3px solid #cbd5e1" : "3px solid #FF8C00", borderRadius: 12, background: item.read_at ? "#fff" : "#f8fafc" }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 5 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: "#1A4D8F", textTransform: "uppercase" }}>{categoryLabels[item.category] || "KOUMA"}</span>
                    {!item.read_at && <span style={{ fontSize: 10, color: "#9a4b00", background: "#fff0d9", borderRadius: 20, padding: "3px 7px", fontWeight: 700 }}>NOUVEAU</span>}
                  </div>
                  <h3 style={{ margin: "0 0 5px", color: "#111827", fontSize: 15 }}>{item.title}</h3>
                  {item.body && <p style={{ margin: "0 0 8px", color: "#475569", fontSize: 13, whiteSpace: "pre-wrap" }}>{item.body}</p>}
                  <time dateTime={item.created_at} style={{ color: "#64748b", fontSize: 11 }}>{new Date(item.created_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</time>
                  {localAction(item.action_path) && <div style={{ marginTop: 9 }}><a href={item.action_path!} onClick={(event) => { event.preventDefault(); void (async () => { if (!item.read_at) await markRead(item.id); window.location.assign(item.action_path!); })(); }} style={{ color: "#1A4D8F", fontWeight: 700, fontSize: 12, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}>Ouvrir <ExternalLink size={13} /></a></div>}
                </div>
                {!item.read_at && <button type="button" onClick={() => void markRead(item.id)} disabled={saving !== null} style={actionButton}>{saving === item.id ? "…" : "Marquer lu"}</button>}
              </div>
            </article>
          ))}
        </div>
      )}
      <p style={{ color: "#64748b", fontSize: 11, margin: "14px 0 0" }}>Seules vos notifications vous sont accessibles. Cette boîte affiche les 100 plus récentes.</p>
    </section>
  );
}

const actionButton: React.CSSProperties = {
  border: "1px solid #cbd5e1", borderRadius: 9, background: "#fff", color: "#1A4D8F",
  padding: "8px 11px", fontSize: 12, fontWeight: 700, cursor: "pointer",
  display: "inline-flex", alignItems: "center", gap: 6,
};

const filterButton = (active: boolean): React.CSSProperties => ({
  border: active ? "1px solid #1A4D8F" : "1px solid #cbd5e1",
  borderRadius: 20, background: active ? "#eaf1f9" : "#fff",
  color: active ? "#1A4D8F" : "#475569", padding: "7px 12px",
  fontSize: 12, fontWeight: 700, cursor: "pointer",
});
