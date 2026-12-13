# KOUMA — Plan d'intégration Android du stockage MLS

Statut : hôte Android, pont JNI et compilation ARM64 présents. Le coffre Android Keystore de clé de base (DEK) vient d'être ajouté. Le stockage OpenMLS sur SQLite avec codec AEAD n'est pas encore branché ; aucune persistance MLS n'est donc déclarée opérationnelle.

## Constat du dépôt

Le dépôt contient l'application web React/Vite, le crate Rust `native/mls`, un hôte Android Gradle/Kotlin et un pont JNI minimal. La CI compile le moteur pour Android ARM64 et produit l'APK. `AndroidDataKeyVault` utilise Android Keystore pour envelopper une DEK de 256 bits et conserve uniquement l'enveloppe dans le répertoire privé sans sauvegarde. Le moteur MLS utilise encore `OpenMlsRustCrypto::default()` en mémoire ; le coffre n'est pas encore relié au fournisseur SQLite.

## Architecture cible

1. L'application Android Kotlin possède le cycle de vie, les permissions et le contexte Android.
2. Kotlin crée ou récupère une clé AES non exportable dans Android Keystore.
3. La clé Keystore protège une clé de base de données aléatoire (DEK). La DEK enveloppée peut être persistée dans le stockage privé de l'application ; la DEK en clair ne vit qu'en mémoire pendant l'ouverture de la base.
4. Le module Rust ouvre la base MLS dans le répertoire privé de l'application et initialise le fournisseur SQLite officiel OpenMLS.
5. Le codec du fournisseur chiffre et authentifie chaque valeur sérialisée avec AEAD. Le codec doit échouer fermé si la clé ou l'authentification est invalide.
6. Le fournisseur crypto/aléatoire RustCrypto et le fournisseur SQLite sont assemblés dans un type qui implémente `OpenMlsProvider`.
7. Aucun secret, clé privée, état MLS ou texte en clair ne quitte l'appareil vers Supabase.

## Séquence d'implémentation

### A. Hôte Android natif

- Ajouter un projet Gradle/Kotlin dédié sans casser le build web Cloudflare.
- Définir un identifiant d'application stable et les versions SDK/Gradle compatibles avec l'environnement CI.
- Ajouter un pont Rust/Kotlin (JNI ou UniFFI) avec des fonctions limitées : ouvrir/fermer le moteur, créer un KeyPackage public, créer/rejoindre un groupe, chiffrer/déchiffrer.
- Ne jamais exposer les clés privées ou secrets MLS dans les signatures de l'API native.

### B. Clé de stockage

- Générer une clé AES-GCM dans Android Keystore, non exportable et limitée à l'usage de déchiffrement/enveloppement requis.
- Générer une DEK aléatoire pour le chiffrement de la base et l'envelopper avec la clé Keystore.
- Définir une stratégie de rotation et de perte de clé ; si la clé Keystore devient irrécupérable, ne pas prétendre restaurer les groupes depuis Supabase.
- Ne jamais écrire la DEK en clair dans les fichiers, préférences, journaux ou base.

### C. Persistance OpenMLS

- Utiliser `openmls_sqlite_storage = 0.3.0`, aligné sur `openmls_traits = 0.6.0` de la génération OpenMLS 0.9.2.
- Implémenter un codec AEAD dédié, avec nonce unique par écriture, version de format et authentification obligatoire à la lecture.
- Assembler `OpenMlsRustCrypto` (crypto et aléatoire) avec le fournisseur SQLite dans un `OpenMlsProvider` dédié.
- Vérifier le comportement du fournisseur et du codec sur toutes les familles d'entités MLS, y compris les suppressions et mises à jour.

## Tests obligatoires avant activation

- Redémarrage du processus puis restauration d'un groupe et de son epoch.
- Déchiffrement uniquement après récupération de la clé enveloppée via Android Keystore.
- Échec fermé si un octet stocké est modifié, si le nonce/tag est invalide ou si la clé est absente.
- Inspection de la base et des fichiers temporaires : aucune valeur MLS sensible en clair.
- Interruption forcée pendant une écriture : base récupérable et état MLS cohérent.
- Suppression des secrets obsolètes et vérification qu'ils ne sont plus récupérables.
- Tests sur appareil Android réel, pas uniquement sur émulateur ou CI.

## Garde-fous

- Le fournisseur SQLite officiel ne chiffre pas lui-même la base ; son codec est une interface de sérialisation personnalisable, pas une garantie de chiffrement.
- Android Keystore n'est pas directement disponible dans le crate Rust actuel. Il faut le pont natif avant de pouvoir fournir une clé au codec.
- La base actuelle reste en mémoire dans `MlsEngine::new`. Ne pas annoncer la persistance Android comme terminée.
- Le stockage navigateur est un chantier distinct : IndexedDB est asynchrone alors que l'interface StorageProvider d'OpenMLS 0.9.2 est synchrone. Ne pas réutiliser le fournisseur SQLite Android sur WebAssembly.
