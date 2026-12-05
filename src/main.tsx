import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';

// Deux interfaces : le site public (/) et l'administration (/admin), chargée
// à la demande pour ne pas alourdir la page d'accueil.
import PublicSite from './PublicSite';
const AdminApp = lazy(() => import('./admin/AdminApp'));

const isAdmin = window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/');

if (isAdmin) {
  const meta = document.createElement('meta');
  meta.name = 'robots';
  meta.content = 'noindex, nofollow';
  document.head.appendChild(meta);
  document.title = 'Administration';
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<div className="min-h-[100svh] bg-ink" />}>{isAdmin ? <AdminApp /> : <PublicSite />}</Suspense>
  </StrictMode>,
);
