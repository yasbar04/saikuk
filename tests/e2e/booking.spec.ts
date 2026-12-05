import { expect, test, type Page } from '@playwright/test';

async function openFirstService(page: Page) {
  await page.goto('/');
  await page.locator('#prestations').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /Réserver : Studio d.enregistrement/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

test('page d’accueil : sections, navigation et SEO', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toContainText('Votre son.');
  for (const id of ['accueil', 'studio', 'equipements', 'prestations', 'galerie', 'contact']) {
    await expect(page.locator(`#${id}`)).toBeAttached();
  }
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.+/);
  const robots = await page.request.get('/robots.txt');
  expect(await robots.text()).toContain('Disallow: /admin');
  const sitemap = await page.request.get('/sitemap.xml');
  expect(await sitemap.text()).toContain('<urlset');
});

test('réservation complète en 4 étapes', async ({ page }, info) => {
  await openFirstService(page);
  await page.getByRole('button', { name: '2 heures' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();

  await page.getByRole('button', { name: 'Mois suivant' }).click();
  // jour différent selon le projet pour éviter les conflits entre exécutions
  const offset = info.project.name === 'mobile' ? 6 : 2;
  const days = page.locator('[role=gridcell]:not([disabled])');
  await expect(days.first()).toBeVisible();
  await days.nth(Math.min(offset + Math.floor(Math.random() * 8), (await days.count()) - 1)).click();
  const slots = page.locator('[aria-label="Heure de début"] [role=radio]');
  await expect(slots.first()).toBeVisible();
  const count = await slots.count();
  await slots.nth(Math.floor(Math.random() * Math.min(count, 5))).click();
  await page.getByRole('button', { name: 'Continuer' }).click();

  // validation côté navigateur
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByText('Indiquez votre prénom et votre nom')).toBeVisible();

  await page.getByLabel('Prénom et nom').fill('Client E2E');
  await page.locator('input[type=tel]').fill(`6 ${Math.floor(10000000 + Math.random() * 89999999)}`);
  await page.locator('label', { hasText: "J'accepte les" }).click({ position: { x: 8, y: 8 } });
  await page.getByRole('button', { name: 'Continuer' }).click();

  await expect(page.getByRole('heading', { name: 'Récapitulatif' })).toBeVisible();
  const send = page.getByRole('button', { name: 'Envoyer ma demande de réservation' });
  await expect(send).toBeEnabled({ timeout: 20_000 }); // Turnstile (clé de test)
  await send.click();
  await expect(page.getByTestId('booking-reference')).toHaveText(/^[A-Z0-9]+-\d{6}$/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Demande enregistrée', level: 3 })).toBeVisible();
});

test('les textes légaux s’ouvrent sans changer de page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Conditions de réservation' }).click();
  await expect(page.getByRole('dialog')).toContainText('CONDITIONS DE RÉSERVATION');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(new URL(page.url()).pathname).toBe('/');
});

test('menu mobile', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile uniquement');
  await page.goto('/');
  await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
  await page.locator('#menu-mobile').getByRole('link', { name: /Prestations/ }).click();
  await expect(page.locator('#menu-mobile')).toBeHidden();
});
