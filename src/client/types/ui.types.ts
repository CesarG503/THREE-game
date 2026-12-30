import * as THREE from "three";

export interface UIPositionObject {
    top?: string;
    left?: string;
    bottom?: string;
    right?: string;
    transform?: string;
}

export interface HUDAnchor {
    parentId?: string | null;
    pos?: UIPositionObject;
}

export interface HUDViewportConstraint {
    horizontal?: 'free' | 'left' | 'center' | 'right';
    vertical?: 'free' | 'top' | 'center' | 'bottom';
    offsetX?: number;
    offsetY?: number;
}

export type UIPresetPosition = 
    | 'top-left' | 'top-center' | 'top-right' 
    | 'middle-left' | 'center' | 'middle-right' 
    | 'bottom-left' | 'bottom-center' | 'bottom-right';

export type UIPosition = UIPresetPosition | UIPositionObject;

export type RaceArrowState = "next" | "wrong" | "missing";

export interface HUDConfig {
    /** Active UIThemePack id for `@viper/ui-engine` (defaults to `"vanilla"`). */
    themeId?: string;
    showPaintScore?: boolean;
    paintScoreOwn?: boolean;
    paintScoreHidden?: string[];
    paintScoreMeters?: boolean;
    paintScoreWidth?: number;
    paintScoreHeight?: number;
    paintScorePos?: UIPosition;
    showRaceDirection?: boolean;
    raceDirectionArrowOnly?: boolean;
    raceDirectionAlways?: boolean;
    raceDirectionStyles?: Partial<Record<RaceArrowState, { color: string; size: number }>>;
    raceDirectionMissing?: boolean;
    raceDirectionPos?: UIPosition;
    raceDirectionWidth?: number;
    raceDirectionHeight?: number;
    showRaceNotice?: boolean;
    raceNoticePos?: UIPosition;
    raceNoticeWidth?: number;
    raceNoticeHeight?: number;
    showRaceStandings?: boolean;
    raceStandingsPos?: UIPosition;
    raceStandingsWidth?: number;
    raceStandingsHeight?: number;
    showRacePosition?: boolean;
    racePositionPos?: UIPosition;
    racePositionWidth?: number;
    racePositionHeight?: number;
    showRaceMinimap?: boolean;
    raceMinimapPos?: UIPosition;
    raceMinimapWidth?: number;
    raceMinimapHeight?: number;
    showRaceLaps?: boolean;
    raceLapsPos?: UIPosition;
    raceLapsWidth?: number;
    raceLapsHeight?: number;
    showVehicleSpeed?: boolean;
    vehicleSpeedPos?: UIPosition;
    vehicleSpeedWidth?: number;
    vehicleSpeedHeight?: number;
    vehicleSpeedShowText?: boolean;
    showVehicleFuel?: boolean;
    vehicleFuelPos?: UIPosition;
    vehicleFuelWidth?: number;
    vehicleFuelHeight?: number;
    vehicleFuelShowText?: boolean;
    showVehicleDurability?: boolean;
    vehicleDurabilityPos?: UIPosition;
    vehicleDurabilityWidth?: number;
    vehicleDurabilityHeight?: number;
    vehicleDurabilityShowText?: boolean;
    showVehicleStunts?: boolean;
    vehicleStuntsPos?: UIPosition;
    vehicleStuntsWidth?: number;
    vehicleStuntsHeight?: number;
    vehicleStuntsShowText?: boolean;
    vehicleStuntsShowTotal?: boolean;

    showHealth?: boolean;
    healthStyle?: 'bar' | 'hearts' | 'simple';
    healthPos?: UIPosition;
    healthOrientation?: 'horizontal' | 'vertical';
    healthWidth?: number;
    healthHeight?: number;
    healthShowText?: boolean;
    
    showJump?: boolean;
    jumpStyle?: 'bar' | 'circle';
    jumpPos?: UIPosition;
    jumpOrientation?: 'horizontal' | 'vertical';
    jumpWidth?: number;
    jumpHeight?: number;
    jumpShowText?: boolean;

    showStamina?: boolean;
    staminaStyle?: 'bar' | 'circle';
    staminaPos?: UIPosition;
    staminaOrientation?: 'horizontal' | 'vertical';
    staminaWidth?: number;
    staminaHeight?: number;
    staminaShowText?: boolean;
    
    showInventory?: boolean;
    inventoryPos?: UIPosition;
    inventorySlots?: number;
    inventorySlotSize?: number;
    inventoryFixedSlotSize?: boolean;
    inventoryPadding?: number;
    inventoryContainerWidth?: number;
    inventoryContainerHeight?: number;
    inventoryFreeLayout?: boolean;
    inventorySlotAlignment?: string;
    inventorySlotPositions?: Record<number, { left: string; top: string }>;

    layerOrder?: string[];
    hudAnchors?: Record<string, HUDAnchor>;
    hudConstraints?: Record<string, HUDViewportConstraint>;
}

export interface FloatingTextItem {
    el: HTMLElement;
    pos3D: THREE.Vector3;
    life: number;
    maxLife: number;
}
