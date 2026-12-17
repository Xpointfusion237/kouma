import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, Video, MapPin, Send, X, UserRound, LoaderCircle, RefreshCw, Heart, MessageCircle, Flag, Trash2, ShieldCheck, Share2 } from "lucide-react";
import { supabase } from "../lib/supabase";

type Profile = { display_name?: string | null; username?: string | null; avatar_path?: string | null };
type FeedPost = {
  id: string; author_id: string; body: string; media_path: string | null; media_type: "none" | "image" | "video";
  city: string; neighborhood_id: string | null; visibility: "city" | "neighborhood"; created_at: string;
  profiles?: { display_name?: string | null; username?: string | null; avatar_path?: string | null } | null;
};
type FeedComment = { id: string; post_id: string; author_id: string; body: string; created_at: string; parent_comment_id?: string | null; author_name?: string };
type FeedReaction = { post_id: string; user_id: string; reaction: string };
type CommentReaction = { comment_id: string; user_id: string; reaction: string };
type PostReport = { id: string; post_id: string; reporter_id: string; reason: string; details: string; status: string; created_at: string };
type Props = { userId: string; isModerator: boolean; profile: Profile | null; avatarUrl: string | null; neighborhoodId: string | null; city?: string };

const panel: React.CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 16 };
const primary: React.CSSProperties = { border: 0, borderRadius: 9, padding: "10px 16px", background: "#1a4d8f", color: "#fff", fontWeight: 700, cursor: "pointer" };
const secondary: React.CSSProperties = { border: "1px solid #dbe3ed", borderRadius: 9, padding: "9px 12px", background: "#fff", color: "#1a4d8f", fontWeight: 650, cursor: "pointer" };
const muted: React.CSSProperties = { color: "#64748b", fontSize: 13 };

export default function CommunityComposer({ userId, isModerator, profile, avatarUrl, neighborhoodId, city = "Bouaké" }: Props) {
  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState<"city" | "neighborhood">("city");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [feedFilter, setFeedFilter] = useState<"all" | "image" | "video">("all");
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [avatarUrls, setAvatarUrls] = useState<Record<string, string>>({});
  const [commentAvatarUrls, setCommentAvatarUrls] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<FeedComment[]>([]);
  const [reactions, setReactions] = useState<FeedReaction[]>([]);
  const [commentReactions, setCommentReactions] = useState<CommentReaction[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyOpen, setReplyOpen] = useState<string | null>(null);
  const [commentReactionBusy, setCommentReactionBusy] = useState<string | null>(null);
  const [reactionBusy, setReactionBusy] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentBusy, setCommentBusy] = useState<string | null>(null);
  const [commentDeleteBusy, setCommentDeleteBusy] = useState<string | null>(null);
  const [reportingPost, setReportingPost] = useState<string | null>(null);
  const [reportReasons, setReportReasons] = useState<Record<string,string>>({});
  const [reportDetails, setReportDetails] = useState<Record<string,string>>({});
  const [reportBusy, setReportBusy] = useState<string | null>(null);
  const [moderationReports, setModerationReports] = useState<PostReport[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const imageInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const openedPostRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); setError("Le service de publications est indisponible."); return; }
    setLoading(true);
    const { data, error: loadError } = await supabase.from("community_posts")
      .select("id,author_id,body,media_path,media_type,city,neighborhood_id,visibility,created_at,profiles!community_posts_author_id_fkey(display_name,username,avatar_path)")
      .eq("status", "published").eq("city", city.trim() || "Bouaké")
      .or(neighborhoodId ? `visibility.eq.city,and(visibility.eq.neighborhood,neighborhood_id.eq.${neighborhoodId})` : "visibility.eq.city")
      .order("created_at", { ascending: false }).limit(40);
    if (loadError) {
      setError("Impossible de charger le fil communautaire.");
      setPosts([]);
      setLoading(false);
      return;
    }
    const rows = (data || []) as unknown as FeedPost[];
    if (isModerator) {
      const { data: reportRows } = await supabase.from("community_post_reports").select("id,post_id,reporter_id,reason,details,status,created_at").eq("status","pending").order("created_at",{ascending:true}).limit(100);
      setModerationReports((reportRows || []) as PostReport[]);
    }
    setPosts(rows);
    const postIds = rows.map(p => p.id);
    if (postIds.length) {
      const [{ data: commentRows }, { data: reactionRows }, { data: commentReactionRows }] = await Promise.all([
        supabase.from("community_post_comments").select("id,post_id,author_id,body,created_at,parent_comment_id").in("post_id", postIds).order("created_at", { ascending: true }).limit(300),
        supabase.from("community_post_reactions").select("post_id,user_id,reaction").in("post_id", postIds),
        supabase.from("community_comment_reactions").select("comment_id,user_id,reaction").in("comment_id", (await supabase.from("community_post_comments").select("id").in("post_id", postIds)).data?.map((x: any) => x.id) || [])
      ]);
      const rawComments = (commentRows || []) as FeedComment[];
      const authorIds = [...new Set(rawComments.map(x => x.author_id))];
      let names: Record<string, string> = {};
      let commentAvatars: Record<string, string> = {};
      if (authorIds.length) {
        const { data: authorProfiles } = await supabase.from("discoverable_profiles").select("id,display_name,username,avatar_path").in("id", authorIds);
        names = Object.fromEntries((authorProfiles || []).map((p: {id:string;display_name?:string|null;username?:string|null}) => [p.id, p.display_name || p.username || "Membre KOUMA"]));
        const paths = [...new Set((authorProfiles || []).map((p: any) => p.avatar_path).filter(Boolean))] as string[];
        if (paths.length) {
          const { data: signedAuthors } = await supabase.storage.from("kouma-avatars").createSignedUrls(paths, 3600);
          const urlsByPath: Record<string,string> = {};
          (signedAuthors || []).forEach((item: any) => { if (item.path && item.signedUrl) urlsByPath[item.path] = item.signedUrl; });
          (authorProfiles || []).forEach((p: any) => { if (urlsByPath[p.avatar_path]) commentAvatars[p.id] = urlsByPath[p.avatar_path]; });
        }
      }
      setComments(rawComments.map(x => ({ ...x, author_name: names[x.author_id] || "Membre KOUMA" })));
      setCommentAvatarUrls(commentAvatars);
      setReactions((reactionRows || []) as FeedReaction[]);
      setCommentReactions((commentReactionRows || []) as CommentReaction[]);
    } else { setComments([]); setReactions([]); setCommentReactions([]); }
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
  }, [city, isModerator, neighborhoodId]);

  const visiblePosts = posts.filter(post => feedFilter === "all" || post.media_type === feedFilter);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!supabase) return;
    const channel = supabase.channel("community-posts-feed")
      .on("postgres_changes", { event: "*", schema: "public", table: "community_posts" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "community_post_comments" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "community_post_reactions" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "community_comment_reactions" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "community_post_reports" }, () => void load())
      .subscribe();
    return () => { if (supabase) void supabase.removeChannel(channel); };
  }, [load]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedPost = params.get("publication");
    if (!requestedPost || loading || openedPostRef.current === requestedPost) return;
    if (!posts.some(post => post.id === requestedPost)) return;
    const target = document.getElementById(`publication-${requestedPost}`);
    if (!target) return;
    openedPostRef.current = requestedPost;
    window.setTimeout(() => target.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
  }, [loading, posts]);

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

  async function addComment(postId: string, parentCommentId?: string) {
    const text = (parentCommentId ? (replyDrafts[parentCommentId] || "") : (commentDrafts[postId] || "")).trim();
    if (!supabase || !text || commentBusy) return;
    if (text.length > 1000) { setError("Un commentaire ne peut pas dépasser 1 000 caractères."); return; }
    setCommentBusy(postId); setError("");
    const { error: commentError } = await supabase.from("community_post_comments").insert({ post_id: postId, author_id: userId, body: text, parent_comment_id: parentCommentId || null });
    if (commentError) setError("Commentaire non envoyé. Réessayez.");
    else { if (parentCommentId) { setReplyDrafts(current => ({ ...current, [parentCommentId]: "" })); setReplyOpen(null); } else { setCommentDrafts(current => ({ ...current, [postId]: "" })); } await load(); }
    setCommentBusy(null);
  }

  async function deleteComment(comment: FeedComment) {
    if (!supabase || comment.author_id !== userId || commentDeleteBusy) return;
    if (!window.confirm("Supprimer votre commentaire ? Cette action est définitive.")) return;
    setCommentDeleteBusy(comment.id); setError("");
    const { error: deleteError } = await supabase.from("community_post_comments").delete().eq("id", comment.id).eq("author_id", userId);
    if (deleteError) setError("Impossible de supprimer ce commentaire.");
    else { setComments(current => current.filter(item => item.id !== comment.id)); setNotice("Votre commentaire a été supprimé."); }
    setCommentDeleteBusy(null);
  }

  async function toggleReaction(postId: string, reaction: "like" | "love" | "support") {
    if (!supabase || reactionBusy) return;
    setReactionBusy(postId);
    const current = reactions.find(r => r.post_id === postId && r.user_id === userId);
    const result = current
      ? current.reaction === reaction
        ? await supabase.from("community_post_reactions").delete().eq("post_id", postId).eq("user_id", userId)
        : await supabase.from("community_post_reactions").update({ reaction }).eq("post_id", postId).eq("user_id", userId)
      : await supabase.from("community_post_reactions").insert({ post_id: postId, user_id: userId, reaction });
    if (result.error) setError("Impossible d'enregistrer votre réaction. Réessayez.");
    else await load();
    setReactionBusy(null);
  }

  async function toggleCommentReaction(commentId: string) {
    if (!supabase || commentReactionBusy) return;
    setCommentReactionBusy(commentId);
    const current = commentReactions.find(r => r.comment_id === commentId && r.user_id === userId);
    const result = current
      ? await supabase.from("community_comment_reactions").delete().eq("comment_id", commentId).eq("user_id", userId)
      : await supabase.from("community_comment_reactions").insert({ comment_id: commentId, user_id: userId, reaction: "like" });
    if (result.error) setError("Impossible d’enregistrer votre réaction au commentaire. Vérifiez votre connexion puis réessayez.");
    else await load();
    setCommentReactionBusy(null);
  }

  async function sharePost(post: FeedPost) {
    const shareUrl = new URL(window.location.href);
    shareUrl.searchParams.set("publication", post.id);
    shareUrl.hash = "communaute";
    const url = shareUrl.toString();
    const excerpt = post.body.trim().slice(0, 240);
    const shareData = {
      title: "Publication sur KOUMA",
      text: excerpt ? `${excerpt}${post.body.length > 240 ? "…" : ""} — sur KOUMA` : "Découvrez cette publication sur KOUMA.",
      url
    };
    try {
      if (typeof navigator.share === "function") {
        await navigator.share(shareData);
        setNotice("Partage ouvert.");
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setNotice("Lien de la communauté copié. Le texte de la publication peut être partagé avec ce lien.");
      } else {
        setError("Le partage n'est pas pris en charge par ce navigateur.");
      }
    } catch (shareError) {
      if (shareError instanceof Error && shareError.name === "AbortError") return;
      setError("Impossible de partager cette publication. Réessayez.");
    }
  }

  async function reportPost(postId: string) {
    if (!supabase || reportBusy) return;
    setReportBusy(postId); setError("");
    const { error: reportError } = await supabase.from("community_post_reports").insert({
      post_id: postId, reporter_id: userId, reason: reportReasons[postId] || "other",
      details: (reportDetails[postId] || "").trim()
    });
    if (reportError) setError(reportError.code === "23505" ? "Vous avez déjà signalé cette publication." : "Signalement non envoyé. Réessayez.");
    else { setNotice("Signalement transmis à l'équipe de modération."); setReportingPost(null); }
    setReportBusy(null);
  }

  async function resolveReport(report: PostReport, action: "reviewed" | "dismissed" | "action_taken") {
    if (!supabase || !isModerator || busy) return;
    setBusy(true); setError("");
    if (action === "action_taken") {
      const { error: postError } = await supabase.from("community_posts").update({ status: "removed" }).eq("id", report.post_id);
      if (postError) { setError("Impossible de retirer la publication signalée."); setBusy(false); return; }
    }
    const { error: reportError } = await supabase.from("community_post_reports").update({ status: action, reviewed_at: new Date().toISOString(), reviewed_by: userId }).eq("id", report.id);
    if (reportError) setError("Le signalement n'a pas pu être clôturé.");
    else { setNotice(action === "action_taken" ? "Publication retirée et signalement traité." : "Signalement mis à jour."); await load(); }
    setBusy(false);
  }

  async function removePost(postId: string) {
    if (!supabase || busy) return;
    if (!window.confirm("Supprimer cette publication ? Cette action est définitive.")) return;
    setBusy(true);
    const post = posts.find(p => p.id === postId);
    const isOwner = post?.author_id === userId;
    const result = isOwner
      ? await supabase.from("community_posts").delete().eq("id", postId)
      : isModerator
        ? await supabase.from("community_posts").update({ status: "removed", updated_at: new Date().toISOString() }).eq("id", postId)
        : { error: new Error("Action non autorisée") };
    if (result.error) setError("Suppression refusée.");
    else {
      if (post?.media_path) await supabase.storage.from("kouma-posts").remove([post.media_path]);
      setNotice(isOwner ? "Votre publication a été supprimée." : "Publication retirée du fil."); await load();
    }
    setBusy(false);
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
        city: city.trim() || "Bouaké", neighborhood_id: visibility === "neighborhood" ? neighborhoodId : null,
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

  return <><section id="fil-communautaire" className="kouma-composer-card" style={{ ...panel, margin: "14px 0 18px", padding: 16 }}>
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
      <div style={{ width: 44, height: 44, flex: "0 0 44px", borderRadius: "50%", overflow: "hidden", display: "grid", placeItems: "center", background: "#eaf0f7", color: "#1a4d8f" }}>
        {avatarUrl ? <img src={avatarUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <UserRound size={22} />}
      </div>
      <textarea className="kouma-composer-input" value={body} onChange={e => setBody(e.target.value.slice(0, 3000))} placeholder={`Quoi de neuf dans ${profile?.display_name ? "votre communauté" : "votre quartier"} ?`}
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
            <option value="city">{city || "Votre ville"}</option><option value="neighborhood" disabled={!neighborhoodId}>Mon quartier</option>
          </select>
        </label>
      </div>
      <button type="button" style={{ ...primary, opacity: busy ? .7 : 1 }} onClick={() => void publish()} disabled={busy}>
        {busy ? <><LoaderCircle size={16} /> Publication…</> : <><Send size={16} /> Publier</>}
      </button>
    </div>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 8, ...muted }}>
      <span>{profile?.display_name || "Membre KOUMA"} · {visibility === "city" ? `Visible à ${city || "votre ville"}` : "Visible dans votre quartier"}</span><span>{body.length}/3000</span>
    </div>
    {notice && <p role="status" style={{ color: "#166534", fontSize: 13, marginBottom: 0 }}>{notice}</p>}
    {error && <p role="alert" style={{ color: "#b91c1c", fontSize: 13, marginBottom: 0 }}>{error}</p>}
  </section>
  {isModerator && moderationReports.length > 0 && <section style={{ ...panel, marginBottom: 14, borderColor: "#f1c27d" }}>
    <strong style={{ display: "flex", alignItems: "center", gap: 7, color: "#92400e" }}><ShieldCheck size={17}/> Signalements à examiner ({moderationReports.length})</strong>
    <div style={{ display: "grid", gap: 9, marginTop: 10 }}>
      {moderationReports.map(report => <article key={report.id} style={{ background: "#fffbeb", borderRadius: 9, padding: 10 }}>
        <strong style={{ fontSize: 13 }}>{({spam:"Spam",harassment:"Harcèlement",violence:"Violence ou menace",false_information:"Fausse information",inappropriate:"Contenu inapproprié",other:"Autre"} as Record<string,string>)[report.reason] || "Signalement"}</strong>
        <p style={{ ...muted, margin: "4px 0" }}>{report.details || "Aucune précision."}</p>
        <small style={muted}>Publication : {report.post_id.slice(0,8)} · {new Date(report.created_at).toLocaleString("fr-FR")}</small>
        <div style={{ display:"flex",gap:7,flexWrap:"wrap",marginTop:8 }}>
          <button type="button" style={primary} disabled={busy} onClick={() => void resolveReport(report,"action_taken")}>Retirer et clôturer</button>
          <button type="button" style={secondary} disabled={busy} onClick={() => void resolveReport(report,"reviewed")}>Examiner</button>
          <button type="button" style={secondary} disabled={busy} onClick={() => void resolveReport(report,"dismissed")}>Classer sans suite</button>
        </div>
      </article>)}
    </div>
  </section>}
  <section aria-label="Publications communautaires" style={{ display: "grid", gap: 12 }}>
    <div role="group" aria-label="Filtrer les publications" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {([{ value: "all", label: "Tout", count: posts.length }, { value: "image", label: "Photos", count: posts.filter(post => post.media_type === "image").length }, { value: "video", label: "Vidéos", count: posts.filter(post => post.media_type === "video").length }] as const).map(option => (
        <button key={option.value} type="button" aria-pressed={feedFilter === option.value} onClick={() => setFeedFilter(option.value)} style={{ ...secondary, background: feedFilter === option.value ? "#eaf0f7" : "#fff", borderColor: feedFilter === option.value ? "#1a4d8f" : "#dbe3ed", color: feedFilter === option.value ? "#1a4d8f" : "#475569" }}>
          {option.label} · {option.count}
        </button>
      ))}
    </div>
    {loading && <p style={muted}>Chargement des publications…</p>}
    {!loading && visiblePosts.map(post => {
      const author = post.profiles?.display_name || "Membre KOUMA";
      const avatar = avatarUrls[post.author_id];
      return <article key={post.id} id={`publication-${post.id}`} className="kouma-feed-post" style={{ ...panel, scrollMarginTop: 90 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 40, height: 40, flex: "0 0 40px", borderRadius: "50%", overflow: "hidden", display: "grid", placeItems: "center", background: "#eaf0f7", color: "#1a4d8f" }}>
            {avatar ? <img src={avatar} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <UserRound size={20} />}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <strong style={{ display: "block", color: "#172033" }}>{author}</strong>
            <small style={muted}>@{post.profiles?.username || "membre"} · {post.visibility === "city" ? (post.city || city) : "Mon quartier"} · {new Date(post.created_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</small>
          </div>
        </div>
        {post.body && <p style={{ color: "#263445", lineHeight: 1.6, whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "13px 0" }}>{post.body}</p>}
        {mediaUrls[post.id] && (post.media_type === "video"
          ? <video src={mediaUrls[post.id]} controls playsInline preload="metadata" style={{ display: "block", width: "100%", maxHeight: 460, objectFit: "contain", borderRadius: 10, background: "#0f172a" }} />
          : <img src={mediaUrls[post.id]} alt="Photo publiée dans la communauté" loading="lazy" style={{ display: "block", width: "100%", maxHeight: 460, objectFit: "contain", borderRadius: 10, background: "#f1f5f9" }} />)}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          {post.author_id === userId && <button type="button" style={{ ...secondary, color: "#b91c1c" }} disabled={busy} onClick={() => void removePost(post.id)}><Trash2 size={15}/> Supprimer</button>}
          {isModerator && <button type="button" style={{ ...secondary, color: "#b91c1c" }} disabled={busy} onClick={() => void removePost(post.id)}><ShieldCheck size={15}/> Modérer : retirer</button>}
          {post.author_id !== userId && <button type="button" style={secondary} onClick={() => setReportingPost(reportingPost === post.id ? null : post.id)}><Flag size={15}/> Signaler</button>}
        </div>
        {reportingPost === post.id && <div style={{ display: "grid", gap: 8, marginTop: 9, padding: 10, background: "#f8fafc", borderRadius: 10 }}>
          <label style={muted}>Motif du signalement
            <select value={reportReasons[post.id] || "other"} onChange={e => setReportReasons(v => ({...v,[post.id]:e.target.value}))} style={{ display:"block",width:"100%",marginTop:5,padding:9,border:"1px solid #cbd5e1",borderRadius:8 }}>
              <option value="spam">Spam ou publicité abusive</option><option value="harassment">Harcèlement ou intimidation</option><option value="violence">Violence ou menace</option><option value="false_information">Fausse information</option><option value="inappropriate">Contenu inapproprié</option><option value="other">Autre motif</option>
            </select>
          </label>
          <textarea value={reportDetails[post.id] || ""} onChange={e => setReportDetails(v => ({...v,[post.id]:e.target.value.slice(0,1000)}))} placeholder="Précisions facultatives (1 000 caractères maximum)" rows={2} style={{ width:"100%",boxSizing:"border-box",padding:9,border:"1px solid #cbd5e1",borderRadius:8,font:"inherit" }}/>
          <button type="button" style={primary} disabled={reportBusy===post.id} onClick={() => void reportPost(post.id)}>{reportBusy===post.id?"Envoi…":"Envoyer le signalement"}</button>
        </div>}
        <div style={{ display: "flex", gap: 12, borderTop: "1px solid #e8edf3", marginTop: 13, paddingTop: 11 }}>
          <div role="group" aria-label="Réactions à la publication" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {([{ value: "like", label: "J'aime", emoji: "👍" }, { value: "love", label: "J'adore", emoji: "❤️" }, { value: "support", label: "Soutenir", emoji: "🤝" }] as const).map(option => {
              const count = reactions.filter(r => r.post_id === post.id && r.reaction === option.value).length;
              const selected = reactions.some(r => r.post_id === post.id && r.user_id === userId && r.reaction === option.value);
              return <button key={option.value} type="button" aria-label={option.label + " : " + count} aria-pressed={selected} disabled={reactionBusy === post.id} onClick={() => void toggleReaction(post.id, option.value)} style={{ ...secondary, padding: "8px 10px", borderColor: selected ? "#1a4d8f" : "#dbe3ed", background: selected ? "#eaf0f7" : "#fff", color: selected ? "#1a4d8f" : "#475569" }}>
                <span aria-hidden="true">{option.emoji}</span> {option.label} · {count}
              </button>;
            })}
          </div>
          <span style={{ ...muted, display: "inline-flex", alignItems: "center", gap: 5 }}><MessageCircle size={16} /> {comments.filter(x => x.post_id === post.id).length} commentaire(s)</span>
          <button type="button" onClick={() => void sharePost(post)} style={secondary}><Share2 size={16}/> Partager</button>
        </div>
        <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
          {comments.filter(x => x.post_id === post.id && !x.parent_comment_id).map(comment => <div key={comment.id} style={{ background: "#f5f7fa", borderRadius: 10, padding: "8px 11px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>{commentAvatarUrls[comment.author_id] ? <img src={commentAvatarUrls[comment.author_id]} alt="" style={{ width: 24, height: 24, borderRadius: "50%", objectFit: "cover" }} /> : <span style={{ width: 24, height: 24, borderRadius: "50%", display: "grid", placeItems: "center", background: "#eaf0f7", color: "#1a4d8f" }}><UserRound size={13}/></span>}<strong style={{ fontSize: 13, color: "#172033" }}>{comment.author_name}</strong></div>
            <p style={{ margin: "3px 0 0", color: "#263445", whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 14 }}>{comment.body}</p>
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginTop: 6 }}>
              <button type="button" style={{ ...secondary, padding: "4px 8px", fontSize: 12, color: commentReactions.some(r => r.comment_id === comment.id && r.user_id === userId) ? "#d13b52" : "#1a4d8f" }} disabled={commentReactionBusy === comment.id} onClick={() => void toggleCommentReaction(comment.id)}>
                <Heart size={13} fill={commentReactions.some(r => r.comment_id === comment.id && r.user_id === userId) ? "currentColor" : "none"} /> J'aime · {commentReactions.filter(r => r.comment_id === comment.id).length}
              </button>
              <button type="button" style={{ ...secondary, padding: "4px 8px", fontSize: 12 }} onClick={() => setReplyOpen(replyOpen === comment.id ? null : comment.id)}><MessageCircle size={13}/> Répondre</button>
              {comment.author_id === userId && <button type="button" style={{ ...secondary, color: "#b91c1c", padding: "4px 8px", fontSize: 12 }} disabled={commentDeleteBusy === comment.id} onClick={() => void deleteComment(comment)}><Trash2 size={13}/> Supprimer</button>}
            </div>
            {comments.filter(reply => reply.parent_comment_id === comment.id).map(reply => <div key={reply.id} style={{ margin: "9px 0 0 18px", padding: "8px 10px", borderLeft: "3px solid #cbd5e1", background: "#fff", borderRadius: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>{commentAvatarUrls[reply.author_id] ? <img src={commentAvatarUrls[reply.author_id]} alt="" style={{ width: 21, height: 21, borderRadius: "50%", objectFit: "cover" }} /> : <span style={{ width: 21, height: 21, borderRadius: "50%", display: "grid", placeItems: "center", background: "#eaf0f7", color: "#1a4d8f" }}><UserRound size={12}/></span>}<strong style={{ fontSize: 12, color: "#172033" }}>{reply.author_name}</strong></div>
              <p style={{ margin: "3px 0", color: "#263445", whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 13 }}>{reply.body}</p>
              <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                <button type="button" style={{ ...secondary, padding: "4px 8px", fontSize: 11, color: commentReactions.some(r => r.comment_id === reply.id && r.user_id === userId) ? "#d13b52" : "#1a4d8f" }} disabled={commentReactionBusy === reply.id} onClick={() => void toggleCommentReaction(reply.id)}>
                  <Heart size={12} fill={commentReactions.some(r => r.comment_id === reply.id && r.user_id === userId) ? "currentColor" : "none"}/> J'aime · {commentReactions.filter(r => r.comment_id === reply.id).length}
                </button>
                {reply.author_id === userId && <button type="button" style={{ ...secondary, color: "#b91c1c", padding: "4px 8px", fontSize: 11 }} disabled={commentDeleteBusy === reply.id} onClick={() => void deleteComment(reply)}><Trash2 size={12}/> Supprimer</button>}
              </div>
            </div>)}
            {replyOpen === comment.id && <div style={{ display: "flex", gap: 7, margin: "8px 0 0 18px" }}>
              <input value={replyDrafts[comment.id] || ""} onChange={e => setReplyDrafts(v => ({ ...v, [comment.id]: e.target.value.slice(0,1000) }))} placeholder="Répondre à ce commentaire…" style={{ flex: 1, minWidth: 0, border: "1px solid #dbe3ed", borderRadius: 18, padding: "8px 11px", font: "inherit" }}/>
              <button type="button" style={primary} disabled={commentBusy === post.id || !(replyDrafts[comment.id] || "").trim()} onClick={() => void addComment(post.id, comment.id)}>{commentBusy === post.id ? <LoaderCircle size={15}/> : <Send size={15}/>}</button>
            </div>}
          </div>)}
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input value={commentDrafts[post.id] || ""} onChange={e => setCommentDrafts(current => ({ ...current, [post.id]: e.target.value.slice(0,1000) }))} placeholder="Écrire un commentaire…" aria-label="Écrire un commentaire" style={{ flex: 1, minWidth: 0, border: "1px solid #dbe3ed", borderRadius: 20, padding: "10px 13px", font: "inherit" }} />
            <button type="button" style={primary} disabled={commentBusy === post.id || !(commentDrafts[post.id] || "").trim()} onClick={() => void addComment(post.id)}>{commentBusy === post.id ? <LoaderCircle size={16} /> : <Send size={16} />}</button>
          </div>
        </div>
      </article>;
    })}
    {!loading && posts.length === 0 && <div style={{ ...panel, textAlign: "center", padding: 24 }}><strong>Le fil commence ici.</strong><p style={muted}>Partagez une information, une photo ou une vidéo avec votre communauté de Bouaké.</p></div>}
    {!loading && posts.length > 0 && visiblePosts.length === 0 && <div style={{ ...panel, textAlign: "center", padding: 20 }}><strong>Aucun contenu dans cette catégorie.</strong><p style={muted}>Essayez un autre filtre pour voir les publications disponibles.</p></div>}
    <div style={{ display: "flex", justifyContent: "center" }}><button type="button" style={secondary} onClick={() => void load()} disabled={loading}><RefreshCw size={15} /> Actualiser le fil</button></div>
  </section></>;
}
