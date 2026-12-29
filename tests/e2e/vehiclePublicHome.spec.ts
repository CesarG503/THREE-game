import { test, expect } from '@playwright/test';

test('el inicio separa publicados, busca y muestra más', async ({ page }) => {
  await page.route('**/vehicle-public-home-check', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><div id="app"></div><script type="module">
    import { VehicleHome } from '/src/client/ui/vehicles/vehicleHome.ts';
    import { freshVehicle } from '/src/client/vehicles/vehicleTemplates.ts';
    const vehicle = freshVehicle('buggy'), item = (id) => ({ id, name: id, updatedAt: '2026-01-01', version: 1 });
    const studio = { definition: vehicle.definition, draft: { document: vehicle, dirty: false, canUndo: false }, targetId: null, library: [item('Propio')], publicLibrary: Array.from({length: 7}, (_, i) => item('Publicado ' + i)), savedPicture: e => e, picture: e => e, draftPicture: e => e, openPrefab: () => {}, peekAt: () => {}, tryOut: () => {}, refresh: () => render() };
    const home = new VehicleHome(studio, () => {}); function render() { document.querySelector('#app').replaceChildren(...home.build().filter(Boolean)); } render();
  </script>` }));
  await page.goto('/vehicle-public-home-check');
  await expect(page.getByRole('heading', { name: 'Para elegir' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar Publicado 4' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar Publicado 5' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ver 2 más' }).click();
  await expect(page.getByRole('button', { name: 'Editar Publicado 5' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Buscar vehículos publicados' }).fill('Publicado 6');
  await expect(page.getByRole('button', { name: 'Editar Publicado 6' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar Publicado 5' })).toHaveCount(0);
});
