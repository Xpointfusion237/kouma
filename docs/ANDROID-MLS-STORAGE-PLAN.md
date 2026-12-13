# KOUMA — Plan d'intégration Android du stockage MLS

Statut : hôte Android, pont JNI, coffre Android Keystore, fournisseur SQLite OpenMLS et codec AEAD sont raccordés dans le code. L'API Android expose maintenant la création/reprise de groupes MLS, l'ajout d'un membre, l'adhésion par Welcome, le chiffrement et le traitement des messages. Des tests instrumentés couvrent la restauration de groupe et un échange entre deux identités Android après redémarrage. Ces nouveaux tests attendent leur validation CI ; aucun essai sur Samsung A11 n'a encore été réalisé.

## Constat du dépôt

Le dépôt contient l'application web React/Vite, le crate Rust `native/mls`, un hôte Android Gradle/Kotlin et un pont JNI. `AndroidDataKeyVault` utilise Android Keystore pour envelopper une DEK de 256 bits et conserve uniquement l'enveloppe dans `noBackupFilesDir`. Android transmet temporairement la DEK au moteur Rust ; `AndroidMlsProvider` assemble RustCrypto et `openmls_sqlite_storage 0.3.0`. Le moteur Android utilise cette base persistante chiffrée ; le moteur mémoire reste réservé au WebAssembly et aux tests Rust.

## Architecture cible

1. L'application Android Kotlin possède le cycle de vie, les permissions et le contexte Android.
2. Kotlin crée ou récupère une clé AES non exportable dans Android Keystore.
3. La clé Keystore protège une clé de base de données aléatoire (DEK). La DEK enveloppée peut être persistée dans le stockage privé de l'application ; la DEK en clair ne vit qu'en mémoire pendant l'ouverture de la base.
4. Le module Rust ouvre `kouma-mls.sqlite` dans le répertoire privé et initialise les migrations OpenMLS.
5. `EncryptedCodec` chiffre et authentifie les clés et valeurs sérialisées avec AES-256-GCM ; une enveloppe invalide est rejetée.
6. Le fournisseur `AndroidMlsProvider` assemble RustCrypto et SQLite dans `OpenMlsProvider`.
7. Aucun secret, clé privée, état MLS ou texte en clair ne quitte l'appareil vers Supabase.

## Séquence d'implémentation

### A. Hôte Android natif — réalisé

- Projet Gradle/Kotlin séparé du build web Cloudflare ; identifiant `org.xpointfusion.kouma`.
- Pont JNI : ouverture/fermeture, KeyPackage public, création/reprise de groupe, ajout de membre, adhésion par Welcome, chiffrement/déchiffrement et lecture de la clé publique de signature.
- Les handles JNI pointent vers le type de moteur Android persistant, pas vers le moteur mémoire.
- Les clés privées et secrets MLS ne sont jamais exposés à Kotlin.

### B. Clé de stockage — première version réalisée

- Clé AES-GCM non exportable générée dans Android Keystore.
- DEK aléatoire de 256 bits enveloppée avec cette clé ; seule l'enveloppe est stockée dans `noBackupFilesDir`.
- La DEK temporaire est effacée du tableau Kotlin après l'appel JNI. Rust conserve une copie Zeroizing tant qu'au moins un fournisseur SQLite est ouvert, puis l'efface à la fermeture du dernier fournisseur. Les accès au coffre Kotlin sont sérialisés ; une autre identité doit attendre la fermeture de la session active.
- L'enveloppe existante altérée ou illisible entraîne un refus d'ouverture, sans remplacement silencieux de la clé.
- À faire : stratégie de rotation et validation de la perte/révocation de la clé Keystore.

### C. Persistance OpenMLS — intégration initiale réalisée

- Dépendance `openmls_sqlite_storage = 0.3.0`, alignée sur OpenMLS 0.9.2 et `openmls_traits 0.6.0`.
- Codec `EncryptedCodec` : sérialisation JSON, chiffrement AES-256-GCM, authentification obligatoire, version de format et clé issue de la DEK.
- Le fournisseur sérialise aussi les clés de recherche SQL. Pour conserver la possibilité de retrouver les mêmes enregistrements, le nonce est dérivé de manière déterministe par HMAC du type et du contenu. Cela masque le contenu mais révèle l'égalité de valeurs identiques ; ce compromis doit rester documenté et testé.
- La clé de signature est conservée dans le stockage chiffré ; un fichier privé contient uniquement son empreinte d'identité et sa clé publique pour la retrouver à la réouverture.
- À faire : tests exhaustifs des types MLS, des suppressions, des mises à jour, des écritures interrompues et de l'intégrité de la base.

## Tests obligatoires avant activation

- Tests instrumentés ajoutés : stabilité de la DEK, effacement du tableau temporaire, rejet d'une enveloppe altérée, restauration de la clé de signature et du groupe après réouverture, puis échange chiffré entre deux identités Android distinctes après redémarrage. Exécution CI encore en attente.
- La CI compile l'APK et le paquet AndroidTest ; elle ne prouve pas encore l'exécution des tests instrumentés.
- À exécuter : corruption d'une valeur SQLite, écritures interrompues, inspection des fichiers temporaires et validation sur appareil Android réel.
- Tests finaux sur appareil Android réel, notamment Samsung A11.

## Garde-fous

- Le fournisseur SQLite officiel ne chiffre pas lui-même la base ; son codec est une interface de sérialisation personnalisable, pas une garantie de chiffrement.
- Le fournisseur SQLite n'applique pas lui-même le chiffrement ; la protection des blobs MLS dépend entièrement du codec personnalisé. Les métadonnées du schéma SQLite ne sont pas secrètes.
- `MlsEngine::new` reste mémoire pour le WebAssembly et les tests. Android doit utiliser exclusivement `MlsEngine::new_android`.
- Ne pas annoncer cette intégration comme prête en production avant la réussite CI, l'exécution des tests instrumentés et les essais sur appareil réel.
- Le stockage navigateur est un chantier distinct : IndexedDB est asynchrone alors que l'interface StorageProvider d'OpenMLS 0.9.2 est synchrone. Ne pas réutiliser le fournisseur SQLite Android sur WebAssembly.
