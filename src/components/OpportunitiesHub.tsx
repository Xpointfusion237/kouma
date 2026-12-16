import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { BriefcaseBusiness, CalendarDays, MessageCircle, Plus, RefreshCw, Send } from "lucide-react";
import { supabase } from "../lib/supabase";

type Category = { id: string; name: string; slug: string };
type Opportunity = {
  id: string; author_id: string; category_id: string; opportunity_type: string; title: string;
  description: string; organization_name: string | null; city: string; neighborhood_id: string | null;
  location_label: string | null; work_mode: string; contract_type: string | null;
  compensation_min_xof: number | null; compensation_max_xof: number | null;
  compensation_period: string | null; application_deadline: string | null;
  status: string; moderation_status: string; published_at: string | null; created_at: string;
};
type Application = { id: string; opportunity_id: string; applicant_id: string; message: string; status: string; created_at: string };
type ThreadMessage = { id: string; application_id: string; sender_id: string; message: string; created_at: string };

const types = [
  ["job", "Emploi"], ["internship", "Stage"], ["apprenticeship", "Apprentissage"],
  ["gig", "Mission ponctuelle"], ["training", "Formation"], ["project_call", "Appel à projets"],
  ["partnership", "Partenariat"], ["volunteer", "Bénévolat"]
];
const modes = [["on_site", "Sur place"], ["hybrid", "Hybride"], ["remote", "À distance"], ["not_applicable", "Non applicable"]];
const contracts = [
  ["permanent", "CDI"], ["fixed_term", "CDD"], ["temporary", "Temporaire"], ["internship", "Stage"],
  ["apprenticeship", "Apprentissage"], ["freelance", "Indépendant"], ["volunteer", "Bénévolat"], ["not_applicable", "Non applicable"]
];
const periods = [["hour", "par heure"], ["day", "par jour"], ["week", "par semaine"], ["month", "par mois"], ["project", "par projet"], ["not_applicable", "Non précisé"]];
const panel = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20 };
const field = { width: "100%", minWidth: 0, minHeight: 42, padding: "10px 12px", border: "1px solid #d7dee8", borderRadius: 8, color: "#172033", background: "#fff", font: "inherit" };
const button = { minHeight: 40, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "9px 13px", border: 0, borderRadius: 8, color: "#fff", background: "#1a4d8f", fontWeight: 700, cursor: "pointer" };
const muted = { color: "#687386", fontSize: 12, lineHeight: 1.6 };
const label = { display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 700 } as const;

type Props = { userId: string; neighborhoodId: string | null; city?: string | null };
export default function OpportunitiesHub({ userId, neighborhoodId, city: profileCity }: Props) {
  const city = profileCity?.trim() || "Bouaké";
  const [categories, setCategories] = useState<Category[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [type, setType] = useState("job");
  const [categoryId, setCategoryId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [organization, setOrganization] = useState("");
  const [workMode, setWorkMode] = useState("on_site");
  const [contract, setContract] = useState("permanent");
  const [location, setLocation] = useState("");
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [period, setPeriod] = useState("month");
  const [deadline, setDeadline] = useState("");
  const [filter, setFilter] = useState("all");
  const [target, setTarget] = useState<Opportunity | null>(null);
  const [applicationText, setApplicationText] = useState("");
  const [activeApplication, setActiveApplication] = useState<Application | null>(null);
  const [messageText, setMessageText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    if (!supabase) { setError("Le service de données n'est pas configuré."); setLoading(false); return; }
    setLoading(true); setError("");
    const [cats, offers, apps, msgs] = await Promise.all([
      supabase.from("opportunity_categories").select("id,name,slug").eq("is_active", true).order("sort_order"),
      supabase.from("opportunities").select("id,author_id,category_id,opportunity_type,title,description,organization_name,city,neighborhood_id,location_label,work_mode,contract_type,compensation_min_xof,compensation_max_xof,compensation_period,application_deadline,status,moderation_status,published_at,created_at").order("created_at", { ascending: false }).limit(100),
      supabase.from("opportunity_applications").select("id,opportunity_id,applicant_id,message,status,created_at").order("created_at", { ascending: false }).limit(150),
      supabase.from("opportunity_messages").select("id,application_id,sender_id,message,created_at").order("created_at", { ascending: true }).limit(300)
    ]);
    if (cats.error || offers.error || apps.error || msgs.error) setError("Chargement partiel impossible. Vérifiez les accès puis actualisez.");
    setCategories(cats.data || []); setOpportunities(offers.data || []);
    setApplications(apps.data || []); setMessages(msgs.data || []);
    if (!categoryId && cats.data?.[0]) setCategoryId(cats.data[0].id);
    setLoading(false);
  }, [categoryId]);

  useEffect(() => { void loadData(); }, [loadData]);

  // Synchronise les offres, candidatures et échanges sans imposer d'actualisation manuelle.
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const channel = client
      .channel(`opportunities-live:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "opportunities" }, () => {
        void loadData();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "opportunity_applications" }, () => {
        void loadData();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "opportunity_messages" }, () => {
        void loadData();
      })
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [userId, loadData]);

  const ownOffers = useMemo(() => opportunities.filter(item => item.author_id === userId), [opportunities, userId]);
  const publicOffers = useMemo(() => opportunities.filter(item =>
    item.status === "published" && item.moderation_status === "approved" &&
    (!item.application_deadline || item.application_deadline >= new Date().toISOString().slice(0, 10)) &&
    (filter === "all" || item.opportunity_type === filter)
  ), [opportunities, filter]);
  const myApplications = useMemo(() => applications.filter(item => item.applicant_id === userId), [applications, userId]);
  const receivedApplications = useMemo(() => applications.filter(item => ownOffers.some(offer => offer.id === item.opportunity_id)), [applications, ownOffers]);
  const typeName = (value: string) => types.find(item => item[0] === value)?.[1] || value;
  const categoryName = (id: string) => categories.find(item => item.id === id)?.name || "Catégorie";
  const modeName = (value: string) => modes.find(item => item[0] === value)?.[1] || value;
  const contractName = (value: string | null) => contracts.find(item => item[0] === value)?.[1] || "";
  const money = (item: Opportunity) => {
    if (item.compensation_min_xof == null && item.compensation_max_xof == null) return "Rémunération non précisée";
    const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(n) + " FCFA";
    const range = item.compensation_min_xof != null && item.compensation_max_xof != null
      ? fmt(item.compensation_min_xof) + " – " + fmt(item.compensation_max_xof)
      : fmt((item.compensation_min_xof ?? item.compensation_max_xof) as number);
    return range + (periods.find(p => p[0] === item.compensation_period)?.[1] || "");
  };

  async function createOpportunity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || saving || !categoryId) return;
    setSaving(true); setError(""); setNotice("");
    const min = minimum.trim() ? Number(minimum) : null;
    const max = maximum.trim() ? Number(maximum) : null;
    if ((min != null && (!Number.isSafeInteger(min) || min < 0 || min > 1000000000)) ||
        (max != null && (!Number.isSafeInteger(max) || max < 0 || max > 1000000000)) ||
        (min != null && max != null && max < min)) {
      setError("Vérifiez les montants : ils doivent être positifs et le maximum ne peut pas être inférieur au minimum.");
      setSaving(false); return;
    }
    const { error: insertError } = await supabase.from("opportunities").insert({
      author_id: userId, category_id: categoryId, opportunity_type: type, title: title.trim(),
      description: description.trim(), organization_name: organization.trim() || null, city,
      neighborhood_id: neighborhoodId, location_label: location.trim() || null, work_mode: workMode,
      contract_type: contract, compensation_min_xof: min, compensation_max_xof: max,
      compensation_period: min != null || max != null ? period : null,
      application_deadline: deadline || null
    });
    if (insertError) setError("Publication impossible. Vérifiez les champs et réessayez.");
    else {
      setNotice("Votre proposition a été enregistrée et envoyée en modération. Elle ne sera visible qu'après validation.");
      setTitle(""); setDescription(""); setOrganization(""); setLocation(""); setMinimum(""); setMaximum(""); setDeadline("");
      await loadData();
    }
    setSaving(false);
  }

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !target || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("opportunity_applications").insert({
      opportunity_id: target.id, applicant_id: userId, message: applicationText.trim()
    });
    if (insertError) setError(insertError.code === "23505" ? "Vous avez déjà candidaté à cette opportunité." : "Votre candidature n'a pas pu être envoyée. Vérifiez que l'offre est toujours ouverte.");
    else { setNotice("Candidature envoyée. Vous pourrez suivre les échanges dans vos candidatures."); setTarget(null); setApplicationText(""); await loadData(); }
    setSaving(false);
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !activeApplication || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("opportunity_messages").insert({
      application_id: activeApplication.id, sender_id: userId, message: messageText.trim()
    });
    if (insertError) setError("Message non envoyé. Seuls le candidat et l'auteur de l'offre peuvent échanger ici.");
    else { setMessageText(""); await loadData(); }
    setSaving(false);
  }

  return (
    <section id="opportunites" style={{ marginTop: 36, display: "grid", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
        <div><span style={{ color: "#1a4d8f", fontSize: 10, fontWeight: 800, letterSpacing: ".15em" }}>OPPORTUNITÉS LOCALES · {city.toLocaleUpperCase("fr")}</span>
          <h2 style={{ margin: "7px 0 5px", color: "#172033", font: "800 26px Manrope, sans-serif" }}>Emplois, missions et formations</h2>
          <p style={{ ...muted, margin: 0 }}>Des annonces locales, des candidatures et des échanges directs. Aucune offre fictive n'est ajoutée.</p></div>
        <button type="button" onClick={() => void loadData()} disabled={loading} style={{ ...button, background: "#eef3f8", color: "#1a4d8f" }}><RefreshCw size={15} /> Actualiser</button>
      </div>
      {error && <p role="alert" style={{ margin: 0, padding: 12, borderRadius: 8, color: "#9b2626", background: "#fff0f0", fontSize: 13 }}>{error}</p>}
      {notice && <p role="status" style={{ margin: 0, padding: 12, borderRadius: 8, color: "#17633c", background: "#edf8f1", fontSize: 13 }}>{notice}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))", gap: 16 }}>
        <section style={panel}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#1a4d8f" }}><Plus size={19} /><strong>Publier une opportunité</strong></div>
          <p style={muted}>Les annonces sont contrôlées avant leur affichage public. N'exigez jamais de frais de candidature ni de documents sensibles dans cette annonce.</p>
          <form onSubmit={createOpportunity} style={{ display: "grid", gap: 10 }}>
            <label style={label}>Type
              <select value={type} onChange={e => setType(e.target.value)} style={field}>{types.map(x => <option key={x[0]} value={x[0]}>{x[1]}</option>)}</select>
            </label>
            <label style={label}>Catégorie
              <select required value={categoryId} onChange={e => setCategoryId(e.target.value)} style={field}>{categories.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            </label>
            <label style={label}>Titre
              <input required minLength={5} maxLength={140} value={title} onChange={e => setTitle(e.target.value)} placeholder="Ex. Technicien de maintenance recherché" style={field} />
            </label>
            <label style={label}>Description détaillée
              <textarea required minLength={20} maxLength={5000} rows={4} value={description} onChange={e => setDescription(e.target.value)} placeholder="Missions, profil recherché, conditions et modalités…" style={{ ...field, resize: "vertical" }} />
            </label>
            <label style={label}>Organisation / recruteur <span style={{ fontWeight: 400 }}>Facultatif</span>
              <input maxLength={140} value={organization} onChange={e => setOrganization(e.target.value)} placeholder="Nom de l'entreprise ou de la structure" style={field} />
            </label>
            <label style={label}>Mode
              <select value={workMode} onChange={e => setWorkMode(e.target.value)} style={field}>{modes.map(x => <option key={x[0]} value={x[0]}>{x[1]}</option>)}</select>
            </label>
            <label style={label}>Contrat
              <select value={contract} onChange={e => setContract(e.target.value)} style={field}>{contracts.map(x => <option key={x[0]} value={x[0]}>{x[1]}</option>)}</select>
            </label>
            <label style={label}>Lieu précis <span style={{ fontWeight: 400 }}>Facultatif</span>
              <input maxLength={160} value={location} onChange={e => setLocation(e.target.value)} placeholder="Quartier ou lieu public, pas d'adresse privée" style={field} />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 9 }}>
              <label style={label}>Minimum FCFA
                <input type="number" min="0" max="1000000000" step="1" value={minimum} onChange={e => setMinimum(e.target.value)} style={field} />
              </label>
              <label style={label}>Maximum FCFA
                <input type="number" min="0" max="1000000000" step="1" value={maximum} onChange={e => setMaximum(e.target.value)} style={field} />
              </label>
            </div>
            {(minimum || maximum) && <label style={label}>Période de rémunération
              <select value={period} onChange={e => setPeriod(e.target.value)} style={field}>{periods.map(x => <option key={x[0]} value={x[0]}>{x[1]}</option>)}</select>
            </label>}
            <label style={label}>Date limite de candidature <span style={{ fontWeight: 400 }}>Facultatif</span>
              <input type="date" min={new Date().toISOString().slice(0, 10)} value={deadline} onChange={e => setDeadline(e.target.value)} style={field} />
            </label>
            <button type="submit" disabled={saving || !categories.length} style={{ ...button, opacity: saving ? .6 : 1 }}><Plus size={15} /> Envoyer pour validation</button>
          </form>
        </section>

        <section style={panel}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#1a4d8f" }}><BriefcaseBusiness size={19} /><strong>Mes annonces</strong></div>
          {ownOffers.length === 0 ? <p style={muted}>Vous n'avez encore publié aucune opportunité.</p> : ownOffers.map(item => (
            <div key={item.id} style={{ padding: "12px 0", borderBottom: "1px solid #edf0f4" }}>
              <strong style={{ color: "#172033", fontSize: 13 }}>{item.title}</strong>
              <p style={{ ...muted, margin: "4px 0" }}>{typeName(item.opportunity_type)} · {item.moderation_status === "approved" ? "Validée" : item.moderation_status === "rejected" ? "Refusée" : "En attente de modération"} · {item.status}</p>
              <small style={muted}>{applications.filter(app => app.opportunity_id === item.id).length} candidature(s) reçue(s)</small>
            </div>
          ))}
        </section>
      </div>

      <section style={panel}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div><strong style={{ color: "#172033" }}>Opportunités publiées</strong><p style={{ ...muted, margin: "4px 0 0" }}>Seules les annonces validées par la modération apparaissent ici.</p></div>
          <select aria-label="Filtrer les opportunités" value={filter} onChange={e => setFilter(e.target.value)} style={{ ...field, width: "auto" }}>
            <option value="all">Toutes</option>{types.map(x => <option key={x[0]} value={x[0]}>{x[1]}</option>)}
          </select>
        </div>
        {loading ? <p style={muted}>Chargement…</p> : publicOffers.length === 0 ? <p style={muted}>Aucune opportunité validée pour le moment. Les annonces vérifiées apparaîtront ici.</p> : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,260px),1fr))", gap: 12, marginTop: 14 }}>
            {publicOffers.map(item => {
              const alreadyApplied = myApplications.some(app => app.opportunity_id === item.id);
              return <article key={item.id} style={{ border: "1px solid #e5eaf0", borderRadius: 11, padding: 14, display: "grid", alignContent: "start", gap: 8 }}>
                <span style={{ color: "#1a4d8f", fontSize: 10, fontWeight: 800 }}>{typeName(item.opportunity_type).toUpperCase()} · {categoryName(item.category_id).toUpperCase()}</span>
                <strong style={{ color: "#172033", fontSize: 14 }}>{item.title}</strong>
                {item.organization_name && <span style={{ color: "#475467", fontSize: 12 }}>{item.organization_name}</span>}
                <p style={{ margin: 0, color: "#475467", fontSize: 12, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{item.description}</p>
                <small style={muted}>{item.city}{item.location_label ? " · " + item.location_label : ""} · {modeName(item.work_mode)}{item.contract_type ? " · " + contractName(item.contract_type) : ""}</small>
                <strong style={{ color: "#17633c", fontSize: 12 }}>{money(item)}</strong>
                {item.application_deadline && <small style={muted}><CalendarDays size={12} style={{ display: "inline", verticalAlign: "middle" }} /> Date limite : {new Date(item.application_deadline + "T00:00:00").toLocaleDateString("fr-FR")}</small>}
                {item.author_id !== userId && <button type="button" disabled={alreadyApplied} onClick={() => { setTarget(item); setApplicationText(""); }} style={{ ...button, opacity: alreadyApplied ? .55 : 1 }}>{alreadyApplied ? "Candidature déjà enregistrée" : "Candidater"}</button>}
              </article>;
            })}
          </div>
        )}
      </section>

      {target && <section style={{ ...panel, borderColor: "#b9cce2" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}><strong>Candidater : {target.title}</strong><button type="button" onClick={() => setTarget(null)} style={{ ...button, background: "#eef3f8", color: "#1a4d8f" }}>Annuler</button></div>
        <form onSubmit={apply} style={{ display: "grid", gap: 10, marginTop: 12 }}>
          <label style={label}>Message de candidature
            <textarea required minLength={10} maxLength={2500} rows={4} value={applicationText} onChange={e => setApplicationText(e.target.value)} placeholder="Présentez votre profil, vos compétences et votre intérêt pour cette opportunité…" style={{ ...field, resize: "vertical" }} />
          </label>
          <button type="submit" disabled={saving} style={button}><Send size={15} /> Envoyer ma candidature</button>
        </form>
      </section>}

      <section style={panel}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#1a4d8f" }}><MessageCircle size={18} /><strong>Mes candidatures et échanges</strong></div>
        {[...myApplications, ...receivedApplications.filter(item => item.applicant_id !== userId)].filter((item, index, all) => all.findIndex(x => x.id === item.id) === index).length === 0
          ? <p style={muted}>Vos candidatures et les réponses reçues apparaîtront ici.</p>
          : [...myApplications, ...receivedApplications.filter(item => item.applicant_id !== userId)].filter((item, index, all) => all.findIndex(x => x.id === item.id) === index).map(app => {
            const offer = opportunities.find(item => item.id === app.opportunity_id);
            const thread = messages.filter(message => message.application_id === app.id);
            return <div key={app.id} style={{ padding: "12px 0", borderBottom: "1px solid #edf0f4", display: "grid", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ color: "#172033", fontSize: 13 }}>{offer?.title || "Opportunité"}</strong>
                <small style={muted}>{app.applicant_id === userId ? "Ma candidature" : "Candidature reçue"} · {app.status}</small>
              </div>
              <p style={{ margin: 0, color: "#475467", fontSize: 12 }}>{app.message}</p>
              {thread.map(message => <div key={message.id} style={{ marginLeft: message.sender_id === userId ? 18 : 0, padding: 9, borderRadius: 8, background: message.sender_id === userId ? "#eef3f8" : "#f7f9fc" }}>
                <small style={muted}>{message.sender_id === userId ? "Vous" : "Autre participant"}</small><p style={{ margin: "3px 0 0", color: "#344054", fontSize: 12 }}>{message.message}</p>
              </div>)}
              <form onSubmit={sendMessage} style={{ display: "flex", gap: 8 }}>
                <input aria-label="Votre message" value={activeApplication?.id === app.id ? messageText : ""} onFocus={() => setActiveApplication(app)} onChange={e => { setActiveApplication(app); setMessageText(e.target.value); }} placeholder="Écrire un message…" maxLength={3000} required style={{ ...field, flex: 1 }} />
                <button type="submit" disabled={saving || activeApplication?.id !== app.id || !messageText.trim()} onClick={() => setActiveApplication(app)} style={button} aria-label="Envoyer le message"><Send size={15} /></button>
              </form>
            </div>;
          })}
      </section>
    </section>
  );
}
