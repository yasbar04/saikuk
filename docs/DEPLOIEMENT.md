# Déploiement sur Cloudflare et connexion du nom de domaine

Tout est hébergé sur **un seul Cloudflare Worker** (`studio-site`) : fichiers statiques du site + API + webhook + tâches planifiées. Offre **Workers Free** suffisante ; aucun abonnement requis.

## 1. Prérequis

- Compte Cloudflare (gratuit) : https://dash.cloudflare.com/sign-up
- Projet Supabase configuré : [SUPABASE.md](SUPABASE.md)
- Node.js 22+

```bash
npm install
npx wrangler login
```

## 2. Cloudflare Turnstile (anti-robot du formulaire)

Tableau de bord Cloudflare > **Turnstile** > *Add widget* :

- Hostnames : `nomdustudio.com`, `www.nomdustudio.com` (et `localhost` si vous testez en local avec les vraies clés)
- Mode : *Managed*
- **Site key** → `VITE_TURNSTILE_SITE_KEY` (publique) · **Secret key** → `TURNSTILE_SECRET_KEY` (secret)

En production, une réservation sans jeton Turnstile valide est refusée.

## 3. Variables non sensibles

Éditez `wrangler.jsonc > vars` :

```jsonc
"PUBLIC_SITE_URL": "https://www.nomdustudio.com",
"SUPABASE_URL": "https://<ref>.supabase.co",
"SUPABASE_ANON_KEY": "<clé publique anon / sb_publishable_…>",
"WHATSAPP_ENABLED": "false"   // "true" une fois WhatsApp configuré
```

## 4. Secrets (jamais dans le code ni dans Git)

```bash
npx wrangler secret put DATABASE_URL                 # Supabase, Transaction pooler (port 6543)
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY    # téléversement des photos
npx wrangler secret put TURNSTILE_SECRET_KEY
# WhatsApp (voir WHATSAPP.md)
npx wrangler secret put WHATSAPP_ACCESS_TOKEN
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID
npx wrangler secret put WHATSAPP_BUSINESS_ACCOUNT_ID
npx wrangler secret put WHATSAPP_ADMIN_PHONE_NUMBER
npx wrangler secret put WHATSAPP_VERIFY_TOKEN
npx wrangler secret put META_APP_SECRET
```

Les secrets sont chiffrés par Cloudflare et lisibles uniquement par le Worker. `npx wrangler secret list` affiche leurs noms.

## 5. Variables du frontend (publiques)

Créez `.env.production.local` (non versionné) :

```
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<clé publique>
VITE_TURNSTILE_SITE_KEY=<site key Turnstile>
```

## 6. Premier déploiement

```bash
npm run deploy      # tsc + vite build + wrangler deploy
```

Le site est accessible sur `https://studio-site.<votre-sous-domaine>.workers.dev`. Vérifiez :

- `/` affiche le site, `/api/health` renvoie `{"ok":true}` ;
- `/admin` : connexion avec le compte créé dans Supabase ;
- une réservation de test apparaît dans l'admin (WhatsApp « Simulé » tant que non activé).

Les **tâches planifiées** (`*/5 * * * *` et `0 3 * * *`) et la **limitation de débit** sont déployées automatiquement (voir `wrangler.jsonc`). Journaux en direct : `npx wrangler tail`.

## 7. Connecter le nom de domaine

### Cas A — domaine acheté chez Cloudflare Registrar (le plus simple)

1. Cloudflare > **Domain Registration > Register Domains** : achetez `nomdustudio.com` (prix coûtant, sans marge).
2. Le domaine est automatiquement ajouté à votre compte avec DNS Cloudflare.
3. Passez à l'étape « Rattacher le domaine au Worker ».

### Cas B — domaine acheté ailleurs (OVH, Gandi, IONOS, GoDaddy…)

1. Cloudflare > **Add a domain** (*Ajouter un site*) > saisissez `nomdustudio.com` > plan **Free**.
2. Cloudflare importe vos enregistrements DNS existants : vérifiez-les (notamment les enregistrements **MX** si vous avez des e-mails sur ce domaine).
3. Cloudflare affiche **deux serveurs de noms** (ex. `ada.ns.cloudflare.com`, `bob.ns.cloudflare.com`).
4. Chez votre registrar, remplacez les serveurs de noms actuels par ceux de Cloudflare (rubrique « Serveurs DNS » / « Nameservers »). Désactivez DNSSEC chez le registrar avant le changement (réactivable ensuite depuis Cloudflare).
5. Attendez la validation (de quelques minutes à 24 h) : le domaine passe à l'état **Active** dans Cloudflare.

### Rattacher le domaine au Worker

Dans `wrangler.jsonc`, décommentez puis adaptez :

```jsonc
"routes": [
  { "pattern": "www.nomdustudio.com", "custom_domain": true },
  { "pattern": "nomdustudio.com", "custom_domain": true }
],
```

puis `npm run deploy`. (Équivalent dans le tableau de bord : *Workers & Pages > studio-site > Settings > Domains & Routes > Add > Custom domain*.)

Cloudflare crée les enregistrements DNS et le **certificat HTTPS** automatiquement (quelques minutes). Activez *SSL/TLS > Edge Certificates > Always Use HTTPS*.

### Redirection vers un seul domaine principal

Domaine principal recommandé : `www.nomdustudio.com`.

Cloudflare > votre domaine > **Rules > Redirect Rules** > *Create rule* > modèle **« Redirect from Root to WWW »** (code 301, conserver le chemin et la requête). Pour l'inverse, utilisez le modèle « Redirect from WWW to Root » et adaptez `PUBLIC_SITE_URL`. Les Redirect Rules sont incluses dans le plan Free.

### Après le changement de domaine

- `wrangler.jsonc > vars > PUBLIC_SITE_URL` = URL principale, puis `npm run deploy`.
- `/admin > Paramètres > Référencement` : *URL du site* (canonique, sitemap, données structurées).
- Supabase > Authentication > URL Configuration : *Site URL* et *Redirect URLs*.
- Turnstile : hostnames du widget.
- Meta : URL du webhook `https://www.nomdustudio.com/api/webhooks/whatsapp`.
- Google Search Console : ajoutez le domaine et soumettez `https://www.nomdustudio.com/sitemap.xml`.

## 8. Déploiement automatique depuis GitHub

### Option 1 — GitHub Actions (fourni : `.github/workflows/ci.yml`)

À chaque push : vérification des types + tests. Sur `main` : build + déploiement.

1. Créez le dépôt GitHub et poussez le code :
   ```bash
   git add -A && git commit -m "Site STUDIO" && git branch -M main
   git remote add origin git@github.com:<compte>/<depot>.git && git push -u origin main
   ```
2. Cloudflare > *My Profile > API Tokens > Create Token* > modèle **Edit Cloudflare Workers** → secret GitHub `CLOUDFLARE_API_TOKEN`.
3. Identifiant de compte (barre latérale du tableau de bord) → secret GitHub `CLOUDFLARE_ACCOUNT_ID`.
4. GitHub > *Settings > Secrets and variables > Actions > Variables* : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_TURNSTILE_SITE_KEY`.

Les secrets du Worker (`wrangler secret put`) restent stockés chez Cloudflare : ils ne sont pas dans GitHub.

### Option 2 — Workers Builds (intégration Git de Cloudflare)

*Workers & Pages > studio-site > Settings > Builds > Connect* au dépôt GitHub. Commande de build : `npm run build` ; commande de déploiement : `npx wrangler deploy` ; variables `VITE_*` dans *Build variables*. N'activez qu'une seule des deux options.

## 9. Vidéo du hero

- Fichier ≤ 8 Mo (MP4 H.264 ou WebM, 1080p, 10–20 s en boucle, **sans piste audio**) téléversé depuis l'admin, **ou** lien https vers un fichier hébergé ailleurs.
- La vidéo n'est jamais chargée sur mobile, en mode économie de données ou si l'utilisateur a demandé à réduire les animations : l'image de remplacement est affichée.

## 10. Ce qui peut entraîner des frais

| Élément | Gratuit tant que… | Sinon |
|---|---|---|
| Workers | < 100 000 requêtes Worker/jour et 10 ms CPU/requête (les fichiers statiques ne comptent pas) | Les requêtes excédentaires échouent (pas de facturation sur le plan Free). Plan Paid : 5 $/mois. |
| Supabase | < 500 Mo de base, 1 Go de fichiers, 5 Go de trafic sortant/mois, projet actif chaque semaine | Pro : 25 $/mois |
| WhatsApp | — | Chaque message modèle (et, depuis le 01/10/2026, chaque message libre dans la fenêtre de 24 h) est facturé par Meta |
| Nom de domaine | — | Renouvellement annuel |

Aucun service payant n'est activé par ce projet.
