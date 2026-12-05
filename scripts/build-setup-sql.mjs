// Regroupe toutes les migrations + les données de départ dans un seul fichier
// à coller dans Supabase > SQL Editor : supabase/setup-complet.sql
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'supabase/migrations';
const parts = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((f) => `-- ===== ${f} =====\n${readFileSync(join(dir, f), 'utf8')}`);
parts.push(`-- ===== seed.sql =====\n${readFileSync('supabase/seed.sql', 'utf8')}`);
writeFileSync(
  'supabase/setup-complet.sql',
  `-- INSTALLATION COMPLÈTE (à exécuter une seule fois sur un projet Supabase vide)\n-- Généré par : node scripts/build-setup-sql.mjs\n\n${parts.join('\n\n')}`,
);
console.log('supabase/setup-complet.sql généré');
