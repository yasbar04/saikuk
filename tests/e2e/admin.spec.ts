import { expect, test } from '@playwright/test';

test('administration : connexion, ajout manuel, accepter une demande', async ({ page, request }, info) => {
  // Une demande créée via l'API publique
  const service = '00000000-0000-4000-b000-000000000002';
  const d = new Date(Date.now() + (20 + Math.floor(Math.random() * 90)) * 86400000);
  while (d.getDay() === 0) d.setDate(d.getDate() + 1);
  const date = d.toISOString().slice(0, 10);
  const avail = await (await request.get(`/api/availability?service_id=${service}&date=${date}&duration=60`)).json();
  expect(avail.slots.length).toBeGreaterThan(0);

  await page.goto('/admin');
  await page.locator('input[type=password]').fill('wrong');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toBeVisible();

  await page.locator('input[type=password]').fill('dev-admin-local');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();

  await page.goto('/admin?tab=bookings');
  await page.getByRole('button', { name: 'Ajouter' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').first().selectOption({ label: 'Salle DJ – Pioneer XDJ-XZ' });
  await dialog.locator('input[type=date]').fill(date);
  const hour = (info.project.name === 'mobile' ? 15 : 11) + Math.floor(Math.random() * 4);
  await dialog.locator('input[type=time]').fill(`${hour}:${Math.random() < 0.5 ? '00' : '30'}`);
  await dialog.getByRole('combobox').nth(2).selectOption('pending');
  await dialog.getByLabel('Nom du client').fill('Client Admin E2E');
  await dialog.locator('input[type=tel]').fill(`+3361${Math.floor(1000000 + Math.random() * 8999999)}`);
  await dialog.getByRole('button', { name: 'Ajouter la réservation' }).click();

  const detail = page.getByRole('dialog', { name: /^[A-Z0-9]+-\d{6}$/ });
  await expect(detail).toContainText('Client Admin E2E');
  await detail.getByRole('button', { name: 'Accepter' }).click();
  await expect(detail.getByText('Confirmée').first()).toBeVisible();
});

test('API admin refusée sans authentification', async ({ request }) => {
  const r = await request.get('/api/admin/bookings');
  expect(r.status()).toBe(401);
});
