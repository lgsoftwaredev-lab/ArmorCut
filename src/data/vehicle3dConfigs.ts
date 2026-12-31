import { VehicleCategory } from '@/types/ppf';
import { STANDARD_PANELS, VEHICLE_CATALOG } from './materialsAndPanels';

/* ==============================================================================
   STANDARDIZED 3D VEHICLE CONFIGURATION SYSTEM (ARMORCUT 3D)
   Centralizes camera framing, inner wheel-well occluder proportions, canonical
   mesh naming (`armorcut_<panelId>`), and zero-config normalized fallback
   classification (0..1 relative coordinates) so any future .glb works out of
   the box without editing Vehicle3DShowroom.tsx.
   ============================================================================== */

export const ARMORCUT_MESH_PREFIX = 'armorcut_';

const VALID_PANEL_IDS = new Set(STANDARD_PANELS.map((p) => p.id));

export interface OccluderConfig {
  enabled: boolean;
  widthRatio: number;
  heightRatio: number;
  lengthRatio: number;
  yCenterRatio: number;
}

export interface Camera3DConfig {
  distanceMultiplier: number;
  targetY: number;
}

export interface Vehicle3DConfig {
  /** Relative proportions of the 12-triangle solid inner chassis occluder */
  occluder: OccluderConfig;
  /** Default camera framing adjustments */
  camera: Camera3DConfig;
  /** Extra material or mesh keywords treated as selectable car paint for new models */
  extraPaintKeywords?: string[];
  /** Extra keywords to hide as internal/non-visible geometry */
  extraDiscardKeywords?: string[];
}

/**
 * Category-level defaults calibrated so new SUVs, Hatchbacks, Coupés, Sedans,
 * and Pickups automatically get appropriate camera distance & occluder clearance
 * (always staying strictly below low front hoods).
 */
export const CATEGORY_3D_DEFAULTS: Record<VehicleCategory, Vehicle3DConfig> = {
  HATCHBACK: {
    occluder: {
      enabled: true,
      widthRatio: 0.66,
      heightRatio: 0.26,
      lengthRatio: 0.72,
      yCenterRatio: 0.29,
    },
    camera: {
      distanceMultiplier: 1.0,
      targetY: 0.62,
    },
  },
  COUPE_SUPERCAR: {
    occluder: {
      enabled: true,
      widthRatio: 0.66,
      heightRatio: 0.24,
      lengthRatio: 0.70,
      yCenterRatio: 0.27,
    },
    camera: {
      distanceMultiplier: 1.02,
      targetY: 0.56,
    },
  },
  SEDAN: {
    occluder: {
      enabled: true,
      widthRatio: 0.66,
      heightRatio: 0.26,
      lengthRatio: 0.72,
      yCenterRatio: 0.28,
    },
    camera: {
      distanceMultiplier: 1.05,
      targetY: 0.60,
    },
  },
  SUV: {
    occluder: {
      enabled: true,
      widthRatio: 0.68,
      heightRatio: 0.34,
      lengthRatio: 0.74,
      yCenterRatio: 0.35,
    },
    camera: {
      distanceMultiplier: 1.12,
      targetY: 0.78,
    },
  },
  PICKUP: {
    occluder: {
      enabled: true,
      widthRatio: 0.68,
      heightRatio: 0.32,
      lengthRatio: 0.76,
      yCenterRatio: 0.34,
    },
    camera: {
      distanceMultiplier: 1.16,
      targetY: 0.80,
    },
  },
};

/**
 * Optional per-model overrides keyed by `model3dPath`.
 * Add an entry here ONLY when a specific .glb needs custom framing or occluder tweaks.
 */
export const VEHICLE_3D_OVERRIDES: Record<string, Partial<Vehicle3DConfig>> = {
  '/models/bmw_m2.glb': {
    // M2 F87 already has full opaque inner wheel wells; keep occluder subtle and low
    occluder: {
      enabled: true,
      widthRatio: 0.62,
      heightRatio: 0.22,
      lengthRatio: 0.66,
      yCenterRatio: 0.26,
    },
  },
  '/models/toyota_sw4.glb': {
    occluder: {
      enabled: true,
      widthRatio: 0.68,
      heightRatio: 0.34,
      lengthRatio: 0.74,
      yCenterRatio: 0.36,
    },
    camera: {
      distanceMultiplier: 1.12,
      targetY: 0.76,
    },
  },
};

/**
 * Resolves the effective 3D configuration for any model path by merging:
 * 1) Vehicle category defaults (from VEHICLE_CATALOG)
 * 2) Optional per-model overrides (VEHICLE_3D_OVERRIDES)
 */
export function getVehicle3DConfig(modelPath: string): Vehicle3DConfig {
  const catalogEntry = Object.values(VEHICLE_CATALOG).find(
    (v) => v.model3dPath === modelPath
  );
  const category: VehicleCategory = catalogEntry?.category || 'HATCHBACK';
  const base = CATEGORY_3D_DEFAULTS[category];
  const override = VEHICLE_3D_OVERRIDES[modelPath];

  if (!override) return base;

  return {
    occluder: { ...base.occluder, ...(override.occluder || {}) },
    camera: { ...base.camera, ...(override.camera || {}) },
    extraPaintKeywords: override.extraPaintKeywords,
    extraDiscardKeywords: override.extraDiscardKeywords,
  };
}

/**
 * Canonical naming convention resolver:
 * Any mesh named `armorcut_<panelId>` (e.g. `armorcut_hood`, `armorcut_door_front_left_1`)
 * automatically maps to `<panelId>` with zero per-model code.
 */
export function resolveCanonicalPanelId(rawName: string): string | null {
  const lower = (rawName || '').toLowerCase();
  if (!lower.startsWith(ARMORCUT_MESH_PREFIX)) return null;

  const rest = lower.slice(ARMORCUT_MESH_PREFIX.length);
  if (VALID_PANEL_IDS.has(rest)) return rest;

  // Support numbered suffixes like `armorcut_headlights_1` or `armorcut_mirrors_l`
  for (const panelId of VALID_PANEL_IDS) {
    if (rest === panelId || rest.startsWith(`${panelId}_`)) {
      return panelId;
    }
  }
  return null;
}

/**
 * Standard material/mesh keyword dictionary for zero-config auto-detection
 * of newly added .glb models that do not use `armorcut_*` naming yet.
 */
export const STANDARD_MATERIAL_KEYWORDS = {
  discard: [
    'collider',
    'colider',
    'collision',
    'hitbox',
    'shadowmesh',
    'shadow_mesh',
    'engine',
    'engbay',
    'interior',
    'seat',
    'dash',
    'steering',
    'pedal',
    'underbody',
    'mechanical',
    'suspension',
    'screw',
    'bolt',
    'chassis',
    'exhaust',
    'gap_fill',
    'pipe',
    'carpet',
    'headliner',
  ],
  paint: [
    'carpaint',
    'car_paint',
    'body_paint',
    'body_color',
    'paint_material',
    'ext_paint',
    'exterior_paint',
    'primary',
    'coat',
  ],
  paintExclude: [
    'trim',
    'hinge',
    'rims',
    '_rim',
    'wheel',
    'tire',
    'tyre',
    'brake',
    'caliper',
    'interior',
    'seat',
    'dash',
    'plastic',
    'rubber',
    'chrome',
    'glass',
    'light',
  ],
};

/**
 * Zero-config normalized panel classifier (0..1 relative bounding box coordinates).
 * Works on ANY future car regardless of overall length/width/height when the
 * model does not have a dedicated per-model rule.
 *
 * Normalized axes:
 *  - u (lateral):  -1 (Right / Acompañante) .. 0 (Center) .. +1 (Left / Conductor)
 *  - v (vertical):  0 (Bottom / Ground)     .. 1 (Roof top)
 *  - w (length):    0 (Rearmost bumper)     .. 1 (Frontmost bumper)
 */
export function classifyNormalizedPanel(
  uCenter: number,
  vCenter: number,
  wCenter: number,
  wMin: number,
  wMax: number,
  uSpan: number
): string {
  const absU = Math.abs(uCenter);
  const wSpan = wMax - wMin;

  // Exterior side mirrors (protruding at sides around mid-front upper beltline)
  if (absU > 0.85 && vCenter >= 0.55 && vCenter <= 0.75 && wCenter >= 0.50 && wCenter <= 0.72 && wSpan < 0.12) {
    return 'mirrors';
  }
  // Door handles (compact protruding pieces along door beltline)
  if (absU > 0.82 && vCenter >= 0.45 && vCenter <= 0.62 && wCenter >= 0.25 && wCenter <= 0.65 && wSpan < 0.08 && uSpan < 0.08) {
    return 'door_cups';
  }
  // Roof (top center)
  if (vCenter > 0.78 && absU < 0.52 && wCenter > 0.18 && wCenter < 0.72) {
    return 'roof';
  }
  // Rear spoiler (very top rear)
  if (vCenter > 0.72 && wCenter <= 0.18 && absU < 0.55) {
    return 'rear_spoiler';
  }
  // Front bumper (frontmost low or full-width)
  if (wCenter > 0.86 && vCenter < 0.48) {
    return 'bumper_front';
  }
  // Hood (centered or mirror-split left/right half up to absU < 0.48)
  if (wCenter > 0.66 && vCenter >= 0.46 && absU < 0.48) {
    return 'hood';
  }
  // Front fenders (front sides)
  if (wCenter >= 0.64 && wMin > 0.56 && absU >= 0.58) {
    return uCenter > 0 ? 'fender_left' : 'fender_right';
  }
  // Rear bumper (rearmost low or full-width)
  if (wCenter < 0.14 && (vCenter < 0.40 || uSpan > 1.35)) {
    return 'bumper_rear';
  }
  // Trunk / hatch (rearmost centered or mirror-split left/right half)
  if (wCenter < 0.18 && vCenter >= 0.40 && absU < 0.48 && uSpan <= 1.35) {
    return 'trunk';
  }
  // Rocker panels / side skirts (low along sides)
  if (vCenter < 0.28 && absU > 0.65 && wCenter >= 0.18 && wCenter <= 0.74) {
    return 'rocker_panels';
  }
  // Front doors (mid-front sides)
  if (wCenter >= 0.36 && wCenter <= 0.65 && wMax <= 0.74 && vCenter < 0.78 && absU > 0.55) {
    return uCenter > 0 ? 'door_front_left' : 'door_front_right';
  }
  // Rear doors / rear quarters
  if (wCenter < 0.38 && absU > 0.40) {
    return uCenter > 0 ? 'quarter_left' : 'quarter_right';
  }

  return wCenter >= 0.5 ? 'bumper_front' : 'bumper_rear';
}

/**
 * Zero-config normalized glass & optical classifier (0..1 relative bounds)
 * for merged glass meshes in future .glb models (e.g. `peugeot.004_glass_0`).
 */
export function classifyNormalizedGlass(
  uCenter: number,
  vCenter: number,
  wCenter: number
): string {
  const absU = Math.abs(uCenter);

  // Front headlights
  if (wCenter > 0.78 && vCenter < 0.58) {
    return 'headlights';
  }
  // Rear taillights
  if (wCenter < 0.16 && vCenter < 0.58) {
    return 'taillights';
  }
  // Sunroof / panoramic roof glass
  if (vCenter > 0.86 && absU < 0.55 && wCenter >= 0.20 && wCenter <= 0.68) {
    return 'sunroof';
  }
  // Front windshield
  if (wCenter >= 0.50 && wCenter <= 0.82 && vCenter >= 0.55 && absU < 0.58) {
    return 'windshield';
  }
  // Rear windshield
  if (wCenter < 0.22 && vCenter >= 0.55 && absU < 0.58) {
    return 'rear_windshield';
  }
  // Side windows (front vs rear)
  if (absU >= 0.58 && vCenter >= 0.50) {
    if (wCenter >= 0.36) {
      return uCenter > 0 ? 'window_front_left' : 'window_front_right';
    }
    return uCenter > 0 ? 'window_rear_left' : 'window_rear_right';
  }

  return '__static__';
}

