import { useState } from "react";
import { ArrowUpRight, Cpu, Shirt, CarFront, Flame, ExternalLink } from "lucide-react";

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
  { category: "Technologie", title: "Smartphones 4G et grande autonomie", detail: "Les fiches produits locales mettent en avant la 4G, la mémoire et les batteries de grande capacité.", signal: "À surveiller", source: "Jumia Côte d’Ivoire", href: "https://www.jumia.ci/telephones-smartphones/" },
  { category: "Mode", title: "Pagne revisité", detail: "Les créations qui associent tissus traditionnels et coupes contemporaines sont mises en lumière par la scène ivoirienne.", signal: "Tendance créative ivoirienne", source: "Ministère de la Culture", href: "https://culture.gouv.ci/actualite/la-ministre-francoise-remarck-salue-le-defile-final-de-la-3-fashion-week-entre-tradition-et-modernite-653" },
  { category: "Mode", title: "Couleurs franches et tenues coordonnées", detail: "Les couleurs vives, les ensembles urbains et les accessoires africains ressortent dans les sélections mode 2026.", signal: "Repère mode 2026", source: "KIVEND", href: "https://kivend.vizupci.com/blog/2" },
  { category: "Mode", title: "Accessoires en matières naturelles", detail: "Sacs en raphia, ceintures larges et lunettes oversize sont signalés dans les tendances accessoires locales.", signal: "À découvrir", source: "Jumia CI Blog", href: "https://www.jumia.ci/blog/guide-sacs-accessoires-cote-ivoire-prix-marques-tendances/" },
  { category: "Automobile", title: "Suzuki et Toyota", detail: "Les deux marques figurent en tête des ventes du réseau CFAO Mobility au premier semestre 2026.", signal: "Données de marché S1 2026", source: "BRVM · CFAO Mobility", href: "https://www.brvm.org/sites/default/files/20261030_-_rapport_dactivites_-_1er_semestre_2026_-_cfao_motors_ci.pdf" },
  { category: "Automobile", title: "SUV et 4×4", detail: "Le segment des 4×4 progresse sur le marché ivoirien du neuf au premier semestre 2026.", signal: "Marché ivoirien S1 2026", source: "BRVM · Tractafric Motors", href: "https://www.brvm.org/sites/default/files/20261029_-_rapport_dactivites_-_1er_semestre_2026_-_tractafric_motors_ci.pdf" },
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
        <span className="trending-update">Repères du marché ivoirien · Déc. 2026</span>
      </div>
      <div className="trending-categories" role="group" aria-label="Catégories de tendances">
        {categories.map(item => {
          const CategoryIcon = item.icon;
          return <button key={item.name} type="button" className={category === item.name ? "trending-category active" : "trending-category"} aria-pressed={category === item.name} onClick={() => setCategory(item.name)}><CategoryIcon size={14} />{item.name}</button>;
        })}
      </div>
      <div className="trending-viewport">
        <div className="trending-track" key={category}>
          {[...visible, ...visible].map((item, index) => (
            <article className="trending-card" key={item.title + index}>
              <div className="trending-card-top"><span className="trending-card-icon"><Icon size={23} /></span><span className="trending-signal">{item.signal}</span></div>
              <h3>{item.title}</h3>
              <p>{item.detail}</p>
              <a href={item.href} target="_blank" rel="noreferrer">{item.source}<ExternalLink size={13} /></a>
            </article>
          ))}
        </div>
      </div>
      <p className="trending-disclaimer">Sélection éditoriale issue de sources publiques. Ce ne sont pas des statistiques de ventes KOUMA ni des annonces de vendeurs locaux.</p>
    </section>
  );
}
