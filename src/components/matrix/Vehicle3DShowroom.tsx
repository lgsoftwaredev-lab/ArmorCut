'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STANDARD_PANELS } from '@/data/materialsAndPanels';
import {
  getVehicle3DConfig,
  resolveCanonicalPanelId,
  STANDARD_MATERIAL_KEYWORDS,
  classifyNormalizedPanel,
  classifyNormalizedGlass,
} from '@/data/vehicle3dConfigs';
import { RotateCw, Shield, Eye, Layers, Check, LayoutGrid, Sparkles } from 'lucide-react';

interface Vehicle3DShowroomProps {
  selectedPanelIds: string[];
  onTogglePanel: (panelId: string) => void;
  hoveredPanelId: string | null;
  onHoverPanel: (panelId: string | null) => void;
  vehicleModelPath?: string;
  vehicleName?: string;
  visualStyle?: 'realistic' | 'minimalist';
  theme?: 'light' | 'dark';
}

const GLASS_PANEL_IDS = new Set([
  'windshield',
  'rear_windshield',
  'sunroof',
  'window_front_left',
  'window_front_right',
  'window_rear_left',
  'window_rear_right',
]);

const LIGHT_PANEL_IDS = new Set(['headlights', 'taillights']);

function createContactShadowTexture(isLight: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 120);
    if (isLight) {
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.16)');
      grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.06)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
      grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.045)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export const Vehicle3DShowroom: React.FC<Vehicle3DShowroomProps> = ({
  selectedPanelIds,
  onTogglePanel,
  hoveredPanelId,
  onHoverPanel,
  vehicleModelPath = '/models/golf_gti_mk7.glb',
  vehicleName = 'Volkswagen Golf GTI Clubsport MK7',
  visualStyle = 'realistic',
  theme = 'dark',
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRotating, setIsRotating] = useState(false);
  const isRotatingRef = useRef(isRotating);
  useEffect(() => {
    isRotatingRef.current = isRotating;
  }, [isRotating]);
  const [ppfFinish, setPpfFinish] = useState<'GLOSS' | 'MATTE'>('GLOSS');
  const [activeCameraAngle, setActiveCameraAngle] = useState<'iso' | 'front' | 'side' | 'rear' | 'top'>('iso');

  // Three.js References
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const carModelRef = useRef<THREE.Group | null>(null);

  // Map of panelId -> array of { mesh }
  const panelRegistrationsRef = useRef<Map<string, { mesh: THREE.Mesh }[]>>(new Map());
  // Flat list of ONLY interactive panel meshes for ultra-fast raycasting
  const interactiveMeshesRef = useRef<THREE.Mesh[]>([]);
  const raycasterRef = useRef(new THREE.Raycaster());
  const mouseRef = useRef(new THREE.Vector2());
  const lastRaycastTimeRef = useRef<number>(0);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const isPointerDraggingRef = useRef<boolean>(false);

  // Minimalist clay / technical blueprint mode references
  const minimalEdgeMatRef = useRef<THREE.LineBasicMaterial | null>(null);
  const minimalStaticMatRef = useRef<THREE.MeshLambertMaterial | null>(null);
  const minimalCoreMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const contactShadowMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const themeRef = useRef<'light' | 'dark'>(theme);
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  // Automotive basic materials for authentic GLB model
  const chromeMatRef = useRef(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.12,
      metalness: 0.95,
    })
  );

  const glossBlackMatRef = useRef(
    new THREE.MeshStandardMaterial({
      color: 0x090d16,
      roughness: 0.20,
      metalness: 0.70,
    })
  );

  const tintedGlassMatRef = useRef(
    new THREE.MeshStandardMaterial({
      color: 0x07090e,
      roughness: 0.06,
      metalness: 0.85,
    })
  );

  // Update materials across all registered panel meshes and edge lines
  const updateMaterials = useCallback(() => {
    const isMinimal = visualStyle === 'minimalist';
    const isLight = theme === 'light';

    panelRegistrationsRef.current.forEach((registrations, panelId) => {
      const isSelected = selectedPanelIds.includes(panelId);
      const isHovered = hoveredPanelId === panelId;
      const isGlass = GLASS_PANEL_IDS.has(panelId);
      const isLightOptic = LIGHT_PANEL_IDS.has(panelId);

      registrations.forEach(({ mesh }) => {
        if (!mesh.material) return;

        if (isMinimal) {
          const mat = mesh.material as THREE.MeshLambertMaterial;
          if (isSelected) {
            if (isLight) {
              mat.color.setHex(isHovered ? 0x27272a : 0x18181b);
            } else {
              mat.color.setHex(isHovered ? 0xffffff : 0xfafafa);
            }
          } else if (isHovered) {
            mat.color.setHex(isLight ? 0xc4c4cc : 0x686875);
          } else if (isGlass) {
            mat.color.setHex(isLight ? 0xd4d4dc : 0x16161c);
          } else if (isLightOptic) {
            mat.color.setHex(isLight ? 0xdcdcE4 : 0x52525e);
          } else {
            mat.color.setHex(isLight ? 0xececf0 : 0x3c3c46);
          }
          mat.needsUpdate = true;
          return;
        }

        const mat = mesh.material as THREE.MeshStandardMaterial;

        if (isSelected) {
          // PPF Protected Panel: High-contrast vibrant crimson shield with glossy clearcoat or stealth satin
          mat.color.setHex(ppfFinish === 'GLOSS' ? 0xe11d48 : 0xbe123c);
          mat.roughness = ppfFinish === 'GLOSS' ? 0.08 : 0.58;
          mat.metalness = ppfFinish === 'GLOSS' ? 0.35 : 0.15;
          mat.emissive.setHex(isHovered ? 0xf43f5e : 0x9f1239);
          mat.emissiveIntensity = isHovered ? 0.55 : 0.35;

        } else if (isHovered) {
          // Hovered Unselected Panel: Electric technical cyan highlight for instant feedback
          mat.color.setHex(0x0284c7);
          mat.roughness = 0.20;
          mat.metalness = 0.40;
          mat.emissive.setHex(0x0284c7);
          mat.emissiveIntensity = 0.45;
        } else {
          // Default Unselected Panel: 100% Original Factory Paint & Finish!
          const orig = mesh.userData.originalMaterial as THREE.MeshStandardMaterial;
          if (orig && orig.color) {
            mat.color.copy(orig.color);
            mat.roughness = orig.roughness ?? 0.15;
            mat.metalness = orig.metalness ?? 0.35;
            if (orig.map) mat.map = orig.map;
            if (orig.normalMap) mat.normalMap = orig.normalMap;
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
            mat.needsUpdate = true;
          } else if (mesh.userData.originalColor) {
            mat.color.copy(mesh.userData.originalColor);
            mat.roughness = mesh.userData.originalRoughness ?? 0.15;
            mat.metalness = mesh.userData.originalMetalness ?? 0.35;
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
            mat.needsUpdate = true;
          }
        }
      });
    });
  }, [selectedPanelIds, hoveredPanelId, ppfFinish, visualStyle, theme]);

  // Instant Light/Dark theme switch in minimalist mode WITHOUT reloading the GLB
  useEffect(() => {
    if (visualStyle !== 'minimalist') return;
    const isLight = theme === 'light';
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(isLight ? 0xfafafa : 0x09090b);
    }
    if (minimalEdgeMatRef.current) {
      minimalEdgeMatRef.current.color.setHex(isLight ? 0x52525b : 0xf4f4f5);
      minimalEdgeMatRef.current.opacity = isLight ? 0.24 : 0.36;
      minimalEdgeMatRef.current.needsUpdate = true;
    }
    if (minimalStaticMatRef.current) {
      minimalStaticMatRef.current.color.setHex(isLight ? 0xa1a1aa : 0x26262e);
      minimalStaticMatRef.current.needsUpdate = true;
    }
    if (minimalCoreMatRef.current) {
      minimalCoreMatRef.current.color.setHex(isLight ? 0x3f3f46 : 0x121216);
      minimalCoreMatRef.current.needsUpdate = true;
    }
    if (contactShadowMatRef.current) {
      const oldMap = contactShadowMatRef.current.map;
      contactShadowMatRef.current.map = createContactShadowTexture(isLight);
      contactShadowMatRef.current.needsUpdate = true;
      oldMap?.dispose();
    }
    updateMaterials();
  }, [theme, visualStyle, updateMaterials]);

  const updateMaterialsRef = useRef(updateMaterials);
  useEffect(() => {
    updateMaterialsRef.current = updateMaterials;
  }, [updateMaterials]);

  useEffect(() => {
    updateMaterials();
  }, [updateMaterials]);

  // Splits GLTF car paint mesh into clean discrete panels without cutting polygons
  const splitGLTFCarPaintIntoPanels = useCallback((paintMesh: THREE.Mesh): THREE.Group => {
    const panelGroup = new THREE.Group();
    panelGroup.name = 'GLTF_SplitPanels';

    const geom = paintMesh.geometry;
    const posAttr = geom.attributes.position;
    const normAttr = geom.attributes.normal;
    const uvAttr = geom.attributes.uv;
    const index = geom.index;

    const triCount = index ? index.count / 3 : posAttr.count / 3;

    // 1. Build disjoint-set (union-find) of triangles sharing edges
    const parent = new Int32Array(triCount);
    for (let i = 0; i < triCount; i++) parent[i] = i;

    const find = (i: number): number => {
      let curr = i;
      while (parent[curr] !== curr) {
        parent[curr] = parent[parent[curr]];
        curr = parent[curr];
      }
      return curr;
    };

    const union = (i: number, j: number) => {
      const rI = find(i);
      const rJ = find(j);
      if (rI !== rJ) parent[rI] = rJ;
    };

    const edgeMap = new Map<string, number>();
    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      const edges: [number, number][] = [
        [Math.min(i0, i1), Math.max(i0, i1)],
        [Math.min(i1, i2), Math.max(i1, i2)],
        [Math.min(i2, i0), Math.max(i2, i0)],
      ];

      for (const [a, b] of edges) {
        const key = `${a}_${b}`;
        const prev = edgeMap.get(key);
        if (prev !== undefined) {
          union(t, prev);
        } else {
          edgeMap.set(key, t);
        }
      }
    }

    // 2. Group triangles by root component
    const compMap = new Map<number, number[]>();
    for (let t = 0; t < triCount; t++) {
      const root = find(t);
      if (!compMap.has(root)) compMap.set(root, []);
      compMap.get(root)!.push(t);
    }

    // Detect coordinate orientation (SW4 along X, BMW M2 F87 along Y, Golf GTI & G87 along Z)
    let minCoordX = 999, maxCoordX = -999;
    let minCoordY = 999, maxCoordY = -999;
    let minCoordZ = 999, maxCoordZ = -999;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      if (x < minCoordX) minCoordX = x;
      if (x > maxCoordX) maxCoordX = x;
      if (y < minCoordY) minCoordY = y;
      if (y > maxCoordY) maxCoordY = y;
      if (z < minCoordZ) minCoordZ = z;
      if (z > maxCoordZ) maxCoordZ = z;
    }
    const dimX = maxCoordX - minCoordX;
    const dimY = maxCoordY - minCoordY;
    const dimZ = maxCoordZ - minCoordZ;
    const isXAxisLongitudinal = dimX > dimY && dimX > dimZ;
    const isYAxisLongitudinal = dimY > dimX && dimY > dimZ;
    const meshLowerName = (paintMesh.name || '').toLowerCase();
    const matLowerName = (
      Array.isArray(paintMesh.material)
        ? paintMesh.material[0]?.name || ''
        : (paintMesh.material as THREE.Material | null)?.name || ''
    ).toLowerCase();
    const isGti5dBodySplit = meshLowerName.includes('gti5d_body_split');
    const isGti5dDoor = meshLowerName.includes('gti5d_door_');
    const isGti5dTrunk = meshLowerName.includes('gti5d_trunk');
    const isGolfDoorFrameTrim = meshLowerName.includes('phong11sg1');
    const isGolfPianoBlackTrim = meshLowerName.includes('phong10sg1');
    const isGolfGlassOrLight =
      meshLowerName.includes('phong4sg1') ||
      meshLowerName.includes('phong5sg1') ||
      meshLowerName.includes('phong6sg1') ||
      meshLowerName.includes('phong13sg1');
    const isG87WindowOrLight =
      matLowerName === 'red_glass' ||
      (matLowerName.includes('m2coupeg87') &&
        (matLowerName.includes('window_material') ||
          matLowerName.includes('lighta_material') ||
          matLowerName.includes('lightemissivea_material')));
    const isSw4FrontDoor =
      meshLowerName.includes('toyota_fortuner_') &&
      (meshLowerName.includes('fl_door') || meshLowerName.includes('rf_door')) &&
      meshLowerName.includes('carpaint');
    const isSw4LightsSplit =
      meshLowerName.includes('toyota_fortuner_ex_lights') &&
      (meshLowerName.includes('light_glass') || meshLowerName.includes('ext_light'));
    const isSw4WindowsSplit =
      meshLowerName.includes('toyota_fortuner_ex_carpaint') &&
      meshLowerName.includes('windows_0');
    const isGenericGlassSplit =
      !isGolfGlassOrLight &&
      !isG87WindowOrLight &&
      !isSw4LightsSplit &&
      !isSw4WindowsSplit &&
      (meshLowerName.includes('glass') ||
        meshLowerName.includes('window') ||
        matLowerName.includes('glass') ||
        matLowerName.includes('window'));
    const isOpticalOrGlassSplit =
      isGolfGlassOrLight ||
      isG87WindowOrLight ||
      isSw4LightsSplit ||
      isSw4WindowsSplit ||
      isGenericGlassSplit;

    // 3. High-precision component classifier based on topological bounds
    const classifyComponent = (
      minX: number,
      maxX: number,
      minY: number,
      maxY: number,
      minZ: number,
      maxZ: number,
      cx: number,
      cy: number,
      cz: number
    ): string => {
      // BMW M2 G87 (bmw_m2_g87.glb) merged Window & Light meshes: separate headlights, taillights, and each window
      if (isG87WindowOrLight) {
        if (minZ > 1.45 && minY > 0.45) {
          return 'headlights';
        }
        if (maxZ < -1.75 && minY >= 0.62 && maxY <= 0.98) {
          return 'taillights';
        }
        if (matLowerName.includes('window_material')) {
          if (minZ > 0.10 && maxZ < 0.90 && minY >= 0.90 && Math.abs(cx) < 0.30) {
            return 'windshield';
          }
          if (minZ > -1.80 && maxZ < -1.15 && minY >= 1.00 && Math.abs(cx) < 0.30) {
            return 'rear_windshield';
          }
          if (minZ > -0.68 && maxZ < 0.45 && minY >= 0.88 && Math.abs(cx) > 0.55 && Math.abs(cx) < 0.82) {
            return cx > 0 ? 'window_front_left' : 'window_front_right';
          }
          if (minZ > -1.30 && maxZ < -0.62 && minY >= 0.95 && Math.abs(cx) > 0.55) {
            return cx > 0 ? 'window_rear_left' : 'window_rear_right';
          }
        }
        return '__static__';
      }

      // Toyota SW4 Front Doors: separate exterior painted Mirror Cap (mirrors) from Door Skin
      if (isSw4FrontDoor) {
        if (
          minX >= 0.03 &&
          maxX <= 0.30 &&
          minZ >= 0.24 &&
          maxZ <= 0.43 &&
          maxZ - minZ < 0.18 &&
          maxX - minX < 0.26
        ) {
          return 'mirrors';
        }
        return meshLowerName.includes('fl_door') ? 'door_front_left' : 'door_front_right';
      }

      // Toyota SW4 Merged Lights: separate Front Headlights (X < 1.50) from Rear Taillights (X > 3.50, Z > 1.40)
      if (isSw4LightsSplit) {
        if (maxX < 1.50) return 'headlights';
        if (minX > 3.50 && minZ > 1.40) return 'taillights';
        return '__static__';
      }

      // Toyota SW4 Merged Body Windows: separate Windshield (X < 2.20) and Rear Quarter Windows (X > 3.00)
      if (isSw4WindowsSplit) {
        if (maxX < 2.20) return 'windshield';
        if (minX > 3.00) return cy < 0 ? 'window_rear_left' : 'window_rear_right';
        return '__static__';
      }
      // Golf GTI MK7 5-Door (vw_golf_gti_mk7.glb) Doors: separate ONLY protruding exterior door handles (door_cups)
      // while keeping all flush door-skin triangles attached to the door panel
      if (isGti5dDoor) {
        const isFrontDoor = meshLowerName.includes('door_front_');
        const maxAbsX = Math.max(Math.abs(minX), Math.abs(maxX));
        const isHandle = isFrontDoor
          ? minY >= -0.22 && maxY <= 0.02 && minZ >= 0.485 && maxZ <= 0.560 && maxAbsX > 0.885
          : minY >= -1.14 && maxY <= -0.89 && minZ >= 0.530 && maxZ <= 0.595 && maxAbsX > 0.850;
        if (isHandle) {
          return 'door_cups';
        }
        if (meshLowerName.includes('door_front_left')) return 'door_front_left';
        if (meshLowerName.includes('door_front_right')) return 'door_front_right';
        if (meshLowerName.includes('door_rear_left')) return 'door_rear_left';
        return 'door_rear_right';
      }

      // Golf GTI MK7 5-Door Trunk: separate Rear Spoiler (rear_spoiler) from Rear Hatch (trunk)
      if (isGti5dTrunk) {
        if (minZ >= 0.85 && maxZ <= 1.08 && minY >= -1.72) {
          return 'rear_spoiler';
        }
        return 'trunk';
      }

      // Golf GTI MK7 5-Door (vw_golf_gti_mk7.glb) body shell in local Z-up, +Y-forward, -X=Left/Conductor
      if (isGti5dBodySplit) {
        if (minY > 0.75 && Math.abs(cx) > 0.60) {
          return cx < 0 ? 'fender_left' : 'fender_right';
        }
        if (cz > 0.90 && cy < -0.50 && Math.abs(cx) < 0.55) {
          return 'roof';
        }
        return cx < 0 ? 'quarter_left' : 'quarter_right';
      }

      // Golf GTI MK7 Piano Black exterior trim mesh (phong10SG1):
      // Isolate ONLY the exterior side mirror housings (carcasas de espejos retrovisores)
      if (isGolfPianoBlackTrim) {
        if (
          minY >= 0.77 &&
          maxY <= 0.94 &&
          minZ >= 0.51 &&
          maxZ <= 0.75 &&
          Math.abs(cx) > 0.82
        ) {
          return 'mirrors';
        }
        return '__static__';
      }

      // Golf GTI MK7 glass & optical meshes (phong4SG1, phong5SG1, phong6SG1, phong13SG1):
      // Separate front headlights, rear taillights, and each individual window/sunroof glass piece
      if (isGolfGlassOrLight) {
        if (minZ > 1.40) {
          return 'headlights';
        }
        if (maxZ < -1.50 && minY >= 0.60 && maxY <= 0.85) {
          return 'taillights';
        }
        if (maxZ < -1.50 && minY > 0.85 && maxY <= 1.18 && Math.abs(cx) < 0.30) {
          return 'rear_windshield';
        }
        if (minY > 1.19 && minZ > -0.75 && maxZ < 0.35 && Math.abs(cx) < 0.50) {
          return 'sunroof';
        }
        if (minZ > 0.20 && maxZ < 1.25 && Math.abs(cx) < 0.30 && maxY <= 1.23) {
          return 'windshield';
        }
        if (!meshLowerName.includes('phong6sg1') && minZ > -0.55 && maxZ < 0.90 && Math.abs(cx) > 0.50) {
          return cx > 0 ? 'window_front_left' : 'window_front_right';
        }
        if (!meshLowerName.includes('phong6sg1') && minZ > -1.35 && maxZ < -0.52 && Math.abs(cx) > 0.50) {
          return cx > 0 ? 'window_rear_left' : 'window_rear_right';
        }
        return '__static__';
      }

      // Golf GTI MK7 smooth black trim mesh: isolate ONLY the flat Piano Black B-Pillar vertical applique
      // and exclude all rubber window weatherstrips/seals (upper arch seal, lower horizontal beltline seal, rear rubber lip)
      if (isGolfDoorFrameTrim) {
        if (
          minY >= 0.84 &&
          maxY <= 1.23 &&
          maxY - minY > 0.30 &&
          minZ >= -0.57 &&
          maxZ <= -0.35 &&
          maxZ - minZ > 0.14 &&
          Math.abs(cx) > 0.50
        ) {
          return 'pillars_a_b';
        }
        return '__static__';
      }

      // 1. Toyota SW4 (Longitudinal X)
      if (isXAxisLongitudinal && meshLowerName.includes('toyota_fortuner_')) {
        if (cx >= 0.05 && cx <= 1.40 && cz > 1.50 && Math.abs(cy) < 0.85) return 'hood';
        if (cx < 0.65 && cz < 1.50) return 'bumper_front';
        if (cx >= 0.40 && cx <= 1.70 && Math.abs(cy) > 0.65) {
          return cy < 0 ? 'fender_left' : 'fender_right';
        }
        // Rear quarter panels extend back along both sides above the rear bumper (|cy| > 0.55, cz > 1.35)
        if (cx >= 1.35 && (cx <= 3.80 || (Math.abs(cy) > 0.55 && cz > 1.35))) {
          return cy < 0 ? 'quarter_left' : 'quarter_right';
        }
        // Roof shark-fin / upper roof strip
        if (cz > 2.20 && Math.abs(cy) < 0.40) return 'roof';
        // Upper rear tailgate / hatch panels inside EX_CARPAINT (centered, above bumper)
        if (cx > 4.00 && Math.abs(cy) < 0.40 && cz > 1.55) return 'trunk';
        if (cx > 3.80) return 'bumper_rear';
        return cx > 2.0 ? 'bumper_rear' : 'bumper_front';
      }

      // 2. BMW M2 F87 (Longitudinal Y)
      if (isYAxisLongitudinal && meshLowerName.includes('m2firby_')) {
        if (cz > 1.25 && Math.abs(cx) < 0.60) return 'roof';
        if (cz < 0.45 && maxZ < 0.52 && Math.abs(cx) > 0.60) return 'rocker_panels';
        if (cz < 0.40) return 'rocker_panels';
        if (cx > 0.35) return 'quarter_left';
        if (cx < -0.35) return 'quarter_right';
        return cy > 0 ? 'quarter_left' : 'quarter_right';
      }

      // 3. Golf GTI MK7 / BMW M2 G87 (Longitudinal Z, +Z = Front, +X = Left / Conductor, -X = Right / Acompañante)
      const isKnownZModel =
        meshLowerName.includes('phong2sg1') ||
        matLowerName.includes('m2coupeg87');

      // Universal zero-config fallback for ANY future .glb model (auto-handles X, Y, or Z longitudinal axes)
      if (!isKnownZModel) {
        const spanX = Math.max(dimX, 0.001);
        const spanY = Math.max(dimY, 0.001);
        const spanZ = Math.max(dimZ, 0.001);
        let uCenter: number, uSpan: number, vCenter: number, wCenter: number, wMin: number, wMax: number;
        if (isYAxisLongitudinal) {
          // Z-up, +Y-forward, -X=Left/Conductor (standard Blender/GTA export like Peugeot 207)
          uCenter = -(((cx - minCoordX) / spanX) * 2 - 1);
          uSpan = ((maxX - minX) / spanX) * 2;
          vCenter = (cz - minCoordZ) / spanZ;
          wCenter = (cy - minCoordY) / spanY;
          wMin = (minY - minCoordY) / spanY;
          wMax = (maxY - minCoordY) / spanY;
        } else if (isXAxisLongitudinal) {
          uCenter = -(((cy - minCoordY) / spanY) * 2 - 1);
          uSpan = ((maxY - minY) / spanY) * 2;
          vCenter = (cz - minCoordZ) / spanZ;
          wCenter = 1 - (cx - minCoordX) / spanX;
          wMin = 1 - (maxX - minCoordX) / spanX;
          wMax = 1 - (minX - minCoordX) / spanX;
        } else {
          uCenter = ((cx - minCoordX) / spanX) * 2 - 1;
          uSpan = ((maxX - minX) / spanX) * 2;
          vCenter = (cy - minCoordY) / spanY;
          wCenter = (cz - minCoordZ) / spanZ;
          wMin = (minZ - minCoordZ) / spanZ;
          wMax = (maxZ - minCoordZ) / spanZ;
        }
        if (isGenericGlassSplit) {
          return classifyNormalizedGlass(uCenter, vCenter, wCenter);
        }
        return classifyNormalizedPanel(uCenter, vCenter, wCenter, wMin, wMax, uSpan);
      }

      const isG87Paint = matLowerName.includes('m2coupeg87');
      const widthX = maxX - minX;
      // Side Mirror Caps inside G87 Paint_Material1 (|X| > 0.86, Y[0.82..1.08], Z[0.15..0.60])
      if (
        isG87Paint &&
        Math.abs(cx) > 0.86 &&
        minY >= 0.82 &&
        maxY <= 1.08 &&
        minZ >= 0.15 &&
        maxZ <= 0.60
      ) {
        return 'mirrors';
      }
      // Rear spoiler / Clubsport wing / G87 ducktail
      if (
        (cz < -1.45 && cy > 1.15 && Math.abs(cx) < 0.60) ||
        (isG87Paint && cz < -2.05 && minY >= 0.86 && maxY <= 1.10 && Math.abs(cx) < 0.65)
      ) {
        return 'rear_spoiler';
      }
      // Roof panel
      if (cz > -1.55 && cz < -0.50 && cy > 1.18 && Math.abs(cx) < 0.60) return 'roof';
      // Rear bumper (must run BEFORE trunk so wide/low rear bumpers never merge into trunk)
      if (cz < -1.45 && (cy < 0.45 || (minY < 0.35 && widthX > 1.45))) return 'bumper_rear';
      // Trunk / Hatch / Portón Trasero (centered around X=0, narrower than full bumper)
      if (cz < -1.65 && cy > 0.45 && Math.abs(cx) < 0.30 && widthX <= 1.45) return 'trunk';
      // Rear bumper fallback for secondary rear bumper pieces
      if (cz < -1.45 && cy < 0.68) return 'bumper_rear';
      // Front fenders MUST run BEFORE hood (and hood requires centered |cx| < 0.35)
      if (cz >= 0.60 && cz <= 1.80 && cy >= 0.10 && minZ > 0.55 && Math.abs(cx) > 0.45) {
        return cx > 0 ? 'fender_left' : 'fender_right';
      }
      // Hood (Capot) — centered symmetrically around X=0
      if (cz > 0.70 && cy > 0.48 && Math.abs(cx) < 0.35) return 'hood';
      // Front bumper
      if (cz > 1.40 && cy < 0.65) return 'bumper_front';
      // Door handles (Manijas de puerta independientes de la chapa de la puerta)
      if (
        minY >= 0.68 &&
        maxY <= 0.84 &&
        maxY - minY < 0.09 &&
        minZ >= -0.60 &&
        maxZ <= -0.20 &&
        Math.abs(cx) > 0.80
      ) {
        return 'door_cups';
      }
      // Rocker panels / side skirts on G87 (low Y < 0.56 along sides, independent from rear quarters)
      if (isG87Paint && maxY <= 0.56 && minY < 0.20 && Math.abs(cx) > 0.75) {
        return 'rocker_panels';
      }
      // Rear Quarters & side body frame
      if (minZ < -0.65) {
        return cx > 0 ? 'quarter_left' : 'quarter_right';
      }
      // Front Doors (cx > 0 is Left / Conductor, cx < 0 is Right / Acompañante)
      if (maxY <= 1.02 && minZ >= -0.65 && maxZ <= 0.95) {
        return cx > 0 ? 'door_front_left' : 'door_front_right';
      }
      return cz > 0 ? 'bumper_front' : 'bumper_rear';
    };

    // 4. Map triangles to panel IDs
    const panelTriangles = new Map<string, number[]>();

    compMap.forEach((tris) => {
      let minX = 999, maxX = -999;
      let minY = 999, maxY = -999;
      let minZ = 999, maxZ = -999;

      for (const t of tris) {
        for (let v = 0; v < 3; v++) {
          const vi = index ? index.getX(t * 3 + v) : t * 3 + v;
          const x = posAttr.getX(vi);
          const y = posAttr.getY(vi);
          const z = posAttr.getZ(vi);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
      }

      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const cz = (minZ + maxZ) / 2;

      const panelId = classifyComponent(minX, maxX, minY, maxY, minZ, maxZ, cx, cy, cz);

      if (!panelTriangles.has(panelId)) {
        panelTriangles.set(panelId, []);
      }
      const arr = panelTriangles.get(panelId)!;
      for (const t of tris) {
        arr.push(t);
      }
    });

    // 5. Construct discrete BufferGeometry and Mesh for each panel
    panelTriangles.forEach((tris, panelId) => {
      const pCount = tris.length;
      const newPos = new Float32Array(pCount * 9);
      const newNorm = normAttr ? new Float32Array(pCount * 9) : null;
      const newUV = uvAttr ? new Float32Array(pCount * 6) : null;

      for (let dt = 0; dt < pCount; dt++) {
        const t = tris[dt];
        const i0 = index ? index.getX(t * 3) : t * 3;
        const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
        const vertIndices = [i0, i1, i2];

        for (let v = 0; v < 3; v++) {
          const vi = vertIndices[v];
          newPos[(dt * 3 + v) * 3] = posAttr.getX(vi);
          newPos[(dt * 3 + v) * 3 + 1] = posAttr.getY(vi);
          newPos[(dt * 3 + v) * 3 + 2] = posAttr.getZ(vi);

          if (normAttr && newNorm) {
            newNorm[(dt * 3 + v) * 3] = normAttr.getX(vi);
            newNorm[(dt * 3 + v) * 3 + 1] = normAttr.getY(vi);
            newNorm[(dt * 3 + v) * 3 + 2] = normAttr.getZ(vi);
          }

          if (uvAttr && newUV) {
            newUV[(dt * 3 + v) * 2] = uvAttr.getX(vi);
            newUV[(dt * 3 + v) * 2 + 1] = uvAttr.getY(vi);
          }
        }
      }

      const pGeom = new THREE.BufferGeometry();
      pGeom.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
      if (newNorm) pGeom.setAttribute('normal', new THREE.BufferAttribute(newNorm, 3));
      else pGeom.computeVertexNormals();
      if (newUV) pGeom.setAttribute('uv', new THREE.BufferAttribute(newUV, 2));

      // Clone authentic factory car paint material or specialized optical/glass finish
      let sourceMat = paintMesh.material as THREE.MeshStandardMaterial;
      if (isOpticalOrGlassSplit) {
        if (panelId === 'headlights') {
          sourceMat = new THREE.MeshStandardMaterial({
            color: 0x0c0e14,
            roughness: 0.08,
            metalness: 0.45,
          });
        } else if (panelId === 'taillights') {
          sourceMat = new THREE.MeshStandardMaterial({
            color: 0x33050a,
            roughness: 0.12,
            metalness: 0.35,
          });
        } else {
          sourceMat = new THREE.MeshStandardMaterial({
            color: 0x050609,
            roughness: 0.03,
            metalness: 0.20,
          });
        }
      }
      const panelMat = sourceMat ? sourceMat.clone() : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0.3 });

      const pMesh = new THREE.Mesh(pGeom, panelMat);
      pMesh.name = `panel_${panelId}`;
      pMesh.castShadow = true;
      pMesh.receiveShadow = true;

      if (panelId === '__static__') {
        pMesh.userData = { isPanel: false };
        panelGroup.add(pMesh);
        return;
      }

      pMesh.userData = {
        panelId,
        isPanel: true,
        originalMaterial: sourceMat,
        originalColor: sourceMat && sourceMat.color ? sourceMat.color.clone() : new THREE.Color(0xffffff),
        originalRoughness: sourceMat?.roughness ?? 0.15,
        originalMetalness: sourceMat?.metalness ?? 0.35,
      };

      panelGroup.add(pMesh);

      if (!panelRegistrationsRef.current.has(panelId)) {
        panelRegistrationsRef.current.set(panelId, []);
      }
      panelRegistrationsRef.current.get(panelId)!.push({ mesh: pMesh });
      interactiveMeshesRef.current.push(pMesh);
    });

    return panelGroup;
  }, []);

  // Main Three.js Scene Setup & Model Loading
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isMinimal = visualStyle === 'minimalist';
    const isLightInit = themeRef.current === 'light';
    const v3dConfig = getVehicle3DConfig(vehicleModelPath);

    // 1. Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(
      isMinimal ? (isLightInit ? 0xfafafa : 0x09090b) : 0x07090e
    );
    sceneRef.current = scene;

    // 2. Camera (auto-adapt distance on narrow/portrait mobile viewports + per-category multiplier)
    const initialAspect = container.clientWidth / Math.max(container.clientHeight, 1);
    const portraitDistScale = initialAspect < 1.2 ? Math.min(1.65, 1.28 / Math.max(initialAspect, 0.72)) : 1.0;
    const totalDistScale = portraitDistScale * v3dConfig.camera.distanceMultiplier;
    const camera = new THREE.PerspectiveCamera(38, initialAspect, 0.1, 100);
    camera.position.set(3.9 * totalDistScale, 1.9 * totalDistScale, 3.9 * totalDistScale);
    cameraRef.current = camera;

    // 3. Renderer (minimalist mode disables shadows & tone mapping for crisp whites & 60fps)
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    if (isMinimal) {
      renderer.shadowMap.enabled = false;
      renderer.toneMapping = THREE.NoToneMapping;
    } else {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false; // Car is static: bake shadow map once after load
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
    }
    rendererRef.current = renderer;
    container.appendChild(renderer.domElement);

    // 4. OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.target.set(0, v3dConfig.camera.targetY, 0); // Visual center of car per category/model
    controls.maxPolarAngle = Math.PI / 2 - 0.02; // Never clip under floor
    controls.minDistance = 2.0;
    controls.maxDistance = 12.5;
    controlsRef.current = controls;

    // 5. Lighting & Ground
    if (isMinimal) {
      // Lightweight architectural clay lighting (zero shadow passes)
      const hemi = new THREE.HemisphereLight(0xffffff, 0xd4d4d8, 1.05);
      scene.add(hemi);

      const keyDir = new THREE.DirectionalLight(0xffffff, 0.85);
      keyDir.position.set(5, 8, 5);
      scene.add(keyDir);

      const rimDir = new THREE.DirectionalLight(0xffffff, 0.45);
      rimDir.position.set(-5, 4, -5);
      scene.add(rimDir);

      // Soft contact shadow plane (2 triangles) so the car rests cleanly on white or black
      const shadowGeo = new THREE.PlaneGeometry(5.6, 5.6);
      const shadowMat = new THREE.MeshBasicMaterial({
        map: createContactShadowTexture(isLightInit),
        transparent: true,
        depthWrite: false,
      });
      contactShadowMatRef.current = shadowMat;
      const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.y = 0.002;
      scene.add(shadowPlane);

      minimalEdgeMatRef.current = new THREE.LineBasicMaterial({
        color: isLightInit ? 0x52525b : 0xf4f4f5,
        transparent: true,
        opacity: isLightInit ? 0.24 : 0.36,
      });
      minimalStaticMatRef.current = new THREE.MeshLambertMaterial({
        color: isLightInit ? 0xa1a1aa : 0x26262e,
        side: THREE.DoubleSide,
      });
      minimalCoreMatRef.current = new THREE.MeshBasicMaterial({
        color: isLightInit ? 0x3f3f46 : 0x121216,
      });
    } else {
      // Balanced Neutral White Technical Studio Lighting
      const ambientLight = new THREE.AmbientLight(0xffffff, 1.0);
      scene.add(ambientLight);

      const keySpot = new THREE.SpotLight(0xffffff, 1.8);
      keySpot.position.set(5.0, 7.0, 5.0);
      keySpot.angle = Math.PI / 4;
      keySpot.penumbra = 0.6;
      keySpot.castShadow = true;
      keySpot.shadow.mapSize.width = 1024;
      keySpot.shadow.mapSize.height = 1024;
      scene.add(keySpot);

      const fillLight1 = new THREE.DirectionalLight(0xffffff, 1.1);
      fillLight1.position.set(-5, 4.5, -4);
      scene.add(fillLight1);

      const fillLight2 = new THREE.DirectionalLight(0xffffff, 0.9);
      fillLight2.position.set(0, 5, -5);
      scene.add(fillLight2);

      const frontFill = new THREE.DirectionalLight(0xffffff, 0.9);
      frontFill.position.set(0, 3, 5);
      scene.add(frontFill);

      // Technical Circular Turntable Floor
      const floorGeo = new THREE.CylinderGeometry(3.6, 3.6, 0.06, 64);
      const floorMat = new THREE.MeshStandardMaterial({
        color: 0x0a0d14,
        roughness: 0.45,
        metalness: 0.75,
      });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.position.y = -0.03;
      floorMesh.receiveShadow = true;
      scene.add(floorMesh);

      // Subtle radial concentric ring marker on floor
      const ringGeo = new THREE.RingGeometry(2.7, 2.73, 64);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x1e293b, side: THREE.DoubleSide });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.002;
      scene.add(ringMesh);
    }

    // Load authentic GLB Model
    setIsLoading(true);
    setLoadError(null);
    panelRegistrationsRef.current.clear();
    interactiveMeshesRef.current = [];

    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/draco/');

    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(
      vehicleModelPath,
      (gltf) => {
        const car = gltf.scene;
        carModelRef.current = car;

        // Auto-scale model to realistic automotive length (~4.4m) if exported in cm/mm or scaled down
        const rawBox = new THREE.Box3().setFromObject(car);
        const rawSize = rawBox.getSize(new THREE.Vector3());
        const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z);
        if (maxDim > 0 && (maxDim < 1.0 || maxDim > 8.0)) {
          const targetLength = 4.45;
          const factor = targetLength / maxDim;
          car.scale.multiplyScalar(factor);
          car.updateMatrixWorld(true);
        }

        // Center car flush on turntable floor y = 0
        const realBox = new THREE.Box3().setFromObject(car);
        const center = realBox.getCenter(new THREE.Vector3());
        car.position.x -= center.x;
        car.position.y -= realBox.min.y; // Sit flush on floor y=0
        car.position.z -= center.z;

        // Process materials and split car paint into clean discrete body panels
        const paintMeshesToSplit: THREE.Mesh[] = [];

        // Helper to register individual isolated body panels
        const registerPanelMesh = (mesh: THREE.Mesh, panelId: string) => {
          mesh.castShadow = true;
          mesh.receiveShadow = true;

          const origMat = mesh.material as THREE.MeshStandardMaterial;
          const clonedMat = origMat ? origMat.clone() : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0.3 });
          mesh.material = clonedMat;

          mesh.userData = {
            panelId,
            isPanel: true,
            originalMaterial: origMat,
            originalColor: origMat && origMat.color ? origMat.color.clone() : new THREE.Color(0xffffff),
            originalRoughness: origMat?.roughness ?? 0.15,
            originalMetalness: origMat?.metalness ?? 0.35,
          };

          if (!panelRegistrationsRef.current.has(panelId)) {
            panelRegistrationsRef.current.set(panelId, []);
          }
          panelRegistrationsRef.current.get(panelId)!.push({ mesh });
          interactiveMeshesRef.current.push(mesh);
        };

        car.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const name = (mesh.name || '').toLowerCase();

            // 0. Standardized Canonical Naming (`armorcut_<panelId>`) — zero-config for all future models
            const canonicalPanelId = resolveCanonicalPanelId(name);
            if (canonicalPanelId) {
              registerPanelMesh(mesh, canonicalPanelId);
              return;
            }

            // 1. Discard non-PPF internal details (engine, interior, mechanical, chassis, exhaust, screws)
            const extraDiscard = v3dConfig.extraDiscardKeywords || [];
            if (
              STANDARD_MATERIAL_KEYWORDS.discard.some((kw) => name.includes(kw)) ||
              extraDiscard.some((kw) => name.includes(kw)) ||
              (name.includes('polysurface') && name.includes('silver'))
            ) {
              mesh.visible = false;
              return;
            }

            // 1a. Golf GTI MK7 5-Door (vw_golf_gti_mk7.glb) Pre-Tagged Exterior Panels & Glass
            if (name.startsWith('gti5d_')) {
              const glassMat = () =>
                new THREE.MeshStandardMaterial({ color: 0x050609, roughness: 0.03, metalness: 0.20 });
              if (name.includes('gti5d_hood')) { registerPanelMesh(mesh, 'hood'); return; }
              if (name.includes('gti5d_bumper_front')) { registerPanelMesh(mesh, 'bumper_front'); return; }
              if (name.includes('gti5d_bumper_rear')) { registerPanelMesh(mesh, 'bumper_rear'); return; }
              if (name.includes('gti5d_trunk')) { paintMeshesToSplit.push(mesh); return; }
              if (name.includes('gti5d_door_')) { paintMeshesToSplit.push(mesh); return; }
              if (name.includes('gti5d_mirrors')) { registerPanelMesh(mesh, 'mirrors'); return; }
              if (name.includes('gti5d_body_split')) { paintMeshesToSplit.push(mesh); return; }
              if (name.includes('gti5d_headlights')) {
                mesh.material = new THREE.MeshStandardMaterial({ color: 0x0c0e14, roughness: 0.08, metalness: 0.45 });
                registerPanelMesh(mesh, 'headlights');
                return;
              }
              if (name.includes('gti5d_taillights')) {
                mesh.material = new THREE.MeshStandardMaterial({ color: 0x33050a, roughness: 0.12, metalness: 0.35 });
                registerPanelMesh(mesh, 'taillights');
                return;
              }
              if (name.includes('gti5d_windshield')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'windshield'); return; }
              if (name.includes('gti5d_sunroof')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'sunroof'); return; }
              if (name.includes('gti5d_rear_windshield')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'rear_windshield'); return; }
              if (name.includes('gti5d_window_front_left')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'window_front_left'); return; }
              if (name.includes('gti5d_window_front_right')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'window_front_right'); return; }
              if (name.includes('gti5d_window_rear_left')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'window_rear_left'); return; }
              if (name.includes('gti5d_window_rear_right')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'window_rear_right'); return; }
            }

            // 1b. Golf GTI MK7 Rear Bumper Lower Reflectors (Static non-selectable reflectors)
            if (name.includes('bumperr_seta') && (name.includes('phong4sg1') || name.includes('phong5sg1'))) {
              mesh.material = new THREE.MeshStandardMaterial({
                color: 0x33050a,
                roughness: 0.15,
                metalness: 0.30,
              });
              mesh.userData = { isPanel: false };
              return;
            }

            // 1c. Golf GTI MK7 Merged Glass & Optical Meshes: route to topological splitter
            // so headlights, taillights, windshield, sunroof, rear windshield, and each side window are independent
            if (
              name.includes('phong4sg1') ||
              name.includes('phong5sg1') ||
              name.includes('phong6sg1') ||
              name.includes('phong13sg1')
            ) {
              paintMeshesToSplit.push(mesh);
              return;
            }

            // 1d. BMW M2 G87 (bmw_m2_g87.glb) Material-Based Routing (Carbon Roof, Paint, Merged Windows & Lights)
            const matName = (
              Array.isArray(mesh.material)
                ? mesh.material[0]?.name || ''
                : (mesh.material as THREE.Material | null)?.name || ''
            ).toLowerCase();
            if (matName === 'red_glass') {
              paintMeshesToSplit.push(mesh);
              return;
            }
            if (matName.includes('m2coupeg87')) {
              if (matName.includes('carbon2_material')) { registerPanelMesh(mesh, 'roof'); return; }
              if (
                matName.includes('paint_material') ||
                matName.includes('window_material') ||
                matName.includes('lighta_material') ||
                matName.includes('lightemissivea_material')
              ) {
                paintMeshesToSplit.push(mesh);
                return;
              }
            }

            // 1e. BMW M2 F87 (bmw_m2.glb) Individual Windows & Non-Selectable Reflectors/Mirror Glass
            if (name.includes('m2firby_')) {
              const glassMat = () =>
                new THREE.MeshStandardMaterial({ color: 0x050609, roughness: 0.03, metalness: 0.20 });
              if (name.includes('doorglass_l')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'window_front_left'); return; }
              if (name.includes('doorglass_r')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'window_front_right'); return; }
              if (name.includes('sideglass_l')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'window_rear_left'); return; }
              if (name.includes('sideglass_r')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'window_rear_right'); return; }
              if (name.includes('backlight_toner')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'rear_windshield'); return; }
              if (name.includes('xyeta_m2firby_nadpisi_0')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'windshield'); return; }
              if (name.includes('bumper_r_m2firby_red_glass')) {
                mesh.material = new THREE.MeshStandardMaterial({ color: 0x33050a, roughness: 0.15, metalness: 0.30 });
                mesh.userData = { isPanel: false };
                return;
              }
              if (name.includes('mirror_') && !name.includes('m2firby_body_0')) {
                mesh.userData = { isPanel: false };
                return;
              }
            }

            // 1f. Toyota SW4 (toyota_sw4.glb) Individual Windows, Split Lights, Mirror Lenses & Front Door Mirror Separation
            if (name.includes('toyota_fortuner_')) {
              const glassMat = () =>
                new THREE.MeshStandardMaterial({ color: 0x050609, roughness: 0.03, metalness: 0.20 });
              // Block reflective mirror glass lenses and door mirror turn signal blinkers
              if (name.includes('_mirror_0') || ((name.includes('fl_door') || name.includes('rf_door')) && name.includes('light_glass'))) {
                mesh.userData = { isPanel: false };
                return;
              }
              // Tailgate taillights (NOT headlights)
              if (name.includes('bootdoor') && (name.includes('light_glass') || name.includes('ext_light'))) {
                mesh.material = new THREE.MeshStandardMaterial({ color: 0x33050a, roughness: 0.12, metalness: 0.35 });
                registerPanelMesh(mesh, 'taillights');
                return;
              }
              // Merged front/rear lights -> topological splitter
              if (name.includes('ex_lights') && (name.includes('light_glass') || name.includes('ext_light'))) {
                paintMeshesToSplit.push(mesh);
                return;
              }
              // Individual windows
              if (name.includes('fl_door') && name.includes('windows_0')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'window_front_left'); return; }
              if (name.includes('rf_door') && name.includes('windows_0')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'window_front_right'); return; }
              if (name.includes('rl_door') && name.includes('windows_0')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'window_rear_left'); return; }
              if (name.includes('rr_door') && name.includes('windows_0')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'window_rear_right'); return; }
              if (name.includes('bootdoor') && name.includes('windows_0')) { mesh.material = glassMat(); registerPanelMesh(mesh, 'rear_windshield'); return; }
              if (name.includes('ex_carpaint') && name.includes('windows_0')) { paintMeshesToSplit.push(mesh); return; }
            }

            // 2. Windows & Glass: Standardize to G87 Studio Blackout Glass (High Gloss, Zero Cabin Glare)
            const isWindowGlass =
              !name.includes('light') &&
              !name.includes('lamp') &&
              !name.includes('red_glass') &&
              (name.includes('window') ||
                name.includes('glass') ||
                name.includes('windshield') ||
                name.includes('backlight') ||
                name.includes('doorglass') ||
                name.includes('sideglass') ||
                name.includes('toner'));

            if (isWindowGlass) {
              // If this is a large merged multi-window mesh on a generic/new model, route to normalized splitter
              mesh.geometry.computeBoundingBox();
              const gBox = mesh.geometry.boundingBox;
              const gSpan = gBox
                ? Math.max(
                    gBox.max.x - gBox.min.x,
                    gBox.max.y - gBox.min.y,
                    gBox.max.z - gBox.min.z
                  )
                : 0;
              if (
                gSpan > 1.8 &&
                !name.includes('m2firby_') &&
                !name.includes('toyota_fortuner_') &&
                !name.startsWith('gti5d_')
              ) {
                paintMeshesToSplit.push(mesh);
                return;
              }
              mesh.material = new THREE.MeshStandardMaterial({
                color: 0x050609, // Pitch black blackout tint
                roughness: 0.03,
                metalness: 0.20,
              });
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              return;
            }

            // 3. Taillights: Standardize to G87 Shadowline Smoked Ruby Red
            const isTaillight =
              name.includes('taillight') ||
              name.includes('red_glass') ||
              name.includes('breaklight') ||
              name.includes('bootlight') ||
              name.includes('tailight') ||
              name.includes('chmsl') ||
              name.includes('reverselight');

            if (isTaillight) {
              mesh.material = new THREE.MeshStandardMaterial({
                color: 0x33050a, // Dark smoked ruby
                roughness: 0.12,
                metalness: 0.35,
              });
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              if (!name.includes('chmsl')) {
                registerPanelMesh(mesh, 'taillights');
              }
              return;
            }

            // 4. Headlights: Standardize to G87 Shadowline Smoked Black Optical Housing
            const isHeadlight =
              name.includes('headlight') ||
              name.includes('headlamp') ||
              name.includes('runninglight') ||
              name.includes('foglight') ||
              name.includes('lightglass') ||
              name.includes('light_max') ||
              name.includes('ext_light') ||
              name.includes('lighta_material1');

            if (isHeadlight) {
              const shadowlineMat = new THREE.MeshStandardMaterial({
                color: 0x0c0e14, // Deep obsidian shadowline
                roughness: 0.08,
                metalness: 0.45,
              });
              mesh.material = shadowlineMat;
              mesh.castShadow = true;
              mesh.receiveShadow = true;

              // Register as interactive PPF protection panel
              registerPanelMesh(mesh, 'headlights');
              return;
            }

            // 5. BMW M2 F87 (bmw_m2.glb) Isolated Painted Body Meshes ONLY (exclude black rubber trim & interior cards)
            if (name.includes('m2firby_hood') && name.includes('m2firby_body_0')) { registerPanelMesh(mesh, 'hood'); return; }
            if (name.includes('m2firby_bumper_f') && name.includes('m2firby_body_0')) { registerPanelMesh(mesh, 'bumper_front'); return; }
            if (name.includes('m2firby_bumper_r') && name.includes('m2firby_body_0')) { registerPanelMesh(mesh, 'bumper_rear'); return; }
            if (name.includes('m2firby_door_l') && name.includes('m2firby_body_0')) { registerPanelMesh(mesh, 'door_front_left'); return; }
            if (name.includes('m2firby_door_r') && name.includes('m2firby_body_0')) { registerPanelMesh(mesh, 'door_front_right'); return; }
            if (name.includes('m2firby_fender_l') && name.includes('m2firby_body_0')) { registerPanelMesh(mesh, 'fender_left'); return; }
            if (name.includes('m2firby_fender_r') && name.includes('m2firby_body_0')) { registerPanelMesh(mesh, 'fender_right'); return; }
            if (name.includes('m2firby_trunk') && name.includes('m2firby_body_0')) { registerPanelMesh(mesh, 'trunk'); return; }
            if (name.includes('m2firby_mirror') && name.includes('m2firby_body_0')) { registerPanelMesh(mesh, 'mirrors'); return; }
            if (name.includes('m2firby_body_m2firby_body_0')) { paintMeshesToSplit.push(mesh); return; }

            // 6. Toyota SW4 Isolated Doors (front doors split mirror cap from door skin) / Trunk / Roof / Split Body
            if ((name.includes('fl_door') || name.includes('rf_door')) && name.includes('carpaint')) {
              paintMeshesToSplit.push(mesh);
              return;
            }
            if (name.includes('rl_door') && name.includes('carpaint')) { registerPanelMesh(mesh, 'door_rear_left'); return; }
            if (name.includes('rr_door') && name.includes('carpaint')) { registerPanelMesh(mesh, 'door_rear_right'); return; }
            if (name.includes('bootdoor') && name.includes('carpaint')) { registerPanelMesh(mesh, 'trunk'); return; }
            if (name.includes('roof') && name.includes('carpaint')) { registerPanelMesh(mesh, 'roof'); return; }
            if (name.includes('carpaint_dmtab') && (name.includes('ext_carpaint') || name.includes('carpaint_0'))) {
              paintMeshesToSplit.push(mesh);
              return;
            }

            // 7. BMW M2 G87 (bmw_m2_g87.glb)
            if (name.includes('carbon1_geo_loda')) { registerPanelMesh(mesh, 'roof'); return; }
            if (name.includes('paint_geo_loda') || name.includes('paint_material')) { paintMeshesToSplit.push(mesh); return; }

            // 8. Golf GTI MK7 (golf_gti_mk7.glb) & Standardized Generic Paint Meshes for future models
            const extraPaint = v3dConfig.extraPaintKeywords || [];
            const isGenericStandardPaint =
              (STANDARD_MATERIAL_KEYWORDS.paint.some((kw) => name.includes(kw) || matName.includes(kw)) ||
                extraPaint.some((kw) => name.includes(kw) || matName.includes(kw))) &&
              !STANDARD_MATERIAL_KEYWORDS.paintExclude.some((kw) => name.includes(kw)) &&
              !name.includes('phong3');

            if (
              name.includes('phong2sg1') ||
              name.includes('phong10sg1') ||
              name.includes('phong11sg1') ||
              isGenericStandardPaint
            ) {
              paintMeshesToSplit.push(mesh);
              return;
            }

            // Golf GTI MK7 Reflective Mirror Lens (el espejo como tal — NO seleccionable)
            if (name.includes('phong16sg1')) {
              mesh.userData = { isPanel: false };
              return;
            }

            // Side Mirrors (Generic)
            if (name.includes('mirror') && !name.includes('in_mirror') && !name.includes('rearview') && !name.includes('glass')) {
              registerPanelMesh(mesh, 'mirrors');
              return;
            }

            // NOTE: All other meshes (wheels, tires, carbon fiber, emblems, exhausts) RETAIN THEIR ORIGINAL FACTORY MATERIALS!
          }
        });

        // Split paint meshes into clean discrete body panels
        paintMeshesToSplit.forEach((paintMesh) => {
          const splitGroup = splitGLTFCarPaintIntoPanels(paintMesh);
          paintMesh.visible = false;
          paintMesh.parent?.add(splitGroup);
        });

        // Apply lightweight Clay + Technical Line-Art styling in minimalist mode (0 PBR textures!)
        if (isMinimal && minimalStaticMatRef.current && minimalEdgeMatRef.current) {
          const staticMat = minimalStaticMatRef.current;
          const edgeMat = minimalEdgeMatRef.current;
          const isLightNow = themeRef.current === 'light';

          car.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (!m.isMesh || !m.visible) return;
            m.castShadow = false;
            m.receiveShadow = false;

            if (m.userData?.isPanel) {
              m.material = new THREE.MeshLambertMaterial({
                color: isLightNow ? 0xececf0 : 0x3c3c46,
                side: THREE.DoubleSide,
              });
              // Weld duplicate vertices & deduplicate double-sided/coplanar triangles on a temp geometry
              // before computing EdgesGeometry so panels like Golf Clubsport doors never draw internal diagonals
              const posAttr = m.geometry.getAttribute('position');
              if (posAttr) {
                const posOnly = new THREE.BufferGeometry();
                posOnly.setAttribute('position', posAttr.clone());
                if (m.geometry.index) {
                  posOnly.setIndex(m.geometry.index.clone());
                }
                const welded = mergeVertices(posOnly, 1e-3);
                const wIdx = welded.getIndex();
                if (wIdx) {
                  const seenTris = new Set<string>();
                  const cleanIndices: number[] = [];
                  for (let i = 0; i < wIdx.count; i += 3) {
                    const a = wIdx.getX(i);
                    const b = wIdx.getX(i + 1);
                    const c = wIdx.getX(i + 2);
                    if (a === b || b === c || c === a) continue;
                    const sorted = [a, b, c].sort((x, y) => x - y);
                    const triKey = `${sorted[0]}_${sorted[1]}_${sorted[2]}`;
                    if (seenTris.has(triKey)) continue;
                    seenTris.add(triKey);
                    cleanIndices.push(a, b, c);
                  }
                  welded.setIndex(cleanIndices);
                }
                const edgesGeo = new THREE.EdgesGeometry(welded, 35);
                posOnly.dispose();
                welded.dispose();
                const lines = new THREE.LineSegments(edgesGeo, edgeMat);
                lines.userData = { isPanel: false };
                lines.raycast = () => {};
                m.add(lines);
              }
            } else {
              m.material = staticMat;
            }
          });
        }

        scene.add(car);

        // Minimalist 12-triangle solid inner chassis/wheel-well occluder (driven by Vehicle3DConfig per category/model)
        if (isMinimal && minimalCoreMatRef.current && v3dConfig.occluder.enabled) {
          const finalBox = new THREE.Box3().setFromObject(car);
          const finalSize = finalBox.getSize(new THREE.Vector3());
          const finalCenter = finalBox.getCenter(new THREE.Vector3());
          const { widthRatio, heightRatio, lengthRatio, yCenterRatio } = v3dConfig.occluder;
          const coreGeo = new THREE.BoxGeometry(
            finalSize.x * widthRatio,
            finalSize.y * heightRatio,
            finalSize.z * lengthRatio
          );
          const coreMesh = new THREE.Mesh(coreGeo, minimalCoreMatRef.current);
          coreMesh.name = 'minimal_inner_occluder';
          coreMesh.position.set(
            finalCenter.x,
            finalBox.min.y + finalSize.y * yCenterRatio,
            finalCenter.z
          );
          coreMesh.userData = { isPanel: false };
          coreMesh.raycast = () => {};
          scene.add(coreMesh);
        }

        // Bake static shadows once after car is positioned & split (realistic mode only)
        if (!isMinimal) {
          renderer.shadowMap.needsUpdate = true;
        }
        setIsLoading(false);
        updateMaterialsRef.current?.();
      },
      (xhr) => {
        if (xhr.total > 0) setLoadProgress(Math.round((xhr.loaded / xhr.total) * 100));
      },
      (err) => {
        console.error('Error loading GLB:', err);
        setLoadError('No se pudo cargar el archivo GLB.');
        setIsLoading(false);
      }
    );

    // Animation Loop (skip rendering when tab is hidden)
    let animId: number;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (document.hidden) return;

      if (controlsRef.current) {
        controlsRef.current.autoRotate = isRotatingRef.current;
        controlsRef.current.autoRotateSpeed = 1.4;
        controlsRef.current.update();
      }

      renderer.render(scene, camera);
    };
    animate();

    // Resize Handler
    const handleResize = () => {
      if (!container || !camera || !renderer) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animId);
      controls.dispose();
      dracoLoader.dispose();
      if (carModelRef.current) {
        carModelRef.current.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh) {
            m.geometry?.dispose();
            if (Array.isArray(m.material)) {
              m.material.forEach((mat) => mat.dispose());
            } else {
              m.material?.dispose();
            }
          }
        });
      }
      renderer.dispose();
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    };
  }, [vehicleModelPath, splitGLTFCarPaintIntoPanels, visualStyle]);

  // Raycasting & Mouse Interaction (throttled & restricted to interactive panel meshes only)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    isPointerDraggingRef.current = false;
  };

  const handlePointerUp = () => {
    pointerDownPosRef.current = null;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    // Skip raycasting completely while orbiting/dragging camera
    if (pointerDownPosRef.current) {
      const dx = e.clientX - pointerDownPosRef.current.x;
      const dy = e.clientY - pointerDownPosRef.current.y;
      if (dx * dx + dy * dy > 25) {
        isPointerDraggingRef.current = true;
      }
      return;
    }

    // Throttle hover raycasting to ~28Hz (~35ms) to avoid pegging CPU on high-Hz mice
    const now = performance.now();
    if (now - lastRaycastTimeRef.current < 35) return;
    lastRaycastTimeRef.current = now;

    const rect = mountRef.current?.getBoundingClientRect();
    const targets = interactiveMeshesRef.current;
    if (!rect || !cameraRef.current || targets.length === 0) return;

    mouseRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouseRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current);
    const intersects = raycasterRef.current.intersectObjects(targets, false);

    let foundPanelId: string | null = null;
    for (const hit of intersects) {
      const ud = hit.object.userData;
      if (ud && ud.isPanel && ud.panelId) {
        foundPanelId = ud.panelId;
        break;
      }
    }

    if (foundPanelId !== hoveredPanelId) {
      onHoverPanel(foundPanelId);
    }
  };

  const handlePointerLeave = () => {
    pointerDownPosRef.current = null;
    isPointerDraggingRef.current = false;
    onHoverPanel(null);
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Ignore click if user was dragging to orbit the camera
    if (isPointerDraggingRef.current) {
      isPointerDraggingRef.current = false;
      return;
    }

    const rect = mountRef.current?.getBoundingClientRect();
    const targets = interactiveMeshesRef.current;
    if (!rect || !cameraRef.current || targets.length === 0) return;

    mouseRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouseRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current);
    const intersects = raycasterRef.current.intersectObjects(targets, false);

    for (const hit of intersects) {
      const ud = hit.object.userData;
      if (ud && ud.isPanel && ud.panelId) {
        onTogglePanel(ud.panelId);
        return;
      }
    }
  };

  // Camera presets (auto-scaled for portrait/mobile aspect ratios + per-category Vehicle3DConfig)
  const setCameraAngle = useCallback((view: 'iso' | 'front' | 'side' | 'rear' | 'top') => {
    if (!cameraRef.current || !controlsRef.current) return;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    setActiveCameraAngle(view);

    const v3dConfig = getVehicle3DConfig(vehicleModelPath);
    const aspect = camera.aspect || 1;
    const portraitScale = aspect < 1.2 ? Math.min(1.65, 1.28 / Math.max(aspect, 0.72)) : 1.0;
    const dScale = portraitScale * v3dConfig.camera.distanceMultiplier;
    const ty = v3dConfig.camera.targetY;

    switch (view) {
      case 'iso':
        camera.position.set(3.9 * dScale, 1.9 * dScale, 3.9 * dScale);
        controls.target.set(0, ty, 0);
        break;
      case 'front':
        camera.position.set(0, 0.95 * dScale, 4.1 * dScale);
        controls.target.set(0, ty, 0.2);
        break;
      case 'side':
        camera.position.set(4.3 * dScale, 0.85 * dScale, 0);
        controls.target.set(0, ty, 0);
        break;
      case 'rear':
        camera.position.set(0, 0.95 * dScale, -4.1 * dScale);
        controls.target.set(0, ty, -0.2);
        break;
      case 'top':
        camera.position.set(0, 4.8 * dScale, 0.01);
        controls.target.set(0, ty, 0);
        break;
    }
    controls.update();
  }, [vehicleModelPath]);

  // Listen for interactive Demo Tour camera/rotation commands
  useEffect(() => {
    const handleDemoAction = (e: Event) => {
      const detail = (e as CustomEvent<{ type: string; cameraAngle?: 'iso' | 'front' | 'side' | 'rear' | 'top'; rotate?: boolean }>).detail;
      if (!detail) return;
      if (detail.type === 'SHOWROOM_CAMERA' && detail.cameraAngle) {
        setCameraAngle(detail.cameraAngle);
      } else if (detail.type === 'SHOWROOM_ROTATE' && typeof detail.rotate === 'boolean') {
        setIsRotating(detail.rotate);
      }
    };
    window.addEventListener('armorcut:demo-action', handleDemoAction);
    return () => window.removeEventListener('armorcut:demo-action', handleDemoAction);
  }, [setCameraAngle]);

  const hoveredMeta = hoveredPanelId ? STANDARD_PANELS.find((p) => p.id === hoveredPanelId) : null;
  const isMinimal = visualStyle === 'minimalist';
  const isLight = isMinimal && theme === 'light';

  const hudBg = isMinimal
    ? isLight
      ? 'rgba(255, 255, 255, 0.88)'
      : 'rgba(18, 18, 22, 0.88)'
    : 'rgba(14, 16, 20, 0.88)';
  const hudBorder = isMinimal
    ? isLight
      ? '1px solid #e4e4e7'
      : '1px solid #27272a'
    : '1px solid var(--border-card)';
  const hudText = isMinimal ? (isLight ? '#18181b' : '#f4f4f5') : '#ffffff';
  const hudMuted = isMinimal ? (isLight ? '#71717a' : '#a1a1aa') : 'var(--text-secondary)';
  const hudActiveBg = isMinimal ? (isLight ? '#18181b' : '#f4f4f5') : 'var(--bg-card-hover)';
  const hudActiveFg = isMinimal ? (isLight ? '#ffffff' : '#09090b') : '#ffffff';

  return (
    <div
      className="showroom-viewport"
      style={
        isMinimal
          ? {
              background: isLight ? '#fafafa' : '#09090b',
              borderRadius: '12px',
            }
          : undefined
      }
    >
      {/* Three.js Canvas Container */}
      <div
        ref={mountRef}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleClick}
        style={{
          width: '100%',
          height: '100%',
          cursor: hoveredPanelId ? 'pointer' : 'grab',
          touchAction: 'none',
        }}
      />

      {/* Loading Overlay */}
      {isLoading && (
        <div
          aria-live="polite"
          style={{
            position: 'absolute',
            inset: 0,
            background: isMinimal
              ? isLight
                ? 'rgba(250, 250, 250, 0.92)'
                : 'rgba(9, 9, 11, 0.92)'
              : 'rgba(9, 10, 13, 0.9)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '10px',
            backdropFilter: 'blur(4px)',
            zIndex: 10,
          }}
        >
          <div
            style={{
              width: '26px',
              height: '26px',
              border: isLight
                ? '2px solid rgba(24, 24, 27, 0.12)'
                : '2px solid rgba(255, 255, 255, 0.12)',
              borderTopColor: isLight ? '#18181b' : '#ffffff',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
            }}
          />
          <div className="mono" style={{ color: hudMuted, fontSize: '0.74rem' }}>
            Cargando plano 3D · {loadProgress}%
          </div>
        </div>
      )}

      {/* Load Error Overlay */}
      {loadError && !isLoading && (
        <div
          role="alert"
          style={{
            position: 'absolute',
            inset: 0,
            background: isLight ? 'rgba(250, 250, 250, 0.95)' : 'rgba(9, 10, 13, 0.94)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '10px',
            padding: '24px',
            textAlign: 'center',
            zIndex: 10,
          }}
        >
          <div style={{ color: '#ef4444', fontSize: '0.85rem', fontWeight: 600 }}>
            {loadError}
          </div>
          <div style={{ color: hudMuted, fontSize: '0.75rem' }}>
            Verifica la disponibilidad del modelo GLB.
          </div>
        </div>
      )}

      {/* Top Controls Overlay Bar */}
      <div
        style={{
          position: 'absolute',
          top: 10,
          left: 10,
          right: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '6px',
          pointerEvents: 'none',
          zIndex: 5,
        }}
      >
        {/* Left: Camera Angles (horizontally scrollable on tiny screens, never wraps into 2 rows) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            pointerEvents: 'auto',
            overflowX: 'auto',
            maxWidth: 'calc(100% - 88px)',
            scrollbarWidth: 'none',
          }}
        >
          <div
            style={{
              display: 'flex',
              gap: '2px',
              background: hudBg,
              padding: '3px',
              borderRadius: '8px',
              border: hudBorder,
              backdropFilter: 'blur(8px)',
              whiteSpace: 'nowrap',
            }}
          >
            {(['iso', 'front', 'side', 'rear', 'top'] as const).map((view) => (
              <button
                key={view}
                type="button"
                onClick={() => setCameraAngle(view)}
                style={{
                  padding: '5px 9px',
                  borderRadius: '5px',
                  fontSize: '0.68rem',
                  fontWeight: activeCameraAngle === view ? 600 : 500,
                  color: activeCameraAngle === view ? hudActiveFg : hudMuted,
                  background: activeCameraAngle === view ? hudActiveBg : 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  transition: 'all 0.12s ease',
                  whiteSpace: 'nowrap',
                }}
              >
                {view === 'iso' && '360°'}
                {view === 'front' && 'Frente'}
                {view === 'side' && 'Lateral'}
                {view === 'rear' && 'Atrás'}
                {view === 'top' && 'Techo'}
              </button>
            ))}
          </div>
        </div>

        {/* Right: PPF Film Finish (realistic only) & Turntable Rotation */}
        <div style={{ display: 'flex', gap: '8px', pointerEvents: 'auto' }}>
          {!isMinimal && (
            <div
              style={{
                display: 'flex',
                gap: '2px',
                background: hudBg,
                padding: '2px',
                borderRadius: '6px',
                border: hudBorder,
                backdropFilter: 'blur(6px)',
              }}
            >
              <button
                type="button"
                onClick={() => setPpfFinish('GLOSS')}
                style={{
                  padding: '4px 10px',
                  borderRadius: '4px',
                  fontSize: '0.7rem',
                  fontWeight: ppfFinish === 'GLOSS' ? 600 : 500,
                  color: ppfFinish === 'GLOSS' ? '#ffffff' : 'var(--text-secondary)',
                  background: ppfFinish === 'GLOSS' ? 'var(--bg-card-hover)' : 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                Gloss
              </button>
              <button
                type="button"
                onClick={() => setPpfFinish('MATTE')}
                style={{
                  padding: '4px 10px',
                  borderRadius: '4px',
                  fontSize: '0.7rem',
                  fontWeight: ppfFinish === 'MATTE' ? 600 : 500,
                  color: ppfFinish === 'MATTE' ? '#ffffff' : 'var(--text-secondary)',
                  background: ppfFinish === 'MATTE' ? 'var(--bg-card-hover)' : 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                Matte
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsRotating(!isRotating)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '5px 11px',
              borderRadius: '8px',
              fontSize: '0.7rem',
              fontWeight: 500,
              color: isRotating ? hudActiveFg : hudMuted,
              background: isRotating ? hudActiveBg : hudBg,
              border: hudBorder,
              cursor: 'pointer',
              backdropFilter: 'blur(8px)',
              transition: 'all 0.12s ease',
            }}
          >
            <RotateCw style={{ width: 12, height: 12 }} />
            <span>{isRotating ? 'Pausar' : 'Rotar'}</span>
          </button>
        </div>
      </div>

      {/* Minimalist Architectural Hover HUD */}
      {hoveredMeta && (
        <div
          style={{
            position: 'absolute',
            bottom: 36,
            left: 14,
            background: hudBg,
            border: hudBorder,
            borderRadius: '8px',
            padding: isMinimal ? '9px 14px' : '12px 16px',
            backdropFilter: 'blur(10px)',
            pointerEvents: 'none',
            zIndex: 10,
            minWidth: isMinimal ? '200px' : '240px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <span style={{ fontSize: '0.84rem', fontWeight: 600, color: hudText }}>
              {hoveredMeta.spanishName || hoveredMeta.name}
            </span>
            <span
              className="mono"
              style={{
                fontSize: '0.62rem',
                fontWeight: 600,
                padding: '2px 7px',
                borderRadius: '999px',
                background: selectedPanelIds.includes(hoveredMeta.id)
                  ? isMinimal
                    ? hudActiveBg
                    : 'var(--accent-red)'
                  : isMinimal
                  ? 'transparent'
                  : 'var(--bg-card)',
                color: selectedPanelIds.includes(hoveredMeta.id) ? hudActiveFg : hudMuted,
                border: isMinimal ? hudBorder : 'none',
                textTransform: 'uppercase',
              }}
            >
              {selectedPanelIds.includes(hoveredMeta.id) ? 'Seleccionado' : 'Disponible'}
            </span>
          </div>

          {!isMinimal && (
            <div
              className="mono"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                marginTop: '6px',
                fontSize: '0.7rem',
                color: 'var(--text-secondary)',
              }}
            >
              <span>{hoveredMeta.cutWidth} × {hoveredMeta.cutLength}m</span>
              <span>·</span>
              <span>{hoveredMeta.sqMeters} m²</span>
              <span>·</span>
              <span>{hoveredMeta.laborHours}h</span>
            </div>
          )}
        </div>
      )}

      {/* Subtle Bottom Controls Hint */}
      <div
        className="mono"
        style={{
          position: 'absolute',
          bottom: 10,
          left: 12,
          right: 12,
          fontSize: '0.6rem',
          color: isMinimal
            ? isLight
              ? 'rgba(24, 24, 27, 0.42)'
              : 'rgba(244, 244, 245, 0.36)'
            : 'rgba(255, 255, 255, 0.28)',
          pointerEvents: 'none',
          letterSpacing: '0.04em',
          textAlign: 'center',
        }}
      >
        TOCÁ PARA ELEGIR PIEZA · ARRASTRÁ PARA ROTAR · ZOOM CON 2 DEDOS
      </div>
    </div>
  );
};
