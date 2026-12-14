import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, Video, MapPin, Send, X, UserRound, LoaderCircle, RefreshCw } from "lucide-react";
import { supabase } from "../lib/supabase";

type Profile = { display_name?: string | null; username?: string | null; avatar_path?: string | null };
type FeedPost = {
  id: string; author_id: string; body: string; media_path: string | null; media_type: "none" | "image" | "video";
  city: string; visibility: "city" | "neighborhood"; created_at: string;
  profiles?: { display_name?: string | null; username?: string | null; avatar_path?: string | null } | null;
};
type Props = { userId: string; profile: Profile | null; avatarUrl: string | null; neighborhoodId: string | null };

const panel: React.CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 16 };
const primary: React.CSSProperties = { border: 0, borderRadius: 9, padding: "10px 16px", background: "#1a4d8f", color: "#fff", fontWeight: 700, cursor: "pointer" };
const secondary: React.CSSProperties = { border: "1px solid #dbe3ed", borderRadius: 9, padding: "9px 12px", background: "#fff", color: "#1a4d8f", fontWeight: 650, cursor: "pointer" };
const muted: React.CSSProperties = { color: "#64748b", fontSize: 13 };

export default function CommunityComposer({ userId, profile, avatarUrl, neighborhoodId }: Props) {
  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState<"city" | "neighborhood">("city");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [avatarUrls, setAvatarUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const imageInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); setError("Le service de publications est indisponible."); return; }
    setLoading(true);
    const { data, error: loadError } = await supabase.from("community_posts")
      .select("id,author_id,body,media_path,media_type,city,visibility,created_at,profiles!community_posts_author_id_fkey(display_name,username,avatar_path)")
      .eq("status", "published").order("created_at", { ascending: false }).limit(40);
    if (loadError) {
      setError("Impossible de charger le fil communautaire.");
      setPosts([]);
      setLoading(false);
      return;
    }
    const rows = (data || []) as unknown as FeedPost[];
    setPosts(rows);
    const mediaEntries = await Promise.all(rows.filter(p => p.media_path).map(async p => {
      const { data: signed } = await supabase!.storage.from("kouma-posts").createSignedUrl(p.media_path!, 3600);
      return [p.id, signed?.signedUrl || ""] as const;
    }));
    const avatarEntries = await Promise.all(rows.filter(p => p.profiles?.avatar_path).map(async p => {
      const { data: signed } = await supabase!.storage.from("kouma-avatars").createSignedUrl(p.profiles!.avatar_path!, 3600);
      return [p.author_id, signed?.signedUrl || ""] as const;
    }));
    setMediaUrls(Object.fromEntries(mediaEntries));
    setAvatarUrls(Object.fromEntries(avatarEntries));
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!supabase) return;
    const channel = supabase.channel("community-posts-feed")
      .on("postgres_changes", { event: "*", schema: "public", table: "community_posts" }, () => void load())
      .subscribe();
    return () => { if (supabase) void supabase.removeChannel(channel); };
  }, [load]);
  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function chooseFile(next: File | undefined, kind: "image" | "video") {
    if (!next) return;
    const valid = kind === "image" ? ["image/jpeg", "image/png", "image/webp"].includes(next.type) : next.type === "video/mp4";
    if (!valid) { setError(kind === "image" ? "Formats photo acceptés : JPG, PNG ou WebP." : "Format vidéo accepté : MP4."); return; }
    if (next.size > 50 * 1024 * 1024) { setError("Le fichier dépasse la limite de 50 Mo."); return; }
    setError(""); setFile(next);
  }

  async function publish() {
    if (!supabase || busy) return;
    const text = body.trim();
    if (!text && !file) { setError("Ajoutez un texte, une photo ou une vidéo avant de publier."); return; }
    if (text.length > 3000) { setError("Le texte ne peut pas dépasser 3 000 caractères."); return; }
    if (visibility === "neighborhood" && !neighborhoodId) { setError("Renseignez d'abord votre quartier dans votre profil."); return; }
    setBusy(true); setError(""); setNotice("");
    const postId = crypto.randomUUID();
    let mediaPath: string | null = null;
    let mediaType: "none" | "image" | "video" = "none";
    try {
      if (file) {
        const extension = file.name.split(".").pop()?.toLowerCase() || (file.type === "video/mp4" ? "mp4" : "jpg");
        mediaPath = userId + "/" + postId + "." + extension;
        mediaType = file.type.startsWith("video/") ? "video" : "image";
        const { error: uploadError } = await supabase.storage.from("kouma-posts").upload(mediaPath, file, { contentType: file.type, upsert: false });
        if (uploadError) throw new Error("Envoi du média impossible. Vérifiez votre connexion et réessayez.");
      }
      const { error: insertError } = await supabase.from("community_posts").insert({
        id: postId, author_id: userId, body: text, media_path: mediaPath, media_type: mediaType,
        city: "Bouaké", neighborhood_id: visibility === "neighborhood" ? neighborhoodId : null,
        visibility, status: "published"
      });
      if (insertError) {
        if (mediaPath) await supabase.storage.from("kouma-posts").remove([mediaPath]);
        throw new Error("Publication refusée. Vérifiez votre profil et réessayez.");
      }
      setBody(""); setFile(null); setNotice("Votre publication est en ligne."); await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Publication impossible. Réessayez.");
    } finally { setBusy(false); }
  }

  return <><section id="fil-communautaire" style={{ ...panel, margin: "14px 0 18px", padding: 16 }}>
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
      <div style={{ width: 44, height: 44, flex: "0 0 44px", borderRadius: "50%", overflow: "hidden", display: "grid", placeItems: "center", background: "#eaf0f7", color: "#1a4d8f" }}>
        {avatarUrl ? <img src={avatarUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <UserRound size={22} />}
      </div>
      <textarea value={body} onChange={e => setBody(e.target.value.slice(0, 3000))} placeholder={`Quoi de neuf dans ${profile?.display_name ? "votre communauté" : "votre quartier"} ?`}
        aria-label="Votre publication" rows={3} style={{ flex: 1, minWidth: 0, resize: "vertical", border: "1px solid #dbe3ed", borderRadius: 12, padding: 12, font: "inherit", outlineColor: "#1a4d8f" }} />
    </div>
    {file && <div style={{ position: "relative", marginTop: 12, borderRadius: 12, overflow: "hidden", background: "#f1f5f9" }}>
      {file.type.startsWith("video/") ? <video src={preview} controls style={{ display: "block", width: "100%", maxHeight: 280, objectFit: "contain" }} /> : <img src={preview} alt="Aperçu de la photo" style={{ display: "block", width: "100%", maxHeight: 280, objectFit: "contain" }} />}
      <button type="button" onClick={() => setFile(null)} aria-label="Retirer le média" style={{ ...secondary, position: "absolute", top: 8, right: 8, padding: 6, borderRadius: "50%" }}><X size={16} /></button>
      <small style={{ display: "block", padding: 7, ...muted }}>{file.name} · {(file.size / 1024 / 1024).toFixed(1)} Mo</small>
    </div>}
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
      <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
        <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => chooseFile(e.target.files?.[0], "image")} />
        <input ref={videoInput} type="file" accept="video/mp4" hidden onChange={e => chooseFile(e.target.files?.[0], "video")} />
        <button type="button" style={secondary} onClick={() => imageInput.current?.click()}><ImagePlus size={16} /> Photo</button>
        <button type="button" style={secondary} onClick={() => videoInput.current?.click()}><Video size={16} /> Vidéo</button>
        <label style={{ ...secondary, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
          <MapPin size={16} /> Diffusion
          <select value={visibility} onChange={e => setVisibility(e.target.value as "city" | "neighborhood")} style={{ border: 0, background: "transparent", color: "inherit", font: "inherit", maxWidth: 125 }}>
            <option value="city">Bouaké</option><option value="neighborhood" disabled={!neighborhoodId}>Mon quartier</option>
          </select>
        </label>
      </div>
      <button type="button" style={{ ...primary, opacity: busy ? .7 : 1 }} onClick={() => void publish()} disabled={busy}>
        {busy ? <><LoaderCircle size={16} /> Publication…</> : <><Send size={16} /> Publier</>}
      </button>
    </div>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 8, ...muted }}>
      <span>{profile?.display_name || "Membre KOUMA"} · {visibility === "city" ? "Visible à Bouaké" : "Visible dans votre quartier"}</span><span>{body.length}/3000</span>
    </div>
    {notice && <p role="status" style={{ color: "#166534", fontSize: 13, marginBottom: 0 }}>{notice}</p>}
    {error && <p role="alert" style={{ color: "#b91c1c", fontSize: 13, marginBottom: 0 }}>{error}</p>}
  </section>
  <section aria-label="Publications communautaires" style={{ display: "grid", gap: 12 }}>
    {loading && <p style={muted}>Chargement des publications…</p>}
    {!loading && posts.map(post => {
      const author = post.profiles?.display_name || "Membre KOUMA";
      const avatar = avatarUrls[post.author_id];
      return <article key={post.id} style={panel}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 40, height: 40, flex: "0 0 40px", borderRadius: "50%", overflow: "hidden", display: "grid", placeItems: "center", background: "#eaf0f7", color: "#1a4d8f" }}>
            {avatar ? <img src={avatar} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <UserRound size={20} />}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <strong style={{ display: "block", color: "#172033" }}>{author}</strong>
            <small style={muted}>@{post.profiles?.username || "membre"} · {post.visibility === "city" ? "Bouaké" : "Mon quartier"} · {new Date(post.created_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</small>
          </div>
        </div>
        {post.body && <p style={{ color: "#263445", lineHeight: 1.6, whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "13px 0" }}>{post.body}</p>}
        {mediaUrls[post.id] && (post.media_type === "video"
          ? <video src={mediaUrls[post.id]} controls playsInline preload="metadata" style={{ display: "block", width: "100%", maxHeight: 460, objectFit: "contain", borderRadius: 10, background: "#0f172a" }} />
          : <img src={mediaUrls[post.id]} alt="Photo publiée dans la communauté" loading="lazy" style={{ display: "block", width: "100%", maxHeight: 460, objectFit: "contain", borderRadius: 10, background: "#f1f5f9" }} />)}
      </article>;
    })}
    {!loading && posts.length === 0 && <div style={{ ...panel, textAlign: "center", padding: 24 }}><strong>Le fil commence ici.</strong><p style={muted}>Partagez une information, une photo ou une vidéo avec votre communauté de Bouaké.</p></div>}
    <div style={{ display: "flex", justifyContent: "center" }}><button type="button" style={secondary} onClick={() => void load()} disabled={loading}><RefreshCw size={15} /> Actualiser le fil</button></div>
  </section></>;
}
