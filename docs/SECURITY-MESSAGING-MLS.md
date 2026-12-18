# KOUMA — Architecture de la messagerie MLS

Statut : moteur OpenMLS et échange Alice–Bob en mémoire validés. Le fournisseur Android SQLite chiffré, le coffre Android Keystore et une première API native de cycle de vie des groupes sont raccordés dans le code : création/reprise, invitation, adhésion par Welcome, chiffrement et traitement des messages. Les tests instrumentés couvrent maintenant un échange entre deux identités Android après redémarrage ; leur exécution CI reste à confirmer. Aucun test sur appareil réel n'est encore confirmé.

## Objectif

Mettre en place une messagerie privée et de groupe avec chiffrement de bout en bout (E2EE), fondée sur MLS (RFC 9420) via OpenMLS. Le serveur Supabase transporte et stocke des enveloppes chiffrées ; il ne détient aucune clé privée et ne déchiffre aucun contenu.

## Bibliothèque retenue

- OpenMLS Rust, version actuellement verrouillée à 0.9.2.
- Ciphersuite : `MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519`.
- WebAssembly : fonctionnalité `js` activée pour l'aléatoire sécurisé et l'horloge du navigateur.
- Android : même moteur Rust, intégré nativement ; JNI expose désormais le cycle de vie initial des groupes et des messages. Ne pas remplacer MLS par un chiffrement maison.
- Les versions OpenMLS et des dépendances doivent rester alignées entre WebAssembly et Android.

La CI du dépôt compile le moteur natif et WebAssembly. Elle exécute également un test automatisé dans lequel Alice crée un groupe, ajoute Bob, puis lui envoie un message MLS chiffré que Bob déchiffre. Ce test est réussi dans le workflow GitHub du 12 décembre 2026. Il ne constitue pas encore une validation sur navigateurs ou appareils Android réels.

## Règles de sécurité non négociables

1. Les clés privées, secrets de groupe et états MLS restent sur l'appareil et sont protégés au repos.
2. Supabase ne reçoit que les clés publiques, KeyPackages publics, messages MLS chiffrés et métadonnées minimales.
3. Ne jamais envoyer de texte clair, clé privée, secret de groupe ou état MLS dans les journaux, notifications, analytics ou tables publiques.
4. Un message n'est accepté par le client que s'il a été produit par le moteur MLS pour le bon groupe.
5. Les ajouts/retraits de membres et d'appareils sont des opérations MLS authentifiées ; un simple changement de ligne SQL ne suffit pas.
6. Prévoir la récupération après fermeture brutale : état MLS et file d'envoi locale doivent être cohérents.
7. La perte d'un appareil ne doit pas permettre de reconstituer ses clés privées depuis Supabase.
8. Ne jamais activer les options de débogage qui exposent le contenu ou les clés cryptographiques.
9. Les écritures et suppressions du stockage MLS doivent respecter strictement le cycle de vie OpenMLS, notamment l'effacement réel des secrets devenus inutiles.
10. Ne pas déclarer la persistance sécurisée tant que les données locales ne sont pas protégées par un mécanisme lié à la plateforme et que les tests de redémarrage n'ont pas réussi.

## Stockage local par plateforme

OpenMLS utilise une interface de stockage synchrone dans la version 0.9.2. Le stockage est une partie critique du protocole : OpenMLS s'appuie sur lui pour restaurer les groupes et supprimer les secrets anciens.

- Android : fournisseur retenu pour l'étude d'intégration : `openmls_sqlite_storage = 0.3.0`. Son manifeste fixe `openmls_traits = 0.6.0`, ce qui correspond à la génération de traits utilisée par OpenMLS 0.9.2 ; il utilise `rusqlite 0.37` et demande Rust 1.91. Il fournit `SqliteStorageProvider`, `Connection`, `run_migrations()` et un codec personnalisable. Il est explicitement non compatible avec `wasm32`.
- Android — première intégration du stockage chiffré : `AndroidDataKeyVault` enveloppe une DEK AES-256 avec une clé non exportable Android Keystore. `AndroidMlsProvider` assemble RustCrypto et SQLite ; `EncryptedCodec` applique AES-256-GCM aux valeurs sérialisées. Les clés de recherche utilisent un nonce déterministe dérivé par HMAC afin de préserver les recherches SQL ; cette construction révèle l'égalité des valeurs identiques et doit rester documentée. La DEK n'est jamais envoyée à JavaScript ou Supabase.
- Validation restante : exécuter les tests instrumentés de corruption, de persistance de la clé de signature et d'absence de données sensibles en clair ; tester ensuite les groupes, epochs, suppressions, interruptions et redémarrages sur appareil réel.
- Navigateur : le fournisseur SQLite officiel ne prend pas en charge `wasm32`. IndexedDB est asynchrone alors que l'interface de stockage OpenMLS 0.9.2 est synchrone. Il faut donc concevoir et tester un adaptateur compatible sans bloquer artificiellement l'interface, sans perdre les écritures et sans exposer les secrets. Ne pas remplacer cette étape par localStorage ni par une mémoire temporaire.
- Les deux plateformes doivent réussir des tests de fermeture/réouverture, de restauration de groupe, d'effacement de secrets et de résistance aux interruptions avant toute activation en production.

## Correspondance avec la base KOUMA existante

- `messaging_devices` : identifiant d'appareil, plateforme, clés publiques d'identité et de signature, révocation.
- `messaging_key_packages` : KeyPackages MLS publics à usage unique, avec expiration.
- `conversations` et `conversation_members` : indexation des conversations et membres ; la sécurité cryptographique des changements de membres reste assurée par MLS.
- `messages` : enveloppes chiffrées, nonce, version crypto, identifiant d'appareil émetteur et horodatages.
- `sync_operations` : file de synchronisation ; les opérations d'envoi de message doivent rester chiffrées.

La présence de ces tables et de politiques RLS ne prouve pas que le protocole MLS est actif.

## Étapes d'intégration

1. Créer le crate Rust commun et verrouiller les versions de dépendances. **Fait.**
2. Exposer une API étroite au navigateur via wasm-bindgen et à Android via une interface native. **Binding WASM étendu au cycle de groupe et de messages (création/reprise, ajout, Welcome, chiffrement, traitement). Il utilise encore un fournisseur mémoire : aucune persistance navigateur, activation ou utilisation en production n'est autorisée. API Android initiale ajoutée dans le code, validation instrumentée en cours.**
3. Implémenter l'enregistrement d'appareil, la création/reprise de groupe, l'ajout d'un membre, l'envoi et la réception MLS. **API Rust/JNI/Kotlin et API WASM de cycle MLS initiales ajoutées ; test Rust de l'échange chiffré réussi. Le test instrumenté Android à deux identités est ajouté, mais l'exécution sur émulateur a rencontré une panne ADB et est relancée. L'enregistrement d'appareil et le raccordement Supabase restent à faire.**
4. Persister l'état MLS localement de manière chiffrée et résistante aux interruptions. **Fournisseur Android SQLite + codec AEAD raccordés dans le code ; tests CI et appareil réel encore à valider. Le moteur WebAssembly reste en mémoire.**
5. Raccorder les enveloppes chiffrées aux tables Supabase sans jamais y envoyer le texte clair. **Schéma Supabase déjà présent et vérifié : appareils, KeyPackages publics, conversations, membres, enveloppes chiffrées, accusés de réception, réactions et file de synchronisation. Les fonctions de création de conversation, de consommation atomique des KeyPackages et de révocation d'appareil existent avec RLS. Le raccordement applicatif de bout en bout reste à faire.**
6. Ajouter tests de vecteurs, multi-appareils, retrait de membre, restauration, redémarrage et tests sur Android réel. **À faire.**
7. Seulement après validation, activer l'interface de messagerie et les notifications associées.

## Critères d'acceptation avant mise en production

- Deux comptes réels échangent un message et seul le destinataire le déchiffre.
- Un troisième compte ne peut ni lire ni déchiffrer la conversation.
- Un membre retiré ne peut pas déchiffrer les nouveaux messages après la mise à jour MLS.
- Un second appareil autorisé rejoint le compte par une procédure explicite et vérifiée.
- Après redémarrage ou perte de réseau, l'état MLS reste cohérent et aucun message en clair n'est synchronisé.
- Les clés et secrets sont protégés au repos et les secrets supprimés ne peuvent pas être récupérés depuis les fichiers locaux.
- Les tests WebAssembly et Android passent sur les environnements réellement ciblés.

## État technique vérifié

- Crate Rust `native/mls` présent.
- OpenMLS 0.9.2 et ciphersuite KOUMA fixés.
- Création d'un KeyPackage public testée.
- API WASM expose désormais le cycle MLS en mémoire : création de groupe, invitation Commit/Welcome, adhésion, chiffrement et traitement des messages ; la persistance navigateur n'est pas implémentée.
- Échange de message chiffré entre deux membres indépendants testé avec succès.
- CI GitHub : compilation web/TypeScript, tests Rust et compilation WebAssembly réussis.
- Le moteur Android utilise `MlsEngine::new_android` et `AndroidMlsProvider`; le moteur mémoire `MlsEngine::new` reste réservé au WebAssembly et aux tests.
- Les tests Android instrumentés vérifient la restauration de la clé de signature et du groupe, puis un échange chiffré entre deux identités Android après redémarrage ; leur exécution reste à valider.
- Schéma Supabase de messagerie déjà déployé : `messaging_devices`, `messaging_key_packages`, `conversations`, `conversation_members`, `messages`, `message_receipts`, `message_reactions` et `sync_operations`; RLS activé sur ces tables.
- Fonctions SQL vérifiées : création de conversation, consommation atomique d'un KeyPackage public, révocation d'appareil, création des accusés de réception et notification de nouveau message chiffré.
- Les politiques d'insertion des messages doivent encore imposer un appareil expéditeur actif et l'intégration doit lier explicitement les changements de membres aux Commit/Welcome MLS. Le schéma présent ne suffit donc pas à garantir à lui seul la cohérence du groupe cryptographique.
- Aucune intégration Supabase MLS de bout en bout, aucun échange de groupe Android complet et aucune messagerie E2EE de production ne sont encore validés.
