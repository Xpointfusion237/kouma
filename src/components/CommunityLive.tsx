import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Radio, Video, VideoOff, Mic, MicOff, Send, Heart, Hand, Users, ShieldCheck, Play, Square, LoaderCircle, Volume2, VolumeX } from "lucide-react";
import { supabase } from "../lib/supabase";

type LiveRoom = {
  id: string; host_id: string; title: string; description: string; city: string;
  visibility: "public" | "city"; status: "live" | "ended"; publisher_session_id: string | null;
  viewer_count: number; started_at: string;
};
type LiveMessage = { id: string; room_id: string; author_id: string; body: string; created_at: string };
type JoinRequest = { id: string; room_id: string; user_id: string; status: string; created_at: string };
type Props = { userId: string; city: string; isModerator: boolean };

const panel: React.CSSProperties = { background: "#fff", border: "1px solid #dce4ee", borderRadius: 16, padding: 16 };
const primary: React.CSSProperties = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, border: 0, borderRadius: 10, padding: "11px 15px", background: "#1a4d8f", color: "#fff", fontWeight: 700, cursor: "pointer" };
const secondary: React.CSSProperties = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, border: "1px solid #dce4ee", borderRadius: 10, padding: "10px 13px", background: "#fff", color: "#1a4d8f", fontWeight: 650, cursor: "pointer" };
const mutedText: React.CSSProperties = { color: "#64748b", fontSize: 13 };

async function waitForIce(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === "complete") return;
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => { cleanup(); reject(new Error("Connexion vidéo trop lente. Vérifiez votre réseau.")); }, 12000);
    const check = () => { if (pc.iceGatheringState === "complete") { cleanup(); resolve(); } };
    const cleanup = () => { window.clearTimeout(timeout); pc.removeEventListener("icegatheringstatechange", check); };
    pc.addEventListener("icegatheringstatechange", check);
    check();
  });
}

export default function CommunityLive({ userId, city, isModerator }: Props) {
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<LiveRoom | null>(null);
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [myRequestStatus, setMyRequestStatus] = useState<string | null>(null);
  const [speakerBusy, setSpeakerBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"public" | "city">("public");
  const [draft, setDraft] = useState("");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [busy, setBusy] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [viewerMuted, setViewerMuted] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const speakerPcRef = useRef<RTCPeerConnection | null>(null);
  const hostListenerPcRef = useRef<RTCPeerConnection | null>(null);
  const hostListenerSessionRef = useRef<string | null>(null);
  const hostSpeakerAudioRef = useRef<HTMLAudioElement>(null);
  const hostSpeakerStreamRef = useRef<MediaStream | null>(null);
  const viewerSessionRef = useRef<string | null>(null);
  const speakerSubscribedRef = useRef<Set<string>>(new Set());
  const speakerSubscriptionQueueRef = useRef<Promise<void>>(Promise.resolve());
  const speakerStreamRef = useRef<MediaStream | null>(null);
  const isHostRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const invoke = async (body: Record<string, unknown>) => {
    if (!supabase) throw new Error("Service KOUMA indisponible.");
    const { data, error: fnError } = await supabase.functions.invoke("kouma-live", { body });
    if (fnError) {
      // Supabase renvoie parfois le corps JSON de l'Edge Function dans context,
      // et non dans data : le lire pour afficher la véritable cause du 4xx/5xx.
      const context = (fnError as { context?: Response }).context;
      const details = context instanceof Response
        ? await context.clone().json().catch(() => null)
        : null;
      throw new Error(
        details?.error ||
        details?.message ||
        data?.error ||
        fnError.message ||
        "Le service Live est indisponible."
      );
    }
    if (data?.error) throw new Error(data.error);
    return data;
  };

  const loadRooms = useCallback(async () => {
    if (!supabase) return;
    const { data, error: queryError } = await supabase.from("community_live_rooms")
      .select("id,host_id,title,description,city,visibility,status,publisher_session_id,viewer_count,started_at")
      .eq("status", "live").not("publisher_session_id", "is", null).order("started_at", { ascending: false }).limit(30);
    if (!queryError) setRooms((data || []) as LiveRoom[]);
  }, []);

  const loadRoomContent = useCallback(async (roomId: string) => {
    if (!supabase) return;
    const [{ data: messageRows }, { data: requestRows }, { data: ownRequest }] = await Promise.all([
      supabase.from("community_live_messages").select("id,room_id,author_id,body,created_at").eq("room_id", roomId).order("created_at", { ascending: true }).limit(100),
      supabase.from("community_live_join_requests").select("id,room_id,user_id,status,created_at").eq("room_id", roomId).eq("status", "pending").order("created_at", { ascending: true }).limit(30),
      supabase.from("community_live_join_requests").select("status").eq("room_id", roomId).eq("user_id", userId).maybeSingle()
    ]);
    setMessages((messageRows || []) as LiveMessage[]);
    setRequests((requestRows || []) as JoinRequest[]);
    setMyRequestStatus(ownRequest?.status || null);
  }, [userId]);

  useEffect(() => { void loadRooms(); }, [loadRooms]);
  useEffect(() => {
    if (!activeRoom || !supabase) return;
    void loadRoomContent(activeRoom.id);
    const channel = supabase.channel("kouma-live-room-" + activeRoom.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_live_rooms", filter: "id=eq." + activeRoom.id }, payload => {
        if (payload.eventType === "UPDATE" && (payload.new as LiveRoom).status === "ended") {
          setNotice("Ce direct est terminé.");
          pcRef.current?.getSenders().forEach(sender => sender.track?.stop());
          pcRef.current?.close(); pcRef.current = null;
          stopSpeaking();
          viewerSessionRef.current = null;
          speakerSubscribedRef.current.clear();
          setActiveRoom(null);
          setStream(null);
        }
        void loadRooms();
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "community_live_messages", filter: "room_id=eq." + activeRoom.id }, payload => {
        const row = payload.new as LiveMessage;
        setMessages(current => current.some(item => item.id === row.id) ? current : [...current, row]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "community_live_join_requests", filter: "room_id=eq." + activeRoom.id }, () => {
        void loadRoomContent(activeRoom.id);
        if (viewerSessionRef.current && pcRef.current) void subscribeSpeakerAudio(activeRoom.id, viewerSessionRef.current, pcRef.current);
        else if (isHostRef.current && hostListenerSessionRef.current && hostListenerPcRef.current) {
          void subscribeSpeakerAudio(activeRoom.id, hostListenerSessionRef.current, hostListenerPcRef.current);
        }
      })
      .subscribe();
    return () => { if (supabase) void supabase.removeChannel(channel); };
  }, [activeRoom?.id, loadRoomContent, loadRooms]);

  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream;
  }, [stream, activeRoom]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  async function startBroadcast(room: LiveRoom) {
    if (!supabase || busy) return;
    setBusy(true); setError(""); setNotice("");
    let localStream: MediaStream | null = null;
    let pc: RTCPeerConnection | null = null;
    try {
      localStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: { echoCancellation: true, noiseSuppression: true } });
      setStream(localStream);
      pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
      pcRef.current = pc;
      isHostRef.current = true;
      for (const track of localStream.getTracks()) pc.addTransceiver(track, { direction: "sendonly" });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIce(pc);
      const publisher = await invoke({ action: "publisher-session", roomId: room.id });
      const tracks = pc.getTransceivers().filter(t => t.mid !== null).map(t => ({
        mid: t.mid,
        trackName: t.sender.track?.kind === "audio" ? "microphone" : "camera"
      }));
      const published = await invoke({ action: "publish", roomId: room.id, sessionId: publisher.sessionId, sessionDescription: pc.localDescription, tracks });
      if (!published?.sessionDescription) throw new Error("Le serveur vidéo n'a pas confirmé la diffusion.");
      await pc.setRemoteDescription(published.sessionDescription);
      pc.onconnectionstatechange = () => {
        if (pc?.connectionState === "failed" || pc?.connectionState === "disconnected") setError("La connexion vidéo est instable. Vérifiez votre réseau.");
      };
      setNotice("Vous êtes en direct. Les membres peuvent maintenant vous rejoindre.");
      void startHostSpeakerListening(room.id);
    } catch (err) {
      pc?.close(); pcRef.current = null;
      localStream?.getTracks().forEach(track => track.stop());
      setStream(null);
      try { await invoke({ action: "end", roomId: room.id }); } catch { /* le direct est déjà indisponible */ }
      setError(err instanceof Error ? err.message : "Impossible de démarrer le direct.");
    } finally { setBusy(false); }
  }

  async function createLive(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    const cleanTitle = title.trim();
    if (cleanTitle.length < 3) { setError("Le titre doit contenir au moins 3 caractères."); return; }
    setBusy(true); setError(""); setNotice("");
    const { data, error: insertError } = await supabase.from("community_live_rooms").insert({
      host_id: userId, title: cleanTitle, description: description.trim(), city: city.trim() || "Bouaké",
      visibility, status: "live"
    }).select("id,host_id,title,description,city,visibility,status,publisher_session_id,viewer_count,started_at").single();
    setBusy(false);
    if (insertError || !data) { setError("Impossible de créer le direct. Vérifiez votre connexion."); return; }
    const room = data as LiveRoom;
    setActiveRoom(room);
    setTitle(""); setDescription("");
    await startBroadcast(room);
    await loadRooms();
  }

  async function joinBroadcast(room: LiveRoom) {
    if (connecting || !supabase) return;
    setConnecting(true); setError(""); setNotice("");
    let pc: RTCPeerConnection | null = null;
    try {
      setActiveRoom(room);
      isHostRef.current = false;
      pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
      pcRef.current = pc;
      const received = new MediaStream();
      pc.ontrack = event => {
        received.addTrack(event.track);
        setStream(new MediaStream(received.getTracks()));
      };
      const session = await invoke({ action: "viewer-session", roomId: room.id });
      viewerSessionRef.current = session.sessionId;
      speakerSubscribedRef.current.clear();
      const subscription = await invoke({ action: "subscribe", roomId: room.id, sessionId: session.sessionId });
      if (!subscription?.sessionDescription) throw new Error("Le flux vidéo n'est pas encore disponible.");
      await pc.setRemoteDescription(subscription.sessionDescription);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitForIce(pc);
      await invoke({ action: "renegotiate", roomId: room.id, sessionId: session.sessionId, sessionDescription: pc.localDescription });
      await subscribeSpeakerAudio(room.id, session.sessionId, pc);
      pc.onconnectionstatechange = () => {
        if (pc?.connectionState === "failed") setError("Impossible de recevoir la vidéo. Réessayez avec une meilleure connexion.");
      };
      setNotice("Vous regardez le direct de " + room.city + ".");
      await loadRoomContent(room.id);
    } catch (err) {
      pc?.close(); pcRef.current = null; setStream(null);
      setError(err instanceof Error ? err.message : "Connexion au direct impossible.");
    } finally { setConnecting(false); }
  }

  async function startHostSpeakerListening(roomId: string) {
    try {
      const session = await invoke({ action: "listener-session", roomId });
      const peer = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
      hostListenerPcRef.current = peer;
      hostListenerSessionRef.current = session.sessionId;
      peer.ontrack = event => {
        if (!hostSpeakerStreamRef.current) hostSpeakerStreamRef.current = new MediaStream();
        if (!hostSpeakerStreamRef.current.getTracks().some(track => track.id === event.track.id)) {
          hostSpeakerStreamRef.current.addTrack(event.track);
        }
        if (hostSpeakerAudioRef.current) {
          hostSpeakerAudioRef.current.srcObject = hostSpeakerStreamRef.current;
          void hostSpeakerAudioRef.current.play().catch(() => setNotice("Utilisez le lecteur audio pour entendre les intervenants."));
        }
      };
      await subscribeSpeakerAudio(roomId, session.sessionId, peer);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Écoute des intervenants indisponible pour l'hôte.");
    }
  }

  async function subscribeSpeakerAudio(roomId: string, sessionId: string, peer: RTCPeerConnection) {
    const operation = async () => {
      if (peer.signalingState !== "stable" || peer.connectionState === "closed") return;
      const result = await invoke({ action: "speaker-subscribe", roomId, sessionId, excludeSessionIds: [...speakerSubscribedRef.current] });
      const speakers = Array.isArray(result.speakers) ? result.speakers as Array<{sessionId:string}> : [];
      const fresh = speakers.filter(item => !speakerSubscribedRef.current.has(item.sessionId));
      if (!fresh.length || !result.sessionDescription) return;
      await peer.setRemoteDescription(result.sessionDescription);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      await waitForIce(peer);
      await invoke({ action: "renegotiate", roomId, sessionId, sessionDescription: peer.localDescription });
      fresh.forEach(item => speakerSubscribedRef.current.add(item.sessionId));
    };
    const queued = speakerSubscriptionQueueRef.current.then(operation, operation);
    speakerSubscriptionQueueRef.current = queued.then(() => undefined, () => undefined);
    try { await queued; }
    catch (err) { setError(err instanceof Error ? err.message : "Connexion audio des intervenants impossible."); }
  }

  async function startSpeaking() {
    if (!activeRoom || !myRequestStatus || myRequestStatus !== "approved" || speakerBusy) return;
    setSpeakerBusy(true); setError("");
    let local: MediaStream | null = null;
    let peer: RTCPeerConnection | null = null;
    try {
      local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      const session = await invoke({ action: "speaker-session", roomId: activeRoom.id });
      peer = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
      speakerPcRef.current = peer;
      const audioTrack = local.getAudioTracks()[0];
      if (!audioTrack) throw new Error("Aucun microphone détecté.");
      peer.addTransceiver(audioTrack, { direction: "sendonly" });
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await waitForIce(peer);
      const mid = peer.getTransceivers().find(t => t.sender.track?.kind === "audio")?.mid;
      if (!mid) throw new Error("Piste microphone indisponible.");
      const published = await invoke({ action: "speaker-publish", roomId: activeRoom.id, sessionId: session.sessionId, sessionDescription: peer.localDescription, tracks: [{ mid, trackName: "microphone" }] });
      if (!published?.sessionDescription) throw new Error("Le serveur n'a pas confirmé votre micro.");
      await peer.setRemoteDescription(published.sessionDescription);
      speakerStreamRef.current = local;
      setSpeaking(true);
      setNotice("Votre micro est actif. Vous pouvez intervenir.");
    } catch (err) {
      peer?.close(); speakerPcRef.current = null;
      local?.getTracks().forEach(track => track.stop());
      setError(err instanceof Error ? err.message : "Activation du micro impossible.");
    } finally { setSpeakerBusy(false); }
  }

  function stopSpeaking() {
    speakerPcRef.current?.getSenders().forEach(sender => sender.track?.stop());
    speakerPcRef.current?.close();
    speakerPcRef.current = null;
    speakerStreamRef.current?.getTracks().forEach(track => track.stop());
    speakerStreamRef.current = null;
    setSpeaking(false);
  }

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!supabase || !activeRoom || !body || busy) return;
    if (body.length > 500) { setError("Le commentaire est limité à 500 caractères."); return; }
    setBusy(true);
    const { error: sendError } = await supabase.from("community_live_messages").insert({ room_id: activeRoom.id, author_id: userId, body });
    if (sendError) setError("Commentaire non envoyé. Réessayez.");
    else setDraft("");
    setBusy(false);
  }

  async function reactToLive() {
    if (!supabase || !activeRoom) return;
    const { data: existing } = await supabase.from("community_live_reactions").select("id").eq("room_id", activeRoom.id).eq("user_id", userId).eq("reaction", "like").maybeSingle();
    if (existing) await supabase.from("community_live_reactions").delete().eq("id", existing.id);
    else await supabase.from("community_live_reactions").insert({ room_id: activeRoom.id, user_id: userId, reaction: "like" });
  }

  async function requestToSpeak() {
    if (!supabase || !activeRoom) return;
    const { error: requestError } = await supabase.from("community_live_join_requests").insert({ room_id: activeRoom.id, user_id: userId, status: "pending" });
    if (requestError?.code === "23505") setNotice("Votre demande est déjà en attente.");
    else if (requestError) setError("Demande de prise de parole impossible.");
    else { setMyRequestStatus("pending"); setNotice("Votre demande a été envoyée à l'hôte."); }
  }

  async function reviewRequest(request: JoinRequest, status: "approved" | "rejected") {
    if (!supabase || !activeRoom || (activeRoom.host_id !== userId && !isModerator)) return;
    const { error: reviewError } = await supabase.from("community_live_join_requests").update({ status, reviewed_by: userId, reviewed_at: new Date().toISOString() }).eq("id", request.id);
    if (reviewError) setError("Impossible de traiter cette demande.");
    else { setNotice(status === "approved" ? "Demande acceptée. Le membre peut maintenant activer son micro." : "Demande refusée."); await loadRoomContent(activeRoom.id); }
  }

  async function endBroadcast() {
    if (!activeRoom) return;
    setBusy(true);
    try {
      if (isHostRef.current || isModerator) await invoke({ action: "end", roomId: activeRoom.id });
      pcRef.current?.close(); pcRef.current = null;
      hostListenerPcRef.current?.close(); hostListenerPcRef.current = null;
      hostListenerSessionRef.current = null;
      if (hostSpeakerAudioRef.current) hostSpeakerAudioRef.current.srcObject = null;
      hostSpeakerStreamRef.current?.getTracks().forEach(track => track.stop());
      hostSpeakerStreamRef.current = null;
      stopSpeaking();
      viewerSessionRef.current = null;
      speakerSubscribedRef.current.clear();
      stream?.getTracks().forEach(track => track.stop());
      setStream(null); setActiveRoom(null); setMessages([]); setRequests([]);
      setNotice("Le direct est terminé.");
      await loadRooms();
    } catch (err) { setError(err instanceof Error ? err.message : "Impossible de terminer le direct."); }
    finally { setBusy(false); }
  }

  function toggleMic() {
    stream?.getAudioTracks().forEach(track => { track.enabled = muted; });
    setMuted(value => !value);
  }
  function toggleCamera() {
    stream?.getVideoTracks().forEach(track => { track.enabled = cameraOff; });
    setCameraOff(value => !value);
  }

  const isHost = activeRoom?.host_id === userId;

  return <section style={{ display: "grid", gap: 18 }}>
    <section style={{ ...panel, background: "linear-gradient(120deg,#f4f7fb,#fff)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#1a4d8f" }}><Radio size={22}/><strong>KOUMA LIVE</strong><span style={{ ...mutedText, marginLeft: "auto" }}>DIRECT VIDÉO COMMUNAUTAIRE</span></div>
      <h2 style={{ margin: "12px 0 6px", color: "#172b45" }}>Diffusez ce qui se passe autour de vous.</h2>
      <p style={{ ...mutedText, lineHeight: 1.6, margin: 0 }}>Partagez un événement, une initiative ou un moment de votre ville. Les membres peuvent regarder, commenter, réagir et demander la parole.</p>
    </section>

    {!activeRoom && <section style={panel}>
      <h3 style={{ margin: "0 0 12px", color: "#172b45" }}>Démarrer un direct</h3>
      <form onSubmit={createLive} style={{ display: "grid", gap: 10 }}>
        <input value={title} onChange={e => setTitle(e.target.value)} maxLength={120} minLength={3} required placeholder="Titre du direct" style={{ padding: 12, border: "1px solid #dce4ee", borderRadius: 9, font: "inherit" }}/>
        <textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={500} rows={2} placeholder="De quoi allez-vous parler ? (facultatif)" style={{ padding: 12, border: "1px solid #dce4ee", borderRadius: 9, font: "inherit", resize: "vertical" }}/>
        <label style={{ display: "flex", alignItems: "center", gap: 8, ...mutedText }}><input type="radio" checked={visibility === "public"} onChange={() => setVisibility("public")}/> Visible par tous les membres</label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, ...mutedText }}><input type="radio" checked={visibility === "city"} onChange={() => setVisibility("city")}/> Visible dans ma ville ({city || "Bouaké"})</label>
        <div><button style={primary} disabled={busy}><Video size={17}/>{busy ? "Préparation du direct…" : "Démarrer mon Live"}</button></div>
      </form>
    </section>}

    {activeRoom && <section style={{ ...panel, padding: 0, overflow: "hidden" }}>
      {isHost && <audio ref={hostSpeakerAudioRef} autoPlay controls playsInline style={{ width: "100%", padding: 8, background: "#f4f7fb" }}/>}
      <div style={{ padding: "12px 16px", display: "flex", alignItems: "center", gap: 9, borderBottom: "1px solid #e7edf4" }}>
        <span style={{ width: 9, height: 9, borderRadius: 20, background: "#e34b4b" }}/><strong style={{ color: "#172b45", flex: 1 }}>{activeRoom.title}</strong><span style={mutedText}>{activeRoom.city}</span>
        <button onClick={endBroadcast} style={{ ...secondary, color: "#b42318", padding: "7px 10px" }} disabled={busy}><Square size={14}/> {isHost || isModerator ? "Terminer" : "Quitter"}</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,280px),1fr))" }}>
        <div style={{ background: "#101820", minHeight: 300, position: "relative", display: "grid", placeItems: "center" }}>
          {stream ? <video ref={videoRef} autoPlay playsInline muted={isHost || viewerMuted} controls={!isHost} style={{ width: "100%", maxHeight: 560, objectFit: "contain" }}/> : <div style={{ color: "#fff", textAlign: "center", padding: 30 }}><LoaderCircle size={30}/><p>{connecting ? "Connexion au direct…" : "Initialisation de la vidéo…"}</p></div>}
          {!isHost && <div style={{ position: "absolute", left: 12, bottom: 12 }}><button onClick={() => setViewerMuted(value => !value)} style={secondary}>{viewerMuted ? <Volume2 size={16}/> : <VolumeX size={16}/>} {viewerMuted ? "Activer le son" : "Couper le son"}</button></div>}
          {isHost && <div style={{ position: "absolute", left: 12, bottom: 12, display: "flex", gap: 8 }}>
            <button onClick={toggleMic} style={secondary}>{muted ? <MicOff size={16}/> : <Mic size={16}/>} {muted ? "Activer le micro" : "Couper le micro"}</button>
            <button onClick={toggleCamera} style={secondary}>{cameraOff ? <VideoOff size={16}/> : <Camera size={16}/>} {cameraOff ? "Activer caméra" : "Couper caméra"}</button>
          </div>}
        </div>
        <div style={{ display: "grid", gridTemplateRows: "1fr auto", minHeight: 300, maxHeight: 560 }}>
          <div style={{ padding: 12, overflowY: "auto" }}>
            <strong style={{ color: "#172b45" }}>Commentaires en direct</strong>
            <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
              {messages.map(message => <div key={message.id} style={{ fontSize: 13, lineHeight: 1.45 }}><strong style={{ color: "#1a4d8f" }}>{message.author_id === userId ? "Vous" : "Membre KOUMA"}</strong><div>{message.body}</div></div>)}
              {messages.length === 0 && <p style={mutedText}>Soyez le premier à commenter.</p>}
              <div ref={chatEndRef}/>
            </div>
          </div>
          <div style={{ borderTop: "1px solid #e7edf4", padding: 10 }}>
            <form onSubmit={sendMessage} style={{ display: "flex", gap: 7 }}>
              <input value={draft} onChange={e => setDraft(e.target.value)} maxLength={500} placeholder="Écrire un commentaire…" style={{ minWidth: 0, flex: 1, padding: 10, border: "1px solid #dce4ee", borderRadius: 9, font: "inherit" }}/>
              <button style={primary} aria-label="Envoyer"><Send size={16}/></button>
            </form>
            {!isHost && <div style={{ display: "flex", gap: 7, marginTop: 8, flexWrap: "wrap" }}>
              <button onClick={reactToLive} style={secondary}><Heart size={15}/> Réagir</button>
              {!myRequestStatus && <button onClick={requestToSpeak} style={secondary}><Hand size={15}/> Demander la parole</button>}
              {myRequestStatus === "pending" && <span style={{ ...mutedText, alignSelf: "center" }}>Demande en attente de validation</span>}
              {myRequestStatus === "approved" && <button onClick={() => speaking ? stopSpeaking() : void startSpeaking()} style={speaking ? { ...secondary, color: "#b42318" } : primary} disabled={speakerBusy}>
                {speakerBusy ? <LoaderCircle size={15}/> : speaking ? <MicOff size={15}/> : <Mic size={15}/>}
                {speakerBusy ? "Activation…" : speaking ? "Quitter le micro" : "Activer mon micro"}
              </button>}
              {myRequestStatus === "rejected" && <span style={{ ...mutedText, alignSelf: "center" }}>Demande refusée</span>}
            </div>}
          </div>
        </div>
      </div>
      {(isHost || isModerator) && requests.length > 0 && <div style={{ padding: 14, borderTop: "1px solid #e7edf4" }}>
        <strong style={{ color: "#172b45" }}><Users size={16} style={{ verticalAlign: "middle" }}/> Demandes de prise de parole ({requests.length})</strong>
        {requests.map(request => <div key={request.id} style={{ display: "flex", alignItems: "center", gap: 8, paddingTop: 10, fontSize: 13 }}>
          <span style={{ flex: 1 }}>Membre {request.user_id.slice(0, 8)}</span>
          <button onClick={() => void reviewRequest(request, "approved")} style={secondary}>Accepter</button>
          <button onClick={() => void reviewRequest(request, "rejected")} style={{ ...secondary, color: "#b42318" }}>Refuser</button>
        </div>)}
      </div>}
    </section>}

    {!activeRoom && <section style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><h3 style={{ margin: 0, color: "#172b45" }}>Directs en cours</h3><button onClick={() => void loadRooms()} style={secondary}>Actualiser</button></div>
      {rooms.length === 0 ? <div style={{ ...panel, textAlign: "center", color: "#64748b", padding: 30 }}><Radio size={28}/><p>Aucun direct pour le moment dans les espaces accessibles.</p><small>Vous pouvez être le premier à lancer un Live.</small></div> : rooms.map(room => <article key={room.id} style={{ ...panel, display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 54, height: 54, borderRadius: 12, background: "#edf3fa", color: "#1a4d8f", display: "grid", placeItems: "center" }}><Video size={24}/></div>
        <div style={{ flex: 1, minWidth: 0 }}><strong style={{ color: "#172b45" }}>{room.title}</strong><div style={mutedText}>{room.city} · {room.host_id === userId ? "Votre direct" : "Membre KOUMA"}</div>{room.description && <p style={{ ...mutedText, margin: "4px 0 0" }}>{room.description}</p>}</div>
        {room.host_id === userId ? <button onClick={() => void startBroadcast(room).then(() => setActiveRoom(room))} style={secondary}><Play size={15}/> Reprendre</button> : <button onClick={() => void joinBroadcast(room)} style={primary} disabled={connecting}><Play size={15}/> {connecting ? "Connexion…" : "Regarder"}</button>}
      </article>)}
    </section>}

    {error && <p role="alert" style={{ color: "#b42318", background: "#fff2f0", padding: 11, borderRadius: 9, margin: 0 }}>{error}</p>}
    {notice && <p role="status" style={{ color: "#1a4d8f", background: "#eef5fc", padding: 11, borderRadius: 9, margin: 0 }}>{notice}</p>}
    <p style={mutedText}><ShieldCheck size={14} style={{ verticalAlign: "middle" }}/> Les directs sont soumis aux règles KOUMA. Les commentaires et demandes de parole sont enregistrés pour la modération.</p>
  </section>;
}
