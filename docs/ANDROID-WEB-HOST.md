# KOUMA — Hôte Android et mode hors connexion

## Hôte Android

- Application Gradle/Kotlin : `org.xpointfusion.kouma`.
- L'activité principale charge `https://kouma.pages.dev` dans WebView.
- JavaScript et DOM Storage sont activés pour React ; accès aux fichiers locaux et contenu mixte désactivés.
- La navigation interne est limitée à l'origine HTTPS `kouma.pages.dev`. Les liens HTTPS externes, e-mail et téléphone sont remis au système.
- Aucun pont JavaScript natif n'est exposé à la page pour le moment. Le moteur MLS Android n'est donc pas encore appelé par l'interface React.
- Les demandes micro/caméra sont limitées à l'origine KOUMA et passent par les permissions Android runtime.
- Bluetooth, Wi-Fi Direct et localisation ne sont pas encore intégrés à cet hôte.

## Mode hors connexion

- Manifeste PWA ajouté : `public/manifest.webmanifest`.
- Service worker ajouté : `public/sw.js`, enregistré uniquement en production.
- Pré-cache : page d'accueil, `index.html`, manifeste et fichiers JS/CSS hachés de Vite.
- Cache à la demande : ressources statiques publiques (images, polices, icônes).
- Les requêtes externes, notamment Supabase, les sessions, les messages et les données personnelles, ne sont jamais mises en cache par ce service worker.

## Limites fonctionnelles

Le mode hors connexion actuel conserve uniquement l'enveloppe de l'application et ses ressources statiques. Il ne permet pas encore d'envoyer ou de relayer des messages hors ligne. Cela exige l'intégration de la file locale, de la synchronisation différée et du transport Mesh natif Bluetooth/Wi-Fi Direct.

Le chargement initial de KOUMA dans l'application Android nécessite une connexion. Après ce premier chargement et la mise en cache des ressources, l'interface peut se réouvrir hors connexion ; les données en direct restent indisponibles.
