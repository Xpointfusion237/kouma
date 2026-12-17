import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { CheckCircle2, MapPin, PackagePlus, RefreshCw, Search, Send, ShieldCheck, Store, UserRound } from "lucide-react";
import { supabase } from "../lib/supabase";

type Category = { id: string; name: string; slug: string };
type Shop = { id: string; owner_id: string; name: string; description: string; category_id: string | null; city: string; neighborhood_id: string | null; location_label: string | null; verification_status: string; shop_status: string };
type Product = { id: string; shop_id: string; category_id: string | null; name: string; description: string; price_xof: number; stock_status: string; quantity: number | null; condition: string; publication_status: string; image_paths: string[]; created_at: string };
type Inquiry = { id: string; product_id: string; buyer_id: string; message: string; status: string; created_at: string };
type PublicOwner = { displayName: string; username: string; avatarUrl: string | null };

const card: CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 18 };
const field: React.CSSProperties = { width: "100%", minWidth: 0, minHeight: 42, padding: "10px 12px", border: "1px solid #d7dee8", borderRadius: 8, color: "#172033", background: "#fff", font: "inherit" };
const primary: React.CSSProperties = { minHeight: 40, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "9px 13px", border: 0, borderRadius: 8, color: "#fff", background: "#1a4d8f", fontWeight: 700, cursor: "pointer" };
const muted: React.CSSProperties = { color: "#687386", fontSize: 12, lineHeight: 1.6 };
type Props = { userId: string; neighborhoodId: string | null; isAdmin: boolean; city?: string | null };

export default function NeighborhoodMarket({ userId, neighborhoodId, isAdmin, city: profileCity }: Props) {
  const city = profileCity?.trim() || "Bouaké";
  const [categories, setCategories] = useState<Category[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [shopName, setShopName] = useState("");
  const [shopDescription, setShopDescription] = useState("");
  const [shopCategory, setShopCategory] = useState("");
  const [shopLocation, setShopLocation] = useState("");
  const [shopPublicLocation, setShopPublicLocation] = useState(false);
  const [shopGps, setShopGps] = useState<{ latitude: number; longitude: number } | null>(null);
  const [shopGpsMessage, setShopGpsMessage] = useState("");
  const [productShop, setProductShop] = useState("");
  const [productCategory, setProductCategory] = useState("");
  const [productName, setProductName] = useState("");
  const [productDescription, setProductDescription] = useState("");
  const [productPrice, setProductPrice] = useState("");
  const [productCondition, setProductCondition] = useState("new");
  const [productImages, setProductImages] = useState<File[]>([]);
  const [signedImages, setSignedImages] = useState<Record<string, string>>({});
  const [publicOwners, setPublicOwners] = useState<Record<string, PublicOwner>>({});
  const [contactProduct, setContactProduct] = useState<Product | null>(null);
  const [contactMessage, setContactMessage] = useState("");

  const loadData = useCallback(async () => {
    if (!supabase) { setError("Le service de données n'est pas configuré."); setLoading(false); return; }
    setLoading(true); setError("");
    const [c, s, p, i] = await Promise.all([
      supabase.from("market_categories").select("id,name,slug").eq("is_active", true).order("sort_order"),
      supabase.from("market_shops").select("id,owner_id,name,description,category_id,city,neighborhood_id,location_label,verification_status,shop_status").order("created_at", { ascending: false }),
      supabase.from("market_products").select("id,shop_id,category_id,name,description,price_xof,stock_status,quantity,condition,publication_status,image_paths,created_at").order("created_at", { ascending: false }),
      supabase.from("market_inquiries").select("id,product_id,buyer_id,message,status,created_at").order("created_at", { ascending: false })
    ]);
    const firstError = c.error || s.error || p.error || i.error;
    if (firstError) setError("Certaines données du marché n'ont pas pu être chargées. Vérifiez les autorisations.");
    setCategories(c.data || []); setShops(s.data || []); setProducts(p.data || []); setInquiries(i.data || []);
    const ownerIds = [...new Set((s.data || []).map((shop: any) => shop.owner_id).filter(Boolean))];
    const nextOwners: Record<string, PublicOwner> = {};
    if (ownerIds.length) {
      const { data: profiles } = await supabase.from("discoverable_profiles").select("id,display_name,username,avatar_path").in("id", ownerIds);
      const avatarPaths = [...new Set((profiles || []).map((profile: any) => profile.avatar_path).filter(Boolean))] as string[];
      const avatarUrls: Record<string, string> = {};
      if (avatarPaths.length) {
        const { data: signedAvatars } = await supabase.storage.from("kouma-avatars").createSignedUrls(avatarPaths, 3600);
        (signedAvatars || []).forEach((item: any) => { if (item.path && item.signedUrl) avatarUrls[item.path] = item.signedUrl; });
      }
      (profiles || []).forEach((profile: any) => { nextOwners[profile.id] = { displayName: profile.display_name || profile.username || "Membre KOUMA", username: profile.username || "", avatarUrl: profile.avatar_path ? avatarUrls[profile.avatar_path] || null : null }; });
    }
    setPublicOwners(nextOwners);
    const paths = [...new Set((p.data || []).flatMap(item => item.image_paths || []))];
    if (paths.length) {
      const { data: signed } = await supabase.storage.from("kouma-market").createSignedUrls(paths, 3600);
      const nextImages: Record<string, string> = {};
      (signed || []).forEach(item => { if (item.path && item.signedUrl) nextImages[item.path] = item.signedUrl; });
      setSignedImages(nextImages);
    } else setSignedImages({});
    setLoading(false);
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  // Le catalogue se met à jour dès qu'une boutique ou un produit change.
  // Les règles RLS existantes restent appliquées par Supabase Realtime.
  useEffect(() => {
    const client = supabase;
    if (!client || !userId) return;

    // Regroupe les événements simultanés pour éviter plusieurs rechargements du catalogue.
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { void loadData(); }, 350);
    };

    const channel = client
      .channel(`market-catalog:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_shops" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_products" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_inquiries" }, scheduleRefresh)
      .subscribe();

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      void client.removeChannel(channel);
    };
  }, [loadData, userId]);

  const ownShops = useMemo(() => shops.filter(shop => shop.owner_id === userId), [shops, userId]);
  const inquiryForProduct = (productId: string) => inquiries.find(inquiry => inquiry.product_id === productId && inquiry.buyer_id === userId) || null;
  const verifiedShops = useMemo(() => shops.filter(shop => shop.verification_status === "verified" && shop.shop_status === "active"), [shops]);
  const categoryName = (id: string | null) => categories.find(c => c.id === id)?.name || "Autres produits";
  const shopNameFor = (id: string) => shops.find(s => s.id === id)?.name || "Commerce";
  const publicProducts = useMemo(() => products.filter(p => p.publication_status === "published" && verifiedShops.some(s => s.id === p.shop_id)), [products, verifiedShops]);
  const visibleProducts = useMemo(() => products.filter(p => {
    const publicItem = p.publication_status === "published" && verifiedShops.some(s => s.id === p.shop_id);
    const ownItem = shops.some(s => s.id === p.shop_id && s.owner_id === userId);
    const q = search.trim().toLocaleLowerCase("fr");
    return (publicItem || ownItem) && (!categoryFilter || p.category_id === categoryFilter) &&
      (!q || p.name.toLocaleLowerCase("fr").includes(q) || p.description.toLocaleLowerCase("fr").includes(q) || shopNameFor(p.shop_id).toLocaleLowerCase("fr").includes(q));
  }), [products, verifiedShops, shops, userId, categoryFilter, search]);

  function captureShopGps() {
    setShopGpsMessage("");
    if (!shopPublicLocation) { setShopGpsMessage("Cochez d’abord l’autorisation d’affichage public."); return; }
    if (!navigator.geolocation) { setShopGpsMessage("La géolocalisation n’est pas disponible sur cet appareil."); return; }
    navigator.geolocation.getCurrentPosition(
      position => { setShopGps({ latitude: position.coords.latitude, longitude: position.coords.longitude }); setShopGpsMessage("Coordonnées obtenues. Elles seront visibles publiquement après validation de la boutique."); },
      error => setShopGpsMessage(error.code === 1 ? "Autorisation GPS refusée par le navigateur." : "Position indisponible. Réessayez à l’extérieur ou vérifiez le GPS."),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }

  async function createShop(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!supabase || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("market_shops").insert({
      owner_id: userId, name: shopName.trim(), description: shopDescription.trim(),
      category_id: shopCategory || null, city, neighborhood_id: neighborhoodId,
      location_label: shopLocation.trim() || null,
      public_latitude: shopPublicLocation ? shopGps?.latitude ?? null : null,
      public_longitude: shopPublicLocation ? shopGps?.longitude ?? null : null,
      verification_status: "pending"
    });
    if (insertError) setError("Impossible d'enregistrer la boutique. Vérifiez les champs et réessayez.");
    else { setNotice("Votre demande de création de boutique est enregistrée. Elle sera visible après vérification."); setShopName(""); setShopDescription(""); setShopCategory(""); setShopLocation(""); setShopPublicLocation(false); setShopGps(null); setShopGpsMessage(""); await loadData(); }
    setSaving(false);
  }

  async function createProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!supabase || saving) return;
    const shop = ownShops.find(s => s.id === productShop && s.verification_status === "verified" && s.shop_status === "active");
    if (!shop) { setError("Une boutique active et vérifiée est nécessaire pour ajouter un produit."); return; }
    const price = Number(productPrice);
    if (!Number.isSafeInteger(price) || price < 0 || price > 1000000000) { setError("Saisissez un prix entier valide en FCFA."); return; }
    setSaving(true); setError(""); setNotice("");
    const { data, error: insertError } = await supabase.from("market_products").insert({
      shop_id: shop.id, category_id: productCategory || null, name: productName.trim(),
      description: productDescription.trim(), price_xof: price, condition: productCondition,
      publication_status: "draft"
    }).select("id").single();
    if (insertError || !data) setError("Le produit n'a pas été enregistré. Vérifiez les champs.");
    else {
      const uploadedPaths: string[] = [];
      for (const file of productImages) {
        const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
        const path = userId + "/" + data.id + "/" + crypto.randomUUID() + "." + extension;
        const { error: uploadError } = await supabase.storage.from("kouma-market").upload(path, file, { contentType: file.type, cacheControl: "3600", upsert: false });
        if (!uploadError) uploadedPaths.push(path);
      }
      let imageSaveError = null;
      if (uploadedPaths.length) {
        const result = await supabase.from("market_products").update({ image_paths: uploadedPaths }).eq("id", data.id);
        imageSaveError = result.error;
      }
      setNotice(imageSaveError || (productImages.length && uploadedPaths.length === 0)
        ? "Produit créé en brouillon, mais les photos n'ont pas pu être associées."
        : "Produit enregistré comme brouillon. La modération doit le publier.");
      setProductName(""); setProductDescription(""); setProductPrice(""); setProductImages([]);
      await loadData();
    }
    setSaving(false);
  }

  async function sendInquiry(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!supabase || !contactProduct || saving) return;
    if (inquiryForProduct(contactProduct.id)) {
      setError("Vous avez déjà envoyé une demande pour ce produit. Le vendeur dispose de votre message.");
      setContactProduct(null);
      return;
    }
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("market_inquiries").insert({
      product_id: contactProduct.id, buyer_id: userId, message: contactMessage.trim()
    });
    if (insertError) {
      setError(insertError.code === "23505"
        ? "Vous avez déjà envoyé une demande pour ce produit."
        : "Votre message n'a pas pu être envoyé. Vérifiez que le produit est toujours disponible.");
    } else { setNotice("Votre demande d'information a été transmise au vendeur."); setContactProduct(null); setContactMessage(""); await loadData(); }
    setSaving(false);
  }

  async function moderateShop(shop: Shop, status: "verified" | "suspended") {
    if (!supabase || !isAdmin || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("market_shops").update({ verification_status: status, updated_at: new Date().toISOString() }).eq("id", shop.id);
    if (updateError) setError("La validation de la boutique a été refusée. Vérifiez votre rôle.");
    else { setNotice(status === "verified" ? "Boutique vérifiée." : "Boutique suspendue."); await loadData(); }
    setSaving(false);
  }

  async function moderateProduct(product: Product, status: "published" | "archived") {
    if (!supabase || !isAdmin || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("market_products").update({ publication_status: status }).eq("id", product.id);
    if (updateError) setError("La modération du produit a échoué.");
    else { setNotice(status === "published" ? "Produit publié." : "Produit archivé."); await loadData(); }
    setSaving(false);
  }

  const label: React.CSSProperties = { display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 700 };
  const pendingShops = shops.filter(s => s.verification_status === "pending");
  const pendingProducts = products.filter(p => p.publication_status === "draft" && verifiedShops.some(s => s.id === p.shop_id));
  const sellerInquiries = inquiries.filter(i => shops.some(s => s.owner_id === userId && products.some(p => p.id === i.product_id && p.shop_id === s.id)));
  return (
    <section id="marche-quartier" style={{ marginTop: 36, display: "grid", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
        <div><span style={{ color: "#1a4d8f", fontSize: 10, fontWeight: 800, letterSpacing: ".15em" }}>ÉCONOMIE LOCALE · {city.toLocaleUpperCase("fr")}</span><h2 style={{ margin: "7px 0 5px", color: "#172033", font: "800 26px Manrope, sans-serif" }}>Marché de quartier</h2><p style={{ ...muted, margin: 0 }}>Commerces identifiés, prix affichés et contact direct avec les vendeurs.</p></div>
        <button type="button" onClick={() => void loadData()} disabled={loading} style={{ ...primary, background: "#eef3f8", color: "#1a4d8f" }}><RefreshCw size={15} /> Actualiser</button>
      </div>
      <section aria-label="Produits récemment publiés" style={{ display: "grid", gap: 11, padding: 15, border: "1px solid #e4eaf2", borderRadius: 13, background: "#f8fafd" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div><span style={{ color: "#1a4d8f", fontSize: 10, fontWeight: 800, letterSpacing: ".12em" }}>DÉCOUVERTES LOCALES</span><h3 style={{ margin: "4px 0 0", color: "#172033", font: "800 18px Manrope,sans-serif" }}>À découvrir au marché</h3></div>
          <span style={{ color: "#687386", fontSize: 11 }}>{publicProducts.length} produit{publicProducts.length > 1 ? "s" : ""} publié{publicProducts.length > 1 ? "s" : ""}</span>
        </div>
        <div style={{ display: "flex", gap: 7, overflowX: "auto", paddingBottom: 3 }}>
          <button type="button" onClick={() => setCategoryFilter("")} aria-pressed={!categoryFilter} style={{ ...primary, minHeight: 32, padding: "6px 12px", borderRadius: 20, whiteSpace: "nowrap", background: !categoryFilter ? "#0861dc" : "#fff", color: !categoryFilter ? "#fff" : "#344054", border: "1px solid #d7dee8" }}>Tout</button>
          {categories.map(c => <button key={c.id} type="button" onClick={() => setCategoryFilter(c.id)} aria-pressed={categoryFilter === c.id} style={{ ...primary, minHeight: 32, padding: "6px 12px", borderRadius: 20, whiteSpace: "nowrap", background: categoryFilter === c.id ? "#0861dc" : "#fff", color: categoryFilter === c.id ? "#fff" : "#344054", border: "1px solid #d7dee8" }}>{c.name}</button>)}
        </div>
        {loading ? <p style={muted}>Chargement des produits publiés…</p> : publicProducts.length === 0 ? <p style={{ ...muted, margin: 0 }}>Aucun produit publié et validé pour le moment. Cette sélection se remplira avec les véritables produits des boutiques vérifiées.</p> :
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 10 }}>
            {[...publicProducts].filter(p => !categoryFilter || p.category_id === categoryFilter).sort((a,b) => b.created_at.localeCompare(a.created_at)).slice(0,4).map(p => <button key={p.id} type="button" onClick={() => { setContactProduct(p); setContactMessage(""); }} style={{ minWidth: 0, padding: 8, textAlign: "left", border: "1px solid #e4eaf2", borderRadius: 10, background: "#fff", cursor: "pointer", color: "#172033" }}>
              {p.image_paths?.[0] && signedImages[p.image_paths[0]] ? <img src={signedImages[p.image_paths[0]]} alt={p.name} loading="lazy" style={{ width: "100%", height: 100, objectFit: "cover", borderRadius: 7 }} /> : <div style={{ height: 100, display: "grid", placeItems: "center", borderRadius: 7, color: "#1a4d8f", background: "#eaf1f9" }}><PackagePlus size={25} /></div>}
              <strong style={{ display: "block", marginTop: 7, fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</strong>
              {(() => { const shop = shops.find(item => item.id === p.shop_id); const owner = shop ? publicOwners[shop.owner_id] : null; return <span style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 5, color: "#64748b", fontSize: 10 }}>{owner?.avatarUrl ? <img src={owner.avatarUrl} alt="" style={{ width: 19, height: 19, borderRadius: "50%", objectFit: "cover" }} /> : <UserRound size={14} />} {owner?.displayName || "Vendeur KOUMA"}</span>; })()}
              <span style={{ display: "block", marginTop: 4, color: "#1a4d8f", fontSize: 12, fontWeight: 800 }}>{p.price_xof.toLocaleString("fr-FR")} FCFA</span>
            </button>)}
          </div>}
      </section>
      {error && <p role="alert" style={{ margin: 0, padding: 12, borderRadius: 8, color: "#9b2626", background: "#fff0f0", fontSize: 13 }}>{error}</p>}
      {notice && <p role="status" style={{ margin: 0, padding: 12, borderRadius: 8, color: "#17633c", background: "#edf8f1", fontSize: 13 }}>{notice}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))", gap: 16 }}>
        <section style={card}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#1a4d8f" }}><Store size={19} /><strong>Enregistrer mon commerce</strong></div>
          <p style={muted}>Une boutique est vérifiée avant d'être présentée publiquement. Aucun commerce n'est créé automatiquement.</p>
          <form onSubmit={createShop} style={{ display: "grid", gap: 10 }}>
            <label style={label}>Nom du commerce<input required minLength={2} maxLength={120} value={shopName} onChange={e => setShopName(e.target.value)} style={field} placeholder="Nom réel de votre boutique" /></label>
            <label style={label}>Catégorie principale<select value={shopCategory} onChange={e => setShopCategory(e.target.value)} style={field}><option value="">Choisir (facultatif)</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label style={label}>Présentation<textarea rows={3} maxLength={1200} value={shopDescription} onChange={e => setShopDescription(e.target.value)} style={{ ...field, resize: "vertical" }} placeholder="Décrivez les produits ou services proposés…" /></label>
            <label style={label}>Quartier ou repère public<input maxLength={160} value={shopLocation} onChange={e => setShopLocation(e.target.value)} style={field} placeholder="Ex. près du marché…" /></label>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12, color: "#344054", lineHeight: 1.5 }}><input type="checkbox" checked={shopPublicLocation} onChange={e => { setShopPublicLocation(e.target.checked); if (!e.target.checked) { setShopGps(null); setShopGpsMessage(""); } }} /> J’autorise l’affichage public de la position GPS de mon commerce, après validation.</label>
            <button type="button" onClick={captureShopGps} disabled={!shopPublicLocation || saving} style={{ ...primary, background: "#eef3f8", color: "#1a4d8f", border: "1px solid #d7dee8", opacity: !shopPublicLocation ? .55 : 1 }}><MapPin size={15} /> Enregistrer la position du commerce</button>
            {shopGpsMessage && <small role="status" style={muted}>{shopGpsMessage}</small>}
            {shopGps && <small style={{ ...muted, color: "#17633c" }}>Position prête : {shopGps.latitude.toFixed(5)}, {shopGps.longitude.toFixed(5)}</small>}
            <button type="submit" disabled={saving} style={{ ...primary, opacity: saving ? .6 : 1 }}><Store size={15} /> Soumettre ma boutique</button>
          </form>
          {ownShops.length > 0 && <div style={{ marginTop: 15, borderTop: "1px solid #edf0f4", paddingTop: 12 }}><strong style={{ fontSize: 12 }}>Mes commerces</strong>{ownShops.map(s => <div key={s.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "9px 0", borderBottom: "1px solid #f0f2f5", fontSize: 12 }}><span>{s.name}<small style={{ display: "block", color: "#8791a0" }}>{s.city}</small></span><span style={{ color: s.verification_status === "verified" ? "#17633c" : "#8a5a12", whiteSpace: "nowrap" }}>{s.verification_status === "verified" ? "Vérifié" : s.verification_status === "suspended" ? "Suspendu" : "En attente"}</span></div>)}</div>}
        </section>

        <section style={card}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#1a4d8f" }}><PackagePlus size={19} /><strong>Ajouter un produit</strong></div>
          <p style={muted}>Réservé aux boutiques actives et vérifiées. Chaque produit reste en brouillon jusqu'à sa publication par la modération.</p>
          {ownShops.filter(s => s.verification_status === "verified" && s.shop_status === "active").length === 0 ? <p style={{ ...muted, padding: 11, background: "#f5f7fa", borderRadius: 8 }}>Vous pourrez ajouter des produits après la validation de votre boutique.</p> :
          <form onSubmit={createProduct} style={{ display: "grid", gap: 10 }}>
            <label style={label}>Boutique<select required value={productShop} onChange={e => setProductShop(e.target.value)} style={field}><option value="">Choisir ma boutique</option>{ownShops.filter(s => s.verification_status === "verified" && s.shop_status === "active").map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label style={label}>Catégorie<select value={productCategory} onChange={e => setProductCategory(e.target.value)} style={field}><option value="">Choisir une catégorie</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label style={label}>Nom du produit<input required minLength={2} maxLength={140} value={productName} onChange={e => setProductName(e.target.value)} style={field} /></label>
            <label style={label}>Description<textarea rows={2} maxLength={1600} value={productDescription} onChange={e => setProductDescription(e.target.value)} style={{ ...field, resize: "vertical" }} /></label>
            <label style={label}>Prix en FCFA<input type="number" min={0} max={1000000000} step={1} required value={productPrice} onChange={e => setProductPrice(e.target.value)} style={field} /></label>
            <label style={label}>Photos du produit <small style={{ color: "#8791a0", fontWeight: 400 }}>4 maximum · JPEG, PNG ou WebP · 5 Mo par photo</small><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => { const files = Array.from(e.target.files || []); if (files.length > 4 || files.some(file => file.size > 5242880 || !["image/jpeg","image/png","image/webp"].includes(file.type))) { setError("Choisissez au maximum 4 images JPEG, PNG ou WebP de 5 Mo maximum chacune."); e.target.value = ""; setProductImages([]); return; } setError(""); setProductImages(files); }} style={{ ...field, padding: 8 }} /></label>
            {productImages.length > 0 && <small style={muted}>{productImages.length} photo(s) sélectionnée(s).</small>}
            <label style={label}>État<select value={productCondition} onChange={e => setProductCondition(e.target.value)} style={field}><option value="new">Neuf</option><option value="used">Occasion</option><option value="refurbished">Reconditionné</option></select></label>
            <button type="submit" disabled={saving} style={primary}><PackagePlus size={15} /> Enregistrer le brouillon</button>
          </form>}
        </section>
      </div>

      <section style={card}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}><div><strong>Produits et commerces</strong><p style={{ ...muted, margin: "4px 0 0" }}>Les produits visibles appartiennent à des boutiques vérifiées. Prix exprimés en FCFA.</p></div><span style={{ fontSize: 11, color: "#687386" }}>{publicProducts.length} produit(s) publié(s)</span></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,210px),1fr))", gap: 9, margin: "14px 0" }}>
          <label style={{ position: "relative" }}><Search size={15} style={{ position: "absolute", left: 11, top: 13, color: "#8791a0" }} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher un produit ou commerce" style={{ ...field, paddingLeft: 34 }} /></label>
          <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} style={field}><option value="">Toutes les catégories</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </div>
        {loading ? <p style={muted}>Chargement du marché…</p> : visibleProducts.length === 0 ? <p style={{ ...muted, padding: 13, background: "#f5f7fa", borderRadius: 8 }}>Aucun produit publié pour le moment. Les vendeurs pourront enrichir le marché après vérification de leur boutique.</p> :
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))", gap: 12 }}>
            {visibleProducts.map(p => { const shop = shops.find(s => s.id === p.shop_id); const isPublic = p.publication_status === "published" && !!shop && shop.verification_status === "verified" && shop.shop_status === "active"; return <article key={p.id} style={{ border: "1px solid #e8edf3", borderRadius: 11, padding: 13 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><small style={{ color: "#1a4d8f", fontWeight: 700 }}>{categoryName(p.category_id)}</small>{!isPublic && <small style={{ color: "#8a5a12" }}>Brouillon</small>}</div>
              {p.image_paths?.[0] && signedImages[p.image_paths[0]] && <img src={signedImages[p.image_paths[0]]} alt={p.name} loading="lazy" style={{ width: "100%", height: 150, objectFit: "cover", borderRadius: 8, marginTop: 8 }} />}
              <h3 style={{ margin: "8px 0 4px", fontSize: 14, color: "#172033" }}>{p.name}</h3><p style={{ ...muted, margin: "0 0 6px" }}>{shopNameFor(p.shop_id)}</p>
              {(() => { const owner = shop ? publicOwners[shop.owner_id] : null; return <div style={{ display: "flex", alignItems: "center", gap: 7, margin: "7px 0" }}>{owner?.avatarUrl ? <img src={owner.avatarUrl} alt="" style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover" }} /> : <span style={{ width: 28, height: 28, display: "grid", placeItems: "center", borderRadius: "50%", background: "#eaf1f9", color: "#1a4d8f" }}><UserRound size={15} /></span>}<span style={{ fontSize: 11, color: "#475467" }}><strong style={{ display: "block", color: "#172033" }}>{owner?.displayName || "Vendeur KOUMA"}</strong>{owner?.username ? `@${owner.username}` : "Profil public non renseigné"}</span></div>; })()}<p style={{ fontSize: 12, lineHeight: 1.5, color: "#4d596b", minHeight: 36 }}>{p.description || "Description non renseignée."}</p>
              <strong style={{ display: "block", fontSize: 17, color: "#1a4d8f" }}>{p.price_xof.toLocaleString("fr-FR")} FCFA</strong>
              <small style={{ display: "block", marginTop: 5, color: "#687386" }}>{p.condition === "new" ? "Neuf" : p.condition === "used" ? "Occasion" : "Reconditionné"} · {p.stock_status === "out_of_stock" ? "Rupture" : p.stock_status === "limited" ? "Stock limité" : p.stock_status === "on_order" ? "Sur commande" : "Disponible"}</small>
              {isPublic && shop?.owner_id !== userId && (inquiryForProduct(p.id)
                ? <p role="status" style={{ ...muted, margin: "12px 0 0", color: "#17633c", fontWeight: 700 }}>Demande déjà envoyée · {inquiryForProduct(p.id)?.status === "new" ? "En attente du vendeur" : inquiryForProduct(p.id)?.status}</p>
                : <button type="button" onClick={() => { setContactProduct(p); setContactMessage(""); }} style={{ ...primary, width: "100%", marginTop: 12 }}><Send size={14} /> Contacter le vendeur</button>) }
            </article>; })}
          </div>}
      </section>

      {contactProduct && <section style={{ ...card, borderColor: "#9db6d2" }}><div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><strong>Contacter : {contactProduct.name}</strong><button type="button" onClick={() => setContactProduct(null)} style={{ border: 0, background: "transparent", cursor: "pointer" }}>Fermer</button></div><form onSubmit={sendInquiry} style={{ display: "grid", gap: 10, marginTop: 12 }}><label style={label}>Votre message<textarea required minLength={5} maxLength={1200} rows={3} value={contactMessage} onChange={e => setContactMessage(e.target.value)} style={{ ...field, resize: "vertical" }} placeholder="Bonjour, ce produit est-il disponible ?" /></label><button type="submit" disabled={saving} style={primary}><Send size={14} /> Envoyer au vendeur</button></form></section>}

      {sellerInquiries.length > 0 && <section style={card}><strong>Messages reçus par mes boutiques</strong>{sellerInquiries.map(i => <div key={i.id} style={{ padding: "10px 0", borderBottom: "1px solid #edf0f4", fontSize: 12 }}><strong>{products.find(p => p.id === i.product_id)?.name || "Produit"}</strong><p style={{ margin: "5px 0", color: "#4d596b" }}>{i.message}</p><small style={{ color: "#687386" }}>{new Date(i.created_at).toLocaleDateString("fr-FR")} · {i.status === "new" ? "Nouveau" : i.status}</small></div>)}</section>}

      {isAdmin && <section style={{ ...card, borderColor: "#cbd8e6" }}><div style={{ display: "flex", alignItems: "center", gap: 8, color: "#1a4d8f" }}><ShieldCheck size={18} /><strong>Modération du marché</strong></div><p style={muted}>Les commerces et produits sont contrôlés avant publication.</p>
        <strong style={{ fontSize: 13 }}>Boutiques en attente ({pendingShops.length})</strong>{pendingShops.length === 0 ? <p style={muted}>Aucune demande de boutique en attente.</p> : pendingShops.map(s => <div key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 0", borderTop: "1px solid #edf0f4" }}><span style={{ fontSize: 12 }}><strong>{s.name}</strong><small style={{ display: "block", color: "#687386" }}>{s.city} · {s.location_label || "Repère non renseigné"}</small></span><button type="button" disabled={saving} onClick={() => void moderateShop(s, "verified")} style={{ ...primary, background: "#17633c" }}><CheckCircle2 size={14} /> Valider</button></div>)}
        <strong style={{ display: "block", marginTop: 14, fontSize: 13 }}>Produits à examiner ({pendingProducts.length})</strong>{pendingProducts.length === 0 ? <p style={muted}>Aucun brouillon de boutique vérifiée à examiner.</p> : pendingProducts.map(p => <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 0", borderTop: "1px solid #edf0f4" }}><span style={{ fontSize: 12 }}><strong>{p.name}</strong><small style={{ display: "block", color: "#687386" }}>{shopNameFor(p.shop_id)} · {p.price_xof.toLocaleString("fr-FR")} FCFA</small></span><button type="button" disabled={saving} onClick={() => void moderateProduct(p, "published")} style={{ ...primary, background: "#17633c" }}><CheckCircle2 size={14} /> Publier</button></div>)}
      </section>}

      <p style={{ ...muted, margin: 0, display: "flex", alignItems: "start", gap: 7 }}><MapPin size={15} /> Le quartier de votre profil est associé à la boutique si disponible. Le marché ne traite aucun paiement en ligne pour le moment : les échanges se font directement entre acheteur et vendeur.</p>
    </section>
  );
}
