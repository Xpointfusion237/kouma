import { useState } from "react";
import { Cpu, Shirt, CarFront, Flame, ExternalLink, Pause, Play } from "lucide-react";

type TrendCategory = "Technologie" | "Mode" | "Automobile";
type Trend = {
  category: TrendCategory;
  title: string;
  detail: string;
  signal: string;
  source: string;
  href: string;
  image: string;
  imageAlt: string;
};

const trends: Trend[] = [
  { category: "Technologie", title: "Samsung Galaxy A07", detail: "Smartphone 4G d'entrée de gamme, présent parmi les modèles mis en avant sur le marché ivoirien.", signal: "Repéré dans les offres populaires", source: "Jumia Côte d’Ivoire", href: "https://www.jumia.ci/smartphones/", image: "https://media-cdn.bnn.in.th/522198/samsung-smartphone-galaxy-a07-4128-gb-black-01-square_medium.jpg", imageAlt: "Samsung Galaxy A07 vu de face et de dos" },
  { category: "Technologie", title: "Xiaomi Redmi A7", detail: "La gamme Redmi A figure parmi les références visibles dans le classement des téléphones les plus demandés.", signal: "Sélection du marché", source: "Jumia Côte d’Ivoire", href: "https://www.jumia.ci/smartphones/", image: "https://i02.appmifile.com/651_operator_sg/07/04/2026/6aa38aa548e64f4a58fde08a44f604ef.png", imageAlt: "Xiaomi Redmi A7 en plusieurs coloris, vues avant et arrière" },
  { category: "Technologie", title: "Tecno, Apple et Samsung", detail: "Parts de visites par marque en Côte d’Ivoire : Tecno 26,09 %, Apple 24,47 %, Samsung 22,86 % en novembre 2026. Ce sont des parts d’usage web mesurées, pas des ventes.", signal: "StatCounter · nov. 2026", source: "StatCounter", href: "https://gs.statcounter.com/vendor-market-share/mobile/cote-d%27ivoire", image: "https://sportal365images.com/process/smp-images-production/pulse.com.gh/07022025/c154180c-4a41-4930-825b-2728a8b27a45.jpg?operations=crop%280%3A0%3A1787%3A1005%29%2Cfit%281200%3A675%29", imageAlt: "Téléphones Apple, Samsung et Tecno présentés côte à côte" },
  { category: "Mode", title: "Pagne revisité", detail: "Les créations qui associent tissus traditionnels et coupes contemporaines sont mises en lumière par la scène ivoirienne.", signal: "Tendance créative ivoirienne", source: "Ministère de la Culture", href: "https://culture.gouv.ci/actualite/la-ministre-francoise-remarck-salue-le-defile-final-de-la-3-fashion-week-entre-tradition-et-modernite-653", image: "https://images.squarespace-cdn.com/content/v1/5534a426e4b0ed810ce8f891/1702557815521-6G9Y9YG6MVR7R83N9QTQ/DSCF0403.png", imageAlt: "Tenue contemporaine en tissu imprimé africain" },
  { category: "Mode", title: "Streetwear et tenues décontractées", detail: "Jumia VendorHub identifie le streetwear et les tenues décontractées parmi les segments porteurs de la mode en ligne ivoirienne.", signal: "Tendance e-commerce 2026", source: "Jumia VendorHub CI", href: "https://vendorhub.jumia.ci/fr/les-produits-les-plus-vendus-en-ligne-en-cote-divoire-en-le-guide-pour-un-business-rentable/", image: "https://isakinparis.com/cdn/shop/articles/XulyBet_Isakin_couv_blog_1200x1200.jpg?v=1663164390", imageAlt: "Ensemble streetwear aux motifs africains" },
  { category: "Mode", title: "Accessoires en matières naturelles", detail: "Sacs en raphia, ceintures larges et lunettes oversize sont signalés dans les tendances accessoires locales.", signal: "À découvrir", source: "Jumia CI Blog", href: "https://www.jumia.ci/blog/guide-sacs-accessoires-cote-ivoire-prix-marques-tendances/", image: "https://image.api.sportal365.com/process/smp-images-production/pulse.ci/05092024/5a870419-6fc5-4b8e-beca-386c9bb38ae9?operations=autocrop%28700%3A467%29", imageAlt: "Style urbain aux couleurs vives" },
  { category: "Automobile", title: "Progression du commerce automobile", detail: "L’indice officiel du chiffre d’affaires des automobiles et motocycles progresse de 4,7 % sur un an en septembre 2026 et de 12,7 % sur les neuf premiers mois.", signal: "ANStat · sept. 2026", source: "ANStat · ICA Commerce", href: "https://www.anstat.ci/assets/publications/files/File_val_indicateur_20261120183629_4c733d350af2716e.pdf", image: "https://cdn.vroomsupport.be/media/ca49b6d3-153b-11f0-80c1-3e2cf1d1837b.webp", imageAlt: "SUV moderne stationné devant un bâtiment" },
  { category: "Automobile", title: "Véhicules automobiles", detail: "Dans le détail de l’indice ANStat, le chiffre d’affaires du groupe véhicules automobiles augmente de 5,5 % en septembre 2026 sur un an.", signal: "ANStat · sept. 2026", source: "ANStat · ICA Commerce", href: "https://www.anstat.ci/assets/publications/files/File_val_indicateur_20261120183629_4c733d350af2716e.pdf", image: "https://d21buns5ku92am.cloudfront.net/70142/images/584876-KGM-Actyon-4325-ce889d-large-1743654323.jpg", imageAlt: "SUV blanc devant une architecture contemporaine" },
  { category: "Automobile", title: "Voitures d’occasion", detail: "Citadines, berlines, SUV et utilitaires répondent à des usages et budgets différents en Côte d’Ivoire.", signal: "Tendances du marché local", source: "AutoMag CI", href: "https://automag.ci/2026/08/26/marche-des-voitures-doccasion-en-cote-divoire-les-tendances-2026/", image: "https://cdn.vroomsupport.be/media/ca49b6d3-153b-11f0-80c1-3e2cf1d1837b.webp", imageAlt: "SUV moderne, illustration du marché automobile" }
];

const categories: { name: TrendCategory; icon: typeof Cpu }[] = [
  { name: "Technologie", icon: Cpu },
  { name: "Mode", icon: Shirt },
  { name: "Automobile", icon: CarFront }
];

export default function TrendingNow() {
  const [category, setCategory] = useState<TrendCategory>("Technologie");
  const [paused, setPaused] = useState(false);
  const visible = trends.filter(item => item.category === category);
  const Icon = categories.find(item => item.name === category)?.icon || Cpu;

  return (
    <section className="trending-section kouma-trends-home" aria-label="Tendances du moment">
      <div className="trending-heading">
        <div className="trending-title">
          <span className="trending-flame"><Flame size={19} /></span>
          <div><span className="trending-eyebrow">DÉCOUVERTES ET ACTUALITÉS</span><h2>Tendances du moment</h2></div>
        </div>
        <span className="trending-update">Sources consultées · 14 déc. 2026</span>
      </div>
      <div className="trending-controls">
      <label className="trending-category-select">
        <span>Explorer une catégorie</span>
        <select value={category} onChange={event => setCategory(event.target.value as TrendCategory)} aria-label="Choisir une catégorie de tendances">
          {categories.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
        </select>
      </label>
      <button type="button" className="trending-motion-toggle" onClick={() => setPaused(value => !value)} aria-pressed={paused} aria-label={paused ? "Reprendre le défilement des tendances" : "Mettre en pause le défilement des tendances"}>
        {paused ? <Play size={14} /> : <Pause size={14} />}
        {paused ? "Reprendre" : "Pause"}
      </button>
      </div>
      <div className="trending-viewport">
        <div className={`trending-track${paused ? " is-paused" : ""}`} key={category}>
          {[...visible, ...visible].map((item, index) => (
            <article className="trending-card kouma-trend-card" key={item.title + index} aria-hidden={index >= visible.length}>
              <img className="trending-card-image" src={item.image} alt={item.imageAlt} loading="lazy" />
              <div className="trending-card-top"><span className="trending-card-icon"><Icon size={23} /></span><span className="trending-signal">{item.signal}</span></div>
              <h3>{item.title}</h3>
              <p>{item.detail}</p>
              <a href={item.href} target="_blank" rel="noreferrer" tabIndex={index >= visible.length ? -1 : 0}>{item.source}<ExternalLink size={13} /></a>
            </article>
          ))}
        </div>
      </div>
      <p className="trending-disclaimer">Sélection éditoriale issue de sources publiques. Les périodes de référence varient selon les sources ; consultez chaque source pour sa date exacte. Ce ne sont pas des statistiques de ventes KOUMA ni des annonces de vendeurs locaux.</p>
    </section>
  );
}
