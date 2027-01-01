import * as THREE from 'three';
import { isTextInput, resolveTextInputEscapeAction } from './keyboardGuards';

/** One owner per gesture. Panels never restore pointer lock; only canvas gestures do. */
export { isTextInput };

export type EditorTool = 'build' | 'edit';

export class InteractionCoordinator {
  private abort = new AbortController();
  private gesture: { owner: string; cancel: () => void } | null = null;
  private handledEvents = new WeakSet<Event>();
  private suspended = false;
  private suppressClick = false;
  public rightClickDragThreshold = 6;

  constructor(private game: any) {
    const options = { capture: true, signal: this.abort.signal };
    window.addEventListener('keydown', this.onKeyDown, options);
    window.addEventListener('blur', this.onBlur, options);
    window.addEventListener('focus', () => { this.suspended = false; this.sync(); }, options);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.onBlur();
    }, options);
    document.addEventListener('gamePauseChanged', () => this.sync(), options);
    document.addEventListener('focusin', () => this.sync(), options);
    document.addEventListener('focusout', () => queueMicrotask(() => {
      if (!this.abort.signal.aborted) this.sync();
    }), options);
    window.addEventListener('click', (event) => {
      if (this.suppressClick && event.target === this.game?.sceneManager?.renderer?.domElement) {
        this.suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, options);
    window.addEventListener('pointerdown', (event) => {
      // Keep editor gizmos and connectors out of weapon gestures. Don't
      // preventDefault here: the corresponding mouse events drive aim/fire.
      if (event.target === this.game.sceneManager?.renderer?.domElement && this.weaponEquipped) {
        event.stopPropagation();
      }
      this.suppressClick = false;
      if (this.suspended) { this.suspended = false; this.sync(); }
    }, options);
    window.addEventListener('mousedown', () => {
      this.suppressClick = false;
      if (this.suspended) { this.suspended = false; this.sync(); }
    }, options);
  }

  get weaponEquipped(): boolean {
    const item = this.game.inventoryManager?.getCurrentItem?.();
    return !this.game.actorStudio?.active && !this.game.observerCamera?.active && !this.game.editorView?.active && (['weapon','magic'].includes(item?.type) || !!item?.blade);
  }

  get activeTool(): EditorTool {
    return !this.game.actorStudio?.active && !this.game.observerCamera?.active && !this.game.editorView?.active && this.game.inventoryManager?.getCurrentItem?.() ? 'build' : 'edit';
  }

  isGizmoInteracting(event?: MouseEvent | PointerEvent): boolean {
    const gizmo = this.game.objectInspector?.transformGizmo;
    if (!gizmo) return false;
    if (typeof gizmo.isInteracting === 'function' && gizmo.isInteracting()) return true;
    if (event && typeof gizmo.isPointerOverGizmo === 'function') {
      const domElement = this.game.sceneManager?.renderer?.domElement;
      if (domElement) {
        const rect = domElement.getBoundingClientRect();
        const mouse = new THREE.Vector2(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          -((event.clientY - rect.top) / rect.height) * 2 + 1
        );
        return gizmo.isPointerOverGizmo(mouse);
      }
    }
    return false;
  }

  isConnectorInteracting(event?: MouseEvent | PointerEvent): boolean {
    const groupManager = this.game.editorGroupManager;
    if (!groupManager) return false;
    if (typeof groupManager.isConnectorDragging === 'function' && groupManager.isConnectorDragging()) return true;
    if (event && typeof groupManager.isPointerOverConnector === 'function') {
      return groupManager.isPointerOverConnector(event);
    }
    return false;
  }

  private get overlay() {
    const roadEditor = this.game.constructionMenu?.roadTrackEditor;
    if (roadEditor?.isVisible) return roadEditor;
    const panel = this.game.constructionMenu?.advancedWeaponConfigPanel;
    if (panel?.container?.style.display === 'flex') return panel;
    // Emote wheel / emote studio: full-screen overlays with isOpen + hide().
    const emoteOverlay = this.game.activeEmoteOverlay;
    return emoteOverlay?.isOpen ? emoteOverlay : null;
  }

  private get menuOpen() {
    if (this.game.roomMaps?.spawnDialog?.open) return true;
    const menu = this.game.constructionMenu;
    return menu?.isVisible && menu.container?.style.display !== 'none';
  }

  private get screenBlocking(): boolean {
    return document.documentElement?.dataset?.routeLoading === 'true' ||
      !!document.querySelector?.('.viper-screen-overlay[data-blocks-input="true"]');
  }

  get state(): string {
    if (this.screenBlocking) return 'overlay';
    if (this.suspended) return 'suspended';
    if (this.gesture) return this.gesture.owner;
    if (isTextInput(document.activeElement)) return 'text';
    if (this.overlay) return 'overlay';
    if (this.game.cameraController?.isPaused) return 'paused';
    if (this.menuOpen) return 'menu';
    if (this.game.actorStudio?.active) return 'studio';
    if (this.game.observerCamera?.active) return 'observer';
    if (this.game.editorView?.active) return 'view';
    if (this.game.isAnyEditorUIOpen()) return 'editor';
    return 'gameplay';
  }

  markHandled(event: Event) { this.handledEvents.add(event); }
  isHandled(event: Event) { return this.handledEvents.has(event); }

  get blocksMovement(): boolean {
    return !!this.game.actorStudio?.active || !!this.game.observerCamera?.active || !!this.game.editorView?.active || ['text', 'menu', 'overlay', 'paused', 'suspended'].includes(this.state);
  }

  get blocksGameplayActions(): boolean {
    return this.state !== 'gameplay' || !!this.game.constructionMenu?.terrainPanel?.worldEditor?.active;
  }

  get blocksGameplay(): boolean {
    return this.blocksGameplayActions;
  }

  get blocksScene(): boolean {
    return ['text', 'menu', 'overlay', 'paused', 'suspended'].includes(this.state) || !!this.game.constructionMenu?.terrainPanel?.worldEditor?.active;
  }

  /**
   * Permite colocar objetos en la escena si hay un objeto equipado en la ranura activa,
   * no hay un gesto exclusivo activo, no se está interactuando con gizmo o conector,
   * ni escribiendo en inputs de texto o interactuando con modales.
   * El Inspector y el Explorer pueden permanecer abiertos sin impedir la construcción.
   */
  get canBuild(): boolean {
    if (this.screenBlocking || this.game.actorStudio?.active || this.game.observerCamera?.active) return false;
    if (this.game.gameMode !== 'editor') return false;
    if (this.gesture) return false;
    if (isTextInput(document.activeElement)) return false;
    if (this.overlay || this.menuOpen || this.game.cameraController?.isPaused || this.suspended) return false;
    if (this.isGizmoInteracting() || this.isConnectorInteracting()) return false;
    const currentItem = this.game.inventoryManager?.getCurrentItem?.();
    if (!currentItem) return false;
    return true;
  }

  /**
   * Permite interactuar con herramientas de edición (gizmos, conectores, inspector)
   * fuera de campos de texto, modales o gestos bloqueantes.
   */
  get canEdit(): boolean {
    if (this.screenBlocking) return false;
    if (this.game.gameMode !== 'editor') return false;
    if (isTextInput(document.activeElement)) return false;
    if (this.overlay || this.menuOpen || this.game.cameraController?.isPaused || this.suspended) return false;
    return true;
  }

  begin(owner: string, cancel: () => void): boolean {
    if (this.gesture) return false;
    this.suspended = false;
    if (isTextInput(document.activeElement)) {
      (document.activeElement as HTMLElement)?.blur?.();
    }
    if (this.blocksScene && owner !== 'tree-drag') return false;
    this.gesture = { owner, cancel };
    this.sync();
    return true;
  }

  end(owner: string) {
    if (this.gesture?.owner !== owner) return;
    this.gesture = null;
    this.suppressClick = true;
    this.sync();
  }

  cancelGesture() {
    const gesture = this.gesture;
    this.gesture = null;
    gesture?.cancel();
    if (gesture) this.suppressClick = true;
    this.sync();
  }

  public handleEscapeKey(event?: any): void {
    if (this.game.constructionMenu?.terrainPanel?.worldEditor?.active) this.game.constructionMenu.terrainPanel.worldEditor.stop();
    else if (this.gesture) this.cancelGesture();
    else if (this.game.chatManager?.isChatOpen) this.game.chatManager.closeChat();
    else if (this.overlay) {
      // An overlay with its own Esc handling (the emote studio asks before losing unsaved work).
      const overlay = this.overlay as { hide(): void; onEscape?(): void };
      if (overlay.onEscape) {
        overlay.onEscape();
        event?.stopImmediatePropagation?.();
      } else overlay.hide();
    }
    else if (this.game.actorShots?.active) this.game.actorShots.cancel();
    else if (this.menuOpen) this.game.constructionMenu.toggle();
    else if (this.game.constructionMenu?.logicSystem?.isEditingMap) this.game.constructionMenu.logicSystem.endMapEdit();
    else if (this.game.editorSelection?.getCount() > 0) this.game.editorSelection.clear();
    else if (this.game.editorView?.active) this.game.editorView.close();
    else if (this.game.objectInspector?.isVisible) this.game.objectInspector.hide();
    else if (this.game.editorExplorer?.isVisible) this.game.editorExplorer.hide();
    else if (this.game.editorGroupManager?.isCouplingMode()) this.game.editorGroupManager.setCouplingMode(false);
    else this.game.cameraController?.togglePause();
    if (event) {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
    }
    this.sync();
  }

  sync() {
    if (this.blocksMovement) {
      if (typeof this.game.inputManager?.resetMovement === 'function') {
        this.game.inputManager.resetMovement();
      } else {
        this.game.inputManager?.reset();
      }
    }
    if (this.blocksGameplayActions) {
      if (this.game.inputManager?.keys) {
        this.game.inputManager.keys.attack = false;
        this.game.inputManager.keys.aim = false;
      }
      this.game.isMouseDown = false;
      this.game.isFKeyDown = false;
      this.game.fKeyHeldTime = 0;
      this.game.fuelZoneSystem?.interaction.release();
    }
    this.game.cameraController?.setUIOpen(this.state !== 'gameplay');
    // Menus suppress tools without detaching the selected object.
    const isEditingMap = !!this.game.constructionMenu?.logicSystem?.isEditingMap;
    const canUseGizmo = !this.game.observerCamera?.active && !this.blocksScene && !this.game.actorDirector?.active && (!this.game.actorStudio?.active || (this.game.actorStudio.gizmoEnabled && this.game.actorSystem?.previewState?.status === 'stopped')) && !isEditingMap && !this.weaponEquipped;
    const controls = this.game.objectInspector?.transformGizmo?.controls;
    if (controls && !this.gesture) controls.enabled = canUseGizmo;
    const helper = this.game.objectInspector?.transformGizmo?.helper;
    if (helper && this.game.gameMode === 'editor') {
      helper.visible = canUseGizmo && !!this.game.objectInspector?.transformGizmo?.target;
    }
    const waypointControls = this.game.constructionMenu?.logicSystem?.waypointGizmo?.controls;
    if (waypointControls && !this.gesture) waypointControls.enabled = !this.game.observerCamera?.active && !this.blocksScene && !this.weaponEquipped;
  }

  private onBlur = (event?: Event) => {
    // The listener captures on window, so element blurs arrive here too (a death screen button that
    // closes, a field that loses focus). Only the window itself losing focus suspends gameplay; otherwise
    // a keyboard-only player stays frozen after respawning until they click.
    if (event && event.target !== window) return;
    if (this.gesture?.owner === 'tree-drag') return;
    this.suspended = true;
    this.cancelGesture();
    this.game.inputManager?.reset();
    this.game.isMouseDown = false;
    this.game.isFKeyDown = false;
    this.game.fKeyHeldTime = 0;
    this.game.fuelZoneSystem?.interaction.release();
  };

  private onKeyDown = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    const consume = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    if (this.screenBlocking) { consume(); return; }
    // Inline editors may cancel their own draft without closing the panel.
    if (key === 'escape' && (event.target as HTMLElement | null)?.dataset?.ownsEscape === 'true') return;
    const spawnDialog = this.game.roomMaps?.spawnDialog;
    if (spawnDialog?.open) {
      if (key === 'escape') {
        consume();
        spawnDialog.close();
      } else if (!spawnDialog.contains(event.target)) {
        // Replacing a tab can leave focus on the document for one frame.
        event.stopImmediatePropagation();
      }
      return;
    }
    // The screen dialogs (screen editor, Personalizar, template gallery) own the keyboard: Esc, Tab and Ctrl/Cmd shortcuts reach their own handler,
    // text fields type normally, and other keys keep their default action but never reach game shortcuts.
    // A dialog, menu or popover open over the Viper Studio (effect library, layer code, Windows menu, confirmations) owns Esc and Tab too.
    const studioDialogOpen = !!document.getElementById?.('viper-studio-fullscreen-overlay') && Array.from(document.querySelectorAll?.('[role="dialog"], [role="alertdialog"], [role="menu"]') ?? []).some((el) => (el as HTMLElement).getClientRects().length > 0);
    if (key === "escape" && document.querySelector?.(".viper-em-menu:not([hidden])")?.getClientRects?.().length) return;
    if (studioDialogOpen || document.querySelector?.('.viper-screen-preset-editor-modal, .viper-motion-quick-editor-modal, .viper-death-template-gallery-modal')) {
      if (key !== 'escape' && key !== 'tab' && !event.ctrlKey && !event.metaKey && !isTextInput(event.target)) event.stopImmediatePropagation();
      return;
    }
    if (isTextInput(event.target) || isTextInput(document.activeElement)) {
      if (key === 'escape') {
        if (resolveTextInputEscapeAction(!!this.game.chatManager?.isChatOpen) === 'closeChat') {
          this.game.chatManager.closeChat();
        } else {
          (document.activeElement as HTMLElement)?.blur();
        }
        consume();
      }
      return;
    }
    // An open menu owns its keys: Escape closes it, not the selection behind.
    if ((document.activeElement as HTMLElement | null)?.closest?.('[role="menu"]')) return;
    if (this.game.editorExplorer?.prefabPlacement?.handleKey(event)) { consume(); return; }
    if (this.game.observerCamera?.handleKey(event)) { consume(); return; }
    if (this.game.editorView?.handleKey(event)) { consume(); return; }
    if (this.game.actorStudio?.handleKey(event)) { consume(); return; }
    const roadEditor = this.game.constructionMenu?.roadTrackEditor;
    if ((key === 'delete' || key === 'suprimir') && roadEditor?.isVisible &&
        !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.repeat) { consume(); return; }
      if (roadEditor.deleteCitySelection?.()) { consume(); return; }
    }
    if (roadEditor?.isVisible && key === 'h' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      consume();
      if (!event.repeat) roadEditor.showTransformControls();
      return;
    }
    if (key === 'escape') {
      if (event.repeat) { consume(); return; }
      this.handleEscapeKey(event);
      return;
    }
    // Let the sword input handler consume C only while an equipped slot owns it.
    if (key === 'c' && this.game.blade?.hasKey?.(event.code)) return;
    if (this.game.gameMode === 'editor' && key === 'c' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      consume();
      if (event.repeat || this.overlay || this.game.cameraController?.isPaused) return;
      if (this.game.editorExplorer?.toggleCouplingMode) {
        this.game.editorExplorer.toggleCouplingMode();
      } else if (this.game.editorGroupManager) {
        const next = !this.game.editorGroupManager.isCouplingMode();
        this.game.editorGroupManager.setCouplingMode(next);
      }
      return;
    }
    if (this.game.gameMode === 'editor' && (key === 'h' || key === 'e') && !event.ctrlKey && !event.metaKey && !event.altKey) {
      consume();
      if (event.repeat || this.overlay || this.game.cameraController?.isPaused) return;
      if (key === 'h' && this.weaponEquipped && !this.game.editorExplorer?.isVisible) return;
      this.suspended = false;
      this.cancelGesture();
      if (key === 'h') this.game.editorExplorer?.toggleVisibility();
      else if (this.game.constructionMenu?.logicSystem?.isEditingMap) this.game.constructionMenu.logicSystem.endMapEdit();
      else this.game.constructionMenu?.toggle();
      this.sync();
    }
  };

  dispose() { this.cancelGesture(); this.abort.abort(); }
}
