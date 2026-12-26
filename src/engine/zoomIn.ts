import { createTrial } from '../data/defaultProject';
import {
  AxisDirection,
  CabinetFaceConfig,
  FanObject,
  IcepakObject,
  IcepakProject,
  MeshRegionConfig,
  ParametricTrial,
  TrialFieldData,
} from '../types/icepak';

export type ZoomInFaceType = 'Inflow' | 'Outflow' | 'Wall';

export interface ZoomInBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  zMin: number;
  zMax: number;
  faces?: Partial<
    Record<'minX' | 'maxX' | 'minY' | 'maxY' | 'minZ' | 'maxZ', ZoomInFaceType>
  >;
}

function findCellIdx(coords: number[], val: number): number {
  for (let i = 0; i < coords.length - 1; i++) {
    if (val >= coords[i] && val <= coords[i + 1]) return i;
  }
  return Math.max(0, Math.min(coords.length - 2, val < coords[0] ? 0 : coords.length - 2));
}

function sampleFieldFaceAverage(
  field: TrialFieldData,
  face: 'minX' | 'maxX' | 'minY' | 'maxY' | 'minZ' | 'maxZ',
  bounds: ZoomInBounds,
  fallbackTempC: number,
): { tempC: number; vx: number; vy: number; vz: number } {
  const nSamples = 6;
  let sumT = 0;
  let sumVx = 0;
  let sumVy = 0;
  let sumVz = 0;
  let count = 0;

  for (let a = 0; a < nSamples; a++) {
    const fa = (a + 0.5) / nSamples;
    for (let b = 0; b < nSamples; b++) {
      const fb = (b + 0.5) / nSamples;
      let px = bounds.xMin + fa * (bounds.xMax - bounds.xMin);
      let py = bounds.yMin + fb * (bounds.yMax - bounds.yMin);
      let pz = bounds.zMin + 0.5 * (bounds.zMax - bounds.zMin);

      if (face === 'minX' || face === 'maxX') {
        px = face === 'minX' ? bounds.xMin : bounds.xMax;
        py = bounds.yMin + fa * (bounds.yMax - bounds.yMin);
        pz = bounds.zMin + fb * (bounds.zMax - bounds.zMin);
      } else if (face === 'minY' || face === 'maxY') {
        px = bounds.xMin + fa * (bounds.xMax - bounds.xMin);
        py = face === 'minY' ? bounds.yMin : bounds.yMax;
        pz = bounds.zMin + fb * (bounds.zMax - bounds.zMin);
      } else {
        px = bounds.xMin + fa * (bounds.xMax - bounds.xMin);
        py = bounds.yMin + fb * (bounds.yMax - bounds.yMin);
        pz = face === 'minZ' ? bounds.zMin : bounds.zMax;
      }

      const i = findCellIdx(field.xCoords, px);
      const j = findCellIdx(field.yCoords, py);
      const k = findCellIdx(field.zCoords, pz);
      const idx = i + j * field.nx + k * field.nx * field.ny;

      sumT += field.tempC[idx] ?? fallbackTempC;
      sumVx += field.velX[idx] ?? 0;
      sumVy += field.velY[idx] ?? 0;
      sumVz += field.velZ[idx] ?? 0;
      count += 1;
    }
  }

  if (count === 0) {
    return { tempC: fallbackTempC, vx: 0, vy: 0, vz: 0 };
  }
  return {
    tempC: sumT / count,
    vx: sumVx / count,
    vy: sumVy / count,
    vz: sumVz / count,
  };
}

/**
 * ANSYS Icepak Chapter 14: Creates a Zoom-In Sub-Model from a solved system-level trial.
 * - Extracts boundary velocity & temperature profiles from the solved 3D field onto the Zoom-In box.
 * - Clips overlapping system objects ("Resize parts to fit into the zoom-in model") with proportional power scaling.
 */
export function createZoomInProject(
  systemProject: IcepakProject,
  solvedTrial: ParametricTrial | undefined,
  bounds: ZoomInBounds,
): IcepakProject {
  const field = solvedTrial?.results.field;
  const fallbackTempC =
    solvedTrial?.overrides.ambientTempC ?? systemProject.solverSettings.ambientTempC;

  const faceKeys = ['minX', 'maxX', 'minY', 'maxY', 'minZ', 'maxZ'] as const;
  const inwardDir: Record<(typeof faceKeys)[number], AxisDirection> = {
    minX: '+X',
    maxX: '-X',
    minY: '+Y',
    maxY: '-Y',
    minZ: '+Z',
    maxZ: '-Z',
  };

  const boundaries = {} as IcepakProject['cabinet']['boundaries'];
  const inflowFans: FanObject[] = [];
  let weightedInletTempSum = 0;
  let weightedInletFlowSum = 0;

  for (const fk of faceKeys) {
    const sampled = field
      ? sampleFieldFaceAverage(field, fk, bounds, fallbackTempC)
      : { tempC: fallbackTempC, vx: 0, vy: 0, vz: 0 };

    // Determine normal inward velocity component on this face
    const normalInwardVel =
      fk === 'minX'
        ? sampled.vx
        : fk === 'maxX'
          ? -sampled.vx
          : fk === 'minY'
            ? sampled.vy
            : fk === 'maxY'
              ? -sampled.vy
              : fk === 'minZ'
                ? sampled.vz
                : -sampled.vz;

    const explicitType = bounds.faces?.[fk];
    const autoType: ZoomInFaceType =
      explicitType ??
      (normalInwardVel > 0.08
        ? 'Inflow'
        : normalInwardVel < -0.05
          ? 'Outflow'
          : 'Wall');

    if (autoType === 'Outflow') {
      boundaries[fk] = {
        type: 'Opening',
        ambientTempC: Number(sampled.tempC.toFixed(2)),
        wallTempC: Number(sampled.tempC.toFixed(2)),
        heatTransferCoeff: 0,
      } satisfies CabinetFaceConfig;
    } else if (autoType === 'Wall') {
      boundaries[fk] = {
        type: 'Wall',
        ambientTempC: Number(sampled.tempC.toFixed(2)),
        wallTempC: Number(sampled.tempC.toFixed(2)),
        heatTransferCoeff: 8,
      } satisfies CabinetFaceConfig;
    } else {
      // Inflow face: create Opening + boundary inflow velocity carrying system flow into the Zoom-In box
      boundaries[fk] = {
        type: 'Opening',
        ambientTempC: Number(sampled.tempC.toFixed(2)),
        wallTempC: Number(sampled.tempC.toFixed(2)),
        heatTransferCoeff: 0,
      } satisfies CabinetFaceConfig;

      if (normalInwardVel > 0.05) {
        const dx =
          fk === 'minX' || fk === 'maxX'
            ? 2
            : Math.max(4, bounds.xMax - bounds.xMin);
        const dy =
          fk === 'minY' || fk === 'maxY'
            ? 2
            : Math.max(4, bounds.yMax - bounds.yMin);
        const dz =
          fk === 'minZ' || fk === 'maxZ'
            ? 2
            : Math.max(4, bounds.zMax - bounds.zMin);
        const x = fk === 'maxX' ? bounds.xMax - 2 : bounds.xMin;
        const y = fk === 'maxY' ? bounds.yMax - 2 : bounds.yMin;
        const z = fk === 'maxZ' ? bounds.zMax - 2 : bounds.zMin;
        const areaM2 =
          fk === 'minX' || fk === 'maxX'
            ? dy * dz * 1e-6
            : fk === 'minY' || fk === 'maxY'
              ? dx * dz * 1e-6
              : dx * dy * 1e-6;

        weightedInletTempSum += sampled.tempC * normalInwardVel * areaM2;
        weightedInletFlowSum += normalInwardVel * areaM2;

        inflowFans.push({
          id: `zoom_inflow_${fk}`,
          type: 'fan',
          name: `ZoomIn_Inflow_${fk}`,
          visible: true,
          x,
          y,
          z,
          dx,
          dy,
          dz,
          face: fk,
          flowMode: 'Velocity',
          velocityMs: Number(normalInwardVel.toFixed(3)),
          flowCfm: Number(((normalInwardVel * areaM2) / 0.000471947).toFixed(2)),
          direction: inwardDir[fk],
          ambientTempC: Number(sampled.tempC.toFixed(2)),
        });
      }
    }
  }

  const effectiveInletTempC =
    weightedInletFlowSum > 1e-9
      ? Number((weightedInletTempSum / weightedInletFlowSum).toFixed(2))
      : fallbackTempC;

  // Clip overlapping objects into the Zoom-In box (excluding system boundary fans outside the box)
  const clippedObjects: IcepakObject[] = [];
  for (const obj of systemProject.objects) {
    if (!obj.visible) continue;
    if (obj.type === 'fan' && obj.face !== 'Internal') continue;

    const ix0 = Math.max(bounds.xMin, obj.x);
    const ix1 = Math.min(bounds.xMax, obj.x + obj.dx);
    const iy0 = Math.max(bounds.yMin, obj.y);
    const iy1 = Math.min(bounds.yMax, obj.y + obj.dy);
    const iz0 = Math.max(bounds.zMin, obj.z);
    const iz1 = Math.min(bounds.zMax, obj.z + obj.dz);

    if (ix1 <= ix0 || iy1 <= iy0 || iz1 <= iz0) continue;

    const origVol = Math.max(1e-6, obj.dx * obj.dy * obj.dz);
    const newDx = Number((ix1 - ix0).toFixed(2));
    const newDy = Number((iy1 - iy0).toFixed(2));
    const newDz = Number((iz1 - iz0).toFixed(2));
    const volRatio = Math.min(1, (newDx * newDy * newDz) / origVol);

    const copy = structuredClone(obj);
    copy.x = Number(ix0.toFixed(2));
    copy.y = Number(iy0.toFixed(2));
    copy.z = Number(iz0.toFixed(2));
    copy.dx = newDx;
    copy.dy = newDy;
    copy.dz = newDz;

    if (copy.type === 'block' && copy.powerW > 0) {
      copy.powerW = Number((copy.powerW * volRatio).toFixed(3));
    } else if (copy.type === 'source' && copy.powerMode === 'TotalPower') {
      copy.totalPowerW = Number((copy.totalPowerW * volRatio).toFixed(3));
    }
    clippedObjects.push(copy);
  }

  const maxIter = Math.max(60, systemProject.solverSettings.maxIterations);
  const now = new Date().toISOString();

  return {
    schemaVersion: systemProject.schemaVersion,
    projectName: `${systemProject.projectName}_ZoomIn`,
    createdAt: now,
    updatedAt: now,
    cabinet: {
      name: 'ZoomIn_SubCabinet',
      xMin: bounds.xMin,
      xMax: bounds.xMax,
      yMin: bounds.yMin,
      yMax: bounds.yMax,
      zMin: bounds.zMin,
      zMax: bounds.zMax,
      boundaries,
    },
    objects: [...clippedObjects, ...inflowFans],
    monitorPoints: systemProject.monitorPoints.filter(
      (mp) =>
        mp.x >= bounds.xMin &&
        mp.x <= bounds.xMax &&
        mp.y >= bounds.yMin &&
        mp.y <= bounds.yMax &&
        mp.z >= bounds.zMin &&
        mp.z <= bounds.zMax,
    ),
    meshSettings: {
      ...structuredClone(systemProject.meshSettings),
      meshMode: 'Conformal',
      resolution: 'Normal',
      maxCellSizeMm: Math.max(4, Math.min(14, systemProject.meshSettings.maxCellSizeMm * 0.6)),
      minCellSizeMm: Math.max(1, systemProject.meshSettings.minCellSizeMm * 0.75),
      regions: [],
    },
    solverSettings: {
      ...structuredClone(systemProject.solverSettings),
      ambientTempC: effectiveInletTempC,
      maxIterations: maxIter,
    },
    trials: [
      createTrial(
        'zoom_in_trial_1',
        'ZoomIn_Detailed_Card',
        `Zoom-In Sub-Model [${bounds.xMin}..${bounds.xMax}, ${bounds.yMin}..${bounds.yMax}, ${bounds.zMin}..${bounds.zMax}] mm`,
        { ambientTempC: effectiveInletTempC },
        maxIter,
      ),
    ],
    activeTrialId: 'zoom_in_trial_1',
  };
}

/**
 * ANSYS Icepak Chapter 14 Step 15: Merges refined Zoom-In detail components back into
 * the full System-Level model wrapped in a Non-Conformal Assembly (3-5 mm slack).
 */
export function mergeZoomInIntoSystem(
  systemProject: IcepakProject,
  zoomInObjects: IcepakObject[],
  deactivateObjectIds: string[],
  slackMm = 4,
): IcepakProject {
  const merged = structuredClone(systemProject);
  const now = new Date().toISOString();
  merged.projectName = `${systemProject.projectName}_Merged_NC`;
  merged.updatedAt = now;

  for (const obj of merged.objects) {
    if (deactivateObjectIds.includes(obj.id)) {
      obj.visible = false;
    }
  }

  const importedDetailObjs = zoomInObjects
    .filter((o) => !o.id.startsWith('zoom_inflow_'))
    .map((o) => structuredClone(o));
  merged.objects.push(...importedDetailObjs);

  const asmRegion: MeshRegionConfig = {
    id: 'asm_zoom_in_merged',
    name: 'ZoomIn_Merged_Card_Assembly',
    enabled: true,
    objectIds: importedDetailObjs.map((o) => o.id),
    slackMm: { x: slackMm, y: slackMm, z: slackMm },
    maxCellSizeMm: 6,
    multiLevel: 2,
  };

  merged.meshSettings.meshMode = 'NonConformal';
  merged.meshSettings.regions = [
    ...(merged.meshSettings.regions ?? []),
    asmRegion,
  ];
  return merged;
}
