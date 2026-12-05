# Configuration de Supabase

Supabase fournit la base PostgreSQL, l'authentification de l'administrateur et le stockage des photos. L'offre **Free** suffit pour démarrer.

## 1. Créer le projet

1. Créez un compte sur https://supabase.com puis **New project**.
2. Région : la plus proche de vos clients (ex. *West EU (Paris)*).
3. Notez le **mot de passe de la base** (il sert dans `DATABASE_URL`).

## 2. Appliquer les migrations et les données de démonstration

### Option A — Éditeur SQL (le plus simple)

Dans **SQL Editor > New query**, collez puis exécutez **dans cet ordre** le contenu de :

1. `supabase/migrations/20261127000001_schema.sql`
2. `supabase/migrations/20261127000002_booking_functions.sql`
3. `supabase/migrations/20261127000003_security.sql`
4. `supabase/migrations/20261127000004_storage.sql`
5. `supabase/seed.sql` (données de démonstration : paramètres, horaires, prestations, équipements, galerie)

### Option B — Supabase CLI

```bash
npx supabase login
npx supabase link --project-ref <REF_DU_PROJET>
npx supabase db push            # applique supabase/migrations
```

Puis exécutez `supabase/seed.sql` dans l'éditeur SQL.

> Les migrations suivantes (évolutions futures) se créent dans `supabase/migrations/` avec un nom horodaté, puis s'appliquent de la même manière.

## 3. Créer le compte administrateur (aucune inscription publique)

1. **Authentication > Sign In / Providers** : désactivez **Allow new users to sign up**.
2. **Authentication > Users > Add user > Create new user** : e-mail + mot de passe robuste, cochez **Auto Confirm User**.
3. Autorisez ce compte dans l'administration (éditeur SQL) :

```sql
insert into public.admin_users (user_id, email)
select id, email from auth.users where email = 'proprietaire@nomdustudio.com';
```

Un utilisateur Supabase qui n'est **pas** dans `admin_users` est refusé par le serveur (HTTP 403), même s'il parvient à se connecter.

4. **Authentication > URL Configuration** :
   - *Site URL* : `https://www.nomdustudio.com`
   - *Redirect URLs* : `https://www.nomdustudio.com/admin` (lien « Mot de passe oublié »)

Retirer un administrateur : `delete from public.admin_users where email = '…';`

## 4. Récupérer les identifiants

| Où | Valeur | Variable |
|---|---|---|
| Project Settings > API (ou *Connect*) | Project URL | `SUPABASE_URL` (Worker) et `VITE_SUPABASE_URL` (build) |
| Project Settings > API Keys | Clé publique `anon` ou `sb_publishable_…` | `SUPABASE_ANON_KEY` et `VITE_SUPABASE_ANON_KEY` |
| Project Settings > API Keys | Clé `service_role` ou `sb_secret_…` | `SUPABASE_SERVICE_ROLE_KEY` (**secret**, Worker uniquement) |
| Bouton **Connect** > *Transaction pooler* | `postgresql://postgres.<ref>:<mot-de-passe>@aws-…pooler.supabase.com:6543/postgres` | `DATABASE_URL` (**secret**) |

**Ne mettez jamais** la clé `service_role` / `sb_secret_…` ni `DATABASE_URL` dans une variable `VITE_…` : elles seraient publiées dans le JavaScript du site.

## 5. Sécurité en place

- **RLS activée sur toutes les tables.** Avec la clé publique, seuls sont lisibles : prestations actives, options actives, équipements, galerie, portfolio, horaires et paramètres publics. Les réservations, téléphones, e-mails, notes, journaux de notifications et administrateurs sont **inaccessibles** (vérifié par les tests `tests/db`).
- Les fonctions métier sont dans le schéma privé `studio_private`, non exposé par l'API Data.
- Les paramètres `notifications` et `privacy` sont privés (`is_public = false`).
- Bucket `media` : lecture publique, écriture uniquement par le Worker (clé serveur), 8 Mo maximum, types WebP/AVIF/JPEG/PNG/MP4/WebM (SVG refusé). Le Worker vérifie en plus la signature binaire réelle des fichiers.

## 6. Accélérer la connexion (facultatif) : Hyperdrive

Hyperdrive (offre gratuite : 100 000 requêtes/jour) garde des connexions ouvertes vers Supabase et réduit la latence :

```bash
npx wrangler hyperdrive create studio-db --connection-string="postgresql://postgres.<ref>:<mot-de-passe>@aws-…pooler.supabase.com:5432/postgres"
```

Décommentez ensuite le bloc `hyperdrive` dans `wrangler.jsonc` avec l'identifiant retourné. Le Worker utilise automatiquement Hyperdrive s'il est présent, sinon `DATABASE_URL`.

## 7. Sauvegardes et conservation

- L'offre Free ne propose pas de sauvegardes téléchargeables automatiques : exportez régulièrement (**Database > Backups** ou `pg_dump`) si nécessaire.
- La tâche planifiée nocturne anonymise les réservations terminées/refusées/annulées/expirées après `privacy.retention_months` mois (24 par défaut, réglable dans `/admin > Paramètres`).
- Les projets Free sont mis en pause après une semaine d'inactivité. La tâche planifiée du Worker (toutes les 5 minutes) se connecte à la base ; vérifiez dans le tableau de bord Supabase que le projet reste actif.
