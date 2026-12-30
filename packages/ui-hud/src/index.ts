import type { UIThemePack } from "@viper/ui-engine/core";
import { counterDefinition } from "./components/CounterWidget";
import { floatingTextDefinition } from "./components/FloatingTextWidget";
import { hotbarDefinition } from "./components/HotbarWidget";
import { meterDefinition } from "./components/MeterWidget";
import { mobileControlsDefinition } from "./components/MobileControls";
import { territoryScoreDefinition } from "./components/PaintScoreWidget";
import { promptDefinition } from "./components/PromptWidget";
import {
  raceDirectionDefinition,
  raceLapsDefinition,
  raceMinimapDefinition,
  raceNoticeDefinition,
  racePositionDefinition,
  raceStandingsDefinition,
} from "./components/RaceWidgets";
import { stuntBannerDefinition } from "./components/StuntBannerWidget";
import { timerDefinition } from "./components/TimerWidget";
import {
  durabilityGaugeDefinition,
  fuelGaugeDefinition,
  speedGaugeDefinition,
} from "./components/VehicleGauges";

export const hudComponents: UIThemePack["components"] = {
  meter: meterDefinition,
  hotbar: hotbarDefinition,
  timer: timerDefinition,
  counter: counterDefinition,
  "gauge.speed": speedGaugeDefinition,
  "gauge.fuel": fuelGaugeDefinition,
  "gauge.durability": durabilityGaugeDefinition,
  "banner.stunt": stuntBannerDefinition,
  "race.notice": raceNoticeDefinition,
  "race.direction": raceDirectionDefinition,
  "race.standings": raceStandingsDefinition,
  "race.position": racePositionDefinition,
  "race.minimap": raceMinimapDefinition,
  "race.laps": raceLapsDefinition,
  "territory.score": territoryScoreDefinition,
  "prompt.world": promptDefinition,
  "overlay.floatingText": floatingTextDefinition,
  "controls.mobile": mobileControlsDefinition,
};

export * from "./components/CounterWidget";
export * from "./components/FloatingTextWidget";
export * from "./components/FluidMeter";
export * from "./components/HotbarWidget";
export * from "./components/MeterWidget";
export * from "./components/MobileControls";
export * from "./components/PaintScoreWidget";
export * from "./components/PromptWidget";
export * from "./components/RaceWidgets";
export * from "./components/StuntBannerWidget";
export * from "./components/TimerWidget";
export * from "./components/VehicleGauges";
