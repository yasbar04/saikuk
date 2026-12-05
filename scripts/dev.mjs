// Lance l'environnement local complet : base PGlite + Worker (wrangler dev) + Vite.
// Site : http://localhost:5173 — Admin : http://localhost:5173/admin (jeton DEV_ADMIN_TOKEN de .dev.vars)
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import net from 'node:net';

if (!existsSync('.dev.vars')) {
  copyFileSync('.dev.vars.example', '.dev.vars');
  console.log('[dev] .dev.vars créé à partir de .dev.vars.example');
}
mkdirSync('dist', { recursive: true }); // requis par wrangler (fichiers statiques)

const children = [];
const run = (name, cmd, args) => {
  const child = spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  child.on('exit', (code) => {
    console.log(`[dev] ${name} arrêté (code ${code})`);
    shutdown();
  });
  children.push(child);
};
const shutdown = () => {
  for (const c of children) if (!c.killed) c.kill();
  process.exit(0);
};
process.on('SIGINT', shutdown);

const waitPort = (port) =>
  new Promise((resolve) => {
    const tryOnce = () => {
      const s = net.connect(port, '127.0.0.1', () => (s.end(), resolve()));
      s.on('error', () => setTimeout(tryOnce, 300));
    };
    tryOnce();
  });

run('base de données', 'node', ['scripts/dev-db.mjs', ...process.argv.slice(2)]);
await waitPort(54329);
run('worker', 'npx', ['wrangler', 'dev', '--port', '8787', '--ip', '127.0.0.1', '--show-interactive-dev-session=false']);
await waitPort(8787);
run('vite', 'npx', ['vite', '--host', '127.0.0.1']);
