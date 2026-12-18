import { LockKeyhole, ShieldAlert } from "lucide-react";

export default function MessagesHub({ userId, onExploreMembers }: { userId: string; onExploreMembers: () => void }) {
  void userId;
  void onExploreMembers;

  return (
    <section className="messages-hub messages-live" aria-label="Messagerie KOUMA">
      <div className="messages-welcome">
        <div className="messages-welcome-icon"><LockKeyhole size={31} /></div>
        <span className="messages-eyebrow">MESSAGERIE PRIVÉE KOUMA</span>
        <h3>Protection des conversations en cours</h3>
        <p>
          La base KOUMA stocke les messages sous forme chiffrée (MLS).
          L’interface web actuelle n’a pas encore son moteur MLS persistant :
          aucun message ne sera envoyé en texte brut.
        </p>
        <div role="status" style={{maxWidth: 560, display: "flex", gap: 10, alignItems: "flex-start", textAlign: "left", padding: 16, border: "1px solid #d97706", borderRadius: 12, background: "rgba(217,119,6,.07)"}}>
          <ShieldAlert size={19} />
          <span>
            <strong>Envoi temporairement suspendu</strong><br />
            La reprise nécessite le raccordement du moteur OpenMLS au navigateur,
            son stockage local sécurisé et la synchronisation des enveloppes chiffrées.
          </span>
        </div>
        <p style={{fontSize: 13, opacity: .8}}>
          L’application Android dispose d’une première intégration MLS distincte.
          Elle doit encore être validée sur appareil réel et reliée au service Supabase.
        </p>
      </div>
    </section>
  );
}
