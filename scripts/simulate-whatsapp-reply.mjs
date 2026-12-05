// MODE SIMULATION — simule la réponse du propriétaire sur WhatsApp, sans Meta.
// Envoie au webhook local un événement signé exactement comme Meta le ferait
// (en-tête X-Hub-Signature-256 calculé avec META_APP_SECRET de .dev.vars).
//
// Usage : npm run simulate:reply -- STUDIO-000001 accepter
//         npm run simulate:reply -- STUDIO-000001 refuser
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const [reference, action = 'accepter', url = 'http://127.0.0.1:8787/api/webhooks/whatsapp'] = process.argv.slice(2);
if (!reference || !['accepter', 'refuser'].includes(action)) {
  console.error('Usage : npm run simulate:reply -- <REFERENCE> <accepter|refuser>');
  process.exit(1);
}

const vars = Object.fromEntries(
  readFileSync('.dev.vars', 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const secret = vars.META_APP_SECRET;
const owner = (vars.WHATSAPP_ADMIN_PHONE_NUMBER ?? '').replace(/\D/g, '');
if (!secret || !owner) {
  console.error('META_APP_SECRET et WHATSAPP_ADMIN_PHONE_NUMBER doivent être définis dans .dev.vars');
  process.exit(1);
}

const payload = JSON.stringify({
  object: 'whatsapp_business_account',
  entry: [
    {
      id: 'SIMULATION',
      changes: [
        {
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            contacts: [{ wa_id: owner }],
            messages: [{ id: `wamid.SIM-${randomUUID()}`, from: owner, type: 'text', timestamp: `${Math.floor(Date.now() / 1000)}`, text: { body: `${action} ${reference}` } }],
          },
        },
      ],
    },
  ],
});
const signature = createHmac('sha256', secret).update(payload).digest('hex');
const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${signature}` }, body: payload });
console.log(`Webhook : HTTP ${res.status} — ${await res.text()}`);
console.log('Consultez le statut dans /admin et le message d’accusé de réception dans les journaux du Worker.');
