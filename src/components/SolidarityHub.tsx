import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { CheckCircle2, HandHeart, Plus, RefreshCw, Send, XCircle }, UserRound } from "lucide-react";
import { supabase } from "../lib/supabase";

type Post = {
  id: string; author_id: string; post_type: "request" | "offer"; category: string;
  title: string; description: string; city: string; neighborhood_id: string | null;
  urgency: "low" | "normal" | "urgent"; visibility: "city" | "neighborhood" | "private";
  status: "open" | "in_progress" | "fulfilled" | "closed" | "moderated";
  needed_by: string | null; expires_at: string | null; created_at: string;
};
type Response = {
  id: string; post_id: string; responder_id: string;
  response_type: "offer_help" | "ask_details"; message: string;
  status: "pending" | "accepted" | "declined" | "withdrawn"; created_at: string;
};

const categories = [
  ["food", "Alimentation"], ["clothing", "Vêtements"], ["school_supplies", "Fournitures scolaires"],
  ["transport", "Transport"], ["skills", "Compétences et services"], ["equipment", "Matériel et équipement"],
  ["household", "Maison et quotidien"], ["other", "Autre"]
] as const;
const panel = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20 };
const field = { width: "100%", minWidth: 0, minHeight: 42, padding: "10px 12px", border: "1px solid #d7dee8", borderRadius: 8, color: "#172033", background: "#fff", font: "inherit" };
const primary = { minHeight: 40, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "9px 13px", border: 0, borderRadius: 8, color: "#fff", background: "#1a4d8f", fontWeight: 700, cursor: "pointer" };
const muted = { color: "#687386", fontSize: 12, lineHeight: 1.6 };
const label = { display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 700 } as const;

type Props = { userId: string; neighborhoodId: string | null; city?: string | null };

export default function SolidarityHub({ userId, neighborhoodId, city: profileCity }: Props) {
  const city = profileCity?.trim() || "Bouaké";
  const [posts, setPosts] = useState<Post[]>([]);
  const [authors, setAuthors] = useState<Record<string, { name: string; username: string; avatarUrl: string | null }>>({});
  const [responses, setResponses] = useState<Response[]>([]);
  const [postType, setPostType] = useState<"request" | "offer">("request");
  const [category, setCategory] = useState("food");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [urgency, setUrgency] = useState<"low" | "normal" | "urgent">("normal");
  const [visibility, setVisibility] = useState<"city" | "neighborhood">("city");
  const [neededBy, setNeededBy] = useState("");
  const [target, setTarget] = useState<Post | null>(null);
  const [responseMessage, setResponseMessage] = useState("");
  const [responseType, setResponseType] = useState<"offer_help" | "ask_details">("offer_help");
  const [filter, setFilter] = useState<"all" | "request" | "offer">("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    if (!supabase) { setError("Le service de données n'est pas configuré."); setLoading(false); return; }
    setLoading(true);
    setError("");
    const [postResult, responseResult] = await Promise.all([
      supabase.from("solidarity_posts")
        .select("id,author_id,post_type,category,title,description,city,neighborhood_id,urgency,visibility,status,needed_by,expires_at,created_at")
        .order("created_at", { ascending: false }).limit(100),
      supabase.from("solidarity_responses")
        .select("id,post_id,responder_id,response_type,message,status,created_at")
        .order("created_at", { ascending: false }).limit(200)
    ]);
    if (postResult.error || responseResult.error) setError("Chargement impossible. Vérifiez les droits d'accès puis actualisez.");
    setPosts(postResult.data || []);
    const authorIds = [...new Set((postResult.data || []).map((item: any) => item.author_id).filter(Boolean))];
    const nextAuthors: Record<string, { name: string; username: string; avatarUrl: string | null }> = {};
    if (authorIds.length) {
      const { data: profiles } = await supabase.from("discoverable_profiles").select("id,display_name,username,avatar_path").in("id", authorIds);
      const paths = [...new Set((profiles || []).map((profile: any) => profile.avatar_path).filter(Boolean))] as string[];
      const urls: Record<string, string> = {};
      if (paths.length) { const { data: signed } = await supabase.storage.from("kouma-avatars").createSignedUrls(paths, 3600); (signed || []).forEach((entry: any) => { if (entry.path && entry.signedUrl) urls[entry.path] = entry.signedUrl; }); }
      (profiles || []).forEach((profile: any) => { nextAuthors[profile.id] = { name: profile.display_name || profile.username || "Membre KOUMA", username: profile.username || "", avatarUrl: profile.avatar_path ? urls[profile.avatar_path] || null : null }; });
    }
    setAuthors(nextAuthors);
    setResponses(responseResult.data || []);
    setLoading(false);
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  // Les nouvelles demandes et réponses remontent sans rechargement manuel.
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const channel = client
      .channel(`solidarity-live:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "solidarity_posts" }, () => {
        void loadData();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "solidarity_responses" }, () => {
        void loadData();
      })
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [userId, loadData]);

  const visiblePosts = useMemo(
    () => posts.filter(post => filter === "all" || post.post_type === filter),
    [posts, filter]
  );
  const myResponses = useMemo(() => responses.filter(item => item.responder_id === userId), [responses, userId]);
  const myPosts = useMemo(() => posts.filter(item => item.author_id === userId), [posts, userId]);
  const categoryLabel = (value: string) => categories.find(item => item[0] === value)?.[1] || "Autre";
  const statusLabel = (value: Post["status"]) => ({
    open: "Ouverte", in_progress: "En cours", fulfilled: "Pourvue", closed: "Clôturée", moderated: "Masquée"
  }[value]);

  async function createPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("solidarity_posts").insert({
      author_id: userId, post_type: postType, category, title: title.trim(),
      description: description.trim(), city, neighborhood_id: neighborhoodId,
      urgency, visibility, needed_by: neededBy || null, status: "open"
    });
    if (insertError) setError("Publication refusée. Vérifiez les champs et réessayez.");
    else {
      setNotice("Votre publication d'entraide est en ligne.");
      setTitle(""); setDescription(""); setNeededBy(""); setUrgency("normal"); setVisibility("city");
      await loadData();
    }
    setSaving(false);
  }

  async function sendResponse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !target || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("solidarity_responses").insert({
      post_id: target.id, responder_id: userId, response_type: responseType, message: responseMessage.trim()
    });
    if (insertError) setError(insertError.code === "23505" ? "Vous avez déjà répondu à cette publication." : "Votre réponse n'a pas pu être envoyée. La publication est peut-être clôturée.");
    else {
      setNotice("Votre réponse a été transmise à l'auteur.");
      setTarget(null); setResponseMessage("");
      await loadData();
    }
    setSaving(false);
  }

  async function closePost(post: Post, status: "fulfilled" | "closed") {
    if (!supabase || saving || post.author_id !== userId) return;
    setSaving(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("solidarity_posts")
      .update({ status, updated_at: new Date().toISOString() }).eq("id", post.id).eq("author_id", userId);
    if (updateError) setError("La mise à jour du statut a échoué.");
    else { setNotice(status === "fulfilled" ? "Publication marquée comme pourvue." : "Publication clôturée."); await loadData(); }
    setSaving(false);
  }

  async function withdrawResponse(response: Response) {
    if (!supabase || saving || response.status !== "pending") return;
    setSaving(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("solidarity_responses")
      .update({ status: "withdrawn" }).eq("id", response.id).eq("responder_id", userId);
    if (updateError) setError("Impossible de retirer cette réponse.");
    else { setNotice("Votre réponse a été retirée."); await loadData(); }
    setSaving(false);
  }

  return (
    <section id="entraide" style={{ marginTop: 36, display: "grid", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
        <div>
          <span style={{ color: "#1a4d8f", fontSize: 10, fontWeight: 800, letterSpacing: ".15em" }}>SOLIDARITÉ LOCALE · {city.toLocaleUpperCase("fr")}</span>
          <h2 style={{ margin: "7px 0 5px", color: "#172033", font: "800 26px Manrope, sans-serif" }}>Entraide communautaire</h2>
          <p style={{ ...muted, margin: 0 }}>Demander ou proposer une aide concrète, sans portefeuille ni paiement intégré.</p>
        </div>
        <button type="button" onClick={() => void loadData()} disabled={loading} style={{ ...primary, background: "#eef3f8", color: "#1a4d8f" }}><RefreshCw size={15} /> Actualiser</button>
      </div>

      {error && <p role="alert" style={{ margin: 0, padding: 12, borderRadius: 8, color: "#9b2626", background: "#fff0f0", fontSize: 13 }}>{error}</p>}
      {notice && <p role="status" style={{ margin: 0, padding: 12, borderRadius: 8, color: "#17633c", background: "#edf8f1", fontSize: 13 }}>{notice}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))", gap: 16 }}>
        <section style={panel}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#1a4d8f" }}><Plus size={19} /><strong>Publier une demande ou une offre</strong></div>
          <p style={muted}>Décrivez un besoin ou une aide que vous pouvez réellement apporter. N'indiquez pas de données personnelles sensibles.</p>
          <form onSubmit={createPost} style={{ display: "grid", gap: 11 }}>
            <label style={label}>Type de publication
              <select value={postType} onChange={event => setPostType(event.target.value as "request" | "offer")} style={field}>
                <option value="request">Je demande de l'aide</option><option value="offer">Je propose de l'aide</option>
              </select>
            </label>
            <label style={label}>Catégorie
              <select value={category} onChange={event => setCategory(event.target.value)} style={field}>
                {categories.map(item => <option key={item[0]} value={item[0]}>{item[1]}</option>)}
              </select>
            </label>
            <label style={label}>Titre
              <input required minLength={5} maxLength={120} value={title} onChange={event => setTitle(event.target.value)} placeholder="Ex. Besoin de fournitures scolaires" style={field} />
            </label>
            <label style={label}>Description
              <textarea required minLength={10} maxLength={2500} rows={4} value={description} onChange={event => setDescription(event.target.value)} placeholder="Expliquez clairement la situation ou l'aide proposée…" style={{ ...field, resize: "vertical" }} />
            </label>
            <label style={label}>Niveau d'urgence
              <select value={urgency} onChange={event => setUrgency(event.target.value as "low" | "normal" | "urgent")} style={field}>
                <option value="low">Faible</option><option value="normal">Normal</option><option value="urgent">Urgent</option>
              </select>
            </label>
            <label style={label}>Visibilité
              <select value={visibility} onChange={event => setVisibility(event.target.value as "city" | "neighborhood")} style={field}>
                <option value="city">Toute la ville de {city}</option>
                <option value="neighborhood" disabled={!neighborhoodId}>Mon quartier uniquement</option>
              </select>
            </label>
            <label style={label}>Date souhaitée <span style={{ fontWeight: 400, color: "#8791a0" }}>Facultatif</span>
              <input type="date" min={new Date().toISOString().slice(0, 10)} value={neededBy} onChange={event => setNeededBy(event.target.value)} style={field} />
            </label>
            <button type="submit" disabled={saving} style={{ ...primary, opacity: saving ? .6 : 1 }}><Plus size={16} /> Publier</button>
          </form>
        </section>

        <section style={panel}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#1a4d8f" }}><HandHeart size={19} /><strong>Mes publications</strong></div>
          {myPosts.length === 0 ? <p style={muted}>Vous n'avez encore publié aucune demande ou offre.</p> : myPosts.map(post => (
            <div key={post.id} style={{ padding: "12px 0", borderBottom: "1px solid #edf0f4" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <strong style={{ color: "#172033", fontSize: 13 }}>{post.title}</strong>
                <span style={{ color: post.status === "open" ? "#17633c" : "#687386", fontSize: 11 }}>{statusLabel(post.status)}</span>
              </div>
              <p style={{ ...muted, margin: "5px 0" }}>{post.post_type === "request" ? "Demande" : "Offre"} · {categoryLabel(post.category)} · {post.city}</p>
              {post.status === "open" || post.status === "in_progress" ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" onClick={() => void closePost(post, "fulfilled")} disabled={saving} style={{ ...primary, background: "#edf8f1", color: "#17633c" }}><CheckCircle2 size={14} /> Pourvue</button>
                <button type="button" onClick={() => void closePost(post, "closed")} disabled={saving} style={{ ...primary, background: "#f2f4f7", color: "#475467" }}><XCircle size={14} /> Clôturer</button>
              </div> : null}
              {responses.filter(item => item.post_id === post.id).map(item => (
                <div key={item.id} style={{ marginTop: 9, padding: 10, borderRadius: 8, background: "#f7f9fc" }}>
                  <p style={{ margin: 0, color: "#344054", fontSize: 12 }}>{item.response_type === "offer_help" ? "Proposition d'aide" : "Demande de précision"} · {item.message}</p>
                  <small style={muted}>Statut : {item.status === "pending" ? "En attente" : item.status === "withdrawn" ? "Retirée" : item.status}</small>
                </div>
              ))}
            </div>
          ))}
        </section>
      </div>

      <section style={panel}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div><strong style={{ color: "#172033" }}>Publications de la communauté</strong><p style={{ ...muted, margin: "4px 0 0" }}>Les publications de quartier sont visibles uniquement aux membres concernés.</p></div>
          <select aria-label="Filtrer les publications" value={filter} onChange={event => setFilter(event.target.value as "all" | "request" | "offer")} style={{ ...field, width: "auto" }}>
            <option value="all">Tout voir</option><option value="request">Demandes</option><option value="offer">Offres</option>
          </select>
        </div>
        {loading ? <p style={muted}>Chargement des publications…</p> : visiblePosts.length === 0 ? <p style={muted}>Aucune publication disponible pour le moment. Les publications apparaîtront ici lorsqu'un membre en créera une.</p> : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,260px),1fr))", gap: 12, marginTop: 14 }}>
            {visiblePosts.map(post => {
              // La contrainte SQL autorise une seule réponse par membre et par publication,
              // même après retrait : ne pas afficher un bouton qui échouerait en base.
              const alreadyResponded = myResponses.some(item => item.post_id === post.id);
              const canRespond = post.author_id !== userId && post.status === "open" && post.visibility !== "private" && !alreadyResponded;
              return <article key={post.id} style={{ border: "1px solid #e5eaf0", borderRadius: 11, padding: 14, display: "grid", alignContent: "start", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ color: "#1a4d8f", fontSize: 10, fontWeight: 800 }}>{post.post_type === "request" ? "DEMANDE D'AIDE" : "OFFRE D'AIDE"}</span>
                  <span style={{ color: post.urgency === "urgent" ? "#a33b25" : "#687386", fontSize: 10, fontWeight: 700 }}>{post.urgency === "urgent" ? "URGENT" : post.urgency === "low" ? "FAIBLE" : "NORMAL"}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7 }}>{authors[post.author_id]?.avatarUrl ? <img src={authors[post.author_id].avatarUrl!} alt="" style={{ width: 30, height: 30, borderRadius: "50%", objectFit: "cover" }} /> : <span style={{ width: 30, height: 30, borderRadius: "50%", display: "grid", placeItems: "center", background: "#edf3fa", color: "#1a4d8f" }}><UserRound size={15} /></span>}<span style={{ fontSize: 12, color: "#475467" }}><strong style={{ display: "block", color: "#172033" }}>{authors[post.author_id]?.name || "Membre KOUMA"}</strong>{authors[post.author_id]?.username ? `@${authors[post.author_id].username}` : "Profil public non renseigné"}</span></div><strong style={{ color: "#172033", fontSize: 14 }}>{post.title}</strong>
                <p style={{ margin: 0, color: "#475467", fontSize: 12, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{post.description}</p>
                <small style={muted}>{categoryLabel(post.category)} · {post.city} · {post.visibility === "neighborhood" ? "Quartier" : "Ville"}{post.needed_by ? " · Avant le " + new Date(post.needed_by + "T00:00:00").toLocaleDateString("fr-FR") : ""}</small>
                {canRespond && <button type="button" onClick={() => { setTarget(post); setResponseMessage(""); setResponseType("offer_help"); }} style={primary}><Send size={14} /> Répondre</button>}
                {myResponses.find(item => item.post_id === post.id) && <small style={muted}>Votre réponse : {myResponses.find(item => item.post_id === post.id)?.status === "withdrawn" ? "retirée (réponse unique déjà utilisée)" : "envoyée"}</small>}
              </article>;
            })}
          </div>
        )}
      </section>

      {target && <section style={{ ...panel, borderColor: "#b9cce2" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}><strong>Répondre à : {target.title}</strong><button type="button" onClick={() => setTarget(null)} style={{ ...primary, background: "#eef3f8", color: "#1a4d8f" }}>Annuler</button></div>
        <form onSubmit={sendResponse} style={{ display: "grid", gap: 11, marginTop: 12 }}>
          <label style={label}>Type de réponse
            <select value={responseType} onChange={event => setResponseType(event.target.value as "offer_help" | "ask_details")} style={field}>
              <option value="offer_help">Je propose mon aide</option><option value="ask_details">Je souhaite obtenir des précisions</option>
            </select>
          </label>
          <label style={label}>Votre message
            <textarea required minLength={5} maxLength={1500} rows={3} value={responseMessage} onChange={event => setResponseMessage(event.target.value)} placeholder="Présentez votre proposition ou votre question…" style={{ ...field, resize: "vertical" }} />
          </label>
          <button type="submit" disabled={saving} style={primary}><Send size={15} /> Envoyer ma réponse</button>
        </form>
      </section>}

      {myResponses.length > 0 && <section style={panel}>
        <strong>Mes réponses envoyées</strong>
        {myResponses.map(item => <div key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", padding: "10px 0", borderBottom: "1px solid #edf0f4" }}>
          <span style={{ color: "#344054", fontSize: 12 }}>{posts.find(post => post.id === item.post_id)?.title || "Publication"} · {item.status === "withdrawn" ? "Retirée" : "Envoyée"}</span>
          {item.status === "pending" && <button type="button" onClick={() => void withdrawResponse(item)} disabled={saving} style={{ ...primary, background: "#f2f4f7", color: "#475467" }}>Retirer</button>}
        </div>)}
      </section>}
    </section>
  );
}
