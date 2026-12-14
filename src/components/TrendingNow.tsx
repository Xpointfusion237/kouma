import { useState } from "react";
import { Cpu, Shirt, CarFront, Flame, ExternalLink } from "lucide-react";

type TrendCategory = "Technologie" | "Mode" | "Automobile";
type Trend = {
  category: TrendCategory;
  title: string;
  detail: string;
  signal: string;
  source: string;
  href: string;
};

const trends: Trend[] = [
  { category: "Technologie", title: "Samsung Galaxy A07", detail: "Smartphone 4G d'entrée de gamme, présent parmi les modèles mis en avant sur le marché ivoirien.", signal: "Repéré dans les offres populaires", source: "Jumia Côte d’Ivoire", href: "https://www.jumia.ci/smartphones/" },
  { category: "Technologie", title: "Xiaomi Redmi A7", detail: "La gamme Redmi A figure parmi les références visibles dans le classement des téléphones les plus demandés.", signal: "Sélection du marché", source: "Jumia Côte d’Ivoire", href: "https://www.jumia.ci/smartphones/" },
  { category: "Technologie", title: "Tecno, Apple et Samsung", detail: "Parts de visites par marque en Côte d’Ivoire : Tecno 26,09 %, Apple 24,47 %, Samsung 22,86 % en novembre 2026. Ce sont des parts d’usage web mesurées, pas des ventes.", signal: "StatCounter · nov. 2026", source: "StatCounter", href: "https://gs.statcounter.com/vendor-market-share/mobile/cote-d%27ivoire" },
  { category: "Mode", title: "Pagne revisité", detail: "Les créations qui associent tissus traditionnels et coupes contemporaines sont mises en lumière par la scène ivoirienne.", signal: "Tendance créative ivoirienne", source: "Ministère de la Culture", href: "https://culture.gouv.ci/actualite/la-ministre-francoise-remarck-salue-le-defile-final-de-la-3-fashion-week-entre-tradition-et-modernite-653" },
  { category: "Mode", title: "Streetwear et tenues décontractées", detail: "Jumia VendorHub identifie le streetwear et les tenues décontractées parmi les segments porteurs de la mode en ligne ivoirienne.", signal: "Tendance e-commerce 2026", source: "Jumia VendorHub CI", href: "https://vendorhub.jumia.ci/fr/les-produits-les-plus-vendus-en-ligne-en-cote-divoire-en-le-guide-pour-un-business-rentable/" },
  { category: "Mode", title: "Accessoires en matières naturelles", detail: "Sacs en raphia, ceintures larges et lunettes oversize sont signalés dans les tendances accessoires locales.", signal: "À découvrir", source: "Jumia CI Blog", href: "https://www.jumia.ci/blog/guide-sacs-accessoires-cote-ivoire-prix-marques-tendances/" },
  { category: "Automobile", title: "Progression du commerce automobile", detail: "L’indice officiel du chiffre d’affaires des automobiles et motocycles progresse de 4,7 % sur un an en septembre 2026 et de 12,7 % sur les neuf premiers mois.", signal: "ANStat · sept. 2026", source: "ANStat · ICA Commerce", href: "https://www.anstat.ci/assets/publications/files/File_val_indicateur_20261120183629_4c733d350af2716e.pdf" },
  { category: "Automobile", title: "Véhicules automobiles", detail: "Dans le détail de l’indice ANStat, le chiffre d’affaires du groupe véhicules automobiles augmente de 5,5 % en septembre 2026 sur un an.", signal: "ANStat · sept. 2026", source: "ANStat · ICA Commerce", href: "https://www.anstat.ci/assets/publications/files/File_val_indicateur_20261120183629_4c733d350af2716e.pdf" },
  { category: "Automobile", title: "Voitures d’occasion", detail: "Citadines, berlines, SUV et utilitaires répondent à des usages et budgets différents en Côte d’Ivoire.", signal: "Tendances du marché local", source: "AutoMag CI", href: "https://automag.ci/2026/08/26/marche-des-voitures-doccasion-en-cote-divoire-les-tendances-2026/" }
];

const categories: { name: TrendCategory; icon: typeof Cpu }[] = [
  { name: "Technologie", icon: Cpu },
  { name: "Mode", icon: Shirt },
  { name: "Automobile", icon: CarFront }
];

export default function TrendingNow() {
  const [category, setCategory] = useState<TrendCategory>("Technologie");
  const visible = trends.filter(item => item.category === category);
  const Icon = categories.find(item => item.name === category)?.icon || Cpu;

  return (
    <section className="trending-section" aria-label="Tendances du moment">
      <div className="trending-heading">
        <div className="trending-title">
          <span className="trending-flame"><Flame size={19} /></span>
          <div><span className="trending-eyebrow">DÉCOUVERTES ET ACTUALITÉS</span><h2>Tendances du moment</h2></div>
        </div>
        <span className="trending-update">Sources consultées · 14 déc. 2026</span>
      </div>
      <label className="trending-category-select">
        <span>Explorer une catégorie</span>
        <select value={category} onChange={event => setCategory(event.target.value as TrendCategory)} aria-label="Choisir une catégorie de tendances">
          {categories.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
        </select>
      </label>
      <div className="trending-viewport">
        <div className="trending-track" key={category}>
          {[...visible, ...visible].map((item, index) => (
            <article className="trending-card" key={item.title + index} aria-hidden={index >= visible.length}>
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
