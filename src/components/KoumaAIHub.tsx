import { Activity, ArrowRight, BriefcaseBusiness, Compass, Lightbulb, MapPin, MessageCircle, ShoppingBag, WifiOff } from "lucide-react";

const useCases = [
  { icon: Compass, title: "Découvrir ma ville", text: "Repérer les services, initiatives et informations utiles autour de vous." },
  { icon: ShoppingBag, title: "Trouver un produit", text: "Préparer une recherche dans le marché local et comparer les offres publiées." },
  { icon: BriefcaseBusiness, title: "Développer une activité", text: "Identifier des opportunités, des compétences et des services de proximité." },
  { icon: Lightbulb, title: "Comprendre et apprendre", text: "Obtenir des explications claires et des conseils pratiques." },
];

export default function KoumaAIHub({ city }: { city: string }) {
  return (
    <section className="kouma-ai-hub" aria-label="Assistant KOUMA AI">
      <div className="kouma-ai-hero">
        <div className="kouma-ai-orb"><Activity size={30} /></div>
        <span className="kouma-ai-eyebrow">INTELLIGENCE AU SERVICE DE LA COMMUNAUTÉ</span>
        <h2>KOUMA <em>AI</em></h2>
        <p>Un assistant pensé pour vous aider à mieux comprendre votre ville, trouver des solutions et accéder aux ressources utiles de votre communauté.</p>
        <div className="kouma-ai-city"><MapPin size={15} /> Contexte local : <strong>{city}</strong></div>
      </div>
      <div className="kouma-ai-content">
        <div className="kouma-ai-section-heading"><div><span>ASSISTANCE CONTEXTUELLE</span><h3>Ce que KOUMA AI prépare</h3></div><span className="kouma-ai-status">En développement</span></div>
        <div className="kouma-ai-usecases">
          {useCases.map(({ icon: Icon, title, text }) => <article key={title}><span className="kouma-ai-usecase-icon"><Icon size={19} /></span><div><strong>{title}</strong><p>{text}</p></div><ArrowRight size={15} /></article>)}
        </div>
        <div className="kouma-ai-composer">
          <div className="kouma-ai-composer-icon"><MessageCircle size={19} /></div>
          <div className="kouma-ai-composer-copy"><strong>Votre assistant communautaire</strong><span>L'interface de conversation sera activée après connexion du moteur IA et des sources fiables.</span></div>
          <button type="button" disabled aria-disabled="true">Bientôt disponible</button>
        </div>
        <div className="kouma-ai-honesty"><WifiOff size={17} /><span><strong>Pas de réponse inventée.</strong> KOUMA AI n'est pas encore connecté. Les réponses locales et le mode hors connexion seront activés uniquement lorsque les services correspondants seront opérationnels.</span></div>
      </div>
    </section>
  );
}
