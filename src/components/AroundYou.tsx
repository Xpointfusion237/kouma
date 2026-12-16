import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Activity, Compass, MapPin, Navigation, RefreshCw, Store, Wrench, AlertTriangle, Route, ExternalLink, HandHeart, Briefcase, Users, Package, Megaphone, CalendarDays } from "lucide-react";
import { supabase } from "../lib/supabase";
import { startNativeMeshDiscovery, stopNativeMeshDiscovery, getNativeMeshDiscoveryState, onNativeMeshPeer, onNativeMeshError, type NativeMeshPeer } from "../lib/nativeMesh";

type Neighborhood = { id: string; name: string; city: string; country_code: string };
type Place = { id: string; title: string; detail: string; area: string; city?: string | null; neighborhoodId: string | null; avatarUrl?: string | null; kind: "shop" | "product" | "service" | "alert" | "mobility" | "solidarity" | "opportunity" | "member" | "announcement" | "event"; createdAt?: string; tag?: string; latitude?: number | null; longitude?: number | null };
type Props = { neighborhoodId: string | null; city?: string | null; compact?: boolean };

const kinds = [
  { id: "all", label: "Tout", icon: Compass },
  { id: "shop", label: "Commerces", icon: Store },
  { id: "product", label: "Produits", icon: Package },
  { id: "service", label: "Services", icon: Wrench },
  { id: "alert", label: "Alertes", icon: AlertTriangle },
  { id: "mobility", label: "Mobilité", icon: Route },
  { id: "solidarity", label: "Entraide", icon: HandHeart },
  { id: "opportunity", label: "Opportunités", icon: Briefcase },
  { id: "member", label: "Koumayeurs", icon: Users },
  { id: "announcement", label: "Annonces", icon: Megaphone },
  { id: "event", label: "Événements", icon: CalendarDays }
] as const;

const panel: CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 18 };
const button: CSSProperties = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, minHeight: 39, padding: "8px 12px", border: "1px solid #d5deea", borderRadius: 8, background: "#fff", color: "#1a4d8f", fontWeight: 700, cursor: "pointer" };
const muted: CSSProperties = { color: "#64748b", fontSize: 13, lineHeight: 1.55 };

const AFRICAN_REFERENCE_POINTS: Record<string, { lat: number; lon: number }> = {
  DZ:{lat:36.75,lon:3.04},AO:{lat:-8.84,lon:13.23},BJ:{lat:6.50,lon:2.63},BW:{lat:-24.65,lon:25.91},BF:{lat:12.37,lon:-1.52},
  BI:{lat:-3.43,lon:29.93},CV:{lat:14.93,lon:-23.51},CM:{lat:3.87,lon:11.52},CF:{lat:4.36,lon:18.56},TD:{lat:12.13,lon:15.05},
  KM:{lat:-11.70,lon:43.26},CG:{lat:-4.27,lon:15.28},CD:{lat:-4.32,lon:15.31},CI:{lat:6.82,lon:-5.28},DJ:{lat:11.59,lon:43.15},
  EG:{lat:30.04,lon:31.24},GQ:{lat:3.75,lon:8.78},ER:{lat:15.33,lon:38.93},SZ:{lat:-26.32,lon:31.14},ET:{lat:9.03,lon:38.74},
  GA:{lat:0.39,lon:9.45},GM:{lat:13.45,lon:-16.58},GH:{lat:5.56,lon:-0.20},GN:{lat:9.64,lon:-13.58},GW:{lat:11.86,lon:-15.60},
  KE:{lat:-1.29,lon:36.82},LS:{lat:-29.31,lon:27.48},LR:{lat:6.30,lon:-10.80},LY:{lat:32.89,lon:13.19},MG:{lat:-18.91,lon:47.52},
  MW:{lat:-13.96,lon:33.79},ML:{lat:12.64,lon:-8.00},MR:{lat:18.07,lon:-15.96},MU:{lat:-20.16,lon:57.50},MA:{lat:34.02,lon:-6.84},
  MZ:{lat:-25.97,lon:32.58},NA:{lat:-22.56,lon:17.08},NE:{lat:13.51,lon:2.12},NG:{lat:9.06,lon:7.49},RW:{lat:-1.94,lon:30.06},
  ST:{lat:0.34,lon:6.73},SN:{lat:14.72,lon:-17.47},SC:{lat:-4.62,lon:55.45},SL:{lat:8.48,lon:-13.23},SO:{lat:2.05,lon:45.32},
  ZA:{lat:-25.75,lon:28.19},SS:{lat:4.85,lon:31.58},SD:{lat:15.50,lon:32.56},TZ:{lat:-6.16,lon:35.75},TG:{lat:6.13,lon:1.22},
  TN:{lat:36.81,lon:10.18},UG:{lat:0.35,lon:32.58},ZM:{lat:-15.39,lon:28.32},ZW:{lat:-17.83,lon:31.05}
};
const CITY_REFERENCE_POINTS: Record<string, { lat: number; lon: number }> = {
  "bouake":{lat:7.69,lon:-5.03},"bouaké":{lat:7.69,lon:-5.03},"abidjan":{lat:5.36,lon:-4.01},"yamoussoukro":{lat:6.82,lon:-5.28},
  "alger":{lat:36.75,lon:3.04},"algiers":{lat:36.75,lon:3.04},"luanda":{lat:-8.84,lon:13.23},"porto-novo":{lat:6.50,lon:2.63},
  "gaborone":{lat:-24.65,lon:25.91},"ouagadougou":{lat:12.37,lon:-1.52},"gitega":{lat:-3.43,lon:29.93},"praia":{lat:14.93,lon:-23.51},
  "yaounde":{lat:3.87,lon:11.52},"yaoundé":{lat:3.87,lon:11.52},"bangui":{lat:4.36,lon:18.56},"n'djamena":{lat:12.13,lon:15.05},
  "moroni":{lat:-11.70,lon:43.26},"brazzaville":{lat:-4.27,lon:15.28},"kinshasa":{lat:-4.32,lon:15.31},"djibouti":{lat:11.59,lon:43.15},
  "cairo":{lat:30.04,lon:31.24},"le caire":{lat:30.04,lon:31.24},"malabo":{lat:3.75,lon:8.78},"asmara":{lat:15.33,lon:38.93},
  "mbabane":{lat:-26.32,lon:31.14},"addis ababa":{lat:9.03,lon:38.74},"addis-abeba":{lat:9.03,lon:38.74},"libreville":{lat:0.39,lon:9.45},
  "banjul":{lat:13.45,lon:-16.58},"accra":{lat:5.56,lon:-0.20},"conakry":{lat:9.64,lon:-13.58},"bissau":{lat:11.86,lon:-15.60},
  "nairobi":{lat:-1.29,lon:36.82},"maseru":{lat:-29.31,lon:27.48},"monrovia":{lat:6.30,lon:-10.80},"tripoli":{lat:32.89,lon:13.19},
  "antananarivo":{lat:-18.91,lon:47.52},"lilongwe":{lat:-13.96,lon:33.79},"bamako":{lat:12.64,lon:-8.00},"nouakchott":{lat:18.07,lon:-15.96},
  "port louis":{lat:-20.16,lon:57.50},"rabat":{lat:34.02,lon:-6.84},"maputo":{lat:-25.97,lon:32.58},"windhoek":{lat:-22.56,lon:17.08},
  "niamey":{lat:13.51,lon:2.12},"abuja":{lat:9.06,lon:7.49},"kigali":{lat:-1.94,lon:30.06},"sao tome":{lat:0.34,lon:6.73},
  "são tomé":{lat:0.34,lon:6.73},"dakar":{lat:14.72,lon:-17.47},"victoria":{lat:-4.62,lon:55.45},"freetown":{lat:8.48,lon:-13.23},
  "mogadiscio":{lat:2.05,lon:45.32},"mogadishu":{lat:2.05,lon:45.32},"pretoria":{lat:-25.75,lon:28.19},"juba":{lat:4.85,lon:31.58},
  "khartoum":{lat:15.50,lon:32.56},"dodoma":{lat:-6.16,lon:35.75},"lome":{lat:6.13,lon:1.22},"lomé":{lat:6.13,lon:1.22},
  "tunis":{lat:36.81,lon:10.18},"kampala":{lat:0.35,lon:32.58},"lusaka":{lat:-15.39,lon:28.32},"harare":{lat:-17.83,lon:31.05}
};
function approximateMemberLocation(city: string | null, countryCode: string | null) {
  const normalizedCity = (city || "").trim().toLocaleLowerCase("fr").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "");
  return CITY_REFERENCE_POINTS[normalizedCity] || (countryCode ? AFRICAN_REFERENCE_POINTS[countryCode.toUpperCase()] : null) || null;
}

function distanceKm(a: { lat: number; lon: number }, b: { latitude?: number | null; longitude?: number | null }) {
  if (!Number.isFinite(b.latitude) || !Number.isFinite(b.longitude)) return null;
  const radians = (value: number) => value * Math.PI / 180;
  const dLat = radians((b.latitude as number) - a.lat);
  const dLon = radians((b.longitude as number) - a.lon);
  const value = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.latitude as number)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}
function distanceLabel(place: Place, distance: number) {
  const approximate = Boolean(place.tag?.toLocaleLowerCase("fr").includes("approximative") || place.tag?.toLocaleLowerCase("fr").includes("gps privé"));
  return `${approximate ? "Environ " : ""}${distance.toFixed(1).replace(".", ",")} km ${approximate ? "de vous (ville)" : "de vous"}`;
}

export default function AroundYou({ neighborhoodId, city: profileCity, compact = false }: Props) {
  const [places, setPlaces] = useState<Place[]>([]);
  const [neighborhoods, setNeighborhoods] = useState<Neighborhood[]>([]);
  const [filter, setFilter] = useState<(typeof kinds)[number]["id"]>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [gps, setGps] = useState<{ lat: number; lon: number } | null>(null);
  const [gpsMessage, setGpsMessage] = useState("");
  const [routeMode, setRouteMode] = useState<"car" | "bike" | "foot">("car");
  const [meshState, setMeshState] = useState<"starting" | "running" | "stopped">("stopped");
  const [meshPeers, setMeshPeers] = useState<NativeMeshPeer[]>([]);
  const [meshMessage, setMeshMessage] = useState("");
  const [meshBusy, setMeshBusy] = useState(false);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [myLocationShared, setMyLocationShared] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const lastLocationSync = useRef(0);

  const load = useCallback(async () => {
    const client = supabase;
    if (!client) { setError("Le service de données n'est pas configuré."); setLoading(false); return; }
    setLoading(true);
    setError("");
    const { data: authData } = await client.auth.getUser();
    const profilesRequest = (async () => {
      const allProfiles: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await client.from("discoverable_profiles")
          .select("id,username,display_name,bio,city,country_code,neighborhood_id,is_verified,avatar_path,share_location,public_latitude,public_longitude,public_location_updated_at")
          .order("id", { ascending: true }).range(from, from + 999);
        if (error) return { data: null, error };
        allProfiles.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      return { data: allProfiles, error: null };
    })();
    if (authData.user) {
      const { data: ownProfile } = await client.from("profiles").select("share_location").eq("id", authData.user.id).maybeSingle();
      setMyLocationShared(Boolean(ownProfile?.share_location));
    }
    const [shops, products, providers, alerts, mobility, solidarity, opportunities, opportunityCategories, areas, profiles, announcements, events] = await Promise.all([
      client.from("market_shops").select("id,name,description,city,neighborhood_id,location_label,public_latitude,public_longitude,created_at").eq("verification_status", "verified").eq("shop_status", "active").limit(100),
      client.from("market_products").select("id,name,description,price_xof,stock_status,created_at,shop:market_shops!inner(name,city,neighborhood_id,location_label,public_latitude,public_longitude)").eq("publication_status", "published").limit(100),
      client.from("service_providers").select("id,display_title,description,neighborhood_id,city,public_latitude,public_longitude,created_at").eq("verification_status", "verified").limit(100),
      client.from("community_alerts").select("id,title,description,city,neighborhood_id,location_label,created_at").in("status", ["open", "being_handled"]).gt("expires_at", new Date().toISOString()).limit(100),
      client.from("mobility_reports").select("id,title,description,city,neighborhood_id,location_label,created_at,public_latitude,public_longitude").in("status", ["open", "confirmed"]).gt("expires_at", new Date().toISOString()).limit(100),
      client.from("solidarity_posts").select("id,title,description,city,neighborhood_id,post_type,category,urgency,created_at").in("status", ["open", "in_progress"]).order("created_at", { ascending: false }).limit(100),
      client.from("opportunities").select("id,title,description,city,neighborhood_id,location_label,opportunity_type,category_id,work_mode,contract_type,application_deadline,created_at").eq("status", "published").eq("moderation_status", "approved").or(`application_deadline.is.null,application_deadline.gte.${new Date().toISOString().slice(0,10)}`).order("published_at", { ascending: false }).limit(100),
      client.from("opportunity_categories").select("id,name").eq("is_active", true),
      client.from("neighborhoods").select("id,name,city,country_code").eq("status", "verified").order("city").order("name"),
      profilesRequest,
      client.from("community_announcements").select("id,title,body,city,neighborhood_id,visibility,expires_at,created_at").eq("status", "published").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(100),
      client.from("community_events").select("id,title,description,venue,city,neighborhood_id,visibility,starts_at,ends_at").eq("status", "published").gt("ends_at", new Date().toISOString()).order("starts_at", { ascending: true }).limit(100)
    ]);
    if (shops.error || products.error || providers.error || alerts.error || mobility.error || solidarity.error || opportunities.error || opportunityCategories.error || areas.error || profiles.error || announcements.error || events.error) {
      setError("Certaines ressources ne sont pas accessibles. Vérifiez les droits de lecture Supabase.");
    }
    const avatarPaths = [...new Set((profiles.data || []).map((x: any) => x.avatar_path).filter(Boolean))] as string[];
    const avatarUrlByPath = new Map<string, string>();
    if (avatarPaths.length) {
      const { data: signedAvatars } = await client.storage.from("kouma-avatars").createSignedUrls(avatarPaths, 3600);
      (signedAvatars || []).forEach((item: any) => { if (item.path && item.signedUrl) avatarUrlByPath.set(item.path, item.signedUrl); });
    }
    const names = new Map((areas.data || []).map((n: any) => [n.id, n.name]));
    const categoryNames = new Map((opportunityCategories.data || []).map((category: any) => [category.id, category.name]));
    const mapped: Place[] = [
      ...(shops.data || []).map((x: any) => {
        const reference = (Number.isFinite(x.public_latitude) && Number.isFinite(x.public_longitude))
          ? { lat: x.public_latitude, lon: x.public_longitude } : approximateMemberLocation(x.city, null);
        return { id: x.id, title: x.name, detail: x.description || "Commerce de quartier vérifié", area: x.location_label || x.city || names.get(x.neighborhood_id) || "Localisation non précisée", city: x.city, neighborhoodId: x.neighborhood_id, kind: "shop" as const, createdAt: x.created_at, latitude: reference?.lat ?? null, longitude: reference?.lon ?? null, tag: x.public_latitude == null ? "Position approximative de la ville" : undefined };
      }),
      ...(products.data || []).map((x: any) => { const shop = x.shop || {}; const reference = (Number.isFinite(shop.public_latitude) && Number.isFinite(shop.public_longitude)) ? { lat: shop.public_latitude, lon: shop.public_longitude } : approximateMemberLocation(shop.city, null); return { id: x.id, title: x.name, detail: x.description || `Produit proposé par ${shop.name || "un commerce vérifié"}`, area: shop.location_label || shop.city || names.get(shop.neighborhood_id) || "Localisation non précisée", city: shop.city, neighborhoodId: shop.neighborhood_id || null, kind: "product" as const, createdAt: x.created_at, latitude: reference?.lat ?? null, longitude: reference?.lon ?? null, tag: `${x.price_xof != null ? `${new Intl.NumberFormat("fr-FR").format(x.price_xof)} F CFA` : "Prix à confirmer"} · ${x.stock_status === "available" ? "Disponible" : x.stock_status === "out_of_stock" ? "Rupture de stock" : x.stock_status || "Stock à confirmer"}${shop.public_latitude == null ? " · position ville approximative" : ""}` }; }),
      ...(providers.data || []).map((x: any) => { const reference = (Number.isFinite(x.public_latitude) && Number.isFinite(x.public_longitude)) ? { lat: x.public_latitude, lon: x.public_longitude } : approximateMemberLocation(x.city, null); return { id: x.id, title: x.display_title, detail: x.description || "Prestataire vérifié", area: names.get(x.neighborhood_id) || x.city || "Localisation non précisée", city: x.city, neighborhoodId: x.neighborhood_id, kind: "service" as const, createdAt: x.created_at, latitude: reference?.lat ?? null, longitude: reference?.lon ?? null, tag: x.public_latitude == null && reference ? "Position approximative de la ville" : undefined }; }),
      ...(alerts.data || []).map((x: any) => { const reference = approximateMemberLocation(x.city, null); return { id: x.id, title: x.title, detail: x.description || "Alerte communautaire active", area: x.location_label || x.city || names.get(x.neighborhood_id) || "Localisation non précisée", neighborhoodId: x.neighborhood_id, kind: "alert" as const, createdAt: x.created_at, latitude: reference?.lat ?? null, longitude: reference?.lon ?? null, tag: reference ? "Position approximative de la ville" : undefined }; }),
      ...(mobility.data || []).map((x: any) => { const reference = (Number.isFinite(x.public_latitude) && Number.isFinite(x.public_longitude)) ? { lat: x.public_latitude, lon: x.public_longitude } : approximateMemberLocation(x.city, null); return { id: x.id, title: x.title, detail: x.description || "Information mobilité active", area: x.location_label || x.city || names.get(x.neighborhood_id) || "Localisation non précisée", neighborhoodId: x.neighborhood_id, kind: "mobility" as const, createdAt: x.created_at, latitude: reference?.lat ?? null, longitude: reference?.lon ?? null, tag: x.public_latitude == null && reference ? "Position approximative de la ville" : undefined }; }),
      ...(solidarity.data || []).map((x: any) => { const reference = approximateMemberLocation(x.city, null); return { id: x.id, title: x.title, detail: x.description, area: names.get(x.neighborhood_id) || x.city || "Localisation non précisée", city: x.city, neighborhoodId: x.neighborhood_id, kind: "solidarity" as const, createdAt: x.created_at, latitude: reference?.lat ?? null, longitude: reference?.lon ?? null, tag: `${x.post_type === "request" ? "Demande" : "Offre"} · ${x.category} · ${x.urgency === "urgent" ? "Urgent" : x.urgency === "low" ? "Faible priorité" : "Normal"}${reference ? " · position ville approximative" : ""}` }; }),
      ...(opportunities.data || []).map((x: any) => { const reference = approximateMemberLocation(x.city, null); return { id: x.id, title: x.title, detail: x.description, area: x.location_label || names.get(x.neighborhood_id) || x.city || "Localisation non précisée", city: x.city, neighborhoodId: x.neighborhood_id, kind: "opportunity" as const, createdAt: x.created_at, latitude: reference?.lat ?? null, longitude: reference?.lon ?? null, tag: `${categoryNames.get(x.category_id) || "Opportunité"} · ${x.opportunity_type} · ${x.work_mode}${x.contract_type ? ` · ${x.contract_type}` : ""}${x.application_deadline ? ` · limite ${new Date(`${x.application_deadline}T00:00:00`).toLocaleDateString("fr-FR")}` : ""}${reference ? " · position ville approximative" : ""}` }; }),
      ...(profiles.data || []).map((x: any) => {
        const freshSharedGps = Boolean(x.share_location && Number.isFinite(x.public_latitude) && Number.isFinite(x.public_longitude)
          && x.public_location_updated_at && new Date(x.public_location_updated_at).getTime() >= Date.now() - 15 * 60 * 1000);
        const reference = freshSharedGps ? { lat: x.public_latitude, lon: x.public_longitude } : approximateMemberLocation(x.city, x.country_code);
        return { id: x.id, title: x.display_name || x.username || "Koumayeur",
          detail: x.bio || (x.username ? `@${x.username}` : "Membre de la communauté KOUMA"),
          area: [x.city, x.country_code].filter(Boolean).join(" · ") || "Afrique", city: x.city, neighborhoodId: x.neighborhood_id,
          kind: "member" as const, createdAt: x.public_location_updated_at,
          avatarUrl: x.avatar_path ? avatarUrlByPath.get(x.avatar_path) || null : null,
          latitude: reference?.lat ?? null, longitude: reference?.lon ?? null,
          tag: freshSharedGps ? "Position GPS partagée volontairement" : reference ? "Position approximative · GPS privé" : "Ville à localiser" };
      }),
      ...(announcements.data || []).map((x: any) => { const reference = approximateMemberLocation(x.city, null); return { id: x.id, title: x.title, detail: x.body, area: names.get(x.neighborhood_id) || x.city || "Localisation non précisée", city: x.city, neighborhoodId: x.neighborhood_id, kind: "announcement" as const, createdAt: x.created_at, latitude: reference?.lat ?? null, longitude: reference?.lon ?? null, tag: `Annonce communautaire · expire le ${new Date(x.expires_at).toLocaleDateString("fr-FR")}${reference ? " · position ville approximative" : ""}` }; }),
      ...(events.data || []).map((x: any) => { const reference = approximateMemberLocation(x.city, null); return { id: x.id, title: x.title, detail: `${x.description} · Lieu : ${x.venue}`, area: names.get(x.neighborhood_id) || x.city || "Localisation non précisée", neighborhoodId: x.neighborhood_id, kind: "event" as const, createdAt: x.starts_at, latitude: reference?.lat ?? null, longitude: reference?.lon ?? null, tag: `Événement · ${new Date(x.starts_at).toLocaleString("fr-FR")}${reference ? " · position ville approximative" : ""}` }; })
    ];
    mapped.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    setPlaces(mapped);
    setNeighborhoods(areas.data || []);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const client = supabase;
    if (!myLocationShared || !client || !navigator.geolocation) return;
    let active = true;
    const syncPosition = async (position: GeolocationPosition) => {
      if (!active || Date.now() - lastLocationSync.current < 60_000) return;
      lastLocationSync.current = Date.now();
      const { data: authData } = await client.auth.getUser();
      if (!active || !authData.user) return;
      await client.from("profiles").update({
        public_latitude: Number(position.coords.latitude.toFixed(3)),
        public_longitude: Number(position.coords.longitude.toFixed(3)),
        public_location_updated_at: new Date().toISOString()
      }).eq("id", authData.user.id);
    };
    const watchId = navigator.geolocation.watchPosition(position => { void syncPosition(position); }, () => undefined, {
      enableHighAccuracy: false, maximumAge: 60_000, timeout: 15_000
    });
    const refreshId = setInterval(() => {
      navigator.geolocation.getCurrentPosition(position => { void syncPosition(position); }, () => undefined, {
        enableHighAccuracy: false, maximumAge: 60_000, timeout: 15_000
      });
    }, 180_000);
    return () => {
      active = false;
      navigator.geolocation.clearWatch(watchId);
      clearInterval(refreshId);
    };
  }, [myLocationShared]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { void load(); }, 350);
    };
    const channel = client.channel("around-you-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "market_shops" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_products" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "service_providers" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_alerts" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "mobility_reports" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "solidarity_posts" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "opportunities" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "opportunity_categories" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "neighborhoods" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_announcements" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_events" }, scheduleRefresh)
      .subscribe();
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      void client.removeChannel(channel);
    };
  }, [load]);

  useEffect(() => {
    const unsubscribePeer = onNativeMeshPeer(peer => {
      setMeshPeers(current => {
        const existing = current.filter(item => item.nonce !== peer.nonce);
        return [...existing, peer].slice(-30);
      });
    });
    const unsubscribeError = onNativeMeshError(message => setMeshMessage(message));
    void getNativeMeshDiscoveryState().then(setMeshState).catch(() => undefined);
    return () => { unsubscribePeer(); unsubscribeError(); };
  }, []);

  async function toggleMesh() {
    if (meshBusy) return;
    setMeshBusy(true);
    setMeshMessage("");
    try {
      const nextState = meshState === "running" ? await stopNativeMeshDiscovery() : await startNativeMeshDiscovery();
      setMeshState(nextState);
      setMeshMessage(nextState === "running" ? "Recherche des appareils KOUMA à proximité activée." : "Recherche Mesh arrêtée.");
      if (nextState === "stopped") setMeshPeers([]);
    } catch (err) {
      setMeshMessage(err instanceof Error ? err.message : "Service Mesh indisponible.");
    } finally {
      setMeshBusy(false);
    }
  }

  const visible = useMemo(() => {
    const selectedCity = (profileCity || "Bouaké").trim().toLocaleLowerCase("fr").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "");
    const filtered = places.filter(p => (filter === "all" || p.kind === filter) && (!neighborhoodId || p.neighborhoodId === neighborhoodId || (!p.neighborhoodId && (p.city || "").trim().toLocaleLowerCase("fr").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "") === selectedCity)));
    if (!gps) return filtered;
    return filtered.sort((a, b) => {
      const da = distanceKm(gps, a);
      const db = distanceKm(gps, b);
      if (da === null && db === null) return 0;
      if (da === null) return 1;
      if (db === null) return -1;
      return da - db;
    });
  }, [places, filter, neighborhoodId, profileCity, gps]);

  function clearLocation() {
    setGps(null);
    setGpsMessage("Position locale effacée de cette session.");
    setSelectedPlaceId(null);
  }

  async function togglePublicLocation() {
    if (locationBusy || !supabase) return;
    setLocationBusy(true);
    setGpsMessage("");
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user) throw new Error("Connectez-vous pour partager votre position.");
      if (myLocationShared) {
        const { error: updateError } = await supabase.from("profiles").update({
          share_location: false,
          public_latitude: null,
          public_longitude: null,
          public_location_updated_at: null
        }).eq("id", authData.user.id);
        if (updateError) throw updateError;
        setMyLocationShared(false);
        setGpsMessage("Votre position n'est plus partagée sur la carte.");
        await load();
        return;
      }
      if (!navigator.geolocation) throw new Error("La géolocalisation n'est pas disponible sur cet appareil.");
      const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }));
      const { error: updateError } = await supabase.from("profiles").update({
        share_location: true,
        public_latitude: Number(position.coords.latitude.toFixed(3)),
        public_longitude: Number(position.coords.longitude.toFixed(3)),
        public_location_updated_at: new Date().toISOString()
      }).eq("id", authData.user.id);
      if (updateError) throw updateError;
      setMyLocationShared(true);
      setGps({ lat: position.coords.latitude, lon: position.coords.longitude });
      setGpsMessage("Votre position GPS est maintenant visible par les membres KOUMA connectés qui consultent la carte.");
      await load();
    } catch (err) {
      const geoError = err as GeolocationPositionError;
      setGpsMessage(geoError?.code === 1 ? "Autorisation GPS refusée. Autorisez la localisation dans votre navigateur." : err instanceof Error ? err.message : "Impossible d'enregistrer votre position.");
    } finally {
      setLocationBusy(false);
    }
  }

  function locate() {
    setGpsMessage("");
    if (!navigator.geolocation) { setGpsMessage("La géolocalisation n'est pas disponible sur cet appareil."); return; }
    navigator.geolocation.getCurrentPosition(
      position => {
        setGps({ lat: position.coords.latitude, lon: position.coords.longitude });
        setGpsMessage("Position obtenue. Elle reste uniquement dans cette session et n'est pas publiée.");
      },
      error => setGpsMessage(error.code === 1 ? "Autorisation refusée. Activez la localisation dans votre navigateur si vous souhaitez l'utiliser." : "Position indisponible. Vérifiez le GPS et réessayez."),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }

  const memberLocations = places.filter(place => place.kind === "member" && Number.isFinite(place.latitude) && Number.isFinite(place.longitude));
  const memberGpsLocations = memberLocations.filter(place => place.tag === "Position GPS partagée volontairement");
  const geolocatedPlaces = places.filter(place => Number.isFinite(place.latitude) && Number.isFinite(place.longitude));
  const mapCoordinates = [...geolocatedPlaces, ...(gps ? [{ latitude: gps.lat, longitude: gps.lon }] : [])];
  const minLat = mapCoordinates.length ? Math.min(...mapCoordinates.map(p => p.latitude as number)) : 7.59;
  const maxLat = mapCoordinates.length ? Math.max(...mapCoordinates.map(p => p.latitude as number)) : 7.79;
  const minLon = mapCoordinates.length ? Math.min(...mapCoordinates.map(p => p.longitude as number)) : -5.13;
  const maxLon = mapCoordinates.length ? Math.max(...mapCoordinates.map(p => p.longitude as number)) : -4.93;
  const center = { lat: (minLat + maxLat) / 2, lon: (minLon + maxLon) / 2 };
  const span = Math.max(maxLat - minLat, maxLon - minLon);
  const padding = Math.max(0.025, span * 0.12);
  const north = Math.min(84, maxLat + padding);
  const south = Math.max(-84, minLat - padding);
  const west = minLon - padding;
  const east = maxLon + padding;
  const bbox = [west, south, east, north].join("%2C");
  const mapUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik`;
  const zoom = span > 20 ? 3 : span > 8 ? 4 : span > 3 ? 5 : span > 1 ? 7 : span > 0.3 ? 9 : span > 0.1 ? 11 : 13;
  const mapLink = `https://www.openstreetmap.org/#map=${zoom}/${center.lat}/${center.lon}`;
  const mapPlaces = visible.filter(place => place.kind !== "member" && Number.isFinite(place.latitude) && Number.isFinite(place.longitude)
    && (place.latitude as number) >= south && (place.latitude as number) <= north
    && (place.longitude as number) >= west && (place.longitude as number) <= east);
  const selectedPlace = visible.find(place => place.id === selectedPlaceId) || null;
  const mercatorY = (latitude: number) => Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360));
  const markerPosition = (place: Place) => ({
    left: `${(((place.longitude as number) - west) / (east - west)) * 100}%`,
    top: `${((mercatorY(north) - mercatorY(place.latitude as number)) / (mercatorY(north) - mercatorY(south))) * 100}%`
  });
  const routeLink = (place: Place) => gps && Number.isFinite(place.latitude) && Number.isFinite(place.longitude)
    ? `https://www.openstreetmap.org/directions?engine=${routeMode === "car" ? "fossgis_osrm_car" : routeMode === "bike" ? "fossgis_osrm_bike" : "fossgis_osrm_foot"}&route=${encodeURIComponent(`${gps.lat},${gps.lon};${place.latitude},${place.longitude}`)}`
    : null;

  if (compact) {
    const count = (kind: string) => places.filter(place => place.kind === kind).length;
    return (
      <section className="around-compact" aria-label="Autour de vous">
        <div className="around-compact-heading">
          <h2><MapPin size={18} /> Autour de vous</h2>
          <a href="#autour-de-vous">Voir carte <ExternalLink size={12} /></a>
        </div>
        <div className="around-compact-map" aria-label="Carte des communautés KOUMA en Afrique">
          <iframe title="Carte OpenStreetMap des communautés KOUMA en Afrique" src={mapUrl} loading="lazy" />
          {[...mapPlaces, ...memberLocations].map((place, index) => {
            const Icon = kinds.find(kind => kind.id === place.kind)?.icon || Activity;
            return <button key={place.kind + place.id} type="button" className={`kouma-map-pin pin-${place.kind} ${place.kind === "member" ? "kouma-member-gps-bubble" : ""}`} style={{ ...markerPosition(place), marginLeft: place.kind === "member" ? `${((index % 5) - 2) * 11}px` : undefined, marginTop: place.kind === "member" ? `${(Math.floor(index / 5) % 3 - 1) * 11}px` : undefined }} title={gps && distanceKm(gps, place) !== null ? `${place.title} · ${distanceLabel(place, distanceKm(gps, place)!)}` : `${place.title} · ${place.tag || "Position de ville"}`} aria-label={`Afficher ${place.title}`} onClick={() => document.getElementById("autour-de-vous")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              {place.kind === "member" && place.avatarUrl ? <img src={place.avatarUrl} alt="" /> : <Icon size={14} />}
            </button>;
          })}
          <span>KOUMA · AFRIQUE</span>
          <a className="around-compact-open" href={mapLink} target="_blank" rel="noreferrer">Ouvrir la carte</a>
        </div>
        <div className="around-compact-stats">
          <span><i className="stat-blue" />Commerces <b>{count("shop")}</b></span>
          <span><i className="stat-green" />Services <b>{count("service")}</b></span>
          <span><i className="stat-red" />Événements <b>{count("event")}</b></span>
          <span><i className="stat-orange" />Annonces <b>{count("announcement")}</b></span>
          <span><i className="stat-blue" />Mesh <b>{meshPeers.length}</b></span>
        </div>
      </section>
    );
  }

  return (
    <section id="autour-de-vous" style={{ ...panel, margin: "22px 0", scrollMarginTop: 90 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <span style={{ color: "#d97706", fontSize: 11, fontWeight: 800, letterSpacing: 1.2 }}>DÉCOUVERTE GÉOGRAPHIQUE</span>
          <h2 style={{ color: "#172033", fontSize: 24, margin: "6px 0" }}>Autour de vous</h2>
        </div>
        <button style={button} onClick={() => void load()} disabled={loading}><RefreshCw size={16} /> Actualiser</button>
      </div>

      <div style={{ display: "flex", gap: 9, flexWrap: "wrap", margin: "16px 0" }}>
        <button style={{ ...button, background: gps ? "#e8f1fb" : "#1a4d8f", color: gps ? "#1a4d8f" : "#fff", borderColor: "#1a4d8f" }} onClick={locate}><Navigation size={16} /> {gps ? "Actualiser ma position" : "Me localiser"}</button>
        {gps && <button type="button" style={button} onClick={clearLocation}>Effacer ma position</button>}
        <a href={mapLink} target="_blank" rel="noreferrer" style={{ ...button, textDecoration: "none" }}>Ouvrir la carte <ExternalLink size={15} /></a>
      </div>
      {gpsMessage && <p role="status" style={{ ...muted, margin: "0 0 12px" }}>{gpsMessage}</p>}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: 13, marginBottom: 14, border: "1px solid #dbe3ed", borderRadius: 10, background: "#f8fafc" }}>
        <div><strong style={{ color: "#172033", fontSize: 13 }}>Votre présence sur la carte africaine</strong><p style={{ ...muted, margin: "4px 0 0" }}>Votre position GPS n'est publiée que si vous l'activez. Vous pouvez arrêter le partage à tout moment.</p></div>
        <button type="button" style={{ ...button, background: myLocationShared ? "#fff7ed" : "#1a4d8f", color: myLocationShared ? "#9a3412" : "#fff", borderColor: myLocationShared ? "#fed7aa" : "#1a4d8f" }} onClick={() => void togglePublicLocation()} disabled={locationBusy}>{locationBusy ? "Mise à jour…" : myLocationShared ? "Arrêter le partage GPS" : "Partager ma position GPS"}</button>
      </div>

      <div style={{ margin: "0 0 16px", padding: 14, border: "1px solid #dbe3ed", borderRadius: 10, background: "#f8fafc" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div><strong style={{ color: "#172033", fontSize: 14 }}>Mesh de proximité</strong><p style={{ ...muted, margin: "4px 0 0" }}>Détecter les appareils KOUMA proches par Bluetooth, sans publier votre identité.</p></div>
          <button type="button" style={{ ...button, background: meshState === "running" ? "#fff7ed" : "#1a4d8f", color: meshState === "running" ? "#9a3412" : "#fff", borderColor: meshState === "running" ? "#fed7aa" : "#1a4d8f" }} onClick={() => void toggleMesh()} disabled={meshBusy}>{meshBusy ? "Connexion…" : meshState === "running" ? "Arrêter la recherche" : "Activer Mesh"}</button>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}><span style={{ ...muted, background: "#eaf0f7", padding: "5px 9px", borderRadius: 20 }}>État : {meshState === "running" ? "Recherche active" : meshState === "starting" ? "Démarrage" : "Arrêté"}</span><span style={{ ...muted, background: "#eaf0f7", padding: "5px 9px", borderRadius: 20 }}>{meshPeers.length} appareil(s) détecté(s)</span></div>
        {meshMessage && <p role="status" style={{ ...muted, margin: "8px 0 0" }}>{meshMessage}</p>}
        {meshPeers.length > 0 && <p style={{ ...muted, margin: "8px 0 0" }}>Signal Bluetooth des appareils proches : {meshPeers.map(peer => `${peer.rssi} dBm`).join(" · ")}. La détection ne signifie pas encore qu’un échange de messages est disponible.</p>}
      </div>
      {gps && <div style={{ margin: "0 0 12px" }}><p style={{ ...muted, margin: "0 0 8px" }}>Choisissez votre mode de déplacement. Votre position sera transmise à OpenStreetMap uniquement à l’ouverture de l’itinéraire ; KOUMA ne l’enregistre pas.</p><label style={{ display: "inline-grid", gap: 5, color: "#344054", fontSize: 12, fontWeight: 700 }}>Mode de déplacement<select value={routeMode} onChange={e => setRouteMode(e.target.value as "car" | "bike" | "foot")} style={{ minHeight: 38, padding: "7px 10px", border: "1px solid #d5deea", borderRadius: 8, background: "#fff", color: "#1a4d8f" }}><option value="car">En voiture</option><option value="bike">À vélo</option><option value="foot">À pied</option></select></label></div>}

      <div className="kouma-live-map">
        <iframe title="Carte OpenStreetMap des membres KOUMA en Afrique" src={mapUrl} loading="lazy" />
        <div className="kouma-map-label"><MapPin size={14} /> KOUMAYEURS · AFRIQUE</div>
        {[...mapPlaces, ...memberLocations].map((place, index) => {
          const Icon = kinds.find(kind => kind.id === place.kind)?.icon || Activity;
          return <button key={place.kind + place.id} type="button" className={`kouma-map-pin pin-${place.kind} ${place.kind === "member" ? "kouma-member-gps-bubble" : ""} ${selectedPlaceId === place.id ? "is-selected" : ""}`} style={{ ...markerPosition(place), marginLeft: place.kind === "member" ? `${((index % 5) - 2) * 15}px` : undefined, marginTop: place.kind === "member" ? `${(Math.floor(index / 5) % 3 - 1) * 15}px` : undefined }} onClick={() => setSelectedPlaceId(selectedPlaceId === place.id ? null : place.id)} aria-label={`Afficher ${place.title}`} title={gps && distanceKm(gps, place) !== null ? `${place.title} · ${distanceLabel(place, distanceKm(gps, place)!)}` : `${place.title} · ${place.tag || "Position de ville"}`}>{place.kind === "member" && place.avatarUrl ? <img src={place.avatarUrl} alt="" /> : <Icon size={15} />}</button>;
        })}
        {selectedPlace && <div className="kouma-map-popup"><button type="button" aria-label="Fermer" onClick={() => setSelectedPlaceId(null)}>×</button><strong>{selectedPlace.title}</strong><span>{selectedPlace.detail}</span><small><MapPin size={12} /> {selectedPlace.area}</small>{selectedPlace.tag && <small>{selectedPlace.tag}</small>}{gps && distanceKm(gps, selectedPlace) !== null && <small style={{ color: "#1a4d8f", fontWeight: 800 }}>{distanceLabel(selectedPlace, distanceKm(gps, selectedPlace)!)}</small>}</div>}
        {gps && <span className="kouma-map-you" title="Votre position" style={markerPosition({ latitude: gps.lat, longitude: gps.lon } as Place)}>Vous</span>}
        {!loading && mapPlaces.length === 0 && memberLocations.length === 0 && <div className="kouma-map-empty">Aucun Koumayeur ne partage encore sa position GPS. Les membres apparaîtront ici lorsqu’ils activeront le partage.</div>}
        <div className="kouma-map-count">{memberLocations.length} Koumayeur(s) repéré(s) · {memberGpsLocations.length} GPS partagé(s) · {mapPlaces.length} autre(s) repère(s)</div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 7, margin: "18px 0 12px" }}>
        {kinds.map(item => {
          const Icon = item.icon;
          const active = filter === item.id;
          return <button key={item.id} onClick={() => setFilter(item.id)} style={{ ...button, background: active ? "#1a4d8f" : "#fff", color: active ? "#fff" : "#334155", borderColor: active ? "#1a4d8f" : "#d5deea" }}><Icon size={15} />{item.label}</button>;
        })}
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <span style={{ ...muted, background: "#f1f5f9", padding: "5px 9px", borderRadius: 20 }}>{places.length} ressource(s) disponible(s)</span><span style={{ ...muted, background: "#eaf2fb", padding: "5px 9px", borderRadius: 20 }}>{memberLocations.length} Koumayeur(s) repéré(s) sur la carte · {memberGpsLocations.length} GPS partagé(s)</span>
        <span style={{ ...muted, background: "#f1f5f9", padding: "5px 9px", borderRadius: 20 }}>{neighborhoods.length} quartier(s) vérifié(s)</span>
      </div>

      {error && <p role="alert" style={{ color: "#b42318", fontSize: 13 }}>{error}</p>}
      {loading ? <p style={muted}>Chargement des ressources…</p> : visible.length === 0 ? (
        <div style={{ padding: 16, borderRadius: 9, background: "#f8fafc", border: "1px dashed #cbd5e1" }}>
          <strong style={{ color: "#172033", fontSize: 14 }}>Aucune ressource publiée dans cette catégorie pour le moment.</strong>
          <p style={{ ...muted, margin: "5px 0 0" }}>Les commerces et prestataires apparaîtront après vérification. Les signalements expirés sont masqués.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 10 }}>
          {visible.map(place => {
            const Icon = kinds.find(k => k.id === place.kind)?.icon || Activity;
            return <article key={place.kind + place.id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 13 }}>
              <div style={{ display: "flex", gap: 9, alignItems: "center" }}><span style={{ width: 34, height: 34, display: "grid", placeItems: "center", background: "#edf3fa", color: "#1a4d8f", borderRadius: 9 }}><Icon size={17} /></span><strong style={{ color: "#172033", fontSize: 14 }}>{place.title}</strong></div>
              {place.tag && <small style={{ display: "inline-block", marginTop: 7, padding: "4px 7px", borderRadius: 6, background: "#fff7ed", color: "#9a3412", fontWeight: 700 }}>{place.tag}</small>}
              <p style={{ ...muted, margin: "9px 0 4px" }}>{place.detail}</p>
              <small style={{ color: "#64748b", display: "flex", alignItems: "center", gap: 4 }}><MapPin size={13} />{place.area}</small>
              {gps && distanceKm(gps, place) !== null && <small style={{ color: "#1a4d8f", display: "block", marginTop: 5, fontWeight: 700 }}>{distanceLabel(place, distanceKm(gps, place)!)}</small>}
              {routeLink(place) && <a href={routeLink(place)!} target="_blank" rel="noreferrer" style={{ ...button, marginTop: 10, minHeight: 36, textDecoration: "none" }}><Route size={15} /> Calculer l’itinéraire</a>}
              {place.kind !== "opportunity" && place.kind !== "member" && place.kind !== "product" && place.kind !== "announcement" && place.kind !== "event" && <button type="button" title="Ouvrir le formulaire de signalement privé" onClick={() => { window.dispatchEvent(new CustomEvent("kouma-report-target", { detail: { targetType: place.kind === "shop" ? "market_shop" : place.kind === "service" ? "service_provider" : place.kind === "alert" ? "community_alert" : place.kind === "mobility" ? "mobility_report" : "solidarity_post", targetId: place.id } })); document.getElementById("confiance-securite")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} style={{ ...button, marginTop: 9, minHeight: 36 }}><AlertTriangle size={14} /> Signaler cet élément</button>}
              {gps && !routeLink(place) && (place.kind === "shop" || place.kind === "service" || place.kind === "mobility") && <p style={{ ...muted, margin: "8px 0 0" }}>Position publique du lieu non renseignée.</p>}
            </article>;
          })}
        </div>
      )}
      <div style={{ marginTop: 16, paddingTop: 12, borderTop: "1px solid #e2e8f0" }}>
        <strong style={{ fontSize: 13, color: "#172033" }}>Quartiers vérifiés</strong>
        <p style={{ ...muted, margin: "4px 0 9px" }}>Les quartiers validés sont affichés par ville et par pays. Les limites officielles ne sont pas encore disponibles sur la carte.</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {neighborhoods.slice(0, 60).map(n => <a key={n.id} href={"https://www.openstreetmap.org/search?query=" + encodeURIComponent([n.name, n.city, n.country_code].filter(Boolean).join(", "))} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: "#1a4d8f", textDecoration: "none", background: "#f1f5f9", borderRadius: 20, padding: "5px 9px" }}>{n.name} · {n.city}</a>)}
        </div>
      </div>
    </section>
  );
}
