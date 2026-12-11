import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Flag, RefreshCw, CheckCircle2, Clock3, XCircle } from "lucide-react";
import { supabase } from "../lib/supabase";

type Report = {
  id: string; reporter_id: string; reported_user_id: string | null; target_type: string;
  target_id: string; reason: string; details: string; status: string; created_at: string;
};
type Props = { userId: string; isTrustStaff: boolean };

const box = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 18 };
const input = { width: "100%", minWidth: 0, minHeight: 42, padding: "10px 12px", border: "1px solid #d7dee8", borderRadius: 8, color: "#172033", background: "#fff", font: "inherit" };
const button = { minHeight: 38, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "8px 12px", border: 0, borderRadius: 8, color: "#fff", background: "#1a4d8f", fontWeight: 700, cursor: "pointer" } as const;
const label = { display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 700 } as const;
const reasons = [["harassment","Harcèlement"],["fraud","Fraude"],["impersonation","Usurpation d'identité"],["scam","Arnaque"],["dangerous_content","Contenu dangereux"],["false_information","Fausse information"],["spam","Spam"],["privacy_violation","Atteinte à la vie privée"],["other","Autre"]];
const targets = [["user","Profil membre"],["service_provider","Professionnel"],["market_shop","Commerce"],["opportunity","Opportunité"],["knowledge_resource","Ressource de savoir"],["solidarity_post","Publication d'entraide"],["community_alert","Alerte communautaire"],["mobility_report","Signalement mobilité"]];
const statusText: Record<string,string> = { open:"Nouveau", under_review:"En examen", actioned:"Traitement consigné", dismissed:"Non retenu", closed:"Clôturé" };
const reasonText = (v:string) => reasons.find(x=>x[0]===v)?.[1] || v;
const targetText = (v:string) => targets.find(x=>x[0]===v)?.[1] || v;

export default function TrustSafetyHub({ userId, isTrustStaff }: Props) {
  const [reports,setReports] = useState<Report[]>([]);
  const [targetType,setTargetType] = useState("user");
  const [targetId,setTargetId] = useState("");
  const [reason,setReason] = useState("other");
  const [details,setDetails] = useState("");
  const [reviewReason,setReviewReason] = useState<Record<string,string>>({});
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");

  useEffect(() => {
    const receiveTarget = (event: Event) => {
      const detail = (event as CustomEvent<{targetType?: string; targetId?: string}>).detail;
      const allowed = targets.some(([value]) => value === detail?.targetType);
      if (!allowed || !detail?.targetId) return;
      setTargetType(detail.targetType!);
      setTargetId(detail.targetId);
      setDetails("Signalement initié depuis la rubrique « Autour de vous ».");
      setNotice("Élément sélectionné. Choisissez le motif, ajoutez les faits utiles, puis envoyez le signalement.");
    };
    window.addEventListener("kouma-report-target", receiveTarget);
    return () => window.removeEventListener("kouma-report-target", receiveTarget);
  }, []);

  const load = useCallback(async () => {
    if (!supabase) { setError("Service de données indisponible."); setLoading(false); return; }
    setLoading(true); setError("");
    let query = supabase.from("trust_reports")
      .select("id,reporter_id,reported_user_id,target_type,target_id,reason,details,status,created_at")
      .order("created_at",{ascending:false}).limit(100);
    if (!isTrustStaff) query = query.eq("reporter_id",userId);
    const {data,error:loadError} = await query;
    if (loadError) setError("Impossible de charger les signalements. Vérifiez les autorisations.");
    setReports(data || []);
    setLoading(false);
  },[userId,isTrustStaff]);

  useEffect(()=>{ void load(); },[load]);

  async function submitReport(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    const id = targetId.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      setError("L'identifiant de la cible doit être un UUID valide.");
      return;
    }
    if (targetType === "user" && id.toLowerCase() === userId.toLowerCase()) {
      setError("Vous ne pouvez pas signaler votre propre profil.");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    const {error:insertError} = await supabase.from("trust_reports").insert({
      reporter_id:userId, reported_user_id:targetType==="user"?id:null,
      target_type:targetType,target_id:id,reason,details:details.trim(),status:"open"
    });
    if (insertError) setError("Le signalement n'a pas été transmis. Vérifiez l'identifiant et réessayez.");
    else { setNotice("Signalement transmis de manière privée à l'équipe de modération."); setTargetId(""); setDetails(""); await load(); }
    setBusy(false);
  }

  async function review(report:Report,nextStatus:"under_review"|"actioned"|"dismissed"|"closed") {
    if (!supabase || !isTrustStaff || busy) return;
    const why = (reviewReason[report.id] || "").trim();
    if (why.length < 5) { setError("Indiquez un motif de modération d'au moins 5 caractères."); return; }
    setBusy(true); setError(""); setNotice("");
    const actionType = nextStatus === "dismissed" ? "dismiss_report" : "request_changes";
    const {error:logError} = await supabase.from("moderation_actions").insert({
      moderator_id:userId,report_id:report.id,target_type:report.target_type,target_id:report.target_id,
      action_type:actionType,reason:why
    });
    if (logError) {
      setError("Action non enregistrée. La journalisation de modération a échoué.");
      setBusy(false); return;
    }
    const {error:updateError} = await supabase.from("trust_reports")
      .update({status:nextStatus,updated_at:new Date().toISOString()}).eq("id",report.id);
    if (updateError) setError("L'action a été journalisée, mais le statut du signalement n'a pas pu être modifié. Réessayez.");
    else { setNotice("Décision de modération enregistrée."); await load(); }
    setBusy(false);
  }

  return <section id="confiance-securite" style={{marginTop:36,display:"grid",gap:16}}>
    <header style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
      <div><span style={{fontSize:10,fontWeight:800,letterSpacing:".14em",color:"#1a4d8f"}}>PROTECTION DE LA COMMUNAUTÉ</span>
        <h2 style={{margin:"6px 0",color:"#172033",fontSize:25}}>Confiance & sécurité</h2>
        <p style={{margin:0,color:"#687386",fontSize:12}}>Signalements privés, suivi et décisions de modération tracées.</p></div>
      <button type="button" onClick={()=>void load()} style={button}><RefreshCw size={15}/> Actualiser</button>
    </header>
    <div style={{...box,background:"#fff8e9",borderColor:"#f1dfb7",color:"#74551a",fontSize:12,lineHeight:1.6}}>
      N'utilisez ce formulaire que pour des abus ou contenus précis. En cas de danger immédiat, contactez les services compétents. Ne saisissez pas de mot de passe, document d'identité ou donnée bancaire.
    </div>
    {error && <p role="alert" style={{margin:0,padding:11,borderRadius:8,background:"#fff0f0",color:"#9b2626"}}>{error}</p>}
    {notice && <p role="status" style={{margin:0,padding:11,borderRadius:8,background:"#edf8f1",color:"#17633c"}}>{notice}</p>}
    {!isTrustStaff && <form onSubmit={submitReport} style={{...box,display:"grid",gap:11}}>
      <strong style={{display:"flex",alignItems:"center",gap:8,color:"#1a4d8f"}}><Flag size={17}/> Signaler un abus</strong>
      <p style={{margin:0,color:"#687386",fontSize:12}}>Le signalement est visible uniquement par vous et l'équipe habilitée. Depuis « Autour de vous », utilisez « Signaler cet élément » pour préremplir automatiquement la cible. Vous pouvez aussi saisir son identifiant manuellement.</p>
      <label style={label}>Élément signalé<select style={input} value={targetType} onChange={e=>setTargetType(e.target.value)}>{targets.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
      <label style={label}>Identifiant de l'élément (UUID)<input style={input} value={targetId} onChange={e=>setTargetId(e.target.value)} required placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"/></label>
      <label style={label}>Motif<select style={input} value={reason} onChange={e=>setReason(e.target.value)}>{reasons.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
      <label style={label}>Faits et contexte<textarea style={{...input,minHeight:105,resize:"vertical"}} value={details} onChange={e=>setDetails(e.target.value)} maxLength={2000} placeholder="Décrivez les faits observés, sans publier de données personnelles."/></label>
      <button type="submit" disabled={busy} style={{...button,opacity:busy?.6:1}}>{busy?"Transmission…":"Envoyer le signalement"}</button>
    </form>}
    <div style={box}>
      <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><strong>{isTrustStaff?"File de modération":"Mes signalements"}</strong><span style={{fontSize:11,color:"#687386"}}>{reports.length} dossier(s) chargé(s)</span></div>
      {loading?<p style={{color:"#687386"}}>Chargement…</p>:reports.length===0?<p style={{color:"#687386",fontSize:13}}>Aucun dossier à afficher.</p>:
        <div style={{display:"grid",gap:12,marginTop:12}}>
          {reports.map(report=><article key={report.id} style={{border:"1px solid #e5eaf0",borderRadius:10,padding:13,display:"grid",gap:8}}>
            <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><strong style={{fontSize:13}}>{reasonText(report.reason)} · {targetText(report.target_type)}</strong><span style={{fontSize:11,color:"#687386"}}>{statusText[report.status]||report.status}</span></div>
            <p style={{margin:0,fontSize:12,color:"#4d596b",whiteSpace:"pre-wrap"}}>{report.details||"Aucun détail fourni."}</p>
            <small style={{color:"#687386"}}>Dossier {report.id} · {new Date(report.created_at).toLocaleString("fr-FR")}</small>
            {isTrustStaff && report.status!=="closed" && report.status!=="dismissed" && <div style={{display:"grid",gap:8,borderTop:"1px solid #edf0f4",paddingTop:10}}>
              <label style={label}>Motif de décision<textarea style={{...input,minHeight:64}} value={reviewReason[report.id]||""} onChange={e=>setReviewReason(current=>({...current,[report.id]:e.target.value}))} maxLength={1500} placeholder="Justification obligatoire (5 à 1500 caractères)"/></label>
              <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>
                <button type="button" disabled={busy} onClick={()=>void review(report,"under_review")} style={{...button,background:"#eaf0f8",color:"#1a4d8f"}}><Clock3 size={14}/> En examen</button>
                <button type="button" disabled={busy} onClick={()=>void review(report,"actioned")} style={{...button,background:"#edf8f1",color:"#17633c"}}><CheckCircle2 size={14}/> Action effectuée</button>
                <button type="button" disabled={busy} onClick={()=>void review(report,"dismissed")} style={{...button,background:"#fff0f0",color:"#9b2626"}}><XCircle size={14}/> Non retenu</button>
                <button type="button" disabled={busy} onClick={()=>void review(report,"closed")} style={{...button,background:"#f1f3f6",color:"#4d596b"}}>Clôturer</button>
              </div>
            </div>}
          </article>)}
        </div>}
    </div>
    <p style={{margin:0,color:"#687386",fontSize:11}}>Les sanctions de compte, suppressions automatiques et vérifications d'identité ne sont pas déclenchées par ce module. Toute décision doit rester humaine et justifiée.</p>
  </section>;
}
