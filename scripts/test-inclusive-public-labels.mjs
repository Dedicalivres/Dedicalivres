import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const playwright = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { chromium } = playwright.default || playwright;

const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'https://dedicalivres.fr';
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
});
try {
  for (const width of [320, 390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
      const relative = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
      const file = path.resolve(root, '.' + relative);
      if (!file.startsWith(root)) return route.abort();
      try { await route.fulfill({ path: file, body: await fs.readFile(file) }); }
      catch { await route.fulfill({ status: 404, body: 'Fichier local absent' }); }
    });
    try {
      const page = await context.newPage();
      await page.goto(origin + '/');
      const menu = page.getByRole('link', { name: 'Autrices et auteurs', exact: true }).first();
      assert.equal(await menu.getAttribute('href'), '/auteurs/');
      await page.goto(origin + '/auteurs/');
      assert.equal(await page.locator('h1').innerText(), 'Autrices et auteurs publiés');
      const cards = page.locator('.author-index-card');
      assert.ok(await cards.count() > 0);
      assert.equal(await cards.getByRole('link', { name: 'Voir la fiche', exact: true }).count(), await cards.count());
      const camille = cards.filter({ has: page.getByRole('heading', { name: 'Camille Chardonnier', exact: true }) });
      await camille.getByRole('link', { name: 'Voir la fiche', exact: true }).click();
      assert.equal(new URL(page.url()).pathname, '/auteurs/camille-chardonnier/');
      assert.equal(await page.locator('h1').innerText(), 'Camille Chardonnier');
      assert.equal(await page.getByRole('link', { name: 'Autrices et auteurs', exact: true }).first().getAttribute('href'), '/auteurs/');
      await page.goto(origin + '/author-contribute.html');
      assert.equal(await page.locator('option[value="author"]').innerText(), 'Autrice ou auteur');
      await page.goto(origin + '/soumettre.html');
      assert.equal(await page.locator('input[name="registration_audience"][value="author"]').evaluate(el => el.parentElement.textContent.trim()), 'Autrice ou auteur');
      await page.goto(origin + '/hotte-noel/#auteurs');
      assert.equal(await page.locator('nav.main-nav a[href="#auteurs"]').innerText(), 'Pour les autrices et auteurs');
      assert.equal(await page.locator('#auteurs input[name="author"]').count(), 1);
    } finally { await context.close(); }
  }
  console.log('PASS : accueil, annuaire, fiche Camille, formulaires, Hotte (320, 390, 1280 px ; réseau externe bloqué).');
} finally { await browser.close(); }
