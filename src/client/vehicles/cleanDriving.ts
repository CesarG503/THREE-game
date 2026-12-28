const CLASS = 'viper-driving-clean', STYLE = 'viper-driving-clean-style';
/** What belongs to building a map or to walking in it: the vehicle has its own instruments. The messages of the game stay. */
const TOOLS = ['#editor-hierarchy-explorer', '#viper-editor-quick', '#viper-editor-view-bar', '#viper-editor-tool-strip', '#inventory-container', '#aerial-grid-status', '#viper-gizmo-mode-badge', '#object-inspector', '#crosshair', '#chat-hint', '#hud-health', '#hud-jump', '#hud-stamina'];

/** Whether whoever is building is at the wheel right now, with nothing of the editor open over it. */
export const drivingClean = (game: any): boolean => game.gameMode === 'editor' && !!game.vehicleSystem?.isDriver && !game.constructionMenu?.isVisible && !game.cameraController?.isUIOpen;

/**
 * Leaves only the game on screen for the length of one frame. Nothing is closed, saved or forgotten: getting off brings
 * the selection, the grid and the panels back exactly as they were because they never changed.
 */
export function cleanDriving(game: any): () => void {
  const on = drivingClean(game);
  if (typeof document !== 'undefined' && document.body.classList.contains(CLASS) !== on) {
    if (on && !document.getElementById(STYLE)) { const style = document.createElement('style'); style.id = STYLE; style.textContent = `${TOOLS.map(id => `body.${CLASS} ${id}`).join(', ')} { visibility: hidden !important; } ${TOOLS.map(id => `body.${CLASS} ${id} *`).join(', ')} { visibility: hidden !important; pointer-events: none !important; }`; document.head.append(style); }
    document.body.classList.toggle(CLASS, on);
  }
  if (!on) return NOTHING;
  const gizmo = game.objectInspector?.transformGizmo, hidden = [game.sceneManager?.scene?.children.find((o: any) => o.name === 'mapGrid'), game.placementManager?.aerialVisual, gizmo?.helper, gizmo?.originMarkers, gizmo?.originPath, gizmo?.section, gizmo?.curveArc].filter(o => o?.visible);
  for (const object of hidden) object.visible = false;
  return () => { for (const object of hidden) object.visible = true; };
}
const NOTHING = () => {};
