import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Megaphone, RefreshCw, Send, UserRound } from "lucide-react";
import { supabase } from "../lib/supabase";

type Props = { userId: string; neighborhoodId: string | null; isModerator: boolean; city?: string | null };
type PublicAuthor = { name: string; username: string; avatarUrl: string | null };
type Item = { id: string; title: string; body?: string; description?: string; venue?: string; starts_at?: string; ends_at?: string; expires_at?: string; city?: string; visibility: string; neighborhood_id: string | null; status: string; author_id: string; created_at?: string };
const box: React.CSSProperties = { border: "1px solid #e2e8f0", borderRadius: 12, padding: 14, background: "#fff" };
const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: 10, border: "1px solid #cbd5e1", borderRadius: 8, marginTop: 4 };
const btn: React.CSSProperties = { border: 0, borderRadius: 8, padding: "9px 13px", background: "#1a4d8f", color: "#fff", fontWeight: 700, cursor: "pointer" };
const muted: React.CSSProperties = { color: "#64748b", fontSize: 13, lineHeight: 1.5 };

export default function CommunityBoard({ userId, neighborhoodId, isModerator, city: profileCity }: Props) {
  const city = profileCity?.trim() || "Bouaké";
 const [tab,setTab]=useState<"announcements"|"events">("announcements");
 const [announcements,setAnnouncements]=useState<Item[]>([]);
 const [events,setEvents]=useState<Item[]>([]);
 const [authors,setAuthors]=useState<Record<string,PublicAuthor>>({});
 const [responses,setResponses]=useState<Record<string,string>>({});
 const [form,setForm]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [title,setTitle]=useState(""),[body,setBody]=useState(""),[venue,setVenue]=useState("");
 const [start,setStart]=useState(""),[end,setEnd]=useState("");
 const [visibility,setVisibility]=useState<"city"|"neighborhood">("city");
 const [notice,setNotice]=useState(""),[error,setError]=useState("");
 const load=useCallback(async()=>{
  if(!supabase){setLoading(false);setError("Service de données indisponible.");return;}
  setLoading(true);
  const [a,e,r]=await Promise.all([
   supabase.from("community_announcements").select("id,title,body,city,visibility,neighborhood_id,status,author_id,created_at,expires_at").eq("city",city).order("created_at",{ascending:false}).limit(100),
   supabase.from("community_events").select("id,title,description,venue,starts_at,ends_at,city,visibility,neighborhood_id,status,author_id").eq("city",city).order("starts_at").limit(100),
   supabase.from("community_event_rsvps").select("event_id,response").eq("user_id",userId).neq("response","cancelled")
  ]);
  if(a.error||e.error||r.error)setError("Certaines publications ne sont pas accessibles.");
  setAnnouncements(a.data||[]);setEvents(e.data||[]);
  const authorIds=[...new Set([...(a.data||[]),...(e.data||[])].map((item:any)=>item.author_id).filter(Boolean))];
  const nextAuthors:Record<string,PublicAuthor>={};
  if(authorIds.length){
   const {data:profiles}=await supabase.from("discoverable_profiles").select("id,display_name,username,avatar_path").in("id",authorIds);
   const paths=[...new Set((profiles||[]).map((p:any)=>p.avatar_path).filter(Boolean))] as string[];
   const urls:Record<string,string>={};
   if(paths.length){const {data:signed}=await supabase.storage.from("kouma-avatars").createSignedUrls(paths,3600);(signed||[]).forEach((x:any)=>{if(x.path&&x.signedUrl)urls[x.path]=x.signedUrl;});}
   (profiles||[]).forEach((p:any)=>{nextAuthors[p.id]={name:p.display_name||p.username||"Membre KOUMA",username:p.username||"",avatarUrl:p.avatar_path?urls[p.avatar_path]||null:null};});
  }
  setAuthors(nextAuthors);
  setResponses(Object.fromEntries((r.data||[]).map((x:any)=>[x.event_id,x.response])));
  setLoading(false);
 },[userId,city]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  if(!supabase)return;
  const ch=supabase.channel("community-board-live")
   .on("postgres_changes",{event:"*",schema:"public",table:"community_announcements"},()=>void load())
   .on("postgres_changes",{event:"*",schema:"public",table:"community_events"},()=>void load()).subscribe();
  return()=>{if(supabase)void supabase.removeChannel(ch);};
 },[load]);
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||busy)return;setBusy(true);setError("");setNotice("");
  const common={author_id:userId,city,neighborhood_id:visibility==="neighborhood"?neighborhoodId:null,visibility,status:"pending"};
  let result;
  if(tab==="announcements")result=await supabase.from("community_announcements").insert({...common,title:title.trim(),body:body.trim(),expires_at:new Date(Date.now()+30*86400000).toISOString()});
  else{
   const s=new Date(start),f=new Date(end);
   if(!start||!end||s<=new Date()||f<=s){setError("Choisissez une date future et une fin postérieure au début.");setBusy(false);return;}
   result=await supabase.from("community_events").insert({...common,title:title.trim(),description:body.trim(),venue:venue.trim(),starts_at:s.toISOString(),ends_at:f.toISOString()});
  }
  if(result.error)setError("Envoi impossible. Vérifiez les champs et votre session.");
  else{setNotice("Proposition envoyée. Elle sera visible après validation.");setTitle("");setBody("");setVenue("");setStart("");setEnd("");setForm(false);await load();}
  setBusy(false);
 }
 async function moderate(table:"community_announcements"|"community_events",id:string,status:string){
  if(!supabase||!isModerator||busy)return;setBusy(true);
  const {error:e}=await supabase.from(table).update({status,updated_at:new Date().toISOString()}).eq("id",id);
  if(e)setError("Action de modération refusée.");await load();setBusy(false);
 }
 async function respond(id:string,response:"going"|"interested"){
  if(!supabase||busy)return;setBusy(true);
  const old=responses[id];
  const {error:e}=old?await supabase.from("community_event_rsvps").update({response,updated_at:new Date().toISOString()}).eq("event_id",id).eq("user_id",userId):await supabase.from("community_event_rsvps").insert({event_id:id,user_id:userId,response});
  if(e)setError("Réponse non enregistrée.");else setResponses(v=>({...v,[id]:response}));
  setBusy(false);
 }
 const items=tab==="announcements"?announcements:events;
 const now=Date.now();
 const visibleItems=items.filter(x=>{
  const sameCity=(x.city||"").trim().toLocaleLowerCase()===city.toLocaleLowerCase();
  const visible=sameCity&&(x.visibility==="city"||(Boolean(neighborhoodId)&&x.neighborhood_id===neighborhoodId));
  const active=tab==="announcements"
   ? Boolean(x.expires_at&&new Date(x.expires_at).getTime()>now)
   : Boolean(x.ends_at&&new Date(x.ends_at).getTime()>now);
  return (x.status==="published"&&visible&&active)||x.author_id===userId||(isModerator&&x.status==="pending");
 });
 return <section style={{...box,margin:"18px 0",padding:18}}>
  <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"center"}}>
   <div><small style={{color:"#d97706",fontWeight:800,letterSpacing:1}}>VIE COMMUNAUTAIRE</small><h2 style={{margin:"5px 0",color:"#172033"}}>Annonces & événements</h2><p style={{...muted,margin:0}}>Informations locales, rencontres et activités de {city}.</p></div>
   <button style={btn} onClick={()=>setForm(v=>!v)}><Send size={15}/> {form?"Fermer":"Proposer"}</button>
  </div>
  <div style={{display:"flex",gap:8,flexWrap:"wrap",margin:"14px 0"}}>
   <button style={{...btn,background:tab==="announcements"?"#1a4d8f":"#eaf0f7",color:tab==="announcements"?"white":"#1a4d8f"}} onClick={()=>{setTab("announcements");setForm(false)}}><Megaphone size={15}/> Annonces</button>
   <button style={{...btn,background:tab==="events"?"#1a4d8f":"#eaf0f7",color:tab==="events"?"white":"#1a4d8f"}} onClick={()=>{setTab("events");setForm(false)}}><CalendarDays size={15}/> Événements</button>
   <button style={{...btn,background:"#fff",color:"#1a4d8f",border:"1px solid #cbd5e1"}} onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Actualiser</button>
  </div>
  {form&&<form onSubmit={submit} style={{...box,display:"grid",gap:10,background:"#f8fafc",marginBottom:14}}>
   <label style={muted}>Titre<input style={field} value={title} onChange={e=>setTitle(e.target.value.slice(0,140))} minLength={4} maxLength={140} required/></label>
   <label style={muted}>{tab==="events"?"Description":"Message"}<textarea style={{...field,minHeight:90}} value={body} onChange={e=>setBody(e.target.value.slice(0,3000))} minLength={10} maxLength={3000} required/></label>
   {tab==="events"&&<>
    <label style={muted}>Lieu<input style={field} value={venue} onChange={e=>setVenue(e.target.value.slice(0,180))} minLength={2} maxLength={180} required/></label>
    <label style={muted}>Début<input style={field} type="datetime-local" value={start} onChange={e=>setStart(e.target.value)} required/></label>
    <label style={muted}>Fin<input style={field} type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)} required/></label>
   </>}
   <label style={muted}>Diffusion<select style={field} value={visibility} onChange={e=>setVisibility(e.target.value as "city"|"neighborhood")}><option value="city">Toute la ville</option><option value="neighborhood" disabled={!neighborhoodId}>Mon quartier uniquement</option></select></label>
   <p style={muted}>Toute proposition attend une validation de modération avant diffusion.</p>
   <button style={btn} type="submit" disabled={busy||(visibility==="neighborhood"&&!neighborhoodId)}>{busy?"Envoi…":"Envoyer pour validation"}</button>
  </form>}
  {notice&&<p role="status" style={{...muted,color:"#166534"}}>{notice}</p>}{error&&<p role="alert" style={{...muted,color:"#b91c1c"}}>{error}</p>}
  {loading?<p style={muted}>Chargement…</p>:<div style={{display:"grid",gap:10}}>
   {visibleItems.map(x=><article key={x.id} style={box}>
    <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}>{authors[x.author_id]?.avatarUrl?<img src={authors[x.author_id].avatarUrl!} alt="" style={{width:30,height:30,borderRadius:"50%",objectFit:"cover"}}/>:<span style={{width:30,height:30,borderRadius:"50%",display:"grid",placeItems:"center",background:"#edf3fa",color:"#1a4d8f"}}><UserRound size={15}/></span>}<span style={{fontSize:12,color:"#475467"}}><strong style={{display:"block",color:"#172033"}}>{authors[x.author_id]?.name||"Membre KOUMA"}</strong>{authors[x.author_id]?.username?`@${authors[x.author_id].username}`:"Profil public non renseigné"}</span></div>
    <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><strong>{x.title}</strong>{x.status!=="published"&&<small style={{color:"#9a3412"}}>En attente de validation</small>}</div>
    <p style={{...muted,whiteSpace:"pre-wrap"}}>{tab==="events"?x.description:x.body}</p>
    {tab==="events"?<p style={muted}><CalendarDays size={13}/> {new Date(x.starts_at!).toLocaleString("fr-FR")} – {new Date(x.ends_at!).toLocaleString("fr-FR")}<br/>{x.venue}</p>:<p style={muted}>Expire le {new Date(x.expires_at!).toLocaleDateString("fr-FR")}</p>}
    {tab==="events"&&x.status==="published"&&<div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button style={btn} disabled={busy} onClick={()=>void respond(x.id,"going")}>{responses[x.id]==="going"?"✓ Je participe":"Je participe"}</button><button style={{...btn,background:"#64748b"}} disabled={busy} onClick={()=>void respond(x.id,"interested")}>{responses[x.id]==="interested"?"✓ Intéressé":"Intéressé"}</button></div>}
    {isModerator&&x.status==="pending"&&<div style={{display:"flex",gap:8,marginTop:10}}><button style={btn} disabled={busy} onClick={()=>void moderate(tab==="events"?"community_events":"community_announcements",x.id,"published")}>Publier</button><button style={{...btn,background:"#64748b"}} disabled={busy} onClick={()=>void moderate(tab==="events"?"community_events":"community_announcements",x.id,tab==="events"?"cancelled":"archived")}>Refuser</button></div>}
   </article>)}
   {visibleItems.length===0&&<p style={muted}>Aucune publication visible pour le moment.</p>}
  </div>}
 </section>;
}
