# Configuration de WhatsApp Business Cloud API (Meta)

Le site utilise **uniquement l'API officielle WhatsApp Business Cloud de Meta** (Graph API), sans Twilio, sans intermédiaire et sans automatisation de WhatsApp Web.

Fonctionnement :

1. Un client envoie une demande sur le site.
2. Le Worker envoie au **numéro du propriétaire** un message modèle avec les boutons **Accepter** / **Refuser**.
3. Le propriétaire appuie sur un bouton ; Meta appelle le webhook `/api/webhooks/whatsapp`.
4. Le Worker vérifie la signature, le numéro de l'expéditeur, la validité de la demande, puis confirme ou refuse la réservation (et libère le créneau en cas de refus).
5. Facultatif : le client reçoit la confirmation ou le refus (s'il y a consenti et si l'option est activée).

Tant que `WHATSAPP_ENABLED` n'est pas `true`, tout fonctionne en **mode simulation** (aucun appel à Meta, messages affichés dans les journaux du Worker, statut « Simulé » dans l'admin).

> Documentation de référence (vérifiée en novembre 2026, Graph API **v26.0**) :
> https://developers.facebook.com/docs/whatsapp/cloud-api — webhooks : https://developers.facebook.com/docs/graph-api/webhooks/getting-started — tarifs : https://developers.facebook.com/docs/whatsapp/pricing

## 1. Prérequis

- Un compte **Meta Business** (https://business.facebook.com).
- Un **numéro de téléphone expéditeur** dédié à l'API (il ne peut pas être utilisé en parallèle dans l'application WhatsApp standard). Pour les essais, Meta fournit un numéro de test.
- Le **numéro du propriétaire** qui reçoit les demandes : son WhatsApp habituel (ou WhatsApp Business). Il est configuré séparément (`WHATSAPP_ADMIN_PHONE_NUMBER`).

## 2. Créer l'application Meta

1. https://developers.facebook.com/apps > **Créer une app** > cas d'usage *Connecter avec les clients via WhatsApp* (type Business), rattachée à votre portefeuille Business.
2. Dans **WhatsApp > Configuration de l'API** :
   - notez le **Phone number ID** → `WHATSAPP_PHONE_NUMBER_ID`
   - notez le **WhatsApp Business Account ID** → `WHATSAPP_BUSINESS_ACCOUNT_ID`
   - en phase de test, ajoutez le numéro du propriétaire comme **destinataire autorisé**.
3. **Paramètres de l'app > Général** : copiez la **Clé secrète** → `META_APP_SECRET`.
4. Ajoutez puis vérifiez votre vrai numéro expéditeur quand vous êtes prêt (WhatsApp Manager > Numéros de téléphone), et faites valider votre entreprise si Meta le demande.

## 3. Jeton d'accès permanent

Le jeton temporaire affiché dans la console expire en 24 h. Pour la production :

1. **Business Settings > Utilisateurs > Utilisateurs système** > *Ajouter* (rôle Admin).
2. *Ajouter des actifs* : l'application et le compte WhatsApp (contrôle total).
3. *Générer un jeton* avec les autorisations `whatsapp_business_messaging` et `whatsapp_business_management`, expiration *Jamais*.
4. → `WHATSAPP_ACCESS_TOKEN` (secret Cloudflare, jamais dans le frontend).

## 4. Créer le modèle de notification du propriétaire

WhatsApp Manager > **Modèles de message** > *Créer un modèle* :

- **Catégorie** : *Utility* (Meta peut la reclasser ; une notification de réservation transactionnelle relève normalement d'Utility).
- **Nom** : `studio_nouvelle_reservation` → `WHATSAPP_BOOKING_TEMPLATE_NAME`
- **Langue** : Français (`fr`) → `WHATSAPP_TEMPLATE_LANGUAGE`
- **Type de variables** : **Nom** (paramètres nommés)
- **Corps** (copier tel quel) :

```
🎙️ *NOUVELLE RÉSERVATION — {{studio}}*

Référence : {{reference}}

👤 Client : {{client}}
🎤 Nom d'artiste : {{artist}}
📞 Téléphone : {{phone}}
🎵 Prestation : {{service}}
📅 Date : {{date}}
🕐 Horaire : {{time}}
⏱️ Durée : {{duration}}
👥 Participants : {{participants}}
🎚️ Ingénieur du son : {{engineer}}
💰 Montant total : {{total}}

📝 Projet : {{project}}
🔗 Détails : {{admin_url}}

Statut : En attente de confirmation.
```

- **Boutons** : *Réponse rapide* **Accepter**, puis *Réponse rapide* **Refuser** (dans cet ordre).
- Exemples demandés par Meta : STUDIO, STUDIO-000125, Jean Dupont, JD Music, +33612345678, Enregistrement vocal, 15 décembre 2026, 14h00 – 17h00, 3 heures, 2, Oui, 180 €, Enregistrement d'un single., https://www.nomdustudio.com/admin?booking=…

Le Worker envoie les valeurs nettoyées (pas de retour à la ligne, texte limité) et attache à chaque bouton un *payload* `BOOKING_ACCEPT:<id>` / `BOOKING_REJECT:<id>`.

**Solution de secours** : le propriétaire peut aussi répondre par écrit `ACCEPTER STUDIO-000125` ou `REFUSER STUDIO-000125`.

### Modèles clients (facultatifs)

Pour notifier les clients ayant donné leur consentement, créez deux modèles *Utility* en français, variables **nommées** `{{customer_name}}`, `{{studio}}`, `{{reference}}`, `{{date}}`, `{{time}}`, par exemple :

- `studio_reservation_confirmee` : « Bonjour {{customer_name}}, votre session chez {{studio}} est confirmée ({{reference}}) : {{date}}, {{time}}. À bientôt ! »
- `studio_reservation_refusee` : « Bonjour {{customer_name}}, nous ne pouvons malheureusement pas accueillir votre demande {{reference}} du {{date}} ({{time}}). Contactez-nous pour trouver un autre créneau. »

Puis renseignez `WHATSAPP_CUSTOMER_CONFIRMED_TEMPLATE` et `WHATSAPP_CUSTOMER_REJECTED_TEMPLATE`, et activez l'option dans **/admin > Paramètres > Notifications WhatsApp aux clients**.

## 5. Configurer le webhook

1. Choisissez un jeton de vérification aléatoire (ex. `openssl rand -hex 24`) → `WHATSAPP_VERIFY_TOKEN`.
2. Déployez le site avec ce secret (voir [DEPLOIEMENT.md](DEPLOIEMENT.md)).
3. App Meta > **WhatsApp > Configuration > Webhook** :
   - *URL de rappel* : `https://www.nomdustudio.com/api/webhooks/whatsapp`
   - *Jeton de vérification* : la valeur de `WHATSAPP_VERIFY_TOKEN`
   - *Vérifier et enregistrer* (Meta appelle `GET` avec `hub.mode`, `hub.verify_token`, `hub.challenge`).
4. Abonnez le champ **messages** (il transporte les réponses et les statuts de remise).

Chaque appel `POST` est authentifié par l'en-tête `X-Hub-Signature-256` (HMAC SHA-256 du corps avec `META_APP_SECRET`). Une signature absente ou invalide est rejetée (401).

## 6. Secrets et activation

```bash
npx wrangler secret put WHATSAPP_ACCESS_TOKEN
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID
npx wrangler secret put WHATSAPP_BUSINESS_ACCOUNT_ID
npx wrangler secret put WHATSAPP_ADMIN_PHONE_NUMBER     # ex. +33612345678 (propriétaire)
npx wrangler secret put WHATSAPP_VERIFY_TOKEN
npx wrangler secret put META_APP_SECRET
```

Dans `wrangler.jsonc > vars` : `WHATSAPP_ENABLED` → `"true"`, puis `npm run deploy`.

Test : faites une réservation sur le site ; le propriétaire doit recevoir le message, et l'admin afficher la notification « Envoyé » puis « Remis » / « Lu ».

## 7. Gestion des erreurs

| Situation | Comportement |
|---|---|
| Erreur temporaire (réseau, HTTP 5xx, 429, codes 131000, 131016, 130429…) | Nouvelle tentative automatique : 1, 5, 15, 60, 180 min (5 tentatives max) |
| Erreur définitive (jeton invalide, modèle refusé…) | Statut « Échec » + message d'erreur ; bouton **Renvoyer** dans le détail de la réservation |
| Événement webhook reçu plusieurs fois | Traité une seule fois (table `webhook_events`) |
| Double clic sur « Accepter » | Sans effet (transition déjà appliquée) |
| Demande expirée puis « Accepter » | Refusé ; confirmation possible depuis l'admin après nouvelle vérification de disponibilité |
| Message d'un autre numéro | Ignoré |

Une erreur WhatsApp ne supprime **jamais** une réservation : la notification est enregistrée dans la même transaction que la réservation, puis envoyée.

## 8. Coûts (à vérifier sur la page tarifs de Meta)

- Chaque **notification au propriétaire** est un message modèle *Utility* facturé par Meta (tarif selon le pays du destinataire).
- Depuis le **1er octobre 2026**, les messages libres envoyés dans la fenêtre de service de 24 h sont aussi facturés. C'est pourquoi :
  - l'accusé de réception envoyé au propriétaire après « Accepter »/« Refuser » est **désactivé par défaut** (`WHATSAPP_OWNER_ACK_ENABLED=false`) ;
  - les notifications clients sont **désactivées par défaut** (option dans l'admin).
- Le bouton « Nous contacter sur WhatsApp » du site utilise un simple lien `wa.me` : il ne passe pas par l'API et n'entraîne aucun coût.

## 9. Mode simulation

- Production : laissez `WHATSAPP_ENABLED="false"` tant que la configuration Meta n'est pas terminée — les réservations fonctionnent, l'admin affiche « Simulé ».
- Local : `npm run simulate:reply -- STUDIO-000001 accepter` envoie au webhook local un événement signé identique à celui de Meta.
- Tests automatisés : l'API Meta est simulée ; aucun message réel n'est envoyé.
