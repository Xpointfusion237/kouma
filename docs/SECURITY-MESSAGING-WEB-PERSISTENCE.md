# Persistance MLS navigateur — conception et état

## Objectif

Restaurer l'état OpenMLS après fermeture ou rechargement du navigateur, sans jamais écrire les secrets MLS en clair dans OPFS, IndexedDB ou Supabase.

## Choix techniques

- OpenMLS 0.9.2 conserve son contrat de stockage synchrone.
- Le fournisseur SQLite officiel basé sur rusqlite ne prend pas en charge `wasm32`.
- Le stockage mémoire OpenMLS expose une table de valeurs sérialisées `HashMap<Vec<u8>, Vec<u8>>`. Le moteur KOUMA exporte donc un snapshot borné, déterministe et versionné, sans réimplémenter le fournisseur OpenMLS.
- Un Web Worker est propriétaire du moteur et sérialise les commandes.
- OPFS conserve uniquement le snapshot chiffré AES-256-GCM.
- Une clé AES-GCM non exportable est conservée comme `CryptoKey` dans IndexedDB, indexée par empreinte SHA-256 de l'identité KOUMA.
- Le Worker utilise Web Locks pour empêcher deux onglets de modifier simultanément le snapshot du même compte.
- Chaque opération qui peut modifier l'état OpenMLS est suivie d'un checkpoint chiffré avant de répondre à l'interface.
- Les données d'authentification sont liées au chiffrement via Additional Authenticated Data. Un snapshot d'un autre compte ne peut pas être ouvert avec la clé courante.

## Format du snapshot OpenMLS

En-tête `KMLSDB01`, clé publique du signataire, nombre d'entrées, puis couples longueur-clé / longueur-valeur. Le parseur impose des limites de taille, refuse les clés dupliquées, les données tronquées et les octets supplémentaires.

Le snapshot brut contient des secrets OpenMLS. Il ne doit exister qu'en mémoire pendant le checkpoint et doit être chiffré immédiatement par WebCrypto.

## Format du fichier OPFS

- 8 octets : `KMLSENC1`
- 12 octets : nonce AES-GCM aléatoire
- reste du fichier : texte chiffré et tag d'authentification

L'identité KOUMA et la version du format sont liées comme données authentifiées additionnelles. Une clé absente ou une authentification invalide entraîne un refus de restauration ; aucune nouvelle clé n'est créée pour écraser un snapshot existant.

## Limites et exigences avant activation

- Le Worker est préparé mais n'est pas encore raccordé à l'interface de messagerie.
- Les fichiers WASM `/wasm/kouma_mls.js` et `/wasm/kouma_mls_bg.wasm` doivent être générés et servis par Cloudflare Pages avant activation.
- IndexedDB et OPFS sont locaux à un profil de navigateur. La synchronisation multi-appareils passe par l'ajout d'appareils au groupe MLS, pas par la copie des clés privées.
- Une compromission XSS de la même origine peut demander au Worker de déchiffrer ou d'utiliser la clé. Cette protection au repos ne remplace donc pas une CSP stricte, une politique anti-XSS et une revue de sécurité.
- Tests requis : restauration après rechargement, corruption du fichier, clé manquante, deux onglets concurrents, deux comptes distincts, échange MLS réel entre deux navigateurs et absence de contenu en clair dans les données envoyées au relais.

## État

Le snapshot Rust/WASM et le Worker de persistance sont en préparation. La messagerie web reste suspendue jusqu'à la génération WASM, au raccordement du Worker, aux tests multi-comptes et à la validation de l'échange réel.
