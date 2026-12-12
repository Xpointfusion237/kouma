# KOUMA — Architecture de la messagerie MLS

Statut : décision d’architecture, intégration cryptographique non commencée.

## Objectif

Mettre en place une messagerie privée et de groupe avec chiffrement de bout en bout (E2EE), fondée sur MLS (RFC 9420) via OpenMLS. Le serveur Supabase transporte et stocke des enveloppes chiffrées ; il ne détient aucune clé privée et ne déchiffre aucun contenu.

## Bibliothèque retenue

- OpenMLS (Rust), implémentation du protocole MLS RFC 9420.
- Une seule version d’OpenMLS et un seul profil cryptographique devront être utilisés sur WebAssembly et Android.
- Ciphersuite de départ à valider par tests d’interopérabilité : MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519.
- WebAssembly : activer la fonctionnalité `js` requise pour l’accès à l’aléatoire sécurisé et à l’horloge du navigateur.
- Android : intégrer la même couche Rust dans l’application native ; ne pas remplacer MLS par un chiffrement maison.

Attention : OpenMLS indique que wasm32 et Android sont compilés par sa CI amont mais ne font pas partie de ses cibles testées officiellement. KOUMA doit donc exécuter ses propres tests sur navigateurs et appareils Android réels.

## Règles de sécurité non négociables

1. Les clés privées, secrets de groupe et états MLS restent sur l’appareil et sont protégés au repos.
2. Supabase ne reçoit que les clés publiques, KeyPackages publics, messages MLS chiffrés et métadonnées minimales.
3. Ne jamais envoyer de texte clair, clé privée, secret de groupe ou état MLS dans les journaux, notifications, analytics ou tables publiques.
4. Un message n’est accepté par le client que s’il a été produit par le moteur MLS pour le bon groupe.
5. Les ajouts/retraits de membres et d’appareils sont des opérations MLS authentifiées ; un simple changement de ligne SQL ne suffit pas.
6. Prévoir la récupération après fermeture brutale : mise à jour atomique de l’état MLS et de la file d’envoi locale.
7. La perte d’un appareil ne doit pas permettre de reconstituer ses clés privées depuis Supabase.
8. Ne jamais activer les options de débogage qui exposent le contenu ou les clés cryptographiques.

## Correspondance avec la base KOUMA existante

- `messaging_devices` : identifiant d’appareil, plateforme, clés publiques d’identité et de signature, révocation.
- `messaging_key_packages` : KeyPackages MLS publics à usage unique, avec expiration.
- `conversations` et `conversation_members` : indexation des conversations et membres ; la sécurité cryptographique des changements de membres reste assurée par MLS.
- `messages` : enveloppes chiffrées, nonce, version crypto, identifiant d’appareil émetteur et horodatages.
- `sync_operations` : file de synchronisation ; les opérations d’envoi de message doivent rester chiffrées.

La base contient déjà ces structures et des politiques RLS. Cela ne prouve pas que le protocole MLS est actif.

## Étapes d’intégration

1. Créer le crate Rust commun et fixer les versions de dépendances.
2. Exposer une API étroite au navigateur via wasm-bindgen et à Android via une interface native.
3. Implémenter l’enregistrement d’appareil, la création de KeyPackages, la création/reprise de groupe, l’ajout d’un membre, l’envoi et la réception MLS.
4. Persister l’état MLS localement de manière chiffrée et résistante aux interruptions.
5. Raccorder les enveloppes chiffrées aux tables Supabase sans jamais y envoyer le texte clair.
6. Ajouter tests de vecteurs, tests aller-retour, tests multi-appareils, tests de retrait de membre, tests de restauration et tests sur Android réel.
7. Seulement après validation, activer l’interface de messagerie et les notifications associées.

## Critères d’acceptation avant mise en production

- Deux comptes réels échangent un message et seul le destinataire le déchiffre.
- Un troisième compte ne peut ni lire ni déchiffrer la conversation.
- Un membre retiré ne peut pas déchiffrer les nouveaux messages après la mise à jour MLS.
- Un second appareil autorisé rejoint le compte par une procédure explicite et vérifiée.
- Après redémarrage ou perte de réseau, l’état MLS reste cohérent et aucun message en clair n’est synchronisé.
- Les tests WebAssembly et Android passent sur les environnements réellement ciblés.

## État actuel

Le schéma Supabase est préparé, mais le dépôt KOUMA ne contient pas encore OpenMLS, aucun binding WASM/Android et aucune interface de conversation opérationnelle. Les messages ne doivent pas être annoncés comme E2EE tant que les critères ci-dessus ne sont pas démontrés.
