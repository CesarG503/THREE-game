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

const VP_SYSTEM_CSS = [
  BASE_CSS, CONFIG_PANEL_CSS, CONSTRUCTION_LIBRARY_CSS, EQUIPMENT_CSS, ADVANCED_WEAPON_CSS, HUD_EDITOR_CSS, LOGIC_CSS, MAP_SAVE_LOAD_CSS, MAP_SHAPE_CSS, ROAD_EDITOR_CSS, EXPERIENCE_MODES_CSS,
  QUICK_EDITOR_CSS, SCREEN_EDITOR_CSS, SCREEN_BASIC_CSS, EMOTE_WHEEL_CSS, EMOTE_STUDIO_CSS, MOTION_STUDIO_CSS, SETTINGS_PANEL_CSS, EDITOR_EXPLORER_CSS, CHAT_CSS, VEHICLE_EDITOR_CSS,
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
