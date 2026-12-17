import { useCallback, useEffect, useRef, useState } from "react";
import { Search, Users, UserPlus, UserCheck, MapPin, UserRound, X } from "lucide-react";
import { supabase } from "../lib/supabase";

type Member = { id:string; username:string|null; display_name:string; bio:string; city:string; avatar_path:string|null; is_verified:boolean; };
type Props = { userId:string; profile:Member|null; avatarUrl:string|null };
type MemberPost = { id:string; body:string; media_type:string|null; media_path:string|null; created_at:string };

const panel:React.CSSProperties={background:"#fff",border:"1px solid #e2e8f0",borderRadius:14,padding:16};
const muted:React.CSSProperties={color:"#64748b",fontSize:13,lineHeight:1.5};
const button:React.CSSProperties={border:0,borderRadius:9,padding:"9px 13px",background:"#1a4d8f",color:"#fff",fontWeight:700,cursor:"pointer"};

export default function MemberDirectory({userId,profile,avatarUrl}:Props){
 const [members,setMembers]=useState<Member[]>([]);
 const [query,setQuery]=useState("");
 const [following,setFollowing]=useState<string[]>([]);
 const [followersCount,setFollowersCount]=useState(0);
 const [followingCount,setFollowingCount]=useState(0);
 const [ownPosts,setOwnPosts]=useState<MemberPost[]>([]);
 const [selected,setSelected]=useState<Member|null>(null);
 const [selectedPosts,setSelectedPosts]=useState<MemberPost[]>([]);
 const [ownMediaUrls,setOwnMediaUrls]=useState<Record<string,string>>({});
 const [selectedMediaUrls,setSelectedMediaUrls]=useState<Record<string,string>>({});
 const [selectedFollowers,setSelectedFollowers]=useState(0);
 const [selectedFollowing,setSelectedFollowing]=useState(0);
 const [selectedFollowed,setSelectedFollowed]=useState(false);
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [avatarUrls,setAvatarUrls]=useState<Record<string,string>>({});
 const modalCloseRef=useRef<HTMLButtonElement>(null);

 useEffect(()=>{
  if(!selected)return;
  const previousOverflow=document.body.style.overflow;
  document.body.style.overflow="hidden";
  modalCloseRef.current?.focus();
  const onKeyDown=(event:KeyboardEvent)=>{if(event.key==="Escape")setSelected(null);};
  document.addEventListener("keydown",onKeyDown);
  return ()=>{
   document.body.style.overflow=previousOverflow;
   document.removeEventListener("keydown",onKeyDown);
  };
 },[selected]);


 const load=useCallback(async()=>{
  if(!supabase){setLoading(false);return;}
  setLoading(true);setError("");
  const [m,f,ownF,ownP]=await Promise.all([
   supabase.from("profiles").select("id,username,display_name,bio,city,avatar_path,is_verified").eq("is_discoverable",true).eq("city",profile?.city || "Bouaké").neq("id",userId).order("display_name").limit(40),
   supabase.from("member_follows").select("following_id").eq("follower_id",userId),
   supabase.from("member_follows").select("follower_id", {count:"exact",head:true}).eq("following_id",userId),
   supabase.from("community_posts").select("id,body,media_type,media_path,created_at").eq("author_id",userId).eq("status","published").eq("visibility","city").eq("city",profile?.city || "Bouaké").order("created_at",{ascending:false}).limit(20)
  ]);
  if(m.error||f.error||ownF.error||ownP.error)setError("Certaines informations de membres ne sont pas disponibles.");
  const list=(m.data||[]) as Member[];
  setMembers(list);setFollowing((f.data||[]).map(x=>x.following_id));
  setFollowersCount(ownF.count||0);setFollowingCount((f.data||[]).length);
  const ownList=(ownP.data||[]) as MemberPost[];
  setOwnPosts(ownList);
  const ownMedia=await Promise.all(ownList.filter(p=>p.media_path).map(async p=>{const {data}=await supabase!.storage.from("kouma-posts").createSignedUrl(p.media_path!,3600);return [p.id,data?.signedUrl||""] as const;}));
  setOwnMediaUrls(Object.fromEntries(ownMedia));
  const urls=await Promise.all(list.filter(x=>x.avatar_path).map(async x=>{
   const {data}=await supabase!.storage.from("kouma-avatars").createSignedUrl(x.avatar_path!,3600);
   return [x.id,data?.signedUrl||""] as const;
  }));
  setAvatarUrls(Object.fromEntries(urls));setLoading(false);
 },[userId, profile?.city]);

 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  if(!supabase)return;
  const ch=supabase.channel("member-follows-live")
   .on("postgres_changes",{event:"*",schema:"public",table:"member_follows"},()=>void load())
   .on("postgres_changes",{event:"*",schema:"public",table:"community_posts"},()=>void load())
   .subscribe();
  return()=>{if(supabase)void supabase.removeChannel(ch);};
 },[load]);

 async function openMember(member:Member){
  if(!supabase)return;
  setSelected(member);setBusy(true);setError("");
  const [f1,f2,rel,p]=await Promise.all([
   supabase.from("member_follows").select("follower_id",{count:"exact",head:true}).eq("following_id",member.id),
   supabase.from("member_follows").select("following_id",{count:"exact",head:true}).eq("follower_id",member.id),
   supabase.from("member_follows").select("following_id").eq("follower_id",userId).eq("following_id",member.id).maybeSingle(),
   supabase.from("community_posts").select("id,body,media_type,media_path,created_at").eq("author_id",member.id).eq("status","published").eq("visibility","city").eq("city",member.city || "Bouaké").order("created_at",{ascending:false}).limit(20)
  ]);
  const posts=(p.data||[]) as MemberPost[];
  const media=await Promise.all(posts.filter(x=>x.media_path).map(async x=>{const {data}=await supabase!.storage.from("kouma-posts").createSignedUrl(x.media_path!,3600);return [x.id,data?.signedUrl||""] as const;}));
  setSelectedMediaUrls(Object.fromEntries(media));
  setSelectedFollowers(f1.count||0);setSelectedFollowing(f2.count||0);setSelectedFollowed(Boolean(rel.data));setSelectedPosts(posts);
  setBusy(false);
 }

 async function toggleFollow(member:Member){
  if(!supabase||busy)return;
  setBusy(true);setError("");
  const isFollowing=following.includes(member.id);
  const result=isFollowing
   ? await supabase.from("member_follows").delete().eq("follower_id",userId).eq("following_id",member.id)
   : await supabase.from("member_follows").insert({follower_id:userId,following_id:member.id});
  if(result.error)setError("Impossible de modifier cet abonnement. Réessayez.");
  else {setFollowing(v=>isFollowing?v.filter(id=>id!==member.id):[...v,member.id]);if(selected?.id===member.id){setSelectedFollowed(!isFollowing);setSelectedFollowers(count=>Math.max(0,count+(isFollowing?-1:1)));}await load();}
  setBusy(false);
 }

 const filtered=members.filter(m=>(m.display_name+" "+(m.username||"")+" "+(m.city||"")).toLowerCase().includes(query.trim().toLowerCase()));
 return <section id="profil" className="kouma-member-directory" style={{...panel,margin:"18px 0"}}>
  <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:14}}>
   <div style={{width:54,height:54,borderRadius:"50%",overflow:"hidden",display:"grid",placeItems:"center",background:"#eaf0f7",color:"#1a4d8f",flex:"0 0 54px"}}>
    {avatarUrl?<img src={avatarUrl} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:<UserRound size={25}/>}
   </div>
   <div style={{minWidth:0,flex:1}}><small style={{...muted,fontWeight:800,letterSpacing:1}}>VOTRE PROFIL PUBLIC</small><h2 style={{margin:"3px 0",fontSize:19,color:"#172033"}}>{profile?.display_name||"Membre KOUMA"}</h2><p style={{...muted,margin:0}}>@{profile?.username||"membre"} · {profile?.city||"Bouaké"}</p></div>
  </div>
  {profile?.bio&&<p style={{...muted,margin:"0 0 12px"}}>{profile.bio}</p>}
  <div style={{display:"flex",gap:20,flexWrap:"wrap",padding:"10px 0",borderTop:"1px solid #edf1f5",borderBottom:"1px solid #edf1f5"}}>
   <span><strong>{ownPosts.length}</strong> <small style={muted}>publications récentes</small></span>
   <span><strong>{followersCount}</strong> <small style={muted}>abonnés</small></span>
   <span><strong>{followingCount}</strong> <small style={muted}>abonnements</small></span>
  </div>
  <h3 style={{fontSize:16,margin:"16px 0 9px",color:"#172033"}}>Mes dernières publications</h3>
  {ownPosts.length?ownPosts.slice(0,4).map(p=><article key={p.id} style={{padding:"9px 0",borderBottom:"1px solid #edf1f5"}}><p style={{margin:"0 0 5px",fontSize:14,whiteSpace:"pre-wrap"}}>{p.body}</p>{ownMediaUrls[p.id]&&<>{p.media_type==="video"?<video src={ownMediaUrls[p.id]} controls playsInline style={{width:"100%",maxHeight:260,borderRadius:10,background:"#111"}}/>:<img src={ownMediaUrls[p.id]} alt="Média de la publication" loading="lazy" style={{width:"100%",maxHeight:260,objectFit:"contain",borderRadius:10,background:"#f1f5f9"}}/>}</>}<small style={muted}>{new Date(p.created_at).toLocaleString("fr-FR")}</small></article>):<p style={muted}>Vos publications apparaîtront ici.</p>}
  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap",marginTop:18}}>
   <div><h3 style={{fontSize:17,margin:0,color:"#172033"}}><Users size={17} style={{verticalAlign:"-3px"}}/> Découvrir les membres</h3><p style={{...muted,margin:"4px 0 0"}}>Consultez les profils publics et abonnez-vous aux membres.</p></div>
   <label style={{display:"flex",alignItems:"center",gap:7,border:"1px solid #dbe3ed",borderRadius:9,padding:"8px 10px",minWidth:180}}><Search size={16}/><input aria-label="Rechercher un membre" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nom ou identifiant…" style={{border:0,outline:0,width:"100%",minWidth:0}}/></label>
  </div>
  {error&&<p role="alert" style={{...muted,color:"#b91c1c"}}>{error}</p>}
  {loading?<p style={muted}>Chargement des membres…</p>:<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10,marginTop:12}}>
   {filtered.map(member=><article key={member.id} className="kouma-member-card" style={{border:"1px solid #e2e8f0",borderRadius:11,padding:12}}>
    <button type="button" onClick={()=>void openMember(member)} style={{display:"flex",alignItems:"center",gap:10,width:"100%",border:0,padding:0,background:"transparent",textAlign:"left",cursor:"pointer",color:"#172033"}}>
     <span style={{width:40,height:40,borderRadius:"50%",overflow:"hidden",background:"#eaf0f7",display:"grid",placeItems:"center",flex:"0 0 40px"}}>{avatarUrls[member.id]?<img src={avatarUrls[member.id]} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:<UserRound size={19}/>}</span>
     <span style={{minWidth:0}}><strong style={{display:"block"}}>{member.display_name}</strong><small style={muted}>@{member.username||"membre"} {member.is_verified?" · Vérifié":""}</small></span>
    </button>
    <p style={{...muted,margin:"8px 0",minHeight:34}}>{member.bio||"Membre de la communauté KOUMA."}</p>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}><small style={muted}><MapPin size={12} style={{verticalAlign:"-2px"}}/> {member.city||"Bouaké"}</small>
     <button type="button" style={{...button,padding:"7px 10px"}} disabled={busy} onClick={()=>void toggleFollow(member)}>{following.includes(member.id)?<><UserCheck size={14}/> Abonné</>:<><UserPlus size={14}/> Suivre</>}</button>
    </div>
   </article>)}
   {!filtered.length&&<p style={muted}>{members.length?"Aucun membre ne correspond à cette recherche.":"Aucun autre profil public n'est disponible pour le moment."}</p>}
  </div>}
  {selected&&<div className="kouma-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null);}}>
   <section className="kouma-modal" role="dialog" aria-modal="true" aria-labelledby="member-modal-title">
    <div className="kouma-modal-header"><div><span>COMMUNAUTÉ KOUMA</span><h2 id="member-modal-title">{selected.display_name}</h2></div><button ref={modalCloseRef} type="button" className="kouma-modal-close" onClick={()=>setSelected(null)} aria-label="Fermer la fenêtre"><X size={19}/></button></div>
    <div style={{padding:"16px 22px 22px"}}>
     <p style={muted}>@{selected.username||"membre"} · {selected.city||"Bouaké"}</p><p>{selected.bio||"Aucune présentation renseignée."}</p>
     <div style={{display:"flex",gap:18,flexWrap:"wrap",padding:"10px 0",borderTop:"1px solid #edf1f5"}}><span><strong>{selectedPosts.length}</strong> publications récentes</span><span><strong>{selectedFollowers}</strong> abonnés</span><span><strong>{selectedFollowing}</strong> abonnements</span></div>
     <button type="button" style={button} disabled={busy} onClick={()=>void toggleFollow(selected)}>{selectedFollowed?"Ne plus suivre":"Suivre ce membre"}</button>
     <h3 style={{fontSize:16,marginBottom:8}}>Publications</h3>
     {selectedPosts.length?selectedPosts.map(p=><article key={p.id} style={{padding:"10px 0",borderTop:"1px solid #edf1f5"}}><p style={{whiteSpace:"pre-wrap",margin:"0 0 5px"}}>{p.body}</p>{selectedMediaUrls[p.id]&&<>{p.media_type==="video"?<video src={selectedMediaUrls[p.id]} controls playsInline style={{width:"100%",maxHeight:280,borderRadius:10,background:"#111"}}/>:<img src={selectedMediaUrls[p.id]} alt="Média de la publication" loading="lazy" style={{width:"100%",maxHeight:280,objectFit:"contain",borderRadius:10,background:"#f1f5f9"}}/>}</>}<small style={muted}>{new Date(p.created_at).toLocaleString("fr-FR")}</small></article>):<p style={muted}>Aucune publication publique pour le moment.</p>}
    </div>
   </section>
  </div>}
 </section>;
}
