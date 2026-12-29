export interface HotbarGuardState {
  isPaused?: boolean;
  isChatOpen?: boolean;
  isEmoteWheelOpen?: boolean;
  isActiveEmoteOverlayOpen?: boolean;
  blocksMovement?: boolean;
}

export interface ChatOpenGuardState {
  isPaused?: boolean;
  isDead?: boolean;
  isEmoteWheelOpen?: boolean;
  isActiveEmoteOverlayOpen?: boolean;
  deathScreenVisible?: boolean;
}

export interface TabCameraGuardState {
  isPaused?: boolean;
  isUIOpen?: boolean;
  isDead?: boolean;
  deathScreenVisible?: boolean;
}

export function isTextInput(target: any): boolean {
  return !!target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || Boolean(target.isContentEditable));
}

export function shouldIgnoreTextInputKey(target: any, activeElement?: any): boolean {
  return isTextInput(target) || isTextInput(activeElement);
}

export function resolveTextInputEscapeAction(isChatOpen: boolean): "closeChat" | "blur" {
  return isChatOpen ? "closeChat" : "blur";
}

export function isHotbarBlocked(state: HotbarGuardState): boolean {
  return Boolean(
    state.isPaused ||
    state.isChatOpen ||
    state.isEmoteWheelOpen ||
    state.isActiveEmoteOverlayOpen ||
    state.blocksMovement
  );
}

export function canOpenChat(state: ChatOpenGuardState): boolean {
  return !(
    state.isPaused ||
    state.isDead ||
    state.isEmoteWheelOpen ||
    state.isActiveEmoteOverlayOpen ||
    state.deathScreenVisible
  );
}

export function canToggleCameraWithTab(state: TabCameraGuardState): boolean {
  return !(
    state.isPaused ||
    state.isUIOpen ||
    state.isDead ||
    state.deathScreenVisible
  );
}
