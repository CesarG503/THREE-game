import type { SystemTheme } from "@viper/ui-engine/core";
import { VP_VANILLA_TOKENS } from "./tokens";
import { VP_SYSTEM_CSS as BASE_CSS } from "./styles/systemCss";
import { CONFIG_PANEL_CSS } from "./styles/configPanelCss";
import { CONSTRUCTION_LIBRARY_CSS } from "./styles/constructionLibraryCss";
import { EQUIPMENT_CSS } from "./styles/equipmentCss";
import { ADVANCED_WEAPON_CSS } from "./styles/advancedWeaponCss";
import { HUD_EDITOR_CSS } from "./styles/hudEditorCss";
import { MAP_SAVE_LOAD_CSS } from "./styles/mapSaveLoadCss";
import { LOGIC_CSS } from "./styles/logicCss";
import { MAP_SHAPE_CSS } from "./styles/mapShapeCss";
import { ROAD_EDITOR_CSS } from "./styles/roadEditorCss";
import { QUICK_EDITOR_CSS } from "./styles/quickEditorCss";
import { SCREEN_EDITOR_CSS } from "./styles/screenEditorCss";
import { SCREEN_BASIC_CSS } from "./styles/screenBasicCss";
import { EXPERIENCE_MODES_CSS } from "./styles/experienceModesCss";

import { EMOTE_WHEEL_CSS } from "./styles/emoteWheelCss";
import { EMOTE_STUDIO_CSS } from "./styles/emoteStudioCss";
import { MOTION_STUDIO_CSS } from "./styles/motionStudioCss";
import { SETTINGS_PANEL_CSS } from "./styles/settingsPanelCss";
import { EDITOR_EXPLORER_CSS } from "./styles/editorExplorerCss";
import { CHAT_CSS } from "./styles/chatCss";
import { VEHICLE_EDITOR_CSS } from "./styles/vehicleEditorCss";
import { EDITOR_OVERLAY_CSS } from "./styles/editorOverlayCss";

import { DAY_CYCLE_EDITOR_CSS } from "./styles/dayCycleEditorCss";
import { LOBBY_PORTALS_CSS } from "./styles/lobbyPortalsCss";
import { MATCH_FLOW_EDITOR_CSS } from "./styles/matchFlowEditorCss";
import { RANDOM_AREA_PANEL_CSS } from "./styles/randomAreaPanelCss";
import { ROLE_INVENTORY_CSS } from "./styles/roleInventoryCss";
import { SERVER_SETTINGS_CSS } from "./styles/serverSettingsCss";
import { SPAWN_GROUPS_CSS } from "./styles/spawnGroupsCss";
import { BIOME_PANEL_CSS } from "./styles/biomePanelCss";
import { CAMERA_STUDIO_CSS } from "./styles/cameraStudioCss";
import { CELESTIAL_PANEL_CSS } from "./styles/celestialPanelCss";
import { WORLD_PANEL_CSS } from "./styles/worldPanelCss";

import { LOBBY_SHELL_CSS } from "./styles/lobbyShellCss";
import { PLATFORM_CSS } from "./styles/platformCss";
import { CREATOR_CSS } from "./styles/creatorCss";
import { DISCOVER_CSS } from "./styles/discoverCss";
import { SOCIAL_CSS } from "./styles/socialCss";

import { ACTOR_PANEL_CSS } from "./styles/actorPanelCss";
import { ACTOR_STUDIO_CSS } from "./styles/actorStudioCss";
import { ACTOR_TALK_CSS } from "./styles/actorTalkCss";
import { OBJECT_INSPECTOR_CSS } from "./styles/objectInspectorCss";
import { COMBAT_PANELS_CSS } from "./styles/combatPanelsCss";

const VP_SYSTEM_CSS = [
  BASE_CSS, CONFIG_PANEL_CSS, CONSTRUCTION_LIBRARY_CSS, EQUIPMENT_CSS, ADVANCED_WEAPON_CSS, HUD_EDITOR_CSS, LOGIC_CSS, MAP_SAVE_LOAD_CSS, MAP_SHAPE_CSS, ROAD_EDITOR_CSS, EXPERIENCE_MODES_CSS,
  QUICK_EDITOR_CSS, SCREEN_EDITOR_CSS, SCREEN_BASIC_CSS, EMOTE_WHEEL_CSS, EMOTE_STUDIO_CSS, MOTION_STUDIO_CSS, SETTINGS_PANEL_CSS, EDITOR_EXPLORER_CSS, CHAT_CSS, VEHICLE_EDITOR_CSS, EDITOR_OVERLAY_CSS,
  DAY_CYCLE_EDITOR_CSS, LOBBY_PORTALS_CSS, MATCH_FLOW_EDITOR_CSS, RANDOM_AREA_PANEL_CSS, ROLE_INVENTORY_CSS, SERVER_SETTINGS_CSS, SPAWN_GROUPS_CSS, BIOME_PANEL_CSS, CAMERA_STUDIO_CSS, CELESTIAL_PANEL_CSS, WORLD_PANEL_CSS,
  LOBBY_SHELL_CSS, PLATFORM_CSS, CREATOR_CSS, DISCOVER_CSS, SOCIAL_CSS,
  ACTOR_PANEL_CSS, ACTOR_STUDIO_CSS, ACTOR_TALK_CSS, OBJECT_INSPECTOR_CSS, COMBAT_PANELS_CSS,
].join("\n");

export const vanillaSystemTheme: SystemTheme = {
  schemaVersion: 1,
  id: "vanilla",
  name: "Vanilla Toon",
  version: "1.0.0",
  tokens: VP_VANILLA_TOKENS,
  styles: VP_SYSTEM_CSS,
};
export { VP_VANILLA_TOKENS, VP_SYSTEM_CSS };
