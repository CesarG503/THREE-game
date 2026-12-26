/**
 * Emote studio: lets map creators build their own emotes and dances.
 *
 * - 3D viewport with the player's own skin: drag the hands, feet, head, chest and body handles
 *   to pose (two-segment IK bends elbows and knees on its own); orbit with the mouse.
 * - Key-pose timeline: add, duplicate, delete and drag poses in time; scrub and play.
 * - Motion styles with tuning (overshoot, bounces, weight, fps), per emote or per pose.
 * - Built-in emotes as templates; mirror, copy and paste poses; undo / redo.
 * - The map's B wheel: which emotes appear and in which order.
 *
 * Everything is stored in the map's `gameConfig.emotes` (see emoteConfig.ts) and sent to the room
 * like the rest of the game config. Nothing here touches the existing editors.
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { PolygonModelSkin } from "../../character/models/polygon/PolygonModelSkin";
import type { EmoteBend, EmoteClip, EmoteJoint, EmoteKey, EmoteStyle, EmoteStyleParams } from "../../character/emotes/emote.types";
import { EMOTE_BENDS, EMOTE_JOINTS, EMOTE_JOINT_LABELS, EMOTE_STYLES } from "../../character/emotes/emote.types";
import { DEFAULT_WHEEL_IDS, EMOTE_LIBRARY } from "../../character/emotes/EmoteLibrary";
import { STYLE_PARAM_RANGES, resolveStyleParams, styleEase } from "../../character/emotes/EmoteStyles";
import {
	EMOTE_CONFIG_LIMITS,
	findEmote,
	getMapEmotes,
	newCustomEmoteId,
	normalizeEmoteClip,
	normalizeMapEmotesConfig,
	setMapEmotes,
	type MapEmotesConfig,
} from "../../character/emotes/emoteConfig";
import { AXES, HIP, aimJoint, jointGroup, limbTip, mirrorKey, samplePose, solveLimb, sortedKeys, writePose, type Axis, type EmoteUsage } from "../../character/emotes/EmotePose";
import { deleteEmoteFromLibrary, getMap, listEmoteLibrary, listMaps, saveEmoteToLibrary, type LibraryEmote, type PlatformMap } from "../../platform/api";
import { getStoredAuth } from "../../platform/auth";
import { savePlatformMapForRoom } from "../../platform/mapRuntime";
import { trackEngine } from "../../platform/telemetry";
import { ensureViperTheme } from "../viperTheme";
import { renderStudioIcon, type StudioIconName } from "../studio/StudioIcons";
import { EMOTE_ICON_IDS, EMOTE_ICON_LABELS, emoteIconId, emoteIconNode } from "../../character/emotes/emoteIcons";
import { EMOTE_CAMERA_EASES, EMOTE_CAMERA_LIMITS, sampleEmoteCamera, type EmoteCameraKey } from "../../character/emotes/EmoteCamera";
import { frameSubjects, type CameraShot } from "../../camera/CameraFraming";
import { CHARACTER_LIGHT_LOOKS, CHARACTER_LIGHT_LOOK_IDS, type CharacterLightLook } from "../../fx/characterLightLooks";

const STYLE_ID = "emote-studio-style";
const DEG = 180 / Math.PI;

/** Studio preview shows every joint, the whole-body turn included (unset values are the neutral pose). */
const FULL_USAGE: EmoteUsage = {
	axes: new Map(EMOTE_JOINTS.map((j) => [j, [...AXES]] as [EmoteJoint, Axis[]])),
	lift: true,
	bends: [...EMOTE_BENDS],
};

type HandleKind = "handR" | "handL" | "footR" | "footL" | "head" | "torso" | "body";

const HANDLES: { kind: HandleKind; joint: EmoteJoint; color: number; label: string }[] = [
	{ kind: "handR", joint: "armR", color: 0x00d2ff, label: "Mano der." },
	{ kind: "handL", joint: "armL", color: 0x00d2ff, label: "Mano izq." },
	{ kind: "footR", joint: "legR", color: 0xffb020, label: "Pie der." },
	{ kind: "footL", joint: "legL", color: 0xffb020, label: "Pie izq." },
	{ kind: "head", joint: "head", color: 0xff5fa2, label: "Cabeza" },
	{ kind: "torso", joint: "torso", color: 0x5be37d, label: "Torso" },
	{ kind: "body", joint: "body", color: 0xffffff, label: "Cuerpo y altura" },
];

const LIMB_OF: Partial<Record<HandleKind, { bend: EmoteBend; isArm: boolean }>> = {
	handR: { bend: "elbowR", isArm: true },
	handL: { bend: "elbowL", isArm: true },
	footR: { bend: "kneeR", isArm: false },
	footL: { bend: "kneeL", isArm: false },
};

const HANDLE_PRIORITY: HandleKind[] = ["handR", "handL", "footR", "footL", "torso", "head", "body"];

const BEND_OF_JOINT: Partial<Record<EmoteJoint, EmoteBend>> = { armR: "elbowR", armL: "elbowL", legR: "kneeR", legL: "kneeL" };

/** Points the head and torso handles sit on, in their joint's own space. */
const HEAD_POINT = new THREE.Vector3(0, 0.225, 0.5);
const TORSO_POINT = new THREE.Vector3(0, 1.28, 0);
const BODY_POINT = new THREE.Vector3(0, 0.02, 0.38);

const CSS = `
#emote-studio { position: fixed; inset: 0; z-index: 9500; display: none; flex-direction: column;
	background: #06080c; color: var(--viper-text, #f1f5f9); font: 13px/1.35 var(--viper-font-ui, system-ui, sans-serif);
	--es-panel: #0b1017; --es-card: #101722; --es-line: rgba(148, 163, 184, 0.12); --es-line-2: rgba(148, 163, 184, 0.22);
	--es-muted: #8b97a8; --es-accent: var(--viper-accent, #00d2ff); --es-accent-soft: color-mix(in srgb, var(--es-accent) 16%, transparent);
	--es-danger: var(--viper-danger, #ff3b47); --es-ok: #34d399; --es-warn: #fbbf24; }
#emote-studio.open { display: flex; }
#emote-studio * { box-sizing: border-box; }
#emote-studio button { font: inherit; color: inherit; cursor: pointer; }
#emote-studio input, #emote-studio select { font: inherit; color: inherit; background: #0a0f16; border: 1px solid var(--es-line-2); border-radius: 8px; padding: 6px 8px; min-width: 0; outline: none; transition: border-color .15s; }
#emote-studio input:focus, #emote-studio select:focus { border-color: var(--es-accent); }
#emote-studio ::-webkit-scrollbar { width: 8px; height: 8px; }
#emote-studio ::-webkit-scrollbar-thumb { background: #1e293b; border-radius: 8px; }
#emote-studio ::-webkit-scrollbar-track { background: transparent; }

#emote-studio .es-top { display: flex; align-items: center; gap: 8px; height: 58px; padding: 0 14px; flex-shrink: 0; background: linear-gradient(180deg, #0e141e, #0a0e15); border-bottom: 1px solid var(--es-line); }
#emote-studio .es-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
#emote-studio .es-logo { width: 36px; height: 36px; border-radius: 11px; display: grid; place-items: center; color: #fff; flex-shrink: 0;
	background: linear-gradient(135deg, color-mix(in srgb, var(--es-accent) 60%, #000), #231a46); box-shadow: 0 0 20px color-mix(in srgb, var(--es-accent) 28%, transparent); }
#emote-studio .es-title { font-family: var(--viper-font-display, inherit); font-weight: 700; letter-spacing: .14em; text-transform: uppercase; font-size: 15px; line-height: 1; white-space: nowrap; }
#emote-studio .es-sub { font-size: 12px; color: var(--es-muted); margin-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 240px; }
#emote-studio .es-sep { width: 1px; height: 26px; background: var(--es-line-2); margin: 0 6px; flex-shrink: 0; }
#emote-studio .es-spacer { flex: 1; min-width: 8px; }
#emote-studio .es-status { display: flex; align-items: center; gap: 7px; min-width: 0; max-width: 320px; height: 30px; padding: 0 12px; border-radius: 999px; background: #0f1620; border: 1px solid var(--es-line); font-size: 12px; color: #cbd5e1; }
#emote-studio .es-status span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#emote-studio .es-status i { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; background: var(--es-ok); box-shadow: 0 0 8px var(--es-ok); }
#emote-studio .es-status[data-state="dirty"] i { background: var(--es-warn); box-shadow: 0 0 8px var(--es-warn); }

#emote-studio .es-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 12px; border-radius: 9px; background: #121a26; border: 1px solid var(--es-line-2); font-weight: 600; font-size: 12.5px; white-space: nowrap; flex-shrink: 0; transition: background .15s, border-color .15s, transform .1s, filter .15s; }
#emote-studio .es-btn:hover:not(:disabled) { border-color: color-mix(in srgb, var(--es-accent) 60%, transparent); background: #16212f; }
#emote-studio .es-btn:active:not(:disabled) { transform: translateY(1px); }
#emote-studio .es-btn.primary { background: linear-gradient(180deg, color-mix(in srgb, var(--es-accent) 92%, #fff), color-mix(in srgb, var(--es-accent) 78%, #000)); border-color: transparent; color: #021017; box-shadow: 0 4px 18px color-mix(in srgb, var(--es-accent) 32%, transparent); }
#emote-studio .es-btn.primary:hover:not(:disabled) { filter: brightness(1.08); }
#emote-studio .es-btn.ghost { background: transparent; }
#emote-studio .es-btn.danger:hover:not(:disabled) { border-color: var(--es-danger); color: var(--es-danger); }
#emote-studio .es-btn.icon { width: 34px; padding: 0; font-size: 16px; }
#emote-studio .es-btn:disabled { opacity: .35; cursor: default; }

#emote-studio .es-body { flex: 1; display: flex; min-height: 0; }
#emote-studio .es-side { width: 286px; flex-shrink: 0; display: flex; flex-direction: column; min-height: 0; background: var(--es-panel); border-right: 1px solid var(--es-line); }
#emote-studio .es-tabs { display: grid; grid-template-columns: repeat(5, 1fr); gap: 3px; padding: 10px; border-bottom: 1px solid var(--es-line); }
#emote-studio .es-tab { display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 0; padding: 7px 0 6px; border-radius: 10px; background: transparent; border: 1px solid transparent; color: var(--es-muted); font-size: 10px; letter-spacing: -0.01em; font-weight: 600; }
#emote-studio .es-tab span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#emote-studio .es-i { display: inline-flex; align-items: center; justify-content: center; line-height: 0; flex-shrink: 0; }
#emote-studio .es-tab .es-i { opacity: .75; }
#emote-studio .es-tab:hover { color: var(--viper-text, #fff); background: #111925; }
#emote-studio .es-tab.on { color: var(--viper-text, #fff); background: var(--es-accent-soft); border-color: color-mix(in srgb, var(--es-accent) 45%, transparent); }
#emote-studio .es-tab.on .es-i { opacity: 1; color: var(--es-accent); }
#emote-studio .es-side-body { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px; }
#emote-studio .es-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 10px; font-family: var(--viper-font-display, inherit); font-size: 13px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #dbe4ef; }
#emote-studio .es-h small { font-family: var(--viper-font-ui, inherit); font-size: 11px; letter-spacing: 0; text-transform: none; color: var(--es-muted); font-weight: 600; }
#emote-studio .es-note { font-size: 12px; color: var(--es-muted); line-height: 1.45; }
#emote-studio .es-label { font-size: 11.5px; font-weight: 600; color: var(--es-muted); margin: 2px 0 6px; }

#emote-studio .es-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
#emote-studio .es-tile { position: relative; display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 0; padding: 12px 8px 10px; border-radius: 12px; cursor: pointer; text-align: center;
	background: linear-gradient(180deg, #131c29, #0f1520); border: 1px solid var(--es-line); transition: border-color .15s, transform .15s, box-shadow .15s; }
#emote-studio .es-tile:hover { border-color: var(--es-line-2); transform: translateY(-1px); }
#emote-studio .es-tile.sel { border-color: var(--es-accent); box-shadow: 0 0 0 1px var(--es-accent) inset, 0 6px 22px color-mix(in srgb, var(--es-accent) 18%, transparent); background: linear-gradient(180deg, color-mix(in srgb, var(--es-accent) 12%, #131c29), #0f1520); }
#emote-studio .es-tile-ico { font-size: 30px; line-height: 1; height: 38px; display: grid; place-items: center; }
#emote-studio .es-tile-name { font-weight: 600; font-size: 12.5px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#emote-studio .es-tile-meta { font-size: 11px; color: var(--es-muted); }
#emote-studio .es-tile-x { position: absolute; top: 5px; right: 5px; width: 22px; height: 22px; border-radius: 7px; border: none; background: transparent; color: var(--es-muted); opacity: 0; font-size: 12px; }
#emote-studio .es-tile:hover .es-tile-x { opacity: 1; }
#emote-studio .es-tile-x:hover { background: color-mix(in srgb, var(--es-danger) 20%, transparent); color: var(--es-danger); }
#emote-studio .es-tile-badge { position: absolute; top: 7px; left: 7px; font-size: 10px; font-weight: 700; color: var(--es-accent); background: var(--es-accent-soft); border-radius: 5px; padding: 1px 5px; }
#emote-studio .es-tile.new { border-style: dashed; border-color: color-mix(in srgb, var(--es-accent) 45%, transparent); background: transparent; color: var(--es-accent); justify-content: center; }
#emote-studio .es-tile.new .es-tile-ico { font-size: 26px; }
#emote-studio .es-tile-hover { position: absolute; left: 6px; right: 6px; bottom: 6px; font-size: 11px; font-weight: 700; color: #021017; background: var(--es-accent); border-radius: 6px; padding: 3px 0; opacity: 0; transform: translateY(4px); transition: .15s; }
#emote-studio .es-tile:hover .es-tile-hover { opacity: 1; transform: none; }

#emote-studio .es-wheel { position: relative; width: 224px; height: 224px; margin: 0 auto 4px; border-radius: 50%; border: 1px solid var(--es-line-2);
	background: radial-gradient(circle, transparent 0 30%, rgba(255,255,255,.02) 31% 100%), conic-gradient(#0f1620, #142033, #0f1620, #142033, #0f1620); }
#emote-studio .es-wheel-center { position: absolute; left: 50%; top: 50%; width: 64px; height: 64px; margin: -32px 0 0 -32px; border-radius: 50%; display: grid; place-items: center; background: #0b1119; border: 1px solid var(--es-line-2);
	font-family: var(--viper-font-display, inherit); font-weight: 700; font-size: 24px; color: var(--es-accent); text-shadow: 0 0 12px color-mix(in srgb, var(--es-accent) 60%, transparent); }
#emote-studio .es-wheel-slot { position: absolute; width: 42px; height: 42px; margin: -21px 0 0 -21px; border-radius: 50%; display: grid; place-items: center; font-size: 21px; background: #0b1119; border: 1px solid var(--es-line-2); }
#emote-studio .es-wheel-slot small { position: absolute; bottom: -5px; right: -5px; font-size: 9px; font-weight: 700; background: #1e293b; color: #cbd5e1; border-radius: 6px; padding: 0 4px; }
#emote-studio .es-wheel-slot.empty { border-style: dashed; opacity: .3; }
#emote-studio .es-list { display: flex; flex-direction: column; gap: 5px; }
#emote-studio .es-row { display: flex; align-items: center; gap: 8px; min-height: 38px; padding: 5px 8px; border-radius: 10px; border: 1px solid var(--es-line); background: var(--es-card); }
#emote-studio .es-row .es-num { width: 16px; text-align: center; font-size: 11px; font-weight: 700; color: var(--es-muted); }
#emote-studio .es-row .es-ico { font-size: 18px; width: 22px; text-align: center; }
#emote-studio .es-row .es-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
#emote-studio .es-row.clickable { cursor: pointer; }
#emote-studio .es-row.clickable:hover { border-color: color-mix(in srgb, var(--es-accent) 50%, transparent); }
#emote-studio .es-mini { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 7px; background: none; border: none; padding: 0; color: var(--es-muted); font-size: 11px; }
#emote-studio .es-mini:hover:not(:disabled) { color: var(--viper-text, #fff); background: #1a2433; }
#emote-studio .es-mini:disabled { opacity: .25; cursor: default; }
#emote-studio .es-mini.x:hover:not(:disabled) { color: var(--es-danger); }

#emote-studio .es-view { flex: 1; position: relative; min-width: 0; overflow: hidden; container-type: inline-size; background: radial-gradient(120% 90% at 50% 36%, #1a2640 0%, #0c121c 50%, #06080c 100%); }
#emote-studio .es-view canvas { display: block; width: 100%; height: 100%; }
#emote-studio .es-ov { position: absolute; display: flex; gap: 6px; align-items: center; pointer-events: none; }
#emote-studio .es-ov > * { pointer-events: auto; }
#emote-studio .es-ov.tl { left: 12px; top: 12px; }
@container (max-width: 940px) { #emote-studio .es-ov.tl { display: none; } }
#emote-studio .es-ov.tr { right: 12px; top: 12px; }
#emote-studio .es-ov.tc { left: 50%; top: 56px; transform: translateX(-50%); }
#emote-studio .es-ov.bl { left: 12px; bottom: 12px; flex-wrap: wrap; right: 12px; }
#emote-studio .es-glass { background: rgba(8, 12, 18, .72); backdrop-filter: blur(8px); border: 1px solid var(--es-line); }
#emote-studio .es-chip-ov { display: flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 999px; font-size: 12px; color: #cbd5e1; }
#emote-studio .es-seg { display: flex; padding: 3px; gap: 2px; border-radius: 10px; }
#emote-studio .es-seg button { border: none; background: transparent; padding: 5px 11px; border-radius: 7px; font-size: 12px; font-weight: 600; color: var(--es-muted); }
#emote-studio .es-seg button:hover { color: var(--viper-text, #fff); }
#emote-studio .es-seg button.on { background: var(--es-accent-soft); color: var(--viper-text, #fff); }
#emote-studio .es-badge { padding: 6px 13px; border-radius: 999px; font-size: 12px; font-weight: 600; color: #cbd5e1; white-space: nowrap; }
#emote-studio .es-badge.edit { border-color: color-mix(in srgb, var(--es-accent) 55%, transparent); color: var(--es-accent); }
#emote-studio .es-badge.play { border-color: color-mix(in srgb, var(--es-ok) 45%, transparent); color: var(--es-ok); }
#emote-studio .es-legend button { display: flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 600; color: #cbd5e1; background: rgba(8, 12, 18, .72); backdrop-filter: blur(8px); border: 1px solid var(--es-line); }
#emote-studio .es-legend button:hover { border-color: var(--es-line-2); }
#emote-studio .es-legend button.on { border-color: var(--c); color: #fff; box-shadow: 0 0 12px color-mix(in srgb, var(--c) 30%, transparent); }
#emote-studio .es-legend i { width: 9px; height: 9px; border-radius: 50%; }
#emote-studio .es-tip { position: absolute; display: none; pointer-events: none; padding: 3px 8px; border-radius: 6px; background: #0b1119; border: 1px solid var(--es-line-2); font-size: 11.5px; font-weight: 600; white-space: nowrap; transform: translate(14px, 14px); }

#emote-studio .es-inspector { width: 344px; flex-shrink: 0; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px; background: var(--es-panel); border-left: 1px solid var(--es-line); }
#emote-studio .es-card { background: var(--es-card); border: 1px solid var(--es-line); border-radius: 14px; padding: 13px; }
#emote-studio .es-ident { display: flex; gap: 10px; align-items: center; margin-bottom: 12px; }
#emote-studio .es-emoji-btn { width: 52px; height: 52px; border-radius: 14px; font-size: 28px; flex-shrink: 0; background: linear-gradient(180deg, #19253c, #111a29); border: 1px solid var(--es-line-2); }
#emote-studio .es-emoji-btn:hover { border-color: var(--es-accent); }
#emote-studio input.es-name-input { flex: 1; font-size: 16px; font-weight: 600; padding: 11px 12px; }
#emote-studio .es-emoji-pop { display: grid; grid-template-columns: repeat(8, 1fr); gap: 2px; padding: 8px; margin: -4px 0 12px; border-radius: 12px; background: #0a0f16; border: 1px solid var(--es-line-2); }
#emote-studio .es-emoji-pop button { border: none; background: transparent; font-size: 19px; padding: 4px 0; border-radius: 7px; }
#emote-studio .es-emoji-pop button:hover, #emote-studio .es-emoji-pop button.on { background: #1a2433; }
#emote-studio .es-emoji-pop input { grid-column: 1 / -1; margin-top: 6px; }
#emote-studio .es-emoji-pop button.ico { display: grid; place-items: center; color: #cbd5e1; padding: 6px 0; }
#emote-studio .es-emoji-pop button.ico.on, #emote-studio .es-emoji-pop button.ico:hover { color: var(--es-accent); }
#emote-studio .es-pop-label { grid-column: 1 / -1; font-size: 10.5px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--es-muted); margin: 4px 2px 2px; }
#emote-studio .es-tile-ico { color: var(--es-accent); }
#emote-studio .es-tile.new .es-tile-ico { color: inherit; }
#emote-studio .es-emoji-btn { display: grid; place-items: center; color: var(--es-accent); }
#emote-studio .es-wheel-slot { color: #e2e8f0; }
#emote-studio .es-ico { display: inline-flex; justify-content: center; color: #cbd5e1; }
#emote-studio .es-sub .emote-icon { vertical-align: -2px; }
#emote-studio .es-tile-x { display: grid; place-items: center; }
#emote-studio .es-field { display: grid; grid-template-columns: 100px 1fr 54px; align-items: center; gap: 8px; margin-bottom: 6px; }
#emote-studio .es-field.two { grid-template-columns: 100px 1fr; }
#emote-studio .es-field label { color: var(--es-muted); font-size: 12px; }
#emote-studio .es-field output { text-align: right; font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 600; color: #e2e8f0; }
#emote-studio input[type=range] { -webkit-appearance: none; appearance: none; height: 22px; background: transparent; border: none; padding: 0; cursor: pointer; }
#emote-studio input[type=range]::-webkit-slider-runnable-track { height: 4px; border-radius: 4px; background: linear-gradient(90deg, var(--es-accent) var(--fill, 50%), #223044 var(--fill, 50%)); }
#emote-studio input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 15px; height: 15px; margin-top: -5.5px; border-radius: 50%; background: #fff; border: 2px solid var(--es-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--es-accent) 22%, transparent); }
#emote-studio input[type=range]::-moz-range-track { height: 4px; border-radius: 4px; background: #223044; }
#emote-studio input[type=range]::-moz-range-progress { height: 4px; border-radius: 4px; background: var(--es-accent); }
#emote-studio input[type=range]::-moz-range-thumb { width: 12px; height: 12px; border-radius: 50%; background: #fff; border: 2px solid var(--es-accent); }
#emote-studio .es-switch { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 0 2px; }
#emote-studio .es-switch b { display: block; font-size: 12.5px; font-weight: 600; }
#emote-studio .es-switch span { display: block; font-size: 11.5px; color: var(--es-muted); margin-top: 1px; }
#emote-studio .es-toggle { position: relative; width: 38px; height: 22px; border-radius: 999px; background: #223044; border: none; flex-shrink: 0; transition: background .2s; }
#emote-studio .es-toggle::after { content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform .2s var(--viper-ease, ease); }
#emote-studio .es-toggle.on { background: var(--es-accent); }
#emote-studio .es-toggle.on::after { transform: translateX(16px); }
#emote-studio .es-styles { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px; margin-bottom: 8px; }
#emote-studio .es-style { display: flex; flex-direction: column; align-items: center; gap: 3px; line-height: 1.15; text-align: center; padding: 7px 1px 6px; border-radius: 10px; background: #0c121b; border: 1px solid var(--es-line); font-size: 10.5px; font-weight: 600; color: var(--es-muted); }
#emote-studio .es-style svg { width: 46px; height: 28px; display: block; }
#emote-studio .es-style:hover { color: var(--viper-text, #fff); border-color: var(--es-line-2); }
#emote-studio .es-style.on { color: var(--viper-text, #fff); border-color: var(--c); background: color-mix(in srgb, var(--c) 12%, #0c121b); box-shadow: 0 0 0 1px var(--c) inset, 0 4px 16px color-mix(in srgb, var(--c) 20%, transparent); }
#emote-studio .es-style-desc { font-size: 12px; color: #cbd5e1; margin: 0 0 10px; line-height: 1.4; }
#emote-studio .es-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--c); margin-right: 6px; flex-shrink: 0; }
#emote-studio .es-pill { font-family: var(--viper-font-ui, inherit); font-size: 11px; font-weight: 700; letter-spacing: 0; text-transform: none; padding: 3px 8px; border-radius: 999px; background: var(--es-accent-soft); color: var(--es-accent); }
#emote-studio .es-chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 0 0 12px; }
#emote-studio .es-chip { display: inline-flex; align-items: center; padding: 4px 9px; border-radius: 999px; border: 1px solid var(--es-line-2); background: #0c121b; font-size: 11.5px; font-weight: 600; color: #cbd5e1; }
#emote-studio .es-chip:hover { border-color: color-mix(in srgb, var(--c, var(--es-accent)) 60%, transparent); }
#emote-studio .es-chip.on { border-color: var(--c, var(--es-accent)); color: #fff; background: color-mix(in srgb, var(--c, var(--es-accent)) 16%, #0c121b); }
#emote-studio .es-bodymap { display: flex; gap: 12px; align-items: center; margin-bottom: 10px; padding: 8px; border-radius: 12px; background: #0b111a; border: 1px solid var(--es-line); }
#emote-studio .es-bodymap svg { width: 96px; height: 140px; flex-shrink: 0; }
#emote-studio .es-bodymap .part { cursor: pointer; fill: color-mix(in srgb, var(--c) 18%, #0c121b); stroke: color-mix(in srgb, var(--c) 55%, transparent); stroke-width: 1.5; transition: fill .15s; }
#emote-studio .es-bodymap .part:hover { fill: color-mix(in srgb, var(--c) 45%, #0c121b); }
#emote-studio .es-bodymap .part.on { fill: var(--c); stroke: #fff; }
#emote-studio .es-part-info b { display: block; font-family: var(--viper-font-display, inherit); font-size: 18px; letter-spacing: .06em; text-transform: uppercase; color: var(--c); }
#emote-studio .es-part-info span { display: block; margin-top: 4px; font-size: 12px; color: var(--es-muted); line-height: 1.4; }
#emote-studio .es-actions { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px; margin-top: 10px; }
#emote-studio .es-actions .es-btn { height: auto; padding: 7px 2px 6px; flex-direction: column; gap: 2px; font-size: 10.5px; }
#emote-studio .es-actions .es-btn .es-i { margin-bottom: 2px; }
#emote-studio .es-fold-toggle { width: 100%; background: none; border: none; padding: 0; cursor: pointer; text-align: left; }
#emote-studio .es-card > .es-fold-toggle.es-h { margin-bottom: 0; }
#emote-studio .es-card > .es-fold-toggle.es-h + .es-fold-body { margin-top: 10px; }
#emote-studio .es-fold-right { display: inline-flex; align-items: center; gap: 8px; color: var(--es-muted); }
#emote-studio .es-fold-right .es-chip { font-family: var(--viper-font-ui, inherit); letter-spacing: 0; text-transform: none; }
#emote-studio .es-fold { margin: 4px 0 2px; border-top: 1px solid var(--es-line); padding-top: 8px; }
#emote-studio .es-fold-h { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 600; color: #cbd5e1; padding: 2px 0; }
#emote-studio .es-fold-h:hover { color: #fff; }
#emote-studio .es-fold-h + .es-fold-body { margin-top: 8px; }
#emote-studio .es-guide { position: absolute; left: 50%; bottom: 56px; transform: translateX(-50%); width: min(600px, calc(100% - 32px)); padding: 14px 16px; border-radius: 16px; display: none; flex-direction: column; gap: 10px; box-shadow: 0 18px 50px rgba(0,0,0,.5); border-color: color-mix(in srgb, var(--es-accent) 35%, transparent); }
#emote-studio .es-guide.open { display: flex; }
#emote-studio .es-guide-title { font-family: var(--viper-font-display, inherit); font-weight: 700; letter-spacing: .1em; text-transform: uppercase; font-size: 14px; }
#emote-studio .es-guide-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
#emote-studio .es-guide-step { display: flex; gap: 9px; align-items: flex-start; }
#emote-studio .es-guide-step i { flex-shrink: 0; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-size: 12px; font-weight: 700; background: var(--es-accent); color: #021017; }
#emote-studio .es-guide-step b { display: block; font-size: 12.5px; margin-bottom: 3px; }
#emote-studio .es-guide-step span { display: block; font-size: 11.5px; line-height: 1.4; color: #b6c2d2; }
#emote-studio .es-guide-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
#emote-studio .es-dialog-back { position: absolute; inset: 0; z-index: 5; display: grid; place-items: center; background: rgba(3, 6, 10, .6); backdrop-filter: blur(3px); }
#emote-studio .es-dialog { width: min(420px, calc(100% - 32px)); padding: 20px; border-radius: 16px; background: var(--es-card); border: 1px solid var(--es-line-2); box-shadow: 0 24px 60px rgba(0,0,0,.6); }
#emote-studio .es-dialog-title { font-family: var(--viper-font-display, inherit); font-weight: 700; font-size: 17px; letter-spacing: .04em; margin-bottom: 8px; }
#emote-studio .es-dialog-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
#emote-studio .es-keys { display: flex; flex-wrap: wrap; gap: 8px 12px; font-size: 11.5px; color: var(--es-muted); padding: 2px 4px; }
#emote-studio kbd { font: 600 10.5px var(--viper-font-ui, inherit); padding: 2px 6px; border-radius: 5px; background: #141d2a; border: 1px solid var(--es-line-2); border-bottom-width: 2px; color: #e2e8f0; margin-right: 4px; }
#emote-studio .es-empty-card { text-align: center; padding: 30px 18px; }
#emote-studio .es-empty-card .big { color: var(--es-accent); margin-bottom: 10px; }
#emote-studio .es-empty-title { font-family: var(--viper-font-display, inherit); font-weight: 700; letter-spacing: .08em; text-transform: uppercase; font-size: 17px; margin-bottom: 6px; }
#emote-studio .es-empty-actions { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }

#emote-studio .es-timeline { display: flex; align-items: center; gap: 14px; padding: 10px 14px 12px; flex-shrink: 0; background: linear-gradient(0deg, #0d131c, #0a0e15); border-top: 1px solid var(--es-line); }
#emote-studio .es-transport { display: flex; align-items: center; gap: 6px; }
#emote-studio .es-play { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; border: none; flex-shrink: 0; background: var(--es-accent); color: #021017; font-size: 15px; font-weight: 700; box-shadow: 0 4px 18px color-mix(in srgb, var(--es-accent) 35%, transparent); transition: filter .15s; }
#emote-studio .es-play:hover { filter: brightness(1.1); }
#emote-studio .es-btn.es-loop.on { color: var(--es-accent); border-color: color-mix(in srgb, var(--es-accent) 55%, transparent); background: var(--es-accent-soft); }
#emote-studio .es-time { font: 600 12px var(--viper-font-mono, monospace); color: #e2e8f0; min-width: 112px; padding-left: 4px; }
#emote-studio .es-time small { color: var(--es-muted); font-size: 11px; }
#emote-studio .es-trackwrap { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
#emote-studio .es-ruler { position: relative; height: 16px; margin: 0 13px; cursor: pointer; }
#emote-studio .es-ruler span { position: absolute; top: 0; transform: translateX(-50%); font: 10px var(--viper-font-mono, monospace); color: var(--es-muted); pointer-events: none; }
#emote-studio .es-lane { position: relative; height: 48px; border-radius: 10px; background: #0a0f16; border: 1px solid var(--es-line); }
#emote-studio .es-track { position: absolute; top: 0; bottom: 0; left: 12px; right: 12px; cursor: pointer; }
#emote-studio .es-gridline { position: absolute; top: 6px; bottom: 6px; width: 1px; background: rgba(148, 163, 184, .07); pointer-events: none; }
#emote-studio .es-seg-bar { position: absolute; top: 50%; height: 6px; margin-top: -3px; border-radius: 6px; background: var(--c); opacity: .55; pointer-events: none; }
#emote-studio .es-seg-bar.loop { background: repeating-linear-gradient(90deg, var(--c) 0 6px, transparent 6px 11px); opacity: .5; }
#emote-studio .es-camkey { position: absolute; bottom: 2px; width: 20px; height: 16px; margin-left: -10px; display: grid; place-items: center; border-radius: 5px; border: 1px solid #f59e0b; background: #2a1f0a; color: #fbbf24; padding: 0; z-index: 3; }
#emote-studio .es-camkey.sel { background: #f59e0b; color: #111; }
#emote-studio .es-camrow { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 9px; border: 1px solid var(--es-line-2); background: #0c121b; margin-top: 6px; font-size: 12px; }
#emote-studio .es-camrow.sel { border-color: #f59e0b; }
#emote-studio .es-camrow > b { min-width: 64px; }
#emote-studio .es-camrow select { padding: 3px 6px; }
#emote-studio .es-key { position: absolute; top: 50%; width: 16px; height: 16px; margin: -11px 0 0 -8px; transform: rotate(45deg); border-radius: 3px; background: #24324a; border: 2px solid #8796ad; cursor: ew-resize; transition: background .15s, box-shadow .15s, border-color .15s; }
#emote-studio .es-key:hover { border-color: #fff; }
#emote-studio .es-key.sel { background: var(--es-accent); border-color: #fff; box-shadow: 0 0 14px color-mix(in srgb, var(--es-accent) 70%, transparent); }
#emote-studio .es-key.ghost { background: #0a0f16; border-style: dashed; cursor: pointer; }
#emote-studio .es-key-n { position: absolute; bottom: 2px; transform: translateX(-50%); font-size: 9.5px; font-weight: 700; color: var(--es-muted); pointer-events: none; }
#emote-studio .es-key-n.sel { color: var(--es-accent); }
#emote-studio .es-head { position: absolute; top: -20px; bottom: -2px; width: 2px; margin-left: -1px; background: #ff4d6d; pointer-events: none; box-shadow: 0 0 8px rgba(255, 77, 109, .7); }
#emote-studio .es-head::before { content: ""; position: absolute; top: 0; left: -5px; width: 12px; height: 9px; background: #ff4d6d; clip-path: polygon(0 0, 100% 0, 50% 100%); }
#emote-studio .es-key-actions { display: flex; gap: 6px; }
`;

/** One color per motion style, used on the style cards, the pose chips and the timeline segments. */
const STYLE_COLORS: Record<EmoteStyle, string> = { smooth: "#38bdf8", cartoon: "#f472b6", elastic: "#a3e635", heavy: "#f59e0b", stopmotion: "#a78bfa" };

const STYLE_INFO: Record<EmoteStyle, string> = {
	smooth: "Suave: entra y sale de cada pose sin prisa.",
	cartoon: "Caricatura: toma impulso y se pasa un poco antes de llegar.",
	elastic: "Elástico: llega rebotando, como un resorte.",
	heavy: "Pesado: arranca lento y los brazos y la cabeza llegan tarde.",
	stopmotion: "Stop-motion: avanza a saltos, cuadro por cuadro.",
};

/** Same colors as the handles in the viewport. */
const JOINT_COLORS: Record<EmoteJoint, string> = { head: "#ff5fa2", torso: "#5be37d", armR: "#00d2ff", armL: "#00d2ff", legR: "#ffb020", legL: "#ffb020", body: "#e2e8f0" };

const JOINT_HELP: Record<EmoteJoint, string> = {
	head: "Arrastra el punto rosa para mirar hacia otro lado.",
	torso: "Inclina y gira el pecho con el punto verde.",
	armR: "Arrastra la mano: el codo se dobla solo.",
	armL: "Arrastra la mano: el codo se dobla solo.",
	legR: "Arrastra el pie: la rodilla se dobla sola.",
	legL: "Arrastra el pie: la rodilla se dobla sola.",
	body: "Sube, baja, inclina o gira todo el cuerpo.",
};

const LEGEND: { label: string; joints: EmoteJoint[]; color: string }[] = [
	{ label: "Manos", joints: ["armR", "armL"], color: "#00d2ff" },
	{ label: "Pies", joints: ["legR", "legL"], color: "#ffb020" },
	{ label: "Cabeza", joints: ["head"], color: "#ff5fa2" },
	{ label: "Torso", joints: ["torso"], color: "#5be37d" },
	{ label: "Cuerpo", joints: ["body"], color: "#e2e8f0" },
];

/** Front view of the character: its right side is on the viewer's left. */
const BODY_MAP: { joint: EmoteJoint; rect?: [number, number, number, number]; ellipse?: [number, number, number, number] }[] = [
	{ joint: "head", rect: [35, 3, 26, 25] },
	{ joint: "torso", rect: [31, 31, 34, 42] },
	{ joint: "armR", rect: [15, 31, 14, 42] },
	{ joint: "armL", rect: [67, 31, 14, 42] },
	{ joint: "legR", rect: [32, 76, 15, 46] },
	{ joint: "legL", rect: [49, 76, 15, 46] },
	{ joint: "body", ellipse: [48, 131, 36, 7] },
];

const EMOJI_CHOICES = ["👋", "👏", "🕺", "💃", "🤖", "😂", "👉", "🙇", "🙌", "🤔", "💪", "🏆", "😎", "🎉", "✨", "🔥", "❤️", "😍", "😭", "😡", "🤯", "🥳", "🤘", "✌️", "👍", "👎", "🙏", "🫶", "💥", "⭐", "🎵", "🎤", "🎸", "🥁", "⚽", "🏀", "🚀", "👑", "💀", "👻", "🐍", "🦖", "🐸", "🍕", "⚡", "🌈", "🧊", "🎯"];

const CAMERA_VIEWS: { id: string; label: string; pos: [number, number, number] }[] = [
	{ id: "front", label: "Frente", pos: [0, 1.3, 4.2] },
	{ id: "three", label: "3/4", pos: [2.1, 1.6, 3.6] },
	{ id: "side", label: "Lado", pos: [4.2, 1.3, 0] },
];
const STUDIO_TARGET = new THREE.Vector3(0, 0.95, 0);

const GUIDE_KEY = "viper.emoteStudio.guideSeen";
const COLLAPSE_KEY = "viper.emoteStudio.collapsed";

/** Folded inspector sections; by default the number sliders start folded (posing is done by dragging). */
function readCollapsed(): string[] {
	try {
		const raw = localStorage.getItem(COLLAPSE_KEY);
		const list = raw ? JSON.parse(raw) : ["fine"];
		return Array.isArray(list) ? list.filter((v): v is string => typeof v === "string") : ["fine"];
	} catch {
		return ["fine"];
	}
}

function writeCollapsed(list: string[]) {
	try {
		localStorage.setItem(COLLAPSE_KEY, JSON.stringify(list));
	} catch {
		// Ignore: folding just is not remembered.
	}
}

type SideTab = "mine" | "wheel" | "library" | "templates" | "import";
const SIDE_TABS: [SideTab, StudioIconName, string][] = [
	["mine", "sparkles", "Emotes"],
	["wheel", "disc", "Rueda"],
	["library", "briefcase", "Biblioteca"],
	["templates", "book", "Plantillas"],
	["import", "download", "Importar"],
];

interface UndoEntry {
	config: string;
	clipId: string | null;
	keyIndex: number;
}

export class EmoteStudio {
	private game: any;
	private root: HTMLDivElement;
	private sideEl!: HTMLDivElement;
	private inspectorEl!: HTMLDivElement;
	private viewEl!: HTMLDivElement;
	private trackEl!: HTMLDivElement;
	private rulerEl!: HTMLDivElement;
	private timeEl!: HTMLDivElement;
	private playBtn!: HTMLButtonElement;
	private loopBtn!: HTMLButtonElement;
	private statusEl!: HTMLDivElement;
	private subEl!: HTMLDivElement;
	private viewSegEl!: HTMLDivElement;
	private badgeEl!: HTMLDivElement;
	private legendEl!: HTMLDivElement;
	private tipEl!: HTMLDivElement;
	private sideTab: SideTab = "mine";
	private emojiOpen = false;
	private view: string | null = "three";
	private camTween: { from: THREE.Vector3; to: THREE.Vector3; fromTarget: THREE.Vector3; t: number } | null = null;
	private shadow: THREE.Mesh | null = null;
	private scrubbing: number | null = null;
	/** Last pose drawn in the viewport (handles follow it, also between two poses). */
	private lastPose: ReturnType<typeof samplePose> | null = null;
	/** Inspector sections the creator folded (remembered between sessions). */
	private collapsed = new Set<string>(readCollapsed());
	private guideEl!: HTMLDivElement;
	private dialogEl: HTMLDivElement | null = null;
	/** Pose selected during the current scrub, to re-render the panels only when it changes. */
	private scrubKey: EmoteKey | null | undefined = undefined;
	private undoBtn!: HTMLButtonElement;
	private redoBtn!: HTMLButtonElement;
	/** Cinematic camera: look through the emote's camera (on) or move freely to set up a shot (off). */
	private cameraView = false;
	private selectedCamKey: EmoteCameraKey | null = null;
	/** Height of the studio character, the unit of the emote camera's character space. */
	private studioHeight = 1.9;

	private renderer: THREE.WebGLRenderer | null = null;
	private scene = new THREE.Scene();
	private defaultStudioLights: THREE.Light[] = [];
	private presentationLights: THREE.Light[] = [];
	private presentationTexture: THREE.CanvasTexture | null = null;
	private camera = new THREE.PerspectiveCamera(38, 1, 0.05, 50);
	private controls: OrbitControls | null = null;
	private skin: any = null;
	private handles = new Map<HandleKind, THREE.Mesh>();
	private raycaster = new THREE.Raycaster();
	private resizeObserver: ResizeObserver | null = null;
	private frame = 0;
	private lastTime = 0;

	private config: MapEmotesConfig = { version: 1, clips: [] };
	/** "Importar de otro mapa": maps the account can read (published or own), loaded on first render. */
	private importMaps: PlatformMap[] | null = null;
	private importState: "idle" | "loading" | "error" = "idle";
	private importSource: { slug: string; name: string; clips: EmoteClip[] } | null = null;
	/** Personal library (account-wide), loaded the first time its tab is shown. */
	private library: LibraryEmote[] | null = null;
	private libraryState: "idle" | "loading" | "saving" | "error" = "idle";
	private libraryError = "";
	private clipId: string | null = null;
	private selectedKey: EmoteKey | null = null;
	private selectedJoint: EmoteJoint = "armR";
	private playhead = 0;
	private playing = false;
	private clipboard: EmoteKey | null = null;
	private undoStack: UndoEntry[] = [];
	private redoStack: UndoEntry[] = [];
	private dragging: { kind: HandleKind; plane: THREE.Plane; startY: number; startLift: number } | null = null;
	/** "Pies fijos": changing the height bends the knees so the feet stay where they were. */
	private plantFeet = true;
	private plantRef: { R: THREE.Vector3; L: THREE.Vector3 } | null = null;
	private keyDrag: { key: EmoteKey; pointerId: number } | null = null;
	private syncTimer = 0;
	private unsaved = false;
	isOpen = false;

	private keyHandler = (e: KeyboardEvent) => this.onKey(e);

	constructor(game: any) {
		this.game = game;
		ensureViperTheme();
		if (!document.getElementById(STYLE_ID)) {
			const style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = CSS;
			document.head.appendChild(style);
		}
		this.root = document.createElement("div");
		this.root.id = "emote-studio";
		this.buildLayout();
		document.body.appendChild(this.root);
	}

	// ---------------------------------------------------------------------
	// Open / close
	// ---------------------------------------------------------------------

	open(clipId?: string) {
		if (!this.isOpen) {
			this.isOpen = true;
			this.root.classList.add("open");
			document.exitPointerLock?.();
			if (this.game) this.game.activeEmoteOverlay = this;
			if (this.game?.interaction) this.game.interaction.sync();
			else if (this.game?.cameraController) this.game.cameraController.isUIOpen = true;
			document.addEventListener("keydown", this.keyHandler, true);
			document.addEventListener("keyup", this.blockKey, true);
			this.config = structuredClone(getMapEmotes(this.game));
			// The map list is read again on every open, so new or newly published maps show up.
			this.importMaps = null;
			this.importSource = null;
			this.importState = "idle";
			this.library = null;
			this.libraryState = "idle";
			this.undoStack = [];
			this.redoStack = [];
			this.ensureViewport();
			let seen = false;
			try {
				seen = localStorage.getItem(GUIDE_KEY) === "1";
			} catch {
				// Storage blocked: show the guide.
			}
			this.showGuide(!seen);
			this.lastTime = performance.now();
			this.frame = requestAnimationFrame(this.tick);
		}
		const target = (clipId && this.config.clips.find((c) => c.id === clipId)) || this.config.clips[0] || null;
		this.selectClip(target ? target.id : null);
	}

	close() {
		if (!this.isOpen) return;
		this.flushSync();
		this.isOpen = false;
		this.playing = false;
		this.root.classList.remove("open");
		if (this.game?.activeEmoteOverlay === this) this.game.activeEmoteOverlay = null;
		if (this.game?.interaction) this.game.interaction.sync();
		else if (this.game?.cameraController) this.game.cameraController.isUIOpen = false;
		document.removeEventListener("keydown", this.keyHandler, true);
		document.removeEventListener("keyup", this.blockKey, true);
		cancelAnimationFrame(this.frame);
	}

	/** Escape through InteractionCoordinator closes the studio. */
	hide() {
		this.close();
	}

	/** Esc: closes the dialog or the guide first; with unsaved changes it asks before leaving. */
	onEscape() {
		if (this.dialogEl) {
			this.dialogEl.remove();
			this.dialogEl = null;
		} else if (this.guideEl?.classList.contains("open")) this.showGuide(false);
		else this.requestClose();
	}

	dispose() {
		this.close();
		this.resizeObserver?.disconnect();
		this.controls?.dispose();
		this.skin?.model?.traverse((child: any) => {
			child.geometry?.dispose?.();
			const mats = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
			mats.forEach((m: any) => m.dispose?.());
		});
		for (const handle of this.handles.values()) {
			handle.geometry.dispose();
			(handle.material as THREE.Material).dispose();
		}
		this.renderer?.dispose();
		this.presentationTexture?.dispose();
		this.renderer?.forceContextLoss();
		this.renderer = null;
		this.root.remove();
	}

	// ---------------------------------------------------------------------
	// Layout
	// ---------------------------------------------------------------------

	private buildLayout() {
		const top = el("div", "es-top");
		const brand = el("div", "es-brand");
		const titles = el("div");
		this.subEl = el("div", "es-sub", "");
		titles.append(el("div", "es-title", "Estudio de emotes"), this.subEl);
		const logo = el("div", "es-logo");
		logo.append(icon18("sparkles", 20));
		brand.append(logo, titles);
		this.undoBtn = ibutton("undo", "", () => this.undo(), "icon");
		this.undoBtn.title = "Deshacer (Ctrl+Z)";
		this.redoBtn = ibutton("redo", "", () => this.redo(), "icon");
		this.redoBtn.title = "Rehacer (Ctrl+Y)";
		this.statusEl = el("div", "es-status");
		this.statusEl.append(el("i"), el("span", "", "Todo guardado"));
		const test = ibutton("user", "Probar en mi personaje", () => this.testInGame(), "ghost");
		const save = ibutton("save", "Guardar en el mapa", () => void this.saveToPlatform(), "primary");
		const closeBtn = ibutton("x", "", () => this.requestClose(), "icon");
		closeBtn.title = "Cerrar (Esc)";
		const help = ibutton("help", "Ayuda", () => this.showGuide(!this.guideEl.classList.contains("open")), "ghost");
		help.title = "Cómo se hace un emote";
		top.append(brand, el("div", "es-sep"), this.undoBtn, this.redoBtn, help, el("div", "es-spacer"), this.statusEl, test, save, closeBtn);

		const body = el("div", "es-body");
		this.sideEl = el("div", "es-side");
		this.viewEl = el("div", "es-view");
		this.inspectorEl = el("div", "es-inspector");

		// Viewport overlays: how to pose, camera views, what is being edited, and the handle colors.
		const tl = el("div", "es-ov tl");
		tl.append(el("div", "es-chip-ov es-glass", "Arrastra los puntos para posar · fondo: girar · rueda: zoom"));
		const tr = el("div", "es-ov tr");
		this.viewSegEl = el("div", "es-seg es-glass");
		for (const view of CAMERA_VIEWS) {
			const b = plain(view.label, () => this.setView(view.id), "");
			b.dataset.view = view.id;
			b.title = `Vista: ${view.label}`;
			this.viewSegEl.append(b);
		}
		tr.append(this.viewSegEl);
		const tc = el("div", "es-ov tc");
		this.badgeEl = el("div", "es-badge es-glass", "");
		tc.append(this.badgeEl);
		this.legendEl = el("div", "es-ov bl es-legend");
		this.tipEl = el("div", "es-tip");
		this.guideEl = this.buildGuide();
		this.viewEl.append(tl, tr, tc, this.legendEl, this.tipEl, this.guideEl);
		body.append(this.sideEl, this.viewEl, this.inspectorEl);

		const timeline = el("div", "es-timeline");
		const transport = el("div", "es-transport");
		this.playBtn = plain("", () => this.togglePlay(), "es-play");
		this.playBtn.append(icon18("play", 16));
		this.playBtn.title = "Reproducir (Espacio)";
		const rewind = ibutton("skip-back", "", () => this.setPlayhead(0, true), "icon");
		rewind.title = "Al principio";
		this.loopBtn = ibutton("repeat", "", () => this.toggleLoop(), "icon es-loop");
		this.loopBtn.title = "En bucle";
		this.timeEl = el("div", "es-time", "—");
		transport.append(this.playBtn, rewind, this.loopBtn, this.timeEl);

		const wrap = el("div", "es-trackwrap");
		this.rulerEl = el("div", "es-ruler");
		const lane = el("div", "es-lane");
		this.trackEl = el("div", "es-track");
		lane.append(this.trackEl);
		wrap.append(this.rulerEl, lane);
		this.trackEl.title = "Clic o arrastre: ir a otro momento · Doble clic: pose nueva ahí";
		this.trackEl.addEventListener("dblclick", (e) => {
			if ((e.target as HTMLElement).dataset.keyIndex !== undefined) return;
			this.setPlayhead(this.trackTime(e as unknown as PointerEvent), true);
			this.addKeyAtPlayhead();
		});
		for (const target of [this.trackEl, this.rulerEl]) {
			target.addEventListener("pointerdown", (e) => this.onTrackDown(e));
			target.addEventListener("pointermove", (e) => this.onTrackMove(e));
			target.addEventListener("pointerup", (e) => this.onTrackUp(e));
			target.addEventListener("pointercancel", (e) => this.onTrackUp(e));
		}

		const actions = el("div", "es-key-actions");
		const addKey = ibutton("plus", "Pose", () => this.addKeyAtPlayhead(), "primary");
		addKey.title = "Añadir una pose donde está la línea roja";
		const dupKey = ibutton("copy", "Duplicar", () => this.duplicateKey());
		dupKey.title = "Copiar la pose elegida un poco más adelante";
		const delKey = ibutton("trash", "Borrar", () => this.deleteKey(), "danger");
		delKey.title = "Borrar la pose elegida";
		actions.append(addKey, dupKey, delKey);
		timeline.append(transport, wrap, actions);

		this.root.append(top, body, timeline);
	}

	private buildGuide(): HTMLDivElement {
		const guide = el("div", "es-guide es-glass");
		const head = el("div", "es-guide-head");
		head.append(el("div", "es-guide-title", "Cómo hacer un emote"), ibutton("check", "Entendido", () => this.showGuide(false), "primary"));
		const steps: [string, string][] = [
			["Posa", "Arrastra los puntos de colores del muñeco."],
			["Avanza en el tiempo", "Clic en la línea de tiempo y vuelve a posar: ahí nace otra pose."],
			["Mira y prueba", "Dale a Reproducir, elige un estilo y pruébalo en tu personaje."],
		];
		const list = el("div", "es-guide-steps");
		steps.forEach(([title, text], i) => {
			const step = el("div", "es-guide-step");
			const body = el("div");
			body.append(el("b", "", title), el("span", "", text));
			step.append(el("i", "", String(i + 1)), body);
			list.append(step);
		});
		guide.append(head, list);
		return guide;
	}

	private showGuide(show: boolean) {
		this.guideEl.classList.toggle("open", show);
		if (!show) {
			try {
				localStorage.setItem(GUIDE_KEY, "1");
			} catch {
				// Private mode: the guide shows again next time.
			}
		}
	}

	/** Close button and Esc: ask first when the map has emote changes that were not saved. */
	private requestClose() {
		if (!this.unsaved || this.dialogEl) {
			this.close();
			return;
		}
		const back = el("div", "es-dialog-back");
		const dialog = el("div", "es-dialog");
		dialog.append(
			el("div", "es-dialog-title", "¿Guardar antes de salir?"),
			el("div", "es-note", "Tus emotes ya están en este mapa, pero todavía no se guardaron. Si sales sin guardar, se pierden al recargar el mapa."),
		);
		const actions = el("div", "es-dialog-actions");
		const done = () => {
			back.remove();
			this.dialogEl = null;
		};
		actions.append(
			button("Seguir editando", done, "ghost"),
			button("Salir sin guardar", () => {
				done();
				this.close();
			}, "danger"),
			ibutton("save", "Guardar y salir", async () => {
				done();
				await this.saveToPlatform();
				if (!this.unsaved) this.close();
			}, "primary"),
		);
		dialog.append(actions);
		back.append(dialog);
		back.addEventListener("pointerdown", (e) => {
			if (e.target === back) done();
		});
		this.dialogEl = back;
		this.root.append(back);
	}

	/** The pose under the playhead becomes the edited one; between two poses nothing is selected. */
	private syncKeyToPlayhead() {
		const clip = this.clip;
		if (!clip) return;
		let key = clip.keys.find((k) => Math.abs(k.t - this.playhead) < 0.005) ?? null;
		if (key && key === this.loopCloser(clip)) {
			key = this.keysOf(clip)[0];
			this.playhead = key.t;
			this.renderPlayhead();
		}
		if (key === this.selectedKey) return;
		this.selectedKey = key;
		this.renderInspector();
		this.renderTimeline();
	}

	private toggleLoop() {
		const clip = this.clip;
		if (!clip) return;
		const on = !clip.loop;
		this.editClip((c) => (c.loop = on), true);
		if (on) this.setStatus("En bucle: el final vuelve solo a la pose 1");
	}

	private setView(id: string) {
		const view = CAMERA_VIEWS.find((v) => v.id === id);
		if (!view || !this.controls) return;
		this.view = id;
		this.camTween = { from: this.camera.position.clone(), to: new THREE.Vector3(...view.pos), fromTarget: this.controls.target.clone(), t: 0 };
		this.renderViewSeg();
	}

	private renderViewSeg() {
		this.viewSegEl.querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.classList.toggle("on", b.dataset.view === this.view));
	}

	private ensureViewport() {
		if (this.renderer) return;
		// Transparent canvas: the gradient behind it is the studio backdrop.
		const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
		renderer.setClearColor(0x000000, 0);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
		renderer.outputColorSpace = THREE.SRGBColorSpace;
		this.renderer = renderer;
		this.viewEl.prepend(renderer.domElement);

		this.scene.background = null;
		const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x141a24, 1.25);
		this.scene.add(hemi);
		const sun = new THREE.DirectionalLight(0xffffff, 1.7);
		sun.position.set(2, 4, 3);
		this.scene.add(sun);
		const rim = new THREE.DirectionalLight(0x5fe0ff, 1.1);
		rim.position.set(-2.5, 2.2, -3);
		this.scene.add(rim);
		this.defaultStudioLights = [hemi, sun, rim];

		// Stage: a round floor that fades out, a soft grid, an accent ring and a contact shadow.
		const floor = new THREE.Mesh(new THREE.CircleGeometry(2.6, 64), new THREE.MeshBasicMaterial({ map: radialTexture(["rgba(56,74,104,0.55)", "rgba(28,38,56,0.35)", "rgba(10,14,20,0)"]), transparent: true, depthWrite: false }));
		floor.rotation.x = -Math.PI / 2;
		this.scene.add(floor);
		const grid = new THREE.GridHelper(5, 20, 0x3a4a62, 0x223044);
		const gridMat = grid.material as THREE.Material;
		gridMat.transparent = true;
		gridMat.opacity = 0.35;
		gridMat.depthWrite = false;
		grid.position.y = 0.001;
		this.scene.add(grid);
		const ring = new THREE.Mesh(new THREE.RingGeometry(0.74, 0.77, 72), new THREE.MeshBasicMaterial({ color: 0x00d2ff, transparent: true, opacity: 0.45, depthWrite: false }));
		ring.rotation.x = -Math.PI / 2;
		ring.position.y = 0.003;
		this.scene.add(ring);
		const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 40), new THREE.MeshBasicMaterial({ map: radialTexture(["rgba(0,0,0,0.6)", "rgba(0,0,0,0.25)", "rgba(0,0,0,0)"]), transparent: true, depthWrite: false }));
		shadow.rotation.x = -Math.PI / 2;
		shadow.position.y = 0.004;
		this.scene.add(shadow);
		this.shadow = shadow;

		this.camera.position.set(...CAMERA_VIEWS.find((v) => v.id === this.view)!.pos);
		const controls = new OrbitControls(this.camera, renderer.domElement);
		controls.target.copy(STUDIO_TARGET);
		controls.enableDamping = true;
		controls.minDistance = 1.2;
		controls.maxDistance = 8;
		controls.update();
		// Orbiting by hand leaves the preset views.
		controls.addEventListener("start", () => {
			this.camTween = null;
			if (this.cameraView) {
				this.cameraView = false;
				this.renderInspector();
			}
			if (this.view) {
				this.view = null;
				this.renderViewSeg();
			}
		});
		this.controls = controls;
		this.renderViewSeg();

		const skin = new PolygonModelSkin(this.scene, false);
		skin.setVisible(true);
		const url = this.game?.character?.polygonModelSkin?.skinUrl || skin.skinUrl;
		skin.applySkinTexture(url);
		if (skin.model) skin.model.rotation.y = 0;
		this.skin = skin;
		if (skin.model) {
			const size = new THREE.Box3().setFromObject(skin.model).getSize(new THREE.Vector3());
			if (size.y > 0.5 && size.y < 5) this.studioHeight = size.y;
		}

		for (const h of HANDLES) {
			const mesh = new THREE.Mesh(
				new THREE.SphereGeometry(h.kind === "body" ? 0.07 : 0.055, 16, 12),
				new THREE.MeshBasicMaterial({ color: h.color, depthTest: false, transparent: true, opacity: 0.9 }),
			);
			// Hands and feet draw over the head and torso dots, so a hand near the face stays visible.
			mesh.renderOrder = LIMB_OF[h.kind] ? 1001 : 999;
			mesh.userData.kind = h.kind;
			this.scene.add(mesh);
			this.handles.set(h.kind, mesh);
		}

		const canvas = renderer.domElement;
		canvas.addEventListener("pointerdown", (e) => this.onViewDown(e));
		canvas.addEventListener("pointermove", (e) => this.onViewMove(e));
		canvas.addEventListener("pointerup", (e) => this.onViewUp(e));
		canvas.addEventListener("pointercancel", (e) => this.onViewUp(e));
		canvas.addEventListener("pointerleave", (e) => this.showTip(null, e));

		this.resizeObserver = new ResizeObserver(() => this.resize());
		this.resizeObserver.observe(this.viewEl);
		this.resize();
	}

	private resize() {
		if (!this.renderer) return;
		const w = Math.max(1, this.viewEl.clientWidth);
		const h = Math.max(1, this.viewEl.clientHeight);
		this.renderer.setSize(w, h, false);
		this.camera.aspect = w / h;
		this.camera.updateProjectionMatrix();
	}

	// ---------------------------------------------------------------------
	// Data helpers
	// ---------------------------------------------------------------------

	private get clip(): EmoteClip | null {
		return this.config.clips.find((c) => c.id === this.clipId) || null;
	}

	private keysOf(clip: EmoteClip) {
		clip.keys.sort((a, b) => a.t - b.t);
		return clip.keys;
	}

	private snapshot(): UndoEntry {
		const clip = this.clip;
		return {
			config: JSON.stringify(this.config),
			clipId: this.clipId,
			keyIndex: clip && this.selectedKey ? this.keysOf(clip).indexOf(this.selectedKey) : -1,
		};
	}

	/** Call before every change. */
	private pushUndo() {
		this.undoStack.push(this.snapshot());
		if (this.undoStack.length > 80) this.undoStack.shift();
		this.redoStack = [];
		this.updateUndoButtons();
	}

	private restore(entry: UndoEntry) {
		this.selectedCamKey = null;
		this.config = JSON.parse(entry.config);
		this.clipId = entry.clipId;
		const clip = this.clip;
		this.selectedKey = clip ? this.keysOf(clip)[entry.keyIndex] || clip.keys[0] || null : null;
		this.commit();
		this.renderAll();
	}

	private undo() {
		const entry = this.undoStack.pop();
		if (!entry) return;
		this.redoStack.push(this.snapshot());
		this.restore(entry);
	}

	private redo() {
		const entry = this.redoStack.pop();
		if (!entry) return;
		this.undoStack.push(this.snapshot());
		this.restore(entry);
	}

	private updateUndoButtons() {
		this.undoBtn.disabled = this.undoStack.length === 0;
		this.redoBtn.disabled = this.redoStack.length === 0;
	}

	/** Writes the working copy into the map config and schedules a room sync. */
	private commit() {
		this.closeLoop();
		setMapEmotes(this.game, this.config);
		this.unsaved = true;
		this.setStatus("Cambios sin guardar en el mapa");
		window.clearTimeout(this.syncTimer);
		this.syncTimer = window.setTimeout(() => this.flushSync(), 500);
	}

	/**
	 * Looping emotes close on their own: a pose sitting at the very end is kept equal to pose 1,
	 * so the loop never snaps. Without a pose at the end, the player already blends back to pose 1.
	 */
	private closeLoop() {
		const clip = this.clip;
		const closer = clip ? this.loopCloser(clip) : null;
		if (!clip || !closer) return;
		const first = this.keysOf(clip)[0];
		replaceKeyContents(closer, { ...structuredClone(first), t: closer.t, style: undefined });
	}

	/** The pose at the end of a looping emote, which mirrors pose 1 (null when there is none). */
	private loopCloser(clip: EmoteClip): EmoteKey | null {
		if (!clip.loop) return null;
		const keys = this.keysOf(clip);
		const last = keys[keys.length - 1];
		return keys.length >= 2 && last.t >= clip.duration - 0.005 ? last : null;
	}

	private flushSync() {
		window.clearTimeout(this.syncTimer);
		this.syncTimer = 0;
		const panel = this.game?.constructionMenu?.gameConfigPanel;
		if (panel && typeof panel.syncConfig === "function") panel.syncConfig();
	}

	private setStatus(text: string) {
		const span = this.statusEl.querySelector("span");
		if (span) span.textContent = text;
		this.statusEl.title = text;
		this.statusEl.dataset.state = this.unsaved ? "dirty" : "clean";
	}

	// ---------------------------------------------------------------------
	// Clip list actions
	// ---------------------------------------------------------------------

	private selectClip(id: string | null) {
		this.clipId = id;
		const clip = this.clip;
		this.selectedKey = clip ? this.keysOf(clip)[0] || null : null;
		this.playhead = this.selectedKey?.t ?? 0;
		this.playing = false;
		this.renderAll();
	}

	private createClip(from?: EmoteClip) {
		if (this.config.clips.length >= EMOTE_CONFIG_LIMITS.maxClips) {
			this.setStatus(`Máximo ${EMOTE_CONFIG_LIMITS.maxClips} emotes por mapa`);
			return;
		}
		this.pushUndo();
		const id = this.addClip(from, from ? `${from.name} (mío)` : undefined);
		this.commit();
		this.selectClip(id);
	}

	/** Copies emotes from another map, under new ids, as one undo step. */
	private importClips(clips: EmoteClip[], mapName: string) {
		const room = EMOTE_CONFIG_LIMITS.maxClips - this.config.clips.length;
		if (room <= 0) {
			this.setStatus(`Máximo ${EMOTE_CONFIG_LIMITS.maxClips} emotes por mapa`);
			return;
		}
		this.pushUndo();
		const ids = clips.slice(0, room).map((clip) => this.addClip(clip, clip.name));
		this.commit();
		this.selectClip(ids[0] ?? null);
		const skipped = clips.length - ids.length;
		this.setStatus(`${ids.length === 1 ? "Importado 1 emote" : `Importados ${ids.length} emotes`} de "${mapName}"${skipped > 0 ? ` (${skipped} no cupieron)` : ""}. Falta guardar.`);
	}

	/** Adds a copy of `from` (or a starter emote) with a fresh id; the caller handles undo and commit. */
	private addClip(from?: EmoteClip, name?: string): string {
		const id = newCustomEmoteId([...EMOTE_LIBRARY.map((c) => c.id), ...this.config.clips.map((c) => c.id)]);
		const clip: EmoteClip = from
			? { ...structuredClone(from), id, name: (name ?? from.name).slice(0, EMOTE_CONFIG_LIMITS.maxName), builtin: undefined }
			: { id, name: "Nuevo emote", icon: "i:shine", duration: 1.5, loop: false, style: "cartoon", keys: [{ t: 0, joints: {} }, { t: 0.75, joints: { armR: { z: -2.4 } } }, { t: 1.5, joints: {} }] };
		delete clip.builtin;
		this.config.clips.push(clip);
		// New emotes go on the wheel right away so the creator can try them.
		const wheel = this.currentWheel();
		if (!wheel.includes(id) && wheel.length < EMOTE_CONFIG_LIMITS.maxWheel) this.config.wheel = [...wheel, id];
		return id;
	}

	private async loadImportMaps() {
		this.importState = "loading";
		try {
			const own = String(this.game?.roomId ?? "");
			const maps = await listMaps("all");
			this.importMaps = maps.filter((m) => m.slug !== own && m.id !== own);
			this.importState = "idle";
		} catch {
			this.importState = "error";
		}
		if (this.isOpen) this.renderSide();
	}

	private async pickImportMap(slug: string) {
		if (!slug) {
			this.importSource = null;
			this.renderSide();
			return;
		}
		const name = this.importMaps?.find((m) => m.slug === slug)?.name ?? slug;
		this.importSource = { slug, name, clips: [] };
		this.importState = "loading";
		this.renderSide();
		try {
			const map = await getMap(slug);
			const data = map.currentVersion?.data as { gameConfig?: { emotes?: unknown } } | null | undefined;
			// Same clamp as any map load: whatever the other map holds is validated before it is shown.
			const clips = normalizeMapEmotesConfig(data?.gameConfig?.emotes).clips;
			if (this.importSource?.slug === slug) this.importSource = { slug, name: map.name || name, clips };
			this.importState = "idle";
		} catch {
			this.importState = "error";
		}
		if (this.isOpen) this.renderSide();
	}

	// --- Personal library ------------------------------------------------

	private async loadLibrary() {
		this.libraryState = "loading";
		try {
			this.library = await listEmoteLibrary();
			this.libraryState = "idle";
		} catch (err: any) {
			this.libraryState = "error";
			this.libraryError = err?.message || String(err);
		}
		if (this.isOpen && this.sideTab === "library") this.renderSide();
	}

	/** Copy of the selected emote into the account; the same name updates the stored copy. */
	private async saveToLibrary() {
		const clip = this.clip;
		if (!clip) return;
		if (!getStoredAuth()) {
			this.setStatus("Inicia sesión para usar tu biblioteca de emotes");
			return;
		}
		this.closeLoop();
		this.setStatus(`Guardando "${clip.name}" en tu biblioteca…`);
		try {
			const saved = await saveEmoteToLibrary(structuredClone(clip));
			const rest = (this.library ?? []).filter((item) => item.id !== saved.id);
			this.library = [saved, ...rest];
			this.setStatus(saved.updated ? `"${saved.name}" actualizado en tu biblioteca` : `"${saved.name}" guardado en tu biblioteca`);
		} catch (err: any) {
			this.setStatus(`No se pudo guardar en la biblioteca: ${err?.message || err}`);
		}
		if (this.sideTab === "library") this.renderSide();
	}

	private bringFromLibrary(items: LibraryEmote[]) {
		const clips = items.map((item) => normalizeEmoteClip(item.clip)).filter((c): c is EmoteClip => !!c);
		if (!clips.length) {
			this.setStatus("Ese emote de la biblioteca no se pudo leer");
			return;
		}
		this.importClips(clips, "tu biblioteca");
	}

	private async removeFromLibrary(item: LibraryEmote) {
		if (!window.confirm(`¿Borrar "${item.name}" de tu biblioteca? Los mapas donde ya lo usaste no cambian.`)) return;
		try {
			await deleteEmoteFromLibrary(item.id);
			this.library = (this.library ?? []).filter((i) => i.id !== item.id);
			this.setStatus(`"${item.name}" borrado de tu biblioteca`);
		} catch (err: any) {
			this.setStatus(`No se pudo borrar: ${err?.message || err}`);
		}
		this.renderSide();
	}

	private renderLibrary(): HTMLElement {
		const box = el("div");
		box.append(heading("Mi biblioteca", this.library ? `${this.library.length}/100` : ""));
		const note = el("div", "es-note", "Tus emotes guardados en tu cuenta. Tráelos a cualquier mapa tuyo; cada mapa recibe su propia copia.");
		note.style.marginBottom = "10px";
		box.append(note);
		if (!getStoredAuth()) {
			box.append(el("div", "es-note", "Inicia sesión para guardar emotes en tu cuenta."));
			return box;
		}
		const clip = this.clip;
		if (clip) {
			const keep = ibutton("briefcase", `Guardar "${clip.name}" aquí`, () => void this.saveToLibrary(), "primary");
			keep.style.width = "100%";
			keep.style.marginBottom = "12px";
			keep.title = "Si ya tienes uno con ese nombre, se actualiza";
			box.append(keep);
		}
		if (this.library === null) {
			if (this.libraryState === "idle") void this.loadLibrary();
			box.append(el("div", "es-note", this.libraryState === "error" ? `No se pudo cargar tu biblioteca: ${this.libraryError}` : "Cargando tu biblioteca…"));
			return box;
		}
		if (!this.library.length) {
			box.append(el("div", "es-note", "Todavía no guardaste ningún emote. Elige uno y pulsa el botón de arriba."));
			return box;
		}
		const list = el("div", "es-list");
		for (const item of this.library) {
			const row = el("div", "es-row clickable");
			row.title = "Traer una copia a este mapa";
			row.onclick = () => this.bringFromLibrary([item]);
			const add = el("span", "es-mini");
			add.append(icon18("plus", 14));
			const del = plain("", () => void this.removeFromLibrary(item), "es-mini x");
			del.append(icon18("x", 13));
			del.title = "Borrar de mi biblioteca";
			del.addEventListener("click", (e) => e.stopPropagation());
			row.append(icoBox(item.icon, 18), el("span", "es-name", item.name), add, del);
			list.append(row);
		}
		box.append(list);
		return box;
	}

	private renderImport(): HTMLElement {
		const box = el("div");
		box.append(heading("Importar de otro mapa"));
		const note = el("div", "es-note", "Copia emotes de otro mapa tuyo o de uno publicado. Se crean copias: el otro mapa no cambia.");
		note.style.marginBottom = "10px";
		box.append(note);
		if (this.importMaps === null) {
			if (this.importState === "idle") void this.loadImportMaps();
			box.append(el("div", "es-note", this.importState === "error" ? "No se pudo cargar la lista de mapas." : "Cargando mapas…"));
			return box;
		}
		const pick = document.createElement("select");
		pick.style.width = "100%";
		pick.append(new Option(this.importMaps.length ? "Elige un mapa…" : "No hay otros mapas tuyos ni publicados", ""));
		for (const map of this.importMaps) pick.append(new Option(map.name, map.slug));
		pick.value = this.importSource?.slug ?? "";
		pick.onchange = () => void this.pickImportMap(pick.value);
		box.append(pick);

		const source = this.importSource;
		if (!source) return box;
		const status = (text: string) => {
			const line = el("div", "es-note", text);
			line.style.marginTop = "10px";
			box.append(line);
			return box;
		};
		if (this.importState === "loading") return status("Leyendo emotes…");
		if (this.importState === "error") return status("No se pudo abrir ese mapa.");
		if (!source.clips.length) return status("Ese mapa no tiene emotes propios.");
		const list = el("div", "es-list");
		list.style.marginTop = "10px";
		for (const clip of source.clips) {
			const row = el("div", "es-row clickable");
			row.title = "Copiar a este mapa";
			row.onclick = () => this.importClips([clip], source.name);
			const plus = el("span", "es-mini");
			plus.append(icon18("plus", 14));
			row.append(icoBox(clip.icon, 18), el("span", "es-name", clip.name), plus);
			list.append(row);
		}
		box.append(list);
		if (source.clips.length > 1) {
			const all = button(`Importar los ${source.clips.length}`, () => this.importClips(source.clips, source.name), "primary");
			all.style.marginTop = "8px";
			all.style.width = "100%";
			box.append(all);
		}
		return box;
	}

	private deleteClip(id: string) {
		const clip = this.config.clips.find((c) => c.id === id);
		if (!clip || !window.confirm(`¿Borrar el emote "${clip.name}"? Puedes deshacerlo con Ctrl+Z.`)) return;
		this.pushUndo();
		this.config.clips = this.config.clips.filter((c) => c.id !== id);
		if (this.config.wheel) this.config.wheel = this.config.wheel.filter((w) => w !== id);
		this.commit();
		this.selectClip(this.config.clips[0]?.id ?? null);
	}

	private currentWheel(): string[] {
		if (this.config.wheel?.length) return [...this.config.wheel];
		// Default wheel, resolved against the working copy.
		const ids = [...DEFAULT_WHEEL_IDS, ...this.config.clips.map((c) => c.id)];
		return ids.slice(0, EMOTE_CONFIG_LIMITS.maxWheel);
	}

	private setWheel(ids: string[]) {
		this.pushUndo();
		this.config.wheel = ids.slice(0, EMOTE_CONFIG_LIMITS.maxWheel);
		this.commit();
		this.renderSide();
	}

	private clipById(id: string): EmoteClip | undefined {
		return EMOTE_LIBRARY.find((c) => c.id === id) || this.config.clips.find((c) => c.id === id);
	}

	// ---------------------------------------------------------------------
	// Key actions
	// ---------------------------------------------------------------------

	private selectKey(key: EmoteKey | null) {
		const clip = this.clip;
		// The loop's closing pose is a copy of pose 1: editing goes to pose 1.
		if (key && clip && key === this.loopCloser(clip)) key = this.keysOf(clip)[0];
		this.selectedKey = key;
		if (key) this.setPlayhead(key.t, true);
		this.renderInspector();
		this.renderTimeline();
	}

	private addKeyAtPlayhead() {
		const clip = this.clip;
		if (!clip) return;
		const existing = clip.keys.find((k) => Math.abs(k.t - this.playhead) < 0.02);
		if (existing) {
			// Already on a pose: the new one goes halfway to the next pose (or a bit later at the end).
			const keys = this.keysOf(clip);
			const next = keys[keys.indexOf(existing) + 1];
			const t = next ? (existing.t + next.t) / 2 : Math.min(clip.duration, existing.t + 0.3);
			if (Math.abs(t - existing.t) < 0.04 || (next && Math.abs(next.t - t) < 0.02)) {
				this.selectKey(existing);
				this.setStatus("No hay espacio aquí: arrastra un rombo o alarga la duración");
				return;
			}
			this.playhead = t;
		}
		if (clip.keys.length >= EMOTE_CONFIG_LIMITS.maxKeys) {
			this.setStatus(`Máximo ${EMOTE_CONFIG_LIMITS.maxKeys} poses por emote`);
			return;
		}
		this.pushUndo();
		const key = this.poseAsKey(clip, this.playhead);
		clip.keys.push(key);
		this.commit();
		this.selectKey(key);
	}

	/** The pose the clip shows at `t`, frozen into a new key (only non-neutral values). */
	private poseAsKey(clip: EmoteClip, t: number): EmoteKey {
		const pose = samplePose(clip, this.keysOf(clip), FULL_USAGE, t);
		const key: EmoteKey = { t: round(t, 3), joints: {} };
		for (const joint of EMOTE_JOINTS) {
			const values = pose.joints[joint];
			if (!values) continue;
			const rot: Partial<Record<Axis, number>> = {};
			for (const axis of AXES) if (Math.abs(values[axis] ?? 0) > 1e-4) rot[axis] = round(values[axis]!, 4);
			if (Object.keys(rot).length) key.joints[joint] = rot;
		}
		if (pose.lift && Math.abs(pose.lift) > 1e-4) key.lift = round(pose.lift, 4);
		for (const bend of EMOTE_BENDS) {
			const v = pose.bends[bend] ?? 0;
			if (v > 1e-4) key[bend] = round(v, 4);
		}
		return key;
	}

	private duplicateKey() {
		const clip = this.clip;
		const key = this.selectedKey;
		if (!clip || !key) return;
		const keys = this.keysOf(clip);
		const next = keys[keys.indexOf(key) + 1];
		const t = next ? (key.t + next.t) / 2 : Math.min(clip.duration, key.t + 0.25);
		if (Math.abs(t - key.t) < 0.02) {
			this.setStatus("No hay espacio en el tiempo para duplicar aquí");
			return;
		}
		this.pushUndo();
		const copy: EmoteKey = { ...structuredClone(key), t: round(t, 3) };
		clip.keys.push(copy);
		this.commit();
		this.selectKey(copy);
	}

	private deleteKey() {
		const clip = this.clip;
		const key = this.selectedKey;
		if (!clip || !key) return;
		if (clip.keys.length <= 1) {
			this.setStatus("Un emote necesita al menos una pose");
			return;
		}
		this.pushUndo();
		clip.keys = clip.keys.filter((k) => k !== key);
		this.commit();
		this.selectKey(this.keysOf(clip)[0] || null);
	}

	private mirrorSelected() {
		const key = this.selectedKey;
		if (!key) return;
		this.pushUndo();
		const mirrored = mirrorKey(key);
		replaceKeyContents(key, mirrored);
		this.commit();
		this.renderInspector();
	}

	private copyPose() {
		if (!this.selectedKey) return;
		this.clipboard = structuredClone(this.selectedKey);
		this.setStatus("Pose copiada");
	}

	private pastePose() {
		const key = this.selectedKey;
		if (!key || !this.clipboard) return;
		this.pushUndo();
		replaceKeyContents(key, { ...structuredClone(this.clipboard), t: key.t, style: key.style });
		this.commit();
		this.renderInspector();
	}

	private resetJoint(joint: EmoteJoint) {
		const key = this.selectedKey;
		if (!key) return;
		this.pushUndo();
		delete key.joints[joint];
		const bend = BEND_OF_JOINT[joint];
		if (bend) delete key[bend];
		if (joint === "body") delete key.lift;
		this.commit();
		this.renderInspector();
	}

	private resetPose() {
		const key = this.selectedKey;
		if (!key) return;
		this.pushUndo();
		replaceKeyContents(key, { t: key.t, joints: {}, style: key.style });
		this.commit();
		this.renderInspector();
	}

	// ---------------------------------------------------------------------
	// Playback
	// ---------------------------------------------------------------------

	private togglePlay() {
		const clip = this.clip;
		if (!clip) return;
		this.playing = !this.playing;
		if (this.playing && !clip.loop && this.playhead >= clip.duration - 0.001) this.playhead = 0;
		this.playBtn.replaceChildren(icon18(this.playing ? "pause" : "play", 16));
		if (!this.playing) this.syncKeyToPlayhead();
		this.updateBadge();
	}

	private setPlayhead(t: number, pause = false) {
		const clip = this.clip;
		this.playhead = clip ? THREE.MathUtils.clamp(t, 0, clip.duration) : 0;
		if (pause) {
			this.playing = false;
			this.playBtn.replaceChildren(icon18("play", 16));
		}
		this.renderPlayhead();
	}

	private tick = (now: number) => {
		if (!this.isOpen) return;
		this.frame = requestAnimationFrame(this.tick);
		const dt = Math.min(0.1, (now - this.lastTime) / 1000);
		this.lastTime = now;
		const clip = this.clip;
		if (clip && this.playing) {
			const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
			let t = this.playhead + dt * speed;
			if (t > clip.duration) t = clip.loop ? t % clip.duration : 0;
			this.playhead = t;
			this.renderPlayhead();
		}
		this.poseSkin();
		this.updateCamera(dt);
		this.renderer?.render(this.scene, this.camera);
	};

	/** Preset view tween (Frente, 3/4, Lado), then the orbit controls' damping. */
	private updateCamera(dt: number) {
		const shot = this.cameraView && this.clip?.camera ? sampleEmoteCamera(this.clip.camera, this.playhead) : null;
		if (shot && this.controls) {
			// Studio character: feet at the origin, facing +Z, so character space is world space times its height.
			const h = this.studioHeight;
			this.camTween = null;
			this.camera.position.set(shot.pos[0] * h, shot.pos[1] * h, shot.pos[2] * h);
			this.controls.target.set(shot.target[0] * h, shot.target[1] * h, shot.target[2] * h);
			this.camera.lookAt(this.controls.target);
			if (Math.abs(this.camera.fov - shot.fov) > 1e-3) {
				this.camera.fov = shot.fov;
				this.camera.updateProjectionMatrix();
			}
		} else if (this.camera.fov !== 38) {
			this.camera.fov = 38;
			this.camera.updateProjectionMatrix();
		}
		const tween = this.camTween;
		if (tween && this.controls) {
			tween.t = Math.min(1, tween.t + dt / 0.35);
			const k = 1 - Math.pow(1 - tween.t, 3);
			this.camera.position.lerpVectors(tween.from, tween.to, k);
			this.controls.target.lerpVectors(tween.fromTarget, STUDIO_TARGET, k);
			if (tween.t >= 1) this.camTween = null;
		}
		if (!shot) this.controls?.update();
		// The contact shadow shrinks and fades as the body goes up.
		const skin = this.skin;
		if (this.shadow && skin?.pivotGroup) {
			const p = skin.pivotGroup.position;
			const up = THREE.MathUtils.clamp(p.y - 0.9, -0.3, 1);
			this.shadow.position.x = p.x;
			this.shadow.position.z = p.z;
			this.shadow.scale.setScalar(1 - Math.max(0, up) * 0.45);
			(this.shadow.material as THREE.MeshBasicMaterial).opacity = 1 - Math.max(0, up) * 0.6;
		}
	}

	/** Neutral pose, then the clip's pose at the playhead, then the handles on top. */
	private poseSkin() {
		const skin = this.skin;
		if (!skin?.model) return;
		for (const joint of EMOTE_JOINTS) jointGroup(skin, joint)?.rotation.set(0, 0, 0);
		skin.pivotGroup.position.set(0, 0.9, 0);
		skin.upperBodyGroup.position.set(0, 0, 0);
		const clip = this.clip;
		if (clip) {
			this.lastPose = samplePose(clip, this.keysOf(clip), FULL_USAGE, this.playhead);
			writePose(skin, this.lastPose, 1);
		} else {
			this.lastPose = null;
			writePose(skin, { joints: {}, bends: { elbowR: 0, elbowL: 0, kneeR: 0, kneeL: 0 } }, 1);
		}
		skin.model.updateMatrixWorld(true);
		this.placeHandles();
	}

	private placeHandles() {
		const key = this.selectedKey;
		// Paused anywhere: dragging a handle between two poses creates a pose there.
		const editable = !!this.clip && !this.playing;
		const onKey = !!key && Math.abs(this.playhead - key.t) < 0.005;
		for (const h of HANDLES) {
			const mesh = this.handles.get(h.kind)!;
			mesh.visible = editable;
			if (!editable) continue;
			mesh.position.copy(this.handlePoint(h.kind));
			const selected = onKey && h.joint === this.selectedJoint;
			mesh.scale.setScalar(selected ? 1.35 : onKey ? 1 : 0.85);
			(mesh.material as THREE.MeshBasicMaterial).opacity = selected ? 1 : onKey ? 0.75 : 0.45;
		}
	}

	/** World position of a handle for the current pose. */
	private handlePoint(kind: HandleKind): THREE.Vector3 {
		const skin = this.skin;
		const key = this.selectedKey;
		const limb = LIMB_OF[kind];
		if (limb) {
			const group = jointGroup(skin, HANDLES.find((h) => h.kind === kind)!.joint)!;
			// Between poses the elbow or knee bend is the blended one that is on screen.
			const bend = key && Math.abs(this.playhead - key.t) < 0.005 ? key[limb.bend] ?? 0 : this.lastPose?.bends[limb.bend] ?? 0;
			return group.localToWorld(limbTip(limb.isArm, bend));
		}
		if (kind === "head") return skin.headGroup.localToWorld(HEAD_POINT.clone());
		if (kind === "torso") return skin.upperBodyGroup.localToWorld(TORSO_POINT.clone());
		return skin.contentGroup.localToWorld(BODY_POINT.clone());
	}

	// ---------------------------------------------------------------------
	// Viewport posing
	// ---------------------------------------------------------------------

	private pickHandle(e: PointerEvent): HandleKind | null {
		if (!this.renderer) return null;
		const rect = this.renderer.domElement.getBoundingClientRect();
		const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
		this.raycaster.setFromCamera(ndc, this.camera);
		const visible = [...this.handles.values()].filter((m) => m.visible);
		const kinds = this.raycaster.intersectObjects(visible, false).map((hit) => hit.object.userData.kind as HandleKind);
		if (!kinds.length) return null;
		// Overlapping handles (a hand on the face): the selected part wins, then hands and feet, then the rest.
		const selected = kinds.find((k) => HANDLES.find((h) => h.kind === k)!.joint === this.selectedJoint);
		return selected ?? [...kinds].sort((a, b) => HANDLE_PRIORITY.indexOf(a) - HANDLE_PRIORITY.indexOf(b))[0];
	}

	private rayPoint(e: PointerEvent, plane: THREE.Plane): THREE.Vector3 | null {
		if (!this.renderer) return null;
		const rect = this.renderer.domElement.getBoundingClientRect();
		const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
		this.raycaster.setFromCamera(ndc, this.camera);
		return this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
	}

	private onViewDown(e: PointerEvent) {
		const kind = this.pickHandle(e);
		const clip = this.clip;
		if (!kind || !clip) return;
		e.preventDefault();
		e.stopPropagation();
		const handle = HANDLES.find((h) => h.kind === kind)!;
		const point = this.handlePoint(kind);
		const onKey = this.selectedKey && Math.abs(this.playhead - this.selectedKey.t) < 0.005;
		if (!onKey && clip.keys.length >= EMOTE_CONFIG_LIMITS.maxKeys) {
			this.setStatus(`Máximo ${EMOTE_CONFIG_LIMITS.maxKeys} poses por emote`);
			return;
		}
		this.pushUndo();
		if (!onKey) {
			// Posing between two poses freezes what is on screen into a new pose at the red line.
			const created = this.poseAsKey(clip, this.playhead);
			clip.keys.push(created);
			this.selectedKey = created;
			this.renderTimeline();
			this.setStatus(`Pose nueva en ${created.t.toFixed(2)} s`);
		}
		if (!this.selectedKey) return;
		this.selectedJoint = handle.joint;
		const normal = this.camera.getWorldDirection(new THREE.Vector3());
		this.dragging = { kind, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point), startY: point.y, startLift: this.selectedKey.lift ?? 0 };
		this.plantRef = kind === "body" ? { R: this.handlePoint("footR"), L: this.handlePoint("footL") } : null;
		if (this.controls) this.controls.enabled = false;
		try {
			this.renderer?.domElement.setPointerCapture(e.pointerId);
		} catch {
			// Pointer already gone: the drag still ends on pointerup.
		}
		this.renderInspector();
	}

	private onViewMove(e: PointerEvent) {
		const canvas = this.renderer?.domElement;
		if (!this.dragging) {
			const hover = this.pickHandle(e);
			if (canvas) canvas.style.cursor = hover ? "grab" : "";
			this.showTip(hover, e);
			return;
		}
		this.showTip(null, e);
		const key = this.selectedKey;
		const point = this.rayPoint(e, this.dragging.plane);
		if (!key || !point) return;
		if (canvas) canvas.style.cursor = "grabbing";
		this.poseFromHandle(key, this.dragging.kind, point);
		this.refreshJointFields();
	}

	private onViewUp(e: PointerEvent) {
		if (!this.dragging) return;
		this.dragging = null;
		this.plantRef = null;
		if (this.controls) this.controls.enabled = true;
		try {
			this.renderer?.domElement.releasePointerCapture?.(e.pointerId);
		} catch {
			// Not captured: nothing to release.
		}
		this.commit();
		this.renderInspector();
	}

	/** IK / aim from a dragged handle into the selected key. */
	private poseFromHandle(key: EmoteKey, kind: HandleKind, world: THREE.Vector3) {
		const skin = this.skin;
		const limb = LIMB_OF[kind];
		if (limb) {
			const joint = HANDLES.find((h) => h.kind === kind)!.joint;
			const group = jointGroup(skin, joint)!;
			const target = group.parent!.worldToLocal(world.clone());
			const { rotation, amount } = solveLimb(group, limb.isArm, target);
			key.joints[joint] = { x: round(rotation.x, 4), y: round(rotation.y, 4), z: round(rotation.z, 4) };
			if (amount > 0.01) key[limb.bend] = round(amount, 4);
			else delete key[limb.bend];
			return;
		}
		if (kind === "head") {
			const target = skin.upperBodyGroup.worldToLocal(world.clone()).sub(skin.headGroup.position);
			const e = aimJoint(HEAD_POINT, target);
			key.joints.head = { x: round(e.x, 4), y: round(e.y, 4), z: round(e.z, 4) };
			return;
		}
		if (kind === "torso") {
			const target = skin.contentGroup.worldToLocal(world.clone()).sub(HIP);
			const twist = key.joints.torso?.y ?? 0;
			const e = aimJoint(TORSO_POINT.clone().sub(HIP), target, twist);
			key.joints.torso = { x: round(e.x, 4), y: round(e.y, 4), z: round(e.z, 4) };
			return;
		}
		if (kind === "body" && this.dragging) {
			const lift = THREE.MathUtils.clamp(this.dragging.startLift + (world.y - this.dragging.startY), EMOTE_CONFIG_LIMITS.minLift, EMOTE_CONFIG_LIMITS.maxLift);
			if (Math.abs(lift) > 1e-4) key.lift = round(lift, 4);
			else delete key.lift;
			this.keepFeet(key);
		}
	}

	/** After a height change, bend the legs so the feet stay on the spots saved in `plantRef`. */
	private keepFeet(key: EmoteKey) {
		const ref = this.plantRef;
		if (!this.plantFeet || !ref) return;
		this.poseSkin();
		this.poseFromHandle(key, "footR", ref.R);
		this.poseFromHandle(key, "footL", ref.L);
	}

	// ---------------------------------------------------------------------
	// Timeline
	// ---------------------------------------------------------------------

	private trackTime(e: PointerEvent): number {
		const clip = this.clip;
		const rect = this.trackEl.getBoundingClientRect();
		const f = THREE.MathUtils.clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
		return clip ? f * clip.duration : 0;
	}

	private onTrackDown(e: PointerEvent) {
		const clip = this.clip;
		if (!clip) return;
		const target = e.target as HTMLElement;
		const index = target.dataset.keyIndex;
		if (index !== undefined) {
			const key = this.keysOf(clip)[Number(index)];
			if (key && key === this.loopCloser(clip)) {
				this.selectKey(key);
				return;
			}
			if (key) {
				this.pushUndo();
				this.keyDrag = { key, pointerId: e.pointerId };
				this.trackEl.setPointerCapture(e.pointerId);
				this.selectKey(key);
			}
			return;
		}
		if (target.dataset.loopEnd) {
			// The ghost marker at the end of a loop stands for pose 1.
			const first = this.keysOf(clip)[0];
			if (first) this.selectKey(first);
			return;
		}
		// Empty track or ruler: drag to scrub, release near a pose to edit it.
		this.scrubbing = e.pointerId;
		try {
			(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		} catch {
			// Synthetic events have no active pointer to capture.
		}
		this.scrubTo(e);
	}

	private scrubTo(e: PointerEvent) {
		const clip = this.clip;
		if (!clip) return;
		this.setPlayhead(this.trackTime(e), true);
		const near = clip.keys.find((k) => Math.abs(k.t - this.playhead) < 0.02);
		if (near) {
			const closer = this.loopCloser(clip);
			const key = near === closer ? this.keysOf(clip)[0] : near;
			this.playhead = key.t;
			this.selectedKey = key;
			this.renderPlayhead();
		} else {
			this.selectedKey = null;
		}
		const selected = this.selectedKey;
		if (selected !== this.scrubKey) {
			this.scrubKey = selected;
			this.renderTimeline();
			this.renderInspector();
		}
	}

	private onTrackMove(e: PointerEvent) {
		if (this.scrubbing !== null && e.pointerId === this.scrubbing) {
			this.scrubTo(e);
			return;
		}
		if (!this.keyDrag || e.pointerId !== this.keyDrag.pointerId) return;
		const clip = this.clip;
		if (!clip) return;
		const t = Math.round(this.trackTime(e) / 0.05) * 0.05;
		const clash = clip.keys.some((k) => k !== this.keyDrag!.key && Math.abs(k.t - t) < 0.02);
		if (!clash) {
			this.keyDrag.key.t = round(t, 3);
			this.setPlayhead(this.keyDrag.key.t);
			this.renderTimeline();
			this.refreshKeyTimeField();
		}
	}

	private onTrackUp(e: PointerEvent) {
		if (this.scrubbing !== null && e.pointerId === this.scrubbing) {
			this.scrubbing = null;
			this.scrubKey = undefined;
			this.renderTimeline();
			this.renderInspector();
			return;
		}
		if (!this.keyDrag || e.pointerId !== this.keyDrag.pointerId) return;
		this.trackEl.releasePointerCapture(e.pointerId);
		this.keyDrag = null;
		this.commit();
		this.renderTimeline();
		this.renderInspector();
	}

	// ---------------------------------------------------------------------
	// Rendering of the panels
	// ---------------------------------------------------------------------

	private renderAll() {
		this.renderSide();
		this.renderInspector();
		this.renderTimeline();
		this.updateUndoButtons();
	}

	private renderTitle() {
		const clip = this.clip;
		this.subEl.replaceChildren();
		if (clip) this.subEl.append(emoteIconNode(clip.icon, 13), document.createTextNode(` ${clip.name}`));
		else this.subEl.textContent = "Ningún emote elegido";
	}

	// --- Left panel ------------------------------------------------------

	private renderSide() {
		const side = this.sideEl;
		side.replaceChildren();
		const tabs = el("div", "es-tabs");
		for (const [id, icon, label] of SIDE_TABS) {
			const tab = plain("", () => {
				this.sideTab = id;
				this.renderSide();
			}, `es-tab${this.sideTab === id ? " on" : ""}`);
			tab.append(icon18(icon), el("span", "", label));
			tabs.append(tab);
		}
		const content = el("div", "es-side-body");
		if (this.sideTab === "mine") content.append(this.renderMine());
		else if (this.sideTab === "wheel") content.append(this.renderWheelTab());
		else if (this.sideTab === "library") content.append(this.renderLibrary());
		else if (this.sideTab === "templates") content.append(this.renderTemplates());
		else content.append(this.renderImport());
		side.append(tabs, content);
		this.renderTitle();
	}

	private renderMine(): HTMLElement {
		const box = el("div");
		box.append(heading("Emotes de este mapa", `${this.config.clips.length}/${EMOTE_CONFIG_LIMITS.maxClips}`));
		const grid = el("div", "es-grid");
		const add = el("div", "es-tile new");
		add.title = "Empezar un emote desde cero";
		const plusIco = el("div", "es-tile-ico");
		plusIco.append(icon18("plus", 26));
		add.append(plusIco, el("div", "es-tile-name", "Nuevo emote"));
		add.onclick = () => this.createClip();
		grid.append(add);
		const wheel = this.currentWheel();
		for (const clip of this.config.clips) {
			const tile = el("div", `es-tile${clip.id === this.clipId ? " sel" : ""}`);
			tile.title = "Editar";
			tile.onclick = () => this.selectClip(clip.id);
			tile.append(
				tileIcon(clip.icon),
				el("div", "es-tile-name", clip.name),
				el("div", "es-tile-meta", `${clip.duration.toFixed(1)} s${clip.loop ? " · bucle" : ""}`),
			);
			if (wheel.includes(clip.id)) {
				const badge = el("span", "es-tile-badge", "B");
				badge.title = "Está en la rueda (tecla B)";
				tile.append(badge);
			}
			const del = plain("", () => this.deleteClip(clip.id), "es-tile-x");
			del.append(icon18("x", 13));
			del.title = "Borrar emote";
			del.addEventListener("click", (e) => e.stopPropagation());
			tile.append(del);
			grid.append(tile);
		}
		box.append(grid);
		if (!this.config.clips.length) {
			const note = el("div", "es-note", "Este mapa todavía no tiene emotes propios. Crea uno o copia una plantilla y cámbiala a tu gusto.");
			note.style.marginTop = "12px";
			const templates = ibutton("book", "Ver plantillas", () => {
				this.sideTab = "templates";
				this.renderSide();
			});
			templates.style.marginTop = "10px";
			templates.style.width = "100%";
			box.append(note, templates);
		}
		return box;
	}

	private renderWheelTab(): HTMLElement {
		const box = el("div");
		const wheel = this.currentWheel();
		const max = EMOTE_CONFIG_LIMITS.maxWheel;
		box.append(heading("Rueda del mapa", `${wheel.length}/${max}`));

		// What players see when they press B.
		const ring = el("div", "es-wheel");
		ring.append(el("div", "es-wheel-center", "B"));
		for (let i = 0; i < max; i++) {
			const clip = wheel[i] ? this.clipById(wheel[i]) : undefined;
			const angle = (-90 + (i * 360) / max) * (Math.PI / 180);
			const slot = el("div", `es-wheel-slot${clip ? "" : " empty"}`);
			if (clip) slot.append(emoteIconNode(clip.icon, 20));
			slot.style.left = `${112 + 84 * Math.cos(angle)}px`;
			slot.style.top = `${112 + 84 * Math.sin(angle)}px`;
			if (clip) {
				slot.title = clip.name;
				slot.append(el("small", "", String((i + 1) % 10)));
			}
			ring.append(slot);
		}
		box.append(ring, el("div", "es-note", "Los jugadores la abren con la tecla B y eligen con el ratón o con los números."));

		const list = el("div", "es-list");
		list.style.marginTop = "12px";
		wheel.forEach((id, i) => {
			const clip = this.clipById(id);
			if (!clip) return;
			const row = el("div", "es-row");
			const up = plain("", () => this.setWheel(swap(wheel, i, i - 1)), "es-mini");
			const down = plain("", () => this.setWheel(swap(wheel, i, i + 1)), "es-mini");
			const remove = plain("", () => this.setWheel(wheel.filter((w) => w !== id)), "es-mini x");
			up.append(icon18("chevron-up", 14));
			down.append(icon18("chevron-down", 14));
			remove.append(icon18("x", 13));
			up.title = "Subir";
			down.title = "Bajar";
			remove.title = "Quitar de la rueda";
			up.disabled = i === 0;
			down.disabled = i === wheel.length - 1;
			row.append(el("span", "es-num", String((i + 1) % 10)), icoBox(clip.icon, 18), el("span", "es-name", clip.name), up, down, remove);
			list.append(row);
		});
		box.append(list);

		const add = document.createElement("select");
		add.style.width = "100%";
		add.style.marginTop = "8px";
		add.append(new Option(wheel.length >= max ? "La rueda está llena" : "Añadir a la rueda…", ""));
		for (const clip of [...EMOTE_LIBRARY, ...this.config.clips]) {
			if (!wheel.includes(clip.id)) add.append(new Option(emoteIconId(clip.icon) ? clip.name : `${clip.icon} ${clip.name}`, clip.id));
		}
		add.disabled = wheel.length >= max;
		add.onchange = () => {
			if (add.value) this.setWheel([...wheel, add.value]);
		};
		box.append(add);
		return box;
	}

	private renderTemplates(): HTMLElement {
		const box = el("div");
		box.append(heading("Plantillas", `${EMOTE_LIBRARY.length}`));
		const note = el("div", "es-note", "Elige una y se crea una copia tuya en este mapa, lista para cambiarla.");
		note.style.marginBottom = "10px";
		box.append(note);
		const grid = el("div", "es-grid");
		for (const clip of EMOTE_LIBRARY) {
			const tile = el("div", "es-tile");
			tile.title = "Crear una copia editable";
			tile.onclick = () => this.createClip(clip);
			tile.append(
				tileIcon(clip.icon),
				el("div", "es-tile-name", clip.name),
				el("div", "es-tile-meta", `${clip.duration.toFixed(1)} s · ${clip.keys.length} poses`),
				el("div", "es-tile-hover", "Copiar"),
			);
			grid.append(tile);
		}
		box.append(grid);
		return box;
	}

	// --- Right panel -----------------------------------------------------

	private renderInspector() {
		const box = this.inspectorEl;
		box.replaceChildren();
		this.applyPresentation(this.clip?.presentation);
		this.renderLegend();
		this.updateBadge();
		const clip = this.clip;
		if (!clip) {
			const empty = el("div", "es-card es-empty-card");
			const actions = el("div", "es-empty-actions");
			actions.append(
				ibutton("plus", "Nuevo emote", () => this.createClip(), "primary"),
				ibutton("book", "Ver plantillas", () => {
					this.sideTab = "templates";
					this.renderSide();
				}),
			);
			const big = el("div", "big");
			big.append(icon18("sparkles", 40));
			empty.append(big, el("div", "es-empty-title", "Empieza un emote"), el("div", "es-note", "Elige uno de la lista, crea uno desde cero o copia una plantilla."), actions);
			box.append(empty);
			return;
		}

		// --- Emote: icon, name, timing, loop
		const emote = el("div", "es-card");
		const emoteChip = el("span", "es-chip on", `${clip.duration.toFixed(2)} s${clip.loop ? " · bucle" : ""}`);
		const emoteBody = this.foldable(emote, "emote", "Emote", emoteChip);
		const ident = el("div", "es-ident");
		const emojiBtn = plain("", () => {
			this.emojiOpen = !this.emojiOpen;
			this.renderInspector();
		}, "es-emoji-btn");
		emojiBtn.title = "Cambiar el icono";
		emojiBtn.append(emoteIconNode(clip.icon, 26));
		const name = document.createElement("input");
		name.type = "text";
		name.className = "es-name-input";
		name.value = clip.name;
		name.maxLength = EMOTE_CONFIG_LIMITS.maxName * 2;
		name.placeholder = "Nombre del emote";
		// Only the side list and the title change: re-rendering the inspector here would drop the focus on Tab.
		name.addEventListener("change", () => {
			this.editClip((c) => (c.name = name.value.trim() || "Emote"));
			this.renderSide();
		});
		ident.append(emojiBtn, name);
		emoteBody.append(ident);
		if (this.emojiOpen) emoteBody.append(this.renderEmojiPicker(clip));
		emoteBody.append(
			rangeField("Duración", clip.duration, EMOTE_CONFIG_LIMITS.minDuration, EMOTE_CONFIG_LIMITS.maxDuration, 0.05, (v) => `${v.toFixed(2)} s`, (v) =>
				this.editClip((c) => {
					// A pose sitting at the end (the usual "back to rest", or the loop closer) follows the end.
					const atEnd = c.keys.filter((k) => k.t >= c.duration - 0.005);
					c.duration = v;
					for (const k of c.keys) k.t = Math.min(k.t, v);
					for (const k of atEnd) k.t = v;
				}),
			),
			rangeField("Velocidad", clip.speed ?? 1, 0.25, 3, 0.05, (v) => `×${v.toFixed(2)}`, (v) => this.editClip((c) => (v === 1 ? delete c.speed : (c.speed = v)))),
			switchRow("En bucle", "Se repite y el final vuelve solo a la pose 1", clip.loop, (v) => {
				this.editClip((c) => (c.loop = v), true);
				if (v) this.setStatus("En bucle: el final vuelve solo a la pose 1");
			}),
		);
		const keep = ibutton("briefcase", "Guardar en mi biblioteca", () => void this.saveToLibrary(), "ghost");
		keep.title = "Guarda una copia en tu cuenta para usarla en cualquiera de tus mapas";
		keep.style.width = "100%";
		keep.style.marginTop = "10px";
		emoteBody.append(keep);
		box.append(emote, this.renderCameraCard(clip), this.renderPresentationCard(clip));

		// --- Motion style, with its curve, and the knobs of the styles in use
		const motion = el("div", "es-card");
		const styleChip = el("span", "es-chip on");
		styleChip.style.setProperty("--c", STYLE_COLORS[clip.style]);
		const styleDot = el("span", "es-dot");
		styleDot.style.setProperty("--c", STYLE_COLORS[clip.style]);
		styleChip.append(styleDot, document.createTextNode(EMOTE_STYLES.find((s) => s.id === clip.style)?.label ?? ""));
		const motionBody = this.foldable(motion, "style", "Estilo de movimiento", styleChip);
		const styles = el("div", "es-styles");
		for (const style of EMOTE_STYLES) {
			const card = plain("", () => this.editClip((c) => (c.style = style.id), true), `es-style${clip.style === style.id ? " on" : ""}`);
			card.style.setProperty("--c", STYLE_COLORS[style.id]);
			card.title = STYLE_INFO[style.id];
			card.append(curveSvg(style.id, clip.styleParams), el("span", "", style.label));
			styles.append(card);
		}
		motionBody.append(styles, el("div", "es-style-desc", STYLE_INFO[clip.style]));
		const params = resolveStyleParams(clip.styleParams);
		const usedStyles = new Set<EmoteStyle>([clip.style, ...clip.keys.map((k) => k.style).filter((s): s is EmoteStyle => !!s)]);
		for (const [param, range] of Object.entries(STYLE_PARAM_RANGES) as [keyof EmoteStyleParams, (typeof STYLE_PARAM_RANGES)[keyof EmoteStyleParams]][]) {
			if (!usedStyles.has(range.style)) continue;
			const field = rangeField(range.label, params[param], range.min, range.max, range.step, (v) => (range.step >= 1 ? String(v) : v.toFixed(2)), (v) => {
				this.editClip((c) => {
					c.styleParams = { ...(c.styleParams || {}), [param]: v };
				});
				this.refreshStyleCurves();
			});
			const dot = el("span", "es-dot");
			dot.style.setProperty("--c", STYLE_COLORS[range.style]);
			field.querySelector("label")?.prepend(dot);
			motionBody.append(field);
		}
		box.append(motion);

		// --- Selected pose
		const key = this.selectedKey;
		const pose = el("div", "es-card");
		const keys = this.keysOf(clip);
		const count = this.poseCount(clip);
		if (!key) {
			pose.append(heading("Entre dos poses"), el("div", "es-note", "Lo que ves es la mezcla de las poses de al lado. Arrastra un punto del muñeco para crear una pose aquí, o haz clic en un rombo para editar esa pose."));
			const add = ibutton("plus", "Añadir pose aquí", () => this.addKeyAtPlayhead(), "primary");
			add.style.marginTop = "10px";
			add.style.width = "100%";
			pose.append(add);
			box.append(pose, this.renderShortcuts());
			return;
		}
		const pill = el("span", "es-pill", `${key.t.toFixed(2)} s`);
		pill.dataset.role = "key-pill";
		pose.append(heading(`Pose ${keys.indexOf(key) + 1} de ${count}`, pill));
		const timeField = rangeField("Momento", key.t, 0, clip.duration, 0.01, (v) => `${v.toFixed(2)} s`, (v) => {
			if (clip.keys.some((k) => k !== key && Math.abs(k.t - v) < 0.02)) return;
			this.editKey((k) => (k.t = round(v, 3)));
			this.setPlayhead(key.t);
			this.renderTimeline();
			pill.textContent = `${key.t.toFixed(2)} s`;
		});
		timeField.dataset.role = "key-time";
		pose.append(timeField, el("div", "es-label", "Cómo va hacia la siguiente pose"));
		const chips = el("div", "es-chips");
		const addChip = (id: EmoteStyle | "", label: string) => {
			const chip = plain("", () => this.editKey((k) => (id ? (k.style = id) : delete k.style), true), `es-chip${(key.style || "") === id ? " on" : ""}`);
			if (id) {
				chip.style.setProperty("--c", STYLE_COLORS[id]);
				const dot = el("span", "es-dot");
				dot.style.setProperty("--c", STYLE_COLORS[id]);
				chip.append(dot);
			}
			chip.append(document.createTextNode(label));
			chips.append(chip);
		};
		addChip("", "Como el emote");
		for (const style of EMOTE_STYLES) addChip(style.id, style.label);
		pose.append(chips);

		const joint = this.selectedJoint;
		const map = el("div", "es-bodymap");
		const info = el("div", "es-part-info");
		info.style.setProperty("--c", JOINT_COLORS[joint]);
		info.append(el("b", "", EMOTE_JOINT_LABELS[joint]), el("span", "", JOINT_HELP[joint]));
		map.append(this.bodyMapSvg(), info);
		pose.append(map);

		const fine = el("div", "es-fold");
		const fineBody = this.foldable(fine, "fine", "Ajuste fino con números", null, "es-fold-h");
		const jointBox = el("div");
		jointBox.dataset.role = "joint-fields";
		this.fillJointFields(jointBox, key, joint);
		fineBody.append(jointBox);
		pose.append(fine);

		const actions = el("div", "es-actions");
		const action = (icon: StudioIconName, label: string, title: string, run: () => void, extra = "") => {
			const b = button("", run, extra);
			b.title = title;
			b.append(icon18(icon, 16), el("span", "", label));
			actions.append(b);
		};
		action("flip", "Espejo", "Cambiar izquierda por derecha", () => this.mirrorSelected());
		action("copy", "Copiar", "Copiar esta pose", () => this.copyPose());
		action("clipboard", "Pegar", "Pegar la pose copiada aquí", () => this.pastePose());
		action("rotate-ccw", "Reiniciar", `Reiniciar ${EMOTE_JOINT_LABELS[joint].toLowerCase()}`, () => this.resetJoint(joint));
		action("user", "Neutra", "Volver toda la pose a la posición de reposo", () => this.resetPose(), "danger");
		pose.append(actions);
		box.append(pose, this.renderShortcuts());
	}

	/** Card section whose header folds it; returns the element its content goes into. */
	private foldable(card: HTMLElement, id: string, title: string, summary: HTMLElement | null, headClass = "es-h"): HTMLDivElement {
		const open = !this.collapsed.has(id);
		const head = el("button", `${headClass} es-fold-toggle`);
		head.type = "button";
		head.title = open ? "Ocultar" : "Mostrar";
		head.append(el("span", "", title));
		const right = el("span", "es-fold-right");
		if (summary && !open) right.append(summary);
		right.append(icon18(open ? "chevron-up" : "chevron-down", 15));
		head.append(right);
		head.addEventListener("click", () => {
			if (open) this.collapsed.add(id);
			else this.collapsed.delete(id);
			writeCollapsed([...this.collapsed]);
			const scroll = this.inspectorEl.scrollTop;
			this.renderInspector();
			this.inspectorEl.scrollTop = scroll;
		});
		const body = el("div", "es-fold-body");
		if (!open) body.style.display = "none";
		card.append(head, body);
		return body;
	}

	// ---------------------------------------------------------------------
	// Cinematic camera (optional): shots captured from the free camera, replayed by whoever plays the emote
	// ---------------------------------------------------------------------

	/** The free camera's view as a shot, in character space (character heights). */
	private currentShot(t: number): EmoteCameraKey {
		const h = this.studioHeight;
		const p = this.camera.position;
		const target = this.controls?.target ?? STUDIO_TARGET;
		const r = (v: number) => round(v / h, 3);
		return { t: round(t, 3), pos: [r(p.x), r(p.y), r(p.z)], target: [r(target.x), r(target.y), r(target.z)], fov: round(this.camera.fov, 1) };
	}

	/** Captures the free camera at the playhead: a new shot, or the one already at this moment. */
	private captureShot() {
		const clip = this.clip;
		if (!clip) return;
		const t = this.playhead;
		const keys = clip.camera?.keys ?? [];
		const existing = keys.find((k) => Math.abs(k.t - t) < 0.03);
		if (!existing && keys.length >= EMOTE_CAMERA_LIMITS.maxKeys) {
			this.setStatus(`Máximo ${EMOTE_CAMERA_LIMITS.maxKeys} tomas por emote`);
			return;
		}
		const shot = this.currentShot(existing?.t ?? t);
		this.lastEditTarget = null;
		this.editClip((c) => {
			c.camera ??= { keys: [] };
			const same = c.camera.keys.find((k) => Math.abs(k.t - shot.t) < 0.03);
			if (same) Object.assign(same, { pos: shot.pos, target: shot.target, fov: shot.fov });
			else c.camera.keys.push(shot);
			c.camera.keys.sort((a, b) => a.t - b.t);
			this.selectedCamKey = same ?? shot;
		}, true);
		this.setStatus(existing ? `Toma de ${shot.t.toFixed(2)} s actualizada` : `Toma capturada en ${shot.t.toFixed(2)} s`);
	}

	/** Moves the free camera to frame the character with a shot, keeping the angle it looks from. */
	private frameShot(shot: CameraShot) {
		if (!this.skin?.model || !this.controls) return;
		this.cameraView = false;
		const box = new THREE.Box3().setFromObject(this.skin.model);
		const direction = this.controls.target.clone().sub(this.camera.position);
		const framing = frameSubjects([box], { shot, fov: this.camera.fov, aspect: this.camera.aspect, direction, margin: 0.1, minDistance: 0.6 });
		if (!framing) return;
		this.camTween = null;
		this.camera.position.copy(framing.position);
		this.controls.target.copy(framing.target);
		this.controls.update();
		this.renderInspector();
	}

	/** Buttons and lists are one undo step each; sliders (rerender = false) group a drag into one step. */
	private editCamera(change: (camera: NonNullable<EmoteClip["camera"]>) => void, rerender = true) {
		if (rerender) this.lastEditTarget = null;
		this.editClip((c) => {
			if (!c.camera) return;
			change(c.camera);
			if (!c.camera.keys.length) delete c.camera;
		}, rerender);
		if (!this.clip?.camera) {
			this.cameraView = false;
			this.selectedCamKey = null;
		}
	}

	private renderCameraCard(clip: EmoteClip): HTMLElement {
		const card = el("div", "es-card");
		const cam = clip.camera;
		const chip = el("span", `es-chip${cam ? " on" : ""}`, cam ? `${cam.keys.length} toma${cam.keys.length === 1 ? "" : "s"}` : "Sin cámara");
		const body = this.foldable(card, "camera", "Cámara cinematográfica", chip);
		if (!cam) {
			body.append(el("div", "es-note", "Opcional. Mueve la vista con el ratón, colócala donde quieras y captura la toma. Solo la ve quien hace el emote."));
		}
		const frame = el("div", "es-chips");
		frame.append(el("span", "es-label", "Encuadrar:"));
		for (const [id, label] of [["full", "Cuerpo"], ["torso", "Medio"], ["close", "Primer plano"]] as [CameraShot, string][]) {
			const b = plain(label, () => this.frameShot(id), "es-chip");
			b.title = `Mover la cámara libre para un plano de ${label.toLowerCase()}`;
			frame.append(b);
		}
		body.append(frame);
		const capture = ibutton("crosshair", cam ? "Capturar toma aquí" : "Añadir cámara: capturar esta toma", () => this.captureShot(), "primary");
		capture.style.width = "100%";
		capture.style.marginTop = "8px";
		capture.title = "Guarda la vista actual en el momento del cabezal";
		body.append(capture);
		if (!cam) return card;

		body.append(switchRow("Ver por la cámara", "Apágalo (o arrastra la vista) para mover la cámara libre", this.cameraView, (v) => {
			this.cameraView = v;
			this.renderInspector();
		}));
		cam.keys.forEach((key, i) => {
			const row = el("div", `es-camrow${key === this.selectedCamKey ? " sel" : ""}`);
			const go = plain(`Toma ${i + 1}`, () => {
				this.selectedCamKey = key;
				this.cameraView = true;
				this.setPlayhead(key.t, true);
				this.renderInspector();
				this.renderTimeline();
			}, "es-chip");
			go.title = "Ir a esta toma";
			const label = el("b", "", `${key.t.toFixed(2)} s`);
			const ease = document.createElement("select");
			ease.title = i === 0 ? "La primera toma se ve desde el principio" : "Cómo llega la cámara a esta toma";
			ease.disabled = i === 0;
			for (const e of EMOTE_CAMERA_EASES) ease.append(new Option(e.label, e.id, false, (key.ease ?? "smooth") === e.id));
			ease.addEventListener("change", () => this.editCamera(() => {
				const v = ease.value as NonNullable<EmoteCameraKey["ease"]>;
				if (v === "smooth") delete key.ease;
				else key.ease = v;
				if (v === "custom") key.curve ??= [0.2, 0, 0.1, 1];
				else delete key.curve;
			}));
			const del = plain("", () => this.editCamera((c) => {
				c.keys = c.keys.filter((k) => k !== key);
				if (this.selectedCamKey === key) this.selectedCamKey = null;
			}), "es-chip");
			del.title = "Borrar esta toma";
			del.append(icon18("trash", 13));
			row.append(go, label, ease, del);
			body.append(row);
			if (key === this.selectedCamKey) {
				body.append(rangeField("Zoom (FOV)", key.fov, EMOTE_CAMERA_LIMITS.minFov, EMOTE_CAMERA_LIMITS.maxFov, 1, (v) => `${v}°`, (v) => this.editCamera(() => (key.fov = v), false)));
				if (key.ease === "custom" && key.curve) {
					const curve = key.curve;
					const names = ["Salida (tiempo)", "Salida (avance)", "Llegada (tiempo)", "Llegada (avance)"];
					curve.forEach((value, n) => body.append(rangeField(names[n], value, n % 2 ? -1 : 0, n % 2 ? 2 : 1, 0.01, (v) => v.toFixed(2), (v) => this.editCamera(() => (curve[n] = v), false))));
				}
			}
		});
		const anchor = el("div", "es-chips");
		anchor.style.marginTop = "8px";
		for (const [id, label, title] of [["follow", "Sigue al personaje", "La cámara se mueve con el personaje"], ["start", "Fija", "La cámara se queda donde empezó el emote"]] as const) {
			const b = plain(label, () => this.editCamera((c) => (id === "start" ? (c.anchor = "start") : delete c.anchor)), `es-chip${(cam.anchor ?? "follow") === id ? " on" : ""}`);
			b.title = title;
			anchor.append(b);
		}
		body.append(anchor);
		body.append(rangeField("Órbita", cam.orbit ?? 0, -EMOTE_CAMERA_LIMITS.maxOrbit, EMOTE_CAMERA_LIMITS.maxOrbit, 1, (v) => (v ? `${v}°/s` : "No"), (v) => this.editCamera((c) => (v ? (c.orbit = v) : delete c.orbit), false)));
		const remove = ibutton("trash", "Quitar la cámara", () => this.editCamera((c) => (c.keys = [])), "ghost");
		remove.style.width = "100%";
		remove.style.marginTop = "8px";
		body.append(remove);
		return card;
	}

	private applyPresentation(presentation: EmoteClip["presentation"]) {
		for (const light of this.presentationLights) this.scene.remove(light);
		this.presentationLights = [];
		if (presentation?.light) {
			for (const light of this.defaultStudioLights) this.scene.remove(light);
			const look = CHARACTER_LIGHT_LOOKS[presentation.light];
			const scale = presentation.intensity ?? 1;
			const key = new THREE.DirectionalLight(look.key, look.k * scale); key.position.set(2, 4, 3);
			const fill = new THREE.DirectionalLight(look.fill, look.f * scale); fill.position.set(-2, 1.5, 2);
			const rim = new THREE.DirectionalLight(look.rim, look.r * scale); rim.position.set(-2.5, 2.2, -3);
			const ambient = new THREE.AmbientLight(look.fill, look.ambient * scale);
			this.presentationLights = [key, fill, rim, ambient];
			this.scene.add(...this.presentationLights);
		} else {
			for (const light of this.defaultStudioLights) if (light.parent !== this.scene) this.scene.add(light);
		}
		this.presentationTexture?.dispose();
		this.presentationTexture = null;
		const bg = presentation?.background;
		if (!bg || bg.kind === "none") { this.scene.background = null; return; }
		if (bg.kind === "color" && bg.colors?.[0]) { this.scene.background = new THREE.Color(bg.colors[0]); return; }
		if (bg.kind === "gradient" && bg.colors?.length) {
			const canvas = document.createElement("canvas"); canvas.width = 2; canvas.height = 256;
			const ctx = canvas.getContext("2d");
			if (ctx) { const g = ctx.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, bg.colors[0]); g.addColorStop(1, bg.colors[1] ?? bg.colors[0]); ctx.fillStyle = g; ctx.fillRect(0, 0, 2, 256); this.presentationTexture = new THREE.CanvasTexture(canvas); this.presentationTexture.colorSpace = THREE.SRGBColorSpace; this.scene.background = this.presentationTexture; }
		}
	}

	private renderPresentationCard(clip: EmoteClip): HTMLElement {
		const card = el("div", "es-card");
		const p = clip.presentation;
		const summary = el("span", `es-chip${p ? " on" : ""}`, p?.light ?? p?.background?.kind ?? "Sin cambios");
		const body = this.foldable(card, "presentation", "Presentación", summary);
		body.append(el("div", "es-note", "Solo afecta esta vista del Studio y sus capturas o vídeos."));
		const light = document.createElement("select"); light.append(new Option("Sin cambio", ""));
		const lightNames: Record<CharacterLightLook, string> = { studio: "Estudio", neon: "Neón", sunset: "Atardecer", drama: "Drama", hero: "Héroe" };
		for (const id of CHARACTER_LIGHT_LOOK_IDS) light.append(new Option(lightNames[id], id, false, p?.light === id));
		light.value = p?.light ?? "";
		light.addEventListener("change", () => this.editClip((c) => { c.presentation ??= {}; if (light.value) c.presentation.light = light.value as CharacterLightLook; else delete c.presentation.light; if (!Object.keys(c.presentation).length) delete c.presentation; }, true, "light"));
		body.append(fieldRow("Luz", light));
		body.append(rangeField("Intensidad", p?.intensity ?? 1, 0, 2, 0.05, (v) => v.toFixed(2), (v) => this.editClip((c) => { c.presentation ??= {}; c.presentation.intensity = v; }, false, "intensity")));
		const kind = document.createElement("select");
		for (const [id, label] of [["none", "Ninguno"], ["color", "Color"], ["gradient", "Degradado"]]) kind.append(new Option(label, id, false, (p?.background?.kind ?? "none") === id));
		kind.value = p?.background?.kind ?? "none";
		kind.addEventListener("change", () => this.editClip((c) => { c.presentation ??= {}; if (kind.value === "none") delete c.presentation.background; else c.presentation.background = { kind: kind.value as "color" | "gradient", colors: p?.background?.colors?.length ? p.background.colors : ["#18243a", "#080b12"] }; if (!Object.keys(c.presentation).length) delete c.presentation; }, true, "background"));
		body.append(fieldRow("Fondo", kind));
		const colorCount = p?.background?.kind === "gradient" ? 2 : 1;
		for (let i = 0; i < colorCount; i++) { const input = document.createElement("input"); input.type = "color"; input.value = p?.background?.colors?.[i] ?? (i ? "#080b12" : "#18243a"); input.title = `Color ${i + 1}`; input.addEventListener("input", () => this.editClip((c) => { c.presentation ??= {}; c.presentation.background ??= { kind: kind.value as "color" | "gradient", colors: [] }; c.presentation.background.colors ??= []; c.presentation.background.colors[i] = input.value; }, false, `backgroundColor${i}`)); body.append(fieldRow(`Color ${i + 1}`, input)); }
		return card;
	}

	private renderShortcuts(): HTMLElement {
		const keys = el("div", "es-keys");
		const item = (label: string, ...caps: string[]) => {
			const span = el("span");
			for (const cap of caps) span.append(el("kbd", "", cap));
			span.append(document.createTextNode(label));
			keys.append(span);
		};
		item("reproducir", "Espacio");
		item("pose anterior / siguiente", "←", "→");
		item("deshacer", "Ctrl Z");
		item("borrar pose", "Supr");
		item("duplicar pose", "Ctrl D");
		item("cerrar", "Esc");
		return keys;
	}

	private renderEmojiPicker(clip: EmoteClip): HTMLElement {
		const pop = el("div", "es-emoji-pop");
		const label = (text: string) => {
			const l = el("div", "es-pop-label", text);
			pop.append(l);
		};
		label("Íconos");
		for (const id of EMOTE_ICON_IDS) {
			const value = `i:${id}`;
			const b = plain("", () => {
				this.emojiOpen = false;
				this.editClip((c) => (c.icon = value), true);
			}, `ico${value === clip.icon ? " on" : ""}`);
			b.title = EMOTE_ICON_LABELS[id];
			b.append(emoteIconNode(value, 20));
			pop.append(b);
		}
		label("Emojis");
		for (const emoji of EMOJI_CHOICES) {
			pop.append(
				plain(emoji, () => {
					this.emojiOpen = false;
					this.editClip((c) => (c.icon = emoji), true);
				}, emoji === clip.icon ? "on" : ""),
			);
		}
		const other = document.createElement("input");
		other.type = "text";
		other.placeholder = "Otro: escribe o pega un emoji";
		other.maxLength = EMOTE_CONFIG_LIMITS.maxIcon * 2;
		other.addEventListener("change", () => {
			const value = other.value.trim();
			if (!value) return;
			this.emojiOpen = false;
			this.editClip((c) => (c.icon = value), true);
		});
		pop.append(other);
		return pop;
	}

	/** Clickable figure: picks which part the sliders edit (same colors as the viewport handles). */
	private bodyMapSvg(): SVGSVGElement {
		const svg = svgEl("svg", { viewBox: "0 0 96 140" }) as SVGSVGElement;
		for (const part of BODY_MAP) {
			const shape = part.rect
				? svgEl("rect", { x: part.rect[0], y: part.rect[1], width: part.rect[2], height: part.rect[3], rx: 4 })
				: svgEl("ellipse", { cx: part.ellipse![0], cy: part.ellipse![1], rx: part.ellipse![2], ry: part.ellipse![3] });
			shape.classList.add("part");
			if (part.joint === this.selectedJoint) shape.classList.add("on");
			shape.style.setProperty("--c", JOINT_COLORS[part.joint]);
			shape.dataset.joint = part.joint;
			const title = svgEl("title", {});
			title.textContent = EMOTE_JOINT_LABELS[part.joint];
			shape.append(title);
			shape.addEventListener("click", () => {
				this.selectedJoint = part.joint;
				this.renderInspector();
			});
			svg.append(shape);
		}
		return svg;
	}

	private fillJointFields(container: HTMLElement, key: EmoteKey, joint: EmoteJoint) {
		container.replaceChildren();
		if (joint === "body") {
			container.append(
				rangeField("Altura", key.lift ?? 0, EMOTE_CONFIG_LIMITS.minLift, EMOTE_CONFIG_LIMITS.maxLift, 0.01, (v) => v.toFixed(2), (v) => {
					// The feet are measured once per slider gesture, before the first change.
					if (this.plantFeet && !this.plantRef) {
						this.poseSkin();
						this.plantRef = { R: this.handlePoint("footR"), L: this.handlePoint("footL") };
						const clear = () => (this.plantRef = null);
						window.addEventListener("pointerup", clear, { once: true, capture: true });
						window.addEventListener("keyup", clear, { once: true, capture: true });
					}
					this.editKey((k) => {
						if (Math.abs(v) < 1e-4) delete k.lift;
						else k.lift = round(v, 4);
						this.keepFeet(k);
					});
				}),
			);
		}
		const labels: Record<Axis, string> =
			joint === "body"
				? { x: "Inclinar adelante", y: "Girar todo", z: "Inclinar al lado" }
				: joint === "head"
					? { x: "Arriba / abajo", y: "Girar", z: "Ladear" }
					: { x: "Adelante / atrás", y: "Girar", z: "Al lado" };
		const limit = joint === "body" ? 180 : 225;
		for (const axis of AXES) {
			const value = (key.joints[joint]?.[axis] ?? 0) * DEG;
			container.append(
				rangeField(labels[axis], value, -limit, limit, 1, (v) => `${Math.round(v)}°`, (v) =>
					this.editKey((k) => {
						const rot = { ...(k.joints[joint] || {}) };
						if (Math.abs(v) < 0.5) delete rot[axis];
						else rot[axis] = round(v / DEG, 4);
						if (Object.keys(rot).length) k.joints[joint] = rot;
						else delete k.joints[joint];
					}),
				),
			);
		}
		const bend = BEND_OF_JOINT[joint];
		if (bend) {
			const label = bend.startsWith("elbow") ? "Codo" : "Rodilla";
			container.append(
				rangeField(label, (key[bend] ?? 0) * DEG, 0, EMOTE_CONFIG_LIMITS.maxBend * DEG, 1, (v) => `${Math.round(v)}°`, (v) =>
					this.editKey((k) => (v < 0.5 ? delete k[bend] : (k[bend] = round(v / DEG, 4)))),
				),
			);
		}
		if (joint === "body") {
			container.append(
				switchRow("Pies fijos", "Al subir o bajar se doblan las rodillas", this.plantFeet, (v) => {
					this.plantFeet = v;
				}),
			);
		}
	}

	/** Live update of the slider values while a handle is dragged. */
	private refreshJointFields() {
		const box = this.inspectorEl.querySelector<HTMLElement>('[data-role="joint-fields"]');
		if (box && this.selectedKey) this.fillJointFields(box, this.selectedKey, this.selectedJoint);
	}

	private refreshKeyTimeField() {
		const key = this.selectedKey;
		if (!key) return;
		const field = this.inspectorEl.querySelector<HTMLElement>('[data-role="key-time"]');
		const input = field?.querySelector("input");
		const out = field?.querySelector("output");
		if (input) {
			input.value = String(key.t);
			setFill(input);
		}
		if (out) out.textContent = `${key.t.toFixed(2)} s`;
		const pill = this.inspectorEl.querySelector<HTMLElement>('[data-role="key-pill"]');
		if (pill) pill.textContent = `${key.t.toFixed(2)} s`;
	}

	/** The style cards redraw their curve while a style knob is dragged. */
	private refreshStyleCurves() {
		const clip = this.clip;
		if (!clip) return;
		this.inspectorEl.querySelectorAll<HTMLElement>(".es-style").forEach((card, i) => {
			const style = EMOTE_STYLES[i];
			const old = card.querySelector("svg");
			if (style && old) old.replaceWith(curveSvg(style.id, clip.styleParams));
		});
	}

	/** Poses the user edits: the closing pose of a loop is a copy of pose 1 and does not count. */
	private poseCount(clip: EmoteClip): number {
		return clip.keys.length - (this.loopCloser(clip) ? 1 : 0);
	}

	// --- Viewport overlays -----------------------------------------------

	private renderLegend() {
		const box = this.legendEl;
		box.replaceChildren();
		for (const item of LEGEND) {
			const on = item.joints.includes(this.selectedJoint);
			const b = plain("", () => {
				// Manos and Pies switch between right and left on each click.
				const i = item.joints.indexOf(this.selectedJoint);
				this.selectedJoint = item.joints[(i + 1) % item.joints.length];
				this.renderInspector();
			}, on ? "on" : "");
			b.style.setProperty("--c", item.color);
			b.title = item.joints.length > 1 ? `${item.label}: cambia entre derecha e izquierda` : item.label;
			const dot = el("i");
			dot.style.background = item.color;
			b.append(dot, document.createTextNode(on && item.joints.length > 1 ? EMOTE_JOINT_LABELS[this.selectedJoint] : item.label));
			box.append(b);
		}
	}

	private updateBadge() {
		const badge = this.badgeEl;
		const clip = this.clip;
		if (!clip) {
			badge.style.display = "none";
			return;
		}
		badge.style.display = "";
		const key = this.selectedKey;
		let text = "Entre dos poses · arrastra un punto para crear una aquí";
		let kind = "";
		if (this.playing) {
			text = "Reproduciendo";
			kind = " play";
		} else if (key && Math.abs(this.playhead - key.t) < 0.005) {
			text = `Editando la pose ${this.keysOf(clip).indexOf(key) + 1} de ${this.poseCount(clip)}`;
			kind = " edit";
		}
		const className = `es-badge es-glass${kind}`;
		if (badge.className !== className) badge.className = className;
		if (badge.textContent !== text) badge.textContent = text;
	}

	private showTip(kind: HandleKind | null, e: PointerEvent) {
		if (!kind) {
			this.tipEl.style.display = "none";
			return;
		}
		const rect = this.viewEl.getBoundingClientRect();
		this.tipEl.textContent = HANDLES.find((h) => h.kind === kind)!.label;
		this.tipEl.style.left = `${e.clientX - rect.left}px`;
		this.tipEl.style.top = `${e.clientY - rect.top}px`;
		this.tipEl.style.display = "block";
	}

	// --- Timeline --------------------------------------------------------

	private renderTimeline() {
		const track = this.trackEl;
		track.replaceChildren();
		this.rulerEl.replaceChildren();
		const clip = this.clip;
		this.loopBtn.classList.toggle("on", !!clip?.loop);
		if (!clip) {
			this.timeEl.textContent = "—";
			return;
		}
		const d = clip.duration;
		const pct = (t: number) => `${(t / d) * 100}%`;

		// Ruler and grid
		const step = d <= 1.5 ? 0.25 : d <= 4 ? 0.5 : 1;
		for (let i = 0; i * step <= d + 1e-6; i++) {
			const t = i * step;
			const label = el("span", "", Number.isInteger(t) ? `${t}s` : String(round(t, 2)));
			label.style.left = pct(t);
			this.rulerEl.append(label);
			if (i > 0 && t < d - 1e-6) {
				const line = el("div", "es-gridline");
				line.style.left = pct(t);
				track.append(line);
			}
		}

		// Segments, colored by the style that drives each one
		const keys = this.keysOf(clip);
		const closer = this.loopCloser(clip);
		const styleOf = (key: EmoteKey) => key.style || clip.style;
		for (let i = 0; i < keys.length - 1; i++) {
			const a = keys[i];
			const b = keys[i + 1];
			const bar = el("div", "es-seg-bar");
			bar.style.left = pct(a.t);
			bar.style.width = `${((b.t - a.t) / d) * 100}%`;
			bar.style.setProperty("--c", STYLE_COLORS[styleOf(a)]);
			track.append(bar);
		}
		const last = keys[keys.length - 1];
		if (clip.loop && keys.length > 1 && !closer && last.t < d - 0.005) {
			// The loop blends back to pose 1 after the last pose.
			const bar = el("div", "es-seg-bar loop");
			bar.style.left = pct(last.t);
			bar.style.width = `${((d - last.t) / d) * 100}%`;
			bar.style.setProperty("--c", STYLE_COLORS[styleOf(last)]);
			const ghost = el("div", "es-key ghost");
			ghost.style.left = "100%";
			ghost.title = "El bucle vuelve a la pose 1";
			ghost.dataset.loopEnd = "1";
			const n = el("div", "es-key-n", "↺1");
			n.style.left = "100%";
			track.append(bar, ghost, n);
		}

		keys.forEach((key, i) => {
			const isCloser = key === closer;
			const selected = key === this.selectedKey;
			const diamond = el("div", `es-key${selected ? " sel" : ""}${isCloser ? " ghost" : ""}`);
			diamond.style.left = pct(key.t);
			diamond.dataset.keyIndex = String(i);
			const style = key.style ? ` · ${EMOTE_STYLES.find((s) => s.id === key.style)?.label}` : "";
			diamond.title = isCloser ? "Final del bucle: igual que la pose 1" : `Pose ${i + 1} · ${key.t.toFixed(2)} s${style}`;
			const n = el("div", `es-key-n${selected ? " sel" : ""}`, isCloser ? "↺1" : String(i + 1));
			n.style.left = pct(key.t);
			track.append(diamond, n);
		});
		for (const [i, key] of (clip.camera?.keys ?? []).entries()) {
			const mark = plain("", () => {
				this.selectedCamKey = key;
				this.cameraView = true;
				this.setPlayhead(key.t, true);
				this.renderInspector();
				this.renderTimeline();
			}, `es-camkey${key === this.selectedCamKey ? " sel" : ""}`);
			mark.addEventListener("pointerdown", (e) => e.stopPropagation());
			mark.style.left = pct(key.t);
			mark.title = `Toma ${i + 1} · ${key.t.toFixed(2)} s`;
			mark.setAttribute("aria-label", mark.title);
			mark.append(icon18("eye", 11));
			track.append(mark);
		}
		const head = el("div", "es-head");
		head.dataset.role = "playhead";
		track.append(head);
		this.renderPlayhead();
	}

	private renderPlayhead() {
		const clip = this.clip;
		const head = this.trackEl.querySelector<HTMLElement>('[data-role="playhead"]');
		if (!clip) return;
		if (head) head.style.left = `${(this.playhead / clip.duration) * 100}%`;
		this.timeEl.replaceChildren(document.createTextNode(`${this.playhead.toFixed(2)} s `), el("small", "", `/ ${clip.duration.toFixed(2)} s`));
		this.updateBadge();
	}

	// ---------------------------------------------------------------------
	// Edits
	// ---------------------------------------------------------------------

	/** Every inspector edit goes through here: undo point (once per gesture), then commit. */
	private lastEditTarget: string | null = null;

	/**
	 * `field` keeps separate controls in separate undo steps: a native dropdown may not deliver the pointerup that
	 * ends a coalesced edit, so changing the light and then the background would otherwise undo together.
	 */
	private editClip(change: (clip: EmoteClip) => void, rerender = false, field?: string) {
		const clip = this.clip;
		if (!clip) return;
		this.undoOnce(field ? `clip:${clip.id}:${field}` : `clip:${clip.id}`);
		change(clip);
		const normalized = normalizeEmoteClip(clip);
		if (normalized) {
			clip.duration = normalized.duration;
			clip.presentation = normalized.presentation;
		}
		this.applyPresentation(clip.presentation);
		this.commit();
		this.renderTimeline();
		if (rerender) {
			this.renderSide();
			this.renderInspector();
		}
	}

	private editKey(change: (key: EmoteKey) => void, rerender = false) {
		const key = this.selectedKey;
		if (!key) return;
		this.undoOnce(`key:${this.clipId}`);
		change(key);
		this.commit();
		if (rerender) {
			this.renderInspector();
			this.renderTimeline();
		}
	}

	/** Sliders fire many input events; group them into one undo step until the pointer is released. */
	private undoOnce(target: string) {
		if (this.lastEditTarget === target) return;
		this.lastEditTarget = target;
		this.pushUndo();
		const reset = () => {
			this.lastEditTarget = null;
			window.removeEventListener("pointerup", reset, true);
			window.removeEventListener("keyup", reset, true);
		};
		window.addEventListener("pointerup", reset, true);
		window.addEventListener("keyup", reset, true);
	}

	// ---------------------------------------------------------------------
	// Saving and testing
	// ---------------------------------------------------------------------

	private async saveToPlatform() {
		this.flushSync();
		// Same map id the construction menu's "Guardar en Plataforma" uses.
		const mapId = this.game?.roomId || this.game?.activePlatformMap?.id;
		if (!mapId || typeof this.game?.saveMap !== "function") {
			this.setStatus("Los emotes ya están en este mapa. Para guardarlos usa Construcción > Guardar mapa.");
			return;
		}
		this.setStatus("Guardando…");
		try {
			const saved = await savePlatformMapForRoom(mapId, this.game.saveMap());
			if (saved) this.game.activePlatformMap = saved;
			this.unsaved = false;
			this.setStatus("Guardado en el mapa");
		} catch (err: any) {
			trackEngine("emotes", "save_failed");
			this.setStatus(`No se pudo guardar: ${err?.message || err}`);
		}
	}

	private testInGame() {
		const clip = this.clip;
		const skin = this.game?.character?.polygonModelSkin;
		if (!clip || !skin?.emotePlayer) return;
		const stored = findEmote(this.game, clip.id) || clip;
		this.close();
		// Opened from the construction menu: hide it too, or it covers the character.
		const menu = this.game?.constructionMenu;
		if (menu?.isVisible && typeof menu.toggle === "function") menu.toggle();
		skin.emotePlayer.play(stored);
	}

	// ---------------------------------------------------------------------
	// Keyboard
	// ---------------------------------------------------------------------

	/** While the studio is open, the game never sees the keyboard. */
	private blockKey = (e: KeyboardEvent) => {
		e.stopPropagation();
	};

	private onKey(e: KeyboardEvent) {
		e.stopPropagation();
		const target = e.target as HTMLElement;
		const typing = target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA");
		const key = e.key.toLowerCase();
		if (key === "escape") {
			e.preventDefault();
			if (typing) target.blur();
			else this.onEscape();
			return;
		}
		if ((e.ctrlKey || e.metaKey) && key === "d" && !typing) {
			e.preventDefault();
			this.duplicateKey();
			return;
		}
		if ((e.ctrlKey || e.metaKey) && key === "z" && !typing) {
			e.preventDefault();
			if (e.shiftKey) this.redo();
			else this.undo();
			return;
		}
		if ((e.ctrlKey || e.metaKey) && key === "y" && !typing) {
			e.preventDefault();
			this.redo();
			return;
		}
		if (typing) return;
		if (key === " ") {
			e.preventDefault();
			this.togglePlay();
			return;
		}
		if ((key === "delete" || key === "backspace") && this.selectedKey) {
			e.preventDefault();
			this.deleteKey();
			return;
		}
		if (key === "arrowleft" || key === "arrowright") {
			e.preventDefault();
			this.stepPose(key === "arrowright" ? 1 : -1);
		}
	}

	/** ←/→: previous or next pose (the loop closer is skipped, it mirrors pose 1). */
	private stepPose(dir: 1 | -1) {
		const clip = this.clip;
		if (!clip) return;
		const closer = this.loopCloser(clip);
		const keys = this.keysOf(clip).filter((k) => k !== closer);
		if (!keys.length) return;
		const current = this.selectedKey && Math.abs(this.playhead - this.selectedKey.t) < 0.005 ? keys.indexOf(this.selectedKey) : -1;
		let next: EmoteKey | undefined;
		if (current >= 0) next = keys[(current + dir + keys.length) % keys.length];
		else next = dir > 0 ? keys.find((k) => k.t > this.playhead) ?? keys[0] : [...keys].reverse().find((k) => k.t < this.playhead) ?? keys[keys.length - 1];
		this.selectKey(next);
	}
}

// -------------------------------------------------------------------------
// Small DOM helpers (text only, creator data never goes through innerHTML)
// -------------------------------------------------------------------------

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

function button(label: string, onClick: () => void, extra = ""): HTMLButtonElement {
	const b = el("button", extra.startsWith("es-") ? extra : `es-btn${extra ? ` ${extra}` : ""}`, label);
	b.type = "button";
	b.addEventListener("click", (e) => {
		e.preventDefault();
		onClick();
	});
	return b;
}

/** Line icon from the studio icon set (static markup, never creator data). */
function icon18(name: StudioIconName, size = 18): HTMLSpanElement {
	const span = el("span", "es-i");
	span.innerHTML = renderStudioIcon(name, size);
	return span;
}

/** Emote icon in a fixed box (line icon or the creator's emoji). */
function icoBox(icon: string, size: number): HTMLSpanElement {
	const box = el("span", "es-ico");
	box.append(emoteIconNode(icon, size));
	return box;
}

function tileIcon(icon: string): HTMLDivElement {
	const box = el("div", "es-tile-ico");
	box.append(emoteIconNode(icon, 28));
	return box;
}

function ibutton(icon: StudioIconName, label: string, onClick: () => void, extra = ""): HTMLButtonElement {
	const b = button("", onClick, extra);
	b.append(icon18(icon, extra.includes("icon") ? 17 : 15));
	if (label) b.append(el("span", "", label));
	return b;
}

function plain(label: string, onClick: () => void, className: string): HTMLButtonElement {
	const b = el("button", className, label);
	b.type = "button";
	b.addEventListener("click", (e) => {
		e.preventDefault();
		onClick();
	});
	return b;
}

/** Section title, with an optional count or badge on the right. */
function heading(title: string, extra?: string | HTMLElement): HTMLDivElement {
	const h = el("div", "es-h");
	h.append(el("span", "", title));
	if (typeof extra === "string") h.append(el("small", "", extra));
	else if (extra) h.append(extra);
	return h;
}

function switchRow(title: string, description: string, value: boolean, onChange: (v: boolean) => void): HTMLDivElement {
	const row = el("div", "es-switch");
	const text = el("div");
	text.append(el("b", "", title), el("span", "", description));
	const toggle = el("button", `es-toggle${value ? " on" : ""}`);
	toggle.type = "button";
	toggle.title = title;
	toggle.setAttribute("role", "switch");
	toggle.setAttribute("aria-checked", String(value));
	toggle.addEventListener("click", (e) => {
		e.preventDefault();
		const next = !toggle.classList.contains("on");
		toggle.classList.toggle("on", next);
		toggle.setAttribute("aria-checked", String(next));
		onChange(next);
	});
	row.append(text, toggle);
	return row;
}

/** Paints the part of a range track left of the thumb. */
function setFill(input: HTMLInputElement) {
	const min = Number(input.min);
	const max = Number(input.max);
	const f = max > min ? ((Number(input.value) - min) / (max - min)) * 100 : 0;
	input.style.setProperty("--fill", `${Math.min(100, Math.max(0, f))}%`);
}

/** Round gradient for the studio floor and the contact shadow (center, middle, edge colors). */
function radialTexture(stops: [string, string, string]): THREE.CanvasTexture {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 256;
	const ctx = canvas.getContext("2d")!;
	const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
	g.addColorStop(0, stops[0]);
	g.addColorStop(0.55, stops[1]);
	g.addColorStop(1, stops[2]);
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, 256, 256);
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	return texture;
}

function svgEl(tag: string, attrs: Record<string, string | number>): SVGElement {
	const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
	for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
	return node;
}

/** Small drawing of how a style travels from one pose (bottom line) to the next (top line). */
function curveSvg(style: EmoteStyle, params?: EmoteStyleParams): SVGSVGElement {
	const W = 46;
	const H = 28;
	const pad = 4;
	const p = resolveStyleParams(params);
	const steps = Math.min(12, Math.max(2, Math.round(p.fps / 2)));
	const values: [number, number][] = [];
	for (let i = 0; i <= 48; i++) {
		const x = i / 48;
		const u = style === "stopmotion" ? Math.min(1, Math.floor(x * steps) / steps) : x;
		values.push([x, styleEase(style, u, p)]);
	}
	const lo = Math.min(0, ...values.map((v) => v[1]));
	const hi = Math.max(1, ...values.map((v) => v[1]));
	const y = (v: number) => H - pad - ((v - lo) / (hi - lo)) * (H - pad * 2);
	const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}` }) as SVGSVGElement;
	for (const level of [0, 1]) {
		svg.append(svgEl("line", { x1: pad, x2: W - pad, y1: y(level), y2: y(level), stroke: "rgba(148,163,184,.25)", "stroke-width": 1, "stroke-dasharray": "2 2" }));
	}
	const points = values.map(([x, v]) => `${(pad + x * (W - pad * 2)).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
	svg.append(svgEl("polyline", { points, fill: "none", stroke: "var(--c)", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" }));
	return svg;
}

function rangeField(label: string, value: number, min: number, max: number, step: number, fmt: (v: number) => string, onInput: (v: number) => void): HTMLDivElement {
	const row = el("div", "es-field");
	const input = document.createElement("input");
	input.type = "range";
	input.min = String(min);
	input.max = String(max);
	input.step = String(step);
	input.value = String(value);
	setFill(input);
	const out = el("output", "", fmt(value));
	input.addEventListener("input", () => {
		const v = Number(input.value);
		setFill(input);
		out.textContent = fmt(v);
		onInput(v);
	});
	row.append(el("label", "", label), input, out);
	return row;
}

function fieldRow(label: string, control: HTMLElement): HTMLDivElement {
	const row = el("div", "es-field two");
	row.append(el("label", "", label), control);
	return row;
}

function textField(label: string, value: string, max: number, onChange: (v: string) => void): HTMLDivElement {
	const row = el("div", "es-field two");
	const input = document.createElement("input");
	input.type = "text";
	input.value = value;
	input.maxLength = max * 2;
	input.addEventListener("change", () => onChange(input.value.trim()));
	row.append(el("label", "", label), input);
	return row;
}

function checkField(label: string, value: boolean, onChange: (v: boolean) => void): HTMLDivElement {
	const row = el("div", "es-field two");
	const input = document.createElement("input");
	input.type = "checkbox";
	input.checked = value;
	input.style.justifySelf = "start";
	input.addEventListener("change", () => onChange(input.checked));
	row.append(el("label", "", label), input);
	return row;
}

function selectField(label: string, options: [string, string][], value: string, onChange: (v: string) => void): HTMLDivElement {
	const row = el("div", "es-field two");
	const select = document.createElement("select");
	for (const [id, text] of options) select.append(new Option(text, id, false, id === value));
	select.addEventListener("change", () => onChange(select.value));
	row.append(el("label", "", label), select);
	return row;
}

function round(v: number, digits: number) {
	const f = Math.pow(10, digits);
	return Math.round(v * f) / f;
}

function swap<T>(list: T[], a: number, b: number): T[] {
	if (b < 0 || b >= list.length) return list;
	const next = [...list];
	[next[a], next[b]] = [next[b], next[a]];
	return next;
}

/** Replaces a key's contents in place, so references to it (selection, drag) stay valid. */
function replaceKeyContents(key: EmoteKey, next: EmoteKey) {
	for (const prop of Object.keys(key) as (keyof EmoteKey)[]) delete key[prop];
	Object.assign(key, next);
	if (!key.style) delete key.style;
}

let studio: EmoteStudio | null = null;

/** Opens the shared emote studio for this game (created on first use). */
export function openEmoteStudio(game: any, clipId?: string): EmoteStudio {
	if (!studio || (studio as any).game !== game) {
		studio?.dispose();
		studio = new EmoteStudio(game);
	}
	studio.open(clipId);
	return studio;
}
