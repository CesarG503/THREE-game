import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// In-memory rooms import server validators but do not use the platform database.
process.env.DATABASE_URL ??= 'postgresql://test:test@127.0.0.1:1/test';

// Full production Game/DOM/Three/Rapier. Only remote services and route bootstrap are isolated.
const html = readFileSync('index.html', 'utf8').replace(/<script[^>]*src="\/src\/client\/main.ts"[^>]*><\/script>/, `<script type="module">
import '/packages/ui-theme-vanilla/src/install.ts';
import { Game } from '/src/client/Game.ts';
import { Router } from '/src/client/routing/Router.ts';
const router = new Router(); router.currentRoute = { mode: 'editor', roomId: 'E2E' };
const init = Game.prototype.initGame;
Game.prototype.initGame = function() {
  init.call(this);
  this.sceneManager.renderer.setPixelRatio(0.25);
  this.sceneManager.renderer.shadowMap.enabled = false;
};
// This fixture bypasses main.ts, which normally dismisses the route cover.
document.getElementById('viper-route-loading')?.remove();
window.game = new Game(router);
</script>`);

async function openEditor(page: import('@playwright/test').Page) {
  // The editor fixture does not need Vite hot reload.
  await page.routeWebSocket(/:4178\/\?token=/, socket => socket.send(JSON.stringify({ type: 'connected' })));
  page.on('console', msg => console.log('BROWSER:', msg.text()));
  page.on('pageerror', err => console.log('PAGE ERROR:', err.message));
  await page.route('**/api/**', route => route.fulfill({ json: { assets: [], prefabs: [], maps: [] } }));
  await page.route('**/editor/E2E', route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto('/editor/E2E', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!(window as any).game?.interaction && !!(window as any).game?.constructionMenu);
}

test.beforeEach(({ page }) => openEditor(page));

const state = (page: any) => page.evaluate(() => {
  const g = (window as any).game;
  return { state: g.interaction.state, h: g.editorExplorer.isVisible, e: g.constructionMenu.isVisible,
    inspector: g.objectInspector.isVisible, locked: !!document.pointerLockElement, paused: g.cameraController.isPaused,
    attack: g.inputManager.keys.attack };
});

test('road editor uses offline icons and distinguishes fields from the sidebar', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.createNewRoadTrack());
  const editor = page.locator('#road-track-editor');
  await expect(editor.locator('.road-readout [data-vp-icon-alias="mapPin"] svg')).toBeAttached();
  await expect(editor.locator('.road-canvas')).toHaveAttribute('data-vp-icons', '');
  const dimensions = editor.getByRole('tab', { name: 'Dimensiones' });
  await expect(editor.locator('.road-tabs .vp-icon')).toHaveCount(9);
  const icon = dimensions.locator('.vp-icon');
  expect(await icon.evaluate(el => Number(getComputedStyle(el).opacity))).toBeLessThan(1);
  await dimensions.click();
  await expect(icon).toHaveCSS('opacity', '1');
  const slider = editor.getByRole('slider').first();
  const fill = () => slider.evaluate(el => el.style.getPropertyValue('--vp-range-pct'));
  const initial = await fill();
  expect(initial).toMatch(/%$/);
  await slider.press('ArrowRight');
  expect(await fill()).not.toBe(initial);
  await editor.getByRole('tab', { name: 'Textura y Bordes' }).click();
  await editor.locator('.road-fields [data-vp-icon-alias="flag"]').scrollIntoViewIfNeeded();
  await expect(editor.locator('.road-fields [data-vp-icon-alias="flag"] svg')).toBeAttached();
  const input = editor.locator('.road-fields .vp-input').first();
  const background = await editor.locator('.road-sidebar').evaluate(el => getComputedStyle(el).backgroundColor);
  await expect(input).not.toHaveCSS('background-color', background);
  await expect(editor.locator('.road-fields')).not.toContainText(/\p{Extended_Pictographic}/u);
});

test('road editor keeps the active tool, geometry and zoom across service theme changes', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.createNewRoadTrack());
  const editor = page.getByRole('dialog', { name: 'Editor de calles y pistas' });
  await editor.getByRole('button', { name: 'Óvalo' }).click();
  await editor.getByRole('tab', { name: 'Textura y Bordes' }).click();
  await editor.getByRole('button', { name: 'Acercar' }).click();
  const state = await page.evaluate(async () => {
    const path = '/packages/ui-engine/src/core.ts';
    const { systemThemes } = await import(path);
    const road = (window as any).game.roadTrackEditor;
    const { canvas, zoom, historyIndex } = road;
    const settings = JSON.stringify(road.settings);
    systemThemes.register({
      schemaVersion: 1, id: 'road-test', extends: 'vanilla', name: 'Road test', version: '1',
      tokens: { '--vp-panel-3': '#132435' }, styles: '',
    });
    systemThemes.activate('road-test');
    return {
      sameCanvas: canvas.isConnected && canvas === road.canvas,
      sameEdit: settings === JSON.stringify(road.settings) && historyIndex === road.historyIndex,
      sameZoom: zoom === road.zoom,
      color: getComputedStyle(road.leftSidebar).backgroundColor,
    };
  });
  expect(state).toEqual({ sameCanvas: true, sameEdit: true, sameZoom: true, color: 'rgb(19, 36, 53)' });
  await expect(editor.getByRole('tab', { selected: true })).toHaveText('Textura y Bordes');
  await page.setViewportSize({ width: 390, height: 850 });
  await expect(editor.getByRole('tab', { selected: true })).toBeInViewport();
  await expect(editor.locator('.road-canvas')).toBeInViewport();
  const play = editor.getByRole('button', { name: 'Probar circuito' });
  await play.click();
  await expect(play).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(play).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();
});

test('road transform controls open with H/right click and retain physics after map reload', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.createNewRoadTrack());
  const panel = page.locator('#road-track-editor');
  await expect(panel).toBeVisible();
  await page.keyboard.press('h');
  await expect(panel.getByText('ROTACIÓN (GRADOS)', { exact: true })).toBeVisible();
  const inputs = panel.getByRole('region', { name: /Posición y rotación/ }).getByRole('spinbutton');
  await expect(inputs).toHaveCount(6);
  for (const [index, value] of ['240', '12.78', '-125', '20', '45', '-15'].entries()) {
    await inputs.nth(index).fill(value);
    await inputs.nth(index).press('Tab');
  }
  await panel.getByRole('button', { name: '+X', exact: true }).click();
  await expect(inputs.first()).toHaveValue('240.50');
  await panel.getByRole('button', { name: '+90°', exact: true }).nth(1).click();
  await expect(inputs.nth(4)).toHaveValue('135.0');
  await panel.getByText('Trazado', { exact: true }).click();
  await panel.locator('canvas').first().click({ button: 'right', position: { x: 100, y: 100 } });
  await expect(panel.getByText('ROTACIÓN (GRADOS)', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/road-transform-controls.png' });

  const result = await page.evaluate(() => {
    const g = (window as any).game;
    const editor = g.constructionMenu.roadTrackEditor;
    editor.syncToRoadObject();
    editor.close();
    const before = editor.currentRoad;
    const saved = JSON.parse(JSON.stringify(g.saveMap()));
    g.loadMap(saved);
    const loaded = g.sceneManager.scene.children.find((o: any) => o.userData.isRoadTrack);
    const body = loaded.userData.rigidBody;
    return {
      position: loaded.position.toArray(), expected: before.position.toArray(),
      rotation: loaded.quaternion.toArray(), bodyRotation: Object.values(body.rotation()),
      bodyPosition: Object.values(body.translation()),
      geometryMatches: JSON.stringify(Array.from(loaded.geometry.attributes.position.array)) === JSON.stringify(Array.from(before.geometry.attributes.position.array))
    };
  });
  expect(result.position).toEqual(result.expected);
  expect(result.geometryMatches).toBe(true);
  result.bodyPosition.forEach((v: number, i: number) => expect(v).toBeCloseTo(result.position[i], 4));
  result.bodyRotation.forEach((v: number, i: number) => expect(v).toBeCloseTo(result.rotation[i], 4));
});

test('H/E, Escape priority, input focus, real pointer lock and canvas clicks', async ({ page }) => {
  await page.evaluate(() => { (window as any).game.cameraController.isFirstPerson = true; });
  await page.mouse.click(900, 600);
  await expect.poll(async () => (await state(page)).locked).toBe(true);
  await page.keyboard.press('h');
  await expect.poll(async () => (await state(page)).locked).toBe(false);
  await expect.poll(async () => (await state(page)).h).toBe(true);
  await page.mouse.click(900, 600);
  expect((await state(page)).locked).toBe(false);
  expect((await state(page)).attack).toBe(false);
  await page.keyboard.press('e');
  expect((await state(page)).e).toBe(true);
  await page.keyboard.press('Escape');
  expect(await state(page)).toMatchObject({ e: false, h: true, paused: false, locked: false });
  const input = page.locator('#editor-hierarchy-explorer input').first();
  await input.fill(''); await input.press('h'); await input.press('e'); await input.press('w');
  expect(await input.inputValue()).toBe('hew');
  expect(await page.evaluate(() => (window as any).game.inputManager.keys.forward)).toBe(false);
  await input.press('Escape');
  expect((await state(page)).h).toBe(true);
  await page.keyboard.press('h');
  expect(await state(page)).toMatchObject({ h: false, locked: false });
  await page.mouse.click(900, 600);
  await expect.poll(async () => (await state(page)).locked).toBe(true);
});

test('Explorer contains deep trees across resize, scrolling, hide and reopen', async ({ page }) => {
  await page.evaluate(() => {
    const g = (window as any).game;
    let parent = null;
    for (let i = 0; i < 45; i++) {
      const group = g.editorHierarchy.createGroup(`Nuevo Grupo ${i}`, parent);
      parent = group.id;
    }
  });
  await page.keyboard.press('h');
  for (const size of [{ width: 1280, height: 800 }, { width: 600, height: 420 }, { width: 300, height: 240 }]) {
    await page.setViewportSize(size);
    const box = await page.locator('#editor-hierarchy-explorer').boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
    const overflow = await page.evaluate(() => {
      const panel = document.getElementById('editor-hierarchy-explorer')!;
      return Array.from(panel.querySelectorAll('div')).some(el => el.scrollHeight > el.clientHeight && ['auto', 'scroll'].includes(getComputedStyle(el).overflowY));
    });
    expect(overflow).toBe(true);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator('#editor-hierarchy-explorer').hover();
  await page.mouse.wheel(0, 2000);
  await page.keyboard.press('h'); await page.keyboard.press('h');
  await expect(page.locator('#editor-hierarchy-explorer')).toBeVisible();
  await page.screenshot({ path: 'test-results/explorer-contained.png' });
});

test('selection opens Inspector without placing; closing stacked panels preserves free cursor', async ({ page }) => {
  await page.evaluate(async () => {
    const g = (window as any).game;
    const THREE = await import('/node_modules/three/build/three.module.js' as string);
    const pos = g.sceneManager.camera.position.clone().add(g.sceneManager.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(4));
    g._loadSingleMapObject({ uuid: 'e2e-wall', type: 'wall', color: 0x44aaff, originalScale: { x: 2, y: 2, z: 1 }, pos, rot: { x: 0, y: 0, z: 0 } });
    // Slot 1 contains a wall. Choose an empty hand to test selection, not building.
    g.inventoryManager.selectSlot(8);
    g.__uses = 0; g.useCurrentItem = () => g.__uses++;
  });
  await page.keyboard.press('h');
  await page.mouse.click(640, 400);
  await expect.poll(async () => (await state(page)).inspector).toBe(true);
  expect(await page.evaluate(() => (window as any).game.__uses)).toBe(0);
  await page.keyboard.press('e'); await page.keyboard.press('Escape');
  expect(await state(page)).toMatchObject({ e: false, inspector: true, h: true, locked: false, paused: false });
  await page.keyboard.press('Escape');
  expect(await state(page)).toMatchObject({ inspector: false, h: true, locked: false, paused: false });
  await page.keyboard.press('Escape');
  expect(await state(page)).toMatchObject({ h: false, locked: false, paused: false });
});

test('native tree drag reparenting releases ownership and survives close/reopen', async ({ page }) => {
  await page.evaluate(() => {
    const g = (window as any).game;
    g.editorHierarchy.createGroup('Drag source', null, 'drag-source');
    g.editorHierarchy.createGroup('Drop target', null, 'drop-target');
  });
  await page.keyboard.press('h');
  const rows = page.locator('#editor-hierarchy-explorer [draggable="true"]');
  await rows.filter({ hasText: 'Drag source' }).dragTo(rows.filter({ hasText: 'Drop target' }));
  await expect.poll(() => page.evaluate(() => (window as any).game.editorHierarchy.getNode('drag-source').parentId)).toBe('drop-target');
  expect((await state(page)).state).not.toBe('tree-drag');
  await page.keyboard.press('h'); await page.keyboard.press('h');
  expect((await state(page)).locked).toBe(false);
  await expect(rows.filter({ hasText: 'Drag source' })).toBeVisible();
});

test('held H does not toggle repeatedly; losing focus clears movement and stale drag state', async ({ page }) => {
  await page.keyboard.down('h'); await page.keyboard.down('h'); await page.keyboard.up('h');
  expect((await state(page)).h).toBe(true);
  await page.keyboard.press('h');
  await page.keyboard.down('w');
  expect(await page.evaluate(() => (window as any).game.inputManager.keys.forward)).toBe(true);
  // DOM blur notification is synthetic here; keyboard and subsequent UI actions are native.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  expect(await page.evaluate(() => (window as any).game.inputManager.keys.forward)).toBe(false);
  await page.keyboard.up('w');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.keyboard.press('h');
  expect((await state(page)).h).toBe(true);
});

test('real transform handle owns the drag; E finalizes it without leaving input disabled', async ({ page }) => {
  await page.evaluate(async () => {
    const g = (window as any).game;
    const THREE = await import('/node_modules/three/build/three.module.js' as string);
    const pos = g.sceneManager.camera.position.clone().add(g.sceneManager.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(6));
    g._loadSingleMapObject({ uuid: 'gizmo-wall', type: 'wall', color: 0x44aaff, originalScale: { x: 2, y: 2, z: 1 }, pos, rot: { x: 0, y: 0, z: 0 } });
    g.editorExplorer.show();
    g.editorExplorer.selectNode('gizmo-wall');
  });
  const handle = await page.evaluate(async () => {
    const g = (window as any).game;
    const THREE = await import('/node_modules/three/build/three.module.js' as string);
    const gizmo = g.objectInspector.transformGizmo;
    gizmo.update(); gizmo.helper.updateMatrixWorld(true);
    const picker = gizmo.controls._gizmo.picker.translate.children.find((m: any) => m.name === 'X');
    picker.geometry.computeBoundingBox();
    const point = picker.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(picker.matrixWorld).project(g.sceneManager.camera);
    return { x: (point.x + 1) * innerWidth / 2, y: (1 - point.y) * innerHeight / 2 };
  });
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await expect.poll(async () => (await state(page)).state).toBe('gizmo-drag');
  await page.mouse.move(handle.x + 50, handle.y + 15, { steps: 8 });
  await page.keyboard.press('e');
  await page.mouse.up();
  expect((await state(page)).e).toBe(true);
  expect(await page.evaluate(() => !!(window as any).game.objectInspector.transformGizmo.dragState)).toBe(false);
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => (window as any).game.inputManager.enabled)).toBe(true);
  expect((await state(page)).locked).toBe(false);
});

test('comprehensive: movement with H open, coupling mode top boxes, and full group duplication', async ({ page }) => {
  // 1. Verificar movimiento con H abierto
  await page.keyboard.press('h');
  expect((await state(page)).h).toBe(true);
  expect((await state(page)).locked).toBe(false);

  // WASD debe registrarse con H abierto
  await page.keyboard.down('w');
  expect(await page.evaluate(() => (window as any).game.inputManager.keys.forward)).toBe(true);
  await page.keyboard.up('w');
  expect(await page.evaluate(() => (window as any).game.inputManager.keys.forward)).toBe(false);

  // Clic en canvas no dispara ataque
  await page.mouse.click(800, 500);
  expect(await page.evaluate(() => (window as any).game.inputManager.keys.attack)).toBe(false);

  // 2. Activar modo Acoples
  const btnCoupling = page.locator('#editor-hierarchy-explorer button:has-text("Acoples:")');
  await btnCoupling.click();
  expect(await page.evaluate(() => (window as any).game.editorGroupManager.isCouplingMode())).toBe(true);

  // 3. Crear grupo con 2 objetos y probar duplicación completa
  await page.evaluate(() => {
    const g = (window as any).game;
    const group = g.editorHierarchy.createGroup('Complejo Alpha', null, 'grp-alpha');
    g._loadSingleMapObject({ uuid: 'piece-1', type: 'wall', pos: { x: 5, y: 0, z: 5 }, rot: { x: 0, y: 0, z: 0 }, parentId: 'grp-alpha' });
    g._loadSingleMapObject({ uuid: 'piece-2', type: 'crate', pos: { x: 7, y: 0, z: 5 }, rot: { x: 0, y: 0, z: 0 }, parentId: 'grp-alpha' });
    g.editorExplorer.renderTree();
  });

  // Seleccionar el grupo en Explorer y duplicar
  await page.evaluate(() => {
    const g = (window as any).game;
    g.editorExplorer.selectNode('grp-alpha');
  });

  const btnDuplicate = page.locator('#editor-hierarchy-explorer button:has-text("Duplicar")');
  await btnDuplicate.click();

  const getStats = () => page.evaluate(() => {
    const g = (window as any).game;
    const allGroups = g.editorHierarchy.getAllNodes().filter((n: any) => n.isGroup && n.id !== 'grp-alpha');
    const dupGroup = allGroups[0];
    if (!dupGroup) return { success: false, childCount: 0, types: [] };
    const children = g.editorHierarchy.getChildren(dupGroup.id);
    return {
      success: true,
      dupGroupId: dupGroup.id,
      childCount: children.length,
      types: children.map((c: any) => c.type)
    };
  });

  await expect.poll(async () => (await getStats()).success).toBe(true);
  const stats = await getStats();
  expect(stats.childCount).toBe(2);
  expect(stats.types).toContain('wall');
  expect(stats.types).toContain('crate');
});

test('freehand roads show overpasses and reject impossible strokes without replacing the road', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.createNewRoadTrack());
  const stroke = await page.evaluate(() => {
    const editor = (window as any).game.constructionMenu.roadTrackEditor;
    editor.settings.closed = true;
    editor.zoom = 1.7;
    editor.panX = editor.panZ = 0;
    const rect = editor.canvas.getBoundingClientRect();
    return Array.from({ length: 121 }, (_, i) => {
      const t = i / 120 * Math.PI * 2;
      return { x: rect.left + rect.width / 2 + 150 * Math.sin(t) * editor.zoom,
        y: rect.top + rect.height / 2 + 150 * Math.sin(t) * Math.cos(t) * editor.zoom };
    });
  });
  await page.mouse.move(stroke[0].x, stroke[0].y);
  await page.mouse.down();
  for (const point of stroke.slice(1)) await page.mouse.move(point.x, point.y);
  await page.mouse.up();
  const result = await page.evaluate(() => {
    const editor = (window as any).game.constructionMenu.roadTrackEditor;
    editor.fitViewToTrack();
    return editor.currentRoad.roadSettings.autoBridges?.length;
  });
  expect(result).toBe(1);
  await expect(page.locator('#road-track-editor [role="status"]')).toContainText('paso libre mínimo');
  await page.screenshot({ path: 'test-results/road-freehand-overpass.png' });
  const unchanged = await page.evaluate(() => {
    const editor = (window as any).game.constructionMenu.roadTrackEditor;
    const geometry = editor.currentRoad.geometry, body = editor.currentRoad.userData.rigidBody;
    editor.isDrawing = true;
    editor.drawPoints = Array.from({ length: 100 }, (_, i) => ({ x: Math.sin(i * 2) * 4, y: 0, z: Math.cos(i * 3) * 4 }));
    editor.handleCanvasPointerUp(new PointerEvent('pointerup'));
    return geometry === editor.currentRoad.geometry && body === editor.currentRoad.userData.rigidBody;
  });
  expect(unchanged).toBe(true);
  await expect(page.locator('#road-track-editor [role="status"]')).toContainText('No es posible este dibujo');
  await page.screenshot({ path: 'test-results/road-freehand-rejected.png' });
});

test('auto-close completes open freehand strokes logically and straightens trembling zigzags', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.createNewRoadTrack());
  await page.locator('#road-track-editor label:has-text("Auto-cerrar aunque esté lejos del origen") input').check();

  // Draw half an oval ending far from the start point
  const stroke = await page.evaluate(() => {
    const editor = (window as any).game.constructionMenu.roadTrackEditor;
    editor.zoom = 1.7;
    editor.panX = editor.panZ = 0;
    const rect = editor.canvas.getBoundingClientRect();
    return Array.from({ length: 35 }, (_, i) => {
      const a = -Math.PI / 2 + (i / 34) * Math.PI;
      return {
        x: rect.left + rect.width / 2 + 70 * Math.cos(a) * editor.zoom,
        y: rect.top + rect.height / 2 + 70 * Math.sin(a) * editor.zoom
      };
    });
  });
  await page.mouse.move(stroke[0].x, stroke[0].y);
  await page.mouse.down();
  for (const point of stroke.slice(1)) await page.mouse.move(point.x, point.y);
  await page.mouse.up();

  const closedSummary = await page.evaluate(() => {
    const editor = (window as any).game.constructionMenu.roadTrackEditor;
    return {
      closed: editor.currentRoad.roadSettings.closed,
      bridges: editor.currentRoad.roadSettings.autoBridges?.length ?? -1,
      points: editor.currentRoad.roadSettings.points.length
    };
  });
  expect(closedSummary.closed).toBe(true);
  expect(closedSummary.bridges).toBe(0);
  expect(closedSummary.points).toBeGreaterThanOrEqual(8);

  // Also test straightening a trembling/zigzagging open stroke
  const zigzagResult = await page.evaluate(() => {
    const editor = (window as any).game.constructionMenu.roadTrackEditor;
    editor.settings.closed = false;
    editor.isDrawing = true;
    editor.drawPoints = Array.from({ length: 16 }, (_, i) => ({
      x: -100 + i * 14,
      y: 0,
      z: (i === 0 || i === 15) ? 0 : (i % 2 === 0 ? 15 : -15)
    }));
    editor.handleCanvasPointerUp(new PointerEvent('pointerup'));
    return {
      ok: editor.currentRoad.roadSettings.closed === false,
      maxZ: Math.max(...editor.currentRoad.roadSettings.points.map((p: any) => Math.abs(p.z)))
    };
  });
  expect(zigzagResult.ok).toBe(true);
  expect(zigzagResult.maxZ).toBeLessThan(8);
});

test('road finishes panel generates selectable bridge and tunnel structures', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.createNewRoadTrack());
  const panel = page.locator('#road-track-editor');
  await panel.getByRole('button', { name: /Figura en 8/ }).click();
  await panel.getByText('Textura y Bordes', { exact: true }).click();
  await panel.getByText('Pasos a desnivel y túneles', { exact: true }).click();
  await panel.getByRole('button', { name: 'Agregar paso a desnivel automático' }).click();
  await expect(panel.getByLabel('Túnel automático del tramo inferior')).toHaveValue('arch');
  await panel.getByLabel('Túnel automático del tramo inferior').selectOption('box');
  await panel.getByLabel('Acabado · Túnel').selectOption('stone');
  const result = await page.evaluate(() => {
    const road = (window as any).game.constructionMenu.roadTrackEditor.currentRoad;
    return {
      tunnel: road.roadSettings.structures.tunnel,
      finish: road.roadSettings.structures.tunnelSurface,
      parts: road.children.map((child: any) => child.userData.roadStructure),
      colliders: road.userData.rigidBody.numColliders()
    };
  });
  expect(result).toMatchObject({ tunnel: 'box', finish: 'stone' });
  expect(result.parts).toContain('tunnel');
  expect(result.parts).toContain('support');
  expect(result.colliders).toBeGreaterThanOrEqual(3);
});

test('height profile timeline adds, combines, edits and removes structures by distance', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.createNewRoadTrack());
  const profile = page.getByRole('region', { name: 'Estructuras por tramo' });
  await expect(profile).toBeHidden();
  const editor = page.locator('#road-track-editor');
  const drag = async (handle: any, dx: number, dy: number) => {
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
  };
  const profileHeight = () => page.evaluate(() => (window as any).game.constructionMenu.roadTrackEditor.profileCanvas.offsetHeight);
  const originalHeight = await profileHeight();
  expect(originalHeight).toBeLessThan(75);
  await drag(editor.getByRole('separator', { name: 'Cambiar altura del perfil' }), 0, -22);
  expect(await profileHeight()).toBeGreaterThan(originalHeight + 15);
  await editor.getByText('Textura y Bordes', { exact: true }).click();
  await expect(profile).toBeVisible();
  const originalTimelineHeight = (await profile.boundingBox())!.height;
  await drag(editor.getByRole('separator', { name: 'Cambiar altura de estructuras por tramo' }), 0, -20);
  expect((await profile.boundingBox())!.height).toBeGreaterThan(originalTimelineHeight + 15);
  await profile.getByRole('button', { name: 'Agregar tramo' }).click();
  await profile.getByLabel('Inicio (m)').fill('20');
  await profile.getByLabel('Fin (m)').fill('45');
  await profile.getByLabel('Apoyo', { exact: true }).selectOption('round');
  await profile.getByLabel('Cubierta', { exact: true }).selectOption('arch');
  await profile.getByRole('combobox', { name: 'Pretiles', exact: true }).selectOption('yes');
  await profile.getByRole('button', { name: 'Guardar tramo' }).click();
  await expect(profile.getByRole('button', { name: /Pilar circular · 20.0–45.0 m/ })).toBeVisible();
  await profile.getByRole('button', { name: /Bóveda · 20.0–45.0 m/ }).click();
  const getSection = () => page.evaluate(() => (window as any).game.constructionMenu.roadTrackEditor.currentRoad.roadSettings.structures.sections[0]);
  const before = await getSection();
  await drag(profile.getByRole('button', { name: 'Arrastrar fin del tramo' }), 24, 0);
  await expect.poll(async () => (await getSection()).end).toBeGreaterThan(before.end);
  const longer = await getSection();
  await drag(profile.getByRole('button', { name: 'Arrastrar inicio del tramo' }), 8, 0);
  await expect.poll(async () => (await getSection()).start).toBeGreaterThan(before.start);
  expect((await getSection()).end).toBeCloseTo(longer.end, 5);
  await profile.getByLabel('Cubierta', { exact: true }).selectOption('box');
  await profile.getByRole('button', { name: 'Guardar tramo' }).click();
  await profile.getByRole('button', { name: /Cajón rectangular ·/ }).click();
  await profile.getByRole('button', { name: 'Quitar tramo' }).click();
  await expect(profile.getByRole('button', { name: /Pilar circular/ })).toHaveCount(0);
});

test('city street tools place blocks, cut diagonals, add a roundabout and erase a single street', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.createNewRoadTrack());
  const panel = page.locator('#road-track-editor');
  await panel.getByText('Crear calles de ciudad', { exact: true }).click();
  await panel.getByLabel('Columnas').fill('2');
  await panel.getByLabel('Filas', { exact: true }).fill('2');
  await panel.getByLabel('Cuadrícula (m)', { exact: true }).fill('24');
  await panel.getByLabel('Cuadrícula (m)', { exact: true }).press('Tab');
  const city = () => page.evaluate(() => (window as any).game.constructionMenu.roadTrackEditor.currentRoad.roadSettings.city);
  const place = async (x: number, z: number) => {
    const pt = await page.evaluate(({x,z}) => {
      const e = (window as any).game.constructionMenu.roadTrackEditor;
      const p = e.worldToCanvas(x,z), r = e.canvas.getBoundingClientRect();
      return { x: r.left + p.x, y: r.top + p.y };
    }, { x, z });
    await page.mouse.click(pt.x, pt.y);
  };
  await place(-24, -24);
  expect((await city()).streets).toHaveLength(12);
  await panel.getByRole('button', { name: 'Calle / diagonal' }).click();
  await place(-24, -24); await place(24, 24);
  expect((await city()).streets).toHaveLength(14);
  await panel.getByRole('button', { name: 'Rotonda', exact: true }).click();
  await place(0, 0);
  expect((await city()).roundabouts).toHaveLength(1);
  await panel.getByRole('button', { name: 'Borrador' }).click();
  await place(-24, 12);
  expect((await city()).streets).toHaveLength(13);
  await panel.getByRole('button', { name: 'Deshacer', exact: true }).click();
  expect((await city()).streets).toHaveLength(14);
  await panel.getByRole('button', { name: 'Listo / Guardar' }).click();
  await page.evaluate(() => {
    const g = (window as any).game;
    const saved = JSON.parse(JSON.stringify(g.saveMap()));
    g.loadMap(saved);
    const road = g.sceneManager.scene.children.find(o => o.roadSettings?.city);
    g.constructionMenu.roadTrackEditor.open(road);
  });
  await panel.getByRole('button', { name: 'Cuadrícula', exact: true }).click();
  await expect(panel.getByLabel('Cuadrícula (m)', { exact: true })).toHaveValue('24');
  expect((await city()).roundabouts).toHaveLength(1);
  expect((await city()).streets).toHaveLength(14);
  await panel.getByRole('button', { name: 'Marcas viales', exact: true }).click();
  await place(12, 0);
  await expect(panel.getByLabel('Radio de la línea (m)', { exact: true })).toHaveValue('12');
  const spacing = panel.getByLabel('Separación entre trazos (m)', { exact: true });
  await spacing.fill('7');
  await spacing.press('Tab');
  expect((await city()).markings[0]).toMatchObject({ arcRadius: 12, dashSpacing: 7 });

});

test('starting a city from an existing circuit keeps the original road and its collider', async ({ page }) => {
  const original = await page.evaluate(() => {
    const menu = (window as any).game.constructionMenu;
    menu.createNewRoadTrack();
    const road = menu.roadTrackEditor.currentRoad;
    menu.roadTrackEditor.close();
    menu.roadTrackEditor.open(road);
    return { uuid: road.userData.uuid, points: road.roadSettings.points };
  });
  const panel = page.locator('#road-track-editor');
  await panel.getByText('Crear calles de ciudad', { exact: true }).click();
  await panel.locator('canvas').first().click({ position: { x: 150, y: 150 } });
  const result = await page.evaluate(uuid => {
    const g = (window as any).game, roads = g.editableMapObjects.filter(o => o.userData.isRoadTrack);
    const original = roads.find(o => o.userData.uuid === uuid);
    return { count: roads.length, points: original.roadSettings.points, colliders: original.userData.rigidBody.numColliders(),
      city: !!g.constructionMenu.roadTrackEditor.currentRoad.roadSettings.city };
  }, original.uuid);
  expect(result).toEqual({ count: 2, points: original.points, colliders: 1, city: true });
});

test('city dimensions are local and the split and detour tools preserve connected ends', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.createNewRoadTrack());
  const panel = page.locator('#road-track-editor');
  await panel.getByText('Crear calles de ciudad', { exact: true }).click();
  const field = async (name: string, value: string) => {
    const input = panel.getByLabel(name, { exact: true });
    await input.fill(value);
    await input.press('Tab');
  };
  const streets = () => page.evaluate(() =>
    (window as any).game.constructionMenu.roadTrackEditor.currentRoad.roadSettings.city.streets);
  const tool = (name: string) => panel.getByRole('button', { name, exact: true }).click();
  const pixel = (x: number, z: number) => page.evaluate(({ x, z }) => {
      const editor = (window as any).game.constructionMenu.roadTrackEditor;
      const p = editor.worldToCanvas(x, z), rect = editor.canvas.getBoundingClientRect();
      return { x: p.x + rect.left, y: p.y + rect.top };
    }, { x, z });
  const place = async (x: number, z: number) => {
    const point = await pixel(x, z);
    await page.mouse.click(point.x, point.y);
  };
  await tool('Calle / diagonal');
  await place(-32, 0); await place(32, 0);
  await field('Calzada nueva (m)', '12');
  await place(-32, 32); await place(32, 32);
  expect((await streets()).map(s => s.width)).toEqual([8, 12]);
  await tool('Ancho por tramo');
  await place(0, 0);
  await field('Acera seleccionada por lado (m)', '2.5');
  expect((await streets()).map(s => s.sidewalk)).toEqual([2.5, 1.5]);
  await tool('Dividir en dos');
  await place(0, 0);
  expect((await streets()).map(s => s.width)).toEqual([12, 4, 4, 4, 4, 4, 4]);
  await tool('Desviar tramo');
  await panel.getByLabel('Ajustar a la cuadrícula').uncheck();
  await place(0, 32); await place(-12, 39); await place(12, 43);
  const from = await pixel(12, 43), to = await pixel(12, 49);
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 }); await page.mouse.up();
  await tool('Aplicar desvío');
  const result = (await streets()).filter(s => s.width === 12);
  expect(result.length).toBeGreaterThan(8);
  expect(Math.max(...result.flatMap(s => [s.a.z, s.b.z]))).toBeGreaterThan(45);
  const original = await page.evaluate(() => {
    const game = (window as any).game;
    const map = JSON.parse(JSON.stringify(game.saveMap()));
    game.loadMap(map);
    const road = game.sceneManager.scene.children.find(o => o.roadSettings?.city);
    game.constructionMenu.roadTrackEditor.open(road);
    return road.roadSettings.city.detours[0];
  });
  const middle = result[Math.floor(result.length / 2)];
  await place((middle.a.x + middle.b.x) / 2, (middle.a.z + middle.b.z) / 2);
  const control = await pixel(original.controls[0].x, original.controls[0].z);
  await page.mouse.click(control.x, control.y);
  await page.keyboard.press('Delete');
  await place(-10, 39);
  const radiusField = panel.getByLabel('Radio de curva (m)', { exact: true });
  const startRadius = Number(await radiusField.inputValue());
  const handle = await page.evaluate(() => {
    const editor = (window as any).game.constructionMenu.roadTrackEditor;
    return editor.cityEditor.radiusHandle(editor.zoom);
  });
  const handleStart = await pixel(handle.handle.x, handle.handle.z);
  const handleEnd = await pixel(handle.handle.x + handle.incoming.x * 2, handle.handle.z + handle.incoming.z * 2);
  await page.mouse.move(handleStart.x, handleStart.y);
  await page.mouse.down();
  await page.mouse.move(handleEnd.x, handleEnd.y, { steps: 4 });
  await page.mouse.up();
  expect(Number(await radiusField.inputValue())).toBeLessThan(startRadius);
  await tool('Aplicar desvío');
  const edited = await page.evaluate(() =>
    (window as any).game.constructionMenu.roadTrackEditor.currentRoad.roadSettings.city.detours);
  expect(edited).toHaveLength(1);
  expect(edited[0]).toMatchObject({ id: original.id, a: original.a, b: original.b });
  expect(edited[0].controls).not.toEqual(original.controls);
  expect(edited[0].controls.some(point => Number.isFinite(point.radius))).toBe(true);

});

test('city paint edits automatic lines, places a crosswalk, and erases a dragged area', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.createNewRoadTrack());
  const panel = page.locator('#road-track-editor');
  await panel.getByText('Crear calles de ciudad', { exact: true }).click();
  const tool = (name: string) => panel.getByRole('button', { name, exact: true }).click();
  const point = (x: number, z: number) => page.evaluate(({ x, z }) => {
    const editor = (window as any).game.constructionMenu.roadTrackEditor;
    const p = editor.worldToCanvas(x, z), rect = editor.canvas.getBoundingClientRect();
    return { x: p.x + rect.left, y: p.y + rect.top };
  }, { x, z });
  const click = async (x: number, z: number) => {
    const p = await point(x, z); await page.mouse.click(p.x, p.y);
  };
  const drag = async (x: number, z: number, endX: number, endZ: number) => {
    const a = await point(x, z), b = await point(endX, endZ);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up();
  };
  const city = () => page.evaluate(() =>
    (window as any).game.constructionMenu.roadTrackEditor.currentRoad.roadSettings.city);
  await tool('Calle / diagonal');
  await click(-32, 0); await click(32, 0);
  await click(-32, 32); await click(32, 32);
  await tool('Marcas viales');
  await click(0, 0);
  await page.keyboard.press('Delete');
  expect((await city()).hiddenMarkings).toHaveLength(1);
  const palette = await panel.getByRole('button', { name: 'Paso peatonal', exact: true }).boundingBox();
  const drop = await point(0, 0);
  await page.mouse.move(palette!.x + 10, palette!.y + 10);
  await page.mouse.down();
  await page.mouse.move(drop.x, drop.y, { steps: 12 });
  await page.mouse.move(drop.x + 1, drop.y);
  await page.mouse.up();
  await drag(0, 0, 5, 0);
  expect((await city()).markings[0].x).toBeCloseTo(5, 0);
  await tool('Borrar por área');
  await drag(-6, -7, 12, 7);
  expect((await city()).streets).toHaveLength(1);
  expect((await city()).markings).toHaveLength(0);
  await panel.getByRole('button', { name: 'Deshacer', exact: true }).click();
  expect((await city()).streets).toHaveLength(2);
  expect((await city()).markings).toHaveLength(1);
  await tool('Marcas viales');
  await tool('Paso peatonal');
  await click(0, 32);
  const first = await point(5, 0);
  await page.keyboard.down('Shift');
  await page.mouse.click(first.x, first.y);
  await page.keyboard.up('Shift');
  const lengths = (await city()).markings.map(mark => mark.length);
  await tool('Alargar');
  expect((await city()).markings.map(mark => mark.length)).toEqual(lengths.map(length => length + 1));
  await expect(panel.getByLabel('Radio de la línea (m)', { exact: true })).toHaveValue('0');
  const handle = await page.evaluate(async () => {
    const { markHandles } = await import('/src/client/roads/CityMarkingControls.ts');
    const editor = (window as any).game.constructionMenu.roadTrackEditor;
    const mark = editor.cityEditor.selectedMarks().find(item => item.id === editor.cityEditor.markId);
    return markHandles(mark, editor.zoom).curve;
  });
  await drag(handle.x, handle.z, handle.x, handle.z - 4);
  expect((await city()).markings.every(mark => mark.bendRadius > 0)).toBe(true);
  await tool('Línea continua');
  await click(0, 32);
  await tool('Editar puntos de línea');
  await tool('Agregar punto');
  await click(-2, 30);
  await tool('Agregar punto');
  await click(2, 34);
  await drag(2, 34, 2, 35);
  const control = await point(-2, 30);
  await page.keyboard.down('Shift');
  await page.mouse.click(control.x, control.y);
  await page.keyboard.up('Shift');
  const localRadius = panel.getByLabel('Radio de puntos seleccionados (m)', { exact: true });
  await localRadius.fill('1');
  await localRadius.press('Tab');
  const marked = () => city().then(data => data.markings.find(mark => mark.path));
  const edited = await marked();
  expect(edited.path).toHaveLength(4);
  expect(edited.path.slice(1, -1).map(p => p.radius)).toEqual([1, 1]);
  expect(edited.path[2].z).toBeCloseTo(3, 0);
  const rotator = await page.evaluate(async () => {
    const { markHandles } = await import('/src/client/roads/CityMarkingControls.ts');
    const editor = (window as any).game.constructionMenu.roadTrackEditor;
    const mark = editor.cityEditor.primaryMark();
    return markHandles(mark, editor.zoom).rotate;
  });
  await drag(rotator.x, rotator.z, edited.x - (rotator.z - edited.z), edited.z + (rotator.x - edited.x));
  expect((await marked()).angle - edited.angle).toBeCloseTo(Math.PI / 2, 1);
  expect((await marked()).path).toEqual(edited.path);

});

test('the city and an open track share the plan and a street snaps to the track at its saved pose', async ({ page }) => {
  const coordinates = await page.evaluate(() => {
    const game = (window as any).game;
    const track = game.constructionMenu.createNewRoadTrack({
      name: 'Pista abierta', closed: false,
      points: [{ x: -40, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }],
      worldPosition: { x: -15, y: 0.35, z: 10 },
      worldRotation: { x: 0, y: Math.PI / 2, z: 0 }
    });
    game.constructionMenu.roadTrackEditor.open(track);
    return { x: -15, z: -10 };
  });
  const panel = page.locator('#road-track-editor');
  await panel.getByText('Crear calles de ciudad', { exact: true }).click();
  await panel.getByRole('button', { name: 'Mostrar todas las calles y pistas', exact: true }).click();
  await panel.getByRole('button', { name: 'Calle / diagonal', exact: true }).click();
  const snap = async (x: number, z: number) => {
    const pointer = await page.evaluate(({ x, z }) => {
      const editor = (window as any).game.constructionMenu.roadTrackEditor;
      const p = editor.worldToCanvas(x, z), rect = editor.canvas.getBoundingClientRect();
      return { x: p.x + rect.left, y: p.y + rect.top };
    }, { x, z });
    await page.mouse.click(pointer.x, pointer.y);
  };
  await snap(coordinates.x, coordinates.z);
  await snap(32, -32);
  const selector = panel.getByLabel('Carretera activa');
  await expect(selector.locator('option')).toHaveCount(2);
  const result = await page.evaluate(() => {
    const editor = (window as any).game.constructionMenu.roadTrackEditor;
    return { street: editor.settings.city.streets[0], y: editor.currentRoad.position.y,
      overlay: editor.contextRoads()[0].name };
  });
  expect(result.street.a.x).toBeCloseTo(coordinates.x);
  expect(result.street.a.z).toBeCloseTo(coordinates.z);
  expect(result.y).toBeCloseTo(0.35);
  expect(result.overlay).toBe('Pista abierta');
  await selector.selectOption({ label: 'Trazado · Pista abierta' });
  await expect(panel.getByText('Perfil de Alturas', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => {
    const editor = (window as any).game.constructionMenu.roadTrackEditor;
    return editor.contextRoads()[0].roadSettings.city.streets.length;
  })).toBe(1);
});

test('the road header eye filters only the editor overlay', async ({ page }) => {
  await page.evaluate(() => {
    const menu = (window as any).game.constructionMenu;
    menu.createNewRoadTrack({ name: 'Circuito norte' });
    menu.createNewRoadTrack({ name: 'Circuito sur', worldPosition: { x: 250, y: 1, z: -50 } });
  });
  const editor = page.locator('#road-track-editor');
  const selector = editor.getByLabel('Carretera activa');
  await expect(selector).toBeVisible();
  expect(await selector.evaluate(element => element.previousElementSibling?.tagName)).toBe('INPUT');
  const read = () => page.evaluate(() => {
    const game = (window as any).game;
    const editor = game.constructionMenu.roadTrackEditor;
    return {
      context: editor.showRoadContext,
      roads: game.editableMapObjects.filter(o => o.userData.isRoadTrack)
        .map(o => ({ visible: o.visible, collider: o.userData.rigidBody.handle }))
    };
  });
  const initial = await read();
  expect(initial.context).toBe(false);
  expect(initial.roads.every(road => road.visible)).toBe(true);
  const show = editor.getByRole('button', { name: 'Mostrar todas las calles y pistas', exact: true });
  const hide = editor.getByRole('button', { name: 'Ocultar las demás calles y pistas', exact: true });
  await expect(show).toHaveAttribute('aria-pressed', 'false');
  await show.click();
  await expect(hide).toHaveAttribute('aria-pressed', 'true');
  expect(await read()).toEqual({ ...initial, context: true });
  await selector.selectOption({ label: 'Trazado · Circuito norte' });
  await hide.click();
  expect(await read()).toEqual(initial);
  await editor.getByRole('button', { name: 'Listo / Guardar', exact: true }).click();
  expect((await read()).roads.every(road => road.visible)).toBe(true);
});

test('an off-center freehand road stays put on reload and moves with the plan controls', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.createNewRoadTrack());
  const editor = page.locator('#road-track-editor');
  await editor.getByText(/Recta \/ Calle/).click();
  const pixel = (x: number, z: number) => page.evaluate(({ x, z }) => {
    const e = (window as any).game.constructionMenu.roadTrackEditor;
    const point = e.worldToCanvas(x, z), canvas = e.canvas.getBoundingClientRect();
    return { x: point.x + canvas.left, y: point.y + canvas.top };
  }, { x, z });
  const drag = async (start: { x: number; y: number }, end: { x: number; y: number }) => {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 24 });
    await page.mouse.up();
  };
  await drag(await pixel(-43, 37), await pixel(18, 37));
  const pose = () => page.evaluate(() => {
    const road = (window as any).game.constructionMenu.roadTrackEditor.currentRoad;
    return { x: road.position.x, z: road.position.z, bodyZ: road.userData.rigidBody.translation().z,
      yaw: road.rotation.y, points: road.roadSettings.points };
  });
  const reload = () => page.evaluate(() => {
    const game = (window as any).game;
    const data = JSON.parse(JSON.stringify(game.saveMap()));
    game.loadMap(data);
    game.constructionMenu.roadTrackEditor.open(game.editableMapObjects.find(o => o.userData.isRoadTrack));
  });
  const drawn = await pose();
  expect(drawn.points.every(p => Math.abs(p.z - 37) < 1)).toBe(true);
  expect(drawn.z).toBeCloseTo(37, 0);
  expect(drawn.bodyZ).toBeCloseTo(drawn.z, 4);
  await reload();
  expect(await pose()).toEqual(drawn);
  await editor.getByText('Posición y rotación', { exact: true }).click();
  const handles = () => page.evaluate(() => {
    const e = (window as any).game.constructionMenu.roadTrackEditor;
    const { center, spin } = e.transformHandles(), r = e.canvas.getBoundingClientRect();
    return { center: { x: center.x + r.left, y: center.y + r.top }, spin: { x: spin.x + r.left, y: spin.y + r.top } };
  });
  const { center } = await handles();
  await drag(center, { x: center.x + 40, y: center.y - 25 });
  const moved = await pose();
  expect(moved.x).toBeGreaterThan(drawn.x);
  expect(moved.z).toBeLessThan(drawn.z);
  expect(moved.bodyZ).toBeCloseTo(moved.z, 4);
  const { spin } = await handles();
  await drag(spin, { x: spin.x, y: spin.y + 80 });
  const rotated = await pose();
  expect(Math.abs(rotated.yaw - moved.yaw)).toBeGreaterThan(0.5);
  await editor.getByRole('button', { name: 'Listo / Guardar' }).click();
  await reload();
  expect(await pose()).toEqual(rotated);
});

test('camera shader layers and animated library objects survive map reload', async ({ page }) => {
  const shaderErrors: string[] = [];
  page.on('pageerror', err => shaderErrors.push(err.message));
  page.on('console', msg => {
    if (/shader error|VALIDATE_STATUS|INVALID_FRAMEBUFFER|GL_INVALID_OPERATION/i.test(msg.text())) shaderErrors.push(msg.text());
  });
  await page.keyboard.press('e');
  const menu = page.locator('#construction-menu');
  await menu.getByText('Config Entorno', { exact: true }).click();
  const panel = menu.getByRole('region', { name: 'Shaders de cámara' });
  await panel.getByRole('button', { name: 'Relieve suave' }).click();
  await panel.getByRole('button', { name: 'Subir Resplandor (Bloom)' }).click();
  for (const id of ['vignette', 'blur', 'glitch']) {
    await panel.getByRole('combobox', { name: 'Efecto de cámara' }).selectOption(id);
    await panel.getByRole('button', { name: 'Añadir efecto' }).click();
  }
  await panel.getByRole('slider', { name: 'Intensidad de Viñeta' }).fill('37');
  await panel.getByRole('checkbox', { name: 'Viñeta' }).uncheck();
  await panel.getByText('Mis mezclas', { exact: true }).click();
  await panel.getByRole('textbox', { name: 'Nombre de la mezcla' }).fill('Prueba de cámara');
  await panel.getByRole('button', { name: 'Guardar mezcla' }).click();
  await panel.getByRole('button', { name: 'Sin efectos' }).click();
  await panel.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await menu.getByText('Librería de Objetos', { exact: true }).click();
  await menu.getByText('Piscina de cáusticas', { exact: true }).click();
  await menu.getByRole('spinbutton', { name: 'Dispersión cromática' }).fill('0.8');
  await menu.getByText('Material del objeto', { exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await page.evaluate(() => {
    const g = (window as any).game;
    const scene = g.sceneManager.scene;
    const items = g.constructionMenu.libraryItems.filter((item: any) => item.type.startsWith('shader_'));
    items.forEach((template: any, i: number) => {
      const item = template.type === 'shader_pool' ? g.constructionMenu.currentDraftItem : template;
      const point = g.sceneManager.camera.position.clone().set((i - 2.5) * 3, 0, -4);
      item.use({ scene, world: g.world, placementManager: { getCurrentTarget: () => point, getPlacementRotation: () => 0 } });
    });
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
    const beacon = scene.children.find((obj: any) => obj.userData.mapObjectType === 'shader_beacon');
    g.editorExplorer.show();
    g.editorExplorer.selectNode(beacon.userData.uuid);
    g.editorExplorer.switchTab('properties');
  });
  const intensity = page.locator('#object-inspector').getByRole('spinbutton', { name: 'Intensidad del shader' });
  await intensity.fill('2.5');
  await intensity.press('Tab');
  const result = await page.evaluate(() => {
    const g = (window as any).game;
    g.objectInspector.hide();
    const scene = g.sceneManager.scene;
    const camera = g.sceneManager.camera;
    const saved = JSON.parse(JSON.stringify(g.saveMap()));
    g.loadMap(saved);
    camera.position.set(0, 6, 9);
    camera.lookAt(0, 1, -4);
    g.sceneManager.update();
    const loaded = scene.children.filter((obj: any) => obj.userData.mapObjectType?.startsWith('shader_'));
    let lights = 0, compiledMaterials = 0;
    loaded.forEach((obj: any) => obj.traverse((child: any) => {
      if (child.isPointLight && child.intensity > 0) lights++;
      if (child.material?.uniforms?.uTime?.value > 0) compiledMaterials++;
    }));
    const beacon = loaded.find((obj: any) => obj.userData.mapObjectType === 'shader_beacon');
    const pool = loaded.find((obj: any) => obj.userData.mapObjectType === 'shader_pool');
    return { layers: g.environmentConfig.cameraLayers, count: loaded.length, lights, compiledMaterials, dispersion: pool.userData.logicProperties.dispersion,
      strength: beacon.userData.logicProperties.shaderStrength, intensity: beacon.getObjectByProperty('isPointLight', true).intensity };
  });
  expect(result.layers.map((row: any) => row.effect)).toEqual(['bloom', 'ssao', 'vignette', 'blur', 'glitch']);
  expect(result.layers[2]).toEqual({ effect: 'vignette', enabled: false, strength: 0.37 });
  expect(result.count).toBe(7); // Includes the light shaft in the shader library.
  expect(result.dispersion).toBe(0.8);
  expect(result.lights).toBe(2);
  expect(result.strength).toBe(2.5);
  expect(result.intensity).toBe(87.5);
  expect(result.compiledMaterials).toBeGreaterThanOrEqual(7);
  await page.keyboard.press('e');
  await menu.getByText('Config Entorno', { exact: true }).click();
  await expect(panel.getByRole('slider', { name: 'Intensidad de Viñeta' })).toHaveValue('37');
  await panel.getByRole('button', { name: 'Quitar Desenfoque' }).click();
  await expect(panel.getByRole('slider', { name: 'Intensidad de Desenfoque' })).toHaveCount(0);
  await page.evaluate(() => (window as any).game.loadMap({ objects: [], environmentConfig: {} }));
  await expect(panel.getByText('Sin efectos de cámara activos.')).toBeVisible();
  expect(shaderErrors).toEqual([]);
});

test('animated textures apply from the inspector, persist, and accept ShaderBrew layers', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (/Shader Error|VALIDATE_STATUS/.test(msg.text())) errors.push(msg.text()); });
  await page.evaluate(() => {
    const g = (window as any).game;
    g._loadSingleMapObject({uuid:'animated-sphere',type:'sphere',color:0xffffff,originalScale:{x:2,y:2,z:2},
      pos:{x:0,y:2,z:-3},rot:{x:0,y:0,z:0}});
    g.editorExplorer.show();g.editorExplorer.selectNode('animated-sphere');g.editorExplorer.switchTab('properties');
  });
  const inspector=page.locator('#object-inspector');
  await inspector.getByRole('combobox',{name:'Textura animada'}).selectOption('Lava');
  await inspector.getByLabel('Animation speed',{exact:true}).fill('2.5');
  await inspector.getByLabel('Animation speed',{exact:true}).press('Tab');
  await inspector.getByLabel('Pattern scale',{exact:true}).fill('3');
  await inspector.getByLabel('Pattern scale',{exact:true}).press('Tab');
  expect(await page.evaluate(()=>{
    const g=(window as any).game;
    const saved=JSON.parse(JSON.stringify(g.saveMap()));g.loadMap(saved);
    const o=g.sceneManager.scene.children.find((o:any)=>o.userData.uuid==='animated-sphere');
    g.editorExplorer.selectNode(null);g.editorExplorer.selectNode(o.userData.uuid);g.editorExplorer.switchTab('properties');
    return JSON.parse(decodeURIComponent(o.userData.texturePath.slice('animated:'.length)));
  })).toMatchObject({effect:'Lava',speed:2.5,scale:3});
  await inspector.getByRole('button',{name:'Abrir editor de capas ShaderBrew'}).click();
  const frame=page.frameLocator('iframe[title="Editor de materiales ShaderBrew"]');
  await frame.getByRole('button',{name:'Aplicar material al objeto'}).waitFor();
  await page.locator('iframe[title="Editor de materiales ShaderBrew"]').evaluate((element:any)=>{
    element.contentWindow.postMessage({type:'shaderbrew-load',project:{
      resolution:256,
      layers:[
        {name:'Base',effectController:{type:'Wood',animate:true},opacity:1,visible:true,blendMode:'Normal'},
        {name:'Plasma',effectController:{type:'GLSL:Plasma Containment',animate:true},opacity:0.6,visible:true,blendMode:'Screen'}
      ],pbr:{enabled:true,params:{}},gradient:{enabled:true,intensity:1,stops:[{position:0,color:'#000000'},{position:1,color:'#44ccff'}]}
    }},location.origin);
  });
  await frame.getByRole('button',{name:'Aplicar material al objeto'}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(inspector.getByRole('combobox',{name:'Textura animada'})).toHaveValue('Composición');
  await expect.poll(()=>page.evaluate(()=>{
    const g=(window as any).game;
    const obj=g.sceneManager.scene.children.find((o:any)=>o.userData.uuid==='animated-sphere');
    return !!obj.material.map?.userData.animatedPath && !!obj.material.normalMap;
  })).toBe(true);
  await inspector.getByRole('button',{name:'Quitar textura animada'}).click();
  expect(await page.evaluate(()=>{
    const g=(window as any).game;
    const obj=g.sceneManager.scene.children.find((o:any)=>o.userData.uuid==='animated-sphere');
    return {path:obj.userData.texturePath,map:!!obj.material.map,normal:!!obj.material.normalMap};
  })).toEqual({path:null,map:false,normal:false});
  expect(errors).toEqual([]);
});

test('procedural terrain supports finite bounds, sculpting, water, persistence and infinite streaming', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (/Shader Error|VALIDATE_STATUS|INVALID_FRAMEBUFFER/.test(message.text())) errors.push(message.text()); });
  await page.keyboard.press('e');
  const menu = page.locator('#construction-menu');
  await menu.getByText('Config Entorno', { exact: true }).click();
  const panel = menu.getByRole('region', { name: 'Terreno procedural' });
  await panel.getByRole('checkbox', { name: 'Activar terreno procedural' }).check();
  const inspect = () => page.evaluate(() => {
    const g = (window as any).game, t = g.proceduralTerrain;
    return { bounds: t.bounds, chunks: t.chunks.size, colliders: [...t.chunks.values()].filter((c: any) => !!c.collider).length,
      origin: t.field.height(0,0), h: t.field.height(20,20), strokes: t.settings.strokes.length,
      baseGround: g.groundGroup.children.filter((o: any) => o.userData.mapObjectType === 'environment_ground').length };
  });
  await expect.poll(async ()=>(await inspect()).chunks,{timeout:30000}).toBe(16);
  expect(await inspect()).toMatchObject({ bounds: {minX:-50,maxX:50,minZ:-50,maxZ:50}, chunks:16, colliders:16, origin:3, baseGround:0 });
  await panel.getByRole('combobox',{name:'Extensión del terreno'}).selectOption('custom');
  const set = async (name: string, value: string) => { const input=panel.getByRole('spinbutton',{name,exact:true});await input.fill(value);await input.press('Tab'); };
  await set('Ancho del terreno (X)','160'); await set('Largo del terreno (Z)','80');
  expect((await inspect()).bounds).toEqual({minX:-80,maxX:80,minZ:-40,maxZ:40});
  await panel.getByText('Editar terreno a mano',{exact:true}).click();
  await panel.getByRole('button',{name:'Encuadrar terreno',exact:true}).click();
  await set('Radio del pincel','12'); await set('Fuerza del pincel','10');
  const canvas=panel.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  await canvas.click({position:{x:(await canvas.boundingBox())!.width/2,y:(await canvas.boundingBox())!.height/2}});
  expect((await inspect()).origin).toBeGreaterThan(9);
  await panel.getByRole('button',{name:'Deshacer terreno',exact:true}).click();
  expect((await inspect()).origin).toBeCloseTo(3,5);
  await panel.getByRole('button',{name:'Rehacer terreno',exact:true}).click();
  expect((await inspect()).origin).toBeGreaterThan(9);
  const result = await page.evaluate(async () => {
    const g=(window as any).game;
    const {default:R}=await import('/node_modules/.vite/deps/@dimforge_rapier3d-compat.js');
    const saved=JSON.parse(JSON.stringify(g.saveMap())), before=g.proceduralTerrain.field.height(0,0);
    g.loadMap(saved);
    const t=g.proceduralTerrain;
    for(let i=0;i<1200&&(t.chunks.size===0||t.stats.pendingSectors);i++)t.update(g.sceneManager.camera.position,g.character.getPosition(),0);
    const collider=[...t.chunks.values()].find((c:any)=>c.collider.castRay(new R.Ray({x:0,y:200,z:0},{x:0,y:-1,z:0}),500,true)>=0)?.collider;
    const hit=collider?.castRay(new R.Ray({x:0,y:200,z:0},{x:0,y:-1,z:0}),500,true);
    g.sceneManager.camera.position.set(110,100,110);g.sceneManager.camera.lookAt(0,0,0);g.sceneManager.update();
    return {before,after:t.field.height(0,0),strokes:t.settings.strokes.length,hit};
  });
  expect(result.after).toBeCloseTo(result.before,5);expect(result.strokes).toBe(1);
  expect(result.hit).toBeCloseTo(200-result.after,3);
  await panel.getByText('Agua y costas',{exact:true}).click();
  await panel.getByRole('combobox',{name:'Distribución del agua'}).selectOption('painted');
  await set('Nivel del agua','40');
  await panel.getByRole('combobox',{name:'Pincel de terreno'}).selectOption('water');
  await canvas.scrollIntoViewIfNeeded();
  await canvas.click({position:{x:(await canvas.boundingBox())!.width/2,y:(await canvas.boundingBox())!.height/2}});
  expect(await page.evaluate(()=>(window as any).game.proceduralTerrain.field.sample(0,0).water)).toBeGreaterThan(0.9);
  await panel.getByRole('combobox',{name:'Extensión del terreno'}).selectOption('infinite');
  const streamed=await page.evaluate(()=>{
    const g=(window as any).game,t=g.proceduralTerrain;
    for(let i=0;i<1200;i++){
      t.update({x:0,y:100,z:0},{x:0,y:20,z:0},0.016);
      if(!t.stats.pendingSectors)break;
    }
    const first=t.chunks.size;
    const old=[...t.chunks.values()].map((c:any)=>c.collider), oldCount=g.world.colliders.len();
    for(let i=0;i<1200;i++){
      t.update({x:4096,y:100,z:4096},{x:4096,y:20,z:4096},0.016);
      if(!t.stats.pendingSectors)break;
    }
    return {first,oldCount,newCount:g.world.colliders.len(),count:t.chunks.size,has:t.chunks.has('128,128'),oldRemoved:old.every(collider=>!collider.isValid()),height:t.field.height(4096,4096),bounds:t.bounds};
  });
  expect(streamed.has).toBe(true);expect(streamed.oldRemoved).toBe(true);expect(streamed.count).toBe(25);expect(streamed.bounds).toBeNull();expect(streamed.newCount).toBe(streamed.oldCount-streamed.first+streamed.count);
  await panel.getByRole('checkbox',{name:'Activar terreno procedural'}).uncheck();
  expect(await inspect()).toMatchObject({chunks:0,colliders:0,baseGround:1});
  await page.evaluate(()=>(window as any).game.loadMap({objects:[],environmentConfig:{}}));
  await expect(panel.getByRole('checkbox',{name:'Activar terreno procedural'})).not.toBeChecked();
  expect(errors).toEqual([]);
});

test('terrain noise is deterministic, sector seams match and manual biome masks persist', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const {normalizeTerrain, terrainBounds} = await import('/src/client/terrain/TerrainSettings.ts');
    const {TerrainField, perlin} = await import('/src/client/terrain/TerrainField.ts');
    const s=normalizeTerrain({enabled:true,mode:'custom',width:145,depth:93,centerX:13,centerZ:-17,seed:534,spawnPlateau:0});
    const field=new TerrainField(s), clone=new TerrainField(JSON.parse(JSON.stringify(s))), different=new TerrainField({...s,seed:535});
    const positions=[[-10000.3,999.1],[-0.001,64],[64,64],[1387.65,4321.3]];
    const n=perlin(3.123,-4.567,77),e=1e-5;
    const derivatives=[(perlin(3.123+e,-4.567,77)[0]-perlin(3.123-e,-4.567,77)[0])/(2*e),(perlin(3.123,-4.567+e,77)[0]-perlin(3.123,-4.567-e,77)[0])/(2*e)];
    const g=(window as any).game;g.updateEnvironmentConfig({proceduralTerrain:s});
    const finishStreaming=()=>{
      const t=g.proceduralTerrain;
      for(let i=0;i<1200;i++) {
        t.update(g.sceneManager.camera.position,g.character.getPosition(),0);
        if(!t.stats.pendingSectors)return;
      }
      throw new Error('Terrain did not finish streaming');
    };
    finishStreaming();
    const seams=new Map<string,number[]>();let compared=0,mismatch=0;
    for(const c of g.proceduralTerrain.chunks.values()) {
      const p=c.mesh.geometry.attributes.position,n=c.mesh.geometry.attributes.normal;
      for(let i=0;i<p.count;i++) {
        const key=`${p.getX(i)},${p.getZ(i)}`,values=[p.getY(i),n.getX(i),n.getY(i),n.getZ(i)];
        if(seams.has(key)){compared++;if(seams.get(key)!.some((v,j)=>Math.abs(v-values[j])>1e-6))mismatch++;}else seams.set(key,values);
      }
    }
    const sculpt=normalizeTerrain({...s,waterMode:'painted',strokes:[
      {tool:'flatten',x:64,z:0,radius:12,strength:10,height:-10},
      {tool:'water',x:64,z:0,radius:12,strength:10,height:0},
      {tool:'snow',x:64,z:0,radius:12,strength:10,height:0},
    ]});
    const edited=new TerrainField(sculpt), restored=new TerrainField(normalizeTerrain(JSON.parse(JSON.stringify(sculpt))));
    g.updateEnvironmentConfig({proceduralTerrain:sculpt});
    finishStreaming();
    const before=g.world.colliders.len();g.updateEnvironmentConfig({proceduralTerrain:{...sculpt,collision:false}});
    finishStreaming();
    const after=g.world.colliders.len(), chunks=g.proceduralTerrain.chunks.size;
    const malformed=normalizeTerrain({height:Infinity,octaves:999,resolution:-1,waterColor:'invalid',strokes:[null,{tool:'raise',x:NaN}]});
    return {same:positions.every(([x,z])=>field.height(x,z)===clone.height(x,z)),different:positions.some(([x,z])=>field.height(x,z)!==different.height(x,z)),
      derivativeError:Math.max(Math.abs(n[1]-derivatives[0]),Math.abs(n[2]-derivatives[1])),compared,mismatch,
      edited:edited.sample(64,0),restored:restored.sample(64,0),outside:edited.sample(100,0),before,after,chunks,
      malformed:{height:malformed.height,octaves:malformed.octaves,resolution:malformed.resolution,waterColor:malformed.waterColor,strokes:malformed.strokes},
      customBounds:terrainBounds(normalizeTerrain(),{shapeType:'custom',customCellSize:10,customGrid:['-3,2','4,6']})};
  });
  expect(result.same).toBe(true);expect(result.different).toBe(true);expect(result.derivativeError).toBeLessThan(1e-7);
  expect(result.compared).toBeGreaterThan(20);expect(result.mismatch).toBe(0);
  expect(result.edited).toMatchObject({height:-10,water:1,snow:1});expect(result.restored).toEqual(result.edited);expect(result.outside.water).toBe(0);
  expect(result.before-result.after).toBe(result.chunks);
  expect(result.malformed).toEqual({height:35,octaves:12,resolution:8,waterColor:'#248ca8',strokes:[]});
  expect(result.customBounds).toEqual({minX:-35,maxX:45,minZ:15,maxZ:65});
});

test('dense terrain grass streams visible instances, grows in, adapts to zoom and cancels stale work', async ({ page }) => {
  const errors: string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(/Shader Error|VALIDATE_STATUS|GL_INVALID_OPERATION/.test(message.text()))errors.push(message.text());});
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');await menu.getByText('Config Entorno',{exact:true}).click();
  const panel=menu.getByRole('region',{name:'Terreno procedural'});
  await panel.getByText('Grama procedural',{exact:true}).click();
  await panel.getByRole('button',{name:'Aplicar grama densa',exact:true}).click();
  const initial=await page.evaluate(()=>{
    const g=(window as any).game;
    cancelAnimationFrame(g.animationFrameId);
    g.updateEnvironmentConfig({mapSizeX:100,mapSizeZ:100,proceduralTerrain:{...g.environmentConfig.proceduralTerrain,enabled:true,height:0,baseHeight:1,spawnPlateau:0,waterEnabled:false,snowEnabled:false,grassColor:'#555555'}});
    const t=g.proceduralTerrain;
    const result={sectors:t.chunks.size,tiles:t.grass.tiles.size,spacing:t.settings.grassSpacing,blades:t.settings.grassBladesPerPoint};
    g.sceneManager.renderer.setPixelRatio(0.5);g.sceneManager.camera.position.set(0,8,14);g.sceneManager.camera.lookAt(0,1,0);
    const tick=()=>{t.update(g.sceneManager.camera.position,{x:0,y:1,z:0},1/60,false,g.sceneManager.camera);g.sceneManager.update();(window as any).grassTestFrame=requestAnimationFrame(tick);};tick();
    return result;
  });
  expect(initial).toEqual({sectors:0,tiles:0,spacing:0.27,blades:24});
  await expect.poll(()=>page.evaluate(()=>(window as any).game.proceduralTerrain.grass.stats.visibleTiles),{timeout:20000}).toBeGreaterThan(10);
  const measured=await page.evaluate(()=>{
    const g=(window as any).game,t=g.proceduralTerrain,stream=t.grass;
    const before=[...t.chunks.values()].map((c:any)=>c.mesh.geometry.uuid);
    g.updateEnvironmentConfig({proceduralTerrain:{...g.environmentConfig.proceduralTerrain,grassWindSpeed:1.1,grassColorA:'#44aa00'}});
    return {stats:{...stream.stats},sameTerrain:before.every((id,i)=>id===[...t.chunks.values()][i].mesh.geometry.uuid),
      instanced:[...stream.tiles.values()].every((tile:any)=>tile.mesh.geometry.isInstancedBufferGeometry),
      lowTransfers:[...stream.tiles.values()].every((tile:any)=>tile.mesh.geometry.attributes.aRoot.count<=Math.ceil(8/t.settings.grassSpacing)**2)};
  });
  expect(measured.sameTerrain).toBe(true);expect(measured.instanced).toBe(true);expect(measured.lowTransfers).toBe(true);expect(measured.stats.worker).toBe(true);
  expect(measured.stats.bytes).toBeLessThan(2_000_000);
  const growth=await page.evaluate(()=>{
    const g=(window as any).game,stream=g.proceduralTerrain.grass,r=g.sceneManager.renderer;
    cancelAnimationFrame((window as any).grassTestFrame);
    const now=stream.material.uniforms.uTime.value;
    const pixelCount=()=>{g.sceneManager.update();const gl=r.getContext(),pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);let n=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i+1]>40&&pixels[i+1]>pixels[i]*1.4&&pixels[i+1]>pixels[i+2]*1.4)n++;return n;};
    for(const tile of stream.tiles.values()){const born=tile.mesh.geometry.attributes.aBorn;born.array.fill(now);born.needsUpdate=true;}
    stream.material.uniforms.uTime.value=now;const before=pixelCount();stream.material.uniforms.uTime.value=now+1;const after=pixelCount();
    const near={...stream.stats};g.sceneManager.camera.position.set(0,8,60);g.sceneManager.camera.lookAt(0,8,100);g.proceduralTerrain.update(g.sceneManager.camera.position,{x:0,y:1,z:0},0.016,false,g.sceneManager.camera);
    const behind=stream.stats.visibleTiles;
    g.sceneManager.camera.position.set(0,25,50);g.sceneManager.camera.lookAt(0,1,0);g.proceduralTerrain.update(g.sceneManager.camera.position,{x:0,y:1,z:0},0.016,false,g.sceneManager.camera);
    const far={...stream.stats};
    return{before,after,behind,near,far};
  });
  expect(growth.after).toBeGreaterThan(growth.before+100);expect(growth.behind).toBe(0);expect(growth.near.radius).toBe(40);expect(growth.far.radius).toBe(growth.near.radius);
  expect(growth.far.triangles/Math.max(1,growth.far.visibleTiles)).toBeLessThan(growth.near.triangles/growth.near.visibleTiles);
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.updateEnvironmentConfig({proceduralTerrain:{...g.environmentConfig.proceduralTerrain,grassSpacing:0.4}});
    g.proceduralTerrain.update(g.sceneManager.camera.position,{x:0,y:1,z:0},0.016,false,g.sceneManager.camera);
    g.updateEnvironmentConfig({proceduralTerrain:{...g.environmentConfig.proceduralTerrain,grassEnabled:false}});
  });
  await expect.poll(()=>page.evaluate(()=>(window as any).game.proceduralTerrain.grass.tiles.size)).toBe(0);
  expect(errors).toEqual([]);
});

test('terrain rectangle levels the interior and the world sculpt tool edits loaded ground',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.evaluate(()=>{const g=(window as any).game;g.updateEnvironmentConfig({proceduralTerrain:{enabled:true,height:0,baseHeight:2,spawnPlateau:0,grassEnabled:false,waterEnabled:false}});});
  await page.keyboard.press('e');const menu=page.locator('#construction-menu');await menu.getByText('Config Entorno',{exact:true}).click();
  const panel=page.getByRole('region',{name:'Terreno procedural'});await panel.getByText('Editar terreno a mano',{exact:true}).click();
  await panel.getByLabel('Pincel de terreno',{exact:true}).selectOption('rect_flatten');await panel.getByLabel('Altura para aplanar',{exact:true}).fill('8');await panel.getByLabel('Altura para aplanar',{exact:true}).press('Tab');
  const canvas=panel.locator('canvas');await canvas.scrollIntoViewIfNeeded();const box=(await canvas.boundingBox())!;
  await page.mouse.move(box.x+box.width*.35,box.y+box.height*.35);await page.mouse.down();await page.mouse.move(box.x+box.width*.65,box.y+box.height*.65,{steps:4});await page.mouse.up();
  const saved=await page.evaluate(()=>{const g=(window as any).game;const saved=JSON.parse(JSON.stringify(g.saveMap()));g.loadMap(saved);return{height:g.proceduralTerrain.field.height(0,0),stroke:g.environmentConfig.proceduralTerrain.strokes.at(-1)};});
  expect(saved.height).toBe(8);expect(saved.stroke.tool).toBe('rect_flatten');expect(saved.stroke.blend).toBe(8);
  await panel.getByRole('button',{name:'Editar mapa físico en 3D',exact:true}).click();
  const bar=page.locator('#terrain-world-tools');await expect(bar).toBeVisible();await expect(menu).toBeHidden();
  await bar.getByLabel('Herramienta 3D').selectOption('mountain');
  await page.evaluate(()=>{const g=(window as any).game;g.cameraController.isPaused=false;g.cameraController.isFirstPerson=false;g.cameraController.thirdPersonDistance=35;g.cameraController.phi=0.8;g.cameraController.theta=0;});
  // The default third-person camera faces the horizon. Aim below it at the loaded plateau.
  await page.mouse.move(640,600);
  await expect(bar.getByText(/^X .* · Z /)).toBeVisible();
  await page.mouse.click(640,600);
  await expect.poll(()=>page.evaluate(()=>(window as any).game.environmentConfig.proceduralTerrain.strokes.length)).toBe(2);
  await bar.getByRole('button',{name:'Deshacer',exact:true}).click();expect(await page.evaluate(()=>(window as any).game.environmentConfig.proceduralTerrain.strokes.length)).toBe(1);
  await bar.getByRole('button',{name:'Rehacer',exact:true}).click();
  expect(await page.evaluate(()=>(window as any).game.environmentConfig.proceduralTerrain.strokes.length)).toBe(2);
  await page.evaluate(()=>{const g=(window as any).game;g.cameraController.isPaused=false;g.interaction.sync();});
  const before=await page.evaluate(()=>{const p=(window as any).game.character.getPosition();return{x:p.x,z:p.z};});
  await page.keyboard.down('w');
  await expect.poll(()=>page.evaluate(b=>{const p=(window as any).game.character.getPosition();return Math.hypot(p.x-b.x,p.z-b.z);},before)).toBeGreaterThan(0.2);
  await page.keyboard.up('w');
  await page.screenshot({path:'test-results/terrain-world-tools.png'});
  await page.keyboard.press('Escape');await expect(bar).toHaveCount(0);expect(errors).toEqual([]);
});

test('toon and subsurface compile together and keep material settings',async({page})=>{
 // The fixture replaces the route bootstrap, which normally removes this overlay.
 await page.evaluate(()=>document.getElementById('viper-route-loading')?.remove());
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
 const result=await page.evaluate(async()=>{
  const {normalizeCameraLayers}=await import('/src/client/fx/CameraShaderSettings.ts');
  const g=(window as any).game;
  g._loadSingleMapObject({uuid:'sss-sphere',type:'sphere',color:0x55ccaa,originalScale:{x:2,y:2,z:2},pos:{x:0,y:3,z:0},rot:{x:0,y:0,z:0},textureSettings:{subsurface:{enabled:true,strength:1,thickness:0.3,power:3,color:'#ff8844'}}});
  const object=g.sceneManager.scene.children.find(o=>o.userData.uuid==='sss-sphere');
  const layers=normalizeCameraLayers([{effect:'toon',enabled:true,strength:1,toon:{toneSteps:3,outlineWidth:2,outlineColor:'#111111',rimLight:0.3,hatching:0.2}}]);g.updateEnvironmentConfig({cameraLayers:layers});g.sceneManager.update();
  g.editorExplorer.show();g.editorExplorer.selectNode("sss-sphere");g.editorExplorer.switchTab("properties");
  return {layers,config:JSON.parse(JSON.stringify(object.userData.textureSettings))};
 });
 expect(result.layers[0].toon.outlineWidth).toBe(2);expect(result.config.subsurface.enabled).toBe(true);
 await page.getByText('Material translúcido · Subsurface',{exact:true}).click();
 await expect(page.getByLabel('Espesor',{exact:true})).toHaveValue('0.3');
 await page.getByLabel('Espesor',{exact:true}).fill('0.8');await page.getByLabel('Espesor',{exact:true}).press('Tab');
 await page.evaluate(()=>(window as any).game.sceneManager.update());expect(errors).toEqual([]);
});

test('chromatic aberration and light shafts render with translucent materials and survive reload',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
 await page.evaluate(()=>document.getElementById('viper-route-loading')?.remove());
 await page.evaluate(()=>{
  const g=(window as any).game;
  g._loadSingleMapObject({uuid:'shaft-test',type:'shader_light_shaft',color:0xffcc88,originalScale:{x:12,y:18,z:12},pos:{x:0,y:8,z:0},rot:{x:0,y:0,z:0},logicProperties:{lightIntensity:250,shaftLength:25,shaftAngle:22,shaftPitch:30,shaftYaw:45,shaftDensity:.3}});
  g._loadSingleMapObject({uuid:'translucent-test',type:'sphere',color:0x55ccaa,originalScale:{x:2,y:2,z:2},pos:{x:0,y:3,z:0},rot:{x:0,y:0,z:0},textureSettings:{subsurface:{enabled:true,strength:1,thickness:.3,power:3,absorption:2,distortion:.2,color:'#ff8844'}}});
  g._loadSingleMapObject({uuid:'point-test',type:'shader_beacon',color:0xffffff,originalScale:{x:1,y:2,z:1},pos:{x:2,y:4,z:0},rot:{x:0,y:0,z:0}});
  g.updateEnvironmentConfig({cameraLayers:[{effect:'chromatic',enabled:true,strength:1,chromatic:{strength:1.81,centerX:.48,centerY:.67,scale:1.19,animated:true,speed:.7}}]});
  g.sceneManager.update();g.editorExplorer.show();g.editorExplorer.selectNode('shaft-test');g.editorExplorer.switchTab('properties');
 });
 const inspector=page.locator('#object-inspector');await expect(inspector.getByLabel('Alcance del haz (m)',{exact:true})).toHaveValue('25');
 await inspector.getByLabel('Alcance del haz (m)',{exact:true}).fill('30');await inspector.getByLabel('Alcance del haz (m)',{exact:true}).press('Tab');
 const result=await page.evaluate(()=>{
  const g=(window as any).game,saved=JSON.parse(JSON.stringify(g.saveMap()));g.loadMap(saved);g.sceneManager.update();
  const shaft=g.sceneManager.scene.children.find(o=>o.userData.uuid==='shaft-test');let light:any;shaft.traverse(o=>{if(o.isSpotLight)light=o;});
  return{ca:g.environmentConfig.cameraLayers[0],distance:light.distance,intensity:light.intensity,props:shaft.userData.logicProperties,sss:saved.objects.find(o=>o.uuid==='translucent-test').textureSettings.subsurface};
 });
 expect(result.distance).toBe(30);expect(result.intensity).toBe(250);expect(result.props.shaftYaw).toBe(45);expect(result.ca.chromatic.centerX).toBe(.48);expect(result.ca.chromatic.animated).toBe(true);expect(result.sss.absorption).toBe(2);expect(errors).toEqual([]);
});

test('checkpoint circuits link placements, edit in 3D and expose lap signals', async ({ page }) => {
  await page.evaluate(() => document.getElementById("viper-route-loading")?.remove());
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.evaluate(() => {
    const g = (window as any).game;
    const menu = g.constructionMenu;
    menu.toggle();
    menu.switchTab('logic');
  });
  await expect(page.getByText('Colisión de puntos de control', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const g = (window as any).game;
    const item = g.constructionMenu.logicItems.find((i: any) => i.type === 'checkpoint_collision');
    const current = g.inventoryManager.getCurrentItem;
    g.inventoryManager.getCurrentItem = () => item;
    for (const z of [-6, -12]) {
      g.placementManager.lastValidPosition = g.character.getPosition().set(0, 0, z);
      g.useCurrentItem(false);
    }
    g.inventoryManager.getCurrentItem = current;
  });
  await page.getByText('Circuito 1 · Punto 1', { exact: true }).click();
  const panel = page.getByRole('region', { name: 'Puntos de control', exact: true });
  await expect(panel.getByText('Circuito 1 · 2 activos')).toBeVisible();
  await panel.getByRole('button', { name: '↓' }).click();
  await expect(panel.getByRole('button', { name: '2 · Punto 1' })).toBeVisible();
  await expect(panel.getByLabel('Forma')).toHaveValue('wall');
  await expect(panel.getByLabel('X (m)', { exact: true })).toHaveValue('5');
  await expect(panel.getByLabel('Y (m)', { exact: true })).toHaveValue('3');
  await expect(panel.getByLabel('Z (m)', { exact: true })).toHaveValue('0.5');
  await panel.getByLabel('Forma').selectOption('sphere');
  await panel.getByLabel('Radio (m)').fill('2.5');
  await panel.getByLabel('Radio (m)').press('Tab');
  await panel.getByRole('button', { name: 'Circuito', exact: true }).click();
  await panel.getByLabel(/Vueltas para ganar/).fill('1');
  await panel.getByLabel('Mostrar vueltas de todos en partida').check();
  await panel.getByLabel('Señal adicional al completar la vuelta').fill('premio');
  await panel.getByLabel('Señal adicional al completar la vuelta').press('Tab');
  await panel.getByRole('button', { name: '+ Punto', exact: true }).click();
  await expect(panel.getByText('Circuito 1 · 3 activos')).toBeVisible();
  await panel.getByRole('button', { name: 'Jugadores' }).click();
  await panel.getByRole('button', { name: 'Probar circuito' }).click();
  await expect(panel.getByRole('button', { name: 'Detener prueba' })).toBeVisible();
  const events = await page.evaluate(() => {
    const g = (window as any).game;
    const ids: string[] = [];
    g.checkpointSystem.addEventListener('checkpoint', (event: any) => ids.push(event.detail.pointId));
    g.checkpointSystem.addEventListener('lap', () => ids.push('lap'));
    for (const z of [-12, -6, -13]) {
      g.character.rigidBody.setTranslation({ x: 0, y: 0, z }, true);
      g.world.propagateModifiedBodyPositionsToColliders();
      g.updateCollisionLogic(1 / 60);
    }
    return ids;
  });
  expect(events).toHaveLength(4);
  expect(events.at(-1)).toEqual('lap');
  await expect(panel.getByText(/Tú · 1 vuelta/)).toBeVisible();
  await expect(page.locator('#game-hud-layer [data-hud-id=raceNotice]')).toContainText('¡Victoria!');
  await panel.getByText(/Ver tiempos/).click();
  await expect(panel.getByText(/Vuelta 1 · [0-9]+:/)).toBeVisible();
  const result = await page.evaluate(() => {
    const g = (window as any).game;
    const logic = g.constructionMenu.logicSystem;
    const selected = g.objectInspector.selectedObject;
    const result = { attached: g.objectInspector.transformGizmo.target === selected,
      labels: logic.checkpointEditor.overlay.children.length, sensors: false, order: [] as string[] };
    const saved = JSON.parse(JSON.stringify(g.saveMap()));
    g.loadMap(saved);
    const points = g.sceneManager.scene.children.filter((p: any) => p.userData.mapObjectType === 'checkpoint_collision');
    points.sort((a: any, b: any) => a.userData.logicProperties.checkpointOrder - b.userData.logicProperties.checkpointOrder);
    result.order = points.map((p: any) => p.userData.logicProperties.name);
    result.sensors = points.every((p: any) => p.userData.rigidBody.collider(0).isSensor() && p.userData.logicProperties.lapSignal === 'premio' && p.userData.logicProperties.lapsToWin === 1) &&
      points[1].userData.rigidBody.collider(0).radius() === 2.5;
    logic.sequenceEditor.showSignalSelector(() => {});
    return result;
  });
  expect(result).toEqual({ attached: true, labels: 4, sensors: true, order: ['Punto 2', 'Punto 1', 'Punto 3'] });
  await page.getByText('Colisiones Interactivas', { exact: true }).click();
  await expect(page.getByText(/Circuito 1 · Vuelta completa/)).toBeVisible();
  await expect(page.getByText(/Circuito 1 · Victoria/)).toBeVisible();
  await page.evaluate(() => {
    const g = (window as any).game;
    g.gameMode = 'play';
    g.checkpointSystem.clear();
    g.checkpointSystem.sync();
  });
  const standings = page.getByRole('complementary', { name: 'Carrera · Clasificación' });
  await expect(standings).toContainText('Tú');
  await expect(page.locator('#game-hud-layer [data-hud-id=raceLaps]')).toContainText('1 / 1');
  expect(errors).toEqual([]);
});

test('checkpoint walls share H border controls with construction materials', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (/Shader Error|VALIDATE_STATUS/.test(msg.text())) errors.push(msg.text()); });
  await page.evaluate(() => {
    document.getElementById('viper-route-loading')?.remove();
    const g = (window as any).game;
    g._loadSingleMapObject({ uuid: 'wall-border', type: 'wall', color: 0x1899ff,
      originalScale: { x: 5, y: 3, z: 0.5 }, pos: { x: 0, y: 2, z: -6 }, rot: { x: 0, y: 0, z: 0 } });
    g.editorExplorer.show();
    g.editorExplorer.selectNode('wall-border');
    g.editorExplorer.switchTab('properties');
  });
  const toggle = page.getByLabel('Mostrar borde', { exact: true });
  await toggle.check();
  await page.getByLabel('Grosor del borde',{exact:true}).fill('5');
  await page.getByLabel('Color del borde', { exact: true }).fill('#fe6622');
  await page.getByLabel('Opacidad del borde').fill('0.5');
  const border = () => page.evaluate(() => {
    const g = (window as any).game;
    g.sceneManager.update();
    const wall = g.resolveObject3D('wall-border');
    const line = wall.children.find((c: any) => c.userData.isMapBorder);
    return line && [line.material.linewidth, line.material.opacity, line.material.color.getHexString()];
  });
  expect(await border()).toEqual([5, 0.5, 'fe6622']);
  await page.getByRole('button', { name: 'Quitar borde', exact: true }).click();
  expect(await border()).toBeUndefined();
  await toggle.check();
  await page.evaluate(() => {
    const g = (window as any).game;
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
  });
  expect(await border()).toEqual([5, 0.5, 'fe6622']);
  expect(errors).toEqual([]);
});

test('race HUD notices and standings can be dragged and saved for a role', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.evaluate(() => {
    document.getElementById('viper-route-loading')?.remove();
    const g = (window as any).game;
    g.constructionMenu.playerConfigPanel.hudPanel.open(g.playerConfigManager.getCurrentProfile());
  });
  await page.getByText('Carrera · Dirección',{exact:true}).locator('..').click();
  const missing = page.getByLabel('Guiar a controles obligatorios omitidos');
  await expect(missing).toBeChecked();
  await missing.uncheck();
  await page.getByLabel('Solo mostrar la flecha').uncheck();
  await page.getByRole('button',{name:'Vista previa de Dirección equivocada'}).click();
  await page.locator('.drag-handle').getByRole('button',{name:'−',exact:true}).click();
  for (const id of ['raceDirection', 'raceNotice', 'raceStandings', 'raceMinimap', 'racePosition', 'raceLaps']) {
    const widget = page.locator('[data-hud-id="' + id + '"]:visible');
    await expect(widget).toBeVisible();
    if (id === 'raceDirection') {
      await expect(widget).toHaveCSS('opacity','1');
      await expect(widget).toContainText('Dirección equivocada');
      await widget.screenshot({path:'test-results/race-direction.png'});
    }
    const pos = () => page.evaluate(id => (window as any).game.constructionMenu.playerConfigPanel.hudPanel.tempSettings[id + 'Pos'], id);
    const initial = await pos();
    const rect = (await widget.boundingBox())!;
    const x = rect.x + rect.width / 2, y = rect.y + Math.min(44,rect.height-6);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 60, y + 70, { steps: 5 });
    await page.mouse.up();
    expect(await pos()).not.toEqual(initial);
  }
  const saved = await page.evaluate(() => {
    const g = (window as any).game;
    const panel = g.constructionMenu.playerConfigPanel.hudPanel;
    panel.save();
    const s = g.playerConfigManager.getCurrentProfile().hudSettings;
    g.hud.createHUD(s);
    g.hud.showRaceNotice({ title: 'Vuelta 2', lines: ['Puesto 1'] });
    return s.raceDirectionMissing === false && ['raceDirectionPos','raceNoticePos', 'raceStandingsPos','raceMinimapPos','raceLapsPos','racePositionPos'].every(k => JSON.stringify(s[k]) === JSON.stringify(panel.tempSettings[k]));
  });
  expect(saved).toBe(true);
  await expect(page.locator('#game-hud-layer [data-hud-id=raceNotice]')).toBeVisible();
  await page.evaluate(() => {
    const g = (window as any).game;
    g.hud.createHUD({ ...g.playerConfigManager.getCurrentProfile().hudSettings, showRaceNotice: false });
  });
  await expect(page.locator('#game-hud-layer [data-hud-id=raceNotice]')).toHaveCount(0);
  const visible = await page.evaluate(() => {
    const g = (window as any).game;
    const lines = Array.from({ length: 10 }, (_, i) => [String(i + 1) + '.º Jugador', 'Mejor 00:22.180']).flat();
    g.hud.updateRaceStandings([{ title: 'Clasificación', lines, localIndex: 9 }]);
    const list = g.hud.getHudElement('raceStandings').firstElementChild;
    return list.scrollTop > 0 && list.lastElementChild.lastElementChild.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom;
  });
  expect(visible).toBe(true);
  expect(errors).toEqual([]);
});

test('H edits every road checkpoint in place and retains physics and materials on reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluate(() => {
    const g = (window as any).game;
    g.constructionMenu.createNewRoadTrack({ name: 'Curva', closed: false, width: 10,
      points: [{ x: -50, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, { x: 30, y: 5, z: 60 }] });
  });
  const editor = page.locator('#road-track-editor');
  await editor.getByText('Puntos de control', { exact: true }).click();
  await editor.getByLabel('Activar puntos de control').check();
  await editor.getByLabel('Cantidad automática').fill('3');
  await editor.getByLabel('Cantidad automática').press('Tab');
  await editor.getByRole('button', { name: 'Editar todos en H' }).click();
  const panel = page.locator('#object-inspector');
  await panel.getByText('Editar solo este punto', {exact:true}).click();
  await panel.getByText('Seleccionar todos los puntos (3)').click();
  const read = () => page.evaluate(() => {
    const g = (window as any).game;
    return g.sceneManager.scene.children.filter((o:any) => o.userData.logicProperties?.roadId)
      .sort((a:any,b:any) => a.userData.uuid.localeCompare(b.userData.uuid))
      .map((o:any) => {
        const d = o.userData, c = d.rigidBody.collider(0), h = c.halfExtents();
        return { pos:o.position.toArray(), rot:o.quaternion.toArray(), y:o.rotation.y,
          size:[h.x*2,h.y*2,h.z*2], sensor:c.isSensor(), diff:o.position.distanceTo(c.translation()),
          angle:Math.abs(o.quaternion.dot(o.quaternion.clone().copy(c.rotation()))), hidden:!!d.invisible && !o.visible,
          rim:d.rimGroupId, path:d.texturePath, map:!!o.material.map, repeat:d.textureSettings.repeatX,
          signal:d.logicProperties.pointSignal, detection:d.logicProperties.detection };
      });
  });
  const before = await read();
  expect(before).toHaveLength(3);
  const change = async (label: string, value: string) => {
    const input = panel.getByLabel(label, {exact:true});
    await input.fill(value);
    await input.press('Tab');
  };
  await change('Y°', '30');
  await change('Ancho', '14');
  await change('Alto', '6');
  await change('Z (m)', '2');
  await panel.getByLabel('Detección').selectOption('center');
  await change('Señal adicional al pasar', 'meta_test');
  await panel.locator('[title="Ladrillo"]').click();
  await change('Repetir U', '3');
  await panel.getByLabel('Ver con rim').check();
  await expect.poll(async () => (await read()).filter((p:any) => p.map).length).toBe(3);
  await panel.getByLabel('Invisible (Solo Colisión)').check();
  const edited = await read();
  for (const [i,p] of edited.entries()) {
    expect(p.pos).toEqual(before[i].pos);
    expect(p.y).toBeCloseTo(Math.PI / 6);
    expect(p).toMatchObject({size:[14,6,2],sensor:true,hidden:true,repeat:3,signal:'meta_test',detection:'center'});
    expect(p.rim).toBeTruthy();
    expect(p.path).toContain('brick.png');
    expect(p.angle).toBeCloseTo(1,5);
  }
  await page.evaluate(() => {
    const g = (window as any).game;
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
  });
  const restored = await read();
  expect(restored).toHaveLength(3);
  for (const [i,p] of restored.entries()) {
    expect(p).toMatchObject({size:[14,6,2],sensor:true,hidden:true,repeat:3,signal:'meta_test',
      detection:'center',rim:edited[i].rim,path:edited[i].path});
    expect(p.diff).toBeLessThan(0.001);
    expect(p.angle).toBeCloseTo(1,5);
    for (let j=0;j<3;j++) expect(p.pos[j]).toBeCloseTo(before[i].pos[j],5);
    // q and -q encode the same rotation after Euler serialization.
    const dot = p.rot.reduce((sum:number,v:number,j:number) => sum + v * edited[i].rot[j], 0);
    expect(Math.abs(dot)).toBeCloseTo(1,5);
  }
  await page.evaluate(() => {
    const g = (window as any).game;
    const road = g.editableMapObjects.find((o:any) => o.userData.isRoadTrack);
    road.updateRoad({checkpoints:{...road.roadSettings.checkpoints, enabled:false}});
    road.updateRoad({checkpoints:{...road.roadSettings.checkpoints, enabled:true}});
  });
  const reactivated = await read();
  expect(reactivated).toHaveLength(3);
  for (const [i,p] of reactivated.entries()) {
    expect(p).toMatchObject({size:[14,6,2],hidden:true,repeat:3,rim:edited[i].rim,path:edited[i].path});
    expect(p.y).toBeCloseTo(Math.PI/6);
  }
  await page.evaluate(() => {
    const g = (window as any).game;
    const ids = g.sceneManager.scene.children.filter((o:any) => o.userData.logicProperties?.roadId)
      .map((o:any) => o.userData.uuid);
    g.editorExplorer.show();
    g.editorExplorer.switchTab('properties');
    g.editorSelection.setSelection(ids, ids[0], 'road-checkpoints');
  });
  await panel.getByText('Recuperar ancho y giro de la pista').click();
  await panel.getByLabel('Invisible (Solo Colisión)').uncheck();
  await expect.poll(async () => (await read()).filter((p:any) => p.map && !p.hidden).length).toBe(3);
  for (const [i,p] of (await read()).entries()) {
    expect(p.size[0]).toBeCloseTo(before[i].size[0]);
    expect(p.y).toBeCloseTo(before[i].y);
    expect(p.size.slice(1)).toEqual([6,2]);
    expect(p.repeat).toBe(3);
  }
  expect(errors).toEqual([]);
});

test('H bulk checkpoint shape and radius respect circuit and single selection', async ({page}) => {
  await page.evaluate(() => {
    const g = (window as any).game;
    for (let i=0;i<3;i++) g._loadSingleMapObject({
      uuid:'gate'+i,type:'checkpoint_collision',color:0xff0000,originalScale:{shapeType:'wall',x:4,y:3,z:1},
      pos:{x:i*10,y:2,z:-6},rot:{x:0,y:i,z:0},logicProperties:{circuitId:i===2?'other':'race'}
    });
    g.editorExplorer.show();
    g.editorExplorer.selectNode('gate0');
    g.editorExplorer.switchTab('properties');
  });
  const panel = page.locator('#object-inspector');
  await panel.getByText('Seleccionar todos los puntos (2)').click();
  await expect(panel.getByLabel('Y°', {exact:true})).toHaveAttribute('placeholder', 'Varios');
  await expect(panel.getByLabel('Y°', {exact:true})).toHaveValue('');
  const dragged = await page.evaluate(() => {
    const g = (window as any).game;
    const gizmo = g.objectInspector.transformGizmo;
    for (const mode of ['scale','rotate']) {
      gizmo.setMode(mode);
      gizmo.controls.dispatchEvent({type:'mouseDown'});
      if (mode==='scale') gizmo.proxy.scale.y *= 2;
      else gizmo.proxy.rotateY(0.2);
      gizmo.controls.dispatchEvent({type:'objectChange'});
      gizmo.controls.dispatchEvent({type:'mouseUp'});
    }
    return { modes:gizmo.getSupportedModes(), points:[0,1,2].map(i => {
      const point = g.resolveObject3D('gate'+i);
      return [point.position.toArray(),point.userData.originalScale.y,point.rotation.y];
    }) };
  });
  expect(dragged.modes).not.toContain('translate');
  expect(dragged.points[0][1]).toBe(6);
  expect(dragged.points[1][1]).toBe(6);
  expect(dragged.points[1][0]).toEqual([10,2,-6]);
  expect(dragged.points[1][2]).toBeCloseTo(1.2);
  expect(dragged.points[2]).toEqual([[20,2,-6],3,2]);
  await panel.getByLabel('Forma').selectOption('sphere');
  const radius = panel.getByLabel('Radio (m)');
  await radius.fill('2.5');
  await radius.press('Tab');
  await panel.getByLabel('Ver con rim').check();
  await panel.getByLabel('Invisible (Solo Colisión)').check();
  await panel.getByLabel('Invisible (Solo Colisión)').uncheck();
  await panel.locator('[title="Madera"]').click();
  await panel.locator('[title="Ninguna"]').click();
  await panel.getByText('Editar solo este punto', {exact:true}).click();
  await radius.fill('3');
  await radius.press('Tab');
  const data = await page.evaluate(() => [0,1,2].map(i => {
    const o = (window as any).game.resolveObject3D('gate'+i), d = o.userData;
    return [o.position.x,o.visible,!!d.rimGroupId,!!d.texturePath,!!o.material.map,d.shapeType,
      d.shapeType==='sphere' ? d.rigidBody.collider(0).radius() : d.originalScale.x];
  }));
  expect(data).toEqual([[0,true,true,false,false,'sphere',3],[10,true,true,false,false,'sphere',2.5],
    [20,true,false,false,false,'wall',4]]);
});

test('road checkpoints follow the mesh, support manual placement and share H appearance by circuit', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluate(() => {
    document.getElementById('viper-route-loading')?.remove();
    const g = (window as any).game;
    g.constructionMenu.createNewRoadTrack({ name: 'Autopista', closed: false, width: 10,
      points: [{ x: -50, y: 0, z: 0 }, { x: 50, y: 0, z: 0 }] });
    const e = g.constructionMenu.roadTrackEditor;
    e.zoom = 4;
    e.draw2D();
  });
  const editor = page.locator('#road-track-editor');
  await editor.getByText('Puntos de control', { exact: true }).click();
  await editor.getByLabel('Activar puntos de control').check();
  const count = editor.getByLabel('Cantidad automática');
  await count.fill('3');
  await count.press('Tab');
  const points = () => page.evaluate(() => (window as any).game.sceneManager.scene.children
    .filter((p: any) => p.userData.logicProperties?.roadId)
    .sort((a: any,b: any) => a.userData.logicProperties.checkpointOrder - b.userData.logicProperties.checkpointOrder)
    .map((p: any) => {
      const c = p.userData.rigidBody.collider(0);
      return { id: p.userData.uuid, x: p.position.x, y: p.position.y, z: p.position.z, color: p.material.color.getHexString(), opacity: p.material.opacity,
        width: 2 * c.halfExtents().x, sensor: c.isSensor(), error: p.position.distanceTo(c.translation()),
        line: p.children.find((o: any) => o.userData.isMapBorder)?.material.linewidth };
    }));
  expect((await points()).map(p => Math.round(p.x))).toEqual([-50, 0, 50]);
  expect((await points()).every(p => p.sensor && p.width === 11)).toBe(true);
  const pixel = (x: number) => page.evaluate(x => {
    const e = (window as any).game.constructionMenu.roadTrackEditor;
    const p = e.worldToCanvas(x, 0), box = e.canvas.getBoundingClientRect();
    return { x: p.x + box.left, y: p.y + box.top };
  }, x);
  const start = await pixel(22), end = await pixel(33);
  await page.mouse.click(start.x, start.y);
  await expect(editor.getByLabel('Manual · distancia (m)')).toBeVisible();
  const initial = await points();
  expect(initial).toHaveLength(4);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 6 });
  await page.mouse.up();
  expect((await points())[2].x).toBeCloseTo(33, 0);
  await count.fill('0');
  await count.press('Tab');
  expect(await points()).toHaveLength(1);
  await editor.getByLabel('Activar puntos de control').uncheck();
  expect(await points()).toHaveLength(0);
  await editor.getByLabel('Activar puntos de control').check();
  expect((await points())[0].id).toEqual(initial[2].id);
  await count.fill('3');
  await count.press('Tab');
  await editor.getByRole('button', { name: 'Editar todos en H' }).click();
  await page.getByRole('button', { name: 'Editar solo este punto', exact: true }).click();
  await page.getByRole('button', { name: 'Seleccionar todos los puntos (4)' }).click();
  await page.getByLabel('Color del objeto', { exact: true }).fill('#fb4671');
  await page.getByLabel('Opacidad del objeto', { exact: true }).fill('0.4');
  await page.getByLabel('Mostrar borde', { exact: true }).uncheck();
  expect((await points()).every(p => p.line === undefined)).toBe(true);
  await page.getByLabel('Mostrar borde', { exact: true }).check();
  await page.getByLabel('Grosor del borde',{exact:true}).fill('4');
  expect((await points()).every(p => p.line === 4 && p.color === 'fb4671' && p.opacity === 0.4)).toBe(true);
  await page.evaluate(() => {
    const g = (window as any).game;
    const road = g.constructionMenu.roadTrackEditor.currentRoad;
    road.updateRoad({ width: 16 });
    road.setWorldPosition(15, 4, -10);
    road.setWorldRotation(0, Math.PI / 2, 0);
    const saved = JSON.parse(JSON.stringify(g.saveMap()));
    saved.objects.reverse();
    g.loadMap(saved);
  });
  const loaded = await points();
  expect(loaded.map(p => p.id)).toEqual(initial.map(p => p.id));
  expect(loaded.every(p => p.width === 17 && p.error < 0.001 && p.line === 4 && p.color === 'fb4671' && p.opacity === 0.4)).toBe(true);
  expect(loaded[2].z).toBeCloseTo(-43, 0);
  await page.evaluate(() => {
    const g = (window as any).game;
    g.deleteObjectByUuid(g.editableMapObjects.find((o: any) => o.userData.isRoadTrack).userData.uuid);
  });
  expect(await points()).toHaveLength(0);
  expect(errors).toEqual([]);
});

test('circuit rescue zones work on foot, animate the provided model and restore the last motorcycle', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluate(() => {
    document.getElementById('viper-route-loading')?.remove();
    const g = (window as any).game;
    g.constructionMenu.createNewRoadTrack({ name: 'Rescate', closed: false, width: 10,
      points: [{ x: -40, y: 0, z: 0 }, { x: 40, y: 0, z: 0 }] });
    const e = g.constructionMenu.roadTrackEditor;
    e.zoom = 4;
    e.draw2D();
  });
  const editor = page.locator('#road-track-editor');
  await editor.getByText('Puntos de control', { exact: true }).click();
  await editor.getByLabel('Activar puntos de control').check();
  // Exercise the independent off-track rules even with a disabled motorcycle.
  await editor.getByLabel('Solo se destruye la moto').uncheck();
  await editor.getByLabel('Activar recuperación').check();
  await editor.getByLabel('Duración del rescate (s)').fill('5');
  await editor.getByRole('button', { name: 'Colocar zona en el plano' }).click();
  const xy = await page.evaluate(() => {
    const e = (window as any).game.constructionMenu.roadTrackEditor;
    const p = e.worldToCanvas(12, 15), box = e.canvas.getBoundingClientRect();
    return { x: p.x + box.left, y: p.y + box.top };
  });
  await page.mouse.click(xy.x, xy.y);
  await expect(editor.getByLabel('Al tocar', { exact: true })).toBeVisible();
  await editor.getByRole('button', { name: 'Listo / Guardar' }).click();
  const zone = await page.evaluate(() => {
    const g = (window as any).game;
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
    const z = g.sceneManager.scene.children.find((o: any) => o.userData.logicProperties?.recoveryCircuitId);
    const id = z.userData.logicProperties.recoveryCircuitId;
    g.checkpointSystem.toggleTest(id);
    g.character.rigidBody.setTranslation(z.position, true);
    g.character.rigidBody.setNextKinematicTranslation(z.position);
    g.world.propagateModifiedBodyPositionsToColliders();
    return z.userData.rigidBody.collider(0).isSensor();
  });
  expect(zone).toBe(true);
  await page.waitForFunction(() => !!(window as any).game.checkpointSystem.recovery.flight?.visual?.mixer, null, { timeout: 5000 });
  await page.waitForFunction(() => (window as any).game.cameraController.recoveryFraming > 0.9);
  const result = await page.evaluate(() => {
    const g = (window as any).game;
    const s = g.checkpointSystem, recovery = s.recovery, visual = recovery.flight.visual;
    const advance = (dt: number) => { recovery.update(dt, s.testing); s.update(dt); };
    advance(0.1);
    const fishing = visual.action.getClip().name;
    advance(Math.max(0, 4.5 - recovery.flight.elapsed));
    const hello = visual.action.getClip().name;
    advance(1);
    const start = g.sceneManager.scene.children.find((o: any) => o.userData.logicProperties?.checkpointOrder === 1);
    const foot = g.character.getPosition().distanceTo(start.position) < 1.6 && !g.character.collider.isSensor();
    const zone = g.sceneManager.scene.children.find((o: any) => o.userData.logicProperties?.recoveryCircuitId);
    g._loadSingleMapObject({ type: 'motorbike', uuid: 'rescue-test', originalScale: { x: 0.85, y: 1.25, z: 2.4 },
      pos: { x: -39, y: 1, z: 0 }, rot: { x: 0, y: 0, z: 0 }, logicProperties: { durabilityEnabled: true, durability: 100 } });
    const v = g.vehicleSystem, bike = g.resolveObject3D('rescue-test');
    const nearest = v.nearest;
    v.nearest = () => bike;
    const mounted = v.interact();
    v.nearest = nearest;
    const trigger = () => {
      advance(4);
      bike.position.copy(zone.position);
      bike.userData.rigidBody.setTranslation(zone.position, true);
      g.world.propagateModifiedBodyPositionsToColliders();
      advance(0.016);
    };
    trigger();
    const carry = recovery.active && recovery.flight.carried === bike;
    advance(6);
    const riding = v.mounted === bike && bike.position.distanceTo(start.position) < 1.6;
    bike.userData.logicProperties.durability = 0;
    trigger();
    const unseated = recovery.active && !v.mounted;
    advance(6);
    const beside = Math.abs(bike.position.distanceTo(g.character.getPosition()) - 2) < 0.25;
    const rescueOnFoot = () => {
      advance(4);
      g.character.rigidBody.setTranslation(zone.position, true);
      g.world.propagateModifiedBodyPositionsToColliders();
      advance(0.016);
      advance(6);
    };
    bike.position.set(35, 1, -14);
    bike.userData.vehicleDriver = 'another-player';
    rescueOnFoot();
    const occupied = bike.position.x === 35;
    delete bike.userData.vehicleDriver;
    zone.userData.logicProperties.recoveryVehicle = 'player';
    rescueOnFoot();
    const justPlayer = bike.position.x === 35;
    zone.userData.logicProperties.recoveryVehicle = 'beside';
    rescueOnFoot();
    const lost = bike.position.distanceTo(g.character.getPosition()) < 2.3;
    return { fishing, hello, foot, mounted, carry, riding, unseated, repaired: bike.userData.logicProperties.durability,
      beside, occupied, justPlayer, lost, released: !recovery.active && !g.character.collider.isSensor() && g.cameraController.recoveryFraming === 0 };
  });
  expect(result).toEqual({ fishing: 'Fishing', hello: 'Hello', foot: true, mounted: true, carry: true,
    riding: true, unseated: true, repaired: 100, beside: true, occupied: true, justPlayer: true, lost: true, released: true });
  expect(errors).toEqual([]);
});

test('multiplayer recovery follows each rider over WebSocket without controlling the observer', async ({ page, context }) => {
  await context.routeWebSocket(/:4178\/ws$/, socket => socket.close());
  await context.grantPermissions(['local-network-access'], { origin: 'http://127.0.0.1:4178' });
  const { WebSocketServer } = await import('ws');
  const { createServer } = await import('vite');
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  const { RoomManager } = await vite.ssrLoadModule('/server/managers/RoomManager.ts');
  const { MessageRouter } = await vite.ssrLoadModule('/server/handlers/MessageRouter.ts');
  const { registerHandlers } = await vite.ssrLoadModule('/server/handlers/Handlers.ts');
  const room = new RoomManager(), router = new MessageRouter();
  registerHandlers(router);
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  let serial = 0, parks = 0;
  wss.on('connection', ws => {
    const playerId = 'rider' + ++serial, roomId = 'E2E';
    ws.on('message', bytes => {
      const msg = JSON.parse(bytes.toString());
      if (msg.actionType === 'motorbikePark') parks++;
      if (msg.type === 'joinRoom') {
        room.addPlayer(roomId, playerId, playerId, { x: 0, y: 1, z: 0 }, ws);
        ws.send(JSON.stringify({ type: 'welcome', playerId, playerName: playerId, raceSession: room.getRaceSession(roomId) }));
      } else router.dispatch({ ws, roomId, playerId, room }, msg);
    });
  });
  const peer = await context.newPage();
  const errors: string[] = [];
  try {
    await openEditor(peer);
    const port = (wss.address() as any).port;
    for (const client of [page, peer]) {
      client.on('pageerror', err => errors.push(err.message));
      // Let the editor's delayed auto-connect run before replacing its socket
      // with the isolated test server, even on a slow browser.
      await client.waitForFunction(() => !!(window as any).game.networkManager.serverUrl);
      await client.evaluate(port => {
        const g = (window as any).game;
        g.networkManager.disconnect();
        const add = (type: string, uuid: string, x: number, logicProperties: any) => g._loadSingleMapObject({
          type, uuid, pos: { x, y: 1.5, z: 0 }, rot: { x: 0, y: 0, z: 0 },
          originalScale: type === 'motorbike' ? { x: 0.85, y: 1.25, z: 2.4 } : { x: 5, y: 3, z: 4 }, logicProperties });
        add('checkpoint_collision','cp', -14, { circuitId: 'race', recovery: { enabled: true, duration: 12 } });
        add('interactive_collision','zone', 14, { recoveryCircuitId: 'race', isTraversable: true });
        const zone = g.resolveObject3D('zone');
        zone.position.y = -26;
        zone.userData.rigidBody.setTranslation(zone.position, true);
        g.environmentConfig.fallDeath = true;
        g.environmentConfig.fallDeathY = -20;
        add('motorbike','bike', 6, {});
        g.checkpointSystem.toggleTest('race');
        g.networkManager.connect('ws://127.0.0.1:' + port);
      }, port);
      await client.waitForFunction(() => (window as any).game.networkManager.playerId, null, { timeout: 6000 });
    }
    const trigger = (client: typeof page, ride: boolean) => client.evaluate(ride => {
      const g = (window as any).game, v = g.vehicleSystem, zone = g.resolveObject3D('zone');
      const bike = g.resolveObject3D('bike');
      if (ride) {
        const nearest = v.nearest;
        v.nearest = () => bike;
        if (!v.interact()) throw Error('mount');
        v.nearest = nearest;
        bike.position.copy(zone.position);
      }
      const body = ride ? bike.userData.rigidBody : g.character.rigidBody;
      body.setTranslation(zone.position, true);
      body.setNextKinematicTranslation(zone.position);
      g.world.propagateModifiedBodyPositionsToColliders();
    }, ride);
    await trigger(page, true);
    const visible = (client: typeof page) => client.waitForFunction(() =>
      !![...(window as any).game.networkManager.remotePlayers.values()][0]?.recovery.visual?.mixer, null, { timeout: 7000 });
    await visible(peer);
    expect(await peer.evaluate(() => {
      const g = (window as any).game, b = g.resolveObject3D('bike');
      const remote = [...g.networkManager.remotePlayers.values()][0];
      return !g.checkpointSystem.recovery.active && !g.vehicleSystem.mounted && g.cameraController.recoveryFraming === 0 &&
        b.userData.vehicleDriver === remote.playerId && b.userData.rigidBody.collider(0).isSensor() && remote.currentPosition.distanceTo(b.position) < 2;
    })).toBe(true);
    await trigger(peer, false);
    await visible(page);
    for (const client of [page, peer]) expect(await client.evaluate(() => {
      const g = (window as any).game, local = g.checkpointSystem.recovery.flight;
      const remote = [...g.networkManager.remotePlayers.values()][0].recovery;
      return !!local && local.id !== remote.snapshot.id && local.visual.root !== remote.visual.root;
    })).toBe(true);
    await page.evaluate(() => {
      const s = (window as any).game.checkpointSystem;
      s.recovery.update(14, s.testing);
      s.update(14);
    });
    await peer.waitForFunction(() => {
      const g = (window as any).game;
      return ![...g.networkManager.remotePlayers.values()][0].recovery.visual &&
        !g.resolveObject3D('bike').userData.rigidBody.collider(0).isSensor();
    });
    expect(await peer.evaluate(() => (window as any).game.checkpointSystem.recovery.active)).toBe(true);
    expect(serial).toBe(2);
    expect(parks).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await peer.close();
    for (const ws of wss.clients) ws.terminate();
    wss.close();
    await vite.close();
  }
});

test('road loop brush edits two independent vertical loops, undo and map roundtrip', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluate(() => {
    document.getElementById('viper-route-loading')?.remove();
    const g = (window as any).game;
    g.constructionMenu.createNewRoadTrack({ closed: false, width: 10,
      points: [{ x: -100, y: 0, z: 0 }, { x: 100, y: 0, z: 0 }] });
    const e = g.constructionMenu.roadTrackEditor;
    e.zoom = 3; e.draw2D();
  });
  const editor = page.locator('#road-track-editor');
  await editor.getByText('Loops 360°', { exact: true }).click();
  const draw = async (x: number) => {
    const pos = await page.evaluate(x => {
      const e = (window as any).game.constructionMenu.roadTrackEditor;
      const p = e.worldToCanvas(x, 0), box = e.canvas.getBoundingClientRect();
      return { x: p.x + box.left, y: p.y + box.top };
    }, x);
    await page.mouse.click(pos.x, pos.y);
  };
  await draw(-40);
  const set = async (name: string, value: string) => {
    const input = editor.getByRole('spinbutton', { name, exact: true });
    await input.fill(value); await input.press('Tab');
  };
  await set('Radio (m)', '15');
  await set('Desnivel de salida (m)', '4');
  await set('Transición de salida (m)', '30');
  await draw(40);
  await set('Radio (m)', '19');
  await editor.getByRole('button', { name: /^Loop 1 / }).click();
  await expect(editor.getByRole('spinbutton', { name: 'Radio (m)' })).toHaveValue('15.0');
  await editor.getByRole('button', { name: 'Eliminar este loop' }).click();
  await expect(editor.getByRole('button', { name: /^Loop 2 / })).toHaveCount(0);
  await page.evaluate(() => (window as any).game.constructionMenu.roadTrackEditor.undo());
  await expect(editor.getByRole('button', { name: /^Loop 2 / })).toBeVisible();
  await editor.getByRole('button', { name: 'Listo / Guardar' }).click();
  const loops = await page.evaluate(() => {
    const g = (window as any).game;
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
    const road = g.sceneManager.scene.children.find((o: any) => o.userData.isRoadTrack);
    return [road.roadSettings.loops.map((l: any) => [l.radius, l.rise, l.exit]), Math.round(road.geometry.boundingBox.max.y),
      road.userData.rigidBody.collider(0).vertices().length === road.geometry.attributes.position.array.length];
  });
  expect(loops).toEqual([[[15,4,30],[19,0,21]],38,true]);
  expect(errors).toEqual([]);
});

test('bank brush and profile band independently edit, resize and save signed road rolls', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluate(() => {
    document.getElementById('viper-route-loading')?.remove();
    const g = (window as any).game;
    g.constructionMenu.createNewRoadTrack({ closed: false, width: 10,
      points: [{ x: -150, y: 0, z: 0 }, { x: 150, y: 0, z: 0 }] });
    const e = g.constructionMenu.roadTrackEditor;
    e.zoom = 2; e.panX = e.panZ = 0; e.draw2D();
  });
  const editor = page.locator('#road-track-editor');
  await editor.getByText('Elevación', { exact: true }).click();
  await editor.getByRole('button', { name: 'Pincel de peralte' }).click();
  const p = await page.evaluate(() => {
    const e = (window as any).game.constructionMenu.roadTrackEditor;
    const pt = e.worldToCanvas(-135, 0), box = e.canvas.getBoundingClientRect();
    return { x: pt.x + box.left, y: pt.y + box.top };
  });
  const drag = async (x: number, y: number, end: number) => {
    await page.mouse.move(x,y); await page.mouse.down();
    await page.mouse.move(end,y,{ steps: 8 }); await page.mouse.up();
  };
  await drag(p.x,p.y,p.x+240);
  await editor.getByRole('button', { name: 'Techo 180°' }).click();
  const bar = editor.locator('canvas[aria-label="Peraltes por tramo"]');
  const r = (await bar.boundingBox())!;
  const slide = (a: number,b: number) => drag(r.x+a*r.width, r.y+r.height/2, r.x+b*r.width);
  await slide(0.55,0.9);
  const angle = editor.getByRole('spinbutton',{ name: 'Ángulo del tramo (°)' });
  await angle.fill('-720'); await angle.press('Tab');
  const banks = () => page.evaluate(() => (window as any).game.constructionMenu.roadTrackEditor.currentRoad.roadSettings.banks);
  await expect.poll(async () => (await banks()).map((b: any) => b.angle)).toEqual([180,-720]);
  await slide(0.9,0.96);
  expect((await banks())[1].end).toBeCloseTo(0.96,2);
  await editor.getByRole('button',{ name: /^Tramo 1 / }).click();
  await expect(angle).toHaveValue('180');
  await editor.getByRole('button',{ name: 'Eliminar peralte' }).click();
  expect((await banks()).length).toBe(1);
  await page.evaluate(() => (window as any).game.constructionMenu.roadTrackEditor.undo());
  await expect(angle).toHaveValue('180');
  const before = await banks();
  await editor.getByRole('button', { name: 'Listo / Guardar' }).click();
  expect(await page.evaluate(() => {
    const g = (window as any).game;
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
    const road = g.sceneManager.scene.children.find((o: any) => o.userData.isRoadTrack);
    return road.roadSettings.banks;
  })).toEqual(before);
  expect(errors).toEqual([]);
});

test('large banked road renders only visible sectors with the same pixels as the full mesh', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js' as string);
    const { RoadTrackObject } = await import('/src/client/roads/RoadTrackObject.ts' as string);
    const g = (window as any).game, renderer = g.sceneManager.renderer;
    const points = Array.from({length: 48}, (_, i) => {
      const a = 2 * Math.PI * i / 48;
      return { x: 240 * Math.cos(a), y: 0, z: 240 * Math.sin(a) };
    });
    const road = new RoadTrackObject({ points, width: 12, pathVersion: 1,
      banks: [{id:'spin', start:0.01, end:0.11, angle:360, hold:0.3, lift:true, assist:true}] });
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    const full = new THREE.Mesh(road.geometry.clone(), road.material);
    full.geometry.setDrawRange(0, Infinity);
    full.position.copy(road.position);
    scene.add(road, full, new THREE.AmbientLight(0xffffff, 2));
    const target = new THREE.WebGLRenderTarget(320, 200);
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    const camera = new THREE.PerspectiveCamera(65, 1.6, 0.1, 125);
    const render = (partitioned: boolean) => {
      road.visible = partitioned;
      full.visible = !partitioned;
      renderer.clear();
      renderer.info.reset();
      renderer.render(scene, camera);
      const pixels = new Uint8Array(320 * 200 * 4);
      renderer.readRenderTargetPixels(target, 0, 0, 320, 200, pixels);
      return { pixels, count: renderer.info.render.triangles };
    };
    const frames = [];
    for (const direction of [1, -1]) {
      camera.position.set(240 * direction, 4, 0);
      camera.lookAt(240 * direction, 2, 20 * direction);
      const expected = render(false), actual = render(true);
      let changed = 0, lit = 0;
      for (let i = 0; i < actual.pixels.length; i++) {
        if (actual.pixels[i] !== expected.pixels[i]) changed++;
        if (i % 4 === 0 && actual.pixels[i]! > 0) lit++;
      }
      frames.push({ full: expected.count, visible: actual.count, changed, lit });
    }
    renderer.setRenderTarget(previous);
    target.dispose();
    full.geometry.dispose();
    road.dispose();
    return frames;
  });
  console.log('Road WebGL comparison', result);
  for (const frame of result) {
    expect(frame.lit).toBeGreaterThan(500);
    expect(frame.full).toBeGreaterThan(100000);
    expect(frame.visible).toBeLessThan(frame.full / 4);
    expect(frame.changed).toBe(0);
  }
});

test('map zones stream only local textures and keep distant colliders and saved flags intact', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/zone-test-*.png', route => {
    requests.push(route.request().url().split('/').pop()!);
    return route.fulfill({ contentType: 'image/png', body: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=', 'base64') });
  });
  await page.evaluate(() => {
    const g = (window as any).game;
    cancelAnimationFrame(g.animationFrameId);
    const mgr = g.sceneManager;
    mgr.setRenderDistance(100);
    for (const [id,x] of [['west',-220],['east',220]] as const) {
      g._loadSingleMapObject({uuid:id,type:'wall',originalScale:{x:5,y:4,z:5},pos:{x,y:2,z:0},
        rot:{x:0,y:0,z:0},texturePath:'/zone-test-'+id+'.png',color:0xffffff});
    }
    g.world.step();
    mgr.camera.position.set(-220,3,12);
    mgr.camera.lookAt(-220,2,0);
    mgr.update();
  });
  const loaded = (id: string) => page.evaluate(id => !!(window as any).game.resolveObject3D(id).material.map?.image, id);
  await expect.poll(() => loaded('west')).toBeTruthy();
  expect(requests).toEqual(['zone-test-west.png']);
  const state = await page.evaluate(() => {
    const g = (window as any).game, mgr = g.sceneManager;
    const east = g.resolveObject3D('east'), west = g.resolveObject3D('west');
    const hit = g.world.castRay({origin:{x:220,y:10,z:0},dir:{x:0,y:-1,z:0}}, 8, true);
    const visible: boolean[][] = [];
    const check = () => visible.push([west.visible,east.visible]);
    mgr.mapZones.render(mgr.camera,100,check);
    mgr.camera.position.set(220,3,12);
    mgr.camera.lookAt(220,2,0);
    mgr.mapZones.render(mgr.camera,100,check,performance.now()+4000);
    check();
    return { hit:hit?.collider === east.userData.rigidBody.collider(0), visible,
      saved:g.saveMap().objects.filter((o:any)=>['west','east'].includes(o.uuid) && !o.invisible).length };
  });
  expect(state).toEqual({hit:true,visible:[[true,false],[false,true],[true,true]],saved:2});
  await expect.poll(() => loaded('east')).toBeTruthy();
  expect(await loaded('west')).toBeFalsy();
  expect(requests).toEqual(['zone-test-west.png','zone-test-east.png']);
});

for (const protocol of ['current','grid-only','reverse']) test('circuit play starts both editors and synchronizes overtakes · ' + protocol, async ({ page, context }) => {
  await context.grantPermissions(['local-network-access'], { origin: 'http://127.0.0.1:4178' });
  await context.routeWebSocket(/:4178\/ws$/, socket => socket.close());
  const { WebSocketServer } = await import('ws');
  const { createServer } = await import('vite');
  const vite = await createServer({ configFile:false, server:{middlewareMode:true,hmr:false},
    optimizeDeps:{noDiscovery:true,include:[]}, appType:'custom', logLevel:'error' });
  const { RoomManager } = await vite.ssrLoadModule('/server/managers/RoomManager.ts');
  const { MessageRouter } = await vite.ssrLoadModule('/server/handlers/MessageRouter.ts');
  const { registerHandlers } = await vite.ssrLoadModule('/server/handlers/Handlers.ts');
  const { handleJoinRoom } = await vite.ssrLoadModule('/server/handlers/Joinroom.ts');
  const room = new RoomManager(), router = new MessageRouter();
  registerHandlers(router);
  if (protocol === 'grid-only') {
    // Deployed servers predating session IDs reserialize the start with just
    // the grid fields. Other player actions are forwarded unchanged.
    const send = room.send.bind(room);
    room.send = (socket:any, message:any)=>{
      if (message.type === 'welcome') delete message.circuitTestSessions;
      if (message.actionType === 'editorCircuitTest') {
        const {roadId,slot,count} = message.data;
        message.data = {roadId,slot,count};
      }
      send(socket,message);
    };
  }
  const wss = new WebSocketServer({ host:'127.0.0.1', port:0 });
  wss.on('connection', (ws:any) => ws.on('message', (bytes:any) => {
    const msg = JSON.parse(bytes.toString());
    if (msg.type === 'joinRoom') handleJoinRoom(ws,msg,room);
    else router.dispatch({ws,room,playerId:ws.playerId,roomId:ws.roomId},msg);
  }));
  const peer = await context.newPage();
  const errors:string[] = [];
  try {
    await openEditor(peer);
    for (const client of [page,peer]) {
      client.on('pageerror', err=>errors.push(err.message));
      await client.evaluate(port=>{
        const g = (window as any).game;
        g.networkManager.disconnect();
        g.networkManager.connect('ws://127.0.0.1:'+port);
      },(wss.address() as any).port);
      await client.waitForFunction(()=>!!(window as any).game.networkManager.playerId);
    }
    await page.waitForFunction(()=> (window as any).game.networkManager.remotePlayers.size === 1);
    const id = await page.evaluate(()=>{
      const g = (window as any).game;
      const road = g.constructionMenu.createNewRoadTrack({closed:true,hasFinishLine:true,finishLineDistanceNorm:0.35,
        worldPosition:{x:110,y:8,z:-70}, worldRotation:{x:0,y:1,z:0},
        checkpoints:{enabled:true,count:4,manual:[],margin:0.5}});
      for (const child of g.sceneManager.scene.children) {
        const p = child.userData.logicProperties;
        if (p?.roadId === road.userData.uuid) p.lapsToWin = 3;
      }
      return road.userData.uuid;
    });
    const panel = page.locator('#road-track-editor');
    const direction = protocol === 'reverse' ? -1 : 1;
    if (direction < 0) {
      await panel.getByText('Puntos de control',{exact:true}).click();
      await panel.getByLabel('Invertir sentido de carrera').check();
      const slots = await panel.getByLabel('Editar punto de control').locator('option')
        .evaluateAll(options=>options.map(o=>(o as HTMLOptionElement).value.split(':').at(-1)));
      expect(slots).toEqual(['finish','auto-3','auto-2','auto-1']);
    }
    await panel.getByRole('button',{name:'Probar circuito'}).click();
    await panel.getByRole('button',{name:'Probar con jugadores en el editor'}).click();
    await expect(panel).toBeHidden();
    const positions = [];
    for (const client of [page,peer]) {
      await client.waitForFunction(id=>(window as any).game.checkpointSystem.testing.has('road:'+id),id,{ timeout:10000 });
      const state = await client.evaluate(id=>{
        const g = (window as any).game;
        const gate = g.resolveObject3D(id+':finish');
        const pos = g.character.getPosition();
        const local = gate.worldToLocal(pos.clone());
        const forward = g.cameraController.getForwardDirection().applyQuaternion(gate.quaternion.clone().invert());
        return { pos:pos.toArray(),z:local.z,dir:forward.z,flight:g.character.isFlying,
          menu:g.constructionMenu.isVisible,blocked:g.interaction.blocksMovement };
      },id);
      expect(state.flight || state.menu || state.blocked).toBeFalsy();
      expect(direction * state.z).toBeGreaterThan(1);
      expect(direction * state.z).toBeLessThan(3);
      expect(direction * state.dir).toBeLessThan(-0.95);
      positions.push(state.pos);
    }
    expect(Math.hypot(...positions[0].map((x:number,i:number)=>x-positions[1][i]))).toBeGreaterThan(1.8);
    for (const client of [page,peer]) {
      await expect(client.locator('#game-hud-layer [data-hud-id=raceMinimap] canvas')).toHaveCount(2);
      await expect(client.locator('#game-hud-layer [data-hud-id=raceStandings] canvas')).toHaveCount(2);
      await expect(client.locator('#game-hud-layer [data-hud-id=raceLaps]')).toHaveText('1 / 3');
    }
    await page.screenshot({path:'test-results/race-live.png'});
    // Exercise both directions of the animation and a changed skin in a
    // single frame, independent of the next network position update.
    const swap = await page.evaluate(()=>{
      const hud = (window as any).game.hud, card = hud.standings[0];
      const me = card.racers.find((r:any)=>r.local), other = card.racers.find((r:any)=>!r.local);
      const skin = document.createElement('canvas');
      skin.width = skin.height = 64;
      const paint = skin.getContext('2d')!;
      paint.fillStyle = '#2480ac';
      paint.fillRect(8,8,8,8);
      const show = (position:number)=>{
        const racers = [{...me,position,skin},{...other,position:3-position}].sort((a,b)=>a.position-b.position);
        hud.updateRaceStandings([{...card,position,racers}]);
        const row = hud.getHudElement('raceStandings').querySelector('[data-player="'+me.playerId+'"]');
        const icon = hud.getHudElement('raceMinimap').querySelector('[data-player="'+me.playerId+'"] canvas');
        return [row.querySelector('b').textContent, hud.getHudElement('racePosition').textContent,
          row.getAnimations().length > 0, ...icon.getContext('2d').getImageData(16,16,1,1).data];
      };
      show(2);
      return [show(1),show(2)];
    });
    expect(swap).toEqual([['1','1º',true,36,128,172,255],['2','2º',true,36,128,172,255]]);
    // Move the physical players, leaving progress, network and HUD untouched.
    const advance = (client:typeof page, distance:number) => client.evaluate(async ({id,distance})=>{
      const g = (window as any).game, road = g.resolveObject3D(id);
      const modulePath = '/src/client/roads/RoadCheckpoints.ts';
      const {roadGateFrame,roadStartU} = await import(modulePath);
      const length = road.geometry.userData.roadLength;
      const frame = roadGateFrame(road,roadStartU(road.roadSettings,length)+distance/length);
      const pos = road.localToWorld(frame.center.addScaledVector(frame.up,0.25));
      const body = g.character.rigidBody;
      body.setTranslation(pos,true);
      body.setNextKinematicTranslation(pos);
      g.world.propagateModifiedBodyPositionsToColliders();
      g.checkpointSystem.update(0.016);
      // Keep the real checkpoint notice visible through both network round trips
      // even when the browser is throttled on CI.
      if (distance === 0) clearTimeout(g.hud.noticeTimer);
    }, {id,distance:direction*distance});
    const rank = (client:typeof page)=>client.locator('#game-hud-layer [data-hud-id=racePosition]');
    const remoteId = await peer.evaluate(()=>(window as any).game.networkManager.playerId);
    const marker = page.locator('#game-hud-layer [data-hud-id=raceMinimap] [data-player="'+remoteId+'"]');
    const markerAt = ()=>marker.evaluate((el:HTMLElement)=>[el.style.left,el.style.top]);
    await advance(page,0);
    await advance(page,12);
    await advance(peer,0);
    await expect(rank(page)).toHaveText('1º');
    await expect(rank(peer)).toHaveText('2º');
    const beforeMove = await markerAt();
    await advance(peer,33);
    await expect(rank(peer)).toHaveText('1º');
    await expect(rank(page)).toHaveText('2º');
    await expect(page.locator('#game-hud-layer [data-hud-id=raceNotice]')).toContainText('Puesto 2 de 2');
    await expect(peer.locator('#game-hud-layer [data-hud-id=raceNotice]')).toContainText('Puesto 1 de 2');
    await expect.poll(markerAt).not.toEqual(beforeMove);
    await advance(page,51);
    await expect(rank(page)).toHaveText('1º');
    await expect(rank(peer)).toHaveText('2º');
    await page.evaluate(id=>{
      const g=(window as any).game;
      g.roadTrackEditor.open(g.resolveObject3D(id));
    },id);
    await panel.getByRole('button',{name:'Detener prueba'}).click();
    for (const client of [page,peer]) {
      await client.waitForFunction(()=>!(window as any).game.checkpointSystem.testing.size);
      await expect(client.locator('#game-hud-layer [data-hud-id=raceMinimap]')).toBeHidden();
    }
    await panel.getByRole('button',{name:'Probar circuito'}).hover();
    await panel.getByRole('button',{name:'Probar solo'}).click();
    await expect(page.locator('#game-hud-layer [data-hud-id=raceMinimap] canvas')).toHaveCount(1);
    expect(await peer.evaluate(()=>(window as any).game.checkpointSystem.testing.size)).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await peer.close();
    for (const ws of wss.clients) ws.terminate();
    wss.close();
    await vite.close();
  }
});

for (const reverse of [false,true]) test('circuit play works offline with a mounted rider and ' +
  (reverse ? 'a reversed circuit' : 'an open road'), async ({page})=>{
  await page.evaluate(reverse=>{
    const g = (window as any).game;
    g.networkManager.disconnect();
    const pos = g.character.getPosition();
    g._loadSingleMapObject({type:'motorbike',uuid:'test-bike',pos,rot:{x:0,y:0,z:0},
      originalScale:{x:0.85,y:1.25,z:2.4},logicProperties:{}});
    const vehicles = g.vehicleSystem, nearest = vehicles.nearest;
    vehicles.nearest = ()=>g.resolveObject3D('test-bike');
    if (!vehicles.interact()) throw Error('Could not mount');
    vehicles.nearest = nearest;
    g.constructionMenu.createNewRoadTrack({closed:reverse,width:10,
      ...(reverse ? {hasFinishLine:true,finishLineDistanceNorm:0.26,worldRotation:{x:0,y:1,z:0}}
        : {points:[{x:40,y:0,z:30},{x:130,y:0,z:30}]}),
      worldPosition:{x:85,y:5,z:30},
      checkpoints:{enabled:true,count:3,margin:0.5,manual:[],reversed:reverse}});
  },reverse);
  const panel = page.locator('#road-track-editor');
  await panel.getByRole('button',{name:'Probar circuito'}).click();
  await panel.getByRole('button',{name:'Probar solo'}).click();
  await expect(panel).toBeHidden();
  await expect(page.locator('#game-hud-layer [data-hud-id=raceMinimap] canvas')).toHaveCount(1);
  const state = await page.evaluate(()=>{
    const g = (window as any).game, bike = g.vehicleSystem.mounted;
    const id = [...g.checkpointSystem.testing][0];
    const gate = g.resolveObject3D(g.roadTrackEditor.currentRoad.userData.uuid+':finish');
    const heading = bike.position.clone().set(0,0,-1).applyQuaternion(bike.quaternion);
    return { bike:bike.userData.uuid, pos:bike.position.toArray(), dir:heading.x,
      localZ:gate.worldToLocal(bike.position.clone()).z, localDir:heading.applyQuaternion(gate.quaternion.clone().invert()).z,
      paused:g.vehicleSystem.paused, history:g.checkpointSystem.local.get(id).visited };
  });
  expect(state.bike).toBe('test-bike');
  if (reverse) {
    expect(state.localZ).toBeCloseTo(-2.25,0);
    expect(state.localDir).toBeGreaterThan(0.97);
  } else {
    expect(state.pos[0]).toBeCloseTo(37.75,0);
    expect(state.pos[2]).toBeCloseTo(30,0);
    expect(state.dir).toBeGreaterThan(0.98);
  }
  expect(state.paused).toBeFalsy();
  expect(state.history).toHaveLength(0);
  await page.evaluate(()=>{
    const g=(window as any).game;
    const road=g.roadTrackEditor.currentRoad;
    g.editorExplorer.show();
    g.editorExplorer.selectNode(road.userData.uuid+':auto-1');
    g.editorExplorer.switchTab('properties');
  });
  const controls=page.getByRole('region',{name:'Puntos de control',exact:true});
  await controls.getByRole('button',{name:'Jugadores'}).click();
  await controls.getByRole('button',{name:'Detener prueba'}).click();
  await expect(controls.getByRole('button',{name:'Probar circuito'})).toBeVisible();
  await expect(page.locator('#game-hud-layer [data-hud-id=raceMinimap]')).toBeHidden();
  expect(await page.evaluate(()=>!!(window as any).game.sceneManager.scene.getObjectByName('Salida de prueba'))).toBeFalsy();
});

test('jump brush cuts two gaps, drags both tips on the profile and restores pavement independently', async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.createNewRoadTrack({closed:false,width:10,
      points:[{x:-100,y:0,z:0},{x:100,y:0,z:0}]});
    const e=g.roadTrackEditor;
    e.zoom=2.5; e.panX=e.panZ=0; e.draw2D();
  });
  const editor=page.locator('#road-track-editor');
  await editor.getByText('Cortes y saltos',{exact:true}).click();
  const drag=async (x:number,y:number,dx:number,dy=0)=>{
    await page.mouse.move(x,y); await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:6}); await page.mouse.up();
  };
  const p=await page.evaluate(()=>{
    const e=(window as any).game.roadTrackEditor;
    const pt=e.worldToCanvas(-60,0), box=e.canvas.getBoundingClientRect();
    return {x:pt.x+box.left,y:pt.y+box.top};
  });
  const jumps=()=>page.evaluate(()=>(window as any).game.roadTrackEditor.currentRoad.roadSettings.jumps);
  await drag(p.x,p.y,50);
  await expect.poll(async ()=>(await jumps()).length).toBe(1);
  const bar=editor.locator('canvas[aria-label="Cortes por tramo"]');
  const box=(await bar.boundingBox())!;
  const resize=(u:number,v:number)=>drag(box.x+box.width*u,box.y+18,box.width*(v-u));
  await resize(0.30,0.26);
  await expect.poll(async ()=>(await jumps())[0].end).toBeCloseTo(0.26,2);
  await resize(0.65,0.72);
  await expect.poll(async ()=>(await jumps()).length).toBe(2);
  const second=(await jumps())[1];
  await editor.getByRole('button',{name:/^Corte 1 /}).click();
  const change=async(name:string,n:number)=>{
    const input=editor.getByRole('spinbutton',{name});
    await input.fill(String(n)); await input.press('Tab');
  };
  await change('Ángulo de salida',27);
  await change('Ángulo de recepción',-13);
  const before=(await jumps())[0];
  expect([before.launch.angle,before.landing.angle]).toEqual([27,-13]);
  for (const side of ['launch','landing']){
    const pos=await page.evaluate(side=>{
      const e=(window as any).game.roadTrackEditor, m=e.getProfileMetrics(false);
      const b=e.profileCanvas.getBoundingClientRect(), j=e.settings.jumps[0];
      return {x:b.left+m.xForNorm(side==='launch'?j.start:j.end),y:b.top+m.yForHeight(j[side].rise)};
    },side);
    await drag(pos.x,pos.y,0,side==='launch'?-5:4);
  }
  const dragged=(await jumps())[0];
  expect(dragged.landing.rise).toBeLessThan(before.landing.rise);
  await editor.getByRole('button',{name:'Salida',exact:true}).click();
  await editor.getByRole('button',{name:'+1m',exact:true}).click();
  const changed=(await jumps())[0];
  expect(changed.launch.rise).toBeCloseTo(dragged.launch.rise+1,1);
  expect(changed.landing.rise).toBe(dragged.landing.rise);
  expect(changed.launch.rise).toBeGreaterThan(before.launch.rise);
  expect(changed.landing.rise).toBeLessThan(before.landing.rise);
  expect((await jumps())[1]).toEqual(second);
  await editor.scrollIntoViewIfNeeded();
  await page.screenshot({path:'test-results/jumps.png'});
  await editor.getByRole('button',{name:'Eliminar corte y restaurar pista'}).click();
  expect(await jumps()).toEqual([second]);
  await page.evaluate(()=>(window as any).game.roadTrackEditor.undo());
  expect(await jumps()).toEqual([changed,second]);
  await editor.getByRole('button',{name:'Listo / Guardar'}).click();
  const restored=await page.evaluate(()=>{
    const g=(window as any).game;
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
    return g.sceneManager.scene.children.find((o:any)=>o.userData.isRoadTrack).roadSettings.jumps;
  });
  expect(restored).toEqual([changed,second]);
  expect(errors).toEqual([]);
});

test('checkpoint roles are independent in the road editor, H and saved map', async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.createNewRoadTrack({closed:false,width:10,
      points:[{x:-50,y:0,z:0},{x:50,y:0,z:0}],checkpoints:{enabled:true,count:3,margin:0.5,manual:[]}});
  });
  const editor=page.locator('#road-track-editor');
  await editor.getByText('Puntos de control',{exact:true}).click();
  const picker=editor.getByLabel('Editar punto de control');
  const lap='Obligatorio para la vuelta', recovery='Usar para recuperación';
  await expect(editor.getByLabel(lap)).toBeChecked();
  await expect(editor.getByLabel(recovery)).toBeChecked();
  await picker.selectOption({index:1});
  await editor.getByLabel(lap).uncheck();
  await picker.selectOption({index:2});
  await expect(editor.getByLabel(lap)).toBeChecked();
  await editor.getByLabel(recovery).uncheck();
  await picker.selectOption({index:1});
  await expect(editor.getByLabel(lap)).not.toBeChecked();
  await expect(editor.getByLabel(recovery)).toBeChecked();
  await editor.getByRole('button',{name:'Editar todos en H'}).click();
  const panel=page.getByRole('region',{name:'Puntos de control',exact:true});
  await expect(panel.getByLabel(lap)).toBeChecked({indeterminate:true});
  await expect(panel.getByLabel(recovery)).toBeChecked({indeterminate:true});
  await page.getByRole('button',{name:'Editar solo este punto',exact:true}).click();
  await panel.getByRole('button',{name:/solo recuperación/}).click();
  await expect(panel.getByLabel(lap)).not.toBeChecked();
  await panel.getByLabel(lap).check();
  await panel.getByLabel(lap).uncheck();
  await panel.getByRole('button',{name:'Jugadores',exact:true}).click();
  await expect(panel.getByText(/Tú · 0 vueltas · 0\/2 puntos/)).toBeVisible();
  const saved=await page.evaluate(()=>{
    const g=(window as any).game;
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
    return g.sceneManager.scene.children.filter((o:any)=>o.userData.logicProperties?.roadId)
      .map((o:any)=>o.userData.logicProperties).sort((a:any,b:any)=>a.checkpointOrder-b.checkpointOrder)
      .map((p:any)=>[p.requiredForLap,p.recoveryPoint]);
  });
  expect(saved).toEqual([[true,true],[false,true],[true,false]]);
  expect(errors).toEqual([]);
});

test('H reverses linked gates without moving the stripe and restores the original order', async ({page})=>{
  const id = await page.evaluate(()=>{
    const g=(window as any).game;
    const road = g.constructionMenu.createNewRoadTrack({closed:true,hasFinishLine:true,finishLineDistanceNorm:0.75,
      checkpoints:{enabled:true,count:5,margin:0.5,manual:[]}});
    return road.userData.uuid;
  });
  const editor = page.locator('#road-track-editor');
  await editor.getByText('Puntos de control',{exact:true}).click();
  await editor.getByRole('button',{name:'Editar todos en H'}).click();
  const panel = page.getByRole('region',{name:'Puntos de control',exact:true});
  const reverse = panel.getByLabel('Invertir sentido de carrera');
  const order = ()=>page.evaluate(id=>{
    const g=(window as any).game;
    return g.sceneManager.scene.children.map((o:any)=>o.userData.logicProperties).filter((p:any)=>p?.roadId===id)
      .sort((a:any,b:any)=>a.checkpointOrder-b.checkpointOrder).map((p:any)=>p.roadSlot);
  },id);
  const before = await order();
  await reverse.check();
  expect(await order()).toEqual([before[0], ...before.slice(1).reverse()]);
  await panel.getByRole('button',{name:'Editar pista',exact:true}).click();
  await expect(editor.getByLabel('Invertir sentido de carrera')).toBeChecked();
  await editor.getByLabel('Invertir sentido de carrera').uncheck();
  expect(await order()).toEqual(before);
});

test('arrow-only direction HUD saves per role and previews all three colors and sizes', async ({page})=>{
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.playerConfigPanel.hudPanel.open(g.playerConfigManager.getCurrentProfile());
  });
  await page.getByText('Carrera · Dirección',{exact:true}).locator('..').click();
  const option=page.getByLabel('Solo mostrar la flecha');
  const preview=page.locator('#hud-preview-area [data-hud-id=raceDirection]');
  await expect(option).toBeChecked();
  const always=page.getByLabel('Mantener la flecha siempre visible');
  await expect(always).not.toBeChecked();
  await always.check();
  await expect(preview.locator('[data-pointer]')).toBeVisible();
  await expect(preview.locator('[data-pointer] path').first()).toHaveCSS('fill','rgb(66, 229, 139)');
  await page.locator('.hud-config-window').screenshot({path:'test-results/race-guide-styles.png'});
  await page.getByLabel('Color de Siguiente control').fill('#3366ff');
  await page.getByLabel('Tamaño de Siguiente control').fill('100');
  await expect(preview.locator('[data-pointer] path').first()).toHaveCSS('fill','rgb(51, 102, 255)');
  await page.getByRole('button',{name:'Vista previa de Falta un control'}).click();
  await expect(preview.locator('[data-pointer] path').first()).toHaveCSS('fill','rgb(255, 204, 85)');
  await page.getByRole('button',{name:'Vista previa de Dirección equivocada'}).click();
  await expect(preview.locator('ellipse')).toHaveCount(0);
  await expect(preview).toHaveText('');
  await option.uncheck();
  await expect(preview).toContainText('Dirección equivocada');
  await option.check();
  const saved=await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.playerConfigPanel.hudPanel.save();
    const settings=g.playerConfigManager.getCurrentProfile().hudSettings;
    g.hud.createHUD(settings);
    g.hud.updateRaceDirection({angle:2.4});
    return settings.raceDirectionArrowOnly && settings.raceDirectionAlways;
  });
  expect(saved).toBe(true);
  const widget=page.locator('#game-hud-layer [data-hud-id=raceDirection]');
  const pointer=widget.locator('[data-pointer]');
  await expect(widget).toHaveText('');
  await expect(pointer.locator('path').first()).toHaveCSS('fill','rgb(255, 121, 104)');
  await page.evaluate(()=>(window as any).game.hud.updateRaceDirection({angle:0.5,missing:'Puente',distance:25}));
  await expect(pointer.locator('path').first()).toHaveCSS('fill','rgb(255, 204, 85)');
  await expect(widget).toHaveText('');
  await expect(widget).toHaveAccessibleName(/Puente/);
  await expect.poll(()=>pointer.evaluate((el:SVGElement)=>el.style.transform)).toBe('rotate(0.5rad)');
  await widget.screenshot({path:'test-results/race-arrow-only.png'});
  const original=await pointer.evaluate(el=>el.closest('svg')!.getBoundingClientRect().width);
  await page.evaluate(()=>(window as any).game.hud.updateRaceDirection({angle:0,next:'Meta',distance:30}));
  await expect(pointer.locator('path').first()).toHaveCSS('fill','rgb(51, 102, 255)');
  const enlarged=await pointer.evaluate(el=>el.closest('svg')!.getBoundingClientRect().width);
  expect(enlarged/original).toBeCloseTo(1.25,2);
});

test('direction HUD points back to the missing gate, follows the camera and clears on contact', async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.hud.createHUD({...g.hud.settings,raceDirectionArrowOnly:false});
    g.constructionMenu.createNewRoadTrack({closed:false,width:10,worldPosition:{x:0,y:5,z:0},
      points:[{x:0,y:0,z:0},{x:0,y:0,z:120}],checkpoints:{enabled:true,count:4,margin:0.5,manual:[]}});
  });
  const panel = page.locator('#road-track-editor');
  await panel.getByRole('button',{name:'Probar circuito'}).click();
  await panel.getByRole('button',{name:'Probar solo'}).click();
  const widget = page.locator('#game-hud-layer [data-hud-id=raceDirection]');
  await expect(widget).toBeHidden();
  const reach = (slot:string)=>page.evaluate(slot=>{
    const g=(window as any).game;
    const gate=g.resolveObject3D(g.roadTrackEditor.currentRoad.userData.uuid+':'+slot);
    const pos=gate.position.clone();
    const body=g.character.rigidBody;
    body.setTranslation(pos,true);
    body.setNextKinematicTranslation(pos);
    g.world.propagateModifiedBodyPositionsToColliders();
    g.checkpointSystem.update(0.01);
  },slot);
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.hud.createHUD({...g.hud.settings,raceDirectionAlways:true});
  });
  await expect(widget).toHaveAttribute('data-direction','next');
  await expect(widget).toContainText('Punto 1');
  await reach('auto-1');
  await expect(widget).toContainText('Punto 2');
  const warning = await page.evaluate(()=>{
    const g=(window as any).game;
    const start=g.resolveObject3D(g.roadTrackEditor.currentRoad.userData.uuid+':auto-1');
    const body=g.character.rigidBody;
    for (let i=15;i>=8;i--) {
      const pos=start.position.clone();
      pos.z+=i;
      body.setTranslation(pos,true);
      body.setNextKinematicTranslation(pos);
      g.world.propagateModifiedBodyPositionsToColliders();
      g.checkpointSystem.update(0.1);
    }
    const el=g.hud.getHudElement('raceDirection');
    return el.style.visibility==='visible' && el.textContent;
  });
  expect(warning).toContain('Dirección equivocada');
  await expect(widget).toHaveAttribute('data-direction','next');
  await expect(widget).toContainText('Punto 2');
  await reach('auto-3');
  await expect(widget).toHaveAttribute('data-direction','missing');
  await expect(widget).toContainText('Falta un control');
  await expect(widget).toContainText('Punto 2 · 40 m');
  const arrow=widget.locator('[data-pointer]');
  const rotation=()=>arrow.evaluate((el:SVGElement)=>el.style.transform);
  const before=await rotation();
  await page.evaluate(()=>{(window as any).game.cameraController.theta+=Math.PI/2;});
  await expect.poll(rotation).not.toBe(before);
  await widget.screenshot({path:'test-results/race-guide.png'});
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.hud.createHUD({...g.hud.settings,raceDirectionMissing:false,raceDirectionAlways:false});
  });
  await expect(widget).toBeHidden();
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.hud.createHUD({...g.hud.settings,raceDirectionMissing:true});
  });
  await expect(widget).toBeVisible();
  await reach('auto-2');
  await expect(widget).toBeHidden();
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.hud.createHUD({...g.hud.settings,showRaceDirection:false});
  });
  await expect(widget).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('art camera layers compile, render distinct images and reuse passes on edits', async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/shader error|VALIDATE_STATUS|INVALID_FRAMEBUFFER|GL_INVALID_OPERATION|WebGLProgram:/i.test(m.text()))errors.push(m.text());});
  const result=await page.evaluate(()=>{
    const g=(window as any).game, sm=g.sceneManager, r=sm.renderer, pipeline=sm.cameraShaders;
    const colors=[0xe06b37,0x1d8db1,0xf1b932,0x976bba,0x60a335];
    colors.forEach((color,i)=>{
      g._loadSingleMapObject({type:'sphere',uuid:'paint-'+i,color,
        originalScale:{x:3,y:3,z:3},pos:{x:(i-2)*3,y:1.7+Math.sin(i)*1.2,z:-4-i%2*2},rot:{x:0,y:0,z:0}});
    });
    r.setPixelRatio(1);
    r.setSize(640,360,false);
    sm.camera.aspect=640/360;
    sm.camera.updateProjectionMatrix();
    sm.camera.position.set(0,4.2,5);
    sm.camera.lookAt(0,2,-4);
    sm.update();
    const canvas=document.createElement('canvas');
    canvas.width=640; canvas.height=360;
    const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
    const capture=()=>{
      pipeline.render();
      ctx.drawImage(r.domElement,0,0);
      return ctx.getImageData(0,0,640,360).data;
    };
    const diff=(a:Uint8ClampedArray,b:Uint8ClampedArray)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;
    const original=capture();
    const images:Record<string,string>={original:canvas.toDataURL()};
    const checks=[];
    let depthChange=0, paletteColors=0;
    for (const [effect,patch] of Object.entries({
      vanGogh:{strokeSize:21,pigment:1,impasto:1},kuwahara:{radiusPx:13,kernelMode:0},
      halftone:{patternMode:1,depthTurn:25},dither:{colorMode:2,matrixIndex:2}
    })) {
      const layer={effect,enabled:true,strength:1};
      g.updateEnvironmentConfig({cameraLayers:[layer]});
      const first=capture(), composer=pipeline.composer;
      images[effect]=canvas.toDataURL();
      const repeat=capture();
      g.updateEnvironmentConfig({cameraLayers:[{...layer,[effect]:patch}]});
      const adjusted=capture();
      if (effect==='halftone') {
        g.updateEnvironmentConfig({cameraLayers:[{...layer,halftone:{depthRange:8}}]});
        depthChange=diff(first,capture());
      }
      if (effect==='dither') {
        g.updateEnvironmentConfig({cameraLayers:[{...layer,dither:{colorMode:2,colorCount:2,ink0:'#000000',ink1:'#ffffff'}}]});
        const pixels=capture();
        const colors=new Set<number>();
        for(let i=0;i<pixels.length;i+=4) colors.add((pixels[i]<<16)+(pixels[i+1]<<8)+pixels[i+2]);
        paletteColors=colors.size;
      }
      checks.push({effect,impact:diff(original,first),edited:diff(first,adjusted),stable:diff(first,repeat),reused:composer===pipeline.composer});
    }
    g.updateEnvironmentConfig({cameraLayers:checks.map(({effect})=>({effect,enabled:true,strength:0.5}))});
    capture();
    g.updateEnvironmentConfig({cameraLayers:[]});
    const restored=diff(original,capture());
    const avatar=g.character.getActiveModelGroup();
    avatar.visible=true;
    avatar.position.set(0,0,0);
    sm.camera.position.set(0,1.6,3.2);
    sm.camera.lookAt(0,1.05,0);
    const anchored={effect:'vanGogh',enabled:true,strength:1,vanGogh:{worldAnchor:1,worldSize:0.28}};
    pipeline.configure([anchored]);
    const painted=capture();
    images.world=canvas.toDataURL();
    pipeline.configure([{...anchored,applyToCharacter:false}]);
    const excluded=capture();
    images.mask=canvas.toDataURL();
    return {images,checks,depthChange,paletteColors,restored,avatarChange:diff(painted,excluded)};
  });
  const {writeFileSync,mkdirSync}=await import('node:fs');
  mkdirSync('test-results',{recursive:true});
  for(const [name,url] of Object.entries(result.images)) writeFileSync('test-results/paint-'+name+'.png',Buffer.from(url.split(',')[1]!, 'base64'));
  expect(errors).toEqual([]);
  expect(result.avatarChange).toBeGreaterThan(0.01);
  expect(result.depthChange).toBeGreaterThan(0.5);
  expect(result.paletteColors).toBe(2);
  for(const row of result.checks){
    expect(row.impact,row.effect).toBeGreaterThan(0.05);
    expect(row.edited,row.effect).toBeGreaterThan(0.05);
    expect(row.stable,row.effect).toBeLessThan(0.1);
    expect(row.reused).toBe(true);
  }
  expect(result.restored).toBeLessThan(0.1);
});

test('art camera panel edits and restores presets, custom palettes and ordered layers', async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/shader error|VALIDATE_STATUS|INVALID_FRAMEBUFFER|GL_INVALID_OPERATION/i.test(m.text()))errors.push(m.text());});
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Entorno',{exact:true}).click();
  const panel=menu.getByRole('region',{name:'Shaders de cámara'});
  const add=async(id:string)=>{
    await panel.getByLabel('Efecto de cámara',{exact:true}).selectOption(id);
    await panel.getByRole('button',{name:'Añadir efecto'}).click();
  };
  const slider=(name:string)=>panel.getByRole('slider',{name,exact:true});
  await add('vanGogh');
  await panel.getByRole('button',{name:'Noche azul'}).click();
  await expect(slider('Remolinos')).toHaveValue('1.25');
  await slider('Tamaño de pincel (px)').fill('15');
  const anchor=panel.getByLabel('Fijar pinceladas al mundo');
  const character=panel.getByLabel('Aplicar al personaje').first();
  await expect(anchor).not.toBeChecked();
  await expect(character).toBeChecked();
  await character.uncheck();
  await anchor.check();
  await expect(slider('Velocidad del flujo')).toBeHidden();
  await slider('Tamaño de pincel (m)').fill('0.35');
  await panel.getByLabel('Sombras',{exact:true}).fill('#263377');
  await panel.scrollIntoViewIfNeeded();
  await panel.screenshot({path:'test-results/paint-panel.png'});
  await panel.getByText('Ajustes de Van Gogh',{exact:true}).click();
  await add('kuwahara');
  await expect(slider('Remolinos')).toBeHidden();
  await panel.getByLabel('Variante',{exact:true}).selectOption('0');
  await expect(slider('Elongación')).toBeHidden();
  await panel.getByLabel('Muestreo',{exact:true}).selectOption('1');
  await add('halftone');
  await panel.getByLabel('Trama',{exact:true}).selectOption('1');
  await slider('Giro a distancia (°)').fill('-12');
  await add('dither');
  await panel.getByRole('button',{name:'Consola',exact:true}).click();
  await expect(panel.getByLabel('Color 5',{exact:true})).toBeHidden();
  await panel.getByLabel('Color 1',{exact:true}).fill('#172654');
  await slider('Colores de la paleta').fill('6');
  await panel.getByLabel('Color 6',{exact:true}).fill('#cc5511');
  await panel.getByRole('button',{name:/Subir Dithering/}).click();
  await panel.getByText('Mis mezclas',{exact:true}).click();
  await panel.getByLabel('Nombre de la mezcla').fill('Ilustración');
  await panel.getByRole('button',{name:'Guardar mezcla'}).click();
  await panel.getByRole('button',{name:'Sin efectos'}).click();
  await panel.getByRole('button',{name:'Aplicar',exact:true}).click();
  const result=await page.evaluate(()=>{
    const g=(window as any).game;
    const map=JSON.parse(JSON.stringify(g.saveMap()));
    g.loadMap(map);
    g.sceneManager.update();
    return g.environmentConfig.cameraLayers;
  });
  expect(result.map((r:any)=>r.effect)).toEqual(['vanGogh','kuwahara','dither','halftone']);
  expect(result[0].applyToCharacter).toBe(false);
  expect(result[0].vanGogh).toMatchObject({worldAnchor:1,worldSize:0.35,strokeSize:15,shadowTint:'#263377',swirl:1.25});
  expect(result[1].kuwahara).toMatchObject({kernelMode:0,sampleQuality:1});
  expect(result[2].dither).toMatchObject({colorMode:2,colorCount:6,ink0:'#172654',ink5:'#cc5511'});
  expect(result[3].halftone).toMatchObject({patternMode:1,depthTurn:-12});
  expect(errors).toEqual([]);
});

test('world brushes stay aligned on walls and floors and camera layers share a depth-tested character mask', async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', m=>{if(/shader error|VALIDATE_STATUS|INVALID_FRAMEBUFFER|GL_INVALID_OPERATION|WebGLProgram:/i.test(m.text()))errors.push(m.text());});
  const result=await page.evaluate(async()=>{
    const THREE=await import('/node_modules/.vite/deps/three.js' as string);
    const g=(window as any).game, sm=g.sceneManager, camera=sm.camera, pipeline=sm.cameraShaders;
    const {cameraEffects}=await import('/src/client/fx/CameraShaderSettings.ts' as string);
    const n=256;
    sm.renderer.setPixelRatio(1);
    sm.renderer.setSize(n,n,false);
    camera.aspect=1;
    camera.updateProjectionMatrix();
    const canvas=document.createElement('canvas');
    canvas.width=n; canvas.height=n;
    const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
    const capture=()=>{
      pipeline.render();
      ctx.drawImage(sm.renderer.domElement,0,0);
      return ctx.getImageData(0,0,n,n).data;
    };
    const layer=(effect:string,applyToCharacter=true)=>({effect,applyToCharacter,enabled:true,strength:1});
    const surface=new THREE.Mesh(new THREE.PlaneGeometry(30,30),new THREE.MeshBasicMaterial({color:0xe17236,fog:false}));
    surface.position.set(0,50,0);
    sm.scene.add(surface);
    const turn=(floor:boolean, anchored:boolean)=>{
      surface.rotation.x=floor ? -Math.PI/2 : 0;
      camera.position.set(0,floor ? 55 : 50,floor ? 0 : 5);
      camera.rotation.set(surface.rotation.x,0,0);
      pipeline.configure([{...layer('vanGogh'),vanGogh:{worldAnchor:Number(anchored),worldSize:0.45}}]);
      const before=capture();
      camera.rotateZ(Math.PI/2);
      const after=capture();
      let error=0;
      for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
        error+=Math.abs(before[4*((n-1-x)*n+y)]-after[4*(y*n+x)]);
      }
      return error/(n*n);
    };
    const rotation={wall:turn(false,true),floor:turn(true,true),screen:turn(false,false)};
    surface.rotation.x=0;
    camera.position.set(0,50,5);
    camera.rotation.set(0,0,0);
    const oblique=(anchored:boolean)=>{
      pipeline.configure([{...layer('vanGogh'),vanGogh:{worldAnchor:Number(anchored),worldSize:0.6}}]);
      const samples=(x:number)=>{
        camera.position.set(x,50,5);
        camera.lookAt(surface.position);
        const pixels=capture(), reds=[];
        for(let i=-20;i<=20;i++) for(let j=-20;j<=20;j++){
          const p=new THREE.Vector3(i*0.1,50+j*0.1,0).project(camera);
          reds.push(pixels[4*(Math.floor((1-p.y)*n/2)*n+Math.floor((1+p.x)*n/2))]);
        }
        return reds;
      };
      const left=samples(-2), right=samples(2);
      return left.reduce((sum,red,i)=>sum+Math.abs(red-right[i]),0)/left.length;
    };
    const angles={world:oblique(true),screen:oblique(false)};
    camera.position.set(0,50,5);
    camera.rotation.set(0,0,0);
    const rig=g.character.getActiveModelGroup();
    rig.visible=true;
    rig.position.set(0,50,2);
    rig.quaternion.identity();
    const marker=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:0x26c881,fog:false}));
    rig.add(marker);
    const sample=(layers:any[])=>{
      pipeline.configure(layers);
      const pixels=capture();
      const pixel=(x:number)=>Array.from(pixels.slice(4*(n*128+x),4*(n*128+x)+3));
      return {player:pixel(128),world:pixel(42)};
    };
    const plain=sample([]), full=sample([layer('dither')]);
    const masked=sample([layer('dither',false)]);
    const first=sample([layer('dither'),layer('vanGogh',false)]);
    const all=sample(Object.keys(cameraEffects).map(id=>layer(id,false)));
    const passes=pipeline.composer.passes.map((p:any)=>p.name);
    surface.position.z=3;
    const blocked=sample([layer('dither',false)]),reference=sample([layer('dither')]);
    const unmaskedPasses=pipeline.composer.passes.map((p:any)=>p.name);
    return {angles,rotation,plain,full,masked,first,all,passes,blocked,reference,unmaskedPasses};
  });
  expect(errors).toEqual([]);
  expect(result.angles.world).toBeLessThan(result.angles.screen*0.6);
  expect(result.rotation.screen).toBeGreaterThan(3);
  expect(result.rotation.wall).toBeLessThan(1);
  expect(result.rotation.floor).toBeLessThan(1);
  expect(result.full.player).not.toEqual(result.plain.player);
  expect(result.masked.player).toEqual(result.plain.player);
  expect(result.masked.world).toEqual(result.full.world);
  // An intermediate half-float buffer can change rounding by one 8-bit level.
  result.first.player.forEach((v,i)=>expect(Math.abs(v-result.full.player[i])).toBeLessThanOrEqual(1));
  expect(result.all.player).toEqual(result.plain.player);
  expect(result.passes.filter((name:string)=>name==='CharacterMask')).toHaveLength(1);
  expect(result.blocked).toEqual(result.reference);
  expect(result.unmaskedPasses).not.toContain('CharacterMask');
});

test('rim stays visible, respects role and occlusion settings, focuses the scene and feeds Bloom',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/shader error|VALIDATE_STATUS|INVALID_FRAMEBUFFER|GL_INVALID_OPERATION|WebGLProgram:/i.test(m.text()))errors.push(m.text());});
  const stats=await page.evaluate(async()=>{
    const T=await import('/node_modules/.vite/deps/three.js' as string);
    const {normalizeRim}=await import('/src/client/fx/RimSettings.ts' as string);
    const g=(window as any).game,sm=g.sceneManager, r=sm.renderer, camera=sm.camera, pipeline=sm.cameraShaders;
    const rim=g.rimSystem;
    const config=normalizeRim({enabled:true});
    const target=new T.Mesh(new T.SphereGeometry(1.5,64,32),new T.MeshBasicMaterial({color:0x764335,fog:false}));
    target.position.set(0,5,0);
    target.userData={isEditableMapObject:true,rimGroupId:'goals'};
    const wall=new T.Mesh(new T.BoxGeometry(5,6,0.2),new T.MeshBasicMaterial({color:0x232932,fog:false}));
    wall.position.set(-2.5,5,2);
    sm.scene.add(wall,target);
    g.character.getPosition=()=>new T.Vector3(0,5,6);
    g.character.activeRoleId='pilot';
    camera.position.set(0,5,6);camera.lookAt(0,5,0);
    camera.aspect=1.5;camera.updateProjectionMatrix();
    r.setPixelRatio(1);r.setSize(480,320,false);
    const canvas=document.createElement('canvas');
    canvas.width=480;canvas.height=320;
    const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
    let now=10;
    pipeline.drawGameplay=()=>rim.render(r,camera,now);
    function capture(){
      r.clear();
      pipeline.render();
      ctx.drawImage(r.domElement,0,0);
      return ctx.getImageData(0,0,480,320).data;
    }
    function diff(a:Uint8ClampedArray,b:Uint8ClampedArray,start=0,end=480){
      let changed=0;
      for(let x=start;x<end;x++)for(let y=0;y<320;y++){
        const k=(y*480+x)*4;
        if (Math.abs(a[k+1]-b[k+1])>2) changed++;
      }
      return changed;
    }
    function apply(){
      rim.configure(normalizeRim(config));
      return capture();
    }
    const group=config.groups[0];
    const base=capture(),behind=apply(),occluded=canvas.toDataURL();
    const onlyBehind=diff(base,behind,241,480);
    const obstacle=diff(base,behind,0,239);
    group.normalVisibility='direct';
    const front=apply(),direct=canvas.toDataURL();
    const directLeak=diff(base,front,0,239),directSeen=diff(base,front,241,480);
    group.when='focus';
    const normalOff=diff(base,apply());
    group.when='always';
    group.normalVisibility='hidden';
    const hiddenNormal=diff(base,apply());
    group.normalVisibility='both';
    group.focusVisibility='direct';
    const active=apply(),image=canvas.toDataURL();
    now+=120;
    const stable=diff(active,capture());
    rim.pressFocus();
    now+=1;
    group.when='normal';
    const noRim=apply();
    group.when='focus';
    const directInFocus=apply();
    const focusedLeak=diff(noRim,directInFocus,0,239);
    const focusedSeen=diff(noRim,directInFocus,241,480);
    group.focusBoost=true;
    const boosted=diff(directInFocus,apply());
    group.when='always';
    group.focusVisibility='hidden';
    const hiddenFocus=diff(noRim,apply());
    group.focusVisibility='both';
    const dimmed=apply(), focus=canvas.toDataURL();
    const brightness=(a:Uint8ClampedArray)=>a[(40*480+385)*4+1];
    const focusRatio=brightness(dimmed)/brightness(active);
    rim.pressFocus();
    now+=1;
    const restored=diff(active,capture());
    delete target.userData.rimGroupId;
    const unmarked=diff(base,capture());
    const net=g.networkManager;
    const sendRole=(roleId:string)=>net.updateRemotePlayer('other',{x:-2.6,y:4,z:0.4},0,{roleId,modelType:'polygon'});
    sendRole('pilot');
    const player=net.remotePlayers.get('other');
    player.setLabelVisibility(false);
    player.update(0.016);
    const team=config.groups.find((g:any)=>g.id==='team');
    team.enabled=true;
    const ally=diff(base,apply()), remote=canvas.toDataURL();
    sendRole('other');
    const rival=diff(base,capture());
    sendRole('pilot');
    net.deadPlayerIds.add('other');
    const dead=diff(base,capture());
    net.deadPlayerIds.delete('other');
    team.viewers=['medic'];
    const restricted=diff(base,apply());
    net.removeRemotePlayer('other');
    target.userData.rimGroupId='goals';
    config.groups[0].radius=2;
    const distant=diff(base,apply());
    config.groups[0].radius=30;
    wall.visible=false;
    group.normalVisibility='occluded';
    rim.configure(normalizeRim());
    const visible=diff(capture(),apply());
    wall.visible=true;
    group.normalVisibility='both';
    pipeline.configure([{effect:'vanGogh',enabled:true,strength:0.5,vanGogh:{worldAnchor:1}}]);
    rim.configure(normalizeRim());
    const first=capture();
    const combined=diff(first,apply()), painted=canvas.toDataURL();
    pipeline.configure([{effect:'bloom',enabled:true,strength:0.55}]);
    rim.pressFocus();
    now+=1;
    const plain=capture();
    config.groups[0].neon=true;
    const bright=apply(),neon=canvas.toDataURL();
    const halo=diff(plain,bright,158,182);
    config.focusEnabled=false;
    apply();
    const focusDisabled=!rim.focused && !rim.pressFocus();
    return {hiddenNormal,hiddenFocus,occluded,direct,normalOff,directLeak,directSeen,focusedSeen,focusedLeak,boosted,stable,restored,focusRatio,focusDisabled,onlyBehind,obstacle,halo,unmarked,ally,rival,restricted,distant,visible,
      combined,hidden:diff(base,active,0,239),lit:diff(base,active,241,480),image,painted,remote,dead,focus,neon};
  });
  const {image,painted,remote,focus,neon,occluded,direct,...result}=stats;
  const {writeFileSync}=await import('node:fs');
  for(const [name,url] of Object.entries({image,painted,remote,focus,neon,occluded,direct}))writeFileSync('test-results/rim-'+name+'.png',Buffer.from(url.split(',')[1]!,'base64'));
  expect(errors).toEqual([]);
  expect(result).toMatchObject({normalOff:0,directLeak:0,focusedLeak:0,stable:0,restored:0,focusDisabled:true,onlyBehind:0,unmarked:0,rival:0,restricted:0,distant:0,visible:0,dead:0});
  expect(result.focusRatio).toBeLessThan(0.5);
  expect(result).toMatchObject({hiddenNormal:0,hiddenFocus:0});
  expect(result.halo).toBeGreaterThan(20);
  for(const n of [result.directSeen,result.focusedSeen,result.boosted,result.hidden,result.lit,result.obstacle,result.ally,result.combined]) expect(n).toBeGreaterThan(50);
});

test('rim editor assigns objects in H, changes groups and restores rules on map load',async({page})=>{
  page.setDefaultTimeout(4500);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.evaluate(()=>(window as any).game.updateEnvironmentConfig({rim:{enabled:true}}));
  await page.keyboard.press('x');
  expect(await page.evaluate(()=>(window as any).game.rimSystem.focused)).toBe(true);
  await page.keyboard.press('x');
  expect(await page.evaluate(()=>(window as any).game.rimSystem.focused)).toBe(false);
  await page.evaluate(()=>(window as any).game.updateEnvironmentConfig({rim:{enabled:true,focusKey:'hold'}}));
  const isFocused=()=>page.evaluate(()=>(window as any).game.rimSystem.focused);
  await page.keyboard.down('x');
  await page.keyboard.down('x');
  expect(await isFocused()).toBe(true);
  await page.keyboard.up('x');
  expect(await isFocused()).toBe(false);
  await page.keyboard.down('x');
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  expect(await isFocused()).toBe(false);
  await page.keyboard.up('x');
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.keyboard.press('h');
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.updateEnvironmentConfig({rim:null});
    g._loadSingleMapObject({type:'sphere',uuid:'marked-ball',color:0xff2288,originalScale:{x:1,y:1,z:1},pos:{x:2,y:1,z:4},rot:{x:0,y:0,z:0}});
    g.objectInspector.show(g.sceneManager.scene.children.find((o:any)=>o.userData.uuid==='marked-ball'));
  });
  await page.getByTitle('Propiedades (Inspector del objeto)').click();
  const check=page.getByLabel('Ver con rim',{exact:true});
  await expect(check).not.toBeChecked();
  await check.check({timeout:3500});
  await page.getByLabel('Grupo de Rayos X',{exact:true}).selectOption('items');
  await check.blur();
  await page.getByLabel('Grupo de Rayos X',{exact:true}).blur();
  await page.keyboard.press('h');
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Entorno',{exact:true}).click();
  const panel=menu.getByRole('region',{name:'Shaders de jugabilidad'});
  await panel.locator('summary').click();
  await panel.getByLabel('Activar Rayos X').check();
  await panel.getByRole('button',{name:'Ítems',exact:true}).click();
  await expect(panel.getByText('Objetos marcados · 1')).toBeVisible();
  await panel.getByRole('button',{name:'+ Grupo',exact:true}).click();
  await panel.getByLabel('Nombre del grupo').fill('Balizas');
  await panel.getByLabel('Nombre del grupo').press('Tab');
  await panel.getByLabel('Control del enfoque').selectOption('hold');
  await panel.getByRole('button',{name:'Mantén para probar'}).hover();
  await page.mouse.down();
  expect(await isFocused()).toBe(true);
  await page.mouse.move(10,10);
  await page.mouse.up();
  expect(await isFocused()).toBe(false);
  const normal=panel.getByRole('group',{name:/Sin X · Normal/});
  const focus=panel.getByRole('group',{name:/Con X · Enfoque/});
  await expect(normal.getByLabel('Solo detrás de obstáculos')).toBeChecked();
  await expect(focus.getByLabel('Solo detrás de obstáculos')).toBeChecked();
  await normal.getByLabel('No mostrar').check();
  await focus.getByLabel('Resaltar automáticamente con X').check();
  await focus.getByLabel('No mostrar').check();
  await expect(focus.getByLabel('Resaltar automáticamente con X')).toBeDisabled();
  await focus.getByLabel('Solo detrás de obstáculos').check();
  await expect(focus.getByLabel('Resaltar automáticamente con X')).toBeChecked();
  await expect(normal.getByLabel('No mostrar')).toBeChecked();
  await panel.locator('.rim-modes').screenshot({path:'test-results/rim-modes.png'});
  await panel.getByLabel('Cuándo resaltar').selectOption('focus');
  await expect(normal.getByLabel('No mostrar')).toBeDisabled();
  await panel.getByLabel('Jugadores a resaltar').selectOption('selected');
  await panel.getByRole('group',{name:'Roles a resaltar'}).getByRole('checkbox').first().check();
  await panel.getByLabel('Estilo del rim').selectOption('grid');
  await panel.getByRole('slider',{name:'Radio máximo (m)'}).fill('45');
  await expect(panel.getByRole('slider',{name:'Opacidad (%)'})).toHaveValue('100');
  await panel.getByLabel('Pulso',{exact:true}).check();
  await panel.getByRole('slider',{name:'Pulso (Hz)'}).fill('1.25');
  await panel.getByLabel('Neón',{exact:true}).check();
  await panel.getByRole('slider',{name:'Intensidad del neón'}).fill('6');
  await expect(panel.getByText(/Activa Resplandor/)).toBeVisible();
  const cameraPanel=menu.getByRole('region',{name:'Shaders de cámara'});
  await cameraPanel.getByLabel('Efecto de cámara',{exact:true}).selectOption('bloom');
  await cameraPanel.getByRole('button',{name:'Añadir efecto'}).click();
  await expect(panel.getByText(/Bloom activo/)).toBeVisible();
  await panel.getByRole('slider',{name:'Oscurecer entorno (%)'}).fill('82');
  await panel.getByRole('button',{name:'Ítems',exact:true}).click();
  await panel.locator('.rim-list select').selectOption({label:'Balizas'});
  await panel.getByRole('button',{name:'Balizas',exact:true}).click();
  await expect(panel.getByText('Objetos marcados · 1')).toBeVisible();
  await panel.screenshot({path:'test-results/rim-panel.png'});
  const saved=await page.evaluate(()=>{
    const g=(window as any).game,map=JSON.parse(JSON.stringify(g.saveMap()));
    g.loadMap(map);
    const obj=g.sceneManager.scene.children.find((o:any)=>o.userData.uuid==='marked-ball');
    const rim=g.environmentConfig.rim;
    return {tracked:g.rimSystem.marked.has(obj),enabled:rim.enabled,focusKey:rim.focusKey,dim:rim.dim,group:rim.groups.find((group:any)=>group.id===obj.userData.rimGroupId)};
  });
  expect(saved).toMatchObject({tracked:true,enabled:true,focusKey:'hold',dim:82,group:{when:'focus',normalVisibility:'hidden',focusVisibility:'occluded',focusBoost:true,name:'Balizas',radius:45,style:'grid',players:'selected',pulse:true,frequency:1.25,neon:true,emission:6}});
  expect(saved.group.roles).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('ballistic ribbon renders, weapon settings persist and remote shots match', async ({page})=>{
  const errors:string[]=[];
  page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|WebGL: INVALID|Rapier world.step error/.test(m.text()))errors.push(m.text());});
  page.on('pageerror',e=>errors.push(e.message));
  await page.evaluate(()=>{
    const g=(window as any).game, cm=g.constructionMenu;
    cm.selectItem(cm.libraryItems.find((i:any)=>i.id==='gun_pistol'));
    cm.advancedConfigBtn.click();
  });
  const panel=page.locator('#advanced-weapon-config-panel');
  await panel.locator('[data-tab="PROYECTIL"]').click();
  for (const key of ['hasTrajectoryLine','hasTracer','aimGuide','compensateDrop']) await panel.locator('[data-key="'+key+'"]').check();
  await panel.locator('[data-key="lineColor"]').fill('#ff2244');
  await panel.locator('[data-key="bulletDrop"]').fill('0.5');
  await expect(panel.locator('#awc-ballistic-stats')).toContainText('180.0 m/s');
  await expect(panel.locator('#awc-ballistic-stats')).toContainText('-6.17 m');
  await panel.locator('#awc-shot-tab').click();
  await expect(panel.locator('[data-trail="hasTracer"]')).toBeChecked();
  await panel.locator('[data-trail="hasTracer"]').uncheck();
  await expect(panel.locator('[data-key="hasTracer"]')).not.toBeChecked();
  await panel.locator('[data-trail="hasTracer"]').check();
  await page.waitForFunction(()=>(window as any).game.constructionMenu.advancedWeaponConfigPanel.shotPreview.progress>0.65);
  await panel.screenshot({path:'test-results/ballistics.png'});
  await panel.locator('#awc-save-btn').click();
  const result=await page.evaluate(async()=>{
    const g=(window as any).game,cm=g.constructionMenu,sm=g.sceneManager;
    const THREE=await import('/node_modules/.vite/deps/three.js' as string);
    const {BallisticRibbon}=await import('/src/client/weapons/BallisticRibbon.ts' as string);
    const {serializeItemForNetwork,createItemFromNetworkData}=await import('/src/client/items/ItemNetworkSerializer.ts' as string);
    const draft=cm.currentDraftItem.clone();
    const item=createItemFromNetworkData(serializeItemForNetwork(draft));
    const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(70,2,0.1,100);
    scene.background=new THREE.Color(0x000000);
    const renderer=sm.renderer, oldTarget=renderer.getRenderTarget();
    const target=new THREE.WebGLRenderTarget(512,256);
    renderer.setRenderTarget(target);
    const batch=BallisticRibbon.forScene(scene);
    const a=new THREE.Vector3(-3,-0.5,-4), b=new THREE.Vector3(3,0.5,-4);
    batch.trace(a,b,0,0.016,item.shotStyle,false,true,true);
    batch.finishFrame();
    renderer.render(scene,camera);
    const bytes=new Uint8Array(512*256*4);
    renderer.readRenderTargetPixels(target,0,0,512,256,bytes);
    const count=(red:boolean)=>{
      let n=0;
      for(let i=0;i<bytes.length;i+=4) if(red ? bytes[i]>60 && bytes[i]>bytes[i+1]*2 : bytes[i+1]>10 && bytes[i]<bytes[i+1]*1.2)n++;
      return n;
    };
    const red=count(true);
    batch.beginFrame(0.36); batch.finishFrame(); renderer.render(scene,camera);
    renderer.readRenderTargetPixels(target,0,0,512,256,bytes);
    const smoke=count(false);
    const calls=renderer.info.render.calls;
    renderer.setRenderTarget(oldTarget);
    target.dispose();
    BallisticRibbon.dispose(scene);
    const origin=g.character.getPosition().clone(); origin.y+=1.5;
    const shots:any[]=[];
    const context={game:g,scene:sm.scene,world:g.world,character:g.character,origin,camera:sm.camera,
      direction:sm.camera.getWorldDirection(new THREE.Vector3()),registerProjectile:(p:any)=>shots.push(p),
      networkManager:{sendPlayerShoot:(...args:any[])=>{
        const details=args.pop();
        g.handleRemoteShoot(...args,'remote',{shotStyle:details.shotStyle,projectileId:'abc'});
      }}};
    item.use(context);
    const remote=g.projectiles.pop(), local=shots[0];
    const matched=remote.networkProjectileId==='abc' && remote.shotStyle.lineColor===local.shotStyle.lineColor &&
      new THREE.Vector3().copy(remote.rigidBody.linvel()).distanceTo(local.rigidBody.linvel())<0.001;
    remote.destroy(); local.destroy();
    const live=BallisticRibbon.forScene(sm.scene);
    const mock={character:g.character,world:g.world,sceneManager:sm,inputManager:{keys:{aim:true}},inventoryManager:{getCurrentItem:()=>item}};
    live.finishFrame(mock);
    const preview=sm.scene.getObjectByName('Projectile preview');
    const guide=preview?.visible && preview.geometry.instanceCount>0;
    mock.inputManager.keys.aim=false;live.finishFrame(mock);
    return {red,smoke,calls,matched,guide,hidden:!preview?.visible,color:item.shotStyle.lineColor,
      basic:cm.shotSettings.querySelector('[data-key="lineColor"]').value,compensate:item.compensateDrop};
  });
  expect(result).toMatchObject({calls:1,matched:true,guide:true,hidden:true,color:'#ff2244',basic:'#ff2244',compensate:true});
  expect(result.red).toBeGreaterThan(80);
  expect(result.smoke).toBeGreaterThan(80);
  expect(errors).toEqual([]);
});

test('a fast remote shot scores the actual target once in the editor physics loop', async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/Rapier world.step error/.test(m.text()))errors.push(m.text());});
  await page.evaluate(async()=>{
    const g=(window as any).game;
    const item=g.constructionMenu.logicItems.find((i:any)=>i.type==='target');
    item.spawnObjectFromData(g.sceneManager.scene,g.world,{x:0,y:100,z:-12},{x:Math.PI/2,y:0,z:0});
    const target=g.sceneManager.scene.children.find((o:any)=>o.userData.mapObjectType==='target' && o.position.y===100);
    target.userData.logicProperties.radius=2;
    target.updateTargetVisuals();
    if(target.userData.rigidBody.collider(0).radius()!==2) throw new Error('Target collider did not resize');
    await new Promise(requestAnimationFrame);
    g.__scores=[];
    g.floatingTextManager.spawnText=(label:string,p:any)=>g.__scores.push([label,p.z]);
    g.handleRemoteShoot({x:0,y:100,z:0},{x:0,y:0,z:-1},'bullet',150,12,0,false,false,true,true,
      'Ninguno','Ninguno',false,false,'Ninguno','remote',{projectileId:'shot',latency:0.1});
  });
  await page.waitForFunction(()=>(window as any).game.projectiles.length===0);
  const hits=await page.evaluate(()=>(window as any).game.__scores);
  expect(errors).toEqual([]);
  expect(hits).toHaveLength(1);
  expect(hits[0][0]).toBe('-30');
  expect(hits[0][1]).toBeCloseTo(-11.85,2);
});

test('equipped gun reserves canvas clicks and tracks scoped turns without the editor dead zone', async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.evaluate(()=>{
    const g=(window as any).game, cam=g.sceneManager.camera;
    const item=g.constructionMenu.libraryItems.find((entry:any)=>entry.id==='gun_pistol').clone();
    item.maxScope=4;
    item.hasTracer=true;
    g.inventoryManager.setItem(g.inventoryManager.currentSlotIndex,item);
    const pos=cam.position.clone().addScaledVector(cam.getWorldDirection(cam.position.clone()),5);
    g._loadSingleMapObject({uuid:'weapon-test',type:'wall',color:0x55aaff,originalScale:{x:5,y:5,z:2},pos,rot:{x:0,y:0,z:0}});
    g.__trigger=[];
    const use=g.useCurrentItem.bind(g);
    g.useCurrentItem=(right:boolean)=>{g.__trigger.push(right);return use(right);};
    g.__toolClicks=0;
    g.sceneManager.renderer.domElement.addEventListener('pointerdown',()=>g.__toolClicks++);
  });
  await page.keyboard.press('h');
  expect((await state(page)).h).toBe(false);
  await page.mouse.move(640,400);
  await page.mouse.down({button:'right'});
  await page.waitForFunction(()=>(window as any).game.scopeController.isAiming);
  const turns=await page.evaluate(()=>{
    const g=(window as any).game, c=g.character, cc=g.cameraController, cam=g.sceneManager.camera;
    const skin=c.polygonModelSkin;
    const mesh=skin.heldItemMesh;
    const pose=()=>{
      cam.updateMatrixWorld();
      mesh.updateWorldMatrix(true,false);
      return cam.matrixWorldInverse.clone().multiply(mesh.matrixWorld);
    };
    let maxDelta=0, maxError=0;
    cc.fpPitch=0;
    for(const flight of [true,false]){
      c.isFlying=flight;
      for(const style of ['classic','stylized']){
        skin.animationStyle=style;
        let previous;
        for(let i=0;i<72;i++){
          const dt=[1/144,1/30,1/60,1/20][i%4];
          cc.fpYaw=i<32 ? 0 : (i-32)*Math.PI/8;
          c.update(dt,g.inputManager,[]);
          cc.update(c.getPosition(),c.currentRotation,dt,c.getGravityQuaternion(),g.sceneManager.scene,g.inputManager);
          const current=pose();
          if(i>=32){
            maxError=Math.max(maxError,Math.abs(Math.sin(c.currentRotation-cc.fpYaw-Math.PI)));
            maxDelta=Math.max(maxDelta,...current.elements.map((n:number,j:number)=>Math.abs(n-previous.elements[j])));
          }
          previous=current;
        }
      }
    }
    return {maxError,maxDelta};
  });
  expect(turns.maxError).toBeLessThan(0.00001);
  expect(turns.maxDelta).toBeLessThan(0.01);
  await page.mouse.up({button:'right'});
  await page.waitForFunction(()=>!(window as any).game.scopeController.isAiming);
  await page.mouse.click(640,400,{button:'right'});
  await page.mouse.click(640,400);
  expect(await state(page)).toMatchObject({h:false,inspector:false});
  expect(await page.evaluate(()=>[(window as any).game.__trigger,(window as any).game.__toolClicks])).toEqual([[false],0]);
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.inventoryManager.setItem(g.inventoryManager.currentSlotIndex,null);
  });
  await page.keyboard.press('h');
  expect((await state(page)).h).toBe(true);
  expect(errors).toEqual([]);
});

test('smoke fades in across segments and the muzzle flash stays local and short', async ({page})=>{
  const pixels=await page.evaluate(async()=>{
    const g=(window as any).game;
    const THREE=await import('/node_modules/.vite/deps/three.js' as string);
    const {BallisticRibbon}=await import('/src/client/weapons/BallisticRibbon.ts' as string);
    const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(70,2,0.1,100);
    scene.background=new THREE.Color(0);
    const renderer=g.sceneManager.renderer, previous=renderer.getRenderTarget();
    const target=new THREE.WebGLRenderTarget(512,256);
    renderer.setRenderTarget(target);
    const style={...g.constructionMenu.libraryItems.find((item:any)=>item.id==='gun_pistol').shotStyle,
      flashVfx:'pulse',flightVfx:'none',smokeRise:0,smokeWidth:0.32,smokeOpacity:0.9,smokeColor:'#ffffff'};
    const batch=BallisticRibbon.forScene(scene);
    const v=(x:number)=>new THREE.Vector3(x,0,-4);
    function frame(){
      batch.finishFrame();
      renderer.render(scene,camera);
      const data=new Uint8Array(512*4);
      renderer.readRenderTargetPixels(target,0,128,512,1,data);
      return Array.from(data.filter((_,i)=>i%4===0));
    }
    batch.beginFrame(0.016);
    batch.trace(v(-2.5),v(0),0,0.016,style,true,false,false);
    const flash=frame();
    batch.beginFrame(0.17);
    batch.trace(v(0),v(2.5),2.5,0.016,style,true,false,false);
    const expired=frame();
    for(let i=0;i<5;i++){
      batch.beginFrame(0.016);
      batch.trace(v(i-2.5),v(i-1.5),i,0.016,style,false,false,true,i===4);
    }
    const smoke=frame();
    renderer.setRenderTarget(previous);
    target.dispose();
    BallisticRibbon.dispose(scene);
    return {flash:Math.max(...flash),outside:Math.max(...flash.slice(165)),expired:Math.max(...expired),
      start:smoke[143],middle:smoke[170],join:smoke[188],body:smoke[226],end:smoke[369]};
  });
  expect(pixels.flash).toBeGreaterThan(150);
  expect(pixels.outside).toBe(0);
  expect(pixels.expired).toBe(0);
  expect(pixels.start).toBeLessThan(10);
  expect(pixels.middle).toBeGreaterThan(20);
  expect(pixels.join).toBeGreaterThan(pixels.middle!);
  expect(pixels.body).toBeGreaterThan(100);
  expect(pixels.end).toBeLessThan(10);
});

test('muzzle gizmo edits one weapon and previews its shot at the saved socket', async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|WebGL: INVALID/.test(m.text()))errors.push(m.text());});
  const panel=page.locator('#advanced-weapon-config-panel');
  const open=async (id:string)=>{
    await page.evaluate(id=>{
      const cm=(window as any).game.constructionMenu;
      cm.selectItem(cm.libraryItems.find((item:any)=>item.id===id));
      cm.advancedConfigBtn.click();
    },id);
    await panel.locator('#awc-muzzle-tab').click();
  };
  await open('gun_pistol');
  await panel.locator('[data-tab="PROYECTIL"]').click();
  await expect(panel.locator('[data-key="flashVfx"]')).toHaveValue('quarks');
  await expect(panel.locator('[data-key="flightVfx"]')).toHaveValue('quarks');
  await panel.locator('[data-trail="hasTracer"]').check();
  await panel.screenshot({path:'test-results/muzzle.png'});
  const y=panel.locator('[data-muzzle-axis="y"]');
  const before=await y.inputValue();
  const pointer=await page.evaluate(()=>{
    const p=(window as any).game.constructionMenu.advancedWeaponConfigPanel;
    const m=p.muzzleEditor.marker;
    const pos=m.getWorldPosition(m.position.clone()).project(p.camera);
    const {left,top,width,height}=p.renderer.domElement.getBoundingClientRect();
    return {x:left+(1+pos.x)*width/2,y:top+(.5-pos.y/2-.094)*height};
  });
  await page.mouse.move(pointer.x,pointer.y);
  await page.mouse.down();
  await page.mouse.move(pointer.x,pointer.y-17,{steps:4});
  await page.mouse.up();
  expect(Number(await y.inputValue())).toBeGreaterThan(Number(before));
  await panel.locator('#awc-muzzle-reset').click();
  await expect(y).toHaveValue(before);
  await y.fill('0.1500');
  await y.press('Tab');
  const samples=await page.evaluate(async()=>{
    const p=(window as any).game.constructionMenu.advancedWeaponConfigPanel;
    const editor=p.muzzleEditor, style=p.weapon.shotStyle;
    const shots:Record<string,string>={};
    for(const id of ['quarks','burst','plasma','solar','arcane','comet','pulse']){
      style.flashVfx=style.flightVfx=id;
      await editor.fire();
      for(let i=0;i<9;i++){editor.lastTime=performance.now()-22;editor.update();}
      p.renderer.render(p.scene,p.camera);
      const geo=p.scene.getObjectByName('Projectile trails').geometry;
      for(let i=0;i<geo.instanceCount;i++){
        if([0,5].includes(geo.getAttribute('iStyle').getX(i)) && geo.getAttribute('iMotion').getX(i)<0)
          throw new Error('Missing texture for '+id);
      }
      shots[id]=p.renderer.domElement.toDataURL();
    }
    style.flashVfx=style.flightVfx='quarks';
    return shots;
  });
  for(const [name,data] of Object.entries(samples)){
    (await import('node:fs')).writeFileSync('test-results/vfx-'+name+'.png',Buffer.from(data.split(',')[1],'base64'));
  }
  await panel.locator('#awc-muzzle-test').click();
  await page.waitForFunction(()=> (window as any).game.constructionMenu.advancedWeaponConfigPanel.scene.getObjectByName('Projectile trails')?.visible);
  const result=await page.evaluate(()=>{
    const g=(window as any).game, p=g.constructionMenu.advancedWeaponConfigPanel;
    const model=p.currentPreviewModel, socket=p.weapon.muzzleOffset;
    const expected=model.localToWorld(model.position.clone().copy(socket));
    const geo=p.scene.getObjectByName('Projectile trails').geometry;
    const types=geo.getAttribute('iStyle'), start=geo.getAttribute('iStart');
    const kinds=Array.from({length:geo.instanceCount},(_,i)=>types.getX(i));
    const first=kinds.indexOf(2);
    return {error:expected.distanceTo(expected.clone().fromBufferAttribute(start,first)),
      bullet:kinds.includes(5), count:g.projectiles.length};
  });
  expect(result.error).toBeLessThan(.0001);
  expect(result.bullet).toBe(true);
  expect(result.count).toBe(0);
  await panel.getByRole('button',{name:'VFX · Salida del cañón anterior'}).click();
  await expect(panel.locator('[data-key="flashScale"]')).toBeDisabled();
  await panel.getByRole('button',{name:'VFX · Salida del cañón siguiente'}).click();
  await expect(panel.locator('[data-key="flashVfx"]')).toHaveValue('quarks');
  await panel.locator('[data-key="flightVfx"]').selectOption('arcane');
  await panel.locator('#awc-save-btn').click();
  const saved=await page.evaluate(async()=>{
    const {serializeItemForNetwork,createItemFromNetworkData}=await import('/src/client/items/ItemNetworkSerializer.ts' as string);
    const cm=(window as any).game.constructionMenu;
    const item=createItemFromNetworkData(serializeItemForNetwork(cm.currentDraftItem.clone()));
    return [item.muzzleOffset.y*item.modelScale,item.shotStyle.flightVfx];
  });
  expect(saved).toEqual([.15,'arcane']);
  await open('gun_rifle');
  expect(Number(await panel.locator('[data-muzzle-axis="z"]').inputValue())).toBeLessThan(-.94);
  await expect(panel.locator('[data-key="flightVfx"]')).toHaveValue('quarks');
  await panel.locator('#awc-save-btn').click();
  expect(errors).toEqual([]);
});

test('bomb settings survive equip and both impact VFX and damage stop while the trail keeps bouncing',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/Rapier world.step error|Shader Error|VALIDATE_STATUS/.test(m.text())) errors.push(m.text());});
  await page.evaluate(()=>{
    const cm=(window as any).game.constructionMenu;
    cm.selectItem(cm.libraryItems.find((item:any)=>item.id==='gun_pistol'));
    cm.advancedConfigBtn.click();
  });
  const panel=page.locator('#advanced-weapon-config-panel');
  const control=(name:string)=>panel.locator('[data-key="'+name+'"]');
  await panel.locator('[data-tab="PROYECTIL"]').click();
  await expect(control('blastEnabled')).not.toBeChecked();
  await control('blastEnabled').check();
  await expect(control('blastImpacts')).toHaveValue('1');
  await control('rebote').check();
  await control('blastRadius').fill('6');
  await control('blastDamage').fill('35');
  await control('blastImpacts').fill('2');
  await control('blastSelfDamage').uncheck();
  await expect(panel.getByText('Ø 12 m')).toBeVisible();
  await expect(panel.getByText(/Primeros 2 impactos/)).toBeVisible();
  await panel.screenshot({path:'test-results/bomb.png'});
  await panel.locator('[data-tab="EFECTOS"]').click();
  await control('impactScale').focus();
  await control('impactScale').press('ArrowRight');
  await panel.locator('#awc-save-btn').click();
  const saved=await page.evaluate(async()=>{
    const {serializeItemForNetwork,createItemFromNetworkData}=await import('/src/client/items/ItemNetworkSerializer.ts' as string);
    const g=(window as any).game;
    const gun=createItemFromNetworkData(serializeItemForNetwork(g.constructionMenu.currentDraftItem.clone()));
    g.inventoryManager.setItem(g.inventoryManager.currentSlotIndex,gun);
    const item=g.inventoryManager.getCurrentItem();
    return {settings:item.blast,scale:item.shotStyle.impactScale,rebote:item.rebote};
  });
  await page.waitForFunction(() => !!(window as any).game.character.particleSystem.vfxCache['Cartoon Lightning Ball']);
  expect(saved).toMatchObject({settings:{enabled:true,impacts:2,radius:6,damage:35,selfDamage:false},scale:1.1,rebote:true});
  await page.evaluate(async()=>{
    const g=(window as any).game, item=g.inventoryManager.getCurrentItem();
    for (const x of [-2,2]) g._loadSingleMapObject({uuid:'blast-wall-'+x,type:'wall',color:0x55aaff,
      originalScale:{x:.1,y:10,z:10},pos:{x,y:100,z:0},rot:{x:0,y:0,z:0}});
    await new Promise(requestAnimationFrame);
    g.__bomb={damage:[],effects:[],bounces:[0,0],trail:[],impact:[]};
    const trackBounces=(shot:any,index:number)=>{
      const finish=shot.finishStep.bind(shot);
      let sign=1;
      shot.finishStep=()=>{
        finish();
        const velocity=shot.rigidBody.linvel().x;
        if (velocity*sign<0) {
          g.__bomb.bounces[index]++;
          sign*=-1;
        }
      };
    };
    g.character.noClip=false;
    g.character.takeDamage=(amount:number)=>g.__bomb.damage.push(amount);
    const pos=g.character.getPosition().clone().set(0,100,0);
    g.character.getPosition=()=>pos.clone();
    g.handleRemoteShoot({x:0,y:100,z:0},{x:1,y:0,z:0},'bullet',25,12,0,true,false,false,false,
      'Ninguno','Ninguno',false,false,'Ninguno','remote',{projectileId:'test-shot',blast:item.blast,shotStyle:item.shotStyle});
    const p=g.projectiles.at(-1);
    p.particleSystem={spawnExplosionEffect:(v:any,scale:number)=>g.__bomb.effects.push({x:v.x,scale})};
    trackBounces(p,0);
    const name='Cartoon Lightning Ball';
    g.handleRemoteShoot({x:0,y:100,z:1},{x:1,y:0,z:0},'bullet',25,12,0,true,false,false,false,
      name,name,false,false,name,'remote',{blast:{enabled:false,impacts:5}});
    const other=g.projectiles.at(-1);
    trackBounces(other,1);
    const system=other.particleSystem;
    const spawn=system.spawnLoadedEffect.bind(system);
    system.spawnLoadedEffect=(...args:any[])=>{
      const wrapper=spawn(...args);
      if (args[0]===name) (args[2]?g.__bomb.trail:g.__bomb.impact).push(wrapper);
      return wrapper;
    };
  });
  await page.waitForFunction(()=>{
    const b=(window as any).game.__bomb;
    return b.bounces.every((n:number)=>n>=3) && b.impact[0]?.userData.effectRoot && !!b.trail[0]?.userData.effectRoot;
  },null,{timeout:7000});
  const hits=await page.evaluate(()=>{
    const {damage,effects,trail,impact}=(window as any).game.__bomb;
    const looping=(wrapper:any)=>{
      const flags:boolean[]=[];
      wrapper.userData.effectRoot.traverse((node:any)=>{if(node.system) flags.push(node.system.looping);});
      return flags;
    };
    return {damage,effects,trails:trail.length,impacts:impact.length,trailLoops:looping(trail[0]),
      impactLoops:looping(impact[0]),attached:!!trail[0].parent?.parent && !trail[0].userData.stopEmission};
  });
  expect(hits.damage).toEqual([35,35]);
  expect(hits.effects).toHaveLength(2);
  expect(hits).toMatchObject({trails:1,impacts:1,attached:true});
  expect(hits.trailLoops.length).toBeGreaterThan(0);
  expect(hits.trailLoops.every(Boolean)).toBe(true);
  expect(hits.impactLoops).toEqual(hits.trailLoops.map(()=>false));
  for(const effect of hits.effects){
    expect(effect.scale).toBe(1.1);
    expect(Math.abs(effect.x)).toBeCloseTo(1.9,0);
  }
  expect(errors).toEqual([]);
});

test('the same projectile cannot damage a motorcycle twice, even if its collider is rebuilt',async({page})=>{
  const durability=await page.evaluate(()=>{
    const g=(window as any).game;
    g._loadSingleMapObject({type:'motorbike',uuid:'impact-bike',pos:{x:15,y:5,z:0},rot:{x:0,y:0,z:0},
      originalScale:{x:0.85,y:1.25,z:2.4},logicProperties:{durabilityEnabled:true,maxDurability:100,durability:100}});
    const bike=g.resolveObject3D('impact-bike');
    const shot={isDead:false,damage:10};
    const touch=(p:any)=>{
      const body=bike.userData.rigidBody;
      g.vehicleSystem.handleProjectileCollision(body.collider(0).parent(),p);
      return bike.userData.logicProperties.durability;
    };
    const first=touch(shot);
    g.regenerateObjectPhysics(bike);
    return [first,touch(shot),touch({...shot})];
  });
  expect(durability).toEqual([90,90,80]);
});

test('liquid controls persist, the jet paints through two rebounds and stops on the third contact',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/Rapier world.step error|Shader Error|VALIDATE_STATUS|WebGL: INVALID/.test(m.text())) errors.push(m.text());});
  await page.evaluate(()=>{
    const cm=(window as any).game.constructionMenu;
    cm.selectItem(cm.libraryItems.find((item:any)=>item.id==='gun_pistol'));
    cm.advancedConfigBtn.click();
  });
  const panel=page.locator('#advanced-weapon-config-panel');
  const control=(name:string)=>panel.locator('[data-key="'+name+'"]');
  await panel.locator('[data-tab="PROYECTIL"]').click();
  await expect(control('liquidFlow')).toBeHidden();
  await control('projectileType').selectOption('liquid');
  await control('rebote').check();
  await control('maxBounces').fill('2');
  await control('liquidColor').fill('#ff287a');
  await control('liquidFlow').press('ArrowRight');
  await control('liquidRadius').press('ArrowRight');
  await control('liquidDroplets').press('ArrowRight');
  await control('liquidDropSize').press('ArrowRight');
  await control('liquidSplashPower').press('ArrowLeft');
  await panel.locator('#awc-shot-tab').click();
  await page.waitForFunction(()=>(window as any).game.constructionMenu.advancedWeaponConfigPanel.shotPreview.scene
    .getObjectByName('Liquid jet')?.count>6);
  await panel.screenshot({path:'test-results/liquid.png'});
  await panel.locator('#awc-save-btn').click();
  const saved=await page.evaluate(async()=>{
    const {serializeItemForNetwork,createItemFromNetworkData}=await import('/src/client/items/ItemNetworkSerializer.ts' as string);
    const g=(window as any).game;
    const item=createItemFromNetworkData(serializeItemForNetwork(g.constructionMenu.currentDraftItem.clone()));
    for(const x of [-2,2]) g._loadSingleMapObject({uuid:'ink-'+x,type:'wall',color:0x999999,
      originalScale:{x:.1,y:10,z:10},pos:{x,y:100,z:0},rot:{x:0,y:0,z:0}});
    await new Promise(requestAnimationFrame);
    g.handleRemoteShoot({x:0,y:100,z:0},{x:1,y:0,z:0},item.projectileType,40,12,0,item.rebote,false,false,false,
      'Ninguno','Ninguno',false,false,'Ninguno','remote',item);
    g.__inkShot=g.projectiles.at(-1);
    return {limit:item.maxBounces,type:item.projectileType,paint:item.liquid,held:item.repeatsWhileHeld};
  });
  expect(saved).toMatchObject({limit:2,type:'liquid',held:true,paint:{color:'#ff287a',flow:11,radius:.9,droplets:23,dropSize:1.1,splashPower:.95}});
  await page.waitForFunction(()=>(window as any).game.__inkShot.isDead,null,{timeout:6500});
  const info=await page.evaluate(()=>{
    const g=(window as any).game, p=g.__inkShot, batch=p.scene.getObjectByName('Liquid paint');
    const mat=p.scene.matrix.clone();
    batch.getMatrixAt(0,mat);
    return [p.bounceCount,p.impactCount,batch.instanceCount,mat.elements[12]];
  });
  expect(info).toEqual([2,1,3,2]);
  await page.evaluate(()=>{
    const g=(window as any).game,wall=g.resolveObject3D('ink-2');
    wall.userData.rigidBody.setTranslation({x:4,y:100,z:0},true);
  });
  await page.waitForFunction(()=>{
    const scene=(window as any).game.sceneManager.scene, batch=scene.getObjectByName('Liquid paint');
    const mat=scene.matrix.clone();
    batch.getMatrixAt(0,mat);
    return mat.elements[12]===4 && !scene.getObjectByName('Liquid jet').visible;
  });
  expect(errors).toEqual([]);
});

test('liquid paint renders on walls, floor and curves, recycles and clears on disposal',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|WebGL: INVALID/.test(m.text()))errors.push(m.text());});
  const result=await page.evaluate(async()=>{
    const THREE=await import('/node_modules/.vite/deps/three.js' as string);
    const R=(await import('/node_modules/.vite/deps/@dimforge_rapier3d-compat.js' as string)).default;
    await R.init();
    const {LiquidFX}=await import('/src/client/weapons/LiquidFX.ts' as string);
    const {shotLiquid}=await import('/server/shared/shotLiquid.ts' as string);
    const V=THREE.Vector3,scene=new THREE.Scene(),world=new R.World({x:0,y:-10,z:0});
    const camera=new THREE.PerspectiveCamera(50,1.6,.02,80);
    camera.position.set(0,2.6,6);
    camera.lookAt(0,1.2,0);
    const light=new THREE.DirectionalLight(0xffffff,2.4);
    light.position.set(2,4,3);
    scene.background=new THREE.Color(0x1b2334);
    scene.add(light,new THREE.HemisphereLight(0xffffff,0xbcc7ec,1.5));
    function surface(shape:any,geo:any,x:number,y:number,z:number){
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:0x626f88}));
      m.position.set(x,y,z);
      scene.add(m);
      return world.createCollider(shape.setTranslation(x,y,z));
    }
    const wall=surface(R.ColliderDesc.cuboid(4,2,.1),new THREE.BoxGeometry(8,4,.2),0,2,-1);
    const floor=surface(R.ColliderDesc.cuboid(5,.1,4),new THREE.BoxGeometry(10,.2,8),0,-.1,1);
    const ball=surface(R.ColliderDesc.ball(1.1),new THREE.SphereGeometry(1.1,40,32),1.65,1.1,.6);
    const fx=LiquidFX.forScene(scene);
    const pink=shotLiquid({color:'#ff375f',radius:1.15}),green=shotLiquid({color:'#04ebbe',radius:.85});
    fx.splash(wall,new V(-1.8,2.3,-.8),new V(0,0,-1),green,false);
    fx.splash(wall,new V(-.95,2.55,-.8),new V(0,0,-1),pink,false);
    fx.splash(floor,new V(-1,.1,1.75),new V(0,-1,0),pink,false);
    fx.splash(ball,new V(1.65,1.1,1.8),new V(0,0,-1),green,false);
    for(let i=0;i<15;i++){
      const pos=(k:number)=>new V(.5-k*.1,1.3+k*.08,3-k*.26);
      fx.trace(pos(i),pos(i+1),pink,.016);
    }
    LiquidFX.update(scene,.016);
    const renderer=new THREE.WebGLRenderer({antialias:true});
    renderer.setSize(800,500);
    renderer.render(scene,camera);
    const canvas=renderer.domElement;
    canvas.id='liquid-render';
    canvas.style.cssText='position:fixed;left:0;top:0;z-index:2147483647;display:block';
    document.body.append(canvas);
    const ctx=renderer.getContext(),pixels=new Uint8Array(800*500*4);
    ctx.readPixels(0,0,800,500,ctx.RGBA,ctx.UNSIGNED_BYTE,pixels);
    let red=0,teal=0;
    for(let i=0;i<pixels.length;i+=4) {
      if(pixels[i]>pixels[i+1]*1.6) red++;
      if(pixels[i+1]>pixels[i]*1.6) teal++;
    }
    const lamp=new THREE.PointLight(0xffffff,5,6);
    lamp.position.set(-1,1,1.45);
    scene.add(lamp);
    renderer.render(scene,camera);
    const lit=new Uint8Array(pixels.length);
    ctx.readPixels(0,0,800,500,ctx.RGBA,ctx.UNSIGNED_BYTE,lit);
    let changed=0;
    for(let i=0;i<lit.length;i+=4)if(pixels[i]>pixels[i+1]*1.6 && lit[i+1]>pixels[i+1]+3)changed++;
    fx.burst(new V(-1,.1,1.75),new V(0,1,0),pink);
    for(let i=0;i<7;i++) LiquidFX.update(scene,.016);
    renderer.render(scene,camera);
    for(let i=0;i<120;i++) fx.splash(ball,new V(1.65,1.1,1.8),new V(0,0,-1),green,false);
    const merged=scene.getObjectByName('Liquid paint').instanceCount;
    for(let i=0;i<550;i++) fx.splash(wall,new V((i%40)*.18-3,2,-.8),new V(0,0,-1),{...green,duration:1},false);
    const batch=scene.getObjectByName('Liquid paint');
    LiquidFX.update(scene,1.2);
    const count=batch.instanceCount,expired=!batch.getVisibleAt(0);
    LiquidFX.dispose(scene);
    world.free();
    renderer.dispose();
    return {count,expired,red,teal,merged,changed,cleared:!scene.getObjectByName('Liquid paint')&&!scene.getObjectByName('Liquid jet')};
  });
  await page.locator('#liquid-render').screenshot({path:'test-results/liquid-render.png'});
  expect(result).toMatchObject({count:512,expired:true,merged:4,cleared:true});
  expect(result.red).toBeGreaterThan(4000);
  expect(result.teal).toBeGreaterThan(4000);
  expect(result.changed).toBeGreaterThan(150);
  expect(errors).toEqual([]);
});

test('paint territory draws a rectangle on the ground, edits its boundary, saves and reloads',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.keyboard.press('e');
  await page.evaluate(()=>{
    const g=(window as any).game,cm=g.constructionMenu;
    cm.selectItem(cm.logicItems.find((i:any)=>i.type==='paint_area'));
    cm.editorLogicControlsContainer.querySelector('button').click();
    Object.assign(g.cameraController,{isPaused:false,isFirstPerson:false,thirdPersonDistance:30,phi:.95,theta:0});
  });
  const bar=page.locator('#terrain-world-tools');
  await expect(bar).toContainText('Área de pintura');
  await page.mouse.move(490,340);
  await expect(bar.getByText(/^X .* · Z /)).toBeVisible();
  await page.mouse.down();
  await page.mouse.move(790,520,{steps:8});
  await page.mouse.up();
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Redibujar área en 3D'})).toBeVisible();
  await page.getByLabel('Visualizar límite').filter({visible:true}).uncheck();
  const check=await page.evaluate(()=>{
    const g=(window as any).game,o=g.objectInspector.selectedObject;
    g.objectInspector.updateDimensions('x',12);
    const saved=JSON.parse(JSON.stringify(g.saveMap()));
    g.objectInspector.hide();
    g.loadMap(saved);
    const a=g.resolveObject3D(o.userData.uuid);
    return [a.userData.mapObjectType,a.userData.originalScale.x,a.userData.originalScale.z>0,a.userData.logicProperties.showBoundary,!!a.userData.rigidBody];
  });
  expect(check).toEqual(['paint_area',12,true,false,false]);
  await expect(page.locator('#game-hud-layer [data-hud-id=paintScore]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('paint territory recolours a picked up weapon by role and shows only my score on demand',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.keyboard.press('e');
  await page.evaluate(()=>{
    const g=(window as any).game,cm=g.constructionMenu;
    cm.playerConfigPanel.selectedProfileId=g.character.activeRoleId;
    cm.tabPlayerConfig.click();
  });
  await page.getByLabel('Color base del equipo',{exact:true}).fill('#2099ff');
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.toggle();
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
  });
  await page.evaluate(()=>{
    const g=(window as any).game,cm=g.constructionMenu;
    cm.selectItem(cm.libraryItems.find((i:any)=>i.id==='gun_pistol'));
    cm.advancedConfigBtn.click();
  });
  const panel=page.locator('#advanced-weapon-config-panel');
  await panel.locator('[data-tab="PROYECTIL"]').click();
  await panel.locator('[data-key="projectileType"]').selectOption('liquid');
  await panel.getByLabel('Color del rol',{exact:true}).check();
  await expect(panel.getByLabel('Color de pintura')).toBeDisabled();
  await panel.locator('#awc-save-btn').click();
  const result=await page.evaluate(()=>{
    const g=(window as any).game,cm=g.constructionMenu,manager=g.playerConfigManager;
    const gun=cm.currentDraftItem.clone();
    const own=g.character.activeRoleId;
    if(manager.getProfile(own).teamColor!=='#2099ff')throw new Error('Role colour lost on save');
    gun.use({game:g,scene:g.sceneManager.scene,world:g.world,origin:g.character.getPosition().clone().set(0,80,0),
      direction:g.character.getPosition().clone().set(1,0,0),character:g.character,registerProjectile:(p:any)=>g.__paint=p});
    const p=g.__paint;
    p.destroy();
    g._loadSingleMapObject({type:'paint_area',uuid:'arena',pos:{x:0,y:0,z:0},rot:{x:0,y:0,z:0},originalScale:{x:10,y:.05,z:10}});
    const spot={x:.2,y:0,z:.2,nx:0,ny:1,nz:0,color:p.liquid.color,role:p.paintRole,expires:0,radius:2.5,splatter:.6,floor:true};
    g.paintSystem.receive({type:'paintSpot',spot});
    g.paintSystem.receive({type:'paintSpot',spot:{...spot,x:2,role:'default',color:'#ff4062'}});
    g.paintSystem.update(.3);
    return [own,p.paintRole,p.liquid.color,g.paintSystem.grid.totals.size];
  });
  expect(result).toEqual(['admin_tester','admin_tester','#2099ff',2]);
  const hud=page.locator('#game-hud-layer [data-hud-id=paintScore]');
  await expect(hud).toContainText('m²');
  await expect(hud).toContainText('TERRITORIO');
  await page.evaluate(()=>{const g=(window as any).game;g.constructionMenu.playerConfigPanel.hudPanel.open(g.playerConfigManager.getCurrentProfile());});
  await page.getByText('Pintura · Territorio',{exact:true}).locator('..').click();
  await page.getByLabel('Solo mi rol',{exact:true}).check();
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.playerConfigPanel.hudPanel.save();
    g.hud.createHUD(g.playerConfigManager.getCurrentProfile().hudSettings);
  });
  await expect(hud).toContainText('MI EQUIPO');
  await expect(hud.locator('strong')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('paint territory uses the real contact on flat and streamed ground, with one layer per cell',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{if(msg.text().includes('Shader Error'))errors.push(msg.text());});
  for(const terrain of [false,true]){
    await page.evaluate(async terrain=>{
      const g=(window as any).game;
      if(terrain){
        g.loadMap({objects:[],environmentConfig:{proceduralTerrain:{enabled:true,mode:'map',grassEnabled:false,height:2}}});
        for(let n=0;n<80;n++)g.proceduralTerrain.update(g.sceneManager.camera.position,g.character.getPosition(),0);
      }
      await new Promise(requestAnimationFrame);
      const y=terrain?g.proceduralTerrain.surfaceHeight(-4,4):0;
      const grid=g.paintSystem.grid, apply=grid.apply.bind(grid);
      grid.apply=(s:any)=>{g.__lastSpot=s;apply(s);};
      g.handleRemoteShoot({x:-4,y:y+6,z:4},{x:0,y:-1,z:0},'liquid',35,1,0,false,false,false,false,
        'Ninguno','Ninguno',false,false,'Ninguno','offline',{liquid:{color:'#ff1177',radius:1}});
      g.__paint=g.projectiles.at(-1);
    },terrain);
    await page.waitForFunction(()=>(window as any).game.__paint.isDead,null,{timeout:5000});
    await page.waitForFunction(()=>(window as any).game.sceneManager.scene.getObjectByName('Territorio pintado'),null,{timeout:5000});
    const stats=await page.evaluate(()=>{
      const g=(window as any).game,scene=g.sceneManager.scene,grid=g.paintSystem.grid;
      const layer=scene.getObjectByName('Territorio pintado');
      const count=grid.totals.get('default');
      const spot={...g.__lastSpot,role:'rival',color:'#20cc22'};
      if(!spot.floor)throw new Error("Territory contact was not recorded as ground");
      for(let i=0;i<20;i++)g.paintSystem.receive({type:'paintSpot',spot});
      g.paintSystem.update(.3);
      const width=layer.material.map.image.width;
      const offset=((width/2-1)*width+width/2)*4;
      return {before:count,after:grid.totals.get('rival'),roles:grid.totals.size,
        same:layer===scene.getObjectByName('Territorio pintado'),
        rgba:[...layer.material.map.image.data.slice(offset,offset+4)]};
    });
    expect(stats.before).toBeGreaterThan(80);
    expect(stats).toMatchObject({roles:1,after:stats.before,same:true,rgba:[32,204,34,255]});
  }
  expect(errors).toEqual([]);
});

test('paint volume shows opposite liquid fills, filters roles and counts only exposed faces in the editor',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|WebGL: INVALID/.test(m.text()))errors.push(m.text());});
  await page.evaluate(()=>{
    const g=(window as any).game;
    const add=(type:string,uuid:string,x:number,y:number,z:number,w:number,h:number,d:number)=>
      g._loadSingleMapObject({type,uuid,pos:{x,y,z},rot:{x:0,y:0,z:0},color:0x838892,originalScale:{x:w,y:h,z:d}});
    add('paint_area','contest',0,0,0,10,.05,10);
    add('wall','cube',0,1,0,2,2,2);
    add('wall','panel',0,1,-1.25,2,2,.5);
    const [a,b]=g.playerConfigManager.getProfiles();
    Object.assign(a,{name:'Lima',teamColor:'#ace700'});
    Object.assign(b,{name:'Fucsia',teamColor:'#ef14d6'});
    const stamp=(x:number,z:number,role:any,radius=3.9,extra={})=>g.paintSystem.receive({type:'paintSpot',spot:{
      role:role.id,color:role.teamColor,x,y:0,z,nx:0,ny:1,nz:0,radius,splatter:.4,expires:0,floor:true,...extra}});
    for(const z of [-3,0,3]){
      stamp(-3,z,a,3.25);
      stamp(3,z,b,3.4);
    }
    stamp(0,1,a,2,{y:1,ny:0,nz:1,floor:false,objectId:'cube'});
    Object.assign(g.cameraController,{isPaused:false,isFirstPerson:false,thirdPersonDistance:12,phi:.84,theta:0});
  });
  await page.waitForFunction(()=>Math.abs((window as any).game.paintSystem.paintableArea-118)<.001,null,{timeout:5000});
  const hud=page.locator('#game-hud-layer [data-hud-id=paintScore]');
  await expect(hud.locator('.territory-fill.right')).toHaveAttribute('data-role','default');
  await expect(hud.locator('strong')).toHaveCount(2);
  await expect(hud).toContainText('Fucsia');
  await page.waitForFunction(()=>document.querySelectorAll('.territory-team strong')[0]?.textContent?.includes(','));
  await page.screenshot({path:'test-results/territory-volume.png'});
  const result=await page.evaluate(()=>{
    const g=(window as any).game,p=g.paintSystem;
    return [p.roleArea('admin_tester')-p.grid.totals.get('admin_tester')/64,p.roleArea('default')+p.roleArea('admin_tester')];
  });
  expect(result[0]).toBeCloseTo(4,4);
  expect(result[1]).toBeLessThanOrEqual(118);
  await page.evaluate(()=>{const g=(window as any).game;g.constructionMenu.playerConfigPanel.hudPanel.open(g.playerConfigManager.getCurrentProfile());});
  await page.getByText('Pintura · Territorio',{exact:true}).locator('..').click();
  await page.getByRole('group',{name:'Roles visibles en la barra'}).getByLabel('Fucsia').uncheck();
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.playerConfigPanel.hudPanel.save();
    g.hud.createHUD(g.playerConfigManager.getCurrentProfile().hudSettings);
  });
  await expect(hud.locator('strong')).toHaveCount(1);
  await expect(hud).not.toContainText('Fucsia');
  expect(errors).toEqual([]);
});

test('paint overlap keeps a crisp red-white boundary across tile seams and animates the glass meter',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|WebGL: INVALID/.test(m.text()))errors.push(m.text());});
  const result=await page.evaluate(async()=>{
    const THREE=await import('/node_modules/.vite/deps/three.js' as string);
    const {PaintGrid}=await import('/server/shared/PaintGrid.ts' as string);
    const {PaintTiles}=await import('/src/client/paint/PaintTiles.ts' as string);
    const {drawPaintWidget,makePaintWidget}=await import('/src/client/paint/PaintHUD.ts' as string);
    const scene=new THREE.Scene(),grid=new PaintGrid(),tiles=new PaintTiles(scene,grid);
    grid.onDirty=tiles.mark;
    const ink={x:0,y:0,z:0,nx:0,ny:1,nz:0,radius:4,color:'#ff0010',role:'a',splatter:.6,floor:true,expires:0};
    grid.apply(ink);
    tiles.flush(()=>true);
    const stamp={...ink,radius:1.25,color:'#ffffff',role:'b',splatter:.9};
    grid.apply(stamp);
    const counts=JSON.stringify([...grid.totals]);
    for(let k=0;k<30;k++)grid.apply(stamp);
    tiles.flush(()=>true);
    const stable=counts===JSON.stringify([...grid.totals]);
    const meshes=scene.children.length;
    const camera=new THREE.OrthographicCamera(-1.8,1.8,1.35,-1.35,.1,20);
    camera.position.set(0,5,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);
    scene.add(new THREE.HemisphereLight(0xffffff,0xffffff,1.85));
    const renderer=new THREE.WebGLRenderer({antialias:true});
    renderer.setSize(960,720);
    renderer.render(scene,camera);
    const canvas=renderer.domElement;
    canvas.style.cssText='position:fixed;left:0;top:0;z-index:2147483644;display:block';
    canvas.id='ink-overlap';
    document.body.append(canvas);
    const gl=renderer.getContext(),pixels=new Uint8Array(960*720*4);
    gl.readPixels(0,0,960,720,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    let blended=0,white=0,cracks=0;
    for(let j=0;j<pixels.length;j+=4){
      if(pixels[j]<145)cracks++;
      if(pixels[j+1]>190)white++;
      if(pixels[j+1]>55&&pixels[j+1]<190)blended++;
    }
    const panel=document.createElement('div');
    panel.id='ink-glass';
    panel.style.cssText='position:fixed;left:0;top:0;width:960px;height:180px;background:linear-gradient(110deg,#0b101b,#1a2233);z-index:2147483645';
    document.body.append(panel);
    const settings={paintScoreWidth:1570,paintScoreHeight:218,paintScoreMeters:false};
    const widget=makePaintWidget(settings,panel);
    widget.style.cssText+=';left:50%;top:50%;transform:translate(-50%,-50%)';
    panel.append(widget);
    const rows=[{name:'ADMIN tester',id:'a',color:'#ff0010',area:24},{name:'Jugador Estándar',id:'b',color:'#ffffff',area:73.7}];
    const draw=()=>drawPaintWidget(widget,settings,rows,100,'a');
    draw();
    (window as any).changeMeter=()=>{rows[0].area=64;rows[1].area=36;draw();};
    tiles.dispose();renderer.dispose();
    return {stable,meshes,blended,white,cracks};
  });
  const hud=page.locator('#ink-glass');
  await expect(hud).toContainText('73,7 %');
  await page.waitForFunction(()=>document.querySelector<HTMLCanvasElement>('#ink-glass canvas')!.width>400);
  const first=await hud.screenshot({path:'test-results/territory-glass.png'});
  await page.evaluate(()=>(window as any).changeMeter());
  await expect(hud).toContainText('64,0 %');
  await page.waitForFunction(()=>{
    const c=document.querySelector<HTMLCanvasElement>('#ink-glass canvas')!;
    return c.getContext('2d')!.getImageData(c.width*.57,c.height*.57,1,1).data[1]<55;
  },null,{timeout:3000});
  const second=await hud.screenshot();
  expect(second.equals(first)).toBe(false);
  await hud.evaluate(n=>n.remove());
  await page.locator('#ink-overlap').screenshot({path:'test-results/ink-overlap.png'});
  expect(result).toMatchObject({stable:true,meshes:4,cracks:0});
  expect(result.white).toBeGreaterThan(120000);
  expect(result.blended).toBeLessThan(5500);
  expect(errors).toEqual([]);
});

test('experience modes share service controls and keep edited rules across themes', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.toggle());
  await page.getByText('Config Partida', { exact: true }).click();
  await page.getByRole('tab', { name: 'Modos y Muerte' }).click();
  const modes = page.locator('.viper-em-panel');
  await expect(modes.locator('.viper-em-card')).toHaveCount(5);
  await expect(modes.locator("[data-action=customize]").first()).toBeInViewport({ratio: 1});
  const change = modes.getByRole('button', { name: 'Cambiar pantalla de Muerte' });
  await change.click();
  const gallery = page.getByRole('dialog', { name: 'Galería de plantillas de pantalla de muerte' });
  await expect(gallery.locator('[data-template-id="classic"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(change).toBeFocused();
  const actions = modes.getByRole("button", { name: "Acciones del modo" });
  await actions.click();
  await page.keyboard.press("Escape");
  await expect(actions).toBeFocused();
  await actions.click();
  await modes.getByRole('menuitem', { name: 'Duplicar' }).click();
  await modes.getByRole('tab', { name: 'Reglas de partida' }).click();
  const name = modes.getByLabel('Nombre del modo');
  await name.fill('Arena nocturna');
  await name.press('Tab');
  await modes.locator('.viper-em-rule-respawn summary').click();
  const delay = modes.getByRole('combobox', { name: 'Tiempo de reaparición', exact: true });
  await delay.selectOption('custom');
  const slider = modes.getByRole('slider', { name: 'Tiempo de reaparición en segundos' });
  await slider.press('Home');
  await expect(slider).toHaveValue('0');
  await delay.selectOption('inherit');
  await expect(slider).toBeHidden();
  await delay.selectOption('custom');
  await page.evaluate(async () => {
    const path = '/packages/ui-engine/src/core.ts';
    const { systemThemes } = await import(path);
    systemThemes.register({ schemaVersion: 1, id: 'modes-preview', extends: 'vanilla', name: 'Preview',
      version: '1', tokens: { '--vp-panel': '#273541' }, styles: '' });
    systemThemes.activate('modes-preview');
  });
  await expect(modes.locator('.viper-em-topbar')).toHaveCSS('background-color', 'rgb(39, 53, 65)');
  await expect(name).toHaveValue('Arena nocturna');
  await modes.getByRole('tab', { name: 'Pantallas' }).click();
  await modes.getByRole('tab', { name: 'Reglas de partida' }).click();
  await expect(slider).toHaveValue('0');
  await expect(name).toHaveValue('Arena nocturna');
  await page.setViewportSize({ width: 390, height: 850 });
  await expect(page.getByRole("tab", { name: "Modos y Muerte" })).toBeInViewport({ ratio: 1 });
  expect(await modes.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test('screen editors share service controls and preserve drafts across themes', async ({ page }) => {
  await page.route('**/screen-presets*', route => route.fulfill({ json: { screenPresets: [] } }));
  await page.evaluate(() => (window as any).game.constructionMenu.toggle());
  await page.getByText('Config Partida', { exact: true }).click();
  await page.getByRole('tab', { name: 'Modos y Muerte' }).click();
  const customize = page.locator('.viper-em-card [data-action=customize]');
  await customize.first().click();
  const quick = page.locator('.viper-motion-quick-editor-modal');
  await expect(quick.locator('.vp-mq-dialog')).toBeVisible();
  await expect(quick.locator('.vp-btn .vp-icon').first()).toBeVisible();
  await expect(quick.locator('.vp-range').first()).toBeVisible();
  const switchTheme = async (id: string) => page.evaluate(async id => {
    const path = '/packages/ui-engine/src/core.ts';
    const { systemThemes } = await import(path);
    if (id !== 'vanilla') systemThemes.register({ schemaVersion: 1, id, extends: 'vanilla',
      name: 'Preview', version: '1', tokens: { '--vp-panel': '#273541' }, styles: '' });
    systemThemes.activate(id);
  }, id);
  page.on('dialog', dialog => dialog.accept());
  const text = quick.locator('.vp-mq-input').first();
  await text.fill('Fin de ronda');
  await switchTheme('quick-preview');
  await expect(text).toHaveValue('Fin de ronda');
  await expect(text).toBeFocused();
  await page.setViewportSize({ width: 390, height: 850 });
  await expect(text).toBeInViewport();
  expect(await quick.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(quick.locator('.vp-mq-sidebar')).toHaveCSS('background-color', 'rgb(39, 53, 65)');
  await quick.getByRole('button', { name: 'Cerrar personalización' }).click();
  await expect(quick).toHaveCount(0);
  await switchTheme('vanilla');
  await customize.nth(1).click();
  const editor = page.locator('.viper-screen-preset-editor-modal');
  await expect(editor.locator('.vp-spe-root')).toBeVisible();
  await editor.getByRole('button', { name: 'Galería', exact: true }).click();
  await editor.getByRole('button', { name: 'Nueva carga' }).click();
  const name = editor.locator('.vp-sbp-name-input');
  await name.fill('Pantalla del torneo');
  await switchTheme('screens-preview');
  await expect(editor.locator('.vp-spe-topbar')).toHaveCSS('background-color', 'rgb(39, 53, 65)');
  await expect(name).toHaveValue('Pantalla del torneo');
  await expect(name).toBeFocused();
  await page.setViewportSize({ width: 390, height: 850 });
  await expect(name).toBeInViewport();
  expect(await editor.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
});

test('emotes and motion studio use service controls and retain the active workspace', async ({ page }) => {
  await page.evaluate(() => (window as any).game.constructionMenu.toggle());
  await page.getByRole('button', { name: 'Emotes', exact: true }).first().click();
  const emotes = page.locator('#emote-studio');
  await expect(emotes).toBeVisible();
  await expect(emotes.locator('.es-top .vp-btn .vp-icon').first()).toBeVisible();
  await expect(emotes.locator('.es-tabs .vp-tab')).toHaveCount(5);
  await expect(emotes.locator('.es-logo.vp-panel .vp-icon')).toBeVisible();
  await expect(emotes.locator('.es-status .vp-badge')).toBeVisible();
  await expect(emotes.locator('.es-play.vp-btn .vp-icon')).toBeVisible();
  await expect(emotes.locator('.es-legend .vp-btn[aria-pressed=true]')).toHaveCount(1);
  for (const title of ['Al principio', 'En bucle']) {
    const control = emotes.getByTitle(title, { exact: true });
    await expect(control.locator('.vp-icon')).toBeVisible();
    const offset = await control.evaluate(button => {
      const icon = button.querySelector('.vp-icon')!.getBoundingClientRect();
      const box = button.getBoundingClientRect();
      return Math.max(Math.abs(icon.x + icon.width / 2 - box.x - box.width / 2),
        Math.abs(icon.y + icon.height / 2 - box.y - box.height / 2));
    });
    expect(offset).toBeLessThanOrEqual(1);
  }
  const pose = emotes.getByRole('button', { name: 'Pose', exact: true });
  await expect(pose).toHaveClass(/vp-btn--accent/);
  await expect(pose.locator('.vp-icon')).toHaveCSS('color', await pose.evaluate(el => getComputedStyle(el).color));
  if (await emotes.locator('.es-guide.open').count()) await emotes.getByText('Entendido').click();
  const save = emotes.locator('.es-top .vp-btn--primary');
  const ink = await save.evaluate(el => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--vp-ink)';
    el.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  const checkPrimary = async () => {
    await expect(save).toHaveCSS('text-shadow', 'none');
    await expect(save.locator('.vp-icon')).toHaveCSS('color', ink);
    await expect(save.locator('span').last()).toHaveCSS('color', ink);
  };
  await checkPrimary();
  await save.hover();
  await checkPrimary();
  await page.mouse.down();
  await checkPrimary();
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await emotes.getByRole('button', { name: 'Plantillas', exact: true }).click();
  const tab = emotes.locator('.es-tabs .vp-tab[aria-pressed=true]');
  await expect(tab).toHaveText('Plantillas');
  const theme = async (id: string) => page.evaluate(async id => {
    const path = '/packages/ui-engine/src/core.ts';
    const { systemThemes } = await import(path);
    if (id !== 'vanilla') systemThemes.register({ schemaVersion: 1, id, extends: 'vanilla',
      name: 'Studio preview', version: '1', tokens: { '--vp-bg': '#273541', '--vp-panel': '#273541' }, styles: '' });
    systemThemes.activate(id);
  }, id);
  await theme('emotes-test');
  await expect(emotes).toHaveCSS('background-color', 'rgb(39, 53, 65)');
  await expect(tab).toHaveText('Plantillas');
  await emotes.locator('.es-top [title="Cerrar (Esc)"]').click();
  await expect(emotes).toBeHidden();
  await theme('vanilla');
  await page.getByText('Config Partida', { exact: true }).click();
  await page.getByRole('tab', { name: 'Modos y Muerte' }).click();
  await page.locator('.viper-em-card [data-action=customize]').first().click();
  await page.getByRole('button', { name: /Abrir el editor profesional/ }).click();
  const bar = page.locator('#viper-studio-fullscreen-overlay .studio-top-bar');
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'Animar', exact: true }).click();
  await theme('motion-test');
  await expect(bar).toHaveCSS('background-color', 'rgb(39, 53, 65)');
  await expect(bar.locator('.vp-tab[aria-pressed=true]')).toHaveText('Animar');
  await bar.locator('.studio-topbar-more-btn').click();
  await expect(page.locator('.studio-topbar-more-menu .vp-btn').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await bar.locator('[data-action=return-to-quick-editor]').click();
  await expect(page.locator('.viper-motion-quick-editor-modal')).toBeVisible();
});

test('emote wheel exposes the selected style and opens the studio', async ({ page }) => {
  await page.evaluate(() => (window as any).game.emoteWheel.open());
  const wheel = page.locator('#emote-wheel');
  const chip = wheel.locator('.ew-chip').nth(1);
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(wheel.locator('.ew-studio .vp-icon')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 850 });
  await expect(wheel.locator('.ew-ring')).toBeInViewport({ ratio: 1 });
  await wheel.getByRole('button', { name: 'Crear o editar emotes' }).click();
  await expect(wheel).toBeHidden();
  await expect(page.locator('#emote-studio')).toBeVisible();
});
test('day profiles, state camera overrides and signals follow match simulation', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (/shader error|VALIDATE_STATUS|INVALID_FRAMEBUFFER|GL_INVALID_OPERATION/i.test(msg.text())) errors.push(msg.text()); });
  await page.evaluate(() => (window as any).game.constructionMenu.toggle());
  const menu = page.locator('#construction-menu');
  await menu.getByText('Config Entorno', { exact: true }).click();
  const panel = menu.getByRole('region', { name: 'Shaders de cámara' });
  await panel.getByText('Neón nocturno').click();
  await menu.getByRole('button', { name: 'Editar shader de Noche' }).click();
  await panel.getByText('Sin efectos', { exact: true }).click();
  await expect(menu.getByRole('button', { name: 'Editar shader de Noche' })).toContainText('Propio');
  await menu.getByRole('button', { name: 'Señales de Noche' }).click();
  await page.getByPlaceholder('Nombre señal inicio...').fill('noche');
  await page.getByText('Agregar Señal Intermedia').click();
  await page.getByPlaceholder('Nombre señal...', { exact: true }).fill('tres');
  await page.getByPlaceholder('Nombre señal final...').fill('fin-noche');
  await page.getByText('Guardar y Cerrar', { exact: true }).click();
  await menu.getByRole('button', { name: 'Duplicar ciclo · Estándar' }).hover();
  await menu.getByRole('button', { name: 'Duplicar ciclo · Estándar' }).click();
  await menu.getByRole('button', { name: 'Editar shader de Noche' }).click();
  await panel.getByText('Volver a global').click();
  await menu.getByRole('button', { name: 'Ver todos los ciclos' }).click();
  const planner = page.getByRole('dialog', { name: 'Todos los ciclos' });
  await planner.getByLabel('Reproducción de días').selectOption('weighted');
  await planner.getByLabel('Incluir Personalizado').uncheck();
  await planner.getByLabel('Porcentaje de Estándar').fill('3');
  await expect(planner.locator('output').first()).toHaveText('75 %');
  await planner.getByLabel('Reproducción de días').selectOption('ordered');
  await planner.getByLabel('Señal al iniciar Estándar').fill('dia-1');
  await planner.getByLabel('Señal al finalizar Estándar').fill('fin-dia');
  await planner.getByLabel('Señal al iniciar Ciclo de Día 1').fill('dia-2');
  await page.screenshot({ path: info.outputPath('day-planner.png') });
  await planner.getByText('Guardar cambios').click();
  await menu.getByRole('button', { name: 'Estándar', exact: true }).click();
  await menu.locator('.day-editor').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('day-editor.png') });
  await page.evaluate(() => {
    const game = (window as any).game;
    game.constructionMenu.logicSystem.sequenceEditor.showSignalSelector((selected: any) => {
      (window as any).chosenSignal = selected.userData.uuid;
    });
  });
  await page.getByText('Señales Globales', { exact: true }).click();
  await page.getByRole('button', { name: /^tres / }).click();
  expect(await page.evaluate(() => (window as any).chosenSignal)).toBe('tres');
  await menu.getByText('Config Partida', { exact: true }).click();
  await menu.getByLabel('Sincronizar ciclo del entorno').check();
  await menu.getByLabel('Hora inicial').fill('02:30');
  await menu.getByLabel('Hora inicial').blur();
  await page.screenshot({ path: info.outputPath('day-link.png') });
  const result = await page.evaluate(() => {
    const game = (window as any).game;
    const logic = game.constructionMenu.logicSystem;
    const serialized = JSON.parse(JSON.stringify(game.saveMap()));
    game.loadMap(serialized);
    const env = game.environmentConfig;
    const emitted: string[] = [];
    const original = game.emitSignal;
    game.emitSignal = (id: string) => { emitted.push(id); original(id); };
    env.cycleSpeed = 0.25;
    const strengths = [0, 3, 6].map(timeOfDay => {
      game.updateEnvironmentConfig({ timeOfDay });
      game.sceneManager.update();
      return game.sceneManager.activeCameraLayers.find((l: any) => l.effect === "bloom")?.strength ?? 0;
    });
    logic.gameConfig.sequences = [{ type: 'time_wait', duration: 100, signalStart: 'partida' }];
    logic.playConfig();
    const start = env.timeOfDay;
    logic.updateGameLogic(1);
    logic.pauseConfig();
    logic.updateGameLogic(50);
    const paused = env.timeOfDay;
    logic.playConfig();
    logic.updateGameLogic(21);
    const next = [env.activeTimelineProfileId, env.timeOfDay, game.dayCycle.day];
    const signals = emitted.slice();
    const savedHour = game.saveMap().environmentConfig.timeOfDay;
    logic.stopConfig();
    const stopped = [env.timeOfDay, env.activeTimelineProfileId, logic.configRuntime.totalTime, env.enableDayNightCycle];
    logic.playConfig();
    const restarted = env.timeOfDay;
    logic.stopConfig();
    return { start, paused, next, signals, savedHour, stopped, restarted, strengths, global: env.cameraLayers.length,
      first: env.dayNightProfiles[0].timeline[0].cameraLayers, copy: env.dayNightProfiles[2].timeline[0].cameraLayers,
      secondId: env.dayNightProfiles[2].id };
  });
  expect(result).toMatchObject({ start: 2.5, paused: 3.5, next: [result.secondId, 0.5, 1],
    signals: ['dia-1', 'noche', 'partida', 'tres', 'fin-noche', 'fin-dia', 'dia-2', 'noche'],
    strengths: [0, 0.375, 0.75],
    stopped: [2.5, 'estandar', 0, false], savedHour: 2.5, restarted: 2.5, global: 2, first: [] });
  expect(result.copy).toBeUndefined();
  expect(errors).toEqual([]);
});

async function dayTestSocket(page:import('@playwright/test').Page) {
  const { WebSocket, WebSocketServer } = await import('ws');
  const { once } = await import('node:events');
  const { RoomManager } = await import('../../server/managers/RoomManager');
  const { registerHandlers } = await import('../../server/handlers/Handlers');
  const { MessageRouter } = await import('../../server/handlers/MessageRouter');
  const { handleJoinRoom } = await import('../../server/handlers/Joinroom');
  const room = new RoomManager();
  const router = new MessageRouter();
  registerHandlers(router);
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(server, 'listening');
  server.on('connection', (ws: any) => {
    ws.on('message', (data: any) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'joinRoom') handleJoinRoom(ws, msg, room);
      else void router.dispatch({ ws, room, playerId: ws.playerId, roomId: ws.roomId }, msg);
    });
    ws.on('close', () => room.removePlayer(ws.roomId, ws.playerId));
  });
  const url = 'ws://127.0.0.1:' + (server.address() as any).port;
  const errors: string[] = [];
  const connect = async (tab: typeof page) => {
    tab.on('pageerror', err => errors.push(err.message));
    // Let the automatic connection attempt run before installing the test socket.
    await tab.waitForFunction(() => !!(window as any).game.networkManager.serverUrl);
    // The browser fixture intercepts network requests, so bridge its socket to the real WS server.
    await tab.routeWebSocket('**/test-day', socket => {
      const peer = new WebSocket(url);
      const pending: (string | Buffer)[] = [];
      peer.once('open', () => {
        for (const data of pending.splice(0)) peer.send(data);
      });
      socket.onMessage(data => {
        if (peer.readyState === WebSocket.OPEN) peer.send(data);
        else if (peer.readyState === WebSocket.CONNECTING) pending.push(data);
      });
      peer.on('message', data => socket.send(data.toString()));
      socket.onClose(() => peer.close());
    });
    await tab.evaluate(url => {
      const g = (window as any).game;
      g.networkManager.disconnect();
      g.signals = [];
      const emit = g.emitSignal;
      g.emitSignal = (id: string) => { g.signals.push(id); emit(id); };
      g.networkManager.connect(url);
    }, 'ws://127.0.0.1:4178/test-day');
    await tab.waitForFunction(() => (window as any).game.networkManager.supportsRoomDay);
  };
  return {connect,room,errors,close(){
    for (const socket of server.clients) socket.terminate();
    for (const d of room.days.values()) d.dispose();
    server.close();
  }};
}

test('a late multiplayer player renders the shared day and shaders without repeating signals', async ({ page, context }) => {
  const {connect,room,errors,close}=await dayTestSocket(page);
  try {
    await connect(page);
    const viewer = await context.newPage();
    await viewer.routeWebSocket(/:4178\/\?token=/, socket => socket.send(JSON.stringify({ type: 'connected' })));
    await viewer.route('**/api/**', route => route.fulfill({ json: {} }));
    await viewer.route('**/play/E2E', route => route.fulfill({ contentType: 'text/html', body: html.replace("mode: 'editor'", "mode: 'play'") }));
    await viewer.goto('/play/E2E', { waitUntil: 'domcontentloaded' });
    await viewer.waitForFunction(() => !!(window as any).game?.environmentConfig);
    await page.evaluate(() => {
      const g = (window as any).game;
      g.loadMap({ objects: [
        {type:'random_placement_area',uuid:'zone',pos:{x:18,y:2,z:0},rot:{x:0,y:0,z:0},originalScale:{x:10,y:4,z:10},
          logicProperties:{placementSignal:'noche',surface:'floor'}},
        {type:'interaction_button',uuid:'moving-button',pos:{x:18,y:1,z:0},rot:{x:0,y:0,z:0},originalScale:{x:1,y:1,z:1},
          logicProperties:{randomAreaId:'zone'}}
      ], gameConfig: { sequences: [
        {type:'fork', next:'timer1', alternate:'pair'},
        {type:'time_wait', id:'timer1', duration:300, showTimer:true, timerLabel:'Ronda'},
        {type:'fork', id:'pair', next:'timer2', alternate:'timer3'},
        {type:'time_wait', id:'timer2', duration:220, showTimer:true, timerLabel:'Salida'},
        {type:'time_wait', id:'timer3', duration:180, showTimer:true, timerLabel:'Puerta', timerPosition:'bottom-right'}
      ], environmentCycle: { enabled: true, startHour: 23 + 59/60 } },
        environmentConfig: {
          cycleSpeed: 0.025, dayCycleMode: 'ordered', activeTimelineProfileId: 'a',
          cameraLayers: [{ effect: 'bloom', enabled: true, strength: 0.7 }],
          dayNightProfiles: [
            { id: 'a', name: 'Uno', signalStart: 'uno', timeline: [{ id: 'a0', time: 0, signalEnd: 'fin' }] },
            { id: 'b', name: 'Dos', signalStart: 'dos', timeline: [
              { id: 'b0', time: 0, signalStart: 'noche', cameraLayers: [
                { effect: 'chromatic', enabled: true, strength: 0.75, chromatic: { animated: true } },
                { effect: 'glitch', enabled: true, strength: 0.1 }
              ] }, { id: 'b1', time: 12 }
            ] }
          ]
        }
      });
      g.constructionMenu.logicSystem.playConfig();
    });
    await expect.poll(() => page.evaluate(() => (window as any).game.signals)).toEqual(['uno', 'fin', 'dos', 'noche']);
    await connect(viewer);
    await viewer.waitForFunction(() => (window as any).game.dayCycle?.day === 1 && (window as any).game.gameConfig?.environmentCycle);
    await page.evaluate(() => (window as any).game.constructionMenu.logicSystem.pauseConfig());
    const read = async (tab: typeof page) => {
      await tab.waitForFunction(() => !(window as any).game.environmentConfig.enableDayNightCycle);
      return tab.evaluate(() => {
        const g = (window as any).game;
        g.sceneManager.update();
        const shader = g.sceneManager.cameraShaders;
        const glitch = shader.composer.passes.flatMap((p: any) => p.effects || []).find((e: any) => e.name === 'GlitchEffect');
        return {
          glitch: [glitch.uniforms.get('random').value, ...glitch.uniforms.get('seeds').value.toArray()],
          hour: g.environmentConfig.timeOfDay, profile: g.environmentConfig.activeTimelineProfileId, day: g.dayCycle.day,
          clocks: Array.from(document.querySelectorAll('.match-clock'), el=>el.textContent),
          mix: g.sceneManager.activeCameraLayers, elapsed: shader.roomTime, materialTime: shader.composer.passes.at(-1).fullscreenMaterial.time
        };
      });
    };
    const host = await read(page);
    expect(host.profile).toBe('b');
    expect(host.clocks).toHaveLength(3);
    expect(host.day).toBe(1);
    expect(host.mix.some((l: any) => l.effect === 'chromatic' && l.strength > 0)).toBe(true);
    expect(host.materialTime).toBeCloseTo(host.elapsed);
    expect(await read(viewer)).toEqual(host);
    const buttonPose = (tab:typeof page) => tab.evaluate(() => {
      const obj=(window as any).game.sceneManager.scene.children.find((o:any)=>o.userData.uuid==='moving-button')
      return [...obj.position.toArray(),...obj.quaternion.toArray()]
    })
    const moved=await buttonPose(page)
    expect(moved[1]).toBeCloseTo(0)
    expect(await buttonPose(viewer)).toEqual(moved)
    expect(await viewer.evaluate(() => (window as any).game.signals)).toEqual([]);
    await page.evaluate(() => (window as any).game.constructionMenu.logicSystem.stopConfig());
    await viewer.waitForFunction(() => !(window as any).game.dayCycle);
    expect(await viewer.evaluate(() => (window as any).game.environmentConfig.timeOfDay)).toBeCloseTo(23 + 59/60);
    expect((await buttonPose(viewer)).slice(0,3)).toEqual([18,1,0])
    // A flow with the solar cycle disabled still runs on the server.
    await page.evaluate(() => {
      const g = (window as any).game;
      const logic = g.constructionMenu.logicSystem;
      logic.gameConfig.environmentCycle.enabled = false;
      g.sceneManager.scene.children.find((o:any)=>o.userData.uuid==='zone').userData.logicProperties.placementSignal='efecto_pasado'
      logic.gameConfig.sequences = [
        { type: 'wait_signal', listen: 'boton', next: 'save' },
        { id: 'save', next: 'fx', type: 'checkpoint', checkpointMode: 'fixed', point: { x: 6, y: 7, z: 8 } },
        { id: 'fx', next: 'pair', type: 'emit_signal', signalName: 'efecto_pasado' },
        { id: 'timer', type: 'time_wait', duration: 120, showTimer:true, signalStart: 'reloj', next:'race' },
        { id: 'pair', type:'fork', next:'timer', alternate:'door' },
        { id: 'door', type:'condition', conditionMode:'wait', listen:'door', timeout:30, showTimer:true, timerLabel:'Acceso', next:'race' },
        { id:'race', type:'join', joinMode:'any', remaining:'continue', result:'abierto' },
      ];
      logic.playConfig();
    });
    await viewer.waitForFunction(() => !!(window as any).game.roomDay.flow?.threads.length);
    const id = await viewer.evaluate(() => {
      const g = (window as any).game;
      g.networkManager.syncMatch(true);
      return g.networkManager.playerId;
    });
    await expect.poll(() => room.getSocket('E2E', id)?.matchHidden).toBe(true);
    await page.evaluate(() => (window as any).game.emitSignal('boton'));
    await expect.poll(() => page.evaluate(() => (window as any).game.signals.includes('reloj'))).toBeTruthy();
    await viewer.evaluate(() => (window as any).game.networkManager.syncMatch(false));
    await viewer.waitForFunction(() => !(window as any).game.networkManager.awaitingMatch);
    const resumed = await viewer.evaluate(() => {
      const g = (window as any).game;
      return { live:g.roomDay.flow.threads[0].index, signals:g.signals, cp:g.deathManager.currentCheckpoint.toArray() };
    });
    expect(resumed).toEqual({ live:3, signals:[], cp:[6,7,8] });
    expect((await buttonPose(page))[1]).toBeCloseTo(0)
    expect(await buttonPose(viewer)).toEqual(await buttonPose(page))
    await expect(viewer.locator('.match-clock')).toHaveCount(2);
    await expect(viewer.locator('.match-clock span')).toHaveText('Acceso');
    await page.evaluate(()=>(window as any).game.emitSignal('door'));
    await expect(viewer.locator('.match-clock')).toHaveCount(1);
    await expect(page.locator('.match-clock')).toHaveCount(1);
    for (const tab of [page,viewer]) {
      await expect.poll(()=>tab.evaluate(()=> (window as any).game.signals.filter((s:string)=>s==='abierto').length)).toBe(1);
    }
    expect(errors).toEqual([]);
  } finally { close(); }
});

test('open world synchronizes a late player with the current weather, painted map and Moon',async({page,context})=>{
  const {connect,errors,close}=await dayTestSocket(page);
  try {
    await connect(page);
    const viewer = await context.newPage();
    await viewer.routeWebSocket(/:4178\/\?token=/, socket => socket.send(JSON.stringify({ type: 'connected' })));
    await viewer.route('**/api/**', route => route.fulfill({ json: {} }));
    await viewer.route('**/play/E2E', route => route.fulfill({ contentType: 'text/html', body: html.replace("mode: 'editor'", "mode: 'play'") }));
    await viewer.goto('/play/E2E', { waitUntil: 'domcontentloaded' });
    await viewer.waitForFunction(() => !!(window as any).game?.environmentConfig);
    await page.evaluate(()=>{
      const g=(window as any).game;
      g.loadMap({objects:[],gameConfig:{environmentCycle:{enabled:true,startHour:23.98},
        sequences:[{type:'time_wait',duration:300,showTimer:true}]},environmentConfig:{
          celestial:{sun:'anime',moon:'fantasy',phase:64,period:12,rays:false},
          proceduralTerrain:{
            enabled:true,mode:'custom',width:80,depth:80,spawnPlateau:54,spawnHeight:0,waterLevel:-4,resolution:24,seed:554,grassEnabled:false,foliage:false,
            world:{enabled:true,weights:{Desierto:25,'Selva tropical':75},scale:29,warp:71},
            strokes:[{tool:'biome',landscape:'Desierto',x:32,z:32,radius:12,height:0,strength:10}],
            climates:{Desierto:{mode:'sand'},'Selva tropical':{mode:'storm'}}
          },
          cycleSpeed:.05
      }});
      g.constructionMenu.logicSystem.playConfig();
    });
    await page.waitForFunction(()=>(window as any).game.dayCycle?.day===1);
    await connect(viewer);
    await viewer.waitForFunction(()=>(window as any).game.dayCycle?.day===1);
    await page.evaluate(()=>(window as any).game.constructionMenu.logicSystem.pauseConfig());
    const read=async(tab:typeof page)=>{
      await tab.waitForFunction(()=>(window as any).game.roomDay.status==='paused');
      return tab.evaluate(()=>{
        const g=(window as any).game;
        g.updateEnvironmentLighting();
        return {
          world: g.proceduralTerrain.field.regions(32,32)?.map((r:any)=>[r.profile.landscapeName,r.weight]),
          relief: g.proceduralTerrain.field.height(38,32),
          weather: g.proceduralTerrain.weather.current?.mode,
          lunarDirection:g.sceneManager.sunMoonVisual.moon.direction.toArray(),
          styles:g.environmentConfig.celestial,
          time:g.roomDay.weatherSeconds,
          hour:g.environmentConfig.timeOfDay,
          seed:g.proceduralTerrain.settings.seed,
          strokes:g.proceduralTerrain.settings.strokes,
          mix:g.proceduralTerrain.weather.current
        };
      });
    };
    const host=await read(page);
    expect(host.world).toEqual([['Desierto',1]]);
    expect(host.styles).toMatchObject({moon:'fantasy',sun:'anime',rays:false});
    expect(['storm','sand']).toContain(host.weather);
    expect(host.seed).toBe(554);
    expect(host.time).toBeGreaterThan(0);
    expect(await read(viewer)).toEqual(host);
    expect(errors).toEqual([]);
  } finally { close(); }
});

test('visual match graph edits links, drags, undoes, runs two lanes and saves a checkpoint', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.keyboard.press('e');
  const menu = page.locator('#construction-menu');
  await menu.getByText('Config Partida', { exact: true }).click();
  const flow = menu.locator('.match-flow');
  await flow.getByRole('button', { name: /Dos hilos y una meta/ }).click();
  await expect(flow.locator('.mf-node')).toHaveCount(5);
  await expect(flow.locator('path')).toHaveCount(5);
  const listener = flow.locator('.mf-node').filter({ hasText: 'Escuchar' });
  const rect = (await listener.boundingBox())!;
  await page.mouse.move(rect.x + 48, rect.y + 18);
  await page.mouse.down();
  await page.mouse.move(rect.x + 65, rect.y + 27, { steps: 5 });
  await page.mouse.up();
  expect((await listener.boundingBox())!.x).toBeGreaterThan(rect.x + 10);
  await flow.getByLabel('Señal o identificador').fill('pulsar');
  await flow.getByLabel('Señal o identificador').press('Tab');
  await flow.getByRole('button', {name:'Duplicar'}).click();
  await expect(flow.locator('.mf-node')).toHaveCount(6);
  await flow.getByRole('button', {name:'Deshacer'}).click();
  await expect(flow.locator('.mf-node')).toHaveCount(5);
  await flow.getByRole('button', {name:'Conectar Hilo B de 1'}).click();
  await listener.locator('b').click();
  await page.screenshot({path:info.outputPath('flow.png')});
  const config = await page.evaluate(() => {
    const g = (window as any).game;
    const data = JSON.parse(JSON.stringify(g.saveMap()));
    g.loadMap(data);
    g.signals = [];
    const original = g.emitSignal;
    g.emitSignal = (id: string) => { g.signals.push(id); original(id); };
    return data.gameConfig.sequences;
  });
  expect(config[0].alternate).toBe(config[2].id);
  expect(config[2].listen).toBe('pulsar');
  await menu.getByTitle('Iniciar Simulación', {exact:true}).click();
  await expect(flow.locator('[data-running=true]')).toHaveCount(2);
  await flow.getByRole('button',{name:'Pausar hilo 1'}).click();
  await expect(flow.getByRole('button',{name:'Pausar hilo 2'})).toBeVisible();
  await flow.getByRole('button',{name:'Reanudar hilo 1'}).click();
  await page.screenshot({path:info.outputPath('parallel.png')});
  const result = await page.evaluate(() => {
    const g = (window as any).game;
    const logic = g.constructionMenu.logicSystem;
    g.emitSignal('pulsar');
    logic.updateGameLogic(16);
    return { signals:g.signals, status:g.roomDay.status, cp:g.deathManager.currentCheckpoint?.toArray() };
  });
  expect(result.signals.filter((s: string) => s === 'meta_guardada')).toHaveLength(1);
  expect(result.status).toBe('finished');
  expect(result.cp).toHaveLength(3);
  await menu.getByTitle('Detener / Reiniciar').click();
  await expect(flow.getByRole('button', {name:'Ver ejemplos'})).toBeEnabled();
  expect(errors).toEqual([]);
});

test('visual match graph traces only the connected branch including instant signals and clears on stop', async ({page},info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.keyboard.press('e');
  const menu = page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  const flow = menu.locator('.match-flow');
  await page.evaluate(() => {
    const g = (window as any).game;
    const logic = g.constructionMenu.logicSystem;
    logic.gameConfig.sequences = [
      {type:'time_wait',duration:2,id:'start',next:'end',x:0,y:0},
      {type:'condition',listen:'boton',id:'decision',next:'yes',alternate:'no',x:260,y:0},
      {type:'emit_signal',signalName:'cerrar',id:'no',next:'end',x:540,y:155},
      {type:'emit_signal',signalName:'abrir',id:'yes',next:'end',x:540,y:0},
      {type:'end_game',id:'end',x:260,y:260}
    ];
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
  });
  await expect(flow.locator('[data-offline=true]')).toHaveCount(3);
  const play = menu.getByTitle('Iniciar Simulación',{exact:true});
  const stop = menu.getByTitle('Detener / Reiniciar');
  await play.click();
  await expect(flow.locator('[data-running=true]')).toHaveAttribute('data-id','start');
  await page.evaluate(()=> (window as any).game.constructionMenu.logicSystem.updateGameLogic(2));
  await expect(flow.locator('.mf-trace button')).toHaveCount(2);
  await expect(flow.locator('path[data-taken=true]')).toHaveCount(1);
  await expect(flow.locator('[data-visited=true]')).toHaveCount(2);
  await expect(flow.locator('.mf-trace')).not.toContainText('Condición');
  await stop.click();
  await expect(flow.locator('[data-visited=true]')).toHaveCount(0);
  await flow.locator('[data-id=start] b').click();
  await flow.getByLabel('Seguir', {exact:true}).selectOption('decision');
  await play.click();
  await page.evaluate(()=> (window as any).game.constructionMenu.logicSystem.updateGameLogic(2));
  await expect(flow.locator('.mf-trace')).toContainText('No → 03');
  await expect(flow.locator('.mf-trace')).toContainText('cerrar');
  await expect(flow.locator('.mf-trace')).not.toContainText('abrir');
  await expect(flow.locator('path[data-taken=true]')).toHaveCount(3);
  await page.screenshot({path:info.outputPath('recorrido.png')});
  await menu.getByTitle('Ver paso anterior del recorrido').click();
  await expect(flow.locator('.mf-trace .on')).toContainText('Fin de partida');
  await flow.locator('.mf-trace button').filter({hasText:'cerrar'}).click();
  await expect(flow.locator('[data-selected=true]')).toHaveAttribute('data-id','no');
  await expect(flow.locator('.mf-trace button')).toHaveCount(4);
  await stop.click();
  await play.click();
  await page.evaluate(()=> {
    const g = (window as any).game;
    g.emitSignal('boton');
    g.constructionMenu.logicSystem.updateGameLogic(2);
  });
  await expect(flow.locator('.mf-trace')).toContainText('Sí → 04');
  await expect(flow.locator('.mf-trace')).toContainText('abrir');
  await expect(flow.locator('.mf-trace')).not.toContainText('cerrar');
  expect(errors).toEqual([]);
});

test('parallel countdowns keep independent deadlines, stack in one slot and clear on stop', async ({page},info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForFunction(()=> (window as any).game.roomDay.waiting === false);
  const timers = page.locator('#game-timer-display .match-clock');
  const read = await page.evaluate(() => {
    const g = (window as any).game;
    const logic = g.constructionMenu.logicSystem;
    logic.gameConfig.sequences = [
      {type:'fork',next:'a',alternate:'fork2'},
      {id:'a',type:'time_wait',duration:65,showTimer:true,timerLabel:'Ronda'},
      {id:'fork2',type:'fork',next:'b',alternate:'c'},
      {id:'b',type:'time_wait',duration:35,showTimer:true,timerLabel:'Puerta',timerStyle:'style3'},
      {id:'c',type:'wait_signal',listen:'boton',timeout:18,showTimer:true,timerLabel:'Activación',timerPosition:'top-right',timerStyle:'style2'},
    ];
    const clocks = () => Array.from(document.querySelectorAll('.match-clock strong'), el=>el.textContent);
    logic.playConfig();
    logic.updateGameLogic(0.2);
    const started = clocks();
    g.roomDay.control('hold',true,1);
    logic.updateGameLogic(5.2);
    const held = clocks();
    g.roomDay.control('release',true,1);
    logic.updateGameLogic(5);
    logic.pauseConfig();
    logic.updateGameLogic(90);
    return {started,held,paused:clocks()};
  });
  expect(read).toEqual({started:['01:05','00:35','00:18'],held:['01:05','00:30','00:13'],paused:['01:00','00:25','00:08']});
  await expect(timers).toHaveCount(3);
  await expect(page.locator('[data-position="top-center"] .match-clock')).toHaveCount(2);
  await expect(page.locator('[data-position="top-right"] .match-clock')).toContainText('Activación');
  const checkLayout = async () => {
    const [a,b,c] = await timers.evaluateAll(cards=>cards.map(card=>card.getBoundingClientRect().toJSON()));
    expect(a.bottom).toBeLessThan(b.top);
    expect(a.right).toBeLessThan(c.left);
    expect(b.right).toBeLessThan(c.left);
    expect(c.left).toBeGreaterThan(page.viewportSize()!.width * 0.65);
    expect(await timers.evaluateAll(cards=>cards.every(el=>el.scrollWidth <= el.clientWidth+1))).toBeTruthy();
  };
  await checkLayout();
  await page.screenshot({path:info.outputPath('contadores.png')});
  await page.setViewportSize({width:390,height:844});
  await checkLayout();
  await page.setViewportSize({width:1280,height:800});
  const result = await page.evaluate(() => {
    const g = (window as any).game;
    const logic = g.constructionMenu.logicSystem;
    logic.playConfig();
    g.emitSignal('boton');
    const afterSignal = document.querySelectorAll('.match-clock').length;
    logic.updateGameLogic(26);
    const last = document.querySelector('.match-clock')?.textContent;
    logic.stopConfig();
    return {afterSignal,last};
  });
  expect(result).toEqual({afterSignal:2,last:'Ronda00:34'});
  await expect(timers).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Escuchar exposes a visible optional timer or waits indefinitely and persists the chosen position', async ({page},info) => {
  const errors: string[] = [];
  page.on('pageerror', e=>errors.push(e.message));
  await page.keyboard.press('e');
  const menu = page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  const flow = menu.locator('.match-flow');
  await flow.getByRole('button',{name:/Puerta con límite/}).click();
  const visible = flow.getByLabel('Mostrar contador de espera');
  const unlimited = flow.getByLabel('Esperar sin límite de tiempo');
  const limit = flow.getByLabel('Tiempo límite en segundos');
  await expect(visible).not.toBeChecked();
  await limit.fill('42');
  await limit.press('Tab');
  await visible.check();
  await flow.getByLabel('Etiqueta del contador').fill('Acceso');
  await flow.getByLabel('Etiqueta del contador').press('Tab');
  await flow.getByRole('button',{name:/Posición ·/}).click();
  await page.getByRole('button',{name:'Abajo izquierda'}).click();
  await page.screenshot({path:info.outputPath('escuchar.png')});
  await unlimited.check();
  await expect(limit).toHaveCount(0);
  await expect(visible).toHaveCount(0);
  await expect(flow.getByRole('button',{name:/Conectar Sin señal/})).toHaveCount(1);
  await unlimited.uncheck();
  await expect(limit).toHaveValue('42');
  await expect(visible).toBeChecked();
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
    g.signals=[];
    const emit=g.emitSignal;
    g.emitSignal=(id:string)=>{g.signals.push(id);emit(id)};
  });
  const play = menu.getByTitle('Iniciar Simulación',{exact:true});
  const stop = menu.getByTitle('Detener / Reiniciar');
  await play.click();
  await expect(page.locator('[data-position=bottom-left] .match-clock')).toContainText('Acceso');
  await page.evaluate(()=> (window as any).game.constructionMenu.logicSystem.updateGameLogic(45));
  await expect(page.locator('.match-clock')).toHaveCount(0);
  expect(await page.evaluate(()=> (window as any).game.signals)).toEqual(['tiempo_agotado']);
  await stop.click();
  await flow.locator('.mf-node').filter({hasText:'Escuchar'}).locator('b').click();
  await unlimited.check();
  await play.click();
  const result = await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.logicSystem.updateGameLogic(7200);
    const waiting=g.roomDay.status;
    const count=document.querySelectorAll('.match-clock').length;
    g.roomDay.input('boton');
    return {waiting,count,signals:g.signals,status:g.roomDay.status};
  });
  expect(result).toEqual({waiting:'playing',count:0,signals:['tiempo_agotado','boton','abrir_puerta'],status:'finished'});
  expect(errors).toEqual([]);
});

test('join editor saves quorum, keeps late lanes and releases its output only once', async ({page},info) => {
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  const flow=menu.locator('.match-flow');
  await flow.getByRole('button',{name:/Dos de tres/}).click();
  await flow.locator('.mf-node b').getByText('Unir',{exact:true}).click();
  const mode=flow.getByLabel('Continuar cuando lleguen');
  await mode.selectOption('any');
  await flow.getByLabel('Hilos restantes').selectOption('cancel');
  await mode.selectOption('count');
  await flow.getByLabel('Cantidad de hilos').fill('2');
  await flow.getByLabel('Cantidad de hilos').press('Tab');
  await flow.getByLabel('Hilos restantes').selectOption('continue');
  await flow.getByLabel('Señal al unir').fill('meta');
  await flow.getByLabel('Señal al unir').press('Tab');
  await page.screenshot({path:info.outputPath('unir.png')});
  const data=await page.evaluate(()=>{
    const g=(window as any).game, logic=g.constructionMenu.logicSystem;
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
    logic.playConfig();
    logic.updateGameLogic(4.3);
    const progress=document.querySelector('.mf-running')?.textContent;
    logic.updateGameLogic(4);
    const clocks=document.querySelectorAll('.match-clock').length;
    logic.updateGameLogic(5);
    return {progress,clocks,pulses:g.roomDay.flow.heard.map(([id,n]:any)=>[id,n]),status:g.roomDay.status};
  });
  expect(data.progress).toContain('1/2 en Unir');
  expect(data.clocks).toBe(1);
  expect(data.pulses).toEqual([['meta',1],['abrir_puerta',1]]);
  expect(data.status).toBe('finished');
});

test('condition editor selects grouped signals, waits with a countdown or inspects history', async ({ page },info)=>{
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  const flow=menu.locator('.match-flow');
  await page.evaluate(()=>{
    const g=(window as any).game, scene=g.sceneManager.scene;
    for (const [mapObjectType,uuid,name] of [['interaction_button','press','Abrir compuerta'],['interactive_collision','zone','Zona azul']]) {
      const obj=new scene.constructor();
      obj.userData={mapObjectType,uuid,logicProperties:{name}};
      scene.add(obj);
    }
    const logic=g.constructionMenu.logicSystem;
    logic.gameConfig.sequences=[
      {id:'c',type:'condition',x:0,y:40,next:'yes',alternate:'no'},
      {id:'yes',type:'emit_signal',x:270,y:0,signalName:'aceptada'},
      {id:'no',type:'emit_signal',x:270,y:150,signalName:'vencida'}
    ];
    logic.configPanel.render();
  });
  await flow.locator('.mf-node b').getByText('Condición',{exact:true}).click();
  const mode=flow.getByLabel('Al llegar al bloque');
  await expect(mode).toHaveValue('check');
  await mode.selectOption('wait');
  await flow.getByRole('button',{name:'Fuente de la señal'}).click();
  const picker=flow.locator('.mf-sources');
  for (const group of ['Botones','Colisiones','Señales globales','Jugador','Entorno','Circuitos']) await expect(picker).toContainText(group);
  await picker.locator('summary').filter({hasText:'Colisiones'}).click();
  await page.screenshot({path:info.outputPath('fuentes.png')});
  await picker.getByRole('button',{name:/Zona azul · Salida/}).click();
  const id = flow.getByLabel('Señal o identificador');
  await expect(id).toHaveValue('zone:exit');
  await id.click();
  await id.fill('compuerta');
  await picker.getByRole('button',{name:/Abrir compuerta/}).click();
  await expect(id).toHaveValue('press');
  await flow.getByLabel('Aceptar si ya ocurrió').check();
  await expect(flow.getByRole('button',{name:'Conectar No de 1'})).toHaveCount(1);
  await flow.getByLabel('Esperar sin límite de tiempo').uncheck();
  await flow.getByLabel('Mostrar contador de espera').check();
  await expect(flow.getByRole('button',{name:'Conectar No de 1'})).toHaveCount(1);
  const output=await page.evaluate(()=>{
    const g=(window as any).game, logic=g.constructionMenu.logicSystem;
    logic.playConfig();
    logic.updateGameLogic(3.1);
    const text=document.querySelector('.match-clock strong')?.textContent;
    g.roomDay.input('press');
    return {text,heard:g.roomDay.flow.heard.map(([id]:any)=>id),status:g.roomDay.status};
  });
  expect(output).toEqual({text:'00:07',heard:['press','aceptada'],status:'finished'});
  await expect(page.locator('.match-clock')).toHaveCount(0);
});

test('unlimited condition keeps the No wire after reload and zero takes it immediately', async ({page},info)=>{
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  const flow=menu.locator('.match-flow');
  await page.evaluate(()=>{
    const logic=(window as any).game.constructionMenu.logicSystem;
    logic.gameConfig.sequences=[
      {id:'cond',type:'condition',conditionMode:'wait',timeout:6,listen:'switch',x:0,y:50,next:'yes',alternate:'no'},
      {id:'yes',type:'emit_signal',signalName:'ok',x:260,y:0},
      {id:'no',type:'emit_signal',signalName:'missing',x:260,y:155}
    ];
    logic.configPanel.render();
  });
  const condition=flow.locator('[data-id=cond] b');
  const unlimited=flow.getByLabel('Esperar sin límite de tiempo');
  const limit=flow.getByLabel('Tiempo límite en segundos');
  const port=flow.getByRole('button',{name:'Conectar No de 1'});
  await condition.click();
  await unlimited.check();
  await expect(port).toHaveText('No → 3');
  await expect(flow.locator('path[data-edge="0:1"]')).toHaveCount(1);
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
  });
  await condition.click();
  await expect(unlimited).toBeChecked();
  await expect(port).toHaveText('No → 3');
  await page.screenshot({path:info.outputPath('condicion.png')});
  await unlimited.uncheck();
  await expect(limit).toHaveValue('6');
  await limit.fill('0');
  await limit.press('Tab');
  await expect(flow.getByLabel('Al llegar al bloque')).toHaveValue('check');
  await expect(unlimited).not.toBeChecked();
  await expect(flow.getByLabel('Mostrar contador de espera')).toHaveCount(0);
  await expect(port).toHaveText('No → 3');
  await page.waitForFunction(()=>!(window as any).game.roomDay.waiting);
  expect(await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.logicSystem.playConfig();
    g.constructionMenu.logicSystem.updateGameLogic(1/60);
    return [g.roomDay.status,g.roomDay.flow.heard.map(([id]:any)=>id)];
  })).toEqual(['finished',['missing']]);
});

test('signal trap uses the same wait controls and releases on a fresh activation', async ({page},info)=>{
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  const flow=menu.locator('.match-flow');
  await page.evaluate(()=>{
    const logic=(window as any).game.constructionMenu.logicSystem;
    logic.gameConfig.sequences=[{id:'rescue',type:'logic_trap',x:0,y:0,target:'inactive',listen:'safe',result:'survived'}];
    logic.configPanel.render();
  });
  await flow.locator('[data-id=rescue] b').click();
  const limit=flow.getByLabel('Tiempo límite en segundos');
  await expect(limit).toHaveValue('0');
  await limit.fill('5');
  await limit.press('Tab');
  await expect(flow.getByLabel('Al llegar al bloque')).toHaveValue('wait');
  await expect(flow.getByLabel('Aceptar si ya ocurrió')).not.toBeChecked();
  await flow.getByLabel('Mostrar contador de espera').check();
  await page.screenshot({path:info.outputPath('trampa.png')});
  await page.waitForFunction(()=>!(window as any).game.roomDay.waiting);
  expect(await page.evaluate(()=>{
    const g=(window as any).game,logic=g.constructionMenu.logicSystem;
    logic.playConfig();
    logic.updateGameLogic(1);
    const time=document.querySelector('.match-clock strong')?.textContent;
    g.roomDay.input('safe');
    return [time,g.roomDay.status,g.roomDay.flow.eliminated,g.roomDay.flow.heard.map(([id]:any)=>id)];
  })).toEqual(['00:04','finished',[],['safe','survived']]);
});

test('random positioning area selects only opted-in objects and follows an Emitir signal, physics and reset',async({page},info)=>{
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.keyboard.press('e')
  await page.evaluate(()=>(window as any).game.constructionMenu.switchTab('logic'))
  await expect(page.getByText('Área de posicionamiento aleatorio',{exact:true}).first()).toBeVisible()
  await page.keyboard.press('e')
  await page.keyboard.press('h')
  await page.evaluate(()=>{
    const g=(window as any).game
    const add=(uuid:string,type:string,x:number,y:number,z:number,sx:number,sy:number,sz:number)=>
      g._loadSingleMapObject({uuid,type,color:0x30e2bc,originalScale:{x:sx,y:sy,z:sz},pos:{x,y,z},rot:{x:0,y:0,z:0}})
    add('zone','random_placement_area',0,13,0,12,6,12)
    add('wall','wall',0,13,0,.5,6,12)
    add('button','interaction_button',2,11,2,1,1,1)
    add('ramp','ramp',3,11,0,1,1,2)
    add('static','wall',-3,11,0,1,1,1)
    add('outside','wall',12,11,0,1,1,1)
    g.constructionMenu.logicSystem.gameConfig.sequences=[
      {type:'emit_signal',id:'fire',signalName:'recolocar',next:'hold'},
      {type:'time_wait',id:'hold',duration:60}
    ]
    g.showTestObject=(id:string)=>g.objectInspector.show(g.sceneManager.scene.children.find((o:any)=>o.userData.uuid===id))
    g.showTestObject('outside')
  })
  await page.getByTitle('Propiedades (Inspector del objeto)').click()
  const opt=page.getByLabel('Mover aleatoriamente en el área')
  await expect(opt).toHaveCount(0)
  for (const id of ['button','ramp']) {
    await page.evaluate(id=>(window as any).game.showTestObject(id),id)
    await expect(opt).not.toBeChecked()
    await opt.check()
  }
  await page.evaluate(()=>(window as any).game.showTestObject('zone'))
  const panel=page.locator('.random-area:visible')
  await expect(panel).toContainText('2 vinculados')
  await panel.getByLabel('Superficies permitidas').selectOption('wall')
  await panel.getByRole('button',{name:'Fuente de la señal'}).click()
  await panel.locator('summary').filter({hasText:'Señales globales'}).click()
  await panel.getByRole('button',{name:/recolocar/}).click()
  await expect(panel.getByLabel('Señal o identificador')).toHaveValue('recolocar')
  await panel.getByLabel('Radio de aparición (m)').fill('4')
  await panel.getByLabel('Radio de aparición (m)').press('Tab')
  await panel.evaluate(el=>el.scrollIntoView({block:'center'}))
  await page.screenshot({path:info.outputPath('area.png')})
  await page.waitForFunction(()=>!(window as any).game.roomDay.waiting)
  const data=await page.evaluate(()=>{
    const g=(window as any).game, logic=g.constructionMenu.logicSystem
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())))
    const find=(id:string)=>g.sceneManager.scene.children.find((o:any)=>o.userData.uuid===id)
    const b=find('button'), zone=find('zone'), body=b.userData.rigidBody
    logic.playConfig()
    logic.updateGameLogic(.1)
    const normal=b.position.clone().set(0,1,0).applyQuaternion(b.quaternion)
    const result={button:b.position.toArray(),normal:normal.toArray(),physics:body.translation(),sensor:zone.userData.rigidBody.collider(0).isSensor(),
      hidden:!zone.visible,static:find('static').position.toArray(),ramp:find('ramp').position.toArray(),
      saved:g.saveMap().objects.find((o:any)=>o.uuid==='button').pos,reset:[] as number[],visible:false}
    logic.stopConfig()
    result.reset=b.position.toArray()
    result.visible=zone.visible
    return result
  })
  expect(data.sensor).toBe(true)
  expect(data.hidden).toBe(true)
  expect(Math.abs(data.button[0])).toBeCloseTo(.25)
  expect(data.normal[0]).toBeCloseTo(Math.sign(data.button[0]))
  expect(Math.hypot(data.button[0],data.button[2])).toBeLessThanOrEqual(4.001)
  for(const [i,axis] of ['x','y','z'].entries()) expect(data.physics[axis]).toBeCloseTo(data.button[i])
  expect(data.static).toEqual([-3,11,0])
  expect(data.ramp).not.toEqual([3,11,0])
  expect(data.saved).toEqual({x:2,y:11,z:2})
  expect(data.reset).toEqual([2,11,2])
  expect(data.visible).toBe(true)
  expect(errors).toEqual([])
})

test('right click through a random positioning area opens the enclosed object inspector',async({page})=>{
  await page.keyboard.press('h')
  await page.evaluate(()=>{
    const g=(window as any).game,cam=g.sceneManager.camera
    g.inventoryManager.selectSlot(8)
    const pos=cam.position.clone().addScaledVector(cam.getWorldDirection(cam.position.clone()),2)
    for (const [uuid,type,size] of [['volume','random_placement_area',2.5],['inner','wall',.8]]) {
      g._loadSingleMapObject({uuid,type,originalScale:{x:size,y:size,z:size},pos,rot:{x:0,y:0,z:0}})
    }
    g.sceneManager.scene.updateMatrixWorld(true)
  })
  await page.mouse.click(640,400,{button:'right'})
  await expect(page.getByLabel('Mover aleatoriamente en el área')).toBeVisible()
  await page.getByLabel('Mover aleatoriamente en el área').check()
  expect(await page.evaluate(()=>(window as any).game.objectInspector.selectedObject.userData.logicProperties.randomAreaId)).toBe('volume')
})

test('placing an area from inventory and triggering a button repeatedly works without match blocks',async({page})=>{
  await page.waitForFunction(()=>!(window as any).game.roomDay.waiting)
  const result=await page.evaluate(()=>{
    const g=(window as any).game, menu=g.constructionMenu, logic=menu.logicSystem
    const areaItem=menu.logicItems.find((o:any)=>o.type==='random_placement_area')
    areaItem.logicProperties.placementSignal='press'
    const get=g.inventoryManager.getCurrentItem
    g.inventoryManager.getCurrentItem=()=>areaItem
    g.placementManager.update(areaItem,0,g.character.getPosition())
    Object.assign(g.placementManager.currentCollisionSize,{x:10,y:5,z:10,shapeType:'box'})
    g.placementManager.lastValidPosition=g.character.getPosition().set(18,0,0)
    g.useCurrentItem(false)
    g.inventoryManager.getCurrentItem=get
    const scene=g.sceneManager.scene
    const area=scene.children.find((o:any)=>o.userData.mapObjectType==='random_placement_area')
    const add=(uuid:string,type:string,x:number,props:any,invisible=false)=>{
      g._loadSingleMapObject({uuid,type,color:0xff8855,originalScale:{x:1,y:1,z:1},pos:{x,y:2,z:0},
        rot:{x:0,y:0,z:0},logicProperties:props,invisible})
      return scene.children.find((o:any)=>o.userData.uuid===uuid)
    }
    const button=add('press','interaction_button',5,{})
    const box=add('box','wall',18,{randomAreaId:area.userData.uuid},true)
    logic.gameConfig.sequences=[]
    logic.playConfig()
    g.emitSignal('irrelevant')
    const before=box.position.toArray()
    g.triggerButton(button)
    const first=box.position.toArray()
    const visible=box.visible
    g.triggerButton(button)
    const second=box.position.toArray()
    logic.stopConfig()
    return {before,first,second,visible,reset:box.position.toArray(),hidden:!box.visible}
  })
  expect(result.before).toEqual([18,2,0])
  expect(result.first[1]).toBeCloseTo(.5)
  expect(result.second[1]).toBeCloseTo(.5)
  expect(result.first).not.toEqual(result.second)
  expect(result.visible).toBe(true)
  expect(result.reset).toEqual(result.before)
  expect(result.hidden).toBe(true)
})

test('play starts persist alongside a clock and allow independent victory rules', async ({page},info)=>{
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Jugador',{exact:true}).click();
  await menu.getByText('Test Aplicar',{exact:true}).click();
  const team=menu.getByLabel(/Equipo de /).first();
  await team.fill('Norte');
  await team.press('Tab');
  await menu.getByText('Config Partida',{exact:true}).click();
  const flow=menu.locator('.match-flow');
  await page.evaluate(()=>{
    const logic=(window as any).game.constructionMenu.logicSystem;
    logic.gameConfig.sequences=[
      {id:'clock',type:'time_wait',duration:1,signalEnd:'tick',next:'loop',x:0,y:0},
      {id:'loop',type:'loop_game',loopMode:'forever',delay:.05,alternate:'clock',x:260,y:0},
      {id:'win',type:'condition',x:0,y:190,next:'end'},
      {id:'end',type:'end_game',x:260,y:190}
    ];
    logic.configPanel.render();
  });
  const win=flow.locator('[data-id=win] b');
  await win.click();
  await flow.getByRole('button',{name:'Iniciar Play aquí +',exact:true}).click();
  await expect(flow.locator('.mf-entry')).toHaveCount(2);
  await flow.getByLabel('Comprobar',{exact:true}).selectOption('players');
  await flow.getByRole('button',{name:'Vigilar sin límite'}).click();
  await expect(flow.getByLabel('Esperar sin límite de tiempo')).toBeChecked();
  await flow.getByRole('button',{name:'Último equipo vivo'}).click();
  await expect(flow.getByLabel('Contar',{exact:true})).toHaveValue('aliveTeams');
  await flow.getByLabel('Agrupar por').selectOption('role');
  await flow.getByLabel('Comparación').selectOption('!=');
  await expect(flow.locator('[data-id=win]')).toContainText('≠ 1');
  await flow.getByLabel('Agrupar por').selectOption('team');
  await flow.getByRole('button',{name:'Último equipo vivo'}).click();
  await expect(flow.getByLabel('Equipos vivos para activar')).toHaveValue('2');
  await flow.getByLabel('Agrupar por').scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath('inicios.png')});
  const saved=await page.evaluate(()=>{
    const g=(window as any).game;
    const data=JSON.parse(JSON.stringify(g.saveMap()));
    g.loadMap(data);
    return {rule:data.gameConfig.sequences[2],teams:g.playerConfigManager.assignments.playerTeams};
  });
  expect(saved.rule).toMatchObject({playStart:true,metric:'aliveTeams',compare:'==',count:1,minContenders:2,conditionMode:'wait'});
  expect(Object.values(saved.teams)).toContain('Norte');
  await page.waitForFunction(()=>!(window as any).game.roomDay.waiting);
  await menu.getByTitle('Iniciar Simulación',{exact:true}).click();
  await expect(flow.locator('.mf-running')).toContainText('1 ahora');
  await expect(flow.locator('.mf-running')).toContainText('esperando 2');
  await expect.poll(()=>page.evaluate(()=>(window as any).game.roomDay.flow.heard.find(([s]:string[])=>s==='tick')?.[1]??0)).toBeGreaterThanOrEqual(2);
  await expect(flow.locator('.mf-lane')).toHaveCount(2);
  await menu.getByTitle('Detener / Reiniciar').click();
  await win.click();
  await flow.getByRole('button',{name:'Quitar inicio adicional'}).click();
  await expect(flow.locator('.mf-extra')).toHaveCount(0);
  await flow.getByRole('button',{name:'Iniciar Play aquí',exact:true}).click();
  await expect(flow.locator('[data-id=win] .mf-entry')).toContainText('INICIO');
});

test('play starts can detach the fork from a watcher while keeping its own return path',async({page})=>{
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  const flow=menu.locator('.match-flow');
  await page.evaluate(()=>{
    const logic=(window as any).game.constructionMenu.logicSystem;
    logic.gameConfig.sequences=[
      {id:'fork',type:'fork',next:'clock',alternate:'win',x:0,y:80},
      {id:'clock',type:'time_wait',duration:5,next:'fork',x:260,y:0},
      {id:'win',type:'condition',next:'end',alternate:'repeat',x:260,y:180},
      {id:'end',type:'end_game',x:520,y:80},
      {id:'repeat',type:'time_wait',duration:1,next:'win',x:520,y:250}
    ];
    logic.configPanel.render();
  });
  await flow.locator('[data-id=win] b').click();
  await flow.getByRole('button',{name:'Iniciar Play aquí +',exact:true}).click();
  await flow.getByRole('button',{name:'Separar entradas externas'}).click();
  await expect(flow.locator('path[data-edge="0:1"]')).toHaveCount(0);
  await expect(flow.locator('path[data-edge="4:0"]')).toHaveCount(1);
  await flow.getByRole('button',{name:'Deshacer'}).click();
  await expect(flow.locator('path[data-edge="0:1"]')).toHaveCount(1);
});

test('victory preset runs the clock and watches for a survivor from separate starts',async({page})=>{
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  const flow=menu.locator('.match-flow');
  await flow.getByRole('button',{name:/Reloj y último jugador/}).click();
  await expect(flow.locator('.mf-extra')).toHaveCount(1);
  await expect(flow.locator('.mf-node')).toHaveCount(4);
  await expect(flow.locator('[data-offline=true]')).toHaveCount(0);
  await flow.locator('.mf-extra').locator('..').locator('b').click();
  await expect(flow.getByLabel('Jugadores vivos para activar')).toHaveValue('2');
  await menu.getByTitle('Iniciar Simulación',{exact:true}).click();
  await expect(flow.locator('[data-running=true]')).toHaveCount(2);
  await expect(flow.locator('.mf-running')).toContainText('esperando 2');
  await flow.getByRole('button',{name:'Terminar hilo 1'}).click();
  await expect(flow.locator('[data-running=true]')).toHaveCount(1);
  await expect(flow.locator('[data-running=true]')).toContainText('Condición');
  await menu.getByTitle('Detener / Reiniciar').click();
});

test('lobby spaces save both scenes, independent flows, role bases and server preview',async({page},info)=>{
  await page.waitForFunction(()=>(window as any).game.interaction.state==='gameplay');
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  await menu.getByText('Ajustes de Servidor',{exact:true}).click();
  const ui=menu.locator('.room-settings');
  await ui.getByRole('button',{name:'2 vs 2'}).click();
  await expect(ui.locator('tbody tr, table tr')).toHaveCount(5);
  await expect(ui.locator('td:nth-child(2)')).toHaveText(['Azul','Ámbar','Azul','Ámbar']);
  await expect(ui.locator('td:nth-child(3)')).toHaveText(['Azul','Ámbar','Azul','Ámbar']);
  await ui.getByLabel('Esperar al aforo completo').uncheck();
  await ui.getByLabel('Mínimo para empezar').fill('3');
  await ui.getByLabel('Mínimo para empezar').press('Tab');
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.logicSystem.gameConfig.sequences=[{id:'game',type:'emit_signal',signalName:'game'}];
    g.environmentConfig.mapSizeX=144;
  });
  await ui.getByRole('button',{name:/Crear lobby/}).click();
  await expect(ui.getByRole('button',{name:/Volver al mapa principal/})).toBeVisible();
  expect(await page.evaluate(()=>(window as any).game.saveMap().lobby.objects)).toHaveLength(0);
  await ui.getByRole('button',{name:'+ Spawn'}).click();
  await ui.locator('summary').first().click();
  await ui.getByLabel('Rol al aparecer').selectOption({label:'Azul'});
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.logicSystem.gameConfig.sequences=[{id:'lobby',type:'emit_signal',signalName:'wait'}];
    g.environmentConfig.mapSizeX=38;
  });
  const save=()=>page.evaluate(()=>JSON.parse(JSON.stringify((window as any).game.saveMap())));
  const saved=await save();
  expect(saved.objects).toHaveLength(2);
  expect(saved.gameConfig.serverSettings.minPlayers).toBe(3);
  expect(saved.gameConfig.sequences[0].id).toBe('game');
  expect(saved.lobby.gameConfig.sequences[0].id).toBe('lobby');
  expect(saved.lobby.objects[0].logicProperties.roleId).toBe(saved.objects[0].logicProperties.roleId);
  expect(saved.environmentConfig.mapSizeX).toBe(144);
  expect(saved.lobby.environmentConfig.mapSizeX).toBe(38);
  await ui.getByRole('button',{name:/Volver al mapa principal/}).click();
  expect((await save()).objects.map((o:any)=>o.uuid)).toEqual(saved.objects.map((o:any)=>o.uuid));
  await page.evaluate(saved=>(window as any).game.loadMap(saved),saved);
  await ui.getByRole('button',{name:/Editar lobby/}).click();
  expect(await page.evaluate(()=>(window as any).game.environmentConfig.mapSizeX)).toBe(38);
  await ui.getByRole('button',{name:/Volver al mapa principal/}).click();
  await ui.getByRole('button',{name:'2 vs 2'}).click();
  await expect(ui.locator('summary')).toHaveCount(2);
  await page.screenshot({path:info.outputPath('servidor.png')});
  await ui.getByRole('button',{name:'Mundo abierto'}).click();
  await expect(ui.getByLabel('Modo Sala',{exact:false})).not.toBeChecked();
  expect((await save()).lobby.objects).toHaveLength(1);
});

async function playFixture(page:import('@playwright/test').Page,context:import('@playwright/test').BrowserContext) {
  const {RoomManager}=await import('../../server/managers/RoomManager');
  const {registerHandlers}=await import('../../server/handlers/Handlers');
  const {MessageRouter}=await import('../../server/handlers/MessageRouter');
  const {handleJoinRoom}=await import('../../server/handlers/Joinroom');
  const room=new RoomManager(),router=new MessageRouter();
  registerHandlers(router,async()=>null);
  const data=await page.evaluate(()=>{
    const g=(window as any).game;
    const roles=['Norte','Sur'].map(name=>g.playerConfigManager.addProfile(name).id);
    const map=g.saveMap();
    const spawn=(x:number,i:number)=>({type:'spawn_point',uuid:'p'+i,pos:{x,y:.05,z:0},rot:{x:0,y:0,z:0},
      originalScale:{x:4,y:.05,z:4},logicProperties:{roleId:roles[i],team:String(i+1),capacity:1,order:i}});
    const flow=(id:string)=>[{type:'emit_signal',id,signalName:id,next:'time'},{id:'time',type:'time_wait',duration:120}];
    map.objects=[spawn(-7,0),spawn(7,1)];
    map.gameConfig={cameraProfiles:map.gameConfig.cameraProfiles,sequences:flow('go'),serverSettings:{lobbyMode:true,countdown:1,minPlayers:2,maxPlayersMode:'manual',maxPlayersManualValue:2}};
    map.lobby={objects:[spawn(3,0)],gameConfig:{sequences:flow('wait')},environmentConfig:map.environmentConfig};
    return JSON.parse(JSON.stringify(map));
  });
  const errors:string[]=[];
  const join=async()=>{
    const tab=await context.newPage();
    tab.on('pageerror',e=>errors.push(e.message));
    tab.on('console',m=>{if(m.type()==='error' && m.text().includes('Shader Error')) errors.push(m.text())});
    await tab.routeWebSocket(/:4178\/?\?token=/,socket=>socket.send(JSON.stringify({type:'connected'})));
    await tab.routeWebSocket('**/ws',socket=>{
      const ws:any={readyState:1,send:(s:string)=>socket.send(s),close:()=>socket.close()};
      socket.onMessage(s=>{
        const msg=JSON.parse(s.toString());
        if(msg.type==='joinRoom')handleJoinRoom(ws,msg,room);
        else void router.dispatch({room,ws,playerId:ws.playerId,roomId:ws.roomId},msg);
      });
      socket.onClose(()=>room.removePlayer(ws.roomId,ws.playerId));
    });
    await tab.route('**/api/**',r=>r.fulfill({json:{id:'arena',slug:'arena',name:'Arena',currentVersion:{id:'v1',data}}}));
    await tab.route('**/play/arena',r=>r.fulfill({contentType:'text/html',body:html.replace("mode: 'editor', roomId: 'E2E'","mode: 'play', roomId: 'arena'")}));
    await tab.goto('/play/arena',{waitUntil:'domcontentloaded'});
    return tab;
  };
  return {join,room,errors,data}
}

test('published Play runs only the lobby while waiting, then one authoritative match on both browsers',async({page,context})=>{
  const {join,errors}=await playFixture(page,context);
  const a=await join();
  await expect(a.locator('#play-room-status')).toContainText('mínimo 2');
  await a.waitForFunction(()=>(window as any).game.roomDay.flow?.heard?.some(([s]:string[])=>s==='wait'),null,{timeout:8000});
  expect(await a.evaluate(()=>(window as any).game.character.startPosition.x)).toBe(3);
  const b=await join();
  for(const [tab,x,role] of [[a,-7,'Norte'],[b,7,'Sur']] as const){
    await tab.waitForFunction(()=>(window as any).game.roomDay.flow?.heard?.some(([s]:string[])=>s==='go'),null,{timeout:10000});
    const result=await tab.evaluate(()=>{
      const g=(window as any).game;
      return {x:g.character.startPosition.x,role:g.character.activeRoleName,heard:g.roomDay.flow.heard.map(([s,n]:any[])=>[s,n]),n:g.editableMapObjects.length};
    });
    expect(result).toEqual({x,role,heard:[['go',1]],n:2});
    await expect(tab.locator('#play-room-status')).toBeHidden();
  }
  expect(errors).toEqual([]);
  await a.close();await b.close();
});

test('teleport editor creates independent spawns and portals with configurable return and visible label',async({page},info)=>{
  await page.waitForFunction(()=>(window as any).game.interaction.state==='gameplay');
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  await menu.getByText('Ajustes de Servidor',{exact:true}).click();
  const ui=menu.locator('.room-settings');
  await ui.getByRole('button',{name:'2 vs 2'}).click();
  await ui.getByRole('button',{name:/Crear lobby/}).click();
  await ui.getByRole('button',{name:'+ Spawn'}).click();
  await ui.getByRole('button',{name:'+ Zona'}).click();
  await expect(ui.getByLabel('Cómo iniciar partidas')).toHaveValue('portals');
  await expect(ui.getByLabel('Volver al lobby al terminar')).toBeChecked();
  await expect(ui.locator('.rs-demo')).toContainText('0 / 4');
  await ui.getByLabel('Aforo del lobby').fill('40');
  await ui.getByLabel('Aforo del lobby').press('Tab');
  await expect(ui.locator('.rs-summary')).toContainText('10Partidas completas');
  await ui.getByLabel('Cantidad personalizada').check();
  await ui.getByLabel('Jugadores por partida').fill('2');
  await ui.getByLabel('Jugadores por partida').press('Tab');
  await ui.getByLabel('Visible en Play').uncheck();
  const data=await page.evaluate(()=>JSON.parse(JSON.stringify((window as any).game.saveMap())));
  expect(data.lobby.objects.map((o:any)=>o.logicProperties.spawnMode)).toEqual(['zone','portal']);
  expect(data.lobby.objects[1].logicProperties).toMatchObject({portalPlayers:2,showSpawn:false});
  expect(data.gameConfig.serverSettings).toMatchObject({matchmaking:'portals',returnToLobby:true,lobbyLimit:40});
  await page.evaluate(data=>(window as any).game.loadMap(data),data);
  await ui.getByRole('button',{name:/Editar lobby/}).click();
  const panel=ui.locator('details.rs-portal');
  if(!await panel.evaluate(el=>(el as HTMLDetailsElement).open)) await panel.locator('summary').click();
  await expect(panel.getByLabel('Visible en Play')).not.toBeChecked();
  await panel.getByLabel('Visible en Play').check();
  await ui.getByRole('button',{name:'+ Zona'}).click();
  await expect(ui.locator('details.rs-portal')).toHaveCount(2);
  await ui.getByRole('button',{name:'+ Zona'}).scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath('editor.png')});
});

test('teleport Play counts real players on a platform, dispatches, then resets both at the lobby spawn',async({page,context},info)=>{
  const {data,join,room,errors}=await playFixture(page,context);
  Object.assign(data.gameConfig.serverSettings,{matchmaking:'portals',lobbyLimit:12,returnToLobby:true,returnDelay:0,countdown:2});
  data.gameConfig.sequences[1].duration=3;
  data.gameConfig.sequences[1].next='end';
  data.gameConfig.sequences.push({type:'end_game',id:'end'});
  data.lobby.objects[0].logicProperties.capacity=12;
  data.lobby.objects[0].pos.x=0;
  for(const [x,name] of [[0,'Duelo'],[-6,'Arena'],[6,'Ronda'],[12,'Oculta']] as const)
    data.lobby.objects.push({type:'spawn_point',uuid:name,pos:{x,y:.05,z:8},rot:{x:0,y:0,z:0},
      originalScale:{x:4.8,y:.06,z:4.8,shapeType:'square'},logicProperties:{name,spawnMode:'portal',showSpawn:name!=='Oculta'}});
  const a=await join();
  const b=await join();
  const move=async(tab:typeof page,x:number,z:number)=>tab.evaluate(([x,z])=>{
    const c=(window as any).game.character;
    const pos={x,y:.6,z};
    c.rigidBody.setTranslation(pos,true);
    c.rigidBody.setNextKinematicTranslation(pos);
  },[x,z]);
  try{
    for(const tab of [a,b]){
      await expect(tab.locator('#play-room-status')).toContainText('2 presentes');
      await expect(tab.locator('.portal-badge')).toHaveCount(3);
    }
    await b.evaluate(()=>(window as any).game.sceneManager.renderer.setPixelRatio(1));
    const badge=b.locator('.portal-badge').filter({hasText:'Duelo'});
    await move(a,-1,8);
    await expect(badge).toContainText('1 / 2');
    await expect(badge).toBeVisible();
    await b.screenshot({path:info.outputPath('portales.png')});
    await move(b,1,8);
    await expect(a.locator('#play-room-status')).toContainText('Salida en');
    await move(a,-1,0);
    await expect(b.locator('#play-room-status')).not.toContainText('Salida en');
    await move(a,-1,8);
    for(const tab of [a,b]){
      await tab.waitForFunction(()=>(window as any).game.roomDay.flow?.heard?.some(([s]:string[])=>s==='go'),null,{timeout:10000});
      await expect(tab.locator('.portal-badge')).toHaveCount(0);
      expect(await tab.evaluate(()=>(window as any).game.networkManager.remotePlayers.size)).toBe(1);
    }
    for(const tab of [a,b]){
      await expect(tab.locator('#play-room-status')).toContainText('2 presentes');
      await expect(tab.locator('.portal-badge')).toHaveCount(3);
      await tab.waitForFunction(()=>(window as any).game.roomDay.flow?.heard?.some(([s]:string[])=>s==='wait'),null,{timeout:8000});
      expect(await tab.evaluate(()=>(window as any).game.character.startPosition.x)).toBe(0);
    }
    expect(room.sessions.size).toBe(1);
    expect(errors).toEqual([]);
  } finally {await a.close();await b.close()}
});

test('portal profiles edit distinct graphs and show the same markers on the lobby canvas',async({page},info)=>{
  await page.setViewportSize({width:1500,height:1030});
  await page.waitForFunction(()=>(window as any).game.interaction.state==='gameplay');
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  await menu.getByText('Ajustes de Servidor',{exact:true}).click();
  const ui=menu.locator('.room-settings');
  await ui.getByRole('button',{name:/Crear lobby/}).click();
  await ui.getByRole('button',{name:'+ Spawn'}).click();
  const save=()=>page.evaluate(()=>JSON.parse(JSON.stringify((window as any).game.saveMap())));
  for(const [name,size] of [['1 vs 1',2],['2 vs 2',4],['Todos contra todos',6]] as const){
    await ui.getByRole('button',{name:'+ Zona'}).click();
    await expect(ui.getByLabel('Bloquear al llenarse')).toBeChecked();
    await ui.getByRole('button',{name:'+ '+name,exact:true}).click();
    await expect(ui.locator('.rs-preview tr')).toHaveCount(size+1);
    await expect(ui.locator('.rs-demo')).toContainText('0 / '+size);
    await expect(page.locator('.portal-badge').filter({hasText:name})).toHaveCount(1);
  }
  await expect(ui.locator('.rs-combos button')).toHaveCount(3);
  await ui.getByLabel('Visible en Play').uncheck();
  await expect(page.locator('.portal-badge')).toHaveCount(2);
  await ui.getByLabel('Visible en Play').check();
  await expect(page.locator('.portal-badge')).toHaveCount(3);
  await expect(ui.locator('.rs-mix p')).toContainText('12 / 32 jugadores');
  await ui.getByLabel('Partidas de 2 vs 2').fill('2');
  await ui.getByLabel('Partidas de 2 vs 2').press('Tab');
  await expect(ui.locator('.rs-mix p')).toContainText('16 plazas libres');
  await ui.locator('.rs-combos button').first().click();
  await ui.getByLabel('Equipo de base 1').fill('Mar');
  await ui.getByLabel('Equipo de base 1').press('Tab');
  await expect(ui.locator('.rs-preview td:nth-child(2)')).toHaveText(['Mar','Ámbar']);
  await ui.getByRole('button',{name:'Ver zona llena'}).click();
  await expect.poll(()=>page.evaluate(()=>(window as any).game.roomMaps.preview?.markers.filter(m=>m.wall.visible).length)).toBe(1);
  await ui.getByRole('button',{name:'Vista normal'}).click();
  await ui.getByLabel('Equipo de base 1').scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath('modos.png')});
  const data=await save();
  expect(data.objects.filter(o=>o.logicProperties.matchOnly)).toHaveLength(2);
  const profiles=data.gameConfig.serverSettings.matchProfiles;
  expect(profiles.map(p=>p.slots[0].team)).toEqual(['Mar','Azul','']);
  await ui.getByRole('button',{name:/Editar secuencias/}).click();
  await expect(page.locator('.portal-badge')).toHaveCount(0);
  await expect(menu.getByLabel('Secuencias de la configuración')).toHaveValue(profiles[0].id);
  await expect(menu.locator('.mf-node')).toHaveCount(3);
  await page.evaluate(()=>(window as any).game.constructionMenu.gameConfigPanel.addBlock('time_wait'));
  await expect(menu.locator('.mf-node')).toHaveCount(4);
  await menu.getByLabel('Secuencias de la configuración').selectOption(profiles[1].id);
  await expect(menu.locator('.mf-node')).toHaveCount(3);
  await menu.getByRole('button',{name:'Volver al lobby',exact:true}).click();
  await expect(page.locator('.portal-badge')).toHaveCount(3);
  const after=await save();
  expect(after.gameConfig.serverSettings.matchProfiles.map(p=>p.sequences.length)).toEqual([4,3,3]);
  expect(after.gameConfig.sequences).toEqual(data.gameConfig.sequences);
  expect(after.lobby.gameConfig.sequences).toEqual(data.lobby.gameConfig.sequences);
  await page.evaluate(data=>(window as any).game.loadMap(data),after);
  await ui.getByRole('button',{name:/Editar lobby/}).click();
  await expect(ui.locator('.rs-combos button')).toHaveCount(3);
  await expect(ui.locator('.rs-preview td:nth-child(2)')).toHaveText(['Mar','Ámbar']);
});

test('portal inheritance displays the map, isolates edits and runs victory alongside startup',async({page},info)=>{
  await page.setViewportSize({width:1440,height:960});
  await page.waitForFunction(()=>(window as any).game.interaction.state==='gameplay');
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu'), flow=menu.locator('.match-flow');
  await menu.getByText('Config Partida',{exact:true}).click();
  const ids=await page.evaluate(()=>{
    const g=(window as any).game,p=g.constructionMenu.gameConfigPanel,c=p.logicSystem.gameConfig;
    c.sequences=[{id:'play',type:'emit_signal',signalName:'mapa',next:'clock'},
      {id:'clock',type:'time_wait',duration:90},
      {id:'more',type:'emit_signal',playStart:true,signalName:'luces',x:0,y:160}];
    const profiles=c.serverSettings.matchProfiles=['pairs','duel'].map(name=>g.roomMaps.createProfile(name));
    p.editProfile(profiles[0].id);
    return profiles.map(m=>m.id);
  });
  const pick=menu.getByLabel('Secuencias de la configuración');
  const timer=flow.locator('[data-id=clock]');
  await expect(flow.locator('[data-origin=Mapa]')).toHaveCount(3);
  await expect(flow.locator('[data-origin=Victoria]')).toHaveCount(3);
  await expect(flow.locator('.mf-extra')).toHaveCount(2);
  await timer.locator('b').click();
  await flow.getByLabel('Duración en segundos').fill('43');
  await flow.getByLabel('Duración en segundos').press('Tab');
  await expect(timer).toHaveAttribute('data-origin','Ajustado');
  await expect(timer).toContainText('43 s');
  await flow.locator('[data-id=victory] b').click();
  await flow.getByLabel('Comparación').selectOption('==');
  await page.screenshot({path:info.outputPath('inheritance.png')});
  await menu.getByTitle('Iniciar Simulación',{exact:true}).click();
  await expect(flow.locator('.mf-lane')).toHaveCount(2);
  expect(await page.evaluate(()=>(window as any).game.roomDay.flow.heard.map(([s,n])=>[s,n]))).toEqual(
    [['mapa',1],['luces',1],['inicio_pairs',1]]);
  await menu.getByTitle('Detener / Reiniciar').click();
  await pick.selectOption(ids[1]);
  await expect(timer).toContainText('90 s');
  await pick.selectOption('');
  await expect(timer).toContainText('90 s');
  await timer.locator('b').click();
  await flow.getByLabel('Duración en segundos').fill('55');
  await flow.getByLabel('Duración en segundos').press('Tab');
  await pick.selectOption(ids[1]);
  await expect(timer).toContainText('55 s');
  await pick.selectOption(ids[0]);
  await expect(timer).toContainText('43 s');
  await flow.getByRole('button',{name:'Restaurar herencia'}).click();
  await expect(timer).toContainText('55 s');
  await flow.locator('[data-id=victory] b').click();
  await expect(flow.getByLabel('Comparación')).toHaveValue('==');
  await flow.getByRole('button',{name:'Eliminar',exact:true}).click();
  await expect(flow.locator('[data-id=end]')).toHaveAttribute('data-offline','true');
  await flow.getByRole('button',{name:'Deshacer'}).click();
  await flow.getByRole('button',{name:'Quitar hilo de victoria'}).click();
  await expect(flow.locator('.mf-node')).toHaveCount(3);
  await page.evaluate(ids=>{
    const g=(window as any).game;
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
    g.constructionMenu.gameConfigPanel.editProfile(ids[0]);
  },ids);
  await expect(flow.locator('.mf-node')).toHaveCount(3);
  await pick.selectOption(ids[1]);
  await expect(flow.locator('.mf-node')).toHaveCount(6);
});

test('portal profiles block an outsider, reopen, then run the map and selected variant with assigned roles',async({page,context},info)=>{
  const {data,join,errors}=await playFixture(page,context);
  const slots=data.objects.map((o,i)=>({spawnId:o.uuid,capacity:1,role:data.objects[1-i].logicProperties.roleId,team:'Lado '+i}));
  const sequences=[{id:'cam',type:'camera_profile',profileId:'standard',next:'a'},{id:'a',type:'emit_signal',signalName:'duelo',next:'b'},{id:'b',type:'time_wait',duration:60}];
  Object.assign(data.gameConfig.serverSettings,{matchmaking:'portals',lobbyLimit:10,countdown:4,
    matchProfiles:[{id:'1v1',name:'Duelo',distribution:'balanced',slots,sequences},
      ...[2,3].map(n=>({id:'size'+n,name:'Grupo '+n,distribution:'balanced',slots:slots.map(s=>({...s,capacity:n})),sequences}))]});
  data.lobby.objects[0].pos.x=0;
  data.lobby.objects[0].logicProperties.capacity=10;
  for(const [name,x] of [['1 vs 1',0],['2 vs 2',6],['Todos contra todos',-6]] as const){
    data.lobby.objects.push({type:'spawn_point',uuid:name,pos:{x,y:.05,z:8},rot:{x:0,y:0,z:0},
      originalScale:{x:4.8,y:.06,z:4.8,shapeType:'square'},logicProperties:{name,spawnMode:'portal',profileId:x===0?'1v1':x>0?'size2':'size3'}});
  }
  const a=await join(),b=await join(),c=await join();
  const move=(tab:typeof page,x:number,z:number)=>tab.evaluate(([x,z])=>{
    const body=(window as any).game.character.rigidBody;
    body.setTranslation({x,y:.6,z},true);
    body.setNextKinematicTranslation({x,y:.6,z});
  },[x,z]);
  try{
    await expect(c.locator('#play-room-status')).toContainText('3 presentes');
    await c.evaluate(()=>(window as any).game.sceneManager.renderer.setPixelRatio(1));
    await move(a,-1,8);
    await move(b,1,8);
    const badge=c.locator('.portal-badge').filter({hasText:'1 vs 1'});
    await expect(badge).toContainText('Completa');
    await expect(badge).toBeVisible();
    await expect(c.locator('.portal-badge').filter({hasText:'Todos contra todos'})).toContainText('0 / 6');
    await c.screenshot({path:info.outputPath('muro.png')});
    await c.evaluate(()=>{
      const body=(window as any).game.character.rigidBody;
      body.setNextKinematicTranslation({x:0,y:.6,z:8});
    });
    await c.waitForFunction(()=>{const z=(window as any).game.character.getPosition().z;return z>5 && z<5.6},null,{timeout:2000});
    await move(a,-1,1);
    await expect(badge).toContainText('Falta 1');
    await move(c,-1,8);
    await expect(badge).toContainText('Completa');
    for(const [tab,role] of [[b,'Sur'],[c,'Norte']] as const){
      await tab.waitForFunction(()=>(window as any).game.roomDay.flow?.heard?.some(([s]:string[])=>s==='duelo'),null,{timeout:9000});
      expect(await tab.evaluate(()=>(window as any).game.character.activeRoleName)).toBe(role);
      expect(await tab.evaluate(()=>(window as any).game.roomDay.flow.heard.map(([s]:string[])=>s))).toEqual(['go','duelo']);
      expect(await tab.evaluate(()=>(window as any).game.playerConfigManager.lastCameraResolution?.source)).toBe('sequence');
    }
    await expect(a.locator('#play-room-status')).toContainText('1 partida activa');
    expect(errors).toEqual([]);
  } finally {await Promise.all([a.close(),b.close(),c.close()])}
});

test('group tabs keep separate 2v2 and 4v4 rosters and create their own lobby gates',async({page},info)=>{
  await page.setViewportSize({width:1500,height:1020});
  await page.waitForFunction(()=>(window as any).game.interaction.state==='gameplay');
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  await menu.getByText('Ajustes de Servidor',{exact:true}).click();
  const ui=menu.locator('.room-settings');
  const click=(name:string)=>ui.getByRole('button',{name,exact:true}).click();
  const save=()=>page.evaluate(()=>JSON.parse(JSON.stringify((window as any).game.saveMap())));
  await click('+ Zona');
  await click('Grupos de spawn');
  await expect(ui.locator('.rs-member')).toContainText('Zona 1');
  await click('+ Grupo');
  await ui.getByLabel('Nombre del grupo').fill('Coliseo');
  await ui.getByLabel('Nombre del grupo').press('Tab');
  await click('+ 2 vs 2');
  await expect(ui.getByLabel('Plazas de base 1')).toHaveValue('2');
  await click('+ 4 vs 4');
  await expect(ui.getByLabel('Plazas de base 1')).toHaveValue('4');
  await expect(ui.locator('.rs-preview tr')).toHaveCount(9);
  await ui.getByLabel('Equipo de base 1').fill('Sol');
  await ui.getByLabel('Equipo de base 1').press('Tab');
  await ui.getByRole('tab',{name:'2 vs 2'}).click();
  await expect(ui.getByLabel('Equipo de base 1')).toHaveValue('Azul');
  await expect(ui.locator('.rs-preview tr')).toHaveCount(5);
  await ui.getByRole('tab',{name:'4 vs 4'}).click();
  await expect(ui.getByLabel('Equipo de base 1')).toHaveValue('Sol');
  await ui.getByRole('tab',{name:'4 vs 4'}).evaluate(el=>el.scrollIntoView({block:'center'}));
  await page.screenshot({path:info.outputPath('grupos.png')});
  await ui.getByRole('button',{name:/Editar secuencias/}).click();
  await expect(menu.getByLabel('Secuencias de la configuración').locator('option:checked')).toHaveText('Coliseo · 4 vs 4');
  await menu.getByRole('button',{name:'Volver al grupo'}).click();
  const moveBase=ui.getByLabel('Mover Coliseo · Base A a otro grupo');
  await moveBase.selectOption({label:'Grupo principal'});
  await expect(ui.getByRole('button',{name:'Crear zona en el lobby'})).toBeDisabled();
  await expect(moveBase).toHaveCount(0);
  const group=ui.getByLabel('Grupo de aparición',{exact:true});
  await group.selectOption({label:'Grupo principal'});
  await moveBase.selectOption({label:'Coliseo'});
  await group.selectOption({label:'Coliseo'});
  await expect(ui.getByRole('button',{name:'Crear zona en el lobby'})).toBeEnabled();
  const data=await save();
  const settings=data.gameConfig.serverSettings;
  expect(settings.matchProfiles.map(p=>p.slots.reduce((n,s)=>n+s.capacity,0))).toEqual([4,8]);
  for(const profile of settings.matchProfiles) for(const slot of profile.slots){
    expect(data.objects.find(o=>o.uuid===slot.spawnId).logicProperties.spawnGroupId).toBe(settings.spawnGroups[1].id);
  }
  await click('Crear zona en el lobby');
  await expect(ui.locator('.rs-preview tr')).toHaveCount(9);
  await click('Crear zona de Coliseo · 2 vs 2');
  await expect(ui.locator('.rs-preview tr')).toHaveCount(5);
  const persisted=await save();
  expect(persisted.lobby.objects.map(o=>o.logicProperties.profileId)).toEqual(settings.matchProfiles.map(p=>p.id).reverse());
  await page.evaluate(map=>(window as any).game.loadMap(map),persisted);
  await ui.getByRole('button',{name:/Editar lobby/}).click();
  await expect(ui.locator('.rs-combos button')).toHaveCount(2);
  await expect(ui.locator('.rs-launcher')).toContainText('Coliseo');
  await ui.locator('.rs-launcher').evaluate(el=>el.scrollIntoView({block:'center'}));
  await page.screenshot({path:info.outputPath('zonas.png')});
});

test('split editors meet only on the same canvas and preserve edits in both directions',async({context})=>{
  const {RoomManager}=await import('../../server/managers/RoomManager');
  const {registerHandlers}=await import('../../server/handlers/Handlers');
  const {MessageRouter}=await import('../../server/handlers/MessageRouter');
  const {handleJoinRoom}=await import('../../server/handlers/Joinroom');
  const room=new RoomManager(),router=new MessageRouter(),errors:string[]=[];
  registerHandlers(router);
  const join=async()=>{
    const tab=await context.newPage();
    tab.on('pageerror',e=>errors.push(e.message));
    await tab.routeWebSocket('**/ws',socket=>{
      const ws:any={readyState:1,send:(s:string)=>socket.send(s),close:()=>socket.close()};
      socket.onMessage(s=>{
        const msg=JSON.parse(s.toString());
        if(msg.type==='joinRoom') handleJoinRoom(ws,msg,room);
        else void router.dispatch({room,ws,playerId:ws.playerId,roomId:ws.roomId},msg);
      });
      socket.onClose(()=>room.removePlayer(ws.roomId,ws.playerId));
    });
    await openEditor(tab);
    await tab.waitForFunction(()=>!!(window as any).game.networkManager.playerId);
    return tab;
  };
  const a=await join(),b=await join();
  const read=(tab:typeof a)=>tab.evaluate(()=>{
    const g=(window as any).game;
    const map=g.saveMap();
    const ids=(objs:any[])=>objs?.map(o=>o.uuid).sort()??[];
    return {peers:g.networkManager.remotePlayers.size,stage:g.roomMaps.stage,main:ids(map.objects),lobby:ids(map.lobby?.objects),
      scene:ids(g.sceneManager.scene.children.filter(o=>o.userData.isEditableMapObject).map(o=>o.userData))};
  });
  const edit=async(tab:typeof a,stage:string)=>{
    await tab.evaluate(s=>(window as any).game.roomMaps.edit(s),stage);
    await tab.waitForFunction(()=>!(window as any).game.networkManager.switchingSpace);
  };
  const place=async(tab:typeof a,id:string)=>tab.evaluate(uuid=>{
    const g=(window as any).game;
    g._loadSingleMapObject({uuid,type:'spawn_point',pos:{x:1,y:.05,z:2},rot:{x:0,y:0,z:0},
      originalScale:{x:4,y:.05,z:4,shapeType:'square'},logicProperties:{name:uuid,spawnMode:'zone'}});
    g.broadcastObjectUpdate(g.sceneManager.scene.children.find(o=>o.userData.uuid===uuid));
  },id);
  try{
    await expect.poll(async()=>(await read(a)).peers).toBe(1);
    await place(a,'main1');
    await expect.poll(async()=>(await read(b)).scene).toEqual(['main1']);
    await edit(b,'lobby');
    await place(b,'gate');
    await b.evaluate(()=>(window as any).game.roomMaps.renameSpawn('main1','Bastión'));
    await expect.poll(()=>a.evaluate(()=>(window as any).game.saveMap().objects[0].logicProperties.name)).toBe('Bastión');
    await a.evaluate(()=>(window as any).game.roomMaps.renameSpawn('main1','Torre'));
    await expect.poll(()=>b.evaluate(()=>(window as any).game.saveMap().objects[0].logicProperties.name)).toBe('Torre');
    await b.evaluate(()=>(window as any).game.updateEnvironmentConfig({cycleSpeed:0.37}));
    await expect.poll(()=>a.evaluate(()=>(window as any).game.saveMap().lobby?.environmentConfig?.cycleSpeed)).toBe(0.37);
    expect(await a.evaluate(()=>(window as any).game.environmentConfig.cycleSpeed)).not.toBe(0.37);
    await place(a,'main2');
    await expect.poll(()=>read(a)).toEqual({peers:0,stage:'game',scene:['main1','main2'],main:['main1','main2'],lobby:['gate']});
    await expect.poll(()=>read(b)).toEqual({peers:0,stage:'lobby',scene:['gate'],main:['main1','main2'],lobby:['gate']});
    await edit(a,'lobby');
    await expect.poll(async()=>(await read(b)).peers).toBe(1);
    expect(await a.evaluate(()=>(window as any).game.environmentConfig.cycleSpeed)).toBe(0.37);
    await place(a,'second');
    await expect.poll(async()=>(await read(b)).scene).toEqual(['gate','second']);
    const c=await join();
    await expect.poll(()=>read(c)).toEqual({peers:0,stage:'game',scene:['main1','main2'],main:['main1','main2'],lobby:['gate','second']});
    await c.evaluate(()=>(window as any).game.networkManager.disconnect());
    await c.close();
    await edit(b,'game');
    await expect.poll(async()=>(await read(a)).peers).toBe(0);
    await edit(a,'game');
    await expect.poll(()=>read(b)).toEqual({peers:1,stage:'game',scene:['main1','main2'],main:['main1','main2'],lobby:['gate','second']});
    expect(errors).toEqual([]);
  }finally{await a.close();await b.close()}
});

test('eight spawn points split from the inspector into 2, 4 and 2 destinations and publish their rules in the lobby',async({page},info)=>{
  await page.waitForFunction(()=>(window as any).game.interaction.state==='gameplay');
  await page.keyboard.press('h');
  await page.evaluate(()=>{
    const g=(window as any).game;
    for(let i=1;i<=8;i++)g._loadSingleMapObject({
      uuid:'s'+i,type:'spawn_point',color:0x43cb8d,originalScale:{x:2,y:.05,z:2},
      pos:{x:5*i,y:.05,z:i%2===1?-3:3},rot:{x:0,y:0,z:0},
      logicProperties:i===1?{}:{capacity:6,team:i%2?'Azul':'Ámbar'}
    });
    g.objectInspector.show(g.sceneManager.scene.children.find(o=>o.userData.uuid==='s1'));
  });
  await page.getByTitle('Propiedades (Inspector del objeto)').click();
  const inspector=page.locator('#object-inspector');
  await expect(inspector.getByLabel('Grupo de spawn',{exact:true}).locator('option:checked')).toHaveText('Grupo principal');
  await inspector.getByRole('button',{name:'Grupos y reglas de spawn'}).click();
  const panel=page.getByRole('dialog',{name:'Grupos y reglas de spawn'});
  const point=(i:number)=>panel.getByRole('button',{name:new RegExp('^Punto '+i+' ·')});
  await expect(point(1)).toHaveAttribute('aria-pressed','true');
  const create=async(name:string,indices:number[])=>{
    for(const i of indices)await point(i).click();
    await panel.getByLabel('Nombre del nuevo grupo').fill(name);
    await panel.getByRole('button',{name:'+ Crear grupo'}).click();
    await expect(panel.getByLabel('Nombre del grupo',{exact:true})).toHaveValue(name);
  };
  await create('Mirador',[2]);
  await expect(panel.locator('.sg-point')).toHaveCount(2);
  await panel.getByRole('button',{name:/Grupo principal.*6 puntos/}).click();
  await create('Patio',[3,4,5,6]);
  await expect(panel.locator('.sg-point')).toHaveCount(4);
  await panel.getByRole('button',{name:/Grupo principal.*2 puntos/}).click();
  await create('Puente',[7,8]);
  await panel.getByRole('button',{name:/Patio.*4 puntos/}).click();
  await panel.getByRole('button',{name:'Seleccionar grupo'}).click();
  await page.screenshot({path:info.outputPath('puntos.png')});
  const tab=(name:string)=>panel.getByRole('tab',{name,exact:true}).click();
  await tab('Reparto');
  await expect(panel.locator('.rs-point-list>div')).toHaveCount(4);
  await tab('Reglas');
  await panel.getByRole('button',{name:'+ 2 vs 2',exact:true}).click();
  await expect(panel.getByLabel('Nombre de configuración')).toHaveValue('2 vs 2');
  await tab('Reparto');
  await expect(panel.locator('.rs-base')).toHaveCount(4);
  for(let i=1;i<=4;i++)await expect(panel.getByLabel('Plazas de base '+i)).toHaveValue('1');
  await panel.getByLabel('Equipo de base 1').fill('Oeste');
  await panel.getByLabel('Equipo de base 1').press('Tab');
  await tab('Reglas');
  await tab('Uno por punto · 4 plazas');
  await page.screenshot({path:info.outputPath('reglas.png')});
  await panel.getByRole('button',{name:/Ver en el lobby/}).click();
  const ui=page.locator('#construction-menu .room-settings');
  await expect(ui.locator('.rs-launcher button')).toHaveCount(4);
  for(const [name,n] of [['Mirador',2],['Patio',4],['Puente',2]] as const){
    await ui.getByRole('button',{name:'Crear zona de '+name+' · Uno por punto',exact:true}).click();
    await expect(ui.locator('.rs-preview tr')).toHaveCount(n+1);
  }
  await ui.locator('.rs-launcher').evaluate(el=>el.scrollIntoView({block:'center'}));
  await page.screenshot({path:info.outputPath('lobby.png')});
  const map=await page.evaluate(()=>JSON.parse(JSON.stringify((window as any).game.saveMap())));
  expect(map.objects).toHaveLength(8);
  expect(map.lobby.objects).toHaveLength(3);
  await page.evaluate(map=>(window as any).game.loadMap(map),map);
  await ui.getByRole('button',{name:/Editar lobby/}).click();
  await expect(ui.locator('.rs-launcher button')).toHaveCount(4);
  await expect(ui.locator('.rs-combos button')).toHaveCount(3);
  for(const [name,n,first] of [['Mirador',2,1],['Patio',4,3],['Puente',2,7]] as const){
    await ui.locator('.rs-combos').getByRole('button',{name:new RegExp(name)}).click();
    await expect(ui.locator('.rs-preview td:last-child')).toHaveText(Array.from({length:n},(_,i)=>'Spawn '+(first+i)));
  }
});

test('interactive logic moves points between groups and converts automatic seats to a manual rule',async({page})=>{
  await page.waitForFunction(()=>(window as any).game.interaction.state==='gameplay');
  await page.keyboard.press('e');
  await page.evaluate(()=>{
    const g=(window as any).game;
    for(const n of [1,2,3])g._loadSingleMapObject({uuid:'s'+n,type:'spawn_point',color:0x43cb8d,
      originalScale:{x:2,y:.05,z:2},pos:{x:5*n,y:.05,z:0},rot:{x:0,y:0,z:0},logicProperties:{name:'Sitio '+n}});
    g.constructionMenu.selectLogicObject(g.sceneManager.scene.children.find(o=>o.userData.uuid==='s3'));
  });
  const menu=page.locator('#construction-menu');
  const open=menu.getByRole('button',{name:'Grupos y reglas de spawn'});
  await open.click();
  const dialog=page.getByRole('dialog',{name:'Grupos y reglas de spawn'});
  const press=(name:string)=>dialog.getByRole('button',{name,exact:true}).click();
  const tab=(name:string)=>dialog.getByRole('tab',{name,exact:true}).click();
  await dialog.getByLabel('Nombre del nuevo grupo').fill('Río');
  await press('+ Crear grupo');
  await expect(dialog.locator('.sg-point')).toHaveCount(1);
  await dialog.getByRole('button',{name:/Grupo principal.*2 puntos/}).click();
  await press('Punto 1 · Sitio 1');
  await dialog.getByLabel('Grupo de destino').selectOption({label:'Río'});
  await press('Mover');
  await tab('Reparto');
  await expect(dialog.locator('.rs-point-list strong')).toHaveText(['Sitio 1','Sitio 3']);
  await press('Personalizar plazas, equipos y roles');
  await dialog.getByLabel('Equipo de base 1').fill('Norte');
  await dialog.getByLabel('Equipo de base 1').press('Tab');
  await tab('Puntos');
  await dialog.getByRole('button',{name:/Grupo principal.*1 punto/}).click();
  await press('Punto 2 · Sitio 2');
  await dialog.getByLabel('Grupo de destino').selectOption({label:'Río'});
  await press('Mover');
  await tab('Reparto');
  await expect(dialog.locator('.rs-base')).toHaveCount(2);
  await expect(dialog.getByLabel('Equipo de base 1')).toHaveValue('Norte');
  await tab('Reglas');
  await press('+ Uno por punto');
  await tab('Reparto');
  await expect(dialog.locator('.rs-point-list strong')).toHaveText(['Sitio 1','Sitio 2','Sitio 3']);
  await dialog.locator('.rs-point-list strong').first().dblclick();
  await dialog.getByLabel('Nombre del spawn 1').fill('Cancelado');
  await dialog.getByLabel('Nombre del spawn 1').press('Escape');
  await expect(dialog.locator('.rs-point-list strong').first()).toHaveText('Sitio 1');
  await dialog.locator('.rs-point-list strong').first().dblclick();
  await dialog.getByLabel('Nombre del spawn 1').fill('Muelle');
  await dialog.getByLabel('Nombre del spawn 1').press('Enter');
  await expect(dialog.locator('.rs-point-list strong').first()).toHaveText('Muelle');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(open).toContainText('Río');
  await expect(menu.getByLabel('Grupo de spawn',{exact:true}).locator('option:checked')).toHaveText('Río');
});

test('gravity pad retains its arrow and sensor when saved and reopened in the inspector',async({page})=>{
  const read=await page.evaluate(()=>{
    const g=(window as any).game;
    g._loadSingleMapObject({type:'gravity_pad',uuid:'gravity',pos:{x:2,y:.2,z:3},rot:{x:0,y:0,z:0},
      originalScale:{x:4,y:.2,z:4},logicProperties:{gravityOrientation:'up'}});
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
    const pad=g.sceneManager.scene.children.find(o=>o.userData.uuid==='gravity');
    g.objectInspector.show(pad);
    return {arrow:pad.children.some(child=>child.userData.isGravityPadArrow),
      sensor:pad.userData.rigidBody.collider(0).isSensor(),orientation:pad.userData.logicProperties.gravityOrientation};
  });
  expect(read).toEqual({arrow:true,sensor:true,orientation:'up'});
});

test('spawn role colours, shared names and two opposing bases survive lobby edits',async({page},info)=>{
  await page.setViewportSize({width:1500,height:1030});
  await page.waitForFunction(()=>(window as any).game.interaction.state==='gameplay');
  await page.keyboard.press('h');
  await page.evaluate(()=>{
    const g=(window as any).game;
    const azul=g.playerConfigManager.addProfile('Azul');
    const ambar=g.playerConfigManager.addProfile('Ámbar');
    azul.teamColor='#378cfa';
    ambar.teamColor='#ffbc34';
    for(let n=1;n<=4;n++)g._loadSingleMapObject({
      uuid:'r'+n,type:'spawn_point',color:0x77c799,originalScale:{x:5,y:.05,z:5},
      pos:{x:6*n,y:.05,z:0},rot:{x:0,y:0,z:0},logicProperties:{
        name:'Base '+n,spawnMode:'zone',team:n<3?'Mar':'Sol',capacity:n+1,
        roleId:n===1?'':n<3?azul.id:ambar.id
      }
    });
    g.objectInspector.show(g.sceneManager.scene.children.find(o=>o.userData.uuid==='r1'));
  });
  const colors=()=>page.evaluate(()=>(window as any).game.sceneManager.scene.children
    .filter(o=>o.userData.mapObjectType==='spawn_point').map(o=>o.material.color.getHexString()));
  await page.getByTitle('Propiedades (Inspector del objeto)').click();
  const inspector=page.locator('#object-inspector');
  await inspector.getByRole('tab',{name:'Jugador'}).click();
  await inspector.getByLabel('Rol al aparecer').selectOption({label:'Azul'});
  expect(await colors()).toEqual(['378cfa','378cfa','ffbc34','ffbc34']);
  await inspector.getByLabel('Rol al aparecer').selectOption('');
  expect((await colors())[0]).toBe('77c799');
  await inspector.getByLabel('Rol al aparecer').selectOption({label:'Azul'});
  await page.evaluate(()=>{
    const m=(window as any).game.playerConfigManager;
    m.updateProfile(m.profiles.find(r=>r.name==='Azul').id,{teamColor:'#2481ee'});
  });
  expect(await colors()).toEqual(['2481ee','2481ee','ffbc34','ffbc34']);
  await inspector.getByRole('button',{name:'Grupos y reglas de spawn'}).click();
  const dialog=page.getByRole('dialog',{name:'Grupos y reglas de spawn'});
  await expect(dialog.locator('.sg-point .rs-role-tag')).toHaveText(['Azul','Azul','Ámbar','Ámbar']);
  await dialog.getByRole('tab',{name:'Reglas'}).click();
  await dialog.getByRole('button',{name:'+ 2 vs 2'}).click();
  await dialog.getByRole('tab',{name:'Reparto'}).click();
  await expect(dialog.locator('.rs-base')).toHaveCount(2);
  await dialog.getByLabel('Renombrar spawn 1').click();
  await dialog.getByLabel('Nombre del spawn 1').fill('Faro');
  await dialog.getByLabel('Nombre del spawn 1').press('Enter');
  await expect(dialog.getByLabel('Spawn de base 1').locator('option:checked')).toHaveText('Faro');
  await dialog.getByRole('button',{name:/Ver en el lobby/}).click();
  const ui=page.locator('#construction-menu .room-settings');
  await ui.getByRole('button',{name:'Crear zona de Grupo principal · 2 vs 2'}).click();
  await expect(ui.locator('.rs-base')).toHaveCount(2);
  await expect(ui.locator('.rs-preview td:nth-child(3)')).toHaveText(['Azul','Ámbar','Azul','Ámbar']);
  await ui.getByLabel('Renombrar spawn 2').click();
  await ui.getByLabel('Nombre del spawn 2').fill('Cancelar');
  await ui.getByLabel('Nombre del spawn 2').press('Escape');
  await expect(ui.getByLabel('Spawn de base 2').locator('option:checked')).toHaveText('Base 3');
  await ui.getByLabel('Renombrar spawn 2').click();
  await ui.getByLabel('Nombre del spawn 2').fill('Fortín');
  await ui.getByLabel('Nombre del spawn 2').press('Enter');
  await ui.getByLabel('Rol de base 2').selectOption({label:'Azul'});
  await expect(ui.locator('.rs-origin').last()).toContainText('Ámbar');
  await ui.getByRole('button',{name:/Repartir por roles/}).click();
  await expect(ui.getByLabel('Rol de base 2').locator('option:checked')).toHaveText('Ámbar');
  await expect(ui.locator('.rs-origin').last()).toContainText('4 plazas');
  await expect(ui.locator('.rs-preview td:last-child')).toHaveText(['Faro','Fortín','Faro','Fortín']);
  await ui.locator('.rs-base-heading').evaluate(el=>el.scrollIntoView({block:'start'}));
  await page.screenshot({path:info.outputPath('colores.png')});
  await ui.getByLabel('Restaurar base 2').click();
  await expect(ui.getByLabel('Plazas de base 2')).toHaveValue('4');
  await ui.getByLabel('Plazas de base 2').fill('2');
  await ui.getByLabel('Plazas de base 2').press('Tab');
  await ui.getByLabel('Spawn de base 2').selectOption('r2');
  await expect(ui.getByLabel('Equipo de base 2')).toHaveValue('Mar');
  await expect(ui.getByLabel('Rol de base 2').locator('option:checked')).toHaveText('Azul');
  await ui.getByRole('button',{name:/Repartir por roles/}).click();
  await ui.getByRole('button',{name:'+ 4 vs 4'}).click();
  await expect(ui.locator('.rs-base')).toHaveCount(2);
  await expect(ui.locator('.rs-preview tr')).toHaveCount(9);
  const map=await page.evaluate(()=>JSON.parse(JSON.stringify((window as any).game.saveMap())));
  expect(map.objects.map(o=>o.logicProperties.name)).toEqual(['Faro','Base 2','Fortín','Base 4']);
  expect(map.objects.map(o=>o.logicProperties.capacity)).toEqual([2,3,4,5]);
  expect(map.objects[0].color).toBe(0x77c799);
  await page.evaluate(data=>(window as any).game.loadMap(data),map);
  expect(await colors()).toEqual(['2481ee','2481ee','ffbc34','ffbc34']);
});

test('spawn garage links a bike in H and duplicates the entire folder into the same spawn group',async({page},info)=>{
  await page.waitForFunction(()=> (window as any).game.interaction.state==='gameplay');
  await page.keyboard.press('h');
  await page.evaluate(()=>{
    const g=(window as any).game;
    g._loadSingleMapObject({uuid:'start',type:'spawn_point',customName:'Salida',originalScale:{x:3,y:.05,z:3},color:0x33ffcc,
      pos:{x:5,y:.05,z:3},rot:{x:0,y:.3,z:0},logicProperties:{name:'Salida',team:'Mar',spawnMode:'point',capacity:3}});
    g.editorExplorer.selectNode('start');
  });
  await page.getByTitle('Propiedades (Inspector del objeto)').click();
  const panel=page.locator('#object-inspector');
  const vehicles=panel.getByRole('tab',{name:'Vehículos'});
  await vehicles.click();
  await panel.getByRole('button',{name:'+ Agregar motocicleta'}).click();
  const seated=panel.getByLabel('Aparecer sentado en el vehículo');
  await expect(seated).not.toBeChecked();
  await seated.check();
  await expect(panel.getByLabel('Aparecer en el centro del spawn')).toBeChecked();
  await page.screenshot({path:info.outputPath('vehiculos.png')});
  const save=()=>page.evaluate(()=>JSON.parse(JSON.stringify((window as any).game.saveMap())));
  const first=await save();
  expect(first.objects).toHaveLength(2);
  expect(first.objects[0].parentId).toBeTruthy();
  expect(first.objects[0].parentId).toBe(first.objects[1].parentId);
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.sceneManager.scene.children.find(o=>o.userData.mapObjectType==='motorbike').userData.logicProperties.maxSpeed=47;
  });
  await panel.getByRole('button',{name:'Grupos y reglas de spawn'}).click();
  const dialog=page.getByRole('dialog',{name:'Grupos y reglas de spawn'});
  await dialog.getByLabel('Nombre del nuevo grupo').fill('Circuito');
  await dialog.getByRole('button',{name:'+ Crear grupo'}).click();
  await dialog.getByRole('button',{name:'Copiar punto de spawn · Salida'}).click();
  await expect(dialog.locator('.sg-point')).toHaveCount(2);
  await expect(dialog.getByRole('tab',{name:'Reparto'})).toBeVisible();
  const data=await save();
  const [s1,b1,s2,b2]=data.objects;
  expect(new Set(data.objects.map(o=>o.uuid)).size).toBe(4);
  expect(s2.parentId).toBe(b2.parentId);
  expect(s2.parentId).not.toBe(s1.parentId);
  expect(s2.logicProperties).toEqual({...s1.logicProperties,name:'Salida · copia'});
  expect(s2.logicProperties.vehicleSeated).toBe(true);
  expect(b2.logicProperties).toEqual(b1.logicProperties);
  expect(s2.pos.x).toBeGreaterThan(s1.pos.x);
  expect(b2.pos.x-s2.pos.x).toBeCloseTo(b1.pos.x-s1.pos.x);
  await page.screenshot({path:info.outputPath('copiar.png')});
  await dialog.getByRole('button',{name:/Colocar copia/}).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(()=>(window as any).game.editorSelection.getSelectedIds())).toContain(s2.parentId);
  await page.screenshot({path:info.outputPath('carpetas.png')});
  await page.evaluate(({data,id})=>{
    const g=(window as any).game;
    g.loadMap(data);
    g.editorExplorer.selectNode(id);
  },{data,id:s2.uuid});
  await page.getByTitle('Propiedades (Inspector del objeto)').click();
  await vehicles.click();
  await expect(seated).toBeChecked();
  await panel.getByRole('button',{name:/Desvincular/}).click();
  await expect(panel.getByLabel('Vincular vehículo del mapa').locator('option')).toHaveCount(2);
  await panel.getByLabel('Vincular vehículo del mapa').selectOption(b2.uuid);
  await expect(seated).toBeChecked();
  expect((await save()).objects).toHaveLength(4);
});

test('spawn bikes appear only at occupied starts, auto-seat the driver and stay parked for pedestrians',async({page,context})=>{
  const {join,data,errors}=await playFixture(page,context);
  const s=data.gameConfig.serverSettings;
  Object.assign(s,{lobbyMode:false,allowLateJoin:true});
  for(let i=0;i<2;i++){
    const spawn=data.objects[i];
    spawn.parentId='folder'+i;
    spawn.logicProperties.vehicleSeated=i===0;
    data.objects.push({type:'motorbike',uuid:'bike'+i,parentId:spawn.parentId,pos:{x:i?12:-14,y:.68,z:3},
      rot:{x:0,y:0,z:0},color:0xffffff,originalScale:{x:.85,y:1.25,z:2.4},logicProperties:{}});
  }
  const a=await join();
  const read=(t:typeof a)=>t.evaluate(()=>{
    const g=(window as any).game;
    if(!g?.vehicleSystem || !g?.character)return null;
    return {driver:g.vehicleSystem.mounted?.userData.uuid??null,
      start:g.character.startPosition.x,
      bikes:g.sceneManager.scene.children.filter(o=>o.userData.mapObjectType==='motorbike')
        .map(o=>[o.userData.uuid,Math.round(o.position.x),o.userData.rigidBody.isValid()]).sort()};
  });
  await expect.poll(()=>read(a)).toEqual({driver:'bike0',start:-7,bikes:[['bike0',-7,true]]});
  const b=await join();
  await expect.poll(()=>read(b)).toEqual({driver:null,start:7,bikes:[['bike0',-7,true],['bike1',12,true]]});
  await expect.poll(()=>read(a)).toEqual({driver:'bike0',start:-7,bikes:[['bike0',-7,true],['bike1',12,true]]});
  await b.evaluate(()=>{
    const net=(window as any).game.networkManager;
    net.reconnectEnabled=false;
    net.socket.close();
  });
  await expect.poll(()=>read(a)).toEqual({driver:'bike0',start:-7,bikes:[['bike0',-7,true]]});
  await b.close();
  await a.close();
  expect(errors).toEqual([]);
});

test('H grouping alone activates a vehicle only after the lobby, with one driver per area seat',async({page,context})=>{
  const {join,data,errors}=await playFixture(page,context);
  await page.waitForFunction(()=> (window as any).game.interaction.state==='gameplay');
  await page.keyboard.press('h');
  page.once('dialog',d=>d.accept('Salida del circuito'));
  const map=await page.evaluate(()=>{
    const g=(window as any).game;
    g._loadSingleMapObject({uuid:'area',type:'spawn_point',customName:'Área',originalScale:{x:10,y:.05,z:6,shapeType:'square'},
      pos:{x:5,y:.05,z:0},rot:{x:0,y:0,z:0},color:0x3399ff,
      logicProperties:{name:'Área',vehicleSeated:true,capacity:2,spawnMode:'zone',scatter:'grid'}});
    g._loadSingleMapObject({uuid:'moto',type:'motorbike',customName:'Motocicleta',originalScale:{x:.85,y:1.25,z:2.4},
      pos:{x:13,y:.7,z:0},rot:{x:0,y:0,z:0},color:0xffffff,logicProperties:{}});
    g.editorSelection.selectSingle('area','explorer');
    g.editorSelection.toggle('moto','explorer');
    g.editorExplorer.handleGroupSelection();
    return JSON.parse(JSON.stringify(g.saveMap()));
  });
  expect(map.objects[0].parentId).toBeTruthy();
  expect(map.objects[1].parentId).toEqual(map.objects[0].parentId);
  data.objects=map.objects;
  data.hierarchy=map.hierarchy;
  data.gameConfig.serverSettings.countdown=0;
  const a=await join();
  await expect(a.locator('#play-room-status')).toContainText('mínimo 2');
  const vehicles=(tab:typeof a)=>tab.evaluate(()=>{
    const g=(window as any).game;
    if(!g?.vehicleSystem)return null;
    return {driver:g.vehicleSystem.mounted?.userData.uuid??null,
      spawns:g.sceneManager.scene.children.filter(o=>o.userData.mapObjectType==='motorbike').map(o=>o.userData.uuid).sort()};
  });
  expect(await vehicles(a)).toEqual({driver:null,spawns:[]});
  const b=await join();
  const spawns=['moto','spawn-bike:1:moto'];
  await expect.poll(()=>vehicles(a)).toEqual({driver:'moto',spawns});
  await expect.poll(()=>vehicles(b)).toEqual({driver:'spawn-bike:1:moto',spawns});
  for(const t of [a,b]){
    const diff=await t.evaluate(()=>{
      const g=(window as any).game;
      return Math.abs(g.character.startPosition.x-g.vehicleSystem.mounted.position.x);
    });
    expect(diff).toBeLessThan(.15);
  }
  await a.close();await b.close();
  expect(errors).toEqual([]);
});

test('road race thread follows the lap settings and keeps the original Play lane intact',async({page},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.waitForFunction(()=>(window as any).game.interaction.state==='gameplay');
  await page.evaluate(()=>{
    document.getElementById('viper-route-loading')?.remove();
    const g=(window as any).game;
    g.constructionMenu.logicSystem.gameConfig.sequences=[{type:'time_wait',duration:90,id:'main'}];
    g.constructionMenu.createNewRoadTrack({name:'Circuito Norte',closed:false,width:10,
      points:[{x:-50,y:0,z:0},{x:50,y:0,z:0}]});
  });
  const road=page.locator('#road-track-editor');
  await road.getByText('Puntos de control',{exact:true}).click();
  await road.getByLabel('Activar puntos de control').check();
  const auto=road.getByLabel('Crear hilo automático en Play');
  await expect(auto).toBeChecked();
  const graph=()=>page.evaluate(()=>(window as any).game.saveMap().gameConfig.sequences);
  const first=await graph();
  expect(first.map(b=>b.type)).toEqual(['time_wait','emit_signal','condition','end_game']);
  expect(first[0].next).toBeNull();
  expect(first[1].playStart).toBe(true);
  expect(first[1].next).toBe(first[2].id);
  expect(first[2].listen).toBe('win:'+first[1].autoCircuit);
  expect(first[2].next).toBe(first[3].id);
  expect(first[2].conditionMode).toBe('wait');
  const laps=road.getByLabel('Vueltas para ganar');
  await laps.fill('3');
  await laps.press('Tab');
  await road.getByLabel('Victoria',{exact:true}).selectOption('all');
  expect((await graph())[2].listen).toBe('teamAll:'+first[1].autoCircuit);
  await auto.uncheck();
  expect((await graph()).map(b=>b.id)).toEqual(['main']);
  await page.evaluate(()=>(window as any).game.constructionMenu.roadTrackEditor.undo());
  await expect(auto).toBeChecked();
  expect(await graph()).toHaveLength(4);
  await road.getByLabel('Activar puntos de control').uncheck();
  expect(await graph()).toHaveLength(1);
  await road.getByLabel('Activar puntos de control').check();
  await expect(laps).toHaveValue('3');
  await road.getByText('Orden, avisos y señales').click();
  await road.getByLabel('Mostrar clasificación en partida').check();
  await road.getByLabel('Señal adicional por vuelta').fill('bono');
  await road.getByLabel('Señal adicional por vuelta').press('Tab');
  await page.screenshot({path:info.outputPath('carrera.png')});
  const result=await page.evaluate(()=>{
    const g=(window as any).game,menu=g.constructionMenu;
    menu.roadTrackEditor.close();
    const map=JSON.parse(JSON.stringify(g.saveMap()));
    g.loadMap(map);
    if(!menu.isVisible)menu.toggle();
    return g.roomDay.buildPlan(true).races;
  });
  expect(result).toHaveLength(1);
  expect(result[0].goal).toBe(3);
  expect(result[0].onLap).toBe('bono');
  expect(result[0].wait).toBe(true);
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  const flow=menu.locator('.match-flow');
  await flow.getByRole('button',{name:'Encajar flujo'}).click();
  await expect(flow.locator('.mf-node')).toHaveCount(4);
  await flow.locator('.mf-node b').getByText('Inicio de carrera',{exact:true}).click();
  await expect(flow.getByLabel('Iniciar objeto')).toHaveValue(first[1].signalName);
  await page.screenshot({path:info.outputPath('hilo.png')});
  await flow.locator('.mf-node b').getByText('Condición',{exact:true}).click();
  await flow.getByLabel('Fuente de la señal').click();
  await flow.getByRole('button',{name:/Circuito Norte · Vuelta completa/}).click();
  const specific=flow.getByLabel('Vuelta concreta (0 = todas)');
  await specific.fill('2');
  await specific.press('Tab');
  expect((await graph())[2].listen).toBe('lap:'+first[1].autoCircuit+'/2');
  expect(errors).toEqual([]);
});

test('two drivers of the same role must both finish the circuit before Play ends',async({page,context})=>{
  const {join,data,errors}=await playFixture(page,context);
  data.objects[1].logicProperties.roleId=data.objects[0].logicProperties.roleId;
  data.gameConfig.serverSettings.countdown=0;
  data.gameConfig.sequences=[
    {id:'race',type:'emit_signal',signalName:'raceStart:north',next:'win'},
    {id:'win',type:'condition',listen:'teamAll:north',conditionMode:'wait',next:'end'},
    {id:'end',type:'end_game'},
    {id:'bonus',type:'wait_signal',listen:'bonus',playStart:true}
  ];
  for(let i=1;i<=2;i++)data.objects.push({type:'checkpoint_collision',uuid:'gate'+i,
    pos:{x:10*i,y:0,z:0},rot:{x:0,y:0,z:0},originalScale:{x:.2,y:4,z:4,shapeType:'wall'},
    logicProperties:{circuitId:'north',circuitName:'Norte',checkpointOrder:i,lapsToWin:2,ordered:true,startFinish:i===1,lapSignal:'bonus'}});
  const a=await join(),b=await join();
  const drive=async(tab:typeof a,x:number)=>tab.evaluate(x=>{
    const g=(window as any).game;
    g.character.rigidBody.setTranslation({x,y:1.5,z:0},true);
    g.world.propagateModifiedBodyPositionsToColliders();
    g.checkpointSystem.update(.016);
  },x);
  for(const tab of [a,b]) await tab.waitForFunction(()=>(window as any).game.roomDay.raceSession('north'));
  for(const tab of [a,b]){
    for(const x of [10,20,10,20,10]) await drive(tab,x);
    await tab.waitForFunction(()=>(window as any).game.checkpointSystem.local.get('north')?.finishPlace);
    if(tab===a)for(const client of [a,b]){
      await client.waitForFunction(()=>(window as any).game.roomDay.flow?.heard.some(([s])=>s==='win:north'));
      expect(await client.evaluate(()=>(window as any).game.roomDay.status)).toBe('playing');
    }
  }
  for(const tab of [a,b]){
    await tab.waitForFunction(()=>(window as any).game.roomDay.status==='finished');
    const counts=await tab.evaluate(()=>Object.fromEntries((window as any).game.roomDay.flow.heard));
    expect(counts).toMatchObject({'raceStart:north':1,'win:north':1,'lap:north':4,'lap:north/2':2,
      'finish:north':2,'teamWin:north':1,'teamAll:north':1,bonus:4});
  }
  expect(errors).toEqual([]);
  await a.close();await b.close();
});

test('a generated road lane ends simulation only at the final required gate, then resets on replay',async({page})=>{
  await page.waitForFunction(()=>(window as any).game.interaction.state==='gameplay');
  await page.evaluate(()=>{
    const menu=(window as any).game.constructionMenu;
    menu.createNewRoadTrack({name:'Sprint',closed:false,width:8,points:[{x:0,y:0,z:0},{x:90,y:0,z:0}]});
  });
  const road=page.locator('#road-track-editor');
  await road.getByText('Puntos de control',{exact:true}).click();
  await road.getByLabel('Activar puntos de control').check();
  await road.getByRole('button',{name:'Listo / Guardar'}).click();
  const result=await page.evaluate(()=>{
    const g=(window as any).game,logic=g.constructionMenu.logicSystem;
    const points=g.sceneManager.scene.children.filter(p=>p.userData.logicProperties?.roadId)
      .sort((a,b)=>a.userData.logicProperties.checkpointOrder-b.userData.logicProperties.checkpointOrder);
    const id=points[0].userData.logicProperties.circuitId;
    const cross=p=>{
      g.character.rigidBody.setTranslation(p.position,true);
      g.world.propagateModifiedBodyPositionsToColliders();
      g.checkpointSystem.update(.016);
      return g.roomDay.status;
    };
    const run=()=>{
      logic.playConfig();
      logic.updateGameLogic(.1);
      const session=g.roomDay.raceSession(id);
      const early=cross(points.at(-1));
      const status=points.map(cross);
      const heard=Object.fromEntries(g.roomDay.flow.heard);
      const outcome={session,early,status,wins:heard['win:'+id]};
      logic.stopConfig();
      return outcome;
    };
    return [run(),run()];
  });
  expect(result[0].session).toBeTruthy();
  expect(result[0].session).not.toBe(result[1].session);
  for(const r of result){
    expect(r.early).toBe('playing');
    expect(r.status).toEqual(['playing','finished']);
    expect(r.wins).toBe(1);
  }
});

test('lobby catalogue and H edit team bands and select an individual circuit without changing the main map',async({page},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
  await page.setViewportSize({width:1520,height:1050});
  await page.waitForFunction(()=>(window as any).game.interaction.state==='gameplay');
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.createNewRoadTrack({name:'Costa',closed:false,width:9,
      points:[{x:-40,y:0,z:0},{x:40,y:0,z:0}]});
    g.constructionMenu.roadTrackEditor.close();
    if(g.constructionMenu.isVisible)g.constructionMenu.toggle();
  });
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  await menu.getByText('Ajustes de Servidor',{exact:true}).click();
  const ui=menu.locator('.room-settings');
  await ui.getByRole('button',{name:/Crear lobby/}).click();
  const click=(name:string)=>ui.getByRole('button',{name,exact:true}).click();
  await click('+ Zona');
  await click('+ 2 vs 2');
  await ui.getByLabel('Permitir elegir equipo').check();
  await expect(page.locator('.portal-teams>div')).toHaveCount(2);
  await expect(ui.locator('.portal-plan>div')).toHaveCount(2);
  await ui.getByLabel('Ancho de Azul').fill('75');
  await expect(ui.getByLabel('Ancho de Azul')).toHaveValue('75');
  await click('+ Zona');
  await ui.getByRole('tab',{name:'Carreras'}).click();
  await expect(ui.getByLabel('Pista para la partida')).toContainText('Costa');
  await click('+ Jugar solo');
  await expect(ui.locator('.rs-demo')).toContainText('0 / 1');
  const state=await page.evaluate(()=>{
    const g=(window as any).game;
    const map=g.saveMap(), profiles=map.gameConfig.serverSettings.matchProfiles;
    const id=map.lobby.objects.find(o=>o.logicProperties.profileId===profiles[0].id).uuid;
    g.constructionMenu.toggle();
    g.inventoryManager.selectSlot(8);
    g.sceneManager.renderer.setPixelRatio(1);
    return {id,listen:profiles[1].sequences[1].listen,road:map.objects.find(o=>o.type==='road_track').uuid};
  });
  expect(state.listen).toBe('win:road:'+state.road);
  await page.keyboard.press('h');
  const cursor=await page.evaluate(id=>{
    const g=(window as any).game;
    const pos=g.resolveObject3D(id).position.clone().project(g.sceneManager.camera);
    return [(pos.x+1)*innerWidth/2,(1-pos.y)*innerHeight/2];
  },state.id);
  await page.mouse.click(cursor[0],cursor[1],{button:'right'});
  const h=page.locator('#object-inspector');
  await expect(h.getByLabel('Permitir elegir equipo')).toBeChecked();
  await h.getByLabel('Ancho de la zona').fill('9');
  await h.getByLabel('Ancho de la zona').press('Tab');
  await h.getByLabel('Forma de la zona').selectOption('circle');
  await h.getByRole('button',{name:/Ámbar · 2/}).click();
  await h.getByLabel('Fondo de Ámbar').fill('60');
  await expect.poll(()=>page.evaluate((id)=>{
    const g=(window as any).game;
    const gate=g.roomMaps.preview.markers.find(m=>m.p.id===id);
    return [gate.p.shape,gate.p.width,gate.p.sides[0].weight,gate.p.sides[1].depth,!!gate.hologram,g.resolveObject3D(id).userData.rigidBody.collider(0).isSensor()];
  },state.id)).toEqual(['circle',9,75,60,true,true]);
  await h.getByLabel('Fondo de Ámbar').scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath('bandas.png')});
  expect(errors).toEqual([]);
});

test('two Play clients exchange the reserved side during the same lobby countdown',async({page,context},info)=>{
  const {data,join,errors}=await playFixture(page,context);
  data.objects.forEach((base,i)=>{
    data.playerConfig.profiles.find(r=>r.id===base.logicProperties.roleId).teamColor=i?'#ff9625':'#388cff';
  });
  Object.assign(data.gameConfig.serverSettings,{matchmaking:'portals',lobbyLimit:6,countdown:4});
  data.lobby.objects[0].pos.x=0;
  data.lobby.objects.push({type:'spawn_point',uuid:'dual',pos:{x:0,y:.05,z:8},rot:{x:0,y:0,z:0},
    originalScale:{x:6,y:.06,z:5,shapeType:'square'},logicProperties:{name:'Duelo',spawnMode:'portal',teamSelection:true}});
  const a=await join(),b=await join();
  const move=(tab:typeof page,x:number)=>tab.evaluate(x=>{
    const body=(window as any).game.character.rigidBody;
    body.setTranslation({x,y:.6,z:8},true);
    body.setNextKinematicTranslation({x,y:.6,z:8});
  },x);
  try{
    await expect(b.locator('#play-room-status')).toContainText('2 presentes');
    await b.evaluate(()=>(window as any).game.sceneManager.renderer.setPixelRatio(1));
    await move(a,-1);
    await expect(a.locator('.portal-badge')).toContainText('Tu equipo · 1');
    await b.screenshot({path:info.outputPath('equipos.png')});
    await move(b,-1);
    await expect(b.locator('.portal-badge')).toContainText('Sin plaza reservada');
    await move(a,1);
    await expect(b.locator('.portal-badge')).toContainText('Tu equipo · 1');
    await expect(a.locator('.portal-badge')).toContainText('Tu equipo · 2');
    for(const [tab,x,role] of [[a,7,'Sur'],[b,-7,'Norte']] as const){
      await tab.waitForFunction(()=>(window as any).game.roomDay.flow?.heard?.some(([s]:string[])=>s==='go'),null,{timeout:10000});
      expect(await tab.evaluate(()=>{
        const g=(window as any).game;
        return [g.character.startPosition.x,g.character.activeRoleName];
      })).toEqual([x,role]);
    }
    expect(errors).toEqual([]);
  }finally{await Promise.all([a.close(),b.close()])}
});

test('solo lobby template activates a bare road only for its runner and ends at the last gate',async({page,context})=>{
  const {data,join,errors}=await playFixture(page,context);
  const {road,profile,experienceModes}=await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.createNewRoadTrack({name:'Costa',closed:false,width:10,
      points:[{x:0,y:0,z:30},{x:0,y:0,z:90}]});
    const road=g.saveMap().objects.find(o=>o.type==='road_track');
    const profile=g.roomMaps.createProfile('single');
    return JSON.parse(JSON.stringify({road,profile,experienceModes:g.saveMap().gameConfig.experienceModes}));
  });
  data.gameConfig.experienceModes=experienceModes;
  data.playerConfig.profiles.find(r=>r.id===data.objects[0].logicProperties.roleId).initialInventory={
    slots:[{type:"consumable",itemClass:"JetpackItem",id:"jetpack",name:"Jetpack"}],restock:true};
  profile.slots=[{spawnId:'p0',capacity:1,role:data.objects[0].logicProperties.roleId,team:''}];
  data.objects.push(road);
  Object.assign(data.gameConfig.serverSettings,{matchmaking:'portals',lobbyLimit:8,countdown:0,matchProfiles:[profile]});
  data.lobby.objects.push({type:'spawn_point',uuid:'entry',pos:{x:0,y:.05,z:8},rot:{x:0,y:0,z:0},
    originalScale:{x:5,y:.06,z:5,shapeType:'square'},logicProperties:{name:'Solo',spawnMode:'portal',profileId:profile.id}});
  const tab=await join();
  try{
    await expect(tab.locator('#play-room-status')).toContainText('1 presente');
    await tab.evaluate(()=>{
      const body=(window as any).game.character.rigidBody;
      body.setTranslation({x:0,y:1,z:8},true);
      body.setNextKinematicTranslation({x:0,y:1,z:8});
    });
    const id='road:'+road.uuid;
    await tab.waitForFunction(id=>(window as any).game.roomDay.raceSession(id),id,{timeout:9000});
    const originalKit=await tab.evaluate(()=>{
      const inv=(window as any).game.inventoryManager;
      const uid=inv.slots[0].uid;
      inv.slots[0].consumableUse=0;
      return uid;
    });
    const before=await tab.evaluate(id=>{
      const g=(window as any).game,c=g.character;
      const gate=g.sceneManager.scene.children.find(o=>o.userData.logicProperties?.circuitId===id &&
        o.userData.logicProperties.checkpointOrder===1);
      c.rigidBody.setTranslation(gate.position,true);
      g.world.propagateModifiedBodyPositionsToColliders();
      g.checkpointSystem.update(.016);
      c.rigidBody.setTranslation(c.startPosition,true);
      c.rigidBody.setNextKinematicTranslation(c.startPosition);
      c.setStats({maxHealth:100});
      let deaths=0;
      c.on('died',()=>deaths++);
      c.takeDamage(99);
      const lastHP=c.currentHealth;
      c.takeDamage(1);
      c.takeDamage(100);
      return {mode:g.deathManager.getActiveMode().id,lastHP,health:c.currentHealth,dead:c.isDead,
        deaths,normalCheckpoint:!!gate.userData.logicProperties.isCheckpoint};
    },id);
    expect(before).toEqual({mode:'mode_racing',lastHP:1,health:0,dead:true,deaths:1,normalCheckpoint:false});
    await tab.waitForFunction(id=>{
      const g=(window as any).game;
      const gate=g.sceneManager.scene.children.find(o=>o.userData.logicProperties?.circuitId===id &&
        o.userData.logicProperties.checkpointOrder===1);
      return !g.character.isDead && g.character.currentHealth===100 && !g.checkpointSystem.recovery.suppressHits &&
        g.character.getPosition().distanceTo(gate.position)<2;
    },id,{timeout:6000});
    const kit=await tab.evaluate(()=>{
      const inv=(window as any).game.inventoryManager;
      return {uid:inv.slots[0].uid,fuel:inv.slots[0].consumableUse,count:inv.slots.filter(Boolean).length};
    });
    expect(kit.uid).not.toBe(originalKit);
    expect(kit.fuel).toBeGreaterThan(0);
    expect(kit.count).toBe(1);
    const gates=await tab.evaluate(id=>{
      const g=(window as any).game;
      const list=g.sceneManager.scene.children.filter(o=>o.userData.logicProperties?.circuitId===id);
      for(const p of list.sort((a,b)=>a.userData.logicProperties.checkpointOrder-b.userData.logicProperties.checkpointOrder)){
        g.character.rigidBody.setTranslation(p.position,true);
        g.world.propagateModifiedBodyPositionsToColliders();
        g.checkpointSystem.update(.016);
      }
      return list.length;
    },id);
    expect(gates).toBe(4);
    await tab.waitForFunction(()=>(window as any).game.roomDay.status==='finished',null,{timeout:6000});
    const counts=await tab.evaluate(()=>Object.fromEntries((window as any).game.roomDay.flow.heard));
    expect(counts['win:'+id]).toBe(1);
    expect(errors).toEqual([]);
  }finally{await tab.close()}
});

test('race recovery keeps the last gate through driver death, bike destruction and lethal blast', async ({ page }) => {
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.createNewRoadTrack({name:'Rescate en carrera',closed:false,width:10,
      points:[{x:-40,y:0,z:0},{x:120,y:0,z:0}]});
  });
  const editor=page.locator('#road-track-editor');
  await editor.getByText('Puntos de control',{exact:true}).click();
  await editor.getByLabel('Activar puntos de control').check();
  await expect(editor.getByLabel('Solo muere el piloto')).toBeChecked();
  await expect(editor.getByLabel('Muere el piloto y se destruye la moto')).toBeChecked();
  await expect(editor.getByLabel('Solo se destruye la moto')).toBeChecked();
  await expect(editor.getByLabel('Al volver en carrera')).toHaveValue('ride');
  await editor.getByLabel('Al volver en carrera').selectOption('beside');
  await editor.getByRole('button',{name:'Listo / Guardar'}).click();
  const result=await page.evaluate(()=>{
    const g=(window as any).game;
    g.loadMap(JSON.parse(JSON.stringify(g.saveMap())));
    const gates=g.sceneManager.scene.children.filter(o=>o.userData.mapObjectType==='checkpoint_collision')
      .sort((a,b)=>a.userData.logicProperties.checkpointOrder-b.userData.logicProperties.checkpointOrder);
    const s=g.checkpointSystem, v=g.vehicleSystem, ch=g.character, dm=g.deathManager;
    const id=gates[0].userData.logicProperties.circuitId;
    s.toggleTest(id);
    const persisted=gates.every(o=>o.userData.logicProperties.recovery.raceVehicle==='beside');
    const configure=(patch)=>gates.forEach(o=>Object.assign(o.userData.logicProperties.recovery,patch));
    configure({raceVehicle:'ride'});
    const mode={...dm.getActiveMode(),respawnPolicy:'start',respawns:-1,respawnDelay:10,allowSkipRespawnDelay:false,explodeOnDeath:false,
      enabledCauses:{damage:true,logic:true,fall:true}};
    dm.getActiveMode=()=>mode;
    ch.noClip=false;
    ch.endRespawnProtection();
    g._loadSingleMapObject({type:'motorbike',uuid:'race-bike',originalScale:{x:.85,y:1.25,z:2.4},
      pos:{x:-44,y:1,z:0},rot:{x:0,y:0,z:0},logicProperties:{durabilityEnabled:true,maxDurability:100,durability:100}});
    const bike=g.resolveObject3D('race-bike'), props=bike.userData.logicProperties;
    const mounted=v.mountAtSpawn(bike);
    let hits=0;
    s.addEventListener('checkpoint',()=>hits++);
    const tick=()=>{g.world.propagateModifiedBodyPositionsToColliders();s.recovery.update(.016,s.testing);s.update(.016)};
    const move=(x)=>{const p=bike.position.clone().set(x,1,0);v.moveRecoveryBike(bike,p,bike.quaternion,0);tick()};
    move(gates[0].position.x);
    move(gates[1].position.x);
    const last=gates[1].position;
    const home=()=>v.mounted===bike && !ch.isDead && props.durability===100 && bike.position.distanceTo(last)<1.6 &&
      v.speed===0 && !bike.userData.rigidBody.collider(0).isSensor() && ch.collider.isSensor();
    const crash=()=>v.durability.damage(bike,100);
    const revive=()=>{dm.executeRespawn({fromTimer:true});ch.endRespawnProtection();tick();tick()};
    move(last.x+4);
    crash();tick();
    const broken=home();
    move(last.x+4);
    dm.handleDeath({cause:'logic'});tick();
    const waiting=ch.isDead && !v.mounted && !dm.canRespawnNow();
    revive();
    const dead=home();
    move(last.x+4);
    Object.assign(props,{explosionDamageEnabled:true,explosionDamage:9999,explosionRadius:5});
    crash();tick();
    const killed=ch.isDead && !v.mounted && props.durability===0;
    revive();
    const both=home();
    const cursor=s.standings(gates)[0].visited.length;
    props.explosionDamageEnabled=false;
    move(last.x+4);
    dm.handleDeath({cause:'logic'});
    crash();tick();revive();
    const delayed=home();
    move(last.x+4);
    v.dismount(true);
    dm.handleDeath({cause:'logic'});tick();revive();
    const onFoot=home();
    configure({raceVehicle:'beside'});
    move(last.x+4);crash();tick();
    const beside=!v.mounted && !ch.collider.isSensor() && props.durability===100 &&
      Math.abs(ch.getPosition().distanceTo(bike.position)-2)<.3;
    v.mountAtSpawn(bike);
    configure({onBreak:false});
    move(last.x+4);crash();tick();
    const disabled=props.durability===0 && bike.position.x>last.x+3;
    configure({raceVehicle:'player',onBreak:true});
    v.durability.repairForRecovery(bike);tick();
    crash();tick();tick();
    const playerOnly=!v.mounted && ch.getPosition().distanceTo(last)<1.7 && bike.position.x>last.x+3 && props.durability===0;
    return {persisted,mounted,broken,waiting,dead,killed,both,cursor,hits,beside,disabled,delayed,onFoot,playerOnly};
  });
  expect(result).toEqual({persisted:true,mounted:true,broken:true,waiting:true,dead:true,killed:true,both:true,
    cursor:2,hits:2,beside:true,disabled:true,delayed:true,onFoot:true,playerOnly:true});
  expect(errors).toEqual([]);
});

test('two Play racers see the same repaired spawn bike after a checkpoint return',async({page,context})=>{
  const {data,join,errors}=await playFixture(page,context);
  const {road,profile}=await page.evaluate(()=>{
    const g=(window as any).game;
    g.constructionMenu.createNewRoadTrack({name:'Ruta',closed:false,width:12,
      points:[{x:0,y:0,z:30},{x:0,y:0,z:120}]});
    const road=g.saveMap().objects.find(o=>o.type==='road_track');
    const profile=g.roomMaps.createProfile('single');
    return JSON.parse(JSON.stringify({road,profile}));
  });
  road.logicProperties.checkpoints={enabled:true,manual:[],count:4,margin:.5,lapsToWin:1};
  data.objects[0].parentId='start';
  data.objects[0].logicProperties.vehicleSeated=true;
  data.objects.push(road,{type:'motorbike',uuid:'race-bike',parentId:'start',pos:{x:-7,y:.68,z:0},
    rot:{x:0,y:0,z:0},color:0xffffff,originalScale:{x:.85,y:1.25,z:2.4},
    logicProperties:{durabilityEnabled:true,maxDurability:100,durability:100}});
  data.gameConfig.sequences=profile.sequences;
  Object.assign(data.gameConfig.serverSettings,{lobbyMode:false,allowLateJoin:true});
  const id='road:'+road.uuid;
  const a=await join(),b=await join();
  try{
    for(const tab of [a,b])await tab.waitForFunction(id=>(window as any).game?.roomDay?.raceSession(id),id,{timeout:9000});
    const last=await a.evaluate(id=>{
      const g=(window as any).game,s=g.checkpointSystem,v=g.vehicleSystem;
      const list=g.sceneManager.scene.children.filter(o=>o.userData.logicProperties?.circuitId===id)
        .sort((a,b)=>a.userData.logicProperties.checkpointOrder-b.userData.logicProperties.checkpointOrder);
      const bike=v.mounted;
      for(const gate of list.slice(0,2)){
        v.moveRecoveryBike(bike,gate.position,gate.quaternion,0);
        g.world.propagateModifiedBodyPositionsToColliders();
        s.update(.016);
      }
      const crash=bike.position.clone();
      crash.x+=4;
      v.moveRecoveryBike(bike,crash,bike.quaternion,0);
      v.durability.damage(bike,100);
      return list[1].position.z;
    },id);
    for(const [tab,riding] of [[a,true],[b,false]] as const){
      await expect.poll(()=>tab.evaluate(z=>{
        const g=(window as any).game;
        const bikes=g.sceneManager.scene.children.filter(o=>o.userData.uuid==='race-bike');
        return [bikes.length,g.vehicleSystem.mounted===bikes[0],bikes[0]?.userData.logicProperties.durability,
          Math.abs(bikes[0]?.position.z-z)<1 && Math.abs(bikes[0]?.position.x)<1];
      },last)).toEqual([1,riding,100,true]);
    }
    expect(errors).toEqual([]);
  }finally{await Promise.all([a.close(),b.close()])}
});

test('role inventory travels from the editor to the assigned Play spawn',async({page,context})=>{
  const {join,errors,data}=await playFixture(page,context);
  const role=data.objects[0].logicProperties.roleId;
  await page.keyboard.press('e');
  await page.evaluate(id=>{
    const cm=(window as any).game.constructionMenu;
    cm.playerConfigPanel.selectedProfileId=id;
    cm.tabPlayerConfig.click();
  },role);
  const panel=page.getByRole('region',{name:'Inventario inicial'});
  await panel.scrollIntoViewIfNeeded();
  const list=page.getByLabel('Objeto del inventario inicial');
  await list.selectOption({label:'Jetpack'});
  await panel.getByRole('button',{name:'Casilla 2 · Vacía'}).click();
  await list.selectOption(await list.locator('optgroup[label=Biblioteca] option').first().getAttribute('value') as string);
  data.playerConfig=await page.evaluate(()=>JSON.parse(JSON.stringify((window as any).game.saveMap().playerConfig)));
  const kit=data.playerConfig.profiles.find((r:any)=>r.id===role).initialInventory;
  expect(kit.slots.map((s:any)=>s.type)).toEqual(['consumable','weapon']);
  expect(kit.slots[0].uid).toBeUndefined();
  const a=await join();
  await expect(a.locator('#play-room-status')).toContainText('mínimo 2');
  const slots=(tab:any)=>tab.evaluate(()=>(window as any).game.inventoryManager.slots.filter(Boolean).map((i:any)=>i.id));
  expect(await slots(a)).toEqual([]);
  const b=await join();
  for(const tab of [a,b]) await tab.waitForFunction(()=>(window as any).game.roomDay.flow?.heard?.some(([s]:string[])=>s==='go'));
  expect(await slots(a)).toEqual(kit.slots.map((i:any)=>i.id));
  expect(await slots(b)).toEqual([]);
  expect(errors).toEqual([]);
  await a.close();await b.close();
});

test('paint actions and readings work through the visual flow editor',async({page})=>{
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Partida',{exact:true}).click();
  const flow=menu.locator('.match-flow');
  await page.evaluate(()=>{
    const g=(window as any).game;
    g._loadSingleMapObject({type:'paint_area',uuid:'arena',pos:{x:0,y:0,z:0},rot:{x:0,y:0,z:0},originalScale:{x:10,y:.05,z:10}});
    const logic=g.constructionMenu.logicSystem;
    logic.gameConfig.sequences=[
      {id:'erase',type:'emit_signal',next:'read'},
      {id:'read',type:'query',next:'test'},
      {id:'test',type:'condition',next:'ok',alternate:'bad'},
      {id:'ok',type:'emit_signal',signalName:'ganador'},
      {id:'bad',type:'emit_signal',signalName:'error'}
    ];
    logic.configPanel.render();
  });
  const select=(id:string)=>flow.locator('[data-id="'+id+'"] b').click();
  await select('erase');
  await flow.getByLabel('Objeto de la señal').selectOption('paint:arena');
  await flow.getByLabel('Afectar a').selectOption('default');
  await flow.getByLabel('Acción de pintura').selectOption('random');
  await expect(flow.getByLabel('Porcentaje a quitar')).toHaveValue('50');
  await select('read');
  await flow.getByLabel('Consultar datos de').selectOption('paint:arena');
  await select('test');
  await flow.getByLabel('Comprobar',{exact:true}).selectOption('query');
  await flow.getByLabel('Ámbito').selectOption('default');
  await flow.getByLabel('Dato',{exact:true}).selectOption('leads');
  const before=await page.evaluate(()=>{
    const g=(window as any).game;
    const map=JSON.parse(JSON.stringify(g.saveMap()));
    g.loadMap(map);
    const grid=g.paintSystem.grid;
    grid.apply({x:0,y:0,z:0,role:'default',radius:1,splatter:0,color:'#2299aa',expires:0,floor:true});
    return grid.totals.get('default');
  });
  await menu.getByTitle('Iniciar Simulación',{exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>(window as any).game.roomDay.flow?.heard.map(([id]:any)=>id))).toEqual(['pintura_actualizada','ganador']);
  expect(await page.evaluate(()=>(window as any).game.paintSystem.grid.totals.get('default'))).toBe(Math.floor(before/2));
  await select('read');
  await expect(flow.locator('.mf-reading')).toContainText('★');
});

test('Play shares paint erasure and both query snapshots across two peers',async({page,context})=>{
  const {data,room,join,errors}=await playFixture(page,context);
  const role=data.objects[0].logicProperties.roleId;
  data.objects.push({type:'paint_area',uuid:'arena',pos:{x:0,y:0,z:0},rot:{x:0,y:0,z:0},originalScale:{x:10,y:.05,z:10}});
  const query={source:'paint',id:'arena'};
  data.gameConfig.sequences=[
    {id:'before',type:'query',query,next:'wait'},
    {id:'wait',type:'condition',condition:'query',conditionMode:'wait',queryId:'before',field:'participates',role,next:'clean'},
    {id:'clean',type:'emit_signal',signalName:'clean',paint:{area:'arena',role,percent:50},next:'after'},
    {id:'after',type:'query',query,next:'stay'},
    {id:'stay',type:'time_wait',duration:120}
  ];
  const a=await join();
  await expect(a.locator('#play-room-status')).toContainText('mínimo 2');
  const b=await join();
  for(const tab of [a,b]) await tab.waitForFunction(()=>(window as any).game.roomDay.flow?.readings?.length===1);
  await a.evaluate(()=>{
    const socket=(window as any).game.networkManager.socket;
    socket.send(JSON.stringify({type:'playerShoot',projectileType:'liquid',paintRole:'wrong',paintShot:50,
      startPos:{x:0,y:1,z:0},direction:{x:0,y:-1,z:0},liquid:{radius:1,splatter:0},damage:0}));
    socket.send(JSON.stringify({type:'paintContact',paintShot:50,ordinal:1,x:0,y:0,z:0,nx:0,ny:1,nz:0,floor:true}));
  });
  const check=async(tab:typeof a)=>{
    await tab.waitForFunction(()=>(window as any).game.roomDay.flow?.readings?.length===2);
    return tab.evaluate(()=>{
      const g=(window as any).game;
      return {readings:g.roomDay.flow.readings,heard:g.roomDay.flow.heard,totals:[...g.paintSystem.grid.totals],
        mask:[...g.paintSystem.grid.tiles.values()].map((t:any)=>t.cells.map(Boolean))};
    });
  };
  const before=await check(a);
  expect(await check(b)).toEqual(before);
  const first=before.readings[0][1].values.area*64;
  expect(first).toBeGreaterThan(0);
  expect(before.totals).toEqual([[role,Math.floor(first/2)]]);
  expect(before.readings[1][1].values.area*64).toBe(Math.floor(first/2));
  expect(before.heard.map(([s,n]:any)=>[s,n])).toEqual([['clean',1]]);
  expect([...room.paint.get('<Play>arena')!.grid.totals]).toEqual(before.totals);
  expect(errors).toEqual([]);
  await a.close();await b.close();
});

test('dragging real items copies exact properties to role slots and follows HUD capacity', async ({page,context},info)=>{
  const {data,join,errors}=await playFixture(page,context);
  const role=data.objects[0].logicProperties.roleId;
  page.on('pageerror',e=>errors.push(e.message));
  await page.keyboard.press('e');
  const original=await page.evaluate(id=>{
    const g=(window as any).game,cm=g.constructionMenu;
    const base=cm.libraryItems.find((i:any)=>i.id==='gun_pistol');
    for (let i=5;i<=6;i++) {
      const gun=base.clone();
      gun.damage=31+i;
      gun.projectileType='liquid';
      gun.liquid={...gun.liquid,color:'#3399ff',radius:1.75,splatter:.85};
      gun.handOffset.set(.5,1,2);
      g.inventoryManager.setItem(i,gun);
    }
    g.inventoryManager.slots[0].logicProperties={triggerSignals:[{name:'puerta'}],speed:4};
    cm.playerConfigPanel.selectedProfileId=id;
    cm.tabPlayerConfig.click();
    return [g.inventoryManager.slots[6].uid,g.inventoryManager.slots[0].uuid];
  },role);
  const panel=page.getByRole('region',{name:'Inventario inicial'});
  const bar=page.locator('.vp-hotbar-slot');
  const slots=panel.locator('.inventory-slot');
  const resize=async(n:number)=>{
    await page.getByRole('button',{name:'Editar HUD e Inventario'}).click();
    const editor = page.locator('.vp-hud-window');
    await editor.locator('.vp-hud-layer').filter({hasText:'Inventario'}).first().click({timeout:4000});
    const count=editor.getByRole('slider',{name:'Ranuras'});
    await count.fill(String(n),{timeout:4000});
    await expect(page.locator('[data-ui-stage=preview] .vp-hotbar-slot')).toHaveCount(n);
    await page.getByRole('button',{name:'Guardar y Salir'}).click();
    await expect(slots).toHaveCount(n);
    await panel.scrollIntoViewIfNeeded();
  };
  await resize(10);
  await expect(bar).toHaveCount(9);
  await bar.nth(6).dragTo(slots.nth(9),{timeout:5000});
  await expect(slots.nth(9).locator('img')).toHaveCount(1);
  await bar.first().dragTo(slots.nth(1),{timeout:5000});
  await expect(panel.locator('output')).toHaveText('2 / 10');
  expect(await slots.evaluateAll(cells=>new Set(cells.map(c=>(c as HTMLElement).offsetTop)).size)).toBe(1);
  await expect(slots.nth(1)).toHaveClass(/active/);
  await page.screenshot({path:info.outputPath('role-inventory.png')});
  await bar.nth(6).dragTo(slots.first());
  await expect(panel.locator('output')).toHaveText('3 / 10');
  await panel.getByRole('button',{name:'Quitar'}).click();
  await expect(slots.first().locator('img')).toHaveCount(0);
  await resize(3);
  await expect(panel.locator('output')).toHaveText('1 / 3');
  await resize(10);
  await expect(slots.nth(9).locator('img')).toHaveCount(1);
  const saved=await page.evaluate(()=>{
    const g=(window as any).game,src=g.inventoryManager.slots;
    src[6].liquid.radius=.15;
    src[0].logicProperties.triggerSignals[0].name='cambiado';
    return {config:JSON.parse(JSON.stringify(g.saveMap().playerConfig)),ids:[src[6].uid,src[0].uuid]};
  });
  expect(saved.ids).toEqual(original);
  data.playerConfig=saved.config;
  const kit=data.playerConfig.profiles.find(r=>r.id===role).initialInventory.slots;
  expect(kit[9]).toMatchObject({damage:37,liquid:{radius:1.75,splatter:.85,color:'#3399ff'},handOffset:{x:.5,y:1,z:2}});
  expect(kit[1]).toMatchObject({type:'wall',logicProperties:{triggerSignals:[{name:'puerta'}]}});
  expect(kit[1].uuid).toBeUndefined();
  Object.assign(data.gameConfig.serverSettings,{lobbyMode:false,minPlayers:1});
  const tab=await join();
  await tab.waitForFunction(()=>(window as any).game?.roomDay?.flow?.heard?.some(([id]:any)=>id==='go'),null,{timeout:10000});
  await expect(tab.locator('.vp-hotbar-slot')).toHaveCount(10);
  await tab.keyboard.press('0');
  const result=await tab.evaluate(()=>{
    const inv=(window as any).game.inventoryManager,gun=inv.getCurrentItem(),wall=inv.slots[1];
    return {size:inv.capacity,index:inv.currentSlotIndex,damage:gun.damage,radius:gun.liquid?.radius,
      hand:gun.handOffset?.toArray(),gunUid:gun.uid,wall:wall.logicProperties.triggerSignals[0].name,wallId:wall.uuid};
  });
  expect(result).toMatchObject({size:10,index:9,damage:37,radius:1.75,hand:[.5,1,2],wall:'puerta'});
  expect(result.gunUid).not.toEqual(original[0]);
  expect(result.wallId).not.toEqual(original[1]);
  expect(errors).toEqual([]);
  await tab.close();
});

test('camera block selects a studio profile and restores the role on Stop', async ({page}) => {
  await page.waitForFunction(() => (window as any).game.interaction.state === 'gameplay');
  await page.keyboard.press('e');
  const menu = page.locator('#construction-menu');
  await menu.getByText('Config Partida', {exact:true}).click();
  const flow = menu.locator('.match-flow');
  await flow.getByRole('button', {name:'Cámara',exact:true}).click();
  await flow.getByLabel('Perfil de cámara').selectOption('standard');
  await flow.getByRole('button',{name:'Abrir Cámaras'}).click();
  await expect(menu.getByRole('button',{name:'Cámaras',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Volver al mapa',exact:true}).click();
  await menu.getByRole('button',{name:'Secuencias Lógicas'}).click();
  await expect(flow.getByLabel('Perfil de cámara')).toHaveValue('standard');
  await flow.getByRole('button',{name:'Tiempo',exact:true}).click();
  await menu.getByTitle('Iniciar Simulación',{exact:true}).click();
  const camera = () => page.evaluate(() => (window as any).game.playerConfigManager.lastCameraResolution?.source);
  await expect.poll(camera).toBe('sequence');
  await menu.getByTitle('Detener / Reiniciar').click();
  await expect.poll(camera).not.toBe('sequence');
});

test('biome weather and rock settings round trip through the editor and Play without rebuilding terrain', async ({page,context})=>{
  const errors:string[]=[];
  const listen=(tab:import('@playwright/test').Page)=>{
    tab.on('pageerror',e=>errors.push(e.message));
    tab.on('console',m=>{if(/\[Shader\]|VALIDATE_STATUS|INVALID_FRAMEBUFFER|Shader Error/.test(m.text()))errors.push(m.text());});
  };
  listen(page);
  await page.keyboard.press('e');
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Entorno',{exact:true}).click();
  const panel=menu.getByRole('region',{name:'Terreno procedural'});
  await panel.getByLabel('Paisaje predefinido').selectOption('Selva tropical');
  await panel.getByRole('button',{name:'Aplicar paisaje'}).click();
  await panel.getByText('Clima y naturaleza por bioma',{exact:true}).click();
  const biome=panel.locator('.biome-panel');
  await expect(biome.getByLabel('Activar clima del bioma')).toBeChecked();
  await page.waitForFunction(()=> (window as any).game.proceduralTerrain.chunks.size>0);
  await page.evaluate(()=>{
    const t=(window as any).game.proceduralTerrain;
    (window as any).firstChunk=[...t.chunks.values()][0];
  });
  await biome.getByRole('button',{name:'Tormenta eléctrica'}).click();
  await page.waitForFunction(()=> (window as any).game.proceduralTerrain.weather.current?.mode==='storm');
  expect(await page.evaluate(()=>{
    const t=(window as any).game.proceduralTerrain;
    return [...t.chunks.values()].includes((window as any).firstChunk) && t.weather.surface.value.x>0 &&
      t.group.getObjectByName('Lluvia')?.visible;
  })).toBe(true);
  await biome.getByRole('button',{name:'Mezcla',exact:true}).click();
  await biome.getByRole('slider',{name:'Bambú'}).fill('61');
  await biome.getByRole('button',{name:'Rocas',exact:true}).click();
  await biome.getByLabel('Caras por roca').selectOption('180');
  const saved=await page.evaluate(()=>JSON.parse(JSON.stringify((window as any).game.saveMap())));
  expect(saved.environmentConfig.proceduralTerrain.mixtures['Selva tropical']).toMatchObject({bamboo:61,rock:{faces:180}});
  await biome.getByRole('button',{name:'Clima',exact:true}).click();
  await biome.getByLabel('Activar clima del bioma').uncheck();
  await page.waitForFunction(()=>{
    const g=(window as any).game;
    return !g.proceduralTerrain.group.getObjectByName('Clima local') && !g.sceneManager.skyMesh.material.uniforms.climateSky.value.x;
  });
  const viewer=await context.newPage();
  listen(viewer);
  await viewer.routeWebSocket(/:4178\/\?token=/, socket=>socket.send(JSON.stringify({type:'connected'})));
  await viewer.route('**/api/**',route=>route.fulfill({json:{}}));
  await viewer.route('**/play/E2E',r=>r.fulfill({contentType:'text/html',body:html.replace("mode: 'editor'","mode: 'play'")}));
  await viewer.goto('/play/E2E',{waitUntil:'domcontentloaded'});
  await viewer.waitForFunction(()=>!!(window as any).game?.environmentConfig);
  await viewer.evaluate(data=>(window as any).game.loadMap(data),saved);
  await viewer.waitForFunction(()=>{
    const t=(window as any).game.proceduralTerrain;
    return t.weather.current?.mode==='storm'&&t.group.getObjectByName('bamboo')&&t.group.getObjectByName('Lluvia')?.visible;
  });
  expect(errors).toEqual([]);
});

test('open world paints weighted regions, supports 3D and saves independent celestial styles', async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/VALIDATE_STATUS|Shader Error|INVALID_OPERATION/.test(m.text()))errors.push(m.text())});
  // Direct setup avoids racing the editor's initial keyboard focus under load.
  const openSettings=()=>page.evaluate(()=>{
    const menu=(window as any).game.constructionMenu;
    if(!menu.isVisible)menu.toggle();
  });
  await openSettings();
  const menu=page.locator('#construction-menu');
  await menu.getByText('Config Entorno',{exact:true}).click();
  const panel=menu.getByRole('region',{name:'Terreno procedural'});
  await panel.getByLabel('Paisaje predefinido').selectOption('Desierto');
  await panel.getByRole('button',{name:'Aplicar paisaje'}).click();
  await expect(panel.getByLabel('Rodadoras con viento fuerte o tormenta')).toBeChecked();
  await panel.getByLabel('Mundo abierto',{exact:true}).check();
  await panel.getByLabel('Selva tropical',{exact:true}).check();
  await panel.getByLabel('Peso de Selva tropical').fill('90');
  await panel.getByLabel('Peso de Selva tropical').press('Tab');
  await panel.getByLabel('Bioma del pincel').selectOption('Selva tropical');
  await panel.getByRole('button',{name:'Pintar en mapa'}).click();
  const canvas=panel.locator('canvas').first();
  await canvas.click();
  const read=()=>page.evaluate(()=>JSON.parse(JSON.stringify((window as any).game.saveMap().environmentConfig)));
  const map=await read();
  expect(map.proceduralTerrain.world.weights['Selva tropical']).toEqual(90);
  expect(map.proceduralTerrain.strokes.at(-1)).toMatchObject({tool:'biome',landscape:'Selva tropical'});
  await panel.getByRole('button',{name:'Pintar en 3D'}).click();
  await expect(page.getByLabel('Bioma 3D',{exact:true})).toHaveValue('Selva tropical');
  await page.getByLabel('Bioma 3D',{exact:true}).selectOption('Desierto');
  await page.keyboard.press('Escape');
  await expect(page.locator('#terrain-world-tools')).toHaveCount(0);
  await openSettings();
  const sun=menu.getByLabel('Estilo del Sol',{exact:true});
  await sun.evaluate(el=>{for(let p=el.parentElement;p;p=p.parentElement)if(p instanceof HTMLDetailsElement)p.open=true});
  for(const style of ['poly','anime','fantasy','realistic']){
    await sun.selectOption(style);
    await menu.getByLabel('Estilo de la Luna').selectOption(style);
    await page.waitForFunction(s=>(window as any).game.environmentConfig.celestial.sun===s,style);
  }
  await menu.getByLabel('Rayos solares',{exact:true}).uncheck();
  await menu.getByLabel('Fases con los días del juego').uncheck();
  await menu.getByLabel('Fase inicial (%)').fill('25');
  const saved=await read();
  expect(saved.celestial).toMatchObject({sun:'realistic',phase:25,rays:false,autoPhase:false});
  expect(saved.proceduralTerrain.strokes).toEqual(map.proceduralTerrain.strokes);
  expect(errors).toEqual([]);
});

test('RIFT casts from slot five, cancels, synchronizes real ground with a late editor and resets',async({page,context})=>{
  const {connect,errors,close}=await dayTestSocket(page);
  try{
    await connect(page);
    const read=(p:typeof page)=>p.evaluate(()=>{
      const g=(window as any).game;
      return {active:!!g.rifts.holding,cuts:g.rifts.cuts.length,keys:g.rifts.key,fx:g.rifts.live.size,
        channel:!!g.sceneManager.scene.getObjectByName("RIFT · cauce"),floor:g.groundColliders[0]?.isEnabled(),
        limit:g.inventoryManager.getCurrentItem()?.rift?.length,
        saved:g.saveMap().environmentConfig.proceduralTerrain.strokes.length}
    })
    await page.evaluate(()=>{const m=(window as any).game.constructionMenu;if(!m.isVisible)m.toggle()});
    await page.getByText("Librería de Objetos",{exact:true}).click();
    await page.getByText("Magia · RIFT",{exact:true}).click();
    const direct=page.getByLabel("RIFT · Daño",{exact:true});
    await expect(direct).toHaveAttribute('type','number');
    await expect(direct).toHaveValue('100');
    await direct.fill("97");
    await page.getByLabel("RIFT · Longitud · m").fill("29");
    await expect(page.getByText("Río y cascada",{exact:true})).toHaveCount(0);
    await page.getByLabel("RIFT · Profundidad · m").fill("0.1");
    await page.getByText("Impactos en jugadores",{exact:true}).click();
    await page.getByLabel("RIFT · Tope de daño por golpe").fill("22");
    await page.getByText('Escombros físicos',{exact:true}).click();
    await page.getByLabel("RIFT · Duración · s").fill("20");
    await page.getByLabel("RIFT · Máx. de fragmentos").fill("4");
    await page.getByLabel("RIFT · Pulso de onda y color · %").fill("75");
    await page.getByRole('button',{name:"Equipar",exact:true}).first().click();
    await page.evaluate(()=>{const m=(window as any).game.constructionMenu;if(m.isVisible)m.toggle()});
    await page.keyboard.press("5");
    expect((await read(page)).limit).toBe(29);
    const kit=await page.evaluate(async()=>{
      const g=(window as any).game;
      const {itemTemplate,equipInitialInventory}=await import('/src/client/items/InitialInventory.ts');
      const {roomRules}=await import('/src/client/platform/roomMaps.ts');
      const equipped=g.inventoryManager.getCurrentItem();
      const role={id:"mage",initialInventory:{slots:[null,null,null,null,itemTemplate(equipped)],restock:true}};
      const rules=roomRules({objects:[],playerConfig:{profiles:[role]}});
      const inventoryManager={slots:Array(5).fill(null),updateUI(){}};
      equipInitialInventory({gameMode:"play",playerConfigManager:{getProfile:()=>role},inventoryManager});
      const spell=inventoryManager.slots[4];
      return {role:rules.riftKits?.[0]?.role,slot:rules.riftKits?.[0]?.slot,length:rules.riftKits?.[0]?.settings.length,
        independent:spell.uid!==equipped.uid,canCast:typeof spell.use==="function",equipped:spell.rift.length};
    });
    expect(kit).toEqual({role:"mage",slot:4,length:29,independent:true,canCast:true,equipped:29});
    const click=(button:number,down:boolean)=>page.evaluate(({button,down})=>{
      const g=(window as any).game;
      g.sceneManager.renderer.domElement.dispatchEvent(new MouseEvent(down?'mousedown':'mouseup',{bubbles:true,button,clientX:640,clientY:400}));
    },{button,down});
    await click(0,true);
    expect((await read(page)).active).toBe(true);
    await click(2,true);await click(2,false);await click(0,false);
    expect(await read(page)).toMatchObject({active:false,cuts:0,floor:true});
    await page.evaluate(()=>{
      const g=(window as any).game;
      const dir=g.sceneManager.camera.getWorldDirection(g.character.getPosition()).setY(0).normalize();
      const p=g.character.getPosition().addScaledVector(dir,13).setY(1);
      const scene=g.sceneManager.scene;
      g.inventoryManager.slots[0].spawnObjectFromData(scene,g.world,p,{x:0,y:0,z:0});
      g.testWall=scene.children.findLast((o:any)=>o.userData.mapObjectType==="wall");
    });
    const wall=()=>page.evaluate(()=>{
      const w=(window as any).game.testWall;
      return [w.visible,w.userData.rigidBody.isEnabled()];
    });
    expect(await wall()).toEqual([true,true]);
    await click(0,true);await click(0,false);
    await page.waitForFunction(()=>(window as any).game.rifts.key!=='');
    const first=await read(page);
    expect(first).toMatchObject({cuts:1,channel:true,floor:false,saved:0});
    expect(await wall()).toEqual([false,false]);
    const rubble=(p:typeof page)=>p.evaluate(()=>{
      const g=(window as any).game,r=g.rifts;
      const batch:any=Array.from(r.physics.batches.values())[0];
      const body=batch?.chunks[0].body;
      return {count:r.physics.count,dynamic:body?.isDynamic(),driver:batch?.driver,own:g.networkManager.playerId,
        direct:r.cuts[0]?.damage,depth:r.cuts[0]?.depth,maxDamage:r.cuts[0]?.impactMaxDamage,life:r.cuts[0]?.debrisLife,pulse:r.cuts[0]?.pulse};
    });
    await expect.poll(()=>rubble(page)).toMatchObject({count:4,dynamic:true,life:20,pulse:75});
    const host=await rubble(page);
    const viewer=await context.newPage();
    await openEditor(viewer);
    const remoteWall=()=>viewer.evaluate(()=>{
      const w=(window as any).game.sceneManager.scene.children.findLast((o:any)=>o.userData.mapObjectType==='wall');
      return [w?.visible,w?.userData.rigidBody?.isEnabled()];
    });
    await connect(viewer);
    await expect.poll(remoteWall).toEqual([false,false]);
    await expect.poll(()=>rubble(viewer)).toMatchObject({count:4,dynamic:false,driver:host.own,direct:97,depth:0.1,maxDamage:22});
    // Visibility handoff keeps the current chunks, without replaying the explosion.
    await page.evaluate(()=>(window as any).game.networkManager.syncMatch(true));
    await expect.poll(()=>rubble(viewer)).toMatchObject({count:4,dynamic:true});
    await page.evaluate(()=>(window as any).game.networkManager.syncMatch(false));
    await expect.poll(()=>rubble(page)).toMatchObject({count:4,dynamic:false});
    await expect.poll(async()=>await read(viewer)).toMatchObject({cuts:1,keys:first.keys,fx:0,channel:true,floor:false,saved:0});
    await page.evaluate(()=>(window as any).game.rifts.restore());
    await expect.poll(wall).toEqual([true,true]);
    await expect.poll(remoteWall).toEqual([true,true]);
    for(const tab of [page,viewer])await expect.poll(()=>rubble(tab)).toMatchObject({count:0});
    await expect.poll(async()=>await read(viewer)).toMatchObject({cuts:0,fx:0,channel:false,floor:true});
    expect(errors).toEqual([]);
  }finally{close()}
});

test('RIFT broadcasts held aim, cancels it without digging and keeps one shared intersection',async({page,context})=>{
  test.setTimeout(90000);
  const {connect,errors,close}=await dayTestSocket(page);
  const other=await context.newPage();
  try{
    const graphics:string[]=[];
    for(const tab of [page,other])tab.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|GL_INVALID/.test(m.text()))graphics.push(m.text())});
    await connect(page);
    await openEditor(other);
    await connect(other);
    await other.waitForFunction(()=>(window as any).game.networkManager.remotePlayers.size===1);
    for(const tab of [page,other]){
      await tab.keyboard.press('5');
      await tab.evaluate(()=>{
        const g=(window as any).game;
        g.inventoryManager.selectSlot(4);
        g.constructionMenu.isVisible&&g.constructionMenu.toggle();
      });
    }
    const action=(tab:typeof page,key:string)=>tab.evaluate(key=>{
      const g=(window as any).game;
      g.rifts[key](g.inventoryManager.getCurrentItem());
    },key);
    const state=(tab:typeof page)=>tab.evaluate(()=>{
      const g=(window as any).game,r=g.rifts;
      return {aim:r.previews.size,held:!!r.holding, lens:!!r.lens, keys:r.key,
        channels:g.sceneManager.scene.children.filter((m:any)=>m.name==='RIFT · cauce').length};
    });
    await action(page,'begin');
    await expect.poll(()=>state(other)).toMatchObject({aim:1,held:false,lens:false,keys:''});
    await action(page,'cancel');
    await expect.poll(()=>state(other)).toMatchObject({aim:0,keys:''});
    await action(page,'begin');
    await expect.poll(()=>state(other)).toMatchObject({aim:1});
    await action(page,'release');
    await expect.poll(()=>state(other)).toMatchObject({aim:0,channels:1});
    // Another player can release while the first one's presentation is still running.
    await action(other,'begin');
    await action(other,'release');
    await page.waitForFunction(()=>(window as any).game.rifts.key.split(',').length===2);
    const final=await state(page);
    await expect.poll(()=>state(other)).toMatchObject({keys:final.keys,channels:1,aim:0});
    await action(page,'restore');
    await expect.poll(()=>state(other)).toMatchObject({keys:'',channels:0,lens:false});
    expect(errors).toEqual([]);
    expect(graphics).toEqual([]);
  }finally{close()}
});

test('RIFT keeps the caster pixels intact through the impact and pulses only the surroundings',async({page})=>{
  await page.keyboard.press('5');
  const result=await page.evaluate(async()=>{
    const {RiftLens}=await import('/src/client/magic/RiftShaders.ts');
    const g=(window as any).game,sm=g.sceneManager,r=sm.renderer,cam=sm.camera;
    const avatar=g.character.getActiveModelGroup(),parent=avatar.parent;
    const center=avatar.position.clone();center.y+=1.28;
    cam.position.copy(center);cam.position.z+=4;cam.lookAt(center);cam.updateMatrixWorld();
    const lens=new RiftLens(g),gl=r.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const frame=()=>{
      const data=new Uint8Array(w*h*4);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
      return data;
    };
    const render=(time:number,clock:number,pulse:number)=>{
      r.clear();r.render(sm.scene,cam);
      const before=frame();
      lens.set(center.clone().project(cam),time,1,clock,pulse);
      lens.render(r,cam.aspect);
      return {before,after:frame()};
    };
    const hit=render(.57,30,.8);
    const a=render(-1,30,.9),b=render(-1,30.42,.9),c=render(-1,30,0),d=render(-1,30.42,0);
    let altered=0,waves=0,steady=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4;
      if(Math.abs(x-w/2)<3&&Math.abs(y-h/2)<3)
        for(let j=i;j<i+3;j++)if(hit.before[j]!==hit.after[j])altered++;
      if(Math.abs(a.after[i]-b.after[i])>2)waves++;
      if(Math.abs(c.after[i]-d.after[i])>2)steady++;
    }
    lens.dispose();
    return {altered,waves,steady,attached:avatar.parent===parent,valid:avatar.visible&&!!parent};
  });
  expect(result).toMatchObject({altered:0,steady:0,attached:true,valid:true});
  expect(result.waves).toBeGreaterThan(100);
});

test('RIFT charges a repeated debris contact once, with one push and no echo or replay',async({page,context})=>{
  const {connect,errors,close}=await dayTestSocket(page);
  const other=await context.newPage();
  try{
    await connect(page);
    await openEditor(other);
    await connect(other);
    const victim=await other.evaluate(()=>{
      const g=(window as any).game,ch=g.character;
      ch.noClip=false;
      ch.setStats({maxHealth:100});
      const push=ch.applyImpulse.bind(ch),send=g.networkManager.sendPlayerHit.bind(g.networkManager);
      g.rockHits={push:0,reports:0};
      ch.applyImpulse=(v:any)=>{g.rockHits.push++;push(v)};
      g.networkManager.sendPlayerHit=(...args:any[])=>{g.rockHits.reports++;send(...args)};
      return g.networkManager.playerId;
    });
    await page.waitForFunction(id=>(window as any).game.networkManager.remotePlayers.has(id),victim);
    await page.evaluate(()=>{
      const net=(window as any).game.networkManager;
      net.sendPlayerAction('riftCast',{dx:0,dz:-1,tilt:0,rift:{damage:0,debrisMass:4,impactMaxDamage:9}});
    });
    await page.waitForFunction(()=>(window as any).game.rifts.key!=='');
    await page.evaluate(id=>{
      const g=(window as any).game,net=g.networkManager,cut=g.rifts.cuts[0];
      const p=net.remotePlayers.get(id).targetPosition;
      net.sendPlayerAction('riftDebris',{id:cut.id,pose:[Math.round(100*(p.x-cut.x)),Math.round(100*(p.y+.9-cut.y)),Math.round(100*(p.z-cut.z)),0,0,0,1000],shape:[50,50,50,1]});
      for(let i=0;i<3;i++)net.sendPlayerAction('riftContact',{id:cut.id,shard:0,victim:id,velocity:[1000,0,0]});
    },victim);
    const health=()=>other.evaluate(()=>{
      const g=(window as any).game;
      return {...g.rockHits,hp:g.character.currentHealth};
    });
    await expect.poll(health).toEqual({hp:91,push:1,reports:0});
    await other.evaluate(()=>{
      const n=(window as any).game.networkManager;
      n.syncMatch(true);n.syncMatch(false);
    });
    await other.waitForFunction(()=>!(window as any).game.networkManager.awaitingMatch);
    expect(await health()).toEqual({hp:91,push:1,reports:0});
    expect(errors).toEqual([]);
  }finally{close()}
});

test('RIFT raises a walking player on the moving preview and lowers them when aim turns',async({page})=>{
  await page.keyboard.press('5');
  const paths=await page.evaluate(async()=>{
    const g=(window as any).game,player=g.character,rift=g.rifts;
    g.inventoryManager.selectSlot(4);
    if(g.constructionMenu.isVisible)g.constructionMenu.toggle();
    player.noClip=false;player.isFlying=false;
    const {RiftRidge}=await import('/src/client/magic/RiftRidge.ts');
    const {makeRift}=await import('/server/shared/rift.ts');
    const ridge=new RiftRidge();
    const c=makeRift('preview','peer',0,{x:0,y:0,z:0},{dx:0,dz:-1,tilt:0},{ridgeHeight:1.5})!;
    rift.previews.set('peer',{ridge,dispose(){}});
    const body=player.rigidBody;
    const start={x:5.1,y:0.05,z:-23.5};
    body.setTranslation(start,true);body.setNextKinematicTranslation(start);
    const heights=[];
    for(let i=0;i<100;i++){
      if(i===45){c.dx=1;c.dz=0;}
      ridge.update(c,null,0,i/60,1);
      player.update(1/60,g.inputManager,[]);
      g.world.step();heights.push(body.translation().y);
    }
    rift.previews.clear();
    return [Math.max(...heights.slice(0,45)),heights[99],rift.cuts.length];
  });
  expect(paths[0]).toBeGreaterThan(1);
  expect(paths[1]).toBeLessThan(.15);
  expect(paths[2]).toBe(0);
});

test('RIFT drops just the unsupported prefab instance, shatters it and restores its original bodies',async({page})=>{
  const result=await page.evaluate(async()=>{
    const {makeRift}=await import('/server/shared/rift.ts');
    const g=(window as any).game,scene=g.sceneManager.scene,r=g.rifts,wall=g.inventoryManager.slots[0];
    const objects=[[-3,1.5,1,3],[3,1.5,1,3],[0,3.5,9,1],[0,5.5,1,1]].map(([x,y,w,h],i)=>({
      uuid:'piece-'+i,parentId:'root',type:'wall',pos:{x,y,z:0},scale:{x:w,y:h,z:1}
    }));
    const hierarchy=[{id:'root',name:'House',type:'group',order:0,isGroup:true},
      ...objects.map((o,order)=>({id:o.uuid,name:o.uuid,type:o.type,order,parentId:'root',isGroup:false}))];
    const copies=[0,15].map(x=>{
      const meshes:any[]=[];
      g.prefabManager.instantiatePrefab({objects,hierarchy,name:'House'},'house',1,{x,y:0,z:-18},null,(part:any)=>{
        wall.scale=part.scale;
        wall.spawnObjectFromData(scene,g.world,part.pos,{x:0,y:0,z:0});
        const mesh=scene.children.findLast((o:any)=>o.userData.mapObjectType==='wall');
        mesh.userData.uuid=part.uuid;
        meshes.push(mesh);
      });
      return meshes;
    });
    let now=300000;
    r.now=()=>now;
    const cut=makeRift('house-hit',g.networkManager.playerId??'self',now,{x:0,y:1,z:0},{dx:0,dz:-1,tilt:0},{damage:0});
    r.receive({type:'riftState',cuts:[cut],live:cut!.id});
    now+=540;r.update();
    const visible=()=>copies.map(list=>list.filter(o=>o.visible&&o.userData.rigidBody.isEnabled()).length);
    const during=visible(),fall=scene.getObjectByName('RIFT · caída de prefab');
    const size=fall?.children.length,initial=fall?.position.y;
    for(let i=0;i<14;i++){g.world.step();now+=1000/60;r.update()}
    const lowered=fall?.position.y<initial;
    for(let i=0;i<82;i++){g.world.step();now+=1000/60;r.update()}
    const fragments=r.physics.count;
    r.clear();
    return {during,size,lowered,fragments,restored:visible(),remaining:r.physics.count,removed:!fall?.parent};
  });
  expect(result).toEqual({during:[0,4],size:4,lowered:true,fragments:12,restored:[4,4],remaining:0,removed:true});
});

test('RIFT moves its light with the hands, slows touch and walking only during charge, and restores camera and speed',async({page})=>{
  await page.keyboard.press('5');
  const outcome=await page.evaluate(()=>{
    const g=(window as any).game,r=g.rifts,cc=g.cameraController,inv=g.inventoryManager;
    if(g.constructionMenu.isVisible)g.constructionMenu.toggle();
    inv.selectSlot(4);
    cc.uiCheckCallback=()=>false;cc.isPaused=false;cc.isUIOpen=false;cc.isFirstPerson=true;
    const item=inv.getCurrentItem();
    Object.assign(item.rift,{turnSlow:75,walkSlow:60,shake:100});
    cc.fpYaw=0;cc.handleTouchLook(15,0);
    const baseline=cc.fpYaw;
    cc.fpYaw=0;
    let now=70000;r.now=()=>now;
    r.begin(item);now+=1200;r.update();
    cc.handleTouchLook(15,0);
    const turn=cc.fpYaw/baseline,walk=r.walkScale;
    const aura=r.holding.effect.aura;
    const pulse=aura.palms[0].clone();
    g.character.polygonModelSkin.leftArmGroup.position.y+=.23;
    now+=16;r.update();
    const moves=pulse.distanceTo(aura.palms[0]);
    const visible=aura.mesh.visible;
    r.cancel();
    return {turn,walk,moves,visible,restored:[r.turnScale,r.walkScale],ground:r.cuts.length};
  });
  expect(outcome.turn).toBeCloseTo(.25);
  expect(outcome.walk).toBeCloseTo(.4);
  expect(outcome.visible).toBe(true);
  expect(outcome.moves).toBeGreaterThan(.2);
  expect(outcome.restored).toEqual([1,1]);
  expect(outcome.ground).toBe(0);
});

test('RIFT a falling roof physically destroys an adjacent wall outside the trench and restores it on reset',async({page})=>{
  const result=await page.evaluate(async()=>{
    const {makeRift}=await import('/server/shared/rift.ts');
    const g=(window as any).game,scene=g.sceneManager.scene,r=g.rifts,wall=g.inventoryManager.slots[0];
    const create=(x:number,y:number,w:number,h:number)=>{
      wall.scale={x:w,y:h,z:1};
      wall.spawnObjectFromData(scene,g.world,{x,y,z:-16},{x:0,y:0,z:0});
      return scene.children.findLast((o:any)=>o.userData.mapObjectType==='wall');
    };
    const foundation=create(0,3,1,6),roof=create(4,6.5,10,1),target=create(8,1,1.6,2);
    g.world.step();
    let now=500000;r.now=()=>now;
    const cut=makeRift('chain',g.networkManager.playerId??'self',now,{x:0,y:1,z:0},{dx:0,dz:-1,tilt:0},
      {damage:0,fallStrength:1,fallDensity:120,debrisPhysics:false});
    r.receive({type:'riftState',cuts:[cut],live:cut!.id});
    now+=550;r.update();
    const before=[foundation.visible,roof.visible,target.visible];
    for(let i=0;i<110;i++){g.world.step();now+=1000/60;r.update()}
    const after=[target.visible,target.userData.rigidBody.isEnabled(),cut!.crushed?.includes(target.userData.uuid)];
    r.clear();
    return {before,after,restored:[foundation,roof,target].every(o=>o.visible&&o.userData.rigidBody.isEnabled())};
  });
  expect(result).toEqual({before:[false,false,true],after:[false,false,true],restored:true});
});

test('RIFT shares a real roof impact and retains the crushed wall for a late editor',async({page,context})=>{
  const {connect,room,errors,close}=await dayTestSocket(page);
  try{
    await connect(page);
    const id=await page.evaluate(()=>{
      const g=(window as any).game,wall=g.inventoryManager.slots[0],scene=g.sceneManager.scene;
      const create=(x:number,y:number,w:number,h:number)=>{
        wall.scale={x:w,y:h,z:1};
        wall.spawnObjectFromData(scene,g.world,{x,y,z:-16},{x:0,y:0,z:0});
        return scene.children.findLast((o:any)=>o.userData.mapObjectType==='wall').userData.uuid;
      };
      create(0,3,1,6);create(4,6.5,10,1);
      return create(8,1,1.6,2);
    });
    const other=await context.newPage();
    await openEditor(other);await connect(other);
    const visible=(p:typeof page)=>p.evaluate(id=>{
      const g=(window as any).game;
      const obj=g.sceneManager.scene.children.find((m:any)=>m.userData.uuid===id);
      return [obj?.visible,obj?.userData.rigidBody?.isEnabled()];
    },id);
    await expect.poll(()=>visible(other)).toEqual([true,true]);
    await page.evaluate(()=>{
      const g=(window as any).game;
      g.networkManager.sendPlayerAction('riftCast',{dx:0,dz:-1,tilt:0,rift:{fallDensity:120,damage:0,fallStrength:1,debrisPhysics:false}});
    });
    await expect.poll(()=>room.rifts.get('E2E')?.snapshot().cuts[0]?.crushed,{timeout:8500}).toContain(id);
    for(const p of [page,other])await expect.poll(()=>visible(p)).toEqual([false,false]);
    const late=await context.newPage();
    await openEditor(late);await connect(late);
    await expect.poll(()=>visible(late)).toEqual([false,false]);
    await page.evaluate(()=>(window as any).game.rifts.restore());
    for(const p of [page,other,late])await expect.poll(()=>visible(p)).toEqual([true,true]);
    expect(errors).toEqual([]);
  }finally{close()}
});

test('Astral sword equips from library, keeps six impact modes, dashes laterally and casts rain',async({page})=>{
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.text().includes('Shader Error'))errors.push(m.text())});
 await page.evaluate(()=>{const m=(window as any).game.constructionMenu;if(!m.isVisible)m.toggle()});
 await page.getByText('Librería de Objetos',{exact:true}).click();
 await page.getByText('Espada · Defensa astral',{exact:true}).click();
 const panel=page.locator('details').filter({has:page.getByText('Espada · Defensa astral',{exact:true})}).last();
 const select=panel.getByRole('combobox',{name:'Impact Frames',exact:true});
 await expect(select.locator('option')).toHaveCount(9);
 await select.selectOption('custom');
 await panel.getByRole('button',{name:'Añadir estilo',exact:true}).click()
 await panel.getByLabel('Estilo 3',{exact:true}).selectOption('negative')
 await expect(panel.getByLabel('Fotogramas 3')).toHaveAttribute('max','2')
 await panel.getByRole('combobox',{name:'Impact Frames',exact:true}).selectOption('electric');
 await panel.getByRole('button',{name:'Equipar',exact:true}).click();
 await page.evaluate(async()=>{
   const g=(window as any).game;
   g.constructionMenu.toggle();await g.blade.effects.preload()
 });
 await expect(page.getByRole('button',{name:'Lluvia astral'})).toBeVisible();
 const outcome=await page.evaluate(()=>{
   const g=(window as any).game,fx=g.impacts,sm=g.sceneManager,c=g.character;
   const selected=g.inventoryManager.getCurrentItem();
   const styles=['manga','red','ink','critical','negative','electric']
   const draws=styles.map(style=>{
     fx.clear();fx.play({stopMs:45,beats:[{style,frames:3}]});
     sm.update(false);
     return fx.uniforms.mode.value
   })
   fx.clear();
   return {draws,style:selected.blade.style,held:c.polygonModelSkin.heldItemMesh.name,restored:sm.renderer.getRenderTarget()===null}
 });
 expect(outcome).toEqual({draws:[0,2,5,4,1,3],style:'electric',held:'Defensa astral',restored:true});
 const lateral=await page.evaluate(()=>{
   const g=(window as any).game;
   g.character.noClip=false;
   g.character.isFlying=false;
   // Use the playable role speed on this 100 m platform. Admin flight
   // speeds carry the test character beyond its edge before the run ends.
   g.character.setStats({speed:10,runSpeed:15});
   g.startSprint=g.character.getPosition().clone();
   g.inputManager.keys.right=true;
   document.dispatchEvent(new KeyboardEvent('keydown',{key:'Shift',code:'ShiftLeft'}))
   if(g.inputManager.keys.crouch)throw Error('Shift activated crouch during dash')
   if(!g.blade.dash.roll)throw Error('Expected a roll before the lateral sprint')
   const v=g.blade.dash.dir.dot(g.cameraController.getRightDirection());
   g.inputManager.keys.right=false;return v;
 })
 expect(lateral).toBeGreaterThan(.98)
 await page.waitForFunction(()=>!(window as any).game.blade.running)
 const travel=await page.evaluate(()=>{
   const g=(window as any).game;
   const delta=g.character.getPosition().clone().sub(g.startSprint);
   return {x:delta.dot(g.cameraController.getRightDirection()),y:delta.y,dead:g.character.isDead}
 })
 expect(travel.x).toBeGreaterThan(3)
 expect(Math.abs(travel.y)).toBeLessThan(.5)
 expect(travel.dead).toBe(false)
 await page.keyboard.press('z')
 await expect.poll(()=>page.evaluate(()=>(window as any).game.blade.effects.pool.some((e:any)=>e.kind==='rain'))).toBeTruthy()
 expect(errors).toEqual([])
})
test('Astral sword sends a confirmed multiplayer cut only once, whiffs have no impact frames',async({page,context})=>{
 const {connect,errors,close}=await dayTestSocket(page)
 const other=await context.newPage()
 try{
  await connect(page);await openEditor(other);await connect(other)
  const place=async(tab:typeof page,z:number)=>tab.evaluate((z)=>{
    const g=(window as any).game,c=g.character,n=g.networkManager;
    const p={x:0,y:.11,z};c.rigidBody.setTranslation(p,true);c.rigidBody.setNextKinematicTranslation(p);c.noClip=false
    c.setStats({maxHealth:100})
    const report=g.impacts.play.bind(g.impacts);g.flashes=0
    g.impacts.play=(...a:any[])=>{g.flashes++;report(...a)}
    return n.playerId
  },z)
  await page.waitForFunction(()=>(window as any).game.networkManager.remotePlayers.size===1)
  await place(page,0)
  const id=await place(other,-2.4)
  await page.evaluate(async()=>{
    const g=(window as any).game,m=g.constructionMenu
    if(m.isVisible)m.toggle()
    g.inventoryManager.setItem(6,m.libraryItems.find((i:any)=>i.id==='magic_astral_blade').clone());g.inventoryManager.selectSlot(6)
    await g.blade.effects.preload()
    const v=g.character.getPosition().set(0,0,1)
    g.cameraController.getForwardDirection=()=>v
  })
  await page.waitForFunction((id)=>{const g=(window as any).game;return g.blade.available()&&g.networkManager.remotePlayers.get(id)?.targetPosition.z< -2},id)
  const cut=()=>page.evaluate(()=>{const g=(window as any).game;g.useCurrentItem(false)})
  await cut()
  await page.waitForTimeout(580)
  expect(await page.evaluate(()=>(window as any).game.flashes)).toBe(0)
  await page.evaluate(()=>{
    const g=(window as any).game,n=g.networkManager,v=g.character.getPosition().set(0,0,-1)
    g.cameraController.getForwardDirection=()=>v
    const send=n.sendPlayerAction.bind(n)
    n.sendPlayerAction=(type:string,data:any)=>{send(type,data);if(type==='bladeContact')send(type,data)}
  })
  await cut()
  await expect.poll(()=>other.evaluate(()=>(window as any).game.flashes)).toBe(1)
  const damage=await other.evaluate(()=>{const c=(window as any).game.character;return c.maxHealth-c.currentHealth})
  expect([18,14,32]).toContain(damage)
  expect(await page.evaluate(()=>(window as any).game.flashes)).toBe(1)
  // The server times all eight waves independently of the render loop. The
  // entire volley gets one screen impact, even for the receiving player.
  await other.evaluate(()=>{
    const g=(window as any).game,n=g.networkManager,receive=n.onBlade
    g.character.setStats({maxHealth:500});g.character.currentHealth=500
    g.waves=[]
    n.onBlade=(e:any)=>{if(e.type==='bladeHit'&&e.move==='barrage')g.waves.push(e.wave);receive(e)}
  })
  await page.waitForTimeout(700)
  await page.evaluate(()=>(window as any).game.useCurrentItem(true))
  await expect(page.locator('[data-timing=combat]')).toBeVisible()
  await page.waitForTimeout(420)
  await cut()
  await expect.poll(()=>other.evaluate(()=>(window as any).game.waves.length)).toBe(8)
  expect(await other.evaluate(()=>(window as any).game.waves)).toEqual([0,1,2,3,4,5,6,7])
  expect(await other.evaluate(()=>(window as any).game.flashes)).toBe(2)
  expect(await page.evaluate(()=>(window as any).game.flashes)).toBe(2)
  expect(errors).toEqual([])
 }finally{close()}
})

test('Astral sword can exchange key assignments and time the defense with a real wall in the lane',async({page})=>{
 const errors:string[]=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.text().includes('Shader Error'))errors.push(m.text())})
 await page.evaluate(()=>{const m=(window as any).game.constructionMenu;if(!m.isVisible)m.toggle()})
 await page.getByText('Librería de Objetos',{exact:true}).click()
 await page.getByText('Espada · Defensa astral',{exact:true}).click()
 const kit=page.locator('.blade-kit')
 await kit.getByRole('button',{name:'Lluvia astral · Z'}).click()
 await kit.getByLabel('Habilidad de la ranura').selectOption('guard')
 await kit.getByText('Barra de ritmo · Ajustes').click()
 await kit.getByLabel('Dificultad').selectOption('Experto')
 await expect(kit.getByLabel('Zona verde')).toHaveValue('14')
 await kit.getByLabel('Dificultad').selectOption('Normal')
 await page.getByRole('button',{name:'Equipar',exact:true}).click()
 await page.evaluate(async()=>{
   const g=(window as any).game;g.constructionMenu.toggle()
   await g.blade.effects.preload()
   const path=performance.getEntriesByType('resource').find(e=>e.name.includes('@dimforge_rapier3d-compat.js'))!.name
   const {default:R}=await import(path)
   g.wall=g.world.createCollider(R.ColliderDesc.cuboid(2,3,.35).setTranslation(0,1,-4))
   const f=g.character.getPosition().set(0,0,-1)
   g.cameraController.getForwardDirection=()=>f
 })
 await expect(page.getByRole('button',{name:'Defensa astral · Z'})).toBeVisible()
 await page.keyboard.press('z')
 await expect(page.locator('[data-timing=combat]')).toBeVisible()
 await page.evaluate(()=>{const g=(window as any).game;g.useCurrentItem(false)})
 await expect(page.locator('[data-timing=combat]')).toHaveCount(0)
 const result=await page.evaluate(()=>{
   const g=(window as any).game,b=g.blade,n=g.networkManager,a=b.motion.get(b.own)?.cue
   return {lanes:b.lanes(a.dx,a.dz),move:a?.move,guard:b.guarding}
 })
 expect(result).toMatchObject({move:'barrage',guard:false})
 expect(result.lanes).toHaveLength(9)
 for(const distance of result.lanes)expect(distance).toBeCloseTo(3.65,1)
 await page.waitForTimeout(700)
 expect(errors).toEqual([])
})

test('Procedural combat switches per role and sword, preserves legacy styles, crawls and reads obstacles', async ({page})=>{
  const errors:string[]=[]
  page.on('pageerror', e=>errors.push(e.message))
  await page.keyboard.press('e')
  await page.evaluate(()=>{
    const g=(window as any).game,cm=g.constructionMenu
    cm.playerConfigPanel.selectedProfileId=g.character.activeRoleId
    cm.tabPlayerConfig.click()
  })
  const style=page.getByLabel('Estilo de Animación',{exact:true})
  const automatic=page.getByRole('checkbox',{name:'Usar combate procedural al equipar espadas'})
  await expect(automatic).toBeChecked()
  await automatic.uncheck()
  await style.selectOption('procedural')
  await expect(page.getByText('Paso direccional',{exact:false}).first()).toBeVisible()
  const status=()=>page.evaluate(()=>{
    const g=(window as any).game,c=g.character,skin=c.polygonModelSkin
    return {active:!!skin.motion.frame,style:skin.animationStyle,auto:skin.motion.autoSword,
      stance:c.lowStance,contact:skin.motion.contact,roll:g.blade.running,dead:c.isDead}
  })
  await expect.poll(status).toMatchObject({active:true,style:'procedural'})
  await style.selectOption('stylized')
  await expect.poll(status).toMatchObject({active:false,style:'stylized',auto:false})
  await automatic.check()
  await page.evaluate(async()=>{
    const g=(window as any).game,c=g.character,m=g.constructionMenu
    m.toggle()
    const sword=m.libraryItems.find((i:any)=>i.id==='magic_astral_blade')
    g.inventoryManager.setItem(6,sword.clone()); g.inventoryManager.selectSlot(6)
    await g.blade.effects.preload()
    c.noClip=false;c.isFlying=false;c.setStats({speed:5,runSpeed:7})
  })
  await expect.poll(status).toMatchObject({active:true,style:'stylized',auto:true})
  await page.keyboard.down('ShiftRight')
  await expect.poll(status).toMatchObject({stance:true,roll:false})
  await page.keyboard.down('w')
  await expect.poll(status).toMatchObject({contact:'crawl',roll:false})
  await page.keyboard.up('ShiftRight')
  await page.keyboard.up('w')
  const result=await page.evaluate(async()=>{
    const g=(window as any).game,c=g.character,skin=c.polygonModelSkin
    const path=performance.getEntriesByType('resource').find(e=>e.name.includes('@dimforge_rapier3d-compat.js'))!.name
    const {default:R}=await import(path)
    const p={x:0,y:.02,z:0}
    c.rigidBody.setTranslation(p,true); c.rigidBody.setNextKinematicTranslation(p)
    const low=g.world.createCollider(R.ColliderDesc.cuboid(2,.33,.23).setTranslation(0,.33,.64))
    g.world.step()
    const up=c.getGravityUpVector(),dir=up.clone().set(0,0,.18)
    const probe=(jump:boolean)=>{
      c.characterController.computeColliderMovement(c.collider,dir,R.QueryFilterFlags.EXCLUDE_SENSORS,c.collider.collisionGroups())
      c.wasJumpDown=false;c.vaultTime=c.braceTime=c.crawlingTime=0
      c.updateMotionContact(1/60,{keys:{jump}},true,true,up,dir)
      return skin.motion.contact
    }
    const vault=probe(true)
    g.world.removeCollider(low,true)
    const wall=g.world.createCollider(R.ColliderDesc.cuboid(2,2,.23).setTranslation(0,2,.64))
    g.world.step()
    const brace=probe(false), high=probe(true)
    g.world.removeCollider(wall,true)
    g.world.step()
    const clear=probe(true)
    g.inventoryManager.selectSlot(0)
    return {vault,brace,high,clear}
  })
  expect(result).toEqual({vault:'vault',brace:'wall',high:'wall',clear:undefined})
  await expect.poll(status).toMatchObject({active:false,style:'stylized',dead:false})
  expect(errors).toEqual([])
})

test('Procedural combat sends the equipped stance, crawl and guard to the other client',async({page,context})=>{
  const {connect,errors,close}=await dayTestSocket(page)
  const peer=await context.newPage()
  try{
    await connect(page);await openEditor(peer);await connect(peer)
    await page.waitForFunction(()=>(window as any).game.networkManager.remotePlayers.size===1)
    const owner=await page.evaluate(async()=>{
      const g=(window as any).game,c=g.character,m=g.constructionMenu
      if(m.isVisible)m.toggle()
      c.noClip=false;c.isFlying=false;c.setStats({speed:5,runSpeed:7})
      g.inventoryManager.setItem(6,m.libraryItems.find((i:any)=>i.id==='magic_astral_blade').clone())
      g.inventoryManager.selectSlot(6)
      await g.blade.effects.preload()
      return g.networkManager.playerId
    })
    const remote=()=>peer.evaluate(id=>{
      const player=(window as any).game.networkManager.remotePlayers.get(id)
      const motion=player?.polygonModelSkin.motion
      return [motion?.frame?.sword,motion?.contact,motion?.attack?.cue.move]
    },owner)
    await expect.poll(remote).toEqual([true,undefined,undefined])
    await page.keyboard.down('ShiftRight');await page.keyboard.down('w')
    await expect.poll(remote).toEqual([true,'crawl',undefined])
    await page.keyboard.up('w');await page.keyboard.up('ShiftRight')
    await page.evaluate(()=>(window as any).game.useCurrentItem(true))
    await expect.poll(remote).toEqual([true,undefined,'guard'])
    await page.evaluate(()=>(window as any).game.inventoryManager.selectSlot(0))
    await expect.poll(remote).toEqual([undefined,undefined,undefined])
    expect(errors).toEqual([])
  }finally{close()}
})

test('Mario from Escape uses the actual sword hand, cycles jumps and returns to the original GLB', async ({page}) => {
  const errors:string[]=[]
  page.on('pageerror', e=>errors.push(e.message))
  await page.evaluate(async()=>{
    const g=(window as any).game,c=g.character,m=g.constructionMenu
    if(m.isVisible)m.toggle()
    c.noClip=false;c.canFly=false;c.isFlying=false;c.setStats({speed:5,jumpForce:14})
    g.inventoryManager.setItem(6,m.libraryItems.find((i:any)=>i.id==='magic_astral_blade').clone())
    g.inventoryManager.selectSlot(6)
    await g.blade.effects.preload()
  })
  const menu=page.getByLabel('Tipo de Modelo',{exact:true})
  await page.keyboard.press('Escape')
  await page.locator('[data-tab="char-settings"]').click()
  await menu.selectOption('mario')
  await expect(page.locator('#char-model-status')).toContainText('MatiasH290')
  await page.locator('#resume-btn').click()
  await page.waitForFunction(()=>{
    const g=(window as any).game,c=g.character,m=c.glbModel
    return c.selectedModel==='mario' && m.model.visible && !c.polygonModelSkin.model.visible &&
      m.swordHand?.name==='RightHand' && g.blade.fallback.get(c)?.grip.parent===m.swordHand
  })
  await page.waitForFunction(()=>(window as any).game.character.grounded)
  await page.keyboard.down('w')
  await page.keyboard.down('Space')
  await page.waitForFunction(()=>(window as any).game.character.polygonModelSkin.motion.jump===3)
  await page.keyboard.up('w')
  await page.keyboard.down('a')
  await page.keyboard.down('s')
  await page.waitForFunction(()=>(window as any).game.character.polygonModelSkin.motion.jump===4)
  await page.keyboard.up('Space')
  await page.keyboard.up('a')
  await page.keyboard.up('s')
  await page.keyboard.press('Escape')
  await page.locator('[data-tab="char-settings"]').click()
  await menu.selectOption('glb')
  await expect.poll(()=>page.evaluate(()=>{
    const c=(window as any).game.character
    return [c.selectedModel,c.glbModel.model?.visible, c.glbModel.model?.name==='Mario',c.polygonModelSkin.motion.needsPose]
  })).toEqual(['glb',true,false,false])
  await menu.selectOption('skin')
  await expect.poll(()=>page.evaluate(()=>(window as any).game.character.polygonModelSkin.model.visible)).toBe(true)
  expect(errors).toEqual([])
})

test('Mario shares a moving jump and sword pose with a late peer, then switches back',async({page,context})=>{
  const {connect,errors,close}=await dayTestSocket(page)
  const peer=await context.newPage()
  try {
    await connect(page)
    const owner=await page.evaluate(async()=>{
      const g=(window as any).game,c=g.character,m=g.constructionMenu
      if(m.isVisible)m.toggle()
      c.noClip=false;c.isFlying=false;c.canFly=false;c.setStats({speed:4,jumpForce:16})
      await c.setModelType('mario')
      g.inventoryManager.setItem(6,m.libraryItems.find((i:any)=>i.id==='magic_astral_blade').clone())
      g.inventoryManager.selectSlot(6)
      await g.blade.effects.preload()
      return g.networkManager.playerId
    })
    await page.keyboard.down('d')
    await page.keyboard.down('Space')
    await page.waitForFunction(()=>(window as any).game.character.polygonModelSkin.motion.jump>0)
    await openEditor(peer)
    await connect(peer)
    const remote=()=>peer.evaluate(id=>{
      const g=(window as any).game,p=g.networkManager.remotePlayers.get(id)
      return [p?.currentType,p?.glbModel.isMario,p?.polygonModelSkin.motion.jump,
        p?.glbModel.swordHand?.name,g.blade.fallback.get(p)?.grip?.parent?.name]
    },owner)
    await expect.poll(remote).toEqual(['glb',true,expect.any(Number),'RightHand','RightHand'])
    const first=(await remote())[2]
    await expect.poll(async()=>{const n=(await remote())[2];return n>0 && n!==first}).toBe(true)
    await page.keyboard.up('Space')
    await page.keyboard.up('d')
    await page.evaluate(()=>(window as any).game.character.setModelType('skin'))
    await expect.poll(async()=> (await remote()).slice(0,3)).toEqual(['skin',false,0])
    expect(errors).toEqual([])
  } finally {close()}
})

test('Mario loading respects newer choices and keeps the prior character on failure',async({page})=>{
  let release!:()=>void
  const waiting=new Promise<void>(resolve=>{release=resolve})
  const pattern='**/assets/mario_obj.glb'
  await page.route(pattern,async route=>{await waiting;await route.continue()})
  await page.keyboard.press('Escape')
  await page.locator('[data-tab="char-settings"]').click()
  const menu=page.getByLabel('Tipo de Modelo',{exact:true})
  await page.evaluate(()=>{
    const c=(window as any).game.character
    const change=c.setModelType.bind(c)
    c.setModelType=(model:string)=>{
      const result=change(model)
      if(model==='mario')c.pendingSelection=result
      return result
    }
  })
  const sent=page.waitForRequest(pattern)
  await menu.selectOption('mario')
  await sent
  await menu.selectOption('polygon')
  release()
  await page.evaluate(()=>(window as any).game.character.pendingSelection)
  await expect.poll(()=>page.evaluate(()=>{
    const c=(window as any).game.character
    return [c.selectedModel,c.polygonModel.model.visible,c.glbModel.isMario]
  })).toEqual(['polygon',true,false])
  await page.unroute(pattern)
  await page.route(pattern,route=>route.abort())
  await page.reload()
  await page.waitForFunction(()=>!!(window as any).game?.constructionMenu)
  await page.keyboard.press('Escape')
  await page.locator('[data-tab="char-settings"]').click()
  await menu.selectOption('mario')
  await expect(page.locator('#char-model-status')).toContainText('No se pudo cargar')
  await expect(menu).toHaveValue('skin')
  expect(await page.evaluate(()=>(window as any).game.character.polygonModelSkin.model.visible)).toBe(true)
})

test('Astral sword resizes its kit, captures keyboard and mouse controls and chains a strike while running',async({page})=>{
  const errors:string[]=[]
  page.on('pageerror',err=>errors.push(err.message))
  await page.evaluate(()=>{const m=(window as any).game.constructionMenu;if(!m.isVisible)m.toggle()})
  await page.getByText('Librería de Objetos',{exact:true}).click()
  await page.getByText('Espada · Defensa astral',{exact:true}).click()
  const kit=page.locator('.blade-kit')
  await kit.getByTitle('Añadir ranura').click()
  await expect(kit.locator('[data-row] button')).toHaveCount(6)
  await kit.getByTitle('Quitar última ranura').click()
  await kit.getByTitle('Quitar última ranura').click()
  await kit.getByTitle('Quitar última ranura').click()
  await expect(kit.locator('[data-row] button')).toHaveCount(3)
  await kit.getByTitle('Añadir ranura').click()
  await kit.locator('[data-key]').click()
  await page.keyboard.press('g')
  await expect(kit.getByRole('button',{name:'Vórtice astral · G'})).toBeVisible()
  await kit.getByRole('button',{name:'Carrera astral · SHIFT'}).click()
  await expect(kit.getByLabel('Permitir otros combos durante la habilidad')).toBeChecked()
  await kit.locator('[data-key]').click()
  await page.mouse.click(60,60,{button:'middle'})
  await expect(kit.getByRole('button',{name:'Carrera astral · MED'})).toBeVisible()
  await page.getByRole('button',{name:'Equipar',exact:true}).click()
  await page.evaluate(()=>{const m=(window as any).game.constructionMenu;if(m.isVisible)m.toggle()})
  await page.mouse.click(600,400,{button:'middle'})
  await page.waitForFunction(()=>(window as any).game.blade.running)
  await page.waitForTimeout(250)
  expect(await page.evaluate(()=>{
    const g=(window as any).game;g.useCurrentItem(false)
    return [g.blade.running,g.blade.motion.get(g.blade.own)?.cue.move]
  })).toEqual([true,'cut'])
  expect(errors).toEqual([])
})

test('Vortex lifts and protects the caster, pulls once per wave, releases early and persists only scars for late peers',async({page,context})=>{
  const {connect,room,errors,close}=await dayTestSocket(page)
  const other=await context.newPage()
  try{
    for(const p of [page,other]){
      p.on('console',m=>{if(m.text().includes('Shader Error'))errors.push(m.text())})
      if(p!==page)await openEditor(p)
      await connect(p)
    }
    await other.evaluate(async()=>{
      const g=(window as any).game,c=g.character,n=g.networkManager,receive=n.onBlade
      const point={x:3,y:.12,z:-2}
      c.rigidBody.setTranslation(point,true);c.rigidBody.setNextKinematicTranslation(point);c.noClip=false;c.isFlying=false
      c.setStats({maxHealth:500});c.currentHealth=500
      g.waves=[]
      n.onBlade=(e:any)=>{if(e.type==='bladeHit'&&e.move==='vortex')g.waves.push(e.wave);receive(e)}
      await g.blade.vortex.preload()
    })
    await page.evaluate(async()=>{
      const g=(window as any).game,m=g.constructionMenu,c=g.character
      if(m.isVisible)m.toggle()
      c.noClip=false;c.isFlying=false;c.setStats({maxHealth:500});c.currentHealth=500
      g.inventoryManager.setItem(6,m.libraryItems.find((i:any)=>i.id==='magic_astral_blade').clone());g.inventoryManager.selectSlot(6)
      await g.blade.vortex.preload()
      const dir=c.getPosition().set(0,0,-1)
      g.cameraController.getForwardDirection=()=>dir
    })
    await page.waitForFunction(()=>(window as any).game.networkManager.lastWeapon==='magic_astral_blade')
    await page.keyboard.press('v')
    await page.waitForFunction(()=>(window as any).game.blade.vortex.charging)
    await page.waitForFunction(()=>(window as any).game.character.getPosition().y>1.1)
    expect(await page.evaluate(()=>{
      const g=(window as any).game,c=g.character
      c.takeDamage(100,{shooterPlayerId:'other',weaponId:'test'})
      return c.currentHealth
    })).toBe(500)
    await page.waitForTimeout(385)
    await page.keyboard.press('v')
    await expect.poll(()=>room.rifts.get('E2E')?.snapshot().cuts.length,{timeout:6500}).toBe(3)
    const stamps=room.rifts.get('E2E')!.snapshot().cuts.map(c=>c.time)
    expect(stamps[2]-stamps[0]).toBeLessThan(4190)
    const seen=await other.evaluate(()=>{
      const g=(window as any).game;return {waves:g.waves,health:g.character.currentHealth}
    })
    expect(seen.waves.length).toBeGreaterThan(0)
    expect(seen.waves.length).toBe(new Set(seen.waves).size)
    expect(seen.health).toBeLessThan(500)
    const late=await context.newPage()
    await openEditor(late);await connect(late)
    await expect.poll(()=>late.evaluate(()=>{
      const g=(window as any).game;return [g.rifts.cuts.length,g.blade.vortex.casts.size,g.rifts.live.size]
    })).toEqual([3,0,0])
    expect(errors).toEqual([])
  }finally{close()}
})

test('Vortex settings allow indefinite flight until keyup, a pause, then fire that extinguishes',async({page},testInfo)=>{
  const {connect,room,errors,close}=await dayTestSocket(page)
  page.on('console',m=>{if(m.text().includes('Shader Error'))errors.push(m.text())})
  try {
    await connect(page)
    await page.evaluate(()=>{
      const g=(window as any).game,m=g.constructionMenu
      if(!m.isVisible)m.toggle()
      g.character.noClip=false;g.character.isFlying=false
    })
    await page.getByText('Librería de Objetos',{exact:true}).click()
    await page.getByText('Espada · Defensa astral',{exact:true}).click()
    const kit=page.locator('.blade-kit')
    await kit.getByRole('button',{name:'Vórtice astral · V'}).click()
    await kit.getByLabel('Mantener sin límite hasta soltar').check()
    await expect(kit.getByLabel('Tiempo en el aire')).toBeDisabled()
    await kit.getByLabel('Movilidad aérea').fill('3')
    await kit.getByRole('button',{name:'Gravedad',exact:true}).click()
    await kit.getByLabel('Control al resistir').fill('80')
    await kit.getByRole('button',{name:'Terreno',exact:true}).click()
    await kit.getByLabel('Radio del suelo').fill('11')
    await kit.getByRole('button',{name:'Estallido',exact:true}).click()
    await kit.getByLabel('Pausa al impactar').fill('0.7')
    await kit.getByRole('button',{name:'Fuego',exact:true}).click()
    await kit.getByLabel('Fuego temporal').fill('3')
    await page.screenshot({path:testInfo.outputPath('ajustes.png')})
    await page.getByRole('button',{name:'Equipar',exact:true}).click()
    await page.evaluate(async()=>{
      const g=(window as any).game,m=g.constructionMenu
      if(m.isVisible)m.toggle()
      await g.blade.vortex.preload()
    })
    await page.waitForFunction(()=>(window as any).game.networkManager.lastWeapon==='magic_astral_blade')
    await page.keyboard.down('v')
    await page.waitForFunction(()=>(window as any).game.blade.vortex.charging)
    await page.waitForTimeout(5400)
    const v=[...room.rifts.get('E2E')!.vortices.values()][0]
    expect(v.launch).toBe(Number.MAX_SAFE_INTEGER)
    expect(v.options).toMatchObject({airSpeed:3,resistance:80,ground:11,pause:.7,fire:3})
    expect(room.rifts.get('E2E')!.snapshot().cuts.map(c=>c.width)).toEqual([22])
    await page.screenshot({path:testInfo.outputPath('vuelo.png')})
    await page.keyboard.up('v')
    await expect.poll(()=>v.launch).toBeLessThan(Number.MAX_SAFE_INTEGER)
    await expect.poll(()=>room.rifts.get('E2E')!.snapshot().cuts.length).toBe(3)
    expect(Date.now()-v.launch).toBeGreaterThanOrEqual(2150)
    await page.waitForFunction(()=>[...(window as any).game.blade.vortex.casts.values()].some((c:any)=>!!c.visual?.blast?.sparks))
    await page.waitForTimeout(180)
    await page.screenshot({path:testInfo.outputPath('estallido.png')})
    await page.waitForTimeout(850)
    await page.screenshot({path:testInfo.outputPath('fuego.png')})
    await page.waitForFunction(()=>(window as any).game.blade.vortex.casts.size===0,undefined,{timeout:6500})
    expect(await page.evaluate(()=>(window as any).game.blade.vortex.embers.free.length)).toBe(1)
    expect(errors).toEqual([])
  }finally{close()}
})

test('Astral sword holds RIFT on its own key and commits one rough trench on release',async({page},testInfo)=>{
  const {connect,room,errors,close}=await dayTestSocket(page)
  try {
    await connect(page)
    await page.evaluate(()=>{const m=(window as any).game.constructionMenu;if(!m.isVisible)m.toggle()})
    await page.getByText('Librería de Objetos',{exact:true}).click()
    await page.getByText('Espada · Defensa astral',{exact:true}).click()
    const kit=page.locator('.blade-kit')
    await kit.getByTitle('Añadir ranura').click()
    await kit.getByTitle('Añadir ranura').click()
    await expect(kit.getByLabel('Habilidad de la ranura')).toHaveValue('rift')
    await kit.getByLabel('RIFT · Destrucción').selectOption('2')
    await kit.getByText('Clima tras el impacto',{exact:true}).click()
    await kit.getByLabel('Activar clima tras el impacto').check()
    await kit.getByRole('button',{name:'Ceniza volcánica'}).click()
    await kit.getByText('Área y tiempos',{exact:true}).click()
    await kit.getByRole('slider',{name:'Retraso',exact:true}).fill('0')
    await kit.getByRole('slider',{name:'Aparición',exact:true}).fill('0.5')
    await kit.getByRole('slider',{name:'Duración plena',exact:true}).fill('1')
    await kit.getByRole('slider',{name:'Desvanecimiento',exact:true}).fill('1')
    await kit.getByLabel('RIFT · Profundidad · m').fill('2.7')
    await page.screenshot({path:testInfo.outputPath('rift-espada.png')})
    await page.getByRole('button',{name:'Equipar',exact:true}).click()
    await page.evaluate(()=>{const m=(window as any).game.constructionMenu;if(m.isVisible)m.toggle()})
    await page.waitForFunction(()=>(window as any).game.networkManager.lastWeapon==='magic_astral_blade')
    await page.keyboard.down('r')
    await page.waitForFunction(()=>(window as any).game.rifts.charging)
    await page.mouse.up()
    await page.waitForTimeout(300)
    expect(room.rifts.get('E2E')!.snapshot().cuts.length).toBe(0)
    expect(await page.evaluate(()=>(window as any).game.rifts.charging)).toBe(true)
    await page.keyboard.up('r')
    await page.waitForFunction(()=>(window as any).game.rifts.key!=='')
    await page.keyboard.press('r')
    const cuts=room.rifts.get('E2E')!.snapshot().cuts
    expect(cuts.length).toBe(1)
    expect(cuts[0]).toMatchObject({depth:2.7,destruction:2,impactClimate:{hold:1,profile:{enabled:true,mode:'ash'}}})
    await page.waitForFunction(()=>(window as any).game.proceduralTerrain.weather.current?.ash>.5)
    await page.screenshot({path:testInfo.outputPath('fractura.png')})
    await page.waitForFunction(()=>{
      const g=(window as any).game
      return !g.rifts.climateAreas.length && !g.proceduralTerrain.weather.current && !g.sceneManager.scene.getObjectByName('Clima local')
    },null,{timeout:4500})
    expect(errors).toEqual([])
  }finally{close()}
})

test('Vortex follows the caster, locks the reticle and burns a grounded second player without replay',async({page,context},testInfo)=>{
  const {connect,room,errors,close}=await dayTestSocket(page)
  const other=await context.newPage()
  try{
    for(const tab of [page,other]){
      tab.on('console',m=>{if(m.text().includes('Shader Error'))errors.push(m.text())})
      if(tab!==page)await openEditor(tab)
      await connect(tab)
    }
    await page.evaluate(async()=>{
      const g=(window as any).game,m=g.constructionMenu
      if(m.isVisible)m.toggle()
      const sword=m.libraryItems.find((i:any)=>i.id==='magic_astral_blade').clone()
      Object.assign(sword.blade.vortex,{hold:true,airSpeed:11,ground:5,fire:10,fireDamage:9,fireInterval:1,fireSpread:7})
      g.inventoryManager.setItem(6,sword);g.inventoryManager.selectSlot(6)
      await g.blade.vortex.preload()
    })
    await page.waitForFunction(()=>(window as any).game.networkManager.lastWeapon==='magic_astral_blade')
    await page.keyboard.down('v')
    await page.waitForFunction(()=>(window as any).game.blade.vortex.charging)
    const scars=room.rifts.get('E2E')!
    const v=Array.from(scars.vortices.values())[0]!
    const start={...v.origin}
    await page.keyboard.down('d')
    await expect.poll(()=>Math.hypot(v.origin.x-start.x,v.origin.z-start.z)).toBeGreaterThan(8)
    await page.keyboard.up('d')
    await page.waitForTimeout(1350)
    await expect.poll(()=>scars.snapshot().cuts.length).toBeGreaterThan(1)
    await page.screenshot({path:testInfo.outputPath('mira.png')})
    const aim=await page.evaluate(()=>{
      const m=(window as any).game.blade.vortex.marker
      return {point:m.point.toArray(),visible:m.marker.visible}
    })
    expect(aim.visible).toBe(true)
    await page.keyboard.up('v')
    await expect.poll(()=>v.launch).toBeLessThan(Number.MAX_SAFE_INTEGER)
    expect(Math.hypot(v.origin.x+v.dx*v.distance-aim.point[0],v.origin.z+v.dz*v.distance-aim.point[2])).toBeLessThan(1.2)
    expect(v.landingY).toBeCloseTo(aim.point[1],0)
    await expect.poll(()=>scars.snapshot().fires?.length).toBe(1)
    const f=scars.snapshot().fires![0]!
    const p=f.cells.find(c=>c.at>500 && Math.abs(c.y)<.1)!
    expect(p).toBeTruthy()
    await other.evaluate(({x,y,z})=>{
      const g=(window as any).game,c=g.character,n=g.networkManager,receive=n.onBlade
      const point={x,y:y+.1,z}
      c.rigidBody.setTranslation(point,true);c.rigidBody.setNextKinematicTranslation(point);c.noClip=false;c.isFlying=false
      c.setStats({maxHealth:500});c.currentHealth=500
      // The test teleports a victim still moving from the blast. Start the
      // foot-contact check at rest, so knockback cannot eject it from the fire.
      c.momentum.set(0,0,0);c.verticalVelocity=0
      g.fireHits=[]
      n.onBlade=(e:any)=>{
        if(e.type==='bladeHit'&&e.id.endsWith('-burn')){
          g.fireHits.push(e);receive(e)
        }
        receive(e)
      }
    },p)
    await other.waitForFunction(()=>(window as any).game.fireHits.length>=2,undefined,{timeout:7000})
    const result=await other.evaluate(()=>{
      const g=(window as any).game
      return {hp:g.character.currentHealth,hits:g.fireHits.map((e:any)=>e.stamp)}
    })
    expect(result.hp).toBe(500-9*result.hits.length)
    expect(result.hits[1]-result.hits[0]).toBeGreaterThanOrEqual(1000)
    await page.screenshot({path:testInfo.outputPath('incendio.png')})
    await other.evaluate(()=>{
      const g=(window as any).game
      g.blade.vortex.fire.clear()
      g.networkManager.syncMatch(false)
    })
    await expect.poll(()=>other.evaluate(()=>{
      const fire=(window as any).game.blade.vortex.fire
      return [...fire.fields.values()].map((v:any)=>[v.id,v.start,v.end])
    })).toEqual([[f.id,f.start,f.end]])
    await page.evaluate(()=>(window as any).game.rifts.restore())
    await expect.poll(()=>other.evaluate(()=>(window as any).game.blade.vortex.fire.fields.size)).toBe(0)
    expect(errors).toEqual([])
  }finally{close()}
})

test('Vortex reticle aligns with a wall and the same roof can carry or exclude fire',async({page})=>{
  const result=await page.evaluate(async()=>{
    const g=(window as any).game
    const {VortexTarget}=await import('/src/client/combat/VortexTarget.ts')
    const {fireHeights}=await import('/src/client/combat/GroundFire.ts')
    const {createVortex,vortexOptions}=await import('/server/shared/vortex.ts')
    const {buildFire}=await import('/server/shared/vortexFire.ts')
    const pos=g.character.getPosition().set(0,1,-9)
    g.inventoryManager.slots[0].spawnObjectFromData(g.sceneManager.scene,g.world,pos,{x:0,y:0,z:0})
    g.world.step()
    const camera=g.sceneManager.camera
    camera.position.set(0,1,0)
    camera.lookAt(pos)
    const o=vortexOptions({hold:true,fireClimb:6})
    const v=createVortex({id:'front',owner:'p',stamp:0,dx:0,dz:-1,origin:{x:0,y:0,z:0}},16,o)
    const target=new VortexTarget(g)
    target.show(v,1000)
    const n=pos.clone().set(0,0,1).applyQuaternion(target.marker.quaternion)
    const z=target.point.z
    target.dispose()
    v.distance=9
    const a=buildFire(v,fireHeights(g,v))
    v.options.fireStructures=false
    const b=buildFire(v,fireHeights(g,v))
    return {z,normal:n.z,roof:a.cells.some((p:any)=>p.y>1),disabled:b.cells.some((p:any)=>p.y>1)}
  })
  expect(result.z).toBeLessThan(-7)
  expect(result.z).toBeGreaterThan(-9)
  expect(result.normal).toBeCloseTo(1)
  expect(result.roof).toBe(true)
  expect(result.disabled).toBe(false)
})

test('Vortex hybrid fire and settled ground fragments survive late join without re-launching',async({page,context},testInfo)=>{
 const {connect,room,errors,close}=await dayTestSocket(page)
 const late=await context.newPage()
 try{
   for(const p of [page,late])p.on('console',m=>{if(m.text().includes('Shader Error'))errors.push(m.text())})
   await openEditor(late)
   await connect(page)
   await page.evaluate(()=>{const g=(window as any).game,m=g.constructionMenu;if(!m.isVisible)m.toggle()})
   await page.getByText('Librería de Objetos',{exact:true}).click()
   await page.getByText('Espada · Defensa astral',{exact:true}).click()
   const kit=page.locator('.blade-kit')
   await kit.getByRole('button',{name:'Vórtice astral · V'}).click()
   const tab=(name:string)=>kit.getByRole('button',{name,exact:true}).click()
   await kit.getByLabel('Tiempo en el aire').fill('1.5')
   await tab('Terreno')
   await kit.getByLabel('Rocas con física').fill('8')
   await kit.getByLabel('Restos del terreno').fill('140')
   await kit.getByText('Capas y forma de los escombros',{exact:true}).click()
   await kit.getByLabel('Capa exterior',{exact:true}).fill('155')
   await kit.getByRole('slider',{name:'Rocas hacia el borde',exact:true}).fill('75')
   await kit.getByRole('slider',{name:'Hundimiento',exact:true}).fill('30')
   await kit.getByRole('slider',{name:'Colisiones en reposo',exact:true}).fill('3')
   await kit.getByRole('slider',{name:'Escala del borde',exact:true}).fill('125')
   await page.screenshot({path:testInfo.outputPath('rocas.png')})
   await tab('Clima')
   const active=kit.getByLabel('Activar clima tras el impacto')
   await expect(active).toBeChecked()
   await active.uncheck()
   await expect(kit.getByText('Ceniza volcánica',{exact:true})).toHaveCount(0)
   await active.check()
   await tab('Nieve')
   await tab('Ceniza volcánica')
   await kit.getByText('Área y tiempos',{exact:true}).click()
   await kit.getByRole('slider',{name:'Radio del clima',exact:true}).fill('125')
   await kit.getByLabel('Aparición',{exact:true}).fill('1')
   await kit.getByRole('slider',{name:'Duración plena',exact:true}).fill('25')
   await kit.getByLabel('Desvanecimiento',{exact:true}).fill('4')
   await kit.getByLabel('Intensidad',{exact:true}).fill('92')
   await page.screenshot({path:testInfo.outputPath('clima.png')})
   await tab('Fuego')
   await kit.getByLabel('Fuego temporal').fill('12')
   await tab('Aspecto')
   await tab('Realista')
   await expect(kit.getByLabel('Estilo ilustrado')).toHaveCount(0)
   await tab('Ilustrado')
   await tab('Híbrido')
   await kit.getByLabel('Estilo ilustrado').fill('55')
   await kit.getByLabel('Turbulencia').fill('110')
   await kit.getByLabel('Duración del apagado').fill('3')
   await page.screenshot({path:testInfo.outputPath('aspecto.png')})
   await page.getByRole('button',{name:'Equipar',exact:true}).click()
   await page.evaluate(async()=>{
      const g=(window as any).game,m=g.constructionMenu
      if(m.isVisible)m.toggle()
      await g.blade.vortex.preload()
   })
   await page.waitForFunction(()=>(window as any).game.networkManager.lastWeapon==='magic_astral_blade')
   await page.keyboard.press('v')
   const scars=room.rifts.get('E2E')!
   await expect.poll(()=>scars.snapshot().fires?.length).toBe(1)
   const field=scars.snapshot().fires![0]!
   expect(field.look).toMatchObject({fireStyle:'hybrid',fireMix:55,fireTurbulence:110,fireFade:3})
   const final=scars.snapshot().cuts.find(c=>c.id.endsWith('-scar-2'))!
   expect(final.rocks).toMatchObject({bank:155,outerShare:75,embed:30,solids:3,outerSize:125})
   expect(final.impactClimate).toMatchObject({radius:125,fadeIn:1,hold:25,fadeOut:4,profile:{mode:'ash',intensity:92}})
   const rocks=()=>scars.snapshot().debris?.find(f=>f.id.endsWith('/rocks'))
   await expect.poll(()=>rocks()?.pose.length).toBe(8*7)
   const id=rocks()!.id
   await page.waitForFunction(id=>(window as any).game.rifts.physics.batches.get(id)?.settled,id,{timeout:9500})
   await connect(late)
   await late.waitForFunction(id=>(window as any).game.rifts.physics.batches.get(id)?.settled,id,{timeout:4200})
   const inspect=(p:typeof page)=>p.evaluate(id=>{
     const g=(window as any).game
     const m=g.rifts.physics.batches.get(id)
     const fx:any=Array.from(g.blade.vortex.fire.meshes.values())[0]
     return {solids:m.chunks.filter((c:any)=>c.body.isValid()).length,dynamic:m.chunks.some((c:any)=>c.body.isValid()&&c.body.isDynamic()),pose:Array.from(m.mesh.instanceMatrix.array,(x:number)=>Math.round(x*100)||0),clock:fx?.source.start,style:fx?.source.look.fireStyle,passes:fx?.children.length}
   },id)
   const weather=(p:typeof page)=>p.evaluate(()=>{
     const g=(window as any).game,w=g.proceduralTerrain.weather
     return {ash:w.current?.ash, drift:g.sceneManager.scene.getObjectByName('Ceniza')?.visible,areas:g.rifts.climateAreas.length}
   })
   await expect.poll(()=>weather(page)).toEqual({ash:.92,drift:true,areas:1})
   await expect.poll(()=>weather(late)).toEqual({ash:.92,drift:true,areas:1})
   const owner=await inspect(page)
   expect(owner.solids).toBeLessThanOrEqual(3)
   expect(owner).toMatchObject({dynamic:false,style:'hybrid',clock:field.start,passes:3})
   expect(await inspect(late)).toEqual(owner)
   await page.screenshot({path:testInfo.outputPath('ceniza.png')})
   await page.evaluate(()=>(window as any).game.rifts.restore())
   await expect.poll(()=>late.evaluate(()=>(window as any).game.rifts.physics.batches.size)).toBe(0)
   await expect.poll(()=>weather(late)).toMatchObject({areas:0})
   expect(errors).toEqual([])
 }finally{close()}
})

test('three new sword arts share the real editor, controller, combat clock and terrain',async({page},testInfo)=>{
  const {connect,room,errors,close}=await dayTestSocket(page)
  page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|GL_INVALID_OPERATION|preparar la técnica/i.test(m.text()))errors.push(m.text().slice(0,550))})
  try{
    await connect(page)
    await page.evaluate(()=>{const m=(window as any).game.constructionMenu;if(!m.isVisible)m.toggle()})
    await page.getByText('Librería de Objetos',{exact:true}).click()
    await page.getByText('Espada · Defensa astral',{exact:true}).click()
    const kit=page.locator('.blade-kit')
    await kit.getByRole('button',{name:/Añadir las 3 técnicas/}).click()
    await expect(kit.getByLabel('Habilidad de la ranura')).toHaveValue('flying')
    await kit.getByRole('button',{name:'Combo',exact:true}).click()
    await kit.getByRole('slider',{name:'Margen del combo'}).fill('3000')
    await kit.getByRole('button',{name:'Energy Sword Wave · C'}).click()
    await kit.getByRole('slider',{name:'Distancia de salto'}).fill('11')
    await kit.getByRole('button',{name:'Hellfire Pillar · B'}).click()
    await kit.getByRole('slider',{name:'Distancia de la mira'}).fill('8')
    await kit.getByRole('button',{name:'Terreno',exact:true}).click()
    await kit.getByRole('slider',{name:'Profundidad',exact:true}).fill('1.8')
    await page.screenshot({path:testInfo.outputPath('panel.png')})
    await page.getByRole('button',{name:'Equipar',exact:true}).click()
    await page.evaluate(()=>{
      const g=(window as any).game,c=g.character,n=g.networkManager,receive=n.onBlade
      const p={x:0,y:.15,z:0};c.rigidBody.setTranslation(p,true);c.rigidBody.setNextKinematicTranslation(p)
      c.noClip=false;c.isFlying=false
      if(g.constructionMenu.isVisible)g.constructionMenu.toggle()
      g.cameraController.phi=.15
      g.cues=[]
      n.onBlade=(e:any)=>{if(e.art)g.cues.push(e);receive(e)}
    })
    await page.waitForFunction(()=>{const g=(window as any).game;return g.character.grounded&&g.networkManager.lastWeapon==='magic_astral_blade'})
    for(let i=1;i<=3;i++){
      await page.keyboard.press('x')
      await page.waitForFunction(i=>(window as any).game.cues.length===i,i,{timeout:4000})
      if(i===2){
        await page.waitForFunction(()=>(window as any).game.blade.arts.effects.pool.some((e:any)=>e.name==='flying'&&e.fx.group.visible&&e.cue.step===2&&e.elapsed>.17),undefined,{timeout:2500})
        await page.screenshot({path:testInfo.outputPath('corte.png')})
      }
      await page.waitForTimeout(470)
    }
    await page.keyboard.press('x')
    expect(await page.evaluate(()=>(window as any).game.cues.map((e:any)=>[e.step,e.art.pitch]))).toEqual([[1,0],[2,0],[3,0]])
    await page.keyboard.down('c')
    await page.waitForFunction(()=>(window as any).game.blade.arts.marker?.path.visible,undefined,{timeout:4000})
    const target=await page.evaluate(()=>(window as any).game.blade.arts.marker.point.toArray())
    await page.screenshot({path:testInfo.outputPath('trayectoria.png')})
    await page.keyboard.up('c')
    await page.waitForFunction(()=>(window as any).game.character.getPosition().y>1.2,undefined,{timeout:3000})
    await page.waitForFunction(()=>(window as any).game.cues.some((c:any)=>c.art.kind==='wave'&&c.tracking),undefined,{timeout:4000})
    await page.waitForTimeout(440)
    await page.screenshot({path:testInfo.outputPath('onda.png')})
    const landed=await page.evaluate(()=>(window as any).game.character.getPosition().toArray())
    expect(Math.hypot(target[0]-landed[0],target[2]-landed[2])).toBeLessThan(1.5)
    await page.keyboard.press('b')
    await page.waitForFunction(()=>{const g=(window as any).game;return g.character.getPosition().y>2&&g.blade.arts.marker.marker.visible},undefined,{timeout:3500})
    await page.screenshot({path:testInfo.outputPath('mira.png')})
    const scars=room.rifts.get('E2E')!
    await expect.poll(()=>scars.snapshot().cuts.length).toBeGreaterThan(0)
    await page.waitForTimeout(480)
    await page.screenshot({path:testInfo.outputPath('pilar.png')})
    const ride=await page.evaluate(()=>{
      const g=(window as any).game,c=g.character.getPosition(),p=g.blade.arts.effects.pool.find((x:any)=>x.name==='pillar').fx.group.position
      g.cameraController.theta+=Math.PI/2
      return {x:c.x,y:c.y,z:c.z,error:Math.hypot(c.x-p.x,c.z-p.z)}
    })
    expect(ride.error).toBeLessThan(1.6)
    expect(ride.y).toBeGreaterThan(5)
    expect(Math.hypot(ride.x-landed[0],ride.z-landed[2])).toBeGreaterThan(1)
    await expect.poll(()=>scars.snapshot().cuts.length).toBe(5)
    expect(scars.snapshot().cuts.every(c=>c.pillar&&c.depth===1.8)).toBe(true)
    await page.waitForTimeout(1350)
    const finish=await page.evaluate(()=>{
      const g=(window as any).game,p=g.character.getPosition()
      return {x:p.x,y:p.y,z:p.z,depth:g.rifts.surfaceY(p.x,p.z)}
    })
    expect(Math.abs(finish.x-ride.x)).toBeGreaterThan(1)
    expect(finish.depth).toBeCloseTo(-1.8,1)
    expect(finish.y).toBeLessThan(-.3)
    expect(await page.evaluate(()=>(window as any).game.blade.arts.effects.pool.map((p:any)=>p.name))).toEqual(expect.arrayContaining(['flying','wave','pillar']))
    expect(errors).toEqual([])
  }finally{close()}
})

test('Grand Flying Slash synchronizes grounded and airborne hits without duplicating Crimson Slash Hit',async({page,context},testInfo)=>{
  const {connect,errors,close}=await dayTestSocket(page)
  const other=await context.newPage()
  try{
    await connect(page);await openEditor(other);await connect(other)
    for(const tab of [page,other]){
      tab.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|GL_INVALID_OPERATION|preparar la técnica/i.test(m.text()))errors.push(m.text().slice(0,400))})
      await tab.evaluate(owner=>{
        const g=(window as any).game,c=g.character,n=g.networkManager,receive=n.onBlade,m=g.constructionMenu
        if(m.isVisible)m.toggle()
        const p={x:0,y:.08,z:owner?0:7}
        c.rigidBody.setTranslation(p,true);c.rigidBody.setNextKinematicTranslation(p)
        c.noClip=false;c.isFlying=false
        c.setStats({maxHealth:500});c.currentHealth=500
        g.cues=[];g.receivedHits=[]
        n.onBlade=(e:any)=>{
          if(e.art)g.cues.push(e)
          if(e.type==='bladeHit'){g.receivedHits.push(e);receive(e)}
          receive(e)
        }
        if(owner){
          const sword=m.libraryItems.find((i:any)=>i.id==='magic_astral_blade').clone()
          sword.blade.slots.push({skill:'flying',mode:'off'});sword.blade.keys.push('KeyX')
          sword.blade.arts.flying.combo=3000
          g.inventoryManager.setItem(6,sword);g.inventoryManager.selectSlot(6)
          g.cameraController.phi=.65;g.cameraController.theta=0
        }
      },tab===page)
    }
    await page.waitForFunction(()=>{const g=(window as any).game;return g.character.grounded&&g.networkManager.lastWeapon==='magic_astral_blade'&&g.networkManager.remotePlayers.size===1})
    await other.waitForFunction(()=>(window as any).game.character.grounded)
    await page.keyboard.press('x')
    await other.waitForFunction(()=>(window as any).game.receivedHits.length===1,undefined,{timeout:4500})
    await other.waitForFunction(()=>(window as any).game.blade.effects.pool.some((e:any)=>e.kind==='hit'),undefined,{timeout:2000})
    await other.screenshot({path:testInfo.outputPath('carmesi.png')})
    expect(await other.evaluate(()=>{const g=(window as any).game;return [g.cues[0].art.pitch,g.character.currentHealth]})).toEqual([0,480])
    await page.evaluate(()=>{
      const g=(window as any).game,c=g.character
      const p={x:0,y:5,z:0}
      c.noClip=true;c.isFlying=true;c.rigidBody.setTranslation(p,true);c.rigidBody.setNextKinematicTranslation(p)
      g.cameraController.phi=Math.atan2(5,7)
    })
    await page.waitForTimeout(480)
    await page.keyboard.press('x')
    await other.waitForFunction(()=>(window as any).game.cues.length===2,undefined,{timeout:3500})
    const pitch=await other.evaluate(()=>(window as any).game.cues[1].art.pitch)
    expect(pitch).toBeLessThan(-.3)
    await other.waitForFunction(()=>(window as any).game.receivedHits.length===2,undefined,{timeout:4000})
    await other.waitForTimeout(380)
    expect(await other.evaluate(()=>{const g=(window as any).game;return [g.receivedHits.length,g.character.currentHealth]})).toEqual([2,460])
    expect(errors).toEqual([])
  }finally{await other.close();close()}
})

test('Fire God Sword Descent locks witnesses, follows the server target and leaves a single shared crater',async({page,context},testInfo)=>{
  const {connect,room,errors,close}=await dayTestSocket(page)
  const other=await context.newPage()
  try{
    await connect(page);await openEditor(other);await connect(other)
    for(const tab of [page,other]){
      tab.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|GL_INVALID_OPERATION|No se pudo cargar el vórtice/i.test(m.text()))errors.push(m.text().slice(0,550))})
      await tab.evaluate(owner=>{
        const g=(window as any).game,c=g.character,m=g.constructionMenu
        if(m.isVisible)m.toggle()
        const p={x:0,y:.07,z:owner?0:12}
        c.rigidBody.setTranslation(p,true);c.rigidBody.setNextKinematicTranslation(p)
        c.noClip=false;c.isFlying=false;c.setStats({maxHealth:500});c.currentHealth=500
      },tab===page)
    }
    await page.evaluate(()=>(window as any).game.constructionMenu.toggle())
    await page.getByText('Librería de Objetos',{exact:true}).click()
    await page.getByText('Espada · Defensa astral',{exact:true}).click()
    const kit=page.locator('.blade-kit')
    await kit.getByRole('button',{name:'+ Fire God Sword Descent'}).click()
    await expect(kit.getByLabel('Radio de la escena')).toHaveValue('50')
    for(const name of ['Gravedad','Terreno','Fuego','Aspecto','Clima','Estallido'])
      await kit.getByRole('button',{name,exact:true}).click()
    await page.screenshot({path:testInfo.outputPath('espada-panel.png')})
    await page.getByRole('button',{name:'Equipar',exact:true}).click()
    await page.evaluate(()=>{const m=(window as any).game.constructionMenu;if(m.isVisible)m.toggle()})
    await page.waitForFunction(()=>{const g=(window as any).game;return g.character.grounded&&g.networkManager.lastWeapon==='magic_astral_blade'&&g.networkManager.remotePlayers.size===1})
    await other.waitForFunction(()=>(window as any).game.character.grounded)
    const hud = () => {
      const g=(window as any).game
      const visible=(selector:string)=>Array.from(document.querySelectorAll(selector)).some(e=>e.getClientRects().length>0)
      return {cinematic:document.body.classList.contains('player-cinematic'),hidden:!!g.playerConfigManager.getCurrentProfile().hideHUD,
        visible:visible('#vp-hud-stage, #inventory-container, #crosshair, [data-player-hud]')}
    }
    const original=await page.evaluate(hud)
    expect(original).toEqual({cinematic:false,hidden:false,visible:true})
    // The second role already opted out. It must stay hidden after the shot.
    await other.evaluate(()=>{
      const g=(window as any).game, role=g.playerConfigManager.getCurrentProfile()
      role.hideHUD=true
      g.hud.createHUD(role.hudSettings)
    })
    await page.keyboard.press('y')
    await other.waitForFunction(()=>(window as any).game.blade.vortex.frozen,undefined,{timeout:4200})
    const v=room.rifts.get('E2E')!.snapshot().vortices![0]!
    expect(v.origin.z).toBeCloseTo(12,0)
    expect(v.descent?.witnesses).toHaveLength(2)
    await other.keyboard.down('w')
    await page.waitForFunction(()=>{const g=(window as any).game;return g.sceneManager.scene.getObjectByName('fire-god-sword')&&[...g.blade.vortex.casts.values()].some((c:any)=>c.visual?.sword?.elapsed>=3.2)})
    for(const tab of [page,other]){
      expect(await tab.evaluate(hud)).toEqual({cinematic:true,hidden:tab===other,visible:false})
      expect(await tab.evaluate(()=>{
        const g=(window as any).game,plan=g.rifts.preparation
        g.expectedCrater=plan?.channel?.root
        return {ready:plan?.complete,detached:plan?.channel?.root.parent===null,unchanged:plan?.floors.size>0 &&
          [...plan.floors].every(([mesh,part])=>mesh.geometry===part.original && mesh.geometry!==part.geo),
          cuts:g.rifts.cuts.length,health:g.character.currentHealth}
      })).toEqual({ready:true,detached:true,unchanged:true,cuts:0,health:500})
    }
    await expect(page.locator('#viper-editor-tool-strip')).toBeHidden()
    await page.screenshot({path:testInfo.outputPath('espada-cielo.png')})
    expect(await other.evaluate(()=>(window as any).game.character.getPosition().z)).toBeCloseTo(12,0)
    await other.keyboard.up('w')
    await expect.poll(()=>room.rifts.get('E2E')!.snapshot().cuts.length).toBe(1)
    await page.waitForTimeout(510)
    await page.screenshot({path:testInfo.outputPath('espada-impacto.png')})
    await other.waitForFunction(()=>{const g=(window as any).game;return !g.blade.vortex.frozen && g.character.currentHealth<500})
    expect(room.rifts.get('E2E')!.snapshot().cuts[0]?.vortex).toBe(v.id)
    await expect.poll(()=>room.rifts.get('E2E')!.snapshot().fires?.length,{timeout:3000}).toBe(1)
    expect(await page.evaluate(()=>(window as any).game.blade.vortex.frozen)).toBe(false)
    for(const tab of [page,other])expect(await tab.evaluate(()=>{
      const g=(window as any).game
      return g.expectedCrater.parent===g.sceneManager.scene && !g.rifts.preparation
    })).toBe(true)
    await expect.poll(()=>page.evaluate(hud)).toEqual(original)
    await expect.poll(()=>other.evaluate(hud)).toEqual({cinematic:false,hidden:true,visible:false})
    // Probe the confirmed crater with a separate copy of the normal follow
    // camera. No teleport, map reset or changes to the remote character.
    const bottom=await page.evaluate(({x,z})=>{
      const g=(window as any).game, view=g.sceneManager.camera.clone()
      const follow=new g.cameraController.constructor(view,document.createElement('canvas'))
      try {
        follow.character=g.character
        follow.applyProfile(g.gameConfig.cameraProfiles.find((p:any)=>p.id==='standard'),{immediate:true})
        follow.thirdPersonDistance=5
        follow.phi=-Math.PI/3
        const floor=g.rifts.surfaceY(x,z),feet=view.position.clone().set(x,floor,z)
        for(let i=0;i<45;i++)follow.update(feet,0,1/60,null,g.sceneManager.scene)
        return {y:view.position.y,clearance:view.position.y-floor}
      } finally {follow.dispose()}
    },v.origin)
    expect(bottom.y).toBeLessThan(0)
    expect(bottom.clearance).toBeCloseTo(.5,1)
    expect(errors).toEqual([])
  }finally{close()}
})

test('Eco del reloj returns the fallen caster to the seal and releases both witnesses after a single hit',async({page,context},testInfo)=>{
  const {connect,room,errors,close}=await dayTestSocket(page)
  const other=await context.newPage()
  try{
    await connect(page);await openEditor(other);await connect(other)
    for(const tab of [page,other]){
      tab.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|GL_INVALID_OPERATION|No se pudo cargar Eco/i.test(m.text()))errors.push(m.text().slice(0,550))})
      await tab.evaluate(owner=>{
        const g=(window as any).game,c=g.character,m=g.constructionMenu
        if(m.isVisible)m.toggle()
        const p={x:owner?0:4,y:.07,z:0}
        c.rigidBody.setTranslation(p,true);c.rigidBody.setNextKinematicTranslation(p)
        c.noClip=false;c.isFlying=false;c.setStats({maxHealth:500});c.currentHealth=500
        const push=c.applyImpulse.bind(c)
        g.echoPush=0
        c.applyImpulse=(v:any)=>{g.echoPush++;push(v)}
      },tab===page)
    }
    await page.evaluate(()=>(window as any).game.constructionMenu.toggle())
    await page.getByText('Librería de Objetos',{exact:true}).click()
    await page.getByText('Espada · Defensa astral',{exact:true}).click()
    const kit=page.locator('.blade-kit')
    await kit.getByRole('button',{name:'+ Eco del reloj'}).click()
    await expect(kit.getByLabel('Radio del pilar')).toHaveValue('8')
    await page.getByRole('button',{name:'Equipar',exact:true}).click()
    await page.evaluate(()=>{const m=(window as any).game.constructionMenu;if(m.isVisible)m.toggle()})
    await page.waitForFunction(()=>{const g=(window as any).game;return g.character.grounded&&g.networkManager.lastWeapon==='magic_astral_blade'&&g.networkManager.remotePlayers.size===1})
    await page.keyboard.press('u')
    await page.waitForFunction(()=>(window as any).game.blade.vortex.echo.remaining(Date.now())>0,undefined,{timeout:4000})
    const mark=()=>room.rifts.get('E2E')!.snapshot().echoes![0]!
    expect(mark().start).toBeUndefined()
    expect(await page.evaluate(()=>{
      const g=(window as any).game,c=g.character
      c.takeDamage(15)
      g.blade.press('cut')
      return [g.blade.vortex.frozen,c.currentHealth,!!g.blade.clock.ready.cut]
    })).toEqual([false,485,true])
    await page.waitForTimeout(1250)
    await page.screenshot({path:testInfo.outputPath('eco-marca.png')})
    const casterId = await page.evaluate(()=>{
      const g=(window as any).game,c=g.character,p={x:-9,y:.07,z:0}
      c.rigidBody.setTranslation(p,true);c.rigidBody.setNextKinematicTranslation(p)
      return g.networkManager.playerId
    })
    // The server calculates the return stride from its last received position.
    await expect.poll(()=>room.getPlayer('E2E',casterId)?.position?.x).toBeCloseTo(-9,0)
    await page.evaluate(()=>(window as any).game.character.takeDamage(550))
    await expect.poll(()=>mark()?.start,{timeout:1500}).toBeTruthy()
    expect(await page.evaluate(()=>(window as any).game.character.isDead)).toBe(true)
    await other.waitForFunction(()=>document.body.classList.contains('player-cinematic'))
    expect(mark().witnesses?.length).toBe(2)
    expect(await page.evaluate(()=>document.body.classList.contains('player-cinematic'))).toBe(true)
    await other.keyboard.down('w')
    await other.waitForFunction(()=>(window as any).game.character.currentHealth<500,undefined,{timeout:4000})
    await other.screenshot({path:testInfo.outputPath('eco-pilar.png')})
    expect(await other.evaluate(()=>(window as any).game.character.getPosition().z)).toBeCloseTo(0,0)
    await other.keyboard.up('w')
    await page.waitForFunction(()=>{const g=(window as any).game;return g.character.getPosition().length()<3 && g.character.isDead},undefined,{timeout:4000})
    await page.waitForFunction(()=>((window as any).game.character.polygonModelSkin.motion.cinematicWalk?.progress??0)>.32,undefined,{timeout:1800})
    const gait=await other.evaluate(()=>{
      const actor:any=Array.from((window as any).game.networkManager.remotePlayers.values())[0]
      const skin=actor.polygonModelSkin
      return [skin.isVisible,!!skin.motion.frame,skin.motion.cinematicWalk?.distance]
    })
    expect(gait).toEqual([true,true,mark().stride])
    await page.screenshot({path:testInfo.outputPath('eco-regreso.png')})
    await expect.poll(()=>mark()?.revived,{intervals:[50],timeout:2000}).toBe(true)
    expect(mark().stride).toBeGreaterThan(1)
    await other.waitForFunction(()=>!document.body.classList.contains('player-cinematic'),undefined,{timeout:3500})
    expect(await page.evaluate(()=>!!(window as any).game.character.polygonModelSkin.motion.cinematicWalk)).toBe(false)
    expect(await other.evaluate(()=>{const g=(window as any).game;return [g.character.currentHealth,g.echoPush,g.blade.vortex.frozen,g.character.getPosition().x>4.1]})).toEqual([435,1,false,true])
    expect(await page.evaluate(()=>{const g=(window as any).game,c=g.character;return [c.currentHealth,!c.isDead,!g.deathManager.isProcessingDeath,c.getPosition().length()<3.25,g.blade.vortex.frozen]})).toEqual([500,true,true,true,false])
    expect(errors).toEqual([])
  }finally{close()}
})

test('Eco del reloj restores a suspended caster without replaying the cinematic or taking another life',async({page})=>{
  const {connect,room,errors,close}=await dayTestSocket(page)
  try {
    await connect(page)
    const id=await page.evaluate(()=>{
      const g=(window as any).game,c=g.character,m=g.constructionMenu
      if(m.isVisible)m.toggle()
      c.noClip=false;c.isFlying=false
      const sword=m.libraryItems.find((i:any)=>i.id==='magic_astral_blade').clone()
      sword.blade.slots.push({skill:'echo',mode:'off'})
      sword.blade.keys.push('KeyU')
      g.inventoryManager.setItem(6,sword)
      g.inventoryManager.selectSlot(6)
      const p={x:8,y:.07,z:12}
      c.rigidBody.setTranslation(p,true);c.rigidBody.setNextKinematicTranslation(p)
      g.deathManager.remainingLives=2
      return g.networkManager.playerId
    })
    await page.waitForFunction(()=>{const g=(window as any).game;return g.character.grounded&&g.networkManager.lastWeapon==='magic_astral_blade'})
    await page.keyboard.press('u')
    await page.waitForFunction(()=>(window as any).game.blade.vortex.echo.active)
    await page.evaluate(()=>{
      const g=(window as any).game
      // Pause local visual updates and ask the server to suppress ordinary traffic.
      const echo=g.blade.vortex.echo
      g.resumeClock=echo.update.bind(echo)
      echo.update=()=>{}
      g.character.takeDamage(10000)
      g.networkManager.syncMatch(true)
    })
    const socket=room.getSocket('E2E',id)!
    await expect.poll(()=>socket.matchHidden).toBe(true)
    await expect.poll(()=>room.combat.isDead('E2E',id)).toBe(true)
    await expect.poll(()=>room.rifts.get('E2E')!.echoes.size,{timeout:15500}).toBe(0)
    expect(room.combat.isDead('E2E',id)).toBe(false)
    await page.evaluate(()=>{
      const g=(window as any).game
      g.blade.vortex.echo.update=g.resumeClock
      g.networkManager.syncMatch(false)
    })
    await page.waitForFunction(()=>{const g=(window as any).game;return !g.networkManager.awaitingMatch&&!g.blade.vortex.echo.active&&!g.blade.vortex.cinematic})
    expect(await page.evaluate(()=>{
      const g=(window as any).game,c=g.character,p=c.getPosition()
      return [g.deathManager.remainingLives,c.isDead,g.deathManager.isProcessingDeath,c.currentHealth===c.maxHealth,
        Math.hypot(p.x-8,p.z-12)<3.1,document.body.classList.contains('player-cinematic')]
    })).toEqual([2,false,false,true,true,false])
    expect(errors).toEqual([])
  } finally {close()}
})

test('Hellfire Pillar shares impact controls but keeps its own crater, fire and ride',async({page},testInfo)=>{
  const {connect,room,errors,close}=await dayTestSocket(page)
  page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|GL_INVALID_OPERATION|preparar la técnica/i.test(m.text()))errors.push(m.text().slice(0,550))})
  try {
    await connect(page)
    await page.evaluate(()=>{const m=(window as any).game.constructionMenu;if(!m.isVisible)m.toggle()})
    await page.getByText('Librería de Objetos',{exact:true}).click()
    await page.getByText('Espada · Defensa astral',{exact:true}).click()
    const kit=page.locator('.blade-kit')
    const tab=(name:string)=>kit.getByRole('button',{name,exact:true}).click()
    const range=(name:string)=>kit.getByRole('slider',{name,exact:true})
    await kit.getByRole('button',{name:/Añadir las 3 técnicas/}).click()
    await tab('Hellfire Pillar · B')
    await tab('Terreno')
    const enabled=kit.getByLabel('Estallido al terminar el recorrido')
    await expect(enabled).not.toBeChecked()
    await enabled.click()
    await range('Profundidad').fill('1.8')
    await range('Profundidad del cráter').fill('5.5')
    await tab('Estallido')
    await range('Pausa al impactar').fill('1')
    await range('Daño del estallido').fill('49')
    await tab('Gravedad')
    await range('Radio de atracción').fill('12')
    await tab('Fuego')
    await range('Fuego temporal').fill('4')
    await tab('Aspecto')
    await tab('Ilustrado')
    await tab('Clima')
    await tab('Terreno')
    await expect(range('Profundidad del cráter')).toHaveValue('5.5')
    await page.screenshot({path:testInfo.outputPath('hellfire-panel.png')})
    await page.getByRole('button',{name:'Equipar',exact:true}).click()
    const depth=await page.evaluate(()=>{
      const g=(window as any).game,c=g.character
      const p={x:0,y:.15,z:0};c.rigidBody.setTranslation(p,true);c.rigidBody.setNextKinematicTranslation(p)
      c.noClip=false;c.isFlying=false
      if(g.constructionMenu.isVisible)g.constructionMenu.toggle()
      g.cameraController.phi=.15
      const k=g.inventoryManager.getCurrentItem().blade
      return [k.vortex.depth,k.descent.options.depth,k.arts.pillar.impact.depth]
    })
    expect(depth).toEqual([4,4,5.5])
    await page.waitForFunction(()=>{const g=(window as any).game;return g.character.grounded&&g.networkManager.lastWeapon==='magic_astral_blade'})
    await page.keyboard.press('b')
    const snap=()=>room.rifts.get('E2E')!.snapshot()
    await expect.poll(()=>snap().vortices?.[0]?.pillar?.damage,{intervals:[100],timeout:4500}).toBe(49)
    expect(snap().vortices![0]!.radius).toBe(12)
    await expect.poll(()=>snap().fires?.[0]?.pillar,{timeout:3500}).toBeTruthy()
    const f=snap().fires![0]!
    expect(f.end-f.start).toBe(4000)
    expect(f.look.fireStyle).toBe('stylized')
    const cuts=snap().cuts
    expect(cuts.filter(c=>c.vortex).map(c=>c.depth)).toEqual([5.5])
    expect(cuts.filter(c=>c.pillar).map(c=>c.depth)).toContain(1.8)
    await page.waitForTimeout(450)
    await page.screenshot({path:testInfo.outputPath('hellfire-remate.png')})
    expect(errors).toEqual([])
  }finally{close()}
})

test('editor overlays and Observer share service controls and restore the HUD', async ({ page }, info) => {
  const quick = page.locator('#viper-editor-quick');
  const tools = page.locator('#viper-editor-tool-strip');
  const observer = page.locator('#viper-observer-view');
  const hud = page.locator('#vp-hud-stage');
  await expect(quick.locator('.vp-btn .vp-icon')).toHaveCount(7);
  await expect(tools.locator('.vp-btn .vp-icon')).toHaveCount(5);
  await page.screenshot({path:info.outputPath('overlay-editor.png')});
  await quick.locator('#viper-free-camera').click();
  await expect(quick.locator('#viper-free-camera')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#viper-editor-view-bar .vp-btn').click();
  await quick.locator('#viper-observer-open').click();
  await expect(observer).toBeVisible();
  await expect(quick).toBeHidden();
  await expect(tools).toBeHidden();
  await expect(hud).toBeHidden();
  await expect(observer.locator('.viper-flight-pad .vp-btn')).toHaveCount(6);
  await page.screenshot({path:info.outputPath('overlay-full.png')});
  const list = observer.locator('.ob-list');
  const follow = observer.getByRole('button', {name:/Mostrar u ocultar/});
  await follow.click();
  await expect(list).toBeHidden();
  await follow.click();
  await list.getByRole('button').first().click();
  await page.evaluate(async () => {
    const path = '/packages/ui-engine/src/core.ts';
    const { systemThemes } = await import(path);
    systemThemes.register({ schemaVersion: 1, id: 'observer-preview', extends: 'vanilla',
      name: 'Preview', version: '1', tokens: { '--vp-cyan': '#f598de' }, styles: '' });
    systemThemes.activate('observer-preview');
  });
  await expect(observer.locator('.ob-status')).toHaveCSS('color', 'rgb(245, 152, 222)');
  await expect(list.locator('[aria-pressed=true]')).toHaveCount(1);
  await observer.getByRole('button',{name:'Dejar de seguir'}).click();
  await observer.getByRole('button',{name:'Ventana chica'}).click();
  await expect(quick).toBeVisible();
  await expect(hud).not.toHaveCSS('display','none');
  await observer.getByRole('button',{name:'Agrandar'}).click();
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:info.outputPath('overlay-mobile.png')});
  await observer.getByRole('button',{name:'Salir · Esc'}).click();
  await expect(observer).toBeHidden();
  await expect(tools).toBeVisible();
  await expect(quick.locator('#viper-observer-open')).toBeInViewport({ratio: 1});
});

test('Actors Studio keeps the selected tool and actor draft when the service theme changes', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.locator('#viper-editor-quick').getByRole('button', {name:'Actors Studio'}).click();
  const studio = page.locator('#viper-actor-studio');
  const panel = page.locator('#viper-actor-panel');
  await expect(studio).toBeVisible();
  await expect(page.locator('#vp-hud-stage')).toBeHidden();
  await expect(studio.locator('.st-tools .vp-btn .vp-icon')).toHaveCount(6);
  await studio.getByRole('button',{name:'Vista',exact:true}).click();
  const popover = studio.locator('.st-popover');
  await expect(popover.locator('.vp-check')).toHaveCount(6);
  const grid = popover.getByRole('checkbox', {name:'Grilla'});
  const checked = await grid.isChecked();
  await grid.click();
  await expect(grid).toBeChecked({checked: !checked});
  await grid.click();
  await expect(popover.locator('.vp-range').first()).toBeVisible();
  await studio.getByRole('button',{name:'Vista',exact:true}).click();
  await studio.getByRole('button',{name:'Atajos (?)'}).click();
  await expect(studio.getByRole('dialog',{name:'Atajos'})).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const g = (window as any).game;
    g.actorStudio.addActor(g.sceneManager.camera.position.clone().set(0, 1, -4));
  });
  await expect(panel).toBeVisible();
  const rotate = studio.getByRole('button',{name:'Rotar (E)'});
  await rotate.click();
  const name = panel.getByLabel('Nombre del personaje');
  await name.fill('Guía del puerto');
  await page.evaluate(async () => {
    const path = '/packages/ui-engine/src/core.ts';
    const { systemThemes } = await import(path);
    systemThemes.register({ schemaVersion: 1, id:'actor-preview', extends:'vanilla', name:'Preview',
      version:'1', tokens:{'--vp-cyan':'#e293fa'}, styles:'' });
    systemThemes.activate('actor-preview');
  });
  await expect(name).toHaveValue('Guía del puerto');
  await expect(rotate).toHaveAttribute('aria-pressed','true');
  await expect(rotate).toHaveCSS('background-color','rgb(226, 147, 250)');
  await name.press('Tab');
  await studio.getByRole('button',{name:'Maximizar mapa'}).click();
  await expect(panel).toBeHidden();
  await studio.getByRole('button',{name:'Restaurar mapa'}).click();
  await expect(panel.getByLabel('Nombre del personaje')).toHaveValue('Guía del puerto');
  for (const tab of ['Movimiento', 'Rutina', 'Diálogos', 'Apariencia']) {
    await panel.getByRole('tab', {name:tab}).click();
    await expect(panel.locator('.vp-tab[aria-selected=true]')).toHaveText(tab);
    const overflow = await page.locator('.va-body, .va-tabs, .st-bar, .st-tools, .st-cast, .st-transport')
      .evaluateAll(nodes => nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.className));
    expect(overflow, tab).toEqual([]);
  }
  for (const width of [1500, 1024]) {
    await page.setViewportSize({width, height: 650});
    await expect.poll(() => page.evaluate(() => {
      const margins = getComputedStyle(document.body);
      const panels = [
        ['top', '.st-bar', 'height'], ['left', '.st-cast', 'width'],
        ['right', '#viper-actor-panel', 'width'], ['bottom', '.st-transport', 'height'],
      ] as const;
      return panels.filter(([edge, selector, dimension]) => {
        const box = document.querySelector(selector)!.getBoundingClientRect();
        return box[dimension] !== parseFloat(margins.getPropertyValue('--st-' + edge));
      }).map(([edge, selector, dimension]) => [edge, document.querySelector(selector)!.getBoundingClientRect()[dimension], margins.getPropertyValue('--st-' + edge)]);
    })).toEqual([]);
  }
  await expect(studio.getByRole('button',{name:'Salir',exact:true})).toBeInViewport();
  await studio.getByRole('button',{name:'Salir',exact:true}).click();
  await expect(studio).toBeHidden();
  expect(errors).toEqual([]);
});

test('sword skills keep impact settings across service themes and restore the active HUD after cinematics', async ({page}, info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluate(() => {
    const menu = (window as any).game.constructionMenu;
    if (!menu.isVisible) menu.toggle();
  });
  await page.getByText('Librería de Objetos', {exact:true}).click();
  await page.getByText('Espada · Defensa astral', {exact:true}).click();
  const kit = page.locator('.blade-kit');
  await kit.getByRole('button', {name:'+ Eco del reloj'}).click();
  await kit.getByLabel('Radio del pilar').fill('4');
  await expect(kit.locator('[data-echo]')).toBeHidden();
  await kit.getByRole('button', {name:'+ Fire God Sword Descent'}).click();
  await kit.getByRole('button', {name:'Clima',exact:true}).click();
  await kit.getByLabel('Activar clima tras el impacto').check();
  await kit.getByText('Área y tiempos', {exact:true}).click();
  const radius = kit.getByLabel('Radio del clima', {exact:true});
  await radius.fill('50');
  await radius.press('Tab');
  await radius.scrollIntoViewIfNeeded();
  const activeSkill = page.locator('.blade-kit-preview-row[aria-pressed=true]');
  await expect(activeSkill).toContainText('Fire God Sword Descent');
  await expect(activeSkill).toBeInViewport();
  await page.screenshot({path:info.outputPath('impacto-vanilla.png')});
  await page.evaluate(async () => {
    const core = '/packages/ui-engine/src/core.ts', theme = '/packages/ui-theme-minimal/src/system.ts';
    const {systemThemes} = await import(core);
    const {minimalSystemTheme} = await import(theme);
    systemThemes.register(minimalSystemTheme);
    systemThemes.activate('minimal');
  });
  await expect(radius).toHaveValue('50');
  await expect(kit.locator('.vortex-tuning-tabs .is-active')).toHaveText('Clima');
  await expect(activeSkill).toBeInViewport();
  await page.screenshot({path:info.outputPath('impacto-minimal.png')});
  const sword = page.locator('.vp-weapon-panel--sword');
  await sword.getByRole('button',{name:'Equipar',exact:true}).click();
  await expect(sword.locator(':scope > output')).toContainText('Equipada en la casilla');
  await kit.getByRole('button',{name:'Aspecto',exact:true}).click();
  await kit.getByRole('button',{name:'Híbrido',exact:true}).click();
  await expect(kit.getByLabel('Estilo ilustrado')).toBeVisible();
  await kit.getByTitle('Añadir ranura').click();
  await kit.getByLabel('Habilidad de la ranura').selectOption('rift');
  await kit.getByLabel('RIFT · Destrucción').selectOption('2');
  await kit.getByText('Capas y forma de los escombros',{exact:true}).click();
  await expect(kit.getByLabel('Tamaño mínimo',{exact:true})).toBeVisible();
  await kit.getByLabel('RIFT · Destrucción').selectOption('1');
  await expect(kit.getByLabel('Tamaño mínimo',{exact:true})).toBeHidden();
  await kit.getByLabel('RIFT · Destrucción').blur();
  await page.keyboard.press('e');
  await expect(kit).toBeHidden();
  const stage=page.locator('#vp-hud-stage');
  await expect(stage).toBeVisible();
  await page.evaluate(() => (window as any).game.hud.setCinematic(true));
  await expect(stage).toBeHidden();
  await page.evaluate(() => (window as any).game.hud.setCinematic(false));
  await expect(stage).toBeVisible();
  expect(errors).toEqual([]);
});

test('Java blocks snap like the small cube, batch exposed faces, connect and survive a map reload', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.evaluate(() => {
    const m = (window as any).game.constructionMenu;
    if (!m.isVisible) m.toggle();
  });
  await page.getByText('Librería de Objetos', { exact: true }).click();
  const section = page.locator('.java-blocks');
  await section.locator('summary').click();
  const stone = section.locator('[data-block="minecraft:stone"]');
  const count = await page.evaluate(
    async () => (await import('/src/client/blocks/Catalog.ts' as string)).palette.length,
  );
  expect(count).toBeGreaterThan(90);
  await expect(section.locator('[data-block] img[src]')).toHaveCount(count, { timeout: 20000 });
  await section.locator('[data-block="minecraft:oak_planks"]').click();
  await expect(section.locator('.jb-variants img[src]')).toHaveCount(13);
  await section.locator('[data-variant="minecraft:cherry_planks"]').click();
  await expect(page.locator('.jb-inspector code')).toHaveText('minecraft:cherry_planks');
  await page.screenshot({ path: info.outputPath('maderas.png') });
  await section.getByLabel('Buscar bloques').fill('abedul');
  await section.locator('[data-block="minecraft:birch_stairs"]').click();
  await expect(page.locator('.jb-inspector').getByLabel('Forma')).toBeVisible();
  await section.getByLabel('Buscar bloques').fill('');
  await section.getByRole('button', { name: /^Decoración/ }).click();
  await expect(stone).toHaveCount(0);
  await section.locator('[data-block="minecraft:candle"]').click();
  await page.locator('.jb-inspector').getByLabel('Velas').selectOption('4');
  await page.locator('.jb-inspector').getByLabel('Encendido').selectOption('false');
  await page.getByRole('button', { name: 'Equipar bloque' }).click();
  expect(
    await page.evaluate(
      () => (window as any).game.inventoryManager.getCurrentItem().logicProperties.blockState,
    ),
  ).toMatchObject({ candles: '4', lit: 'false' });
  await section.getByRole('button', { name: /^Todos/ }).click();
  await stone.click();
  await page.locator('.jb-inspector').getByLabel('Ajustar a cuadrícula').check();
  await page.getByRole('button', { name: 'Equipar bloque' }).click();
  await expect(page.locator('.jb-inspector output')).toContainText('Equipado');
  await page.screenshot({ path: info.outputPath('catalogo.png') });
  const placed = await page.evaluate(() => {
    const g = (window as any).game,
      m = g.constructionMenu,
      p = g.placementManager,
      s = g.sceneManager.scene;
    const block = g.inventoryManager.getCurrentItem();
    const cube = m.libraryItems.find((i: any) => i.name === 'Cubo Pequeño');
    m.toggle();
    const cam = p.camera;
    p.isPointerOverCanvas = true;
    p.pointerNDC.set(0, 0);
    p.setAerialGrid(true);
    p.aerialGridFixed = true;
    p.aerialCollider.position.y = 10;
    function at(item: any, x: number, y: number, z: number) {
      cam.position.set(x, y, z);
      cam.lookAt(12.5, 10.5, 12.5);
      cam.updateMatrixWorld(true);
      s.updateMatrixWorld(true);
      return p.update(item, 0)?.toArray();
    }
    const a = at(cube, 12.5, 16, 12.5),
      b = at(block, 12.5, 16, 12.5);
    const use = () => block.use({ scene: s, world: g.world, placementManager: p, game: g });
    if (!use()) throw Error('No base');
    p.setAerialGrid(false);
    const c = at(block, 18, 10.5, 12.5);
    if (!use()) throw Error('No side');
    const d = at(block, 12.5, 16, 12.5);
    if (!use()) throw Error('No stack');
    return { a, b, c, d };
  });
  expect(placed).toEqual({
    a: [12.5, 10, 12.5],
    b: [12.5, 10, 12.5],
    c: [13.5, 10, 12.5],
    d: [12.5, 11, 12.5],
  });
  const chunks = () =>
    page.evaluate(() =>
      (window as any).game.sceneManager.scene.children
        .filter((o: any) => o.userData.blockChunk)
        .map((o: any) => o.geometry.index.count),
    );
  await expect.poll(chunks).toEqual([14 * 6]);
  await page.evaluate(() => {
    const g = (window as any).game;
    const saved = g.saveMap();
    const base = saved.objects.find((o: any) => o.type === 'java_block');
    for (const [i, id] of [
      'oak_fence',
      'oak_fence',
      'oak_stairs',
      'red_bed',
      'oak_door',
      'poppy',
      'water',
      'rail',
      'oak_slab',
    ].entries()) {
      const o = structuredClone(base);
      delete o.uuid;
      o.logicProperties.blockId = 'minecraft:' + id;
      o.pos = { x: 14.5 + i, y: 10.5, z: 12.5 };
      o.originalScale = { x: 1, y: id === 'oak_door' ? 2 : 1, z: id === 'red_bed' ? 2 : 1 };
      saved.objects.push(o);
    }
    g.loadMap(saved);
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const g = (window as any).game;
        return g.sceneManager.scene.children
          .filter((o: any) => o.userData.mapObjectType === 'java_block' && o.shape)
          .map((o: any) => o.userData.rigidBody.numColliders());
      }),
    )
    .toMatchObject([1, 1, 1, 5, 3, 2, 7, expect.any(Number), 0, 0, 0, 1]);
  expect((await chunks()).length).toBeLessThan(7);
  expect(errors).toEqual([]);
});

test('Java resource ZIP replaces a live atlas, loads custom multipart models and restores the bundled fallback', async ({
  page,
}, info) => {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#e51100';
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = '#1166ff';
    ctx.fillRect(0, 32, 32, 32);
    const menu = (window as any).game.constructionMenu;
    if (!menu.isVisible) menu.toggle();
    return c.toDataURL().split(',')[1]!;
  });
  const root = 'Mi pack/assets/';
  zip.file(root + 'minecraft/textures/block/stone.png', png, { base64: true });
  const { encode } = await import('fast-png');
  const pair = (a: number[], b: number[]) =>
    encode({ width: 1, height: 2, channels: 4, data: Uint8Array.from([...a, ...b]) });
  zip.file(root + 'minecraft/textures/block/stone_n.png', pair([80, 140, 160, 240], [150, 120, 235, 255]));
  zip.file(root + 'minecraft/textures/block/stone_s.png', pair([210, 231, 12, 0], [160, 10, 12, 254]));
  zip.file(root + 'minecraft/textures/block/dirt.png', png, { base64: true });
  zip.file(
    root + 'minecraft/textures/block/stone.png.mcmeta',
    JSON.stringify({ animation: { frames: [0, { index: 1, time: 2 }], frametime: 2 } }),
  );
  zip.file(
    root + 'demo/blockstates/prueba.json',
    JSON.stringify({
      multipart: [
        { apply: { model: 'demo:block/superior' } },
        {
          when: { OR: [{ axis: 'y' }, { axis: 'z' }] },
          apply: { model: 'demo:block/superior', y: 90, uvlock: true },
        },
      ],
    }),
  );
  zip.file(
    root + 'demo/models/block/superior.json',
    JSON.stringify({
      parent: 'demo:block/base',
      textures: { alias: '#piedra', piedra: { sprite: 'minecraft:block/stone', force_translucent: true } },
    }),
  );
  zip.file(
    root + 'demo/models/block/base.json',
    JSON.stringify({
      elements: [
        {
          from: [0, 0, 0],
          to: [8, 16, 8],
          faces: { up: { texture: '#alias', uv: [0, 0, 8, 16], rotation: 90, tintindex: 0 } },
        },
      ],
    }),
  );
  await page.getByText('Librería de Objetos', { exact: true }).click();
  const section = page.locator('.java-blocks');
  await section.locator('summary').click();
  await section.locator('[data-block="minecraft:stone"]').dblclick();
  await page.evaluate(() => {
    const g = (window as any).game;
    g.inventoryManager
      .getCurrentItem()
      .spawnObject(g.sceneManager.scene, g.world, { x: 3.5, y: 0, z: 3.5 }, 0);
  });
  await section.locator('input[accept=".zip"]').setInputFiles({
    name: 'prueba.zip',
    mimeType: 'application/zip',
    buffer: await zip.generateAsync({ type: 'nodebuffer' }),
  });
  await expect(section.locator('output')).toContainText('Pack aplicado.');
  await page.evaluate(() => (window as any).game.updateEnvironmentConfig({ blockLabPbr: { enabled: true } }));
  await page.waitForFunction(() => {
    const g = (window as any).game;
    const world = g.sceneManager.scene[Symbol.for('viper.blockWorld')];
    return world.models.atlas.pages.some((p: any) => p.animated && p.lab.maps && !p.lab.running);
  });
  await section.locator('[data-block="demo:prueba"]').click();
  await expect(page.locator('.jb-inspector').getByLabel('Tinte de bioma')).toBeVisible();
  const data = await page.evaluate(async () => {
    const path = '/src/client/blocks/BlockWorld.ts';
    const { blocks } = await import(path);
    const g = (window as any).game;
    const world = blocks(g.sceneManager.scene);
    const shape = await world.models.get('demo:prueba');
    const stone = await world.models.get('minecraft:stone');
    const { x, y, w, page } = shape.faces[0].tile;
    const sample = (time: number) => {
      world.models.atlas.update(time);
      const offset = 4 * (x + y * page.size);
      const channel = (key: string) => Array.from(page.lab.maps[key].image.data.slice(offset, offset + 4));
      return [Array.from(page.ctx.getImageData(x, y, 1, 1).data), channel('n'), channel('s')];
    };
    const dirt = (await world.models.get('minecraft:dirt')).faces[0].tile;
    const current = g.sceneManager.scene.children.find((o: any) => o.userData.mapObjectType === 'java_block');
    return {
      faces: shape.faces.length,
      blend: shape.faces[0].blend,
      w,
      red: sample(0),
      blue: sample(100),
      mismatched: dirt.page.lab.info.has(dirt),
      shared: stone === current.shape,
      fallback: (await world.models.get('minecraft:oak_planks')).faces[0].tile.w,
    };
  });
  expect(data).toEqual({
    faces: 2,
    blend: true,
    w: 32,
    red: [
      [229, 17, 0, 255],
      [80, 140, 160, 240],
      [210, 231, 12, 0],
    ],
    blue: [
      [17, 102, 255, 255],
      [150, 120, 235, 255],
      [160, 10, 12, 254],
    ],
    mismatched: false,
    shared: true,
    fallback: 64,
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!(window as any).game?.constructionMenu);
  await page.evaluate(() => {
    const m = (window as any).game.constructionMenu;
    if (!m.isVisible) m.toggle();
  });
  await section.locator('summary').click();
  await expect(section.locator('[data-block="demo:prueba"]')).toBeVisible();
  await section.getByRole('button', { name: 'Restaurar' }).click();
  await expect(section.locator('output')).toContainText('original restaurado');
  await expect(section.locator('[data-block="demo:prueba"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Java palette uses real sprites, culls across chunk boundaries and releases empty chunks', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const result = await page.evaluate(async () => {
    const base = '/src/client/blocks/',
      items = '/src/client/items/MapObjectItem.ts';
    const { blocks, disposeBlocks } = await import(base + 'BlockWorld.ts');
    const { palette, dimensions } = await import(base + 'Catalog.ts');
    const { choices } = await import(base + 'BlockTypes.ts');
    const { families } = await import(base + 'Families.ts');
    const { MapObjectItem } = await import(items);
    const g = (window as any).game;
    const scene = new g.sceneManager.scene.constructor();
    const runtime = blocks(scene);
    await runtime.ready;
    const missing = [];
    const ids = new Set<string>(palette.map(([id]: string[]) => id));
    for (const [root, variants] of families) {
      if (!ids.has(root)) throw Error('Familia sin tarjeta ' + root);
      for (const id of variants.keys()) ids.add(id);
    }
    if (ids.size < 914) throw Error('Catálogo incompleto');
    for (const id of ids) {
      const shape = await runtime.models.get('minecraft:' + id);
      if (!shape.faces.length || shape.faces.some((f: any) => f.tile.missing)) missing.push(id);
      for (const [key, values] of Object.entries(choices[id] || {}) as [string, string[]][]) {
        for (const value of values) {
          const variant = await runtime.models.get('minecraft:' + id, { [key]: value });
          if (!variant.faces.length || variant.faces.some((f: any) => f.tile.missing))
            missing.push(id + '[' + key + '=' + value + ']');
        }
      }
    }
    const stone = new MapObjectItem('stone', 'Piedra', 'java_block', '', 0xffffff, dimensions('stone'));
    stone.logicProperties = { blockId: 'minecraft:stone' };
    for (let x = -16; x < 16; x++)
      for (let z = 0; z < 16; z++) stone.spawnObject(scene, null, { x: x + 0.5, y: 0, z: z + 0.5 }, 0);
    const counts = () =>
      scene.children.filter((c: any) => c.userData.blockChunk).map((c: any) => c.geometry.index.count / 6);
    const settle = async () => {
      for (let i = 0; i < 10; i++) {
        runtime.update();
        await new Promise((r) => setTimeout(r, 0));
      }
    };
    await settle();
    const full = counts();
    for (const node of scene.children.slice())
      if (node.userData.isMapObject && node.position.x < 0) scene.remove(node);
    await settle();
    const half = counts();
    for (const node of scene.children.slice()) if (node.userData.isMapObject) scene.remove(node);
    await settle();
    const empty = counts();
    const THREE = await import('/node_modules/three/build/three.module.js' as string);
    const place = (id: string, x: number, y: number, z: number, turn = 0) => {
      const it = new MapObjectItem(id, id, 'java_block', '', 0xffffff, dimensions(id));
      it.logicProperties = { blockId: 'minecraft:' + id };
      it.spawnObject(scene, null, { x: x + 0.5, y, z: z + 0.5 }, turn);
    };
    for (let x = 0; x < 9; x++)
      for (let z = 0; z < 7; z++) {
        const pond = x < 3 && z >= 4;
        place(pond ? 'water' : z === 3 ? 'cobblestone' : 'grass_block', x, 0, z);
        if ((x === 0 || x === 8 || z === 0) && z < 4) place('oak_fence', x, 1, z);
      }
    for (let y = 1; y <= 3; y++) place('oak_log', 1, y, 1);
    for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) place('oak_leaves', x, 4, z);
    place('oak_leaves', 1, 5, 1);
    for (let i = 0; i < 3; i++) {
      place('stone_bricks', 4, 1 + i, 1);
      place('stone_bricks', 6, 1 + i, 1);
      place('oak_slab', 4 + i, 4, 1);
    }
    place('oak_planks', 5, 3, 1);
    place('oak_door', 5, 1, 1, 3);
    place('oak_stairs', 5, 1, 2, 3);
    place('red_bed', 7, 1, 3);
    place('torch', 4, 1, 2);
    place('torch', 6, 1, 2);
    place('poppy', 3, 1, 4);
    place('short_grass', 4, 1, 5);
    place('fern', 2, 1, 2);
    place('dandelion', 6, 1, 5);
    place('bookshelf', 7, 1, 4);
    await settle();
    const camera = new THREE.OrthographicCamera(-6.8, 6.8, 5.1, -5.1, 0.1, 100);
    camera.position.set(11, 10, 16);
    camera.lookAt(4.5, 2.4, 3.5);
    const sun = new THREE.DirectionalLight(0xffeed1, 2.15);
    sun.position.set(-4, 8, 3);
    scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xc0cfed, 1.9));
    scene.background = new THREE.Color('#afd6f8');
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(960, 720);
    renderer.render(scene, camera);
    const png = renderer.domElement.toDataURL().split(',')[1]!;
    renderer.dispose();
    disposeBlocks(scene);
    return { missing, full, half, empty, png };
  });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(info.outputPath('bloques.png'), Buffer.from(result.png, 'base64'));
  expect(result.missing).toEqual([]);
  expect(result.full).toEqual([560, 560]);
  expect(result.half).toEqual([576]);
  expect(result.empty).toEqual([]);
  expect(errors).toEqual([]);
});

test('Java community prefabs import, preview, rotate, place the Burro and reload without expanding the hierarchy', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', async (dialog) => {
    errors.push(dialog.message());
    await dialog.dismiss();
  });
  await page.evaluate(() => {
    const g = (window as any).game;
    g.editorExplorer.show();
    g.editorExplorer.switchTab('library');
  });
  await page.getByRole('button', { name: /^Minecraft \(3\)/ }).click();
  const cards = page.locator('.vp-exp-prefab-card');
  await expect(cards).toHaveCount(3);
  await page.screenshot({ path: info.outputPath('prefabs.png') });
  const bar = page.locator('.vp-prefab-bar');
  for (const name of ['puente.schem', 'fuente.nbt']) {
    const pending = page.waitForEvent('filechooser');
    await page.getByText('Importar .schem · .nbt', { exact: true }).click();
    await (await pending).setFiles('public/assets/schem/' + name);
    await expect(bar).toBeVisible();
    await expect(bar).toContainText(name.split('.')[0]!);
    await bar.getByRole('button', { name: 'Cancelar' }).click();
    await expect(bar).toBeHidden();
  }
  await expect(cards).toHaveCount(5);
  await cards.filter({ hasText: 'Burro' }).getByRole('button', { name: 'Colocar' }).click();
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'Girar' }).click();
  await page.waitForFunction(() =>
    (window as any).game.editorExplorer.prefabPlacement.group.children.some(
      (c: any) => c.userData.structureReady,
    ),
  );
  await bar.getByRole('button', { name: 'Colocar' }).click();
  await expect(bar).toBeHidden();
  const ready = () =>
    page.waitForFunction(() =>
      (window as any).game.sceneManager.scene.children.some((c: any) => c.userData.structureReady),
    );
  await ready();
  const summary = await page.evaluate(async () => {
    const g = (window as any).game;
    const b = g.sceneManager.scene.children.find((n: any) => n.userData.structureReady);
    const THREE = await import('/node_modules/three/build/three.module.js' as string);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd3eafa);
    for (const c of b.children) scene.add(new THREE.Mesh(c.geometry, c.material));
    const camera = new THREE.OrthographicCamera(-76, 76, 57, -57, 1, 500);
    camera.position.set(192, 57, 95);
    camera.lookAt(0, 0, 0);
    const sun = new THREE.DirectionalLight(0xffefdc, 2.3);
    sun.position.set(80, 135, 55);
    scene.add(sun, new THREE.HemisphereLight(0xe6f4ff, 0xdbc5ad, 1.55));
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(900, 675);
    renderer.render(scene, camera);
    const png = renderer.domElement.toDataURL().split(',')[1];
    renderer.dispose();
    const root = '/src/client/blocks/';
    const { decode } = await import(root + 'StructureData.ts');
    const { snapToStructure, structureOverlaps } = await import(root + 'StructureMesh.ts');
    const { blocks } = await import(root + 'BlockWorld.ts');
    const structure = b.userData.logicProperties.structure;
    const models = blocks(g.sceneManager.scene).models;
    const missing = [];
    for (const { id, state } of structure.palette) {
      const shape = await models.get(id, state, 0, true);
      if (!shape.faces.length || shape.faces.some((f: any) => f.tile.missing)) missing.push(id);
    }
    const [w, h, l] = structure.size;
    const i = decode(structure).findLastIndex((v: number) => v !== 0);
    const cell = b.localToWorld(
      new THREE.Vector3(
        (i % w) + 0.5 - w / 2,
        Math.floor(i / (w * l)) + 0.5 - h / 2,
        (Math.floor(i / w) % l) + 0.5 - l / 2,
      ),
    );
    const top = cell.clone().add(new THREE.Vector3(0.1, 0.5, 0.2));
    const next = snapToStructure(b, top, new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 1, 1));
    const occupied = (center: any) =>
      structureOverlaps(
        b,
        new THREE.Box3().setFromCenterAndSize(center, new THREE.Vector3(0.95, 0.95, 0.95)),
      );
    g.updateEnvironmentConfig({ blockLabPbr: { enabled: true, normal: 1.75 } });
    const data = JSON.parse(JSON.stringify(g.saveMap()));
    const entries = data.objects.filter((o: any) => o.type === 'java_structure');
    const result = {
      entries: entries.length,
      pbr: b.children.some((c: any) => c.material?.isMeshStandardMaterial),
      count: entries[0].logicProperties.structure.count,
      colliders: b.userData.rigidBody.numColliders(),
      offsets: [Math.abs(b.position.x % 1), Math.abs(b.position.z % 1)],
    };
    g.loadMap(data);
    return {
      ...result,
      png,
      missing,
      occupied: occupied(cell),
      above: occupied(next),
      snap: next.distanceTo(cell.clone().add(new THREE.Vector3(0, 1, 0))),
    };
  });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(info.outputPath('burro.png'), Buffer.from(summary.png, 'base64'));
  expect(summary.missing).toEqual([]);
  expect(summary.occupied).toBe(true);
  expect(summary.above).toBe(false);
  expect(summary.snap).toBeLessThan(1e-6);
  expect(summary.count).toBe(67996);
  expect(summary.entries).toBe(1);
  expect(summary.pbr).toBe(true);
  expect(summary.colliders).toBeGreaterThan(1);
  expect(summary.offsets).toEqual([0.5, 0]);
  await ready();
  expect(
    await page.evaluate(() => {
      const g = (window as any).game;
      const prefab = g.sceneManager.scene.children.find((c: any) => c.userData.structureReady);
      return [
        g.environmentConfig.blockLabPbr.normal,
        prefab.children.some((c: any) => c.material?.isMeshStandardMaterial),
      ];
    }),
  ).toEqual([1.75, true]);
  expect(errors).toEqual([]);
});

test('Java community imports stay local until sync and an uploaded structure can be placed', async ({
  page,
}) => {
  const sent: any[] = [];
  await page.route('**/api/prefabs', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const body = route.request().postDataJSON();
    sent.push(body);
    await route.fulfill({ json: { ...body, id: 'example-server-id', slug: 'fuente-test', version: 1 } });
  });
  const messages: string[] = [];
  page.on('dialog', async (d) => {
    messages.push(d.message());
    await d.dismiss();
  });
  await page.evaluate(() => {
    const e = (window as any).game.editorExplorer;
    e.show();
    e.switchTab('library');
  });
  const upload = page.waitForEvent('filechooser');
  await page.getByText('Importar .schem · .nbt', { exact: true }).click();
  await (await upload).setFiles('public/assets/schem/fuente.nbt');
  const bar = page.locator('.vp-prefab-bar');
  await expect(bar).toBeVisible();
  await page.waitForFunction(() =>
    (window as any).game.editorExplorer.prefabPlacement.group.children.some(
      (c: any) => c.userData.structureReady,
    ),
  );
  await bar.getByRole('button', { name: 'Colocar' }).click();
  await page.waitForFunction(() =>
    (window as any).game.sceneManager.scene.children.some((c: any) => c.userData.structureReady),
  );
  expect(
    await page.evaluate(
      () =>
        (window as any).game.saveMap().objects.find((o: any) => o.type === 'java_structure').logicProperties
          .structure.count,
    ),
  ).toBe(158);
  await page.evaluate(() => (window as any).game.editorExplorer.switchTab('library'));
  expect(sent).toHaveLength(0);
  await page.getByRole('button', { name: 'Más opciones para fuente', exact: true }).click();
  await page.getByText('Sincronizar', { exact: true }).click();
  await expect.poll(() => messages.length).toBe(1);
  expect(messages[0]).toContain('sincronizado con éxito');
  expect(sent).toHaveLength(1);
  expect(sent[0].data.objects[0].logicProperties.structure.count).toBe(158);
  expect(sent[0].isPublished).toBe(false);
});

test('Java atlas keeps a solid wall opaque between cubes at different zoom levels', async ({ page }) => {
  const counts = await page.evaluate(async () => {
    const base = '/src/client/blocks/';
    const THREE = await import('/node_modules/three/build/three.module.js' as string);
    const { Batch } = await import(base + 'Geometry.ts');
    const { blocks, disposeBlocks } = await import(base + 'BlockWorld.ts');
    const scene = new THREE.Scene();
    const model = await blocks(scene).models.get('minecraft:oak_log');
    const front = model.faces.find((f: any) => f.cull?.z === 1);
    const batch = new Batch();
    const matrix = new THREE.Matrix4(),
      color = new THREE.Color();
    for (let i = -32; i < 32; i++)
      for (let j = -32; j < 32; j++) batch.add(front, matrix.makeTranslation(i, j, 0), color);
    const geo = batch.build();
    scene.add(new THREE.Mesh(geo, front.tile.page.materials[0]), new THREE.AmbientLight(0xffffff, 1));
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    const size = 256;
    renderer.setSize(size, size);
    const gl = renderer.getContext(),
      pixels = new Uint8Array(size * size * 4);
    const result = [];
    for (const zoom of [3.8, 17.3, 38.7]) {
      const cam = new THREE.OrthographicCamera(-zoom / 2, zoom / 2, zoom / 2, -zoom / 2, 0.1, 200);
      cam.position.set(18, 24, 91);
      cam.lookAt(0.3, 0.18, 0);
      renderer.render(scene, cam);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let holes = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) holes++;
      result.push(holes);
    }
    geo.dispose();
    renderer.dispose();
    disposeBlocks(scene);
    return result;
  });
  expect(counts).toEqual([0, 0, 0]);
});

test('Java automatic stair corners follow the cursor, reset on ground and survive save', async ({
  page,
}, info) => {
  await page.evaluate(() => {
    const m = (window as any).game.constructionMenu;
    if (!m.isVisible) m.toggle();
  });
  await page.getByText('Librería de Objetos', { exact: true }).click();
  const section = page.locator('.java-blocks');
  await section.locator('summary').click();
  await section.locator('[data-block="minecraft:oak_stairs"]').click();
  await section.locator('[data-variant="minecraft:spruce_stairs"]').click();
  await expect(page.locator('.jb-inspector').getByLabel('Forma')).toHaveValue('');
  await page.locator('.jb-inspector').getByLabel('Ajustar a cuadrícula').check();
  await page.getByRole('button', { name: 'Equipar bloque' }).click();
  await page.screenshot({ path: info.outputPath('escaleras.png') });
  const result = await page.evaluate(async () => {
    const g = (window as any).game,
      p = g.placementManager,
      scene = g.sceneManager.scene;
    const item = g.inventoryManager.getCurrentItem(),
      cam = p.camera;
    const { placementState } = await import('/src/client/blocks/BlockPlacement.ts' as string);
    g.constructionMenu.toggle();
    p.isPointerOverCanvas = true;
    p.pointerNDC.set(0, 0);
    const aim = (x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
      cam.position.set(x, y, z);
      cam.lookAt(tx, ty, tz);
      cam.updateMatrixWorld(true);
      scene.updateMatrixWorld(true);
      return p.update(item, 0)?.toArray();
    };
    const place = () => {
      if (!item.use({ game: g, scene, world: g.world, placementManager: p })) throw Error('Placement failed');
    };
    const floor = (x: number) => {
      p.setAerialGrid(true);
      p.aerialGridFixed = true;
      p.aerialCollider.position.y = 10;
      aim(x, 16, 12.5, x, 10, 12.5);
      place();
      p.setAerialGrid(false);
    };
    floor(12.5);
    const base = scene.children.find((o: any) => o.userData.mapObjectType === 'java_block');
    for (let i = 0; i < 30 && !base.shape; i++) await new Promise((r) => requestAnimationFrame(r));
    const a = aim(18, 10.8, 12.25, 12.5, 10.8, 12.25),
      outer = p.blockPlacementState?.shape;
    place();
    const b = aim(8, 10.25, 12.3, 12.5, 10.25, 12.3),
      inner = p.blockPlacementState?.shape;
    place();
    floor(18.5);
    const hit = {
      object: base,
      point: base.position.clone().addScalar(0.2),
      face: { normal: base.position.clone().set(1, 0, 0) },
    };
    const auto = (id: string, turn = 0, props = {}) => placementState('minecraft:' + id, props, hit, turn);
    const log = auto('oak_log').axis,
      rotated = auto('oak_log', 1).axis,
      slab = auto('birch_slab').type,
      forced = auto('oak_stairs', 0, { shape: 'straight' }).shape;
    hit.face.normal.set(0, -1, 0);
    const lantern = auto('soul_lantern').hanging;
    const map = g.saveMap();
    const placed = map.objects
      .filter((o: any) => o.type === 'java_block')
      .map((o: any) => [o.logicProperties.blockId, o.logicProperties.blockState.shape]);
    const hotbar = item.logicProperties.blockState.shape;
    g.loadMap(JSON.parse(JSON.stringify(map)));
    return { a, b, outer, inner, placed, hotbar, log, rotated, slab, forced, lantern };
  });
  expect(result.a).toEqual([13.5, 10, 12.5]);
  expect(result.b).toEqual([11.5, 10, 12.5]);
  expect(result).toMatchObject({
    outer: 'outer_left',
    inner: 'inner_right',
    log: 'x',
    rotated: 'z',
    slab: 'top',
    forced: 'straight',
    lantern: 'true',
  });
  expect(result.hotbar).toBeUndefined();
  expect(result.placed).toEqual(
    ['straight', 'outer_left', 'inner_right', 'straight'].map((s) => ['minecraft:spruce_stairs', s]),
  );
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as any).game.sceneManager.scene.children
          .filter((o: any) => o.userData.mapObjectType === 'java_block')
          .map((o: any) => o.shape?.boxes.length),
      ),
    )
    .toEqual([2, 2, 3, 2]);
});

test('Java LabPBR shades a placed wall, adjusts live and restores the original atlas', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (/Shader Error|VALIDATE_STATUS|GL_INVALID|ERROR: 0:|INVALID_OPERATION/i.test(m.text()))
      errors.push(m.text());
  });
  const requests: string[] = [];
  page.on('request', (r) => {
    if (/_[ns]\.png$/.test(r.url())) requests.push(r.url());
  });
  await page.evaluate(async () => {
    const g = (window as any).game;
    const scene = g.sceneManager.scene;
    const { blocks } = await import('/src/client/blocks/BlockWorld.ts' as string);
    const { MapObjectItem } = await import('/src/client/items/MapObjectItem.ts' as string);
    const { dimensions } = await import('/src/client/blocks/Catalog.ts' as string);
    const runtime = blocks(scene);
    await runtime.ready;
    const ids = ['chiseled_sandstone', 'gold_block', 'iron_block'];
    const models = await Promise.all(ids.map((id) => runtime.models.get('minecraft:' + id)));
    const tiles = models.map((model) => model.faces.find((f: any) => f.cull?.z === 1).tile);
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 3; x++) {
        const id = ids[x === 2 ? 1 + y : 0]!;
        const it = new MapObjectItem(id, id, 'java_block', '', 0xffffff, dimensions(id));
        it.logicProperties = { blockId: 'minecraft:' + id };
        it.spawnObject(scene, g.world, { x: 4.5 + x, y: 4 + y, z: 4.5 }, 0);
      }
    g.labTest = { tiles };
  });
  await page.waitForFunction(() =>
    (window as any).game.sceneManager.scene.children.some((o: any) => o.userData.blockChunk),
  );
  const flat = await page.evaluate(async () => {
    const g = (window as any).game;
    const THREE = await import('/node_modules/three/build/three.module.js' as string);
    const parts = g.sceneManager.scene.children.filter((o: any) => o.userData.blockChunk);
    const bounds = new THREE.Box3();
    for (const mesh of parts) bounds.expandByObject(mesh);
    const target = bounds.getCenter(new THREE.Vector3());
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(0xfff3dc, 3);
    sun.position.set(-5, 5, 3);
    scene.add(sun, new THREE.AmbientLight(0xfffaff, 1.05));
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(720, 460);
    scene.background = new THREE.Color(0x202531);
    const camera = new THREE.PerspectiveCamera(27, 720 / 460, 0.1, 100);
    camera.position.copy(target).add(new THREE.Vector3(0.48, 0.24, 4.35));
    camera.lookAt(target);
    const canvas = document.createElement('canvas');
    canvas.width = 1448;
    canvas.height = 510;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#151923';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    g.labTest.draw = (label?: string, x = 0) => {
      const meshes = parts.map((part: any) => new THREE.Mesh(part.geometry, part.material));
      scene.add(...meshes);
      renderer.render(scene, camera);
      scene.remove(...meshes);
      if (label) {
        ctx.drawImage(renderer.domElement, x, 50);
        ctx.font = '600 21px sans-serif';
        ctx.fillStyle = '#fafafa';
        ctx.fillText(label, x + 16, 33);
      }
      return renderer.domElement.toDataURL();
    };
    Object.assign(g.labTest, {
      canvas,
      renderer,
      scene,
      parts,
      original: parts[0].material,
      geometry: parts[0].geometry,
    });
    return g.labTest.draw('LabPBR apagado');
  });
  expect(requests).toEqual([]);
  await page.keyboard.press('e');
  const menu = page.locator('#construction-menu');
  await menu.getByText('Config Entorno', { exact: true }).click();
  const panel = menu.getByRole('region', { name: /Shaders de bloques/ });
  const enabled = panel.getByRole('checkbox', { name: 'Activar LabPBR' });
  await expect(enabled).not.toBeChecked();
  await enabled.check();
  await page.waitForFunction(() =>
    (window as any).game.labTest.tiles.every((t: any) => t.page.lab.maps && !t.page.lab.running),
  );
  const shaded = await page.evaluate(() => {
    const g = (window as any).game;
    const t = g.labTest;
    const image = t.draw('LabPBR encendido · Simplista', 728);
    const values = t.tiles.map((tile: any) => {
      const lab = tile.page.lab;
      const start = (tile.y * tile.page.size + tile.x) * 4;
      return lab.maps.s.image.data[start + 1];
    });
    return {
      image,
      values,
      comparison: t.canvas.toDataURL().split(',')[1],
      saved: g.saveMap().environmentConfig.blockLabPbr,
    };
  });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(info.outputPath('labpbr.png'), Buffer.from(shaded.comparison, 'base64'));
  await panel.screenshot({ path: info.outputPath('panel.png') });
  expect(errors).toEqual([]);
  expect(shaded.values).toEqual([10, 231, 230]);
  expect(shaded.saved).toMatchObject({ enabled: true, depth: 1.5 });
  expect(shaded.image !== flat).toBe(true);
  await panel.getByRole('slider', { name: 'Reflejos' }).fill('0.4');
  const changed = await page.evaluate(() => {
    const g = (window as any).game;
    return { image: g.labTest.draw(), reflection: g.saveMap().environmentConfig.blockLabPbr.reflection };
  });
  expect(changed.reflection).toBe(0.4);
  expect(changed.image !== shaded.image).toBe(true);
  await panel.getByRole('button', { name: 'Ligero' }).click();
  await expect(panel.getByRole('slider', { name: 'Profundidad y sombras' })).toHaveValue('0');
  const light = await page.evaluate(() => (window as any).game.labTest.draw());
  expect(light !== shaded.image).toBe(true);
  await panel.getByRole('slider', { name: 'Intensidad del relieve' }).fill('0');
  const smooth = await page.evaluate(() => (window as any).game.labTest.draw());
  expect(smooth !== light).toBe(true);
  await panel.getByRole('button', { name: 'Simplista' }).click();
  expect((await page.evaluate(() => (window as any).game.labTest.draw())) === shaded.image).toBe(true);
  const reflected = await page.evaluate(async () => {
    const t = (window as any).game.labTest;
    const THREE = await import('/node_modules/three/build/three.module.js' as string);
    const face = document.createElement('canvas');
    face.width = face.height = 32;
    const ctx = face.getContext('2d')!;
    ctx.fillStyle = '#4397ef';
    ctx.fillRect(0, 0, 32, 32);
    const cube = new THREE.CubeTexture(Array(6).fill(face));
    cube.needsUpdate = true;
    t.scene.environment = cube;
    const image = t.draw();
    t.scene.environment = null;
    cube.dispose();
    return image;
  });
  expect(reflected !== shaded.image).toBe(true);
  await enabled.uncheck();
  const restored = await page.evaluate(() => {
    const t = (window as any).game.labTest;
    const image = t.draw();
    t.renderer.dispose();
    return {
      image,
      same: t.parts[0].material === t.original && t.parts[0].geometry === t.geometry,
      released: !t.tiles[0].page.lab.maps,
    };
  });
  expect(restored.same && restored.released && restored.image === flat).toBe(true);
  expect(errors).toEqual([]);
});

test('Java items from Rappenem equip, extrude, mine, eat, and wear armor from the hotbar and hand', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (/Shader Error|VALIDATE_STATUS|GL_INVALID|ERROR: 0:/i.test(m.text())) errors.push(m.text());
  });
  await page.keyboard.press('e');
  await page.getByText('Librería de Objetos', { exact: true }).click();
  const root = page.locator('.java-items');
  await root.locator('summary').click();
  const select = async (id: string) => {
    await root.getByLabel('Buscar ítems').fill(id);
    await root.locator('[data-item="' + id + '"]').click();
    await page.getByRole('button', { name: 'Equipar ítem', exact: true }).click();
  };
  await expect(root.locator('[data-item="diamond_pickaxe"]')).toBeVisible();
  await root.locator('[data-item="diamond_pickaxe"]').click();
  await page.screenshot({ path: info.outputPath('items.png') });
  await select('diamond_helmet');
  await page
    .locator('.vp-hotbar-slot')
    .filter({ has: page.locator('img[alt="Casco de diamante"]') })
    .first()
    .click({ button: 'right' });
  await expect(root.getByRole('button', { name: 'Quitar Casco de diamante' })).toBeVisible();
  await select('diamond_chestplate');
  await page.evaluate(() => {
    const g = (window as any).game;
    g.constructionMenu.toggle();
    g.cameraController.setCameraMode('first-person', false);
  });
  await page.mouse.click(640, 400, { button: 'right' });
  await page.waitForFunction(() => (window as any).game.javaGear.wear.defense === 11);
  const equip = async (key: string) =>
    page.evaluate(async (key) => {
      const { createItemFromNetworkData } = await import(
        '/src/client/items/ItemNetworkSerializer.ts' as string
      );
      const g = (window as any).game;
      g.inventoryManager.setItem(
        g.inventoryManager.currentSlotIndex,
        createItemFromNetworkData({ type: 'java_item', key }),
      );
    }, key);
  for (const id of ['diamond_leggings', 'diamond_boots']) {
    await equip(id);
    await page.waitForFunction(() => (window as any).game.interaction.canBuild, undefined, { timeout: 2500 });
    await page.mouse.click(640, 400, { button: 'right' });
    expect(
      await page.evaluate(() => {
        const g = (window as any).game;
        return g.inventoryManager.getCurrentItem()?.key ?? null;
      }),
    ).toBeNull();
  }
  await page.waitForFunction(() => (window as any).game.javaGear.wear.meshes.length === 9);
  await equip('diamond_pickaxe');
  await page.waitForFunction(() => {
    const g = (window as any).game;
    const hand = g.sceneManager.camera.getObjectByName('Mano · Java');
    return (
      hand?.visible &&
      hand.getObjectByName('Ítem · diamond_pickaxe')?.geometry.index.count > 12 &&
      g.javaGear.hands.lift === 0
    );
  });
  await page.evaluate(() => {
    const g = (window as any).game;
    g.sceneManager.renderer.setPixelRatio(1);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath('hand.png') });
  const result = await page.evaluate(async () => {
    const g = (window as any).game,
      cam = g.sceneManager.camera;
    const { MapObjectItem } = await import('/src/client/items/MapObjectItem.ts' as string);
    const stone = new MapObjectItem('stone', 'Piedra', 'java_block', '', 0xffffff, { x: 1, y: 1, z: 1 });
    stone.logicProperties = { blockId: 'minecraft:stone' };
    const p = cam.getWorldDirection(cam.position.clone()).multiplyScalar(2.3).add(cam.position);
    stone.spawnObject(g.sceneManager.scene, g.world, { x: p.x, y: p.y - 0.5, z: p.z }, 0);
    const c = g.character;
    c.noClip = false;
    c.currentHealth = 50;
    c.endRespawnProtection?.();
    c.takeDamage(10);
    return [g.javaGear.wear.defense, c.currentHealth];
  });
  expect(result).toEqual([20, 48]);
  await page.waitForFunction(() =>
    (window as any).game.sceneManager.scene.children.some((o: any) => o.userData.blockChunk),
  );
  await page.mouse.click(640, 400);
  await page.waitForFunction(
    () =>
      !(window as any).game.sceneManager.scene.children.some(
        (o: any) => o.userData.mapObjectType === 'java_block',
      ),
  );
  await page.evaluate(() => {
    const g = (window as any).game;
    g.editorHistory.undo();
    g.cameraController.setCameraMode('third-person', false);
  });
  await page.waitForFunction(() =>
    (window as any).game.sceneManager.scene.children.some(
      (o: any) => o.userData.mapObjectType === 'java_block',
    ),
  );
  await page.waitForTimeout(350);
  const portrait = await page.evaluate(async () => {
    const g = (window as any).game;
    const T = await import('/node_modules/three/build/three.module.js' as string);
    const avatar = g.character.getActiveModelGroup().clone();
    avatar.visible = true;
    avatar.position.set(0, 0, 0);
    avatar.rotation.set(0, 0, 0);
    const scene = new T.Scene();
    scene.background = new T.Color(0x232b42);
    const key = new T.DirectionalLight(0xfff8ec, 2.1);
    key.position.set(-4, 5, 4);
    scene.add(avatar, key, new T.AmbientLight(0xffffff, 1.5));
    const renderer = new T.WebGLRenderer({ antialias: true });
    renderer.setSize(1024, 600);
    const camera = new T.OrthographicCamera(-1.85, 1.85, 1.084, -1.084, 0.01, 40);
    camera.position.set(0, 1.42, 6);
    camera.lookAt(0, 0.91, 0);
    avatar.position.x = -0.87;
    avatar.rotation.y = 0.36;
    const back = avatar.clone();
    back.rotation.y = Math.PI - 0.55;
    back.position.x = 0.72;
    scene.add(back);
    renderer.render(scene, camera);
    const png = renderer.domElement.toDataURL().split(',')[1];
    renderer.dispose();
    return png;
  });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(info.outputPath('armor.png'), Buffer.from(portrait, 'base64'));
  await equip('apple');
  await page.mouse.click(640, 400, { button: 'right' });
  await page.waitForFunction(() => (window as any).game.javaGear.action?.motion === 'eat');
  await page.waitForFunction(() => !(window as any).game.inventoryManager.getCurrentItem());
  expect(await page.evaluate(() => (window as any).game.character.currentHealth)).toBe(56);
  expect(errors).toEqual([]);
});
test('Java items catalog maps every playable image and restores inventory and equipment', async ({
  page,
}) => {
  const out = await page.evaluate(async () => {
    const g = (window as any).game;
    const { itemCatalog } = await import('/src/client/items/java/Catalog.ts' as string);
    const { serializeItemForNetwork, createItemFromNetworkData } = await import(
      '/src/client/items/ItemNetworkSerializer.ts' as string
    );
    const make = (key: string) => createItemFromNetworkData({ type: 'java_item', key });
    const { itemTemplate, startingItem } = await import('/src/client/items/InitialInventory.ts' as string);
    const entries = itemCatalog(g.javaGear.world.models.resources);
    const bad = [];
    for (let i = 0; i < entries.length; i += 16)
      await Promise.all(
        entries.slice(i, i + 16).map(async (e: any) => {
          const tool = make(e.id);
          const instance = createItemFromNetworkData(serializeItemForNetwork(tool));
          const art = await g.javaGear.world.sprites.get(e.id);
          const canvas = art?.material.map.image;
          const edge = canvas && Math.max(canvas.width, canvas.height);
          const grip = art?.grip.pivot;
          const alpha = canvas
            ?.getContext('2d')
            .getImageData(
              Math.floor(grip.x * edge + canvas.width / 2),
              Math.floor(canvas.height / 2 - grip.y * edge),
              1,
              1,
            ).data[3];
          if (
            !art ||
            alpha < 32 ||
            (e.kind === 'sword' && !instance.blade?.slots.some((s: any) => s.skill === 'guard')) ||
            art.geometry.index.count <= 12 ||
            instance.uid !== tool.uid ||
            !startingItem(tool) ||
            createItemFromNetworkData(itemTemplate(tool)).entry?.id !== e.id
          )
            bad.push(e.id);
        }),
      );
    const inv = g.inventoryManager,
      index = inv.currentSlotIndex;
    const first = make('iron_boots'),
      second = make('diamond_boots');
    inv.setItem(index, first);
    g.javaGear.equip(index);
    inv.setItem(index, second);
    g.javaGear.equip(index);
    const swapped = inv.getCurrentItem() === first && g.javaGear.wear.worn.get('boots') === second;
    const count = entries.length;
    return {
      bad,
      count,
      swapped,
      removed: g.javaGear.unequip('boots'),
      armor: entries.filter((e: any) => e.slot).length,
    };
  });
  console.log('Java catalog', out);
  expect(out.count).toBeGreaterThan(320);
  expect(out).toMatchObject({ bad: [], swapped: true, removed: true, armor: 28 });
});
test('Java items use tools on existing blocks, interrupt eating and charge the bow', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const result = await page.evaluate(async () => {
    const g = (window as any).game,
      inv = g.inventoryManager,
      gear = g.javaGear;
    const { createItemFromNetworkData } = await import(
      '/src/client/items/ItemNetworkSerializer.ts' as string
    );
    const { MapObjectItem } = await import('/src/client/items/MapObjectItem.ts' as string);
    const make = (key: string) => createItemFromNetworkData({ type: 'java_item', key });
    function use(key: string) {
      const item = make(key);
      inv.setItem(inv.currentSlotIndex, item);
      g.useCurrentItem(true);
      return item;
    }
    g.cameraController.setCameraMode('first-person', false);
    const cam = g.sceneManager.camera;
    cam.position.set(8, 6, 8);
    cam.lookAt(8, 0, 8);
    const dirt = new MapObjectItem('dirt', 'Tierra', 'java_block', '', 0xffffff, { x: 1, y: 1, z: 1 });
    dirt.logicProperties = { blockId: 'minecraft:dirt' };
    dirt.spawnObject(g.sceneManager.scene, g.world, { x: 8, y: 1, z: 8 }, 0);
    const ids = () =>
      g.sceneManager.scene.children
        .filter((o: any) => o.userData.mapObjectType === 'java_block')
        .map((o: any) => o.userData.logicProperties.blockId);
    g.sceneManager.scene.updateMatrixWorld(true);
    const hoe = use('iron_hoe');
    gear.update(0.26);
    const cultivated = ids();
    gear.update(0.4);
    g.sceneManager.scene.updateMatrixWorld(true);
    use('wheat_seeds');
    const planted = ids();
    g.editorHistory.undo();
    const undo = ids();
    g.editorHistory.undo();
    const original = ids();
    const apple = use('apple');
    const health = (g.character.currentHealth = 45);
    const index = inv.currentSlotIndex;
    inv.selectSlot((index + 1) % inv.slots.length);
    gear.update(1.5);
    const cancelled = g.character.currentHealth === health && inv.slots[index] === apple;
    inv.setItem(index, make('arrow'));
    inv.setItem(inv.currentSlotIndex, make('bow'));
    return { cultivated, planted, undo, original, cancelled, uses: hoe.remaining };
  });
  expect(result).toEqual({
    cultivated: ['minecraft:farmland'],
    planted: ['minecraft:farmland', 'minecraft:wheat'],
    undo: ['minecraft:farmland'],
    original: ['minecraft:dirt'],
    cancelled: true,
    uses: 249,
  });
  await page.mouse.move(640, 400);
  await page.mouse.down({ button: 'left' });
  await page.waitForFunction(
    () => (window as any).game.sceneManager.camera.getObjectByName('Ítem · bow_pulling_2')?.visible,
    undefined,
    { timeout: 5000 },
  );
  await page.mouse.up({ button: 'left' });
  const shot = await page.evaluate(() => {
    const g = (window as any).game;
    return {
      uses: g.inventoryManager.getCurrentItem().remaining,
      fired: g.projectiles.some((p: any) => p.weaponId === 'minecraft:bow'),
      arrow: g.inventoryManager.slots.some((item: any) => item?.key === 'arrow'),
    };
  });
  expect(shot).toEqual({ uses: 383, fired: true, arrow: false });
  expect(errors).toEqual([]);
});
test('Java items share visible equipment, load pack overrides and release the spyglass', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const g = (window as any).game;
    const { RemotePlayer } = await import('/src/client/network/RemotePlayer.ts' as string);
    const { createItemFromNetworkData } = await import(
      '/src/client/items/ItemNetworkSerializer.ts' as string
    );
    const remote = new RemotePlayer(g.sceneManager.scene, g.world, 'equipment', 'Prueba');
    const gear = g.javaGear,
      inv = g.inventoryManager,
      cam = g.sceneManager.camera;
    const set = (key: string) =>
      inv.setItem(inv.currentSlotIndex, createItemFromNetworkData({ type: 'java_item', key }));
    set('iron_helmet');
    gear.equip(inv.currentSlotIndex);
    set('spyglass');
    const initial = cam.zoom;
    g.useCurrentItem(true);
    gear.update(0.1);
    const zoom = cam.zoom / initial;
    set('iron_sword');
    gear.update(0.1);
    const restored = cam.zoom === initial;
    remote.setState({ equippedWeapon: 'magic_astral_blade', javaGear: gear.networkState() });
    remote.update(0.01);
    await Promise.all([gear.world.sprites.get('iron_sword'), gear.world.sprites.armorMap('iron', false)]);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const model = remote.polygonModelSkin.model;
    const visible =
      !!remote.polygonModelSkin.motion.frame?.sword &&
      !model.getObjectByName('astralGlow') &&
      !!model.getObjectByName('Ítem · iron_sword') &&
      !!model.getObjectByName('Armadura · helmet');
    remote.setState({ equippedWeapon: null, javaGear: null });
    remote.update(0.01);
    const removed =
      !model.getObjectByName('Ítem · iron_sword') && !model.getObjectByName('Armadura · helmet');
    remote.dispose();
    const file = new File(
      [await gear.world.models.resources.read('minecraft/textures/item/diamond.png')],
      'iron_sword.png',
    );
    Object.defineProperty(file, 'webkitRelativePath', {
      value: 'Test/assets/minecraft/textures/item/iron_sword.png',
    });
    const before = await gear.world.sprites.get('iron_sword');
    const diamond = await gear.world.sprites.get('diamond');
    await gear.world.install([file]);
    const after = await gear.world.sprites.get('iron_sword');
    const override =
      before.geometry.index.count !== after.geometry.index.count &&
      after.geometry.index.count === diamond.geometry.index.count;
    const dropped = g.itemDropManager.dropItem(
      inv.removeCurrentItem(),
      g.character.getPosition(),
      cam.getWorldDirection(cam.position.clone()),
    );
    await new Promise((resolve) => requestAnimationFrame(resolve));
    return {
      zoom,
      restored,
      visible,
      removed,
      override,
      drop: !!dropped.mesh.getObjectByName('Ítem · iron_sword'),
    };
  });
  expect(result).toEqual({
    zoom: 3,
    restored: true,
    visible: true,
    removed: true,
    override: true,
    drop: true,
  });
});
test('Java items use the astral sword combat clock and pin the textured hilt to the hand', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.evaluate(async () => {
    const g = (window as any).game;
    const { createItemFromNetworkData } = await import(
      '/src/client/items/ItemNetworkSerializer.ts' as string
    );
    const item = createItemFromNetworkData({ type: 'java_item', key: 'diamond_sword' });
    g.inventoryManager.setItem(6, item);
    g.inventoryManager.selectSlot(6);
    g.cameraController.setCameraMode('third-person', false);
    await g.blade.effects.preload();
  });
  await page.waitForFunction(
    () => {
      const g = (window as any).game,
        skin = g.character.polygonModelSkin;
      return skin.motion.frame?.sword && skin.leftArmGroup.getObjectByName('Ítem · diamond_sword');
    },
    undefined,
    { timeout: 5500 },
  );
  const portrait = () =>
    page.evaluate(async () => {
      const g = (window as any).game;
      const T = await import('/node_modules/three/build/three.module.js' as string);
      const model = g.character.getActiveModelGroup().clone();
      model.visible = true;
      model.position.set(-0.34, 0, 0);
      model.rotation.set(0, 0.98, 0);
      const scene = new T.Scene();
      scene.background = new T.Color(0x26344c);
      const key = new T.DirectionalLight(0xfff8ec, 2.1);
      key.position.set(-4, 5, 4);
      const camera = new T.OrthographicCamera(-1.28, 1.28, 1.1, -1.1, 0.01, 40);
      camera.position.set(0, 1.25, 6);
      camera.lookAt(0, 0.9, 0);
      scene.add(key, new T.AmbientLight(0xffffff, 1.5), model);
      const r = new T.WebGLRenderer({ antialias: true });
      r.setSize(640, 550);
      r.render(scene, camera);
      const data = r.domElement.toDataURL().split(',')[1];
      r.dispose();
      return data;
    });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(info.outputPath('sword.png'), Buffer.from(await portrait(), 'base64'));
  await page.mouse.click(640, 400);
  const cut = await page.evaluate(() => {
    const g = (window as any).game;
    return [
      g.character.polygonModelSkin.motion.attack?.cue.move,
      g.inventoryManager.getCurrentItem().remaining,
      g.projectiles.length,
    ];
  });
  expect(cut).toEqual(['cut', 1560, 0]);
  await page.waitForTimeout(650);
  await page.mouse.click(640, 400, { button: 'right' });
  await page.waitForFunction(() => (window as any).game.blade.guarding, undefined, { timeout: 2000 });
  await page.waitForTimeout(230);
  const guard = await page.evaluate(async () => {
    const g = (window as any).game,
      skin = g.character.polygonModelSkin;
    const model = await g.javaGear.world.sprites.get('diamond_sword');
    const grip = skin.javaSwordGrip,
      mesh = grip.getObjectByName('Ítem · diamond_sword');
    const offset = mesh
      .localToWorld(model.grip.pivot.clone())
      .distanceTo(grip.getWorldPosition(model.grip.pivot.clone()));
    return [skin.motion.attack?.cue.move, offset < 1e-5, !!skin.model.getObjectByName('astralGlow')];
  });
  expect(guard).toEqual(['guard', true, false]);
  await writeFile(info.outputPath('block.png'), Buffer.from(await portrait(), 'base64'));
  await page.evaluate(() => {
    const g = (window as any).game;
    g.sceneManager.renderer.setPixelRatio(1);
    g.cameraController.setCameraMode('first-person', false);
  });
  await page.waitForFunction(
    () => (window as any).game.sceneManager.camera.getObjectByName('Mano · Java')?.visible,
  );
  await page.screenshot({ path: info.outputPath('guard.png') });
  await page.mouse.click(640, 400);
  await page.waitForFunction(
    () => (window as any).game.character.polygonModelSkin.motion.attack?.cue.move === 'barrage',
    undefined,
    { timeout: 2000 },
  );
  await page.evaluate(() => {
    const g = (window as any).game;
    g.inventoryManager.selectSlot(0);
  });
  await page.waitForFunction(() => {
    const g = (window as any).game;
    return !g.blade.guarding && !g.javaGear.hands.view.visible && !g.character.polygonModelSkin.javaSwordGrip;
  });
  expect(errors).toEqual([]);
});
test('Java items keep a continuous grip through impact, recovery and eating in both cameras', async ({
  page,
}, info) => {
  const out = await page.evaluate(async () => {
    const g = (window as any).game,
      h = g.javaGear.hands,
      art = g.javaGear.world.sprites;
    const { createItemFromNetworkData } = await import(
      '/src/client/items/ItemNetworkSerializer.ts' as string
    );
    const T = await import('/node_modules/three/build/three.module.js' as string);
    const c = g.character,
      skin = c.polygonModelSkin;
    const scene = new T.Scene();
    scene.background = new T.Color(0x26344c);
    const key = new T.DirectionalLight(0xfff8ec, 2.1);
    key.position.set(-4, 5, 4);
    scene.add(key, new T.AmbientLight(0xffffff, 1.5));
    const renderer = new T.WebGLRenderer({ antialias: true });
    const camera = new T.OrthographicCamera(-0.87, 0.87, 1.06, -1.06, 0.01, 40);
    camera.position.set(0, 1.25, 6);
    camera.lookAt(0, 0.9, 0);
    const cols = ['diamond_pickaxe', 'iron_axe', 'golden_shovel', 'diamond_hoe', 'apple'];
    const items = cols.map((key) => createItemFromNetworkData({ type: 'java_item', key }));
    const models = await Promise.all(cols.map((id) => art.get(id)));
    const board = document.createElement('canvas');
    board.width = 1500;
    board.height = 1170;
    const ctx = board.getContext('2d')!;
    const poses = [];
    let maxError = 0,
      mouth = 0;
    const cam = g.sceneManager.camera;
    for (const first of [false, true]) {
      g.cameraController.setCameraMode(first ? 'first-person' : 'third-person', false);
      skin.setFirstPerson(first);
      const width = first ? 300 : 300,
        height = first ? 218 : 367;
      renderer.setSize(width, height);
      if (first) {
        cam.aspect = width / height;
        cam.updateProjectionMatrix();
      }
      for (const [i, item] of items.entries()) {
        const a = item.key === 'apple' ? 'eat' : 'strike';
        const point = skin.upperBodyGroup.localToWorld(new T.Vector3(-0.35, 0.6, 1.35));
        h.update(0.3, item, art);
        await art.get(item.key);
        for (const t of [0, 0.27, 0.52, 0.59, 0.73, 1]) {
          h.update(0.01, item, art, a, t, point);
          const root = first ? h.view.palm : h.held;
          const mesh = root.getObjectByName('Ítem · ' + item.key);
          const grip = mesh.localToWorld(models[i].grip.pivot.clone());
          const palm = root.getWorldPosition(grip.clone());
          maxError = Math.max(maxError, palm.distanceTo(grip));
          if (first) {
            const sleeve = h.view.sleeve;
            const joint = sleeve.localToWorld(new T.Vector3(0, -6 + 0.024 / sleeve.scale.y, 0));
            maxError = Math.max(maxError, joint.distanceTo(palm));
          }
          if (t === 0.52 && !first) {
            poses.push(
              skin.leftArmGroup.rotation
                .toArray()
                .slice(0, 3)
                .map((n: number) => n.toFixed(2))
                .join(','),
            );
            if (a === 'eat')
              mouth = palm.distanceTo(skin.headGroup.localToWorld(new T.Vector3(0, 0.085, 0.225)));
          }
          if (t !== 0 && t !== 0.52) continue;
          if (first) {
            const viewCamera = new T.PerspectiveCamera(cam.fov, cam.aspect, cam.near, cam.far);
            scene.add(viewCamera);
            viewCamera.add(h.view);
            renderer.render(scene, viewCamera);
            cam.add(h.view);
            scene.remove(viewCamera);
          } else {
            const object = c.getActiveModelGroup().clone();
            object.visible = true;
            object.position.set(0, 0, 0);
            object.rotation.set(0, 0.88, 0);
            scene.add(object);
            renderer.render(scene, camera);
            object.removeFromParent();
          }
          ctx.drawImage(renderer.domElement, i * width, (first ? 734 : 0) + (t === 0 ? 0 : height));
        }
      }
    }
    renderer.dispose();
    return { poses, mouth, maxError, png: board.toDataURL().split(',')[1] };
  });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(info.outputPath('poses.png'), Buffer.from(out.png, 'base64'));
  expect(out.maxError).toBeLessThan(0.0001);
  expect(out.mouth).toBeLessThan(0.22);
  expect(new Set(out.poses).size).toBe(5);
});
test('Java items apply mining once on contact and cancel an interrupted swing', async ({ page }) => {
  const out = await page.evaluate(async () => {
    const g = (window as any).game,
      inv = g.inventoryManager,
      gear = g.javaGear;
    const { createItemFromNetworkData } = await import(
      '/src/client/items/ItemNetworkSerializer.ts' as string
    );
    const { MapObjectItem } = await import('/src/client/items/MapObjectItem.ts' as string);
    const cam = g.sceneManager.camera;
    g.cameraController.setCameraMode('first-person', false);
    cam.position.set(10, 6, 10);
    cam.lookAt(10, 0, 10);
    const block = new MapObjectItem('stone', 'Piedra', 'java_block', '', 0xffffff, { x: 1, y: 1, z: 1 });
    block.logicProperties = { blockId: 'minecraft:stone' };
    block.spawnObject(g.sceneManager.scene, g.world, { x: 10, y: 2, z: 10 }, 0);
    g.sceneManager.scene.updateMatrixWorld(true);
    const pick = createItemFromNetworkData({ type: 'java_item', key: 'wooden_pickaxe' });
    inv.setItem(6, pick);
    inv.selectSlot(6);
    g.useCurrentItem(false);
    gear.update(0.15);
    const before = pick.remaining;
    inv.selectSlot(0);
    gear.update(0.38);
    const cancelled = pick.remaining;
    inv.selectSlot(6);
    g.useCurrentItem(false);
    gear.update(0.21);
    const contact = !!gear.action.point;
    gear.update(0.13);
    gear.update(0.12);
    const swung = pick.remaining;
    cam.lookAt(10, 9, 10);
    g.useCurrentItem(false);
    gear.update(0.26);
    return { before, cancelled, contact, swung, miss: !gear.action.point, after: pick.remaining };
  });
  expect(out).toEqual({ before: 59, cancelled: 59, contact: true, swung: 58, miss: true, after: 58 });
});
test('Java items replicate a sword, guard and return to the original astral mesh between peers', async ({
  page,
  context,
}) => {
  const { connect, errors, close } = await dayTestSocket(page);
  const other = await context.newPage();
  try {
    await connect(page);
    await openEditor(other);
    await connect(other);
    await page.waitForFunction(() => (window as any).game.networkManager.remotePlayers.size === 1);
    const owner = await page.evaluate(async () => {
      const { createItemFromNetworkData } = await import(
        '/src/client/items/ItemNetworkSerializer.ts' as string
      );
      const g = (window as any).game;
      g.inventoryManager.setItem(6, createItemFromNetworkData({ type: 'java_item', key: 'iron_sword' }));
      g.inventoryManager.selectSlot(6);
      await g.blade.effects.preload();
      return g.networkManager.playerId;
    });
    const probe = () =>
      other.evaluate((id) => {
        const p = (window as any).game.networkManager.remotePlayers.get(id);
        const skin = p?.polygonModelSkin;
        return {
          sprite: !!skin?.model.getObjectByName('Ítem · iron_sword'),
          astral: !!skin?.model.getObjectByName('astralGlow'),
          guard: skin?.motion.attack?.cue.move === 'guard',
        };
      }, owner);
    await expect.poll(probe).toEqual({ sprite: true, astral: false, guard: false });
    await page.evaluate(() => (window as any).game.useCurrentItem(true));
    await expect.poll(probe).toEqual({ sprite: true, astral: false, guard: true });
    await page.evaluate(() => {
      const g = (window as any).game;
      g.inventoryManager.setItem(
        6,
        g.constructionMenu.libraryItems.find((i: any) => i.id === 'magic_astral_blade').clone(),
      );
    });
    await expect.poll(probe).toMatchObject({ sprite: false, astral: true });
    expect(errors).toEqual([]);
  } finally {
    close();
  }
});

test('Java bow switches between side-only classic frames and a two-handed draw in both views', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const result = await page.evaluate(async () => {
    const g = (window as any).game,
      gear = g.javaGear,
      h = gear.hands,
      art = gear.world.sprites,
      skin = g.character.polygonModelSkin;
    const { createItemFromNetworkData } = await import(
      '/src/client/items/ItemNetworkSerializer.ts' as string
    );
    const T = await import('/node_modules/three/build/three.module.js' as string);
    const item = (key: string) => createItemFromNetworkData({ type: 'java_item', key });
    const bow = item('bow');
    await Promise.all([
      art.get('bow', true),
      ...['bow', 'arrow', 'bow_pulling_0', 'bow_pulling_1', 'bow_pulling_2', 'iron_axe'].map((id) =>
        art.get(id),
      ),
    ]);
    const pose = async (first: boolean, t: number, dt = 0.3) => {
      g.cameraController.setCameraMode(first ? 'first-person' : 'third-person', false);
      skin.setFirstPerson(first);
      h.update(dt, bow, art, t < 0 ? undefined : 'draw', Math.max(0, t));
      await art.get('bow');
      await Promise.resolve();
      h.update(0, bow, art, t < 0 ? undefined : 'draw', Math.max(0, t));
    };
    skin.setAnimationStyle('classic');
    const frames = [];
    for (const t of [-1, 0.1, 0.5, 1]) {
      await pose(true, t);
      frames.push(h.view.palm.children[0].name);
    }
    const classic = !h.view.sleeve.visible && !h.view.support.visible && h.view.palm.position.x > 0.09;
    await pose(false, 1);
    const third = h.held.parent === skin.leftArmGroup && !!h.held.getObjectByName('Ítem · bow_pulling_2');
    skin.setAnimationStyle('procedural');
    await pose(true, 0.05);
    const before = h.bow.nock.y;
    await pose(true, 1);
    const drawn = h.bow.nock.y;
    const two = h.view.sleeve.visible && h.view.support.visible && h.bow.group.visible && h.bow.arrow.visible;
    const error = (s: any, target: any) =>
      s.localToWorld(new T.Vector3(0, -6 + 0.024 / s.scale.y, 0)).distanceTo(target);
    const handError = Math.max(
      error(h.view.support, h.bow.group.getWorldPosition(new T.Vector3())),
      error(h.view.sleeve, h.bow.group.localToWorld(h.bow.fingers.clone())),
    );
    await pose(false, 1);
    const attached = h.held.parent === skin.rightArmGroup && h.bow.group.parent === h.display;
    const pull = skin.leftArmGroup.quaternion.clone();
    const ready = h.bow.group.localToWorld(h.bow.fingers.clone());
    const release = async () => {
      await pose(false, -1, 0.04);
      return !h.bow.arrow.visible && h.bow.nock.y > drawn + 0.2;
    };
    const fired = await release();
    await pose(false, -1, 0.45);
    const returned =
      pull.angleTo(skin.leftArmGroup.quaternion) > 0.1 &&
      ready.distanceTo(h.bow.group.localToWorld(h.bow.fingers.clone())) > 0.15;
    h.update(0.3, item('iron_axe'), art);
    const axis = new T.Vector3(1, 0, 0).applyQuaternion(h.display.quaternion);
    const edge = new T.Vector3(0, 1, 0).applyQuaternion(h.display.quaternion);
    return {
      frames,
      classic,
      third,
      two,
      handError,
      attached,
      fired,
      returned,
      draw: before - drawn,
      tool: axis.z > 0.99 && edge.y < -0.99 && !h.bow && !skin.model.getObjectByName('Arco · Procedural'),
    };
  });
  expect(result).toMatchObject({
    frames: ['Ítem · bow', 'Ítem · bow_pulling_0', 'Ítem · bow_pulling_1', 'Ítem · bow_pulling_2'],
    classic: true,
    third: true,
    two: true,
    attached: true,
    fired: true,
    returned: true,
    tool: true,
  });
  expect(result.handError).toBeLessThan(0.0001);
  expect(result.draw).toBeGreaterThan(0.3);
  expect(errors).toEqual([]);
});

test('Java hand blocks share the real stair mesh and rebound only after a valid grid placement', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const data = await page.evaluate(async () => {
    const g = (window as any).game,
      gear = g.javaGear,
      inv = g.inventoryManager,
      scene = g.sceneManager.scene,
      h = gear.hands;
    const { MapObjectItem } = await import('/src/client/items/MapObjectItem.ts' as string);
    const { RemotePlayer } = await import('/src/client/network/RemotePlayer.ts' as string);
    const id = 'minecraft:oak_stairs',
      name = 'Bloque en mano · ' + id;
    const stair = new MapObjectItem(id, 'Escalera', 'java_block', '', 0xffffff);
    stair.logicProperties = { blockId: id, blockState: { facing: 'east', half: 'top', shape: 'outer_left' } };
    const shape = await gear.world.models.get(id, stair.logicProperties.blockState);
    const size = gear.world.records.size;
    const set = (item: any) => {
      inv.setItem(inv.currentSlotIndex, item);
      gear.update(0.3);
    };
    g.cameraController.setCameraMode('first-person', false);
    set(stair);
    await gear.world.models.get(id, stair.logicProperties.blockState);
    const mesh = h.view.palm.getObjectByName(name);
    const map = shape.faces[0].tile.page.texture;
    const matches =
      mesh.material.map === map &&
      mesh.geometry.index.count === shape.faces.length * 6 &&
      shape.faces.length > 6;
    const remote = new RemotePlayer(scene, g.world, 'block-hand', 'Prueba');
    remote.setState({ javaGear: gear.networkState() });
    remote.update(0.02);
    await gear.world.models.get(id, stair.logicProperties.blockState);
    const copy = remote.polygonModelSkin.model.getObjectByName(name);
    const network = copy?.material.map === map && copy.geometry.index.count === mesh.geometry.index.count;
    remote.dispose();
    const p = g.placementManager;
    p.isPointerOverCanvas = true;
    p.pointerNDC.set(0, 0);
    p.setAerialGrid(true);
    p.aerialGridFixed = true;
    p.aerialCollider.position.y = 10;
    const aim = () => {
      p.camera.position.set(12.5, 16, 12.5);
      p.camera.lookAt(12.5, 10.5, 12.5);
      scene.updateMatrixWorld(true);
      p.camera.updateMatrixWorld(true);
      return p.update(stair, 0)?.toArray();
    };
    const snapped = aim();
    const before = gear.world.records.size - size;
    const place = () => stair.use({ scene, world: g.world, game: g, placementManager: p });
    p.placementGhost.visible = false;
    const invalid = !place() && !gear.networkState().motion;
    aim();
    const start = h.view.palm.position.clone();
    if (!place()) throw Error('Falta la colocación');
    const object = Array.from(gear.world.records).at(-1) as any;
    const at = object.position.clone();
    const body = object.userData.rigidBody.translation();
    const world = gear.world;
    world.update();
    await world.models.get(id, object.userData.logicProperties.blockState);
    // The chunk becomes drawable after its model-loading finalizer runs.
    const region = world.regions.get(object.region);
    for (let i = 0; i < 50 && region.pending.has(object); i++) await Promise.resolve();
    world.update();
    world.animatePlacement(object.landingStart + 60);
    const piece = Array.from(world.landing.keys())[0] as any;
    const bounce =
      piece.scale.y > 1.02 &&
      Math.abs(10 * piece.scale.y + piece.position.y - 10) < 0.0001 &&
      at.equals(object.position);
    world.animatePlacement(object.landingStart + 290);
    world.update();
    const merged = world.landing.size === 0 && !piece.parent;
    gear.update(0.083);
    const delta = h.view.palm.position.z - start.z;
    const rebound = gear.networkState().motion;
    gear.update(0.15);
    const overshoot = h.view.palm.position.z - start.z;
    g.cameraController.setCameraMode('third-person', false);
    gear.update(0.1);
    const visible = h.held.getObjectByName(name);
    const shared =
      visible.geometry === mesh.geometry &&
      visible.material.map === map &&
      visible.material !== shape.faces[0].tile.page.materials[0] &&
      visible.userData.ignorePlacementRaycast &&
      mesh.userData.ignorePlacementRaycast;
    const stable = at.equals(object.position) && at.distanceTo(body) < 0.001 && !gear.networkState().motion;
    set(null);
    return {
      matches,
      network,
      snapped,
      before,
      invalid,
      delta,
      overshoot,
      rebound,
      bounce,
      merged,
      stable,
      shared,
      removed: !h.held.parent && !h.view.visible && !h.block,
      placed: gear.world.records.size - size,
    };
  });
  expect(data).toMatchObject({
    matches: true,
    network: true,
    snapped: [12.5, 10, 12.5],
    before: 0,
    invalid: true,
    rebound: 'place',
    bounce: true,
    merged: true,
    stable: true,
    shared: true,
    removed: true,
    placed: 1,
  });
  expect(data.delta).toBeLessThan(-0.09);
  expect(data.overshoot).toBeGreaterThan(0.02);
  expect(errors).toEqual([]);
});
