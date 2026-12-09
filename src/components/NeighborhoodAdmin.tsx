import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Archive, CheckCircle2, ExternalLink, MapPin, Plus, RefreshCw, Save } from "lucide-react";
import { supabase } from "../lib/supabase";

type Neighborhood = {
  id: string;
  city: string;
  name: string;
  slug: string;
  description: string | null;
  status: "proposed" | "verified" | "archived";
  source_name: string | null;
  source_url: string | null;
  source_year: number | null;
  boundary_source_url: string | null;
  data_license: string | null;
  verified_at: string | null;
};

type Draft = {
  name: string;
  description: string;
  source_name: string;
  source_url: string;
  source_year: string;
  boundary_source_url: string;
  data_license: string;
};

const emptyDraft: Draft = {
  name: "", description: "", source_name: "", source_url: "",
  source_year: "", boundary_source_url: "", data_license: ""
};

function makeSlug(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100);
}

export default function NeighborhoodAdmin({ userId }: { userId: string }) {
  const [items, setItems] = useState<Neighborhood[]>([]);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadItems() {
    if (!supabase) return;
    setLoading(true);
    setError("");
    const { data, error: loadError } = await supabase.from("neighborhoods")
      .select("id, city, name, slug, description, status, source_name, source_url, source_year, boundary_source_url, data_license, verified_at")
      .eq("country_code", "CI").eq("city", "Bouaké")
      .order("name", { ascending: true });
    if (loadError) setError("Chargement impossible. Vérifiez vos droits administrateur et réessayez.");
    else setItems((data || []) as Neighborhood[]);
    setLoading(false);
  }

  useEffect(() => { void loadItems(); }, []);

  function updateDraft(key: keyof Draft, value: string) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  function startEdit(item: Neighborhood) {
    setEditingId(item.id);
    setDraft({
      name: item.name,
      description: item.description || "",
      source_name: item.source_name || "",
      source_url: item.source_url || "",
      source_year: item.source_year ? String(item.source_year) : "",
      boundary_source_url: item.boundary_source_url || "",
      data_license: item.data_license || ""
    });
    setMessage("");
    setError("");
  }

  function resetDraft() {
    setDraft(emptyDraft);
    setEditingId(null);
  }

  async function saveProposal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || saving) return;
    const name = draft.name.trim();
    const slug = makeSlug(name);
    const year = draft.source_year.trim() ? Number(draft.source_year) : null;
    if (name.length < 2 || name.length > 100 || slug.length < 2) {
      setError("Le nom du quartier doit contenir entre 2 et 100 caractères.");
      return;
    }
    if (draft.source_url.trim() && !/^https?:\/\//i.test(draft.source_url.trim())) {
      setError("Le lien de la source doit commencer par https:// ou http://.");
      return;
    }
    if (draft.boundary_source_url.trim() && !/^https?:\/\//i.test(draft.boundary_source_url.trim())) {
      setError("Le lien de la source cartographique doit être une URL valide.");
      return;
    }
    if (year !== null && (!Number.isInteger(year) || year < 1900 || year > 2100)) {
      setError("L'année de la source doit être comprise entre 1900 et 2100.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    const payload = {
      city: "Bouaké",
      name,
      slug,
      description: draft.description.trim() || null,
      source_name: draft.source_name.trim() || null,
      source_url: draft.source_url.trim() || null,
      source_year: year,
      boundary_source_url: draft.boundary_source_url.trim() || null,
      data_license: draft.data_license.trim() || null
    };
    const result = editingId
      ? await supabase.from("neighborhoods").update({ ...payload, updated_at: new Date().toISOString() }).eq("id", editingId).eq("status", "proposed")
      : await supabase.from("neighborhoods").insert({ ...payload, country_code: "CI", status: "proposed", created_by: userId });
    if (result.error) {
      setError(result.error.code === "23505" ? "Un quartier avec cet identifiant existe déjà à Bouaké." : "Enregistrement refusé. Vérifiez les informations et les droits du compte.");
    } else {
      setMessage(editingId ? "Proposition mise à jour." : "Quartier ajouté comme proposition. Il n'est pas encore visible aux membres.");
      resetDraft();
      await loadItems();
    }
    setSaving(false);
  }

  async function changeStatus(item: Neighborhood, status: "verified" | "archived") {
    if (!supabase || saving) return;
    if (status === "verified" && (!item.source_name?.trim() || !item.source_url?.match(/^https?:\/\//i))) {
      setError("Ajoutez d'abord le nom et le lien d'une source documentaire fiable.");
      return;
    }
    if (status === "verified" && !window.confirm("Confirmer la validation de ce quartier ? Il deviendra visible aux membres.")) return;
    if (status === "archived" && !window.confirm("Archiver ce quartier ? Il ne sera plus proposé aux membres.")) return;
    setSaving(true);
    setError("");
    setMessage("");
    const patch = status === "verified"
      ? { status, verified_at: new Date().toISOString(), verified_by: userId, updated_at: new Date().toISOString() }
      : { status, updated_at: new Date().toISOString() };
    const { error: updateError } = await supabase.from("neighborhoods").update(patch).eq("id", item.id);
    if (updateError) setError("La modification du statut a échoué. Vérifiez les droits et les sources.");
    else {
      setMessage(status === "verified" ? "Quartier validé et publié." : "Quartier archivé.");
      if (editingId === item.id) resetDraft();
      await loadItems();
    }
    setSaving(false);
  }

  return (
    <section className="neighborhood-admin" id="gestion-quartiers">

      <style>{`
        .neighborhood-admin{margin-top:38px;padding:24px;border:1px solid #dfe5ec;border-radius:14px;background:#fff;color:#172033}
        .neighborhood-admin-head,.neighborhood-list-head,.neighborhood-item-title,.neighborhood-form-actions{display:flex;align-items:center;justify-content:space-between;gap:12px}
        .neighborhood-admin-head h2{margin:7px 0;font:800 23px Manrope,sans-serif}
        .neighborhood-admin-head p{max-width:720px;margin:0;color:#687386;font-size:12px;line-height:1.6}
        .neighborhood-refresh,.neighborhood-secondary,.neighborhood-item-actions button{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:9px 11px;border:1px solid #dce2ea;border-radius:7px;background:#fff;color:#344256;font-size:11px;font-weight:700;cursor:pointer}
        .neighborhood-refresh:disabled,.neighborhood-item-actions button:disabled{opacity:.5;cursor:wait}
        .neighborhood-form{margin-top:20px;padding:18px;border:1px solid #e5e9ef;border-radius:10px;background:#fafbfd}
        .neighborhood-form-title strong,.neighborhood-form-title span{display:block}.neighborhood-form-title strong{font-size:13px}.neighborhood-form-title span{margin-top:4px;color:#778398;font-size:11px}
        .neighborhood-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:15px}
        .neighborhood-fields label{display:grid;gap:6px;color:#344256;font-size:11px;font-weight:700}
        .neighborhood-fields .wide{grid-column:1/-1}
        .neighborhood-fields input,.neighborhood-fields textarea{width:100%;min-width:0;padding:10px;border:1px solid #dce2ea;border-radius:7px;background:#fff;color:#172033;font:400 12px 'DM Sans',sans-serif;outline:0}
        .neighborhood-fields input:focus,.neighborhood-fields textarea:focus{border-color:#1a4d8f;box-shadow:0 0 0 3px rgba(26,77,143,.08)}
        .neighborhood-form-actions{justify-content:flex-start;margin-top:14px}
        .neighborhood-primary{display:inline-flex;align-items:center;gap:8px;padding:10px 13px;border:0;border-radius:7px;background:#1a4d8f;color:#fff;font-size:11px;font-weight:700;cursor:pointer}
        .neighborhood-primary:disabled{opacity:.55;cursor:wait}
        .neighborhood-list-head{margin:22px 0 10px;font-size:12px}.neighborhood-list-head span{color:#778398;font-size:10px}
        .neighborhood-list{display:grid;gap:9px}
        .neighborhood-item{display:flex;justify-content:space-between;gap:16px;padding:14px;border:1px solid #e5e9ef;border-radius:9px}
        .neighborhood-item-main{min-width:0}.neighborhood-item-title{justify-content:flex-start;flex-wrap:wrap}.neighborhood-item-title strong{font-size:13px}
        .neighborhood-item-main p{margin:7px 0;color:#687386;font-size:11px;line-height:1.5}
        .neighborhood-item-main small{display:block;margin-top:5px;color:#7b8798;font-size:10px}
        .neighborhood-item-main a{display:inline-flex;align-items:center;gap:5px;margin-top:7px;color:#1a4d8f;font-size:10px;font-weight:700}
        .neighborhood-status{padding:4px 7px;border-radius:20px;background:#f1f3f6;color:#667286;font-size:9px;font-weight:700}
        .neighborhood-status.verified{background:#eaf6ef;color:#17633c}.neighborhood-status.archived{background:#f1f1f1;color:#747b85}
        .neighborhood-item-actions{display:flex;align-items:flex-start;justify-content:flex-end;flex-wrap:wrap;gap:6px;flex:0 0 auto}
        .neighborhood-item-actions .verify{border-color:#cce6d6;color:#17633c;background:#f1faf4}.neighborhood-item-actions .archive{color:#8a4b20}
        .neighborhood-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:28px 14px;border:1px dashed #d7dee7;border-radius:9px;color:#778398;text-align:center;font-size:11px}
        .neighborhood-empty strong{color:#344256;font-size:12px}.neighborhood-feedback{padding:10px 12px;border-radius:7px;font-size:11px;line-height:1.5}.neighborhood-feedback.error{color:#9b2626;background:#fff0f0}.neighborhood-feedback.success{color:#17633c;background:#edf8f1}
        .neighborhood-caution{margin:14px 0 0;color:#7b8798;font-size:10px;line-height:1.6}
        @media(max-width:650px){.neighborhood-admin{padding:15px}.neighborhood-admin-head{align-items:flex-start;flex-direction:column}.neighborhood-fields{grid-template-columns:1fr}.neighborhood-fields .wide{grid-column:auto}.neighborhood-item{flex-direction:column}.neighborhood-item-actions{justify-content:flex-start}.neighborhood-refresh{align-self:flex-end}}
      `}</style>
      <div className="neighborhood-admin-head">
        <div>
          <span className="eyebrow">ADMINISTRATION · BOUAKÉ</span>
          <h2>Référentiel des quartiers</h2>
          <p>Les quartiers validés seulement sont proposés aux membres. Chaque validation doit reposer sur une source vérifiable.</p>
        </div>
        <button className="neighborhood-refresh" type="button" onClick={() => void loadItems()} disabled={loading}><RefreshCw size={16} /> Actualiser</button>
      </div>

      <form className="neighborhood-form" onSubmit={saveProposal}>
        <div className="neighborhood-form-title">
          <strong>{editingId ? "Modifier une proposition" : "Ajouter une proposition"}</strong>
          <span>Les nouvelles entrées restent en attente de validation.</span>
        </div>
        <div className="neighborhood-fields">
          <label>Nom du quartier<input value={draft.name} onChange={e => updateDraft("name", e.target.value)} maxLength={100} required placeholder="Nom documenté du quartier" /></label>
          <label>Année de la source<input type="number" min="1900" max="2100" value={draft.source_year} onChange={e => updateDraft("source_year", e.target.value)} placeholder="Ex. 2023" /></label>
          <label className="wide">Description / notes<textarea value={draft.description} onChange={e => updateDraft("description", e.target.value)} maxLength={1000} rows={2} placeholder="Précisions utiles, variantes de nom, secteur…" /></label>
          <label>Nom de la source<input value={draft.source_name} onChange={e => updateDraft("source_name", e.target.value)} maxLength={180} placeholder="Organisme, étude ou jeu de données" /></label>
          <label>Lien de la source<input type="url" value={draft.source_url} onChange={e => updateDraft("source_url", e.target.value)} placeholder="https://…" /></label>
          <label>Source des limites géographiques<input type="url" value={draft.boundary_source_url} onChange={e => updateDraft("boundary_source_url", e.target.value)} placeholder="https://…" /></label>
          <label>Licence des données<input value={draft.data_license} onChange={e => updateDraft("data_license", e.target.value)} maxLength={120} placeholder="Ex. ODbL, CC BY 4.0…" /></label>
        </div>
        <div className="neighborhood-form-actions">
          <button className="neighborhood-primary" type="submit" disabled={saving}><Save size={16} /> {saving ? "Enregistrement…" : editingId ? "Enregistrer les changements" : "Ajouter la proposition"}</button>
          {editingId && <button className="neighborhood-secondary" type="button" onClick={resetDraft}>Annuler</button>}
        </div>
      </form>

      {error && <p className="neighborhood-feedback error" role="alert">{error}</p>}
      {message && <p className="neighborhood-feedback success" role="status">{message}</p>}

      <div className="neighborhood-list-head"><strong>Quartiers enregistrés</strong><span>{items.length} entrée(s)</span></div>
      {loading ? <p className="neighborhood-empty">Chargement du référentiel…</p> : items.length === 0 ? (
        <div className="neighborhood-empty"><MapPin size={24} /><strong>Aucun quartier enregistré</strong><span>Ajoutez uniquement des quartiers dont le nom et la source peuvent être documentés.</span></div>
      ) : (
        <div className="neighborhood-list">
          {items.map(item => (
            <article className="neighborhood-item" key={item.id}>
              <div className="neighborhood-item-main">
                <div className="neighborhood-item-title"><strong>{item.name}</strong><span className={`neighborhood-status ${item.status}`}>{item.status === "verified" ? "Validé" : item.status === "archived" ? "Archivé" : "À vérifier"}</span></div>
                {item.description && <p>{item.description}</p>}
                <small>{item.city} · Côte d’Ivoire{item.source_year ? ` · Source ${item.source_year}` : ""}</small>
                {item.source_name && <small>Source : {item.source_name}</small>}
                {item.source_url && <a href={item.source_url} target="_blank" rel="noreferrer">Consulter la source <ExternalLink size={12} /></a>}
                {!item.boundary_source_url && <small>Limites géographiques : non renseignées</small>}
              </div>
              <div className="neighborhood-item-actions">
                {item.status === "proposed" && <button type="button" onClick={() => startEdit(item)} disabled={saving}>Modifier</button>}
                {item.status === "proposed" && <button type="button" className="verify" onClick={() => void changeStatus(item, "verified")} disabled={saving}><CheckCircle2 size={14} /> Valider</button>}
                {item.status !== "archived" && <button type="button" className="archive" onClick={() => void changeStatus(item, "archived")} disabled={saving}><Archive size={14} /> Archiver</button>}
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="neighborhood-caution">La validation administrative confirme la source et le nom. Elle ne crée pas automatiquement de frontière cartographique : les limites devront être ajoutées à partir d'une donnée géographique vérifiée.</p>
    </section>
  );
}
