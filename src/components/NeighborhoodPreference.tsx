import { useEffect, useState } from "react";
import { MapPin, Save, X } from "lucide-react";
import { supabase } from "../lib/supabase";

type Neighborhood = { id: string; name: string };

type Props = {
  userId: string;
  currentNeighborhoodId: string | null;
  onSaved: (neighborhoodId: string | null) => void;
};

export default function NeighborhoodPreference({ userId, currentNeighborhoodId, onSaved }: Props) {
  const [items, setItems] = useState<Neighborhood[]>([]);
  const [selected, setSelected] = useState(currentNeighborhoodId || "");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadNeighborhoods() {
      if (!supabase) {
        setError("Le service de données n'est pas configuré.");
        setLoading(false);
        return;
      }
      const { data, error: loadError } = await supabase
        .from("neighborhoods")
        .select("id, name")
        .eq("status", "verified")
        .eq("country_code", "CI")
        .eq("city", "Bouaké")
        .order("name", { ascending: true });
      if (!active) return;
      if (loadError) setError("Impossible de charger les quartiers validés. Réessayez plus tard.");
      else setItems(data || []);
      setLoading(false);
    }
    void loadNeighborhoods();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setSelected(currentNeighborhoodId || "");
  }, [currentNeighborhoodId]);

  async function saveChoice() {
    if (!supabase || saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    const neighborhoodId = selected || null;
    const { error: saveError } = await supabase
      .from("profiles")
      .update({ neighborhood_id: neighborhoodId, updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (saveError) {
      setError("Enregistrement impossible. Vérifiez votre connexion puis réessayez.");
    } else {
      onSaved(neighborhoodId);
      setMessage(neighborhoodId ? "Votre quartier a été enregistré." : "Votre association de quartier a été retirée.");
    }
    setSaving(false);
  }

  const hasUnavailableChoice = Boolean(currentNeighborhoodId && !items.some(item => item.id === currentNeighborhoodId));

  return (
    <section id="mon-quartier" aria-labelledby="neighborhood-preference-title" style={{ margin: "26px 0", padding: "24px", border: "1px solid #e1e7ef", borderRadius: "16px", background: "#fff" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px", color: "#1a4d8f" }}>
        <MapPin size={20} />
        <span style={{ fontSize: "12px", fontWeight: 800, letterSpacing: "1px" }}>ANCRAGE LOCAL · FACULTATIF</span>
      </div>
      <h2 id="neighborhood-preference-title" style={{ margin: "0 0 8px", color: "#172033", fontSize: "21px" }}>Mon quartier</h2>
      <p style={{ margin: "0 0 18px", color: "#687386", lineHeight: 1.6, fontSize: "14px" }}>
        Associez votre compte à votre quartier pour préparer les services de proximité. Ce choix est facultatif et modifiable.
      </p>
      {loading ? (
        <p style={{ color: "#687386", fontSize: "14px" }}>Chargement des quartiers validés…</p>
      ) : error && items.length === 0 ? (
        <p role="alert" style={{ color: "#a33a32", fontSize: "14px" }}>{error}</p>
      ) : items.length === 0 ? (
        <div style={{ padding: "14px", borderRadius: "10px", background: "#f3f6fa", color: "#536174", fontSize: "14px", lineHeight: 1.6 }}>
          Aucun quartier de Bouaké n'est encore validé par l'administration. Vous pourrez faire votre choix dès qu'une liste fiable sera disponible.
        </div>
      ) : (
        <>
          {hasUnavailableChoice && <p style={{ color: "#8a5a12", fontSize: "13px" }}>Votre ancienne association n'est plus proposée parmi les quartiers validés. Choisissez un quartier disponible ou retirez l'association.</p>}
          <label htmlFor="kouma-neighborhood-choice" style={{ display: "block", marginBottom: "8px", fontSize: "13px", fontWeight: 700, color: "#344054" }}>Quartier de résidence</label>
          <select id="kouma-neighborhood-choice" value={selected} onChange={event => { setSelected(event.target.value); setMessage(""); }} style={{ width: "100%", minHeight: "46px", padding: "10px 12px", border: "1px solid #ccd5e0", borderRadius: "9px", background: "#fff", color: "#172033", font: "inherit" }}>
            <option value="">Ne pas associer de quartier</option>
            {items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "10px", marginTop: "14px" }}>
            <button type="button" onClick={() => void saveChoice()} disabled={saving || selected === (currentNeighborhoodId || "")} style={{ display: "inline-flex", alignItems: "center", gap: "8px", border: 0, borderRadius: "8px", padding: "11px 15px", background: "#1a4d8f", color: "#fff", fontWeight: 700, cursor: saving ? "wait" : "pointer", opacity: saving || selected === (currentNeighborhoodId || "") ? 0.55 : 1 }}>
              <Save size={16} /> {saving ? "Enregistrement…" : "Enregistrer"}
            </button>
            {currentNeighborhoodId && <button type="button" onClick={() => { setSelected(""); setMessage(""); }} disabled={saving} style={{ display: "inline-flex", alignItems: "center", gap: "6px", border: "1px solid #d6dde7", borderRadius: "8px", padding: "10px 13px", background: "#fff", color: "#344054", cursor: "pointer" }}><X size={15} /> Retirer mon quartier</button>}
          </div>
        </>
      )}
      {message && <p role="status" style={{ margin: "12px 0 0", color: "#18734b", fontSize: "13px" }}>{message}</p>}
      {error && items.length > 0 && <p role="alert" style={{ margin: "12px 0 0", color: "#a33a32", fontSize: "13px" }}>{error}</p>}
      <p style={{ margin: "14px 0 0", color: "#8993a3", fontSize: "12px" }}>Aucune position GPS n'est demandée. Vous choisissez vous-même si vous souhaitez associer un quartier.</p>
    </section>
  );
}
