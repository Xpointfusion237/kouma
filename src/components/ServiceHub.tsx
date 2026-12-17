import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { CheckCircle2, MapPin, Plus, RefreshCw, Send, ShieldCheck, Wrench, UserRound } from "lucide-react";
import { supabase } from "../lib/supabase";

type Category = { id: string; name: string; slug: string };
type Provider = {
  id: string; user_id: string; category_id: string; display_title: string; description: string;
  city: string; neighborhood_id: string | null; experience_years: number | null;
  availability: string; verification_status: string;
};
type ServiceRequest = {
  id: string; requester_id: string; category_id: string; title: string; description: string;
  city: string; neighborhood_id: string | null; urgency: string; status: string; created_at: string;
};
type ServiceOffer = {
  id: string; request_id: string; provider_id: string; message: string;
  price_xof: number | null; estimated_days: number | null; status: string; created_at: string;
};

const panelStyle = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20 };
const fieldStyle = { width: "100%", minWidth: 0, minHeight: 43, padding: "10px 12px", border: "1px solid #d7dee8", borderRadius: 8, color: "#172033", background: "#fff", font: "inherit" };
const primaryStyle = { minHeight: 42, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "10px 14px", border: 0, borderRadius: 8, color: "#fff", background: "#1a4d8f", fontWeight: 700, cursor: "pointer" };
const mutedStyle = { color: "#687386", fontSize: 12, lineHeight: 1.6 };

type Props = { userId: string; neighborhoodId: string | null; isAdmin: boolean; city?: string | null };

export default function ServiceHub({ userId, neighborhoodId, isAdmin, city: profileCity }: Props) {
  const city = profileCity?.trim() || "Bouaké";
  const [categories, setCategories] = useState<Category[]>([]);
  const [allProviders, setAllProviders] = useState<Provider[]>([]);
  const [publicProfiles, setPublicProfiles] = useState<Record<string, { name: string; username: string; avatarUrl: string | null }>>({});
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [offers, setOffers] = useState<ServiceOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [providerCategory, setProviderCategory] = useState("");
  const [providerTitle, setProviderTitle] = useState("");
  const [providerDescription, setProviderDescription] = useState("");
  const [experience, setExperience] = useState("");
  const [providerPublicLocation, setProviderPublicLocation] = useState(false);
  const [providerGps, setProviderGps] = useState<{ latitude: number; longitude: number } | null>(null);
  const [providerGpsMessage, setProviderGpsMessage] = useState("");
  const [requestCategory, setRequestCategory] = useState("");
  const [requestTitle, setRequestTitle] = useState("");
  const [requestDescription, setRequestDescription] = useState("");
  const [urgency, setUrgency] = useState("normal");
  const [offerTarget, setOfferTarget] = useState<ServiceRequest | null>(null);
  const [offerMessage, setOfferMessage] = useState("");
  const [offerPrice, setOfferPrice] = useState("");
  const [offerDays, setOfferDays] = useState("");

  const loadData = useCallback(async () => {
    if (!supabase) { setError("Le service de données n'est pas configuré."); setLoading(false); return; }
    setLoading(true);
    setError("");
    const [catResult, providerResult, requestResult, offerResult] = await Promise.all([
      supabase.from("service_categories").select("id,name,slug").eq("is_active", true).order("sort_order"),
      supabase.from("service_providers").select("id,user_id,category_id,display_title,description,city,neighborhood_id,experience_years,availability,verification_status").order("created_at", { ascending: false }),
      supabase.from("service_requests").select("id,requester_id,category_id,title,description,city,neighborhood_id,urgency,status,created_at").order("created_at", { ascending: false }),
      supabase.from("service_offers").select("id,request_id,provider_id,message,price_xof,estimated_days,status,created_at").order("created_at", { ascending: false })
    ]);
    const firstError = catResult.error || providerResult.error || requestResult.error || offerResult.error;
    if (firstError) setError("Certaines données n'ont pas pu être chargées. Vérifiez les autorisations puis actualisez.");
    setCategories(catResult.data || []);
    setAllProviders(providerResult.data || []);
    setRequests(requestResult.data || []);
    setOffers(offerResult.data || []);
    const profileIds = [...new Set([...(providerResult.data || []).map((item: any) => item.user_id), ...(requestResult.data || []).map((item: any) => item.requester_id)].filter(Boolean))];
    const nextProfiles: Record<string, { name: string; username: string; avatarUrl: string | null }> = {};
    if (profileIds.length) {
      const { data: profiles } = await supabase.from("discoverable_profiles").select("id,display_name,username,avatar_path").in("id", profileIds);
      const paths = [...new Set((profiles || []).map((profile: any) => profile.avatar_path).filter(Boolean))] as string[];
      const urls: Record<string, string> = {};
      if (paths.length) { const { data: signed } = await supabase.storage.from("kouma-avatars").createSignedUrls(paths, 3600); (signed || []).forEach((entry: any) => { if (entry.path && entry.signedUrl) urls[entry.path] = entry.signedUrl; }); }
      (profiles || []).forEach((profile: any) => { nextProfiles[profile.id] = { name: profile.display_name || profile.username || "Membre KOUMA", username: profile.username || "", avatarUrl: profile.avatar_path ? urls[profile.avatar_path] || null : null }; });
    }
    setPublicProfiles(nextProfiles);
    setLoading(false);
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const channel = client.channel(`service-hub-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "service_providers" }, () => { void loadData(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "service_requests" }, () => { void loadData(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "service_offers" }, () => { void loadData(); })
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [loadData, userId]);

  const ownProviders = useMemo(() => allProviders.filter(item => item.user_id === userId), [allProviders, userId]);
  const verifiedProviders = useMemo(() => allProviders.filter(item => item.verification_status === "verified"), [allProviders]);
  const myOffers = useMemo(() => offers.filter(item => ownProviders.some(provider => provider.id === item.provider_id)), [offers, ownProviders]);
  const categoryName = (id: string) => categories.find(item => item.id === id)?.name || "Catégorie";
  const providerForRequest = (request: ServiceRequest) => ownProviders.find(item => item.category_id === request.category_id && item.verification_status === "verified");

  function captureProviderGps() {
    setProviderGpsMessage("");
    if (!providerPublicLocation) { setProviderGpsMessage("Cochez d’abord l’autorisation d’affichage public."); return; }
    if (!navigator.geolocation) { setProviderGpsMessage("La géolocalisation n’est pas disponible sur cet appareil."); return; }
    navigator.geolocation.getCurrentPosition(
      position => { setProviderGps({ latitude: position.coords.latitude, longitude: position.coords.longitude }); setProviderGpsMessage("Coordonnées obtenues. Elles seront visibles publiquement après validation de votre fiche."); },
      error => setProviderGpsMessage(error.code === 1 ? "Autorisation GPS refusée par le navigateur." : "Position indisponible. Réessayez ou vérifiez le GPS."),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }

  async function createProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("service_providers").insert({
      user_id: userId, category_id: providerCategory, display_title: providerTitle.trim(),
      description: providerDescription.trim(), city, neighborhood_id: neighborhoodId,
      experience_years: experience === "" ? null : Number(experience),
      public_latitude: providerPublicLocation ? providerGps?.latitude ?? null : null,
      public_longitude: providerPublicLocation ? providerGps?.longitude ?? null : null
    });
    if (insertError) setError(insertError.code === "23505" ? "Cette fiche existe déjà." : "Impossible d'envoyer votre demande de référencement. Vérifiez les champs.");
    else {
      setNotice("Votre fiche professionnelle a été envoyée. Elle reste non visible publiquement jusqu'à sa validation.");
      setProviderTitle(""); setProviderDescription(""); setExperience(""); setProviderPublicLocation(false); setProviderGps(null); setProviderGpsMessage("");
      await loadData();
    }
    setSaving(false);
  }

  async function createRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("service_requests").insert({
      requester_id: userId, category_id: requestCategory, title: requestTitle.trim(),
      description: requestDescription.trim(), city, neighborhood_id: neighborhoodId,
      urgency, visibility: "providers"
    });
    if (insertError) setError("Votre demande n'a pas pu être publiée. Vérifiez les champs et réessayez.");
    else {
      setNotice("Votre demande a été publiée. Les professionnels vérifiés de cette catégorie pourront la consulter.");
      setRequestTitle(""); setRequestDescription(""); setUrgency("normal");
      await loadData();
    }
    setSaving(false);
  }

  async function createOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !offerTarget || saving) return;
    const provider = providerForRequest(offerTarget);
    if (!provider) { setError("Une fiche professionnelle vérifiée dans cette catégorie est nécessaire."); return; }
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("service_offers").insert({
      request_id: offerTarget.id, provider_id: provider.id, message: offerMessage.trim(),
      price_xof: offerPrice === "" ? null : Number(offerPrice),
      estimated_days: offerDays === "" ? null : Number(offerDays)
    });
    if (insertError) setError("La proposition n'a pas été envoyée. Vérifiez que la demande est toujours ouverte.");
    else {
      setNotice("Votre proposition a été transmise au demandeur.");
      setOfferTarget(null); setOfferMessage(""); setOfferPrice(""); setOfferDays("");
      await loadData();
    }
    setSaving(false);
  }

  async function updateVerification(provider: Provider, status: "verified" | "suspended") {
    if (!supabase || !isAdmin || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("service_providers")
      .update({ verification_status: status, updated_at: new Date().toISOString() }).eq("id", provider.id);
    if (updateError) setError("La modification du statut a été refusée. Vérifiez votre rôle administrateur.");
    else { setNotice(status === "verified" ? "Professionnel validé." : "Professionnel suspendu."); await loadData(); }
    setSaving(false);
  }

  const labelStyle = { display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 700 } as const;
  const openRequests = requests.filter(item => item.status === "open");
  const pendingProviders = allProviders.filter(item => item.verification_status === "pending");

  return (
    <section id="services-proximite" style={{ marginTop: 36, display: "grid", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
        <div>
          <span style={{ color: "#1a4d8f", fontSize: 10, fontWeight: 800, letterSpacing: ".15em" }}>SERVICE LOCAL · {city.toLocaleUpperCase("fr")}</span>
          <h2 style={{ margin: "7px 0 5px", color: "#172033", font: "800 26px Manrope, sans-serif" }}>Services de proximité</h2>
          <p style={{ ...mutedStyle, margin: 0 }}>Des demandes réelles, des professionnels identifiés et des propositions encadrées.</p>
        </div>
        <button type="button" onClick={() => void loadData()} disabled={loading} style={{ ...primaryStyle, background: "#eef3f8", color: "#1a4d8f" }}><RefreshCw size={15} /> Actualiser</button>
      </div>

      {error && <p role="alert" style={{ margin: 0, padding: 12, borderRadius: 8, color: "#9b2626", background: "#fff0f0", fontSize: 13 }}>{error}</p>}
      {notice && <p role="status" style={{ margin: 0, padding: 12, borderRadius: 8, color: "#17633c", background: "#edf8f1", fontSize: 13 }}>{notice}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))", gap: 16 }}>
        <section style={panelStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#1a4d8f" }}><Wrench size={19} /><strong>Proposer mes services</strong></div>
          <p style={mutedStyle}>Créez une fiche professionnelle. Elle sera vérifiée avant d'être visible aux autres membres.</p>
          <form onSubmit={createProvider} style={{ display: "grid", gap: 11 }}>
            <label style={labelStyle}>Catégorie
              <select required value={providerCategory} onChange={event => setProviderCategory(event.target.value)} style={fieldStyle}>
                <option value="">Choisir une catégorie</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label style={labelStyle}>Nom de votre activité
              <input required minLength={3} maxLength={100} value={providerTitle} onChange={event => setProviderTitle(event.target.value)} placeholder="Ex. Dépannage informatique" style={fieldStyle} />
            </label>
            <label style={labelStyle}>Description de vos services
              <textarea required minLength={10} maxLength={1500} rows={3} value={providerDescription} onChange={event => setProviderDescription(event.target.value)} placeholder="Décrivez les travaux ou services que vous réalisez…" style={{ ...fieldStyle, resize: "vertical" }} />
            </label>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 8, color: "#344054", fontSize: 12, lineHeight: 1.5 }}><input type="checkbox" checked={providerPublicLocation} onChange={event => { setProviderPublicLocation(event.target.checked); if (!event.target.checked) { setProviderGps(null); setProviderGpsMessage(""); } }} /> J’autorise l’affichage public de la position GPS de mon lieu professionnel, après validation.</label>
            <button type="button" onClick={captureProviderGps} disabled={!providerPublicLocation || saving} style={{ ...primaryStyle, background: "#eef3f8", color: "#1a4d8f", border: "1px solid #d7dee8", opacity: !providerPublicLocation ? .55 : 1 }}><MapPin size={15} /> Enregistrer la position professionnelle</button>
            {providerGpsMessage && <small role="status" style={mutedStyle}>{providerGpsMessage}</small>}
            {providerGps && <small style={{ ...mutedStyle, color: "#17633c" }}>Position prête : {providerGps.latitude.toFixed(5)}, {providerGps.longitude.toFixed(5)}</small>}
            <label style={labelStyle}>Années d'expérience <span style={{ fontWeight: 400, color: "#8791a0" }}>Facultatif</span>
              <input type="number" min={0} max={70} value={experience} onChange={event => setExperience(event.target.value)} placeholder="Ex. 4" style={fieldStyle} />
            </label>
            <button type="submit" disabled={saving || !categories.length} style={{ ...primaryStyle, opacity: saving || !categories.length ? .55 : 1 }}><Plus size={16} /> Envoyer ma fiche</button>
          </form>
          {ownProviders.length > 0 && <div style={{ marginTop: 16, borderTop: "1px solid #edf0f4", paddingTop: 13 }}>
            <strong style={{ fontSize: 12 }}>Mes fiches professionnelles</strong>
            {ownProviders.map(item => <div key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "9px 0", borderBottom: "1px solid #f0f2f5", fontSize: 12 }}>
              <span>{item.display_title}<small style={{ display: "block", color: "#8791a0", marginTop: 3 }}>{categoryName(item.category_id)}</small></span>
              <span style={{ color: item.verification_status === "verified" ? "#17633c" : item.verification_status === "suspended" ? "#9b2626" : "#8a5a12", whiteSpace: "nowrap" }}>{item.verification_status === "verified" ? "Vérifié" : item.verification_status === "suspended" ? "Suspendu" : "En attente"}</span>
            </div>)}
          </div>}
        </section>

        <section style={panelStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#1a4d8f" }}><Send size={19} /><strong>Publier une demande</strong></div>
          <p style={mutedStyle}>Décrivez votre besoin. La demande sera adressée aux professionnels vérifiés de la catégorie choisie.</p>
          <form onSubmit={createRequest} style={{ display: "grid", gap: 11 }}>
            <label style={labelStyle}>Catégorie
              <select required value={requestCategory} onChange={event => setRequestCategory(event.target.value)} style={fieldStyle}>
                <option value="">Choisir une catégorie</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label style={labelStyle}>Titre du besoin
              <input required minLength={5} maxLength={120} value={requestTitle} onChange={event => setRequestTitle(event.target.value)} placeholder="Ex. Recherche d'un électricien" style={fieldStyle} />
            </label>
            <label style={labelStyle}>Description
              <textarea required minLength={10} maxLength={3000} rows={4} value={requestDescription} onChange={event => setRequestDescription(event.target.value)} placeholder="Précisez le travail attendu et les informations utiles…" style={{ ...fieldStyle, resize: "vertical" }} />
            </label>
            <label style={labelStyle}>Urgence
              <select value={urgency} onChange={event => setUrgency(event.target.value)} style={fieldStyle}>
                <option value="low">Faible</option><option value="normal">Normale</option><option value="urgent">Urgente</option>
              </select>
            </label>
            <button type="submit" disabled={saving || !categories.length} style={{ ...primaryStyle, opacity: saving || !categories.length ? .55 : 1 }}><Plus size={16} /> Publier ma demande</button>
          </form>
        </section>
      </div>

      <section style={panelStyle}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div><strong style={{ color: "#172033" }}>Professionnels vérifiés</strong><p style={{ ...mutedStyle, margin: "4px 0 0" }}>Seules les fiches validées sont présentées dans cet annuaire.</p></div>
          <span style={{ color: "#687386", fontSize: 11 }}>{verifiedProviders.length} fiche(s)</span>
        </div>
        {loading ? <p style={mutedStyle}>Chargement…</p> : verifiedProviders.length === 0 ? <p style={{ ...mutedStyle, padding: 12, background: "#f5f7fa", borderRadius: 8 }}>Aucun professionnel n'a encore été validé. Les fiches en attente ne sont pas publiées.</p> :
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,230px),1fr))", gap: 10, marginTop: 14 }}>
            {verifiedProviders.map(item => <article key={item.id} style={{ padding: 14, border: "1px solid #e8edf3", borderRadius: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#17633c", fontSize: 10, fontWeight: 700 }}><ShieldCheck size={15} /> PROFESSIONNEL VÉRIFIÉ</div>
              <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 9 }}>{publicProfiles[item.user_id]?.avatarUrl ? <img src={publicProfiles[item.user_id].avatarUrl!} alt="" style={{ width: 30, height: 30, borderRadius: "50%", objectFit: "cover" }} /> : <span style={{ width: 30, height: 30, borderRadius: "50%", display: "grid", placeItems: "center", background: "#edf3fa", color: "#1a4d8f" }}><UserRound size={15}/></span>}<span style={{ fontSize: 11, color: "#475467" }}><strong style={{ display: "block", color: "#172033" }}>{publicProfiles[item.user_id]?.name || "Professionnel KOUMA"}</strong>{publicProfiles[item.user_id]?.username ? `@${publicProfiles[item.user_id].username}` : "Profil public non renseigné"}</span></div>
              <h3 style={{ margin: "7px 0 4px", color: "#172033", fontSize: 14 }}>{item.display_title}</h3>
              <p style={{ ...mutedStyle, margin: "0 0 7px" }}>{categoryName(item.category_id)} · {item.city}</p>
              <p style={{ color: "#4d596b", fontSize: 12, lineHeight: 1.6, margin: 0 }}>{item.description}</p>
              {item.experience_years !== null && <small style={{ display: "block", marginTop: 8, color: "#8791a0" }}>{item.experience_years} an(s) d'expérience</small>}
            </article>)}
          </div>}
      </section>

      <section style={panelStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <strong>Demandes accessibles</strong><span style={{ color: "#687386", fontSize: 11 }}>{openRequests.length} demande(s)</span>
        </div>
        <p style={mutedStyle}>Vous voyez vos propres demandes et, si vous êtes professionnel vérifié, les demandes ouvertes de votre catégorie.</p>
        {loading ? <p style={mutedStyle}>Chargement…</p> : requests.length === 0 ? <p style={{ ...mutedStyle, padding: 12, background: "#f5f7fa", borderRadius: 8 }}>Aucune demande ne vous est actuellement accessible.</p> :
          <div style={{ display: "grid", gap: 10 }}>
            {requests.map(item => <article key={item.id} style={{ padding: 14, border: "1px solid #e8edf3", borderRadius: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 10, flexWrap: "wrap" }}>
                <div><small style={{ color: "#1a4d8f", fontWeight: 700 }}>{categoryName(item.category_id)} · {item.city}</small><h3 style={{ margin: "5px 0", fontSize: 14, color: "#172033" }}>{item.title}</h3></div>
                <span style={{ color: item.urgency === "urgent" ? "#a33a32" : "#687386", fontSize: 11, fontWeight: 700 }}>{item.urgency === "urgent" ? "URGENT" : item.urgency === "low" ? "Faible" : "Normal"}</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 7, margin: "6px 0" }}>{publicProfiles[item.requester_id]?.avatarUrl ? <img src={publicProfiles[item.requester_id].avatarUrl!} alt="" style={{ width: 26, height: 26, borderRadius: "50%", objectFit: "cover" }} /> : <span style={{ width: 26, height: 26, borderRadius: "50%", display: "grid", placeItems: "center", background: "#edf3fa", color: "#1a4d8f" }}><UserRound size={13}/></span>}<small style={{ color: "#475467" }}>{publicProfiles[item.requester_id]?.name || "Membre KOUMA"}{publicProfiles[item.requester_id]?.username ? ` · @${publicProfiles[item.requester_id].username}` : ""}</small></div>
              <p style={{ margin: "4px 0 10px", color: "#4d596b", fontSize: 12, lineHeight: 1.6 }}>{item.description}</p>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <small style={{ color: "#8791a0" }}>{new Date(item.created_at).toLocaleDateString("fr-FR")} · {item.status === "open" ? "Ouverte" : item.status}</small>
                {item.requester_id !== userId && providerForRequest(item) && item.status === "open" && <button type="button" onClick={() => { setOfferTarget(item); setOfferMessage(""); setOfferPrice(""); setOfferDays(""); }} style={{ ...primaryStyle, minHeight: 35, padding: "8px 11px", fontSize: 11 }}><Send size={14} /> Proposer mes services</button>}
              </div>
              {offers.filter(offer => offer.request_id === item.id).map(offer => <div key={offer.id} style={{ marginTop: 10, padding: 10, borderRadius: 8, background: "#f4f7fa", fontSize: 12 }}>
                <strong>Proposition reçue / envoyée</strong><p style={{ margin: "5px 0", color: "#4d596b" }}>{offer.message}</p>
                <small style={{ color: "#687386" }}>{offer.price_xof === null ? "Prix à convenir" : offer.price_xof.toLocaleString("fr-FR") + " FCFA"} · {offer.estimated_days === null ? "Délai à convenir" : offer.estimated_days + " jour(s)"} · {offer.status}</small>
              </div>)}
            </article>)}
          </div>}
      </section>

      {offerTarget && <section style={{ ...panelStyle, borderColor: "#9db6d2" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><strong>Votre proposition pour : {offerTarget.title}</strong><button type="button" onClick={() => setOfferTarget(null)} style={{ border: 0, background: "transparent", color: "#687386", cursor: "pointer" }}>Fermer</button></div>
        <form onSubmit={createOffer} style={{ display: "grid", gap: 11, marginTop: 12 }}>
          <label style={labelStyle}>Message au demandeur<textarea required minLength={5} maxLength={2000} rows={3} value={offerMessage} onChange={event => setOfferMessage(event.target.value)} style={{ ...fieldStyle, resize: "vertical" }} /></label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
            <label style={labelStyle}>Prix proposé (FCFA)<input type="number" min={0} max={1000000000} value={offerPrice} onChange={event => setOfferPrice(event.target.value)} placeholder="Facultatif" style={fieldStyle} /></label>
            <label style={labelStyle}>Délai estimé (jours)<input type="number" min={0} max={3650} value={offerDays} onChange={event => setOfferDays(event.target.value)} placeholder="Facultatif" style={fieldStyle} /></label>
          </div>
          <button type="submit" disabled={saving} style={primaryStyle}><Send size={15} /> Envoyer la proposition</button>
        </form>
      </section>}

      {myOffers.length > 0 && <section style={panelStyle}><strong>Mes propositions envoyées</strong>{myOffers.map(item => <div key={item.id} style={{ padding: "10px 0", borderBottom: "1px solid #edf0f4", fontSize: 12 }}><p style={{ margin: "0 0 4px" }}>{item.message}</p><small style={{ color: "#687386" }}>{item.price_xof === null ? "Prix à convenir" : item.price_xof.toLocaleString("fr-FR") + " FCFA"} · {item.status}</small></div>)}</section>}

      {isAdmin && <section style={{ ...panelStyle, borderColor: "#cbd8e6" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#1a4d8f" }}><ShieldCheck size={18} /><strong>Validation des professionnels · Administration</strong></div>
        <p style={mutedStyle}>Vérifiez les informations avant d'autoriser une fiche à apparaître dans l'annuaire.</p>
        {pendingProviders.length === 0 ? <p style={mutedStyle}>Aucune fiche en attente.</p> : pendingProviders.map(item => <div key={item.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, padding: "12px 0", borderTop: "1px solid #edf0f4" }}>
          <div><strong style={{ fontSize: 13 }}>{item.display_title}</strong><p style={{ ...mutedStyle, margin: "3px 0" }}>{categoryName(item.category_id)} · {item.city}</p><small style={{ color: "#687386" }}>{item.description}</small></div>
          <button type="button" disabled={saving} onClick={() => void updateVerification(item, "verified")} style={{ ...primaryStyle, background: "#17633c" }}><CheckCircle2 size={15} /> Valider</button>
        </div>)}
        {allProviders.filter(item => item.verification_status === "verified").map(item => <div key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 0", borderTop: "1px solid #edf0f4", fontSize: 12 }}><span>{item.display_title} · {categoryName(item.category_id)}</span><button type="button" disabled={saving} onClick={() => void updateVerification(item, "suspended")} style={{ border: "1px solid #e3b7b7", color: "#9b2626", background: "#fff", borderRadius: 7, padding: "6px 9px", cursor: "pointer" }}>Suspendre</button></div>)}
      </section>}

      <p style={{ ...mutedStyle, margin: 0, display: "flex", gap: 7, alignItems: "start" }}><MapPin size={15} /> Le quartier associé à votre profil est utilisé lorsqu'il est disponible. Aucune position GPS précise ni numéro privé n'est publié.</p>
    </section>
  );
}
