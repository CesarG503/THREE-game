import test from "node:test";
import assert from "node:assert/strict";
import {
  isTextInput,
  shouldIgnoreTextInputKey,
  resolveTextInputEscapeAction,
  isHotbarBlocked,
  canOpenChat,
  canToggleCameraWithTab,
} from "../src/client/input/keyboardGuards.ts";

test("Esc in text input closes chat when chat is open and blurs otherwise", () => {
  assert.equal(resolveTextInputEscapeAction(true), "closeChat");
  assert.equal(resolveTextInputEscapeAction(false), "blur");
});

test("hotbar (1-9 / wheel) is blocked in pause, chat, menu/movement block, and emotes", () => {
  assert.equal(isHotbarBlocked({}), false);
  assert.equal(isHotbarBlocked({ isPaused: true }), true);
  assert.equal(isHotbarBlocked({ isChatOpen: true }), true);
  assert.equal(isHotbarBlocked({ isEmoteWheelOpen: true }), true);
  assert.equal(isHotbarBlocked({ isActiveEmoteOverlayOpen: true }), true);
  assert.equal(isHotbarBlocked({ blocksMovement: true }), true);
});

test("chat open (T) is blocked in pause, death, death screen, and emotes", () => {
  assert.equal(canOpenChat({}), true);
  assert.equal(canOpenChat({ isPaused: true }), false);
  assert.equal(canOpenChat({ isDead: true }), false);
  assert.equal(canOpenChat({ deathScreenVisible: true }), false);
  assert.equal(canOpenChat({ isEmoteWheelOpen: true }), false);
  assert.equal(canOpenChat({ isActiveEmoteOverlayOpen: true }), false);
});

test("camera toggle (Tab) is blocked in pause, UI open, death, and death screen", () => {
  assert.equal(canToggleCameraWithTab({}), true);
  assert.equal(canToggleCameraWithTab({ isPaused: true }), false);
  assert.equal(canToggleCameraWithTab({ isUIOpen: true }), false);
  assert.equal(canToggleCameraWithTab({ isDead: true }), false);
  assert.equal(canToggleCameraWithTab({ deathScreenVisible: true }), false);
});

test("isTextInput / shouldIgnoreTextInputKey protects death screen, logic camera, and QTE handlers", () => {
  const inputEl = { tagName: "INPUT" };
  const textareaEl = { tagName: "TEXTAREA" };
  const selectEl = { tagName: "SELECT" };
  const editableEl = { tagName: "DIV", isContentEditable: true };
  const canvasEl = { tagName: "CANVAS" };

  assert.equal(isTextInput(inputEl), true);
  assert.equal(isTextInput(textareaEl), true);
  assert.equal(isTextInput(selectEl), true);
  assert.equal(isTextInput(editableEl), true);
  assert.equal(isTextInput(canvasEl), false);
  assert.equal(isTextInput(null), false);

  assert.equal(shouldIgnoreTextInputKey(inputEl, canvasEl), true);
  assert.equal(shouldIgnoreTextInputKey(canvasEl, textareaEl), true);
  assert.equal(shouldIgnoreTextInputKey(canvasEl, canvasEl), false);
});
