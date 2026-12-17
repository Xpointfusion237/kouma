import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCheck, CircleAlert, LockKeyhole, MessageCircle, Plus, Search, Send, Users, Wifi, WifiOff, X } from "lucide-react";
import { supabase } from "../lib/supabase";

type Member = { id: string; display_name: string | null; username: string | null; avatar_path: string | null; city?: string | null };
type Conversation = { id: string; title: string | null; is_group: boolean; created_at: string; members: Member[]; lastMessage?: { body: string; created_at: string; sender_id: string } | null; unread?: number };
type Message = { id: string; conversation_id: string; sender_id: string; body: string; created_at: string; read_at?: string | null };

export default function MessagesHub({ userId, onExploreMembers }: { userId: string; onExploreMembers: () => void }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [search, setSearch] = useState("");
  const [memberSearch, setMemberSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [groupMode, setGroupMode] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);

  const activeConversation = useMemo(() => conversations.find(c => c.id === activeId) || null, [conversations, activeId]);
  const visibleConversations = useMemo(() => conversations.filter(c => {
    const name = c.is_group ? (c.title || "Groupe") : (c.members.find(m => m.id !== userId)?.display_name || c.members.find(m => m.id !== userId)?.username || "Membre KOUMA");
    return name.toLowerCase().includes(search.toLowerCase()) || (c.lastMessage?.body || "").toLowerCase().includes(search.toLowerCase());
  }), [conversations, search, userId]);

  const avatarUrl = useCallback((path: string | null) => {
    if (!path || !supabase) return null;
    return path;
  }, []);

  const loadConversations = useCallback(async () => {
    if (!supabase || !userId) return;
    setLoading(true);
    const { data, error: loadError } = await supabase.from("conversation_members")
      .select("conversation_id,last_read_at,conversations(id,title,is_group,created_at,conversation_members(user_id))")
      .eq("user_id", userId).order("created_at", { ascending: false, referencedTable: "conversations" });
    if (loadError) {
      setError(loadError.message.includes("does not exist") ? "La base de données de messagerie doit encore être initialisée. Appliquez le script SQL fourni avec cette version." : "Chargement des conversations impossible : " + loadError.message);
      setLoading(false);
      return;
    }
    const rows = data || [];
    const ids = [...new Set([userId, ...rows.flatMap((row: any) => (row.conversations?.conversation_members || []).map((m: any) => m.user_id))].filter(Boolean))];
    const { data: profiles } = ids.length ? await supabase.from("discoverable_profiles").select("id,display_name,username,avatar_path,city").in("id", ids) : { data: [] as any[] };
    const hydratedProfiles = await Promise.all((profiles || []).map(async (p: any) => {
      if (!p.avatar_path) return p;
      const { data: signed } = await supabase!.storage.from("kouma-avatars").createSignedUrl(p.avatar_path, 3600);
      return { ...p, avatar_path: signed?.signedUrl || null };
    }));
    const profileMap = new Map(hydratedProfiles.map((p: any) => [p.id, p as Member]));
    const convIds = rows.map((r: any) => r.conversation_id);
    const [{ data: lastMessages }, { data: unreadRows }] = await Promise.all([
      convIds.length ? supabase.from("messages").select("id,conversation_id,sender_id,body,created_at").in("conversation_id", convIds).order("created_at", { ascending: false }) : Promise.resolve({ data: [] as any[] }),
      convIds.length ? supabase.from("messages").select("conversation_id").in("conversation_id", convIds).neq("sender_id", userId).is("read_at", null) : Promise.resolve({ data: [] as any[] })
    ]);
    const latestByConversation = new Map<string, any>();
    (lastMessages || []).forEach((m: any) => { if (!latestByConversation.has(m.conversation_id)) latestByConversation.set(m.conversation_id, m); });
    const unreadCounts = new Map<string, number>();
    (unreadRows || []).forEach((m: any) => unreadCounts.set(m.conversation_id, (unreadCounts.get(m.conversation_id) || 0) + 1));
    const mapped = rows.map((row: any) => {
      const c = row.conversations;
      const memberIds = (c?.conversation_members || []).map((m: any) => m.user_id);
      return { id: row.conversation_id, title: c?.title || null, is_group: !!c?.is_group, created_at: c?.created_at || "", members: memberIds.map((id: string) => profileMap.get(id)).filter(Boolean), lastMessage: latestByConversation.get(row.conversation_id) || null, unread: unreadCounts.get(row.conversation_id) || 0 } as Conversation;
    });
    setConversations(mapped);
    setLoading(false);
    setError("");
    if (!activeId && mapped.length) setActiveId(mapped[0].id);
  }, [userId, activeId]);

  const loadMessages = useCallback(async (conversationId: string) => {
    if (!supabase) return;
    const { data, error: loadError } = await supabase.from("messages").select("id,conversation_id,sender_id,body,created_at,read_at").eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(300);
    if (loadError) { setError("Impossible de charger les messages : " + loadError.message); return; }
    setMessages((data || []) as Message[]);
    await supabase.rpc("mark_kouma_messages_read", { p_conversation_id: conversationId });
    await supabase.from("conversation_members").update({ last_read_at: new Date().toISOString() }).eq("conversation_id", conversationId).eq("user_id", userId);
    void loadConversations();
  }, [userId, loadConversations]);

  useEffect(() => { void loadConversations(); }, [loadConversations]);
  useEffect(() => {
    const onlineHandler = () => setOnline(true);
    const offlineHandler = () => setOnline(false);
    window.addEventListener("online", onlineHandler); window.addEventListener("offline", offlineHandler);
    return () => { window.removeEventListener("online", onlineHandler); window.removeEventListener("offline", offlineHandler); };
  }, []);
  useEffect(() => {
    if (!supabase || !activeId) return;
    void loadMessages(activeId);
    const channel = supabase.channel("kouma-messages-" + activeId)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: "conversation_id=eq." + activeId }, payload => {
        if (payload.eventType === "INSERT") {
          const incoming = payload.new as Message;
          setMessages(current => current.some(m => m.id === incoming.id) ? current : [...current, incoming]);
          void loadConversations();
          if (incoming.sender_id !== userId) void supabase!.rpc("mark_kouma_messages_read", { p_conversation_id: activeId });
        }
        if (payload.eventType === "UPDATE") setMessages(current => current.map(m => m.id === (payload.new as Message).id ? { ...m, ...payload.new as Message } : m));
      }).subscribe();
    return () => { void supabase!.removeChannel(channel); };
  }, [activeId, userId, loadMessages]);

  useEffect(() => {
    const client = supabase;
    if (!client || !showNew) return;
    let cancelled = false;
    const findMembers = async () => {
      const q = memberSearch.trim();
      if (q.length < 2) { setMembers([]); return; }
      const { data } = await client.from("discoverable_profiles").select("id,display_name,username,avatar_path,city").neq("id", userId).or("display_name.ilike.%"+q+"%,username.ilike.%"+q+"%").limit(20);
      if (!cancelled) setMembers((data || []) as Member[]);
    };
    void findMembers();
    return () => { cancelled = true; };
  }, [memberSearch, showNew, userId]);

  async function startConversation(member: Member) {
    if (groupMode) { setSelectedMembers(current => current.includes(member.id) ? current.filter(id => id !== member.id) : [...current, member.id]); return; }
    if (!supabase || busy) return;
    setBusy(true); setError("");
    const directKey = [userId, member.id].sort().join(":");
    let { data: conversation, error: lookupError } = await supabase.from("conversations").select("id").eq("conversation_type", "direct").eq("direct_key", directKey).maybeSingle();
    if (lookupError) { setError("Recherche de la conversation impossible : " + lookupError.message); setBusy(false); return; }
    if (!conversation) {
      const { data: created, error: createError } = await supabase.from("conversations")
        .insert({ created_by: userId, conversation_type: "direct", direct_key: directKey, title: null, is_group: false })
        .select("id").single();
      if (createError || !created) {
        if (createError?.code === "23505") {
          const retry = await supabase.from("conversations").select("id").eq("conversation_type", "direct").eq("direct_key", directKey).maybeSingle();
          conversation = retry.data;
          if (retry.error || !conversation) { setError("Création impossible : " + (retry.error?.message || createError.message)); setBusy(false); return; }
        } else { setError("Création impossible : " + (createError?.message || "erreur inconnue")); setBusy(false); return; }
      } else conversation = created;
    }
    const { data: existingMembers, error: membersLookupError } = await supabase.from("conversation_members").select("user_id").eq("conversation_id", conversation.id);
    if (membersLookupError) { setError("Vérification des participants impossible : " + membersLookupError.message); setBusy(false); return; }
    const existingIds = new Set((existingMembers || []).map((row: any) => row.user_id));
    const missingMembers = [userId, member.id].filter(id => !existingIds.has(id)).map(id => ({ conversation_id: conversation!.id, user_id: id }));
    if (missingMembers.length) {
      const { error: memberError } = await supabase.from("conversation_members").insert(missingMembers);
      if (memberError) { setError("Ajout du participant impossible : " + memberError.message); setBusy(false); return; }
    }
    setShowNew(false); setMemberSearch(""); setActiveId(conversation.id);
    await loadConversations(); setBusy(false);
  }

  async function createGroup() {
    if (!supabase || busy || selectedMembers.length < 2 || groupTitle.trim().length < 2 || groupTitle.trim().length > 100) return;
    setBusy(true); setError("");
    const { data: conversation, error: createError } = await supabase.from("conversations").insert({ created_by: userId, conversation_type: "group", direct_key: null, is_group: true, title: groupTitle.trim() }).select("id").single();
    if (createError || !conversation) { setError("Création du groupe impossible : " + (createError?.message || "erreur inconnue")); setBusy(false); return; }
    const participants = [userId, ...selectedMembers].map(id => ({ conversation_id: conversation.id, user_id: id }));
    const { error: memberError } = await supabase.from("conversation_members").insert(participants);
    if (memberError) { setError("Ajout des membres impossible : " + memberError.message); setBusy(false); return; }
    setShowNew(false); setGroupMode(false); setSelectedMembers([]); setGroupTitle(""); setMemberSearch(""); setActiveId(conversation.id);
    await loadConversations(); setBusy(false);
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!supabase || !activeId || !body || busy || !online) return;
    setBusy(true); setError("");
    const { data, error: sendError } = await supabase.from("messages").insert({ conversation_id: activeId, sender_id: userId, body }).select("id,conversation_id,sender_id,body,created_at,read_at").single();
    if (sendError) setError("Envoi impossible : " + sendError.message);
    else { setMessages(current => current.some(m => m.id === (data as Message).id) ? current : [...current, data as Message]); setDraft(""); void loadConversations(); }
    setBusy(false);
  }

  if (!supabase) return <section className="messages-hub"><div className="messages-welcome"><MessageCircle size={34}/><h3>Messagerie indisponible</h3><p>La connexion Supabase n’est pas configurée.</p></div></section>;

  return <section className="messages-hub messages-live" aria-label="Messagerie KOUMA">
    <aside className={"messages-sidebar " + (activeId ? "messages-sidebar-mobile-hidden" : "")}>
      <div className="messages-sidebar-head"><div><span className="messages-eyebrow">COMMUNICATION PRIVÉE</span><h2>Messages</h2><p>Échangez directement avec les membres.</p></div><button className="messages-icon-button" onClick={() => setShowNew(true)} title="Nouvelle conversation"><Plus size={19}/></button></div>
      <label className="messages-search"><Search size={16}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher une conversation"/></label>
      <div className="messages-filters"><span>{conversations.length} conversation(s)</span><span className={online ? "messages-online" : "messages-offline"}>{online ? <Wifi size={13}/> : <WifiOff size={13}/>} {online ? "En ligne" : "Hors ligne"}</span></div>
      <div className="messages-conversation-list">
        {loading ? <p className="messages-muted">Chargement…</p> : visibleConversations.length ? visibleConversations.map(c => {
          const other = c.members.find(m => m.id !== userId);
          const title = c.is_group ? (c.title || "Groupe KOUMA") : (other?.display_name || other?.username || "Membre KOUMA");
          return <button key={c.id} className={"messages-conversation-item " + (activeId === c.id ? "selected" : "")} onClick={() => setActiveId(c.id)}>
            <span className="messages-avatar">{other?.avatar_path && avatarUrl(other.avatar_path) ? <img src={avatarUrl(other.avatar_path)!} alt=""/> : <Users size={18}/>}</span>
            <span className="messages-conversation-copy"><strong>{title}</strong><small>{c.lastMessage?.body || (c.is_group ? "Groupe créé" : "Démarrer la conversation")}</small></span>
            {c.unread ? <span className="messages-unread">{c.unread}</span> : null}
          </button>;
        }) : <div className="messages-empty-list"><MessageCircle size={25}/><strong>Aucune conversation</strong><span>Commencez par contacter un membre de votre ville.</span></div>}
      </div>
      <button type="button" className="messages-find-member" onClick={() => setShowNew(true)}><Users size={17}/> Nouvelle conversation <ArrowRight size={15}/></button>
    </aside>
    <div className={"messages-main " + (!activeId ? "messages-main-mobile-hidden" : "")}>
      {activeConversation ? <>
        <header className="messages-main-top"><button className="messages-icon-button messages-back" onClick={() => setActiveId(null)} aria-label="Retour"><ArrowLeft size={18}/></button><div className="messages-avatar">{activeConversation.members.find(m => m.id !== userId)?.avatar_path ? <img src={avatarUrl(activeConversation.members.find(m => m.id !== userId)!.avatar_path)!} alt=""/> : <Users size={18}/>}</div><div><strong>{activeConversation.is_group ? activeConversation.title || "Groupe KOUMA" : activeConversation.members.find(m => m.id !== userId)?.display_name || "Membre KOUMA"}</strong><span>Conversation privée · KOUMA</span></div></header>
        <div className="messages-thread">
          {messages.length ? messages.map(m => <div key={m.id} className={"messages-bubble-row " + (m.sender_id === userId ? "mine" : "theirs")}><div className="messages-bubble"><p>{m.body}</p><small>{new Date(m.created_at).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})} {m.sender_id === userId && (m.read_at ? <CheckCheck size={12}/> : <Check size={12}/>)}</small></div></div>) : <div className="messages-thread-empty"><MessageCircle size={27}/><strong>Début de votre conversation</strong><span>Envoyez le premier message.</span></div>}
        </div>
        {!online && <div className="messages-offline-note"><WifiOff size={14}/> Connexion absente : l’envoi sera disponible au retour d’Internet. Le relais Mesh Android n’est pas encore actif.</div>}
        <form className="messages-composer" onSubmit={sendMessage}><textarea value={draft} onChange={e => setDraft(e.target.value)} placeholder="Écrire un message…" rows={1} maxLength={4000} disabled={!online}/><button type="submit" disabled={!draft.trim() || busy || !online} aria-label="Envoyer"><Send size={18}/></button></form>
      </> : <div className="messages-welcome"><div className="messages-welcome-icon"><MessageCircle size={31}/></div><span className="messages-eyebrow">MESSAGERIE KOUMA</span><h3>La parole circule en privé.</h3><p>Sélectionnez une conversation ou démarrez un échange avec un membre découvrable.</p><button className="messages-primary-action" onClick={() => setShowNew(true)}><Plus size={16}/> Nouvelle conversation</button></div>}
    </div>
    {showNew && <div className="messages-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShowNew(false); }}><section className="messages-new-modal"><header><div><span className="messages-eyebrow">NOUVEL ÉCHANGE</span><h3>Contacter un membre</h3></div><button className="messages-icon-button" onClick={() => setShowNew(false)}><X size={18}/></button></header><div className="messages-new-mode"><button className={!groupMode ? "active" : ""} onClick={() => { setGroupMode(false); setSelectedMembers([]); }}>Message privé</button><button className={groupMode ? "active" : ""} onClick={() => { setGroupMode(true); setSelectedMembers([]); }}>Créer un groupe</button></div>{groupMode && <label className="messages-group-title">Nom du groupe<input value={groupTitle} onChange={e => setGroupTitle(e.target.value)} maxLength={80} placeholder="Ex. Famille, équipe, quartier"/></label>}<label className="messages-search"><Search size={16}/><input autoFocus value={memberSearch} onChange={e => setMemberSearch(e.target.value)} placeholder="Nom ou identifiant (2 caractères minimum)"/></label><div className="messages-member-results">{members.map(member => <button key={member.id} className={selectedMembers.includes(member.id) ? "chosen" : ""} onClick={() => void startConversation(member)} disabled={busy}><span className="messages-avatar">{member.avatar_path && avatarUrl(member.avatar_path) ? <img src={avatarUrl(member.avatar_path)!} alt=""/> : <Users size={18}/>}</span><span><strong>{member.display_name || member.username}</strong><small>@{member.username || "membre"} · {member.city || "KOUMA"}</small></span><ArrowRight size={16}/>{groupMode && selectedMembers.includes(member.id) ? <Check size={16}/> : null}</button>)}{memberSearch.trim().length >= 2 && !members.length && <p className="messages-muted">Aucun membre découvrable trouvé.</p>}{memberSearch.trim().length < 2 && <><p className="messages-muted">Recherchez un membre par son nom ou son identifiant.</p><button type="button" className="messages-explore-members" onClick={onExploreMembers}>Explorer l’annuaire KOUMA <ArrowRight size={14}/></button></>}</div><small className="messages-privacy-note"><LockKeyhole size={13}/> Seuls les profils publics apparaissent dans cette recherche.</small>{groupMode && <button className="messages-primary-action messages-create-group" disabled={busy || selectedMembers.length < 2 || groupTitle.trim().length < 2 || groupTitle.trim().length > 100} onClick={() => void createGroup()}>Créer le groupe ({selectedMembers.length} membre(s)) <ArrowRight size={15}/></button>}</section></div>}
    {error && <div className="messages-error" role="alert"><CircleAlert size={15}/>{error}<button onClick={() => setError("")} aria-label="Fermer"><X size={14}/></button></div>}
  </section>;
}
