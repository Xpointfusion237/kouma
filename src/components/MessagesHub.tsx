import { MessageCircle, Search, Users, ShieldCheck, WifiOff, ArrowRight, LockKeyhole } from "lucide-react";

export default function MessagesHub({ onExploreMembers }: { onExploreMembers: () => void }) {
  return (
    <section className="messages-hub" aria-label="Messagerie KOUMA">
      <aside className="messages-sidebar">
        <div className="messages-sidebar-head">
          <div>
            <span className="messages-eyebrow">COMMUNICATION</span>
            <h2>Messages</h2>
            <p>Vos échanges personnels et vos groupes.</p>
          </div>
          <span className="messages-status"><span /> Privé</span>
        </div>
        <label className="messages-search">
          <Search size={16} />
          <input type="search" placeholder="Rechercher une conversation" disabled aria-label="Rechercher une conversation" />
        </label>
        <div className="messages-filters" aria-label="Filtres des conversations">
          <button type="button" className="active" disabled>Toutes</button>
          <button type="button" disabled>Non lues</button>
          <button type="button" disabled>Groupes</button>
        </div>
        <div className="messages-empty-list">
          <MessageCircle size={25} />
          <strong>Aucune conversation</strong>
          <span>Vos discussions apparaîtront ici après l’activation de la messagerie.</span>
        </div>
        <button type="button" className="messages-find-member" onClick={onExploreMembers}>
          <Users size={17} /> Trouver des membres <ArrowRight size={15} />
        </button>
      </aside>
      <div className="messages-main">
        <div className="messages-main-top">
          <div className="messages-top-icon"><MessageCircle size={23} /></div>
          <div><strong>Messagerie KOUMA</strong><span>Conversations privées et groupes</span></div>
        </div>
        <div className="messages-welcome">
          <div className="messages-welcome-icon"><MessageCircle size={31} /></div>
          <span className="messages-eyebrow">RESTER EN CONTACT</span>
          <h3>La conversation commence ici.</h3>
          <p>KOUMA prépare un espace de discussion pour échanger directement, partager des médias et organiser des conversations de groupe.</p>
          <div className="messages-capabilities">
            <div><LockKeyhole size={18} /><span><strong>Échanges privés</strong><small>La protection des conversations est une priorité.</small></span></div>
            <div><Users size={18} /><span><strong>Discussions de groupe</strong><small>Retrouvez vos proches et votre communauté.</small></span></div>
            <div><WifiOff size={18} /><span><strong>Continuité Mesh</strong><small>Les échanges hors connexion arriveront avec le transport Android natif.</small></span></div>
          </div>
          <div className="messages-development-note"><ShieldCheck size={17} /><span><strong>Messagerie en développement</strong><small>Aucune conversation fictive n’est affichée. L’envoi et la réception de messages ne sont pas encore activés dans cette version.</small></span></div>
          <button type="button" className="messages-primary-action" onClick={onExploreMembers}>Découvrir la communauté <ArrowRight size={16} /></button>
        </div>
      </div>
    </section>
  );
}
