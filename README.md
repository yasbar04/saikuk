# STUDIO — Site vitrine et réservation en ligne

Site web d'un studio d'enregistrement, de mixage et de production musicale :

- **`/`** : site vitrine (une seule page, navigation par ancres) avec réservation intégrée dans une fenêtre modale.
- **`/admin`** : espace administrateur privé (Supabase Auth).

Chaque demande de réservation est enregistrée dans Supabase puis notifiée automatiquement au propriétaire sur WhatsApp via l'**API officielle WhatsApp Business Cloud de Meta**. Le propriétaire peut accepter ou refuser directement depuis WhatsApp.

> Le nom « STUDIO », les tarifs, équipements, textes et photos sont des **données de démonstration** (marquées « Démo »). Les photos proviennent d'Unsplash (licence gratuite, usage commercial autorisé, crédits dans `public/images/demo/CREDITS.md`). Tout se remplace depuis `/admin`, sans toucher au code.

---

## Sommaire

1. [Fonctionnalités](#fonctionnalités)
2. [Architecture](#architecture)
3. [Démarrage local](#démarrage-local)
4. [Commandes](#commandes)
5. [Tests](#tests)
6. [Structure du projet](#structure-du-projet)
7. [Mise en ligne](#mise-en-ligne)
8. [Coûts et limites des offres gratuites](#coûts-et-limites-des-offres-gratuites)
9. [Décisions techniques](#décisions-techniques)

Guides détaillés :

- [docs/SUPABASE.md](docs/SUPABASE.md) — base de données, authentification, stockage
- [docs/WHATSAPP.md](docs/WHATSAPP.md) — WhatsApp Business Cloud API, modèles, webhook
- [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md) — Cloudflare, GitHub, nom de domaine

---

## Fonctionnalités

**Site public**

- Hero plein écran (photo ou vidéo muette, désactivée sur mobile, connexion lente et « réduire les animations »), statut d'ouverture en temps réel.
- Sections : présentation du studio, équipements (filtres par catégorie), prestations et tarifs, galerie avec visionneuse plein écran (clavier, glisser), portfolio facultatif (Spotify / SoundCloud / YouTube / audio, lecteur chargé au clic), contact (itinéraire, WhatsApp, horaires), pied de page.
- Mentions légales, confidentialité et conditions de réservation dans des fenêtres modales.
- Bouton WhatsApp flottant (lien wa.me) et barre de réservation fixe sur mobile.
- SEO : métadonnées et données structurées Schema.org (`LocalBusiness`) injectées côté serveur, Open Graph, `sitemap.xml`, `robots.txt`, URL canonique.

**Tarifs (dirhams)** : tarif horaire avec tarif dégressif sur toute la session dès 2 h, ingénieur du son « tout compris » (son tarif remplace celui de la salle), prestations « sur devis », et prestations sans créneau (« Demander un devis », « Nous contacter ») qui ouvrent WhatsApp avec un message prérempli. Tout se règle dans `/admin > Prestations`.

**Réservation (4 étapes, sans compte client)**

1. Prestation, durée, ingénieur du son, options — estimation du prix en direct.
2. Calendrier : seuls les jours et créneaux réellement libres sont proposés (horaires, réservations, demandes en attente, blocages, temps de préparation, délai minimal).
3. Coordonnées (téléphone international), acceptation des conditions, consentement WhatsApp distinct.
4. Récapitulatif, vérification anti-robot Cloudflare Turnstile, enregistrement de la demande, puis envoi au studio sur WhatsApp avec un message prérempli (prestation, date, heure, durée, ingénieur, total estimé, référence). Aucun paiement en ligne : règlement au studio.

> Le numéro WhatsApp du studio se renseigne dans `/admin > Contenu > Coordonnées` (champ « WhatsApp public »). Sans numéro, les demandes restent enregistrées dans l'admin mais aucun bouton WhatsApp n'est proposé.

Côté serveur : validation, **recalcul du prix**, vérification finale de disponibilité, insertion atomique, référence unique (`STUDIO-000125`), statut « En attente », blocage temporaire du créneau, notification WhatsApp.

**Administration (`/admin`, utilisable sur téléphone)**

- Tableau de bord : jour, semaine, demandes en attente, sessions à venir, prévisionnel confirmé, notifications en échec.
- Réservations : recherche, filtres (statut, dates), détail, accepter / refuser / annuler / terminer, modifier le créneau, ajout manuel, note interne, contact WhatsApp, historique, renvoi d'une notification échouée.
- Calendrier : vues mois et semaine (couleurs par statut), blocage d'un créneau, d'une journée ou d'une période, horaires d'ouverture.
- Export iCal : téléchargement d'un fichier `.ics`, ou abonnement par lien secret (Google Agenda, Apple Calendrier, Outlook) mis à jour automatiquement ; lien régénérable et désactivable.
- Prestations et options, équipements, galerie, portfolio, textes, coordonnées, logo, photos, vidéo, devise, fuseau horaire, couleur d'accent, SEO, paramètres de réservation, notifications clients, conservation des données.
- Téléversement d'images vers Supabase Storage avec **conversion WebP et redimensionnement dans le navigateur**.

**WhatsApp**

- Notification du propriétaire par modèle approuvé, avec boutons **Accepter** / **Refuser**.
- Webhook signé (HMAC SHA-256), déduplication des événements, vérification du numéro du propriétaire, transitions de statut contrôlées, demandes expirées non confirmables par WhatsApp.
- Notification facultative du client (consentement + option activable).
- Journal des notifications, nouvelles tentatives automatiques (erreurs temporaires), renvoi manuel.
- **Mode simulation** : aucun appel à Meta tant que `WHATSAPP_ENABLED` ≠ `true`.

---

## Architecture

```
Navigateur ──► Cloudflare Worker « studio-site » (un seul déploiement)
                 ├─ fichiers statiques (React compilé) ─ servis par le CDN, gratuits
                 ├─ /           ─ HTML + métadonnées SEO + contenu injectés
                 ├─ /api/*      ─ API JSON (validation Zod, prix, réservations, admin)
                 ├─ webhook     ─ /api/webhooks/whatsapp (Meta)
                 └─ cron        ─ expiration, relances, anonymisation
                      │ SQL (postgres.js, TLS)              │ HTTPS
                      ▼                                     ▼
               Supabase Postgres + Auth + Storage    Meta WhatsApp Cloud API
```

- **Frontend** : React 19, Vite, TypeScript, Tailwind CSS 4, Framer Motion, Lucide.
- **Backend** : un Cloudflare Worker (pas de serveur, pas de Docker). Routeur minimal maison, Zod.
- **Base de données** : Supabase Postgres. Toute la logique critique (disponibilités, création, transitions, expiration) est en **fonctions PL/pgSQL** dans un schéma privé non exposé.
- **Double réservation impossible** : contrainte d'exclusion PostgreSQL `EXCLUDE USING gist (tstzrange(start_at, blocked_until) WITH &&) WHERE status IN ('pending','confirmed')`, plus un verrou transactionnel partagé par les réservations et les blocages manuels.
- **Boîte d'envoi** : la notification est enregistrée dans la même transaction que la réservation, puis envoyée ; un échec WhatsApp ne supprime jamais une réservation.

---

## Démarrage local

Prérequis : **Node.js 22+**. Aucun Docker, aucun compte externe nécessaire.

```bash
npm install
npm run dev
```

`npm run dev` lance :

1. une base **PostgreSQL locale en WebAssembly** (PGlite) avec les vraies migrations Supabase et les données de démonstration (port 54329) ;
2. le Worker (`wrangler dev`, port 8787) ;
3. Vite (http://localhost:5173).

| URL | |
|---|---|
| http://localhost:5173 | Site public |
| http://localhost:5173/admin | Administration — mot de passe : valeur de `DEV_ADMIN_TOKEN` dans `.dev.vars` (`dev-admin-local`) |

`.dev.vars` est créé automatiquement depuis `.dev.vars.example`. WhatsApp est en **simulation** : les messages sont affichés dans le terminal. Les données locales sont conservées dans `.local/pgdata` (`npm run dev -- --memory` pour repartir de zéro à chaque démarrage).

Simuler la réponse du propriétaire sur WhatsApp (webhook signé, comme Meta) :

```bash
npm run simulate:reply -- STUDIO-000001 accepter
npm run simulate:reply -- STUDIO-000001 refuser
```

Déclencher manuellement la tâche planifiée : `curl "http://127.0.0.1:8787/cdn-cgi/local/scheduled?cron=*/5+*+*+*+*"`.

Pour travailler sur votre vrai projet Supabase en local, remplacez `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY` dans `.dev.vars`, et ajoutez `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` dans `.env.local`.

---

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | Environnement local complet |
| `npm run build` | Vérification des types + build de production (`dist/`) |
| `npm run typecheck` | Vérification TypeScript (frontend + Worker) |
| `npm test` | Tests Vitest (unitaires, SQL, API) |
| `npm run test:e2e` | Tests Playwright ordinateur + mobile (lance la pile locale) |
| `npm run deploy` | Build + déploiement Cloudflare |
| `npm run simulate:reply` | Simule une réponse WhatsApp du propriétaire |

---

## Tests

- **Vitest** (`npm test`) — 82 tests :
  - `tests/db` : fonctions PostgreSQL réelles (migrations exécutées dans PGlite) — chevauchements partiels, temps de préparation, requêtes simultanées, contrainte d'exclusion, blocages, expiration, transitions, anonymisation, **RLS avec le rôle public `anon`**.
  - `tests/worker/api.test.ts` : API complète — création, recalcul du prix, validation, Turnstile, CORS, permissions admin, notifications WhatsApp (succès, erreur temporaire, erreur définitive, renvoi, relance par le cron sans double envoi), webhook (signature, doublons, numéro non autorisé, demande expirée, statuts de remise).
  - `tests/worker/postgres-driver.test.ts` : mêmes parcours via le **pilote de production postgres.js** en TCP.
  - `tests/unit` : prix, fuseaux horaires (changements d'heure), validation, messages WhatsApp, signatures.
- **Playwright** (`npm run test:e2e`) — parcours réel sur ordinateur et mobile (Pixel 7) : accueil/SEO, réservation complète en 4 étapes, textes légaux, menu mobile, connexion admin, ajout manuel et acceptation.

Aucun test n'envoie de message WhatsApp réel (API Meta simulée).

---

## Structure du projet

```
src/                 Frontend React
  sections/          Sections de la page d'accueil
  booking/           Parcours de réservation (modale, calendrier, Turnstile)
  admin/             Espace administrateur (chargé à la demande)
  components/ hooks/ lib/ styles/
shared/              Code partagé navigateur + Worker (types, prix, dates, schémas Zod)
worker/              Cloudflare Worker
  routes/            public.ts, admin.ts
  services/          réservations, WhatsApp, notifications, Turnstile, stockage, contenu
  webhooks/          webhook WhatsApp
  middleware/        CORS, limitation de débit, authentification, en-têtes de sécurité
  cron.ts            tâches planifiées
supabase/
  migrations/        schéma, fonctions, sécurité (RLS), stockage
  seed.sql           données de démonstration
scripts/             pile locale, simulation WhatsApp
tests/               unit/, db/, worker/, e2e/
public/              favicon, photos de démo (Unsplash, voir images/demo/CREDITS.md), _headers
wrangler.jsonc       configuration Cloudflare
```

---

## Mise en ligne

Résumé (détails dans [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md)) :

1. Créer le projet Supabase, appliquer `supabase/migrations/*.sql` puis `supabase/seed.sql`, créer le compte admin ([docs/SUPABASE.md](docs/SUPABASE.md)).
2. Créer le widget Cloudflare Turnstile.
3. `npx wrangler login`, renseigner `wrangler.jsonc > vars`, puis les secrets (`npx wrangler secret put …`).
4. Créer `.env.production.local` avec les variables `VITE_*`, puis `npm run deploy`.
5. Connecter le nom de domaine, mettre à jour `PUBLIC_SITE_URL` et l'URL du site dans `/admin`.
6. Configurer WhatsApp Business (modèle, webhook, jeton) puis passer `WHATSAPP_ENABLED` à `true` ([docs/WHATSAPP.md](docs/WHATSAPP.md)).
7. Facultatif : déploiement automatique depuis GitHub (`.github/workflows/ci.yml`).

---

## Coûts et limites des offres gratuites

Frais fixes attendus : **le nom de domaine** (~10–15 €/an) et les **messages WhatsApp facturés par Meta**.

| Service | Offre gratuite (vérifiée en novembre 2026) | Risque de frais |
|---|---|---|
| Cloudflare Workers | 100 000 requêtes Worker/jour, 10 ms de CPU par requête ; fichiers statiques gratuits et illimités | Uniquement si vous passez au plan payant (5 $/mois). Au-delà du quota gratuit, les requêtes échouent (erreur 1027) au lieu d'être facturées. |
| Cloudflare Turnstile, DNS, HTTPS, Redirect Rules | Gratuits | — |
| Supabase (Free) | 500 Mo de base, 1 Go de fichiers, 5 Go de trafic sortant, 50 000 utilisateurs Auth, 2 projets actifs | Projet **mis en pause après 1 semaine d'inactivité** (la tâche planifiée du Worker interroge la base toutes les 5 minutes, ce qui maintient une activité — à surveiller). Vidéos lourdes : préférer un lien externe. Pro : 25 $/mois. |
| Hyperdrive (facultatif) | 100 000 requêtes SQL/jour | — |
| WhatsApp Cloud API | Pas d'abonnement | **Facturé par message** : chaque notification au propriétaire (modèle « utility ») et chaque notification client. Depuis le 1er octobre 2026, les messages libres dans la fenêtre de 24 h sont aussi facturés : l'accusé de réception au propriétaire est donc désactivé par défaut (`WHATSAPP_OWNER_ACK_ENABLED=false`) et les notifications clients sont désactivées par défaut. Tarifs : https://developers.facebook.com/docs/whatsapp/pricing |

---

## Décisions techniques

- **Un seul Worker** pour le site et l'API : un déploiement, pas de CORS en production, et le Worker n'est invoqué que pour `/`, `/api/*`, `sitemap.xml` et `robots.txt` (le reste est servi gratuitement par le CDN).
- **SQL direct (postgres.js) plutôt que l'API REST Supabase** : la logique critique vit dans PostgreSQL (transactions, contraintes), et les mêmes migrations sont testées localement avec PGlite, sans Docker.
- **Fonctions dans un schéma privé** (`studio_private`) : jamais exposées via l'API Data de Supabase. RLS activée sur toutes les tables ; seul le contenu vitrine est lisible avec la clé publique.
- **Administration via le Worker uniquement** : chaque appel vérifie le jeton Supabase Auth côté serveur **et** la liste blanche `admin_users`.
- **Contenu injecté dans le HTML** par le Worker (cache 60 s) : rendu immédiat, métadonnées SEO à jour, données structurées.
- **Polices auto-hébergées** (Fontsource) : aucun appel à Google Fonts.
- **Vidéos** : fichiers légers (≤ 8 Mo) dans Supabase Storage ou lien https externe (ex. hébergeur vidéo) pour limiter la bande passante.
- **Lighthouse (mesuré, pas estimé)** — build de production servi en local par `wrangler dev` (sans CDN), Lighthouse 12.8 :
  - ordinateur : Performance **96** (LCP 0,8 s) ;
  - mobile simulé : Accessibilité **100**, Bonnes pratiques **96**, SEO **100**, Performance **55 à 87** selon les mesures (FCP ≈ 2,6–2,9 s, LCP ≈ 3,0–3,7 s ; l'écart vient du temps de blocage, sensible à la charge de la machine qui faisait tourner simultanément la base locale, le Worker et Vite).
  - À re-mesurer en production (CDN Cloudflare, Brotli, vraies photos en WebP/AVIF) avec PageSpeed Insights.
