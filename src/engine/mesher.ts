import { getMaterial } from '../data/materials';
import {
  CartesianMesh,
  HeatsinkObject,
  IcepakObject,
  IcepakProject,
  MeshQualityMetrics,
  MeshRegionConfig,
  OverlapRule,
  ParametricTrial,
  PcbTraceLayerConfig,
  SubRegionMesh,
} from '../types/icepak';

export interface DetectedOverlapPair {
  objectA: IcepakObject;
  objectB: IcepakObject;
  box: { x: number; y: number; z: number; dx: number; dy: number; dz: number };
}

/**
 * Detects AABB-overlapping pairs among solid/thermal objects (excludes fans & openings).
 */
export function detectOverlappingPairs(objects: IcepakObject[]): DetectedOverlapPair[] {
  const solids = objects.filter(
    (o) => o.visible && o.type !== 'fan' && o.type !== 'opening',
  );
  const pairs: DetectedOverlapPair[] = [];
  for (let a = 0; a < solids.length; a++) {
    const oa = solids[a];
    for (let b = a + 1; b < solids.length; b++) {
      const ob = solids[b];
      const x0 = Math.max(oa.x, ob.x);
      const x1 = Math.min(oa.x + oa.dx, ob.x + ob.dx);
      const y0 = Math.max(oa.y, ob.y);
      const y1 = Math.min(oa.y + oa.dy, ob.y + ob.dy);
      const z0 = Math.max(oa.z, ob.z);
      const z1 = Math.min(oa.z + oa.dz, ob.z + ob.dz);
      if (x1 - x0 > 0.05 && y1 - y0 > 0.05 && z1 - z0 > 0.05) {
        pairs.push({
          objectA: oa,
          objectB: ob,
          box: { x: x0, y: y0, z: z0, dx: x1 - x0, dy: y1 - y0, dz: z1 - z0 },
        });
      }
    }
  }
  return pairs;
}

/**
 * ANSYS Icepak Chapter 19 (Fig. 19.3): Computes effective in-plane (kXY) and normal (kZ)
 * thermal conductivities of a multi-layer FR-4 + Copper PCB from oz/ft^2 layer thickness & % coverage.
 * (1 oz/ft^2 copper = 0.035 mm, k_Cu = 398 W/m-K, k_FR4 = 0.35 W/m-K).
 */
export function computePcbEffectiveConductivity(
  substrateThicknessMm: number,
  layers: PcbTraceLayerConfig,
): { kPlane: number; kNormal: number } {
  const kCu = 398.0;
  const kFr4 = 0.35;
  const cov = Math.max(0, Math.min(1, layers.coveragePct / 100));
  const totalOz =
    Math.max(0, layers.topCuOz) +
    Math.max(0, layers.bottomCuOz) +
    Math.max(0, layers.internalLayers) * Math.max(0, layers.internalCuOz);
  const tCuEff = totalOz * 0.035 * cov;
  const tSub = Math.max(0.1, substrateThicknessMm);
  const tTot = tSub + tCuEff;

  const kPlane = (tCuEff * kCu + tSub * kFr4) / tTot;
  const kNormal =
    tTot /
    (tSub / (kFr4 * (1 + 0.55 * cov)) + (tCuEff > 0 ? tCuEff / kCu : 0));

  return {
    kPlane: Number(kPlane.toFixed(3)),
    kNormal: Number(kNormal.toFixed(4)),
  };
}

/**
 * Returns a copy of project objects + ambient temp with a Trial's parametric overrides applied.
 */
export function applyTrialOverrides(
  project: IcepakProject,
  trial?: ParametricTrial,
): {
  objects: IcepakObject[];
  ambientTempC: number;
} {
  if (!trial) {
    return {
      objects: project.objects,
      ambientTempC: project.solverSettings.ambientTempC,
    };
  }
  const ov = trial.overrides;
  const ambientTempC = ov.ambientTempC ?? project.solverSettings.ambientTempC;

  const objects = project.objects.map((obj) => {
    if (obj.type === 'source' && ov.cpuPowerW !== undefined && obj.id.includes('cpu')) {
      return { ...obj, powerMode: 'TotalPower' as const, totalPowerW: ov.cpuPowerW };
    }
    if (obj.type === 'block' && ov.jouleCurrentAmps !== undefined && obj.jouleHeating?.enabled) {
      return {
        ...obj,
        jouleHeating: { ...obj.jouleHeating, currentAmps: ov.jouleCurrentAmps },
      };
    }
    if (obj.type === 'fan') {
      return {
        ...obj,
        velocityMs: ov.fanVelocityMs ?? obj.velocityMs,
        direction: ov.fanDirection ?? obj.direction,
        y: ov.fanPosYMm !== undefined ? ov.fanPosYMm - obj.dy / 2 : obj.y,
        z: ov.fanPosZMm !== undefined ? ov.fanPosZMm - obj.dz / 2 : obj.z,
        ambientTempC,
      };
    }
    if (obj.type === 'opening' && ov.ambientTempC !== undefined) {
      return { ...obj, ambientTempC };
    }
    if (obj.type === 'heatsink') {
      return {
        ...obj,
        finCount: ov.heatsinkFinCount ?? obj.finCount,
        finThicknessMm: ov.heatsinkFinThicknessMm ?? obj.finThicknessMm,
        finType: ov.heatsinkFinType ?? obj.finType,
        materialId: ov.heatsinkMaterialId ?? obj.materialId,
      };
    }
    return obj;
  });

  return { objects, ambientTempC };
}

function buildAxisCoordinates(
  minVal: number,
  maxVal: number,
  rawCoords: number[],
  maxStep: number,
  minStep: number,
  maxSizeRatio = 1.8,
): number[] {
  const clamped = rawCoords
    .filter((v) => v >= minVal && v <= maxVal)
    .concat([minVal, maxVal])
    .sort((a, b) => a - b);

  const merged: number[] = [minVal];
  for (const c of clamped) {
    const prev = merged[merged.length - 1];
    if (c - prev >= minStep && maxVal - c >= minStep * 0.5) {
      merged.push(c);
    }
  }
  if (merged[merged.length - 1] !== maxVal) {
    if (maxVal - merged[merged.length - 1] < minStep * 0.5 && merged.length > 1) {
      merged[merged.length - 1] = maxVal;
    } else {
      merged.push(maxVal);
    }
  }

  // Subdivide intervals larger than maxStep with smooth geometric grading
  const finalCoords: number[] = [merged[0]];
  const ratio = Math.max(1.1, Math.min(2.5, maxSizeRatio));

  for (let i = 0; i < merged.length - 1; i++) {
    const a = merged[i];
    const b = merged[i + 1];
    const span = b - a;
    const nSub = Math.max(1, Math.ceil(span / maxStep));
    if (nSub <= 2 || ratio >= 2.2) {
      for (let s = 1; s <= nSub; s++) {
        finalCoords.push(a + (span * s) / nSub);
      }
    } else {
      // Symmetric slight grading: finer near object boundaries, coarser at midpoint
      const weights: number[] = [];
      let wSum = 0;
      for (let s = 0; s < nSub; s++) {
        const distFromEdge = Math.min(s, nSub - 1 - s);
        const w = Math.pow(Math.min(ratio, 1.35), distFromEdge);
        weights.push(w);
        wSum += w;
      }
      let acc = a;
      for (let s = 0; s < nSub - 1; s++) {
        acc += (span * weights[s]) / wSum;
        finalCoords.push(acc);
      }
      finalCoords.push(b);
    }
  }
  return finalCoords;
}

function isPointInsideHeatsinkSolid(
  hs: HeatsinkObject,
  cx: number,
  cy: number,
  cz: number,
): boolean {
  if (
    cx < hs.x ||
    cx > hs.x + hs.dx ||
    cy < hs.y ||
    cy > hs.y + hs.dy ||
    cz < hs.z ||
    cz > hs.z + hs.dz
  ) {
    return false;
  }
  if (cz <= hs.z + hs.baseThicknessMm) {
    return true;
  }
  const finCount = Math.max(2, Math.round(hs.finCount));

  // Pin-Fin & Staggered Pin-Fin 2D array (Chapters 7 & 10)
  if (hs.finType === 'PinFin' || hs.finType === 'StaggeredPinFin') {
    const nxPins = finCount;
    const nyPins = Math.max(2, Math.round(hs.finCount2 ?? finCount));
    const pitchX = (hs.dx - hs.finThicknessMm) / (nxPins - 1);
    const pitchY = (hs.dy - hs.finThicknessMm) / (nyPins - 1);
    for (let fy = 0; fy < nyPins; fy++) {
      const y0 = hs.y + fy * pitchY;
      if (cy < y0 || cy > y0 + hs.finThicknessMm) continue;
      const stagger =
        hs.finType === 'StaggeredPinFin' && fy % 2 === 1 ? 0.5 * pitchX : 0;
      const rowPins =
        hs.finType === 'StaggeredPinFin' && fy % 2 === 1 ? nxPins - 1 : nxPins;
      for (let fx = 0; fx < rowPins; fx++) {
        const x0 = hs.x + fx * pitchX + stagger;
        if (cx >= x0 && cx <= x0 + hs.finThicknessMm) return true;
      }
    }
    return false;
  }

  if (hs.flowDirection === 'X') {
    const pitch = (hs.dy - hs.finThicknessMm) / (finCount - 1);
    for (let f = 0; f < finCount; f++) {
      const fStart = hs.y + f * pitch;
      if (cy >= fStart && cy <= fStart + hs.finThicknessMm) return true;
    }
  } else {
    const pitch = (hs.dx - hs.finThicknessMm) / (finCount - 1);
    for (let f = 0; f < finCount; f++) {
      const fStart = hs.x + f * pitch;
      if (cx >= fStart && cx <= fStart + hs.finThicknessMm) return true;
    }
  }
  return false;
}

function collectHeatsinkFinPlanes(
  hs: HeatsinkObject,
  rawX: number[],
  rawY: number[],
  rawZ: number[],
) {
  rawZ.push(hs.z + hs.baseThicknessMm);
  const finCount = Math.max(2, Math.round(hs.finCount));
  if (hs.finType === 'PinFin' || hs.finType === 'StaggeredPinFin') {
    const nxPins = finCount;
    const nyPins = Math.max(2, Math.round(hs.finCount2 ?? finCount));
    const pitchX = (hs.dx - hs.finThicknessMm) / (nxPins - 1);
    const pitchY = (hs.dy - hs.finThicknessMm) / (nyPins - 1);
    for (let fx = 0; fx < nxPins; fx++) {
      const x0 = hs.x + fx * pitchX;
      rawX.push(x0, x0 + hs.finThicknessMm);
    }
    for (let fy = 0; fy < nyPins; fy++) {
      const y0 = hs.y + fy * pitchY;
      rawY.push(y0, y0 + hs.finThicknessMm);
    }
    return;
  }
  if (hs.flowDirection === 'X') {
    const pitch = (hs.dy - hs.finThicknessMm) / (finCount - 1);
    for (let f = 0; f < finCount; f++) {
      const fStart = hs.y + f * pitch;
      rawY.push(fStart, fStart + hs.finThicknessMm);
    }
  } else {
    const pitch = (hs.dx - hs.finThicknessMm) / (finCount - 1);
    for (let f = 0; f < finCount; f++) {
      const fStart = hs.x + f * pitch;
      rawX.push(fStart, fStart + hs.finThicknessMm);
    }
  }
}

function computeQualityMetrics(
  xCoords: number[],
  yCoords: number[],
  zCoords: number[],
  visibleObjects: IcepakObject[],
  minGapThresholdMm: number,
): MeshQualityMetrics {
  const dxArr = xCoords.slice(1).map((v, i) => v - xCoords[i]);
  const dyArr = yCoords.slice(1).map((v, i) => v - yCoords[i]);
  const dzArr = zCoords.slice(1).map((v, i) => v - zCoords[i]);

  const minDx = Math.min(...dxArr);
  const maxDx = Math.max(...dxArr);
  const minDy = Math.min(...dyArr);
  const maxDy = Math.max(...dyArr);
  const minDz = Math.min(...dzArr);
  const maxDz = Math.max(...dzArr);

  const minCell = Math.min(minDx, minDy, minDz);
  const maxCell = Math.max(maxDx, maxDy, maxDz);
  const maxAspectRatio = maxCell / Math.max(0.05, minCell);

  // Separation / thin-feature warnings (Chapter 8)
  const warnings: string[] = [];
  for (const obj of visibleObjects) {
    if (obj.type === 'fan' || obj.type === 'opening') continue;
    const minDim = Math.min(obj.dx, obj.dy, obj.dz);
    if (minDim < minGapThresholdMm * 0.5) {
      warnings.push(
        `Separation Warning: "${obj.name}" min dim (${minDim.toFixed(2)} mm) < 50% min gap (${minGapThresholdMm.toFixed(2)} mm).`,
      );
    }
  }

  return {
    maxAspectRatio: Number(maxAspectRatio.toFixed(2)),
    minCellSizeMm: Number(minCell.toFixed(2)),
    maxCellSizeMm: Number(maxCell.toFixed(2)),
    faceAlignment: 1.0,
    warnings,
  };
}

function populateGridCells(
  xCoords: number[],
  yCoords: number[],
  zCoords: number[],
  visibleObjects: IcepakObject[],
  minCellSizeMm = 2.0,
  overlapRules: OverlapRule[] = [],
) {
  const nx = xCoords.length - 1;
  const ny = yCoords.length - 1;
  const nz = zCoords.length - 1;
  const totalCells = nx * ny * nz;

  const cellObjectIndex = new Array<number>(totalCells).fill(-1);
  const cellMaterialId = new Array<string>(totalCells).fill('air');
  const cellPowerW = new Array<number>(totalCells).fill(0);
  const cellKx = new Array<number>(totalCells).fill(0.026);
  const cellKy = new Array<number>(totalCells).fill(0.026);
  const cellKz = new Array<number>(totalCells).fill(0.026);
  const cellAreaFactor = new Array<number>(totalCells).fill(1.0);
  const cellOverlapRuleIndex = new Array<number>(totalCells).fill(-1);

  const objectCellCounts = new Array<number>(visibleObjects.length).fill(0);
  const overlapCellCounts = new Array<number>(overlapRules.length).fill(0);
  const maskedByOverlap = new Uint8Array(visibleObjects.length);

  const priority = (o: IcepakObject): number => {
    if (o.type === 'block' && typeof o.priority === 'number') return o.priority;
    switch (o.type) {
      case 'source':
        return 5;
      case 'heatsink':
        return 4;
      case 'block':
        return 3;
      case 'pcb':
        return 2;
      case 'fan':
      case 'opening':
        return 1;
    }
  };

  for (let k = 0; k < nz; k++) {
    const cz = 0.5 * (zCoords[k] + zCoords[k + 1]);
    for (let j = 0; j < ny; j++) {
      const cy = 0.5 * (yCoords[j] + yCoords[j + 1]);
      for (let i = 0; i < nx; i++) {
        const cx = 0.5 * (xCoords[i] + xCoords[i + 1]);
        const idx = i + j * nx + k * nx * ny;

        let bestObjIdx = -1;
        let bestPri = 0;
        const insideIndices: number[] = [];

        for (let oi = 0; oi < visibleObjects.length; oi++) {
          const obj = visibleObjects[oi];
          let inside = false;
          if (obj.type === 'heatsink') {
            inside = isPointInsideHeatsinkSolid(obj, cx, cy, cz);
          } else if (obj.type === 'block' && obj.shape === 'Cylinder') {
            const inBox =
              cx >= obj.x &&
              cx <= obj.x + obj.dx &&
              cy >= obj.y &&
              cy <= obj.y + obj.dy &&
              cz >= obj.z &&
              cz <= obj.z + obj.dz;
            if (inBox) {
              const ax = obj.cylinderAxis ?? 'X';
              const ux = (cx - (obj.x + obj.dx * 0.5)) / Math.max(0.1, obj.dx * 0.5);
              const uy = (cy - (obj.y + obj.dy * 0.5)) / Math.max(0.1, obj.dy * 0.5);
              const uz = (cz - (obj.z + obj.dz * 0.5)) / Math.max(0.1, obj.dz * 0.5);
              if (ax === 'X') inside = uy * uy + uz * uz <= 1.05;
              else if (ax === 'Y') inside = ux * ux + uz * uz <= 1.05;
              else inside = ux * ux + uy * uy <= 1.05;
            }
          } else {
            inside =
              cx >= obj.x &&
              cx <= obj.x + obj.dx &&
              cy >= obj.y &&
              cy <= obj.y + obj.dy &&
              cz >= obj.z &&
              cz <= obj.z + obj.dz;
          }
          if (inside) {
            insideIndices.push(oi);
            const p = priority(obj);
            if (p > bestPri) {
              bestPri = p;
              bestObjIdx = oi;
            }
          }
        }

        // Apply user-configured Overlap / Intersection Rule when cell lies inside both A & B
        let appliedCustomRuleIdx = -1;
        if (insideIndices.length >= 2 && overlapRules.length > 0) {
          for (let ri = 0; ri < overlapRules.length; ri++) {
            const rule = overlapRules[ri];
            const idxA = insideIndices.find(
              (oi) => visibleObjects[oi].id === rule.objectAId,
            );
            const idxB = insideIndices.find(
              (oi) => visibleObjects[oi].id === rule.objectBId,
            );
            if (idxA === undefined || idxB === undefined) continue;

            if (rule.mode === 'UseA') {
              bestObjIdx = idxA;
              maskedByOverlap[idxB] = 1;
            } else if (rule.mode === 'UseB') {
              bestObjIdx = idxB;
              maskedByOverlap[idxA] = 1;
            } else if (rule.mode === 'Custom' && rule.custom) {
              appliedCustomRuleIdx = ri;
              bestObjIdx = idxA; // keep a solid reference index for hotspot label fallback
              maskedByOverlap[idxA] = 1;
              maskedByOverlap[idxB] = 1;
            }
            break;
          }
        }

        if (appliedCustomRuleIdx >= 0) {
          const rule = overlapRules[appliedCustomRuleIdx];
          const custom = rule.custom!;
          cellOverlapRuleIndex[idx] = appliedCustomRuleIdx;
          overlapCellCounts[appliedCustomRuleIdx]++;
          cellObjectIndex[idx] = bestObjIdx;
          cellMaterialId[idx] = custom.name || `overlap:${rule.id}`;
          cellKx[idx] = Math.max(0.01, custom.kX);
          cellKy[idx] = Math.max(0.01, custom.kY);
          cellKz[idx] = Math.max(0.01, custom.kZ);
        } else if (bestObjIdx >= 0) {
          const obj = visibleObjects[bestObjIdx];
          cellObjectIndex[idx] = bestObjIdx;
          objectCellCounts[bestObjIdx]++;

          if (obj.type === 'pcb') {
            cellMaterialId[idx] = obj.materialId;
            const minDim = Math.min(obj.dx, obj.dy, obj.dz);
            const { kPlane, kNormal } = obj.traceLayers
              ? computePcbEffectiveConductivity(minDim, obj.traceLayers)
              : { kPlane: obj.kXY, kNormal: obj.kZ };
            if (obj.dx <= obj.dy && obj.dx <= obj.dz) {
              cellKx[idx] = kNormal;
              cellKy[idx] = kPlane;
              cellKz[idx] = kPlane;
            } else if (obj.dy <= obj.dx && obj.dy <= obj.dz) {
              cellKx[idx] = kPlane;
              cellKy[idx] = kNormal;
              cellKz[idx] = kPlane;
            } else {
              cellKx[idx] = kPlane;
              cellKy[idx] = kPlane;
              cellKz[idx] = kNormal;
            }
          } else if (obj.type === 'block') {
            if (obj.solidType === 'Fluid') {
              cellMaterialId[idx] = `fluid:${obj.fluidId ?? 'water'}`;
              cellKx[idx] = 0.607;
              cellKy[idx] = 0.607;
              cellKz[idx] = 0.607;
            } else {
              const mat = getMaterial(obj.materialId);
              cellMaterialId[idx] = mat.id;
              if (obj.orthotropicK) {
                cellKx[idx] = obj.orthotropicK.kx;
                cellKy[idx] = obj.orthotropicK.ky;
                cellKz[idx] = obj.orthotropicK.kz;
              } else if (obj.networkModel === 'CCM') {
                // Compact Conduction Model (Ch. 19 PQFP/BGA): anisotropic leadframe/die-flag spreading
                const kPlane = 28.0;
                const kNormal = 1.8;
                if (obj.dz <= obj.dx && obj.dz <= obj.dy) {
                  cellKx[idx] = kPlane;
                  cellKy[idx] = kPlane;
                  cellKz[idx] = kNormal;
                } else if (obj.dy <= obj.dx && obj.dy <= obj.dz) {
                  cellKx[idx] = kPlane;
                  cellKy[idx] = kNormal;
                  cellKz[idx] = kPlane;
                } else {
                  cellKx[idx] = kNormal;
                  cellKy[idx] = kPlane;
                  cellKz[idx] = kPlane;
                }
              } else if (obj.networkModel === 'TwoResistor') {
                // 2-Resistor Network Package shell (Ch. 19 TO-220 / 400-PBGA):
                // Isothermal outer shell node; internal R_jc & R_jb drop is evaluated on the 2-Resistor junction node
                const kShell = 200.0;
                cellKx[idx] = kShell;
                cellKy[idx] = kShell;
                cellKz[idx] = kShell;
              } else {
                cellKx[idx] = mat.kX;
                cellKy[idx] = mat.kY;
                cellKz[idx] = mat.kZ;
              }
            }
          } else if (obj.type === 'heatsink') {
            const mat = getMaterial(obj.materialId);
            cellMaterialId[idx] = mat.id;
            cellKx[idx] = mat.kX;
            cellKy[idx] = mat.kY;
            cellKz[idx] = mat.kZ;
          } else if (obj.type === 'source') {
            const mat = getMaterial('silicon');
            cellMaterialId[idx] = mat.id;
            cellKx[idx] = mat.kX;
            cellKy[idx] = mat.kY;
            cellKz[idx] = mat.kZ;
          } else {
            cellMaterialId[idx] = 'air';
          }
        }
      }
    }
  }

  // Ensure 100% power conservation even when a thin Source/Block is thinner than a coarse cell
  const findNearestAxisIdx = (coords: number[], val: number) => {
    for (let s = 0; s < coords.length - 1; s++) {
      if (val >= coords[s] && val <= coords[s + 1]) return s;
    }
    return Math.max(0, Math.min(coords.length - 2, val < coords[0] ? 0 : coords.length - 2));
  };

  // Ensure thin copper traces (Joule heating, e.g. 0.035 mm 1-oz Cu in Ch. 18) preserve full 2D planform cells
  for (let oi = 0; oi < visibleObjects.length; oi++) {
    const obj = visibleObjects[oi];
    if (obj.type !== 'block' || !obj.jouleHeating?.enabled) continue;
    if (objectCellCounts[oi] > 0) continue;

    const mat = getMaterial(obj.materialId);
    const ck = findNearestAxisIdx(zCoords, obj.z + obj.dz * 0.5);
    for (let j = 0; j < ny; j++) {
      const cy = 0.5 * (yCoords[j] + yCoords[j + 1]);
      if (cy < obj.y || cy > obj.y + obj.dy) continue;
      for (let i = 0; i < nx; i++) {
        const cx = 0.5 * (xCoords[i] + xCoords[i + 1]);
        if (cx < obj.x || cx > obj.x + obj.dx) continue;
        const cIdx = i + j * nx + ck * nx * ny;
        cellObjectIndex[cIdx] = oi;
        objectCellCounts[oi]++;
        cellMaterialId[cIdx] = mat.id;
        cellKx[cIdx] = obj.orthotropicK ? obj.orthotropicK.kx : mat.kX;
        cellKy[cIdx] = obj.orthotropicK ? obj.orthotropicK.ky : mat.kY;
        cellKz[cIdx] = obj.orthotropicK ? obj.orthotropicK.kz : mat.kZ;
      }
    }
  }

  for (let oi = 0; oi < visibleObjects.length; oi++) {
    const obj = visibleObjects[oi];
    const totalW =
      obj.type === 'source'
        ? obj.powerMode === 'TotalPower'
          ? obj.totalPowerW
          : obj.heatFluxWm2 * (obj.dx * 1e-3) * (obj.dy * 1e-3)
        : obj.type === 'block'
          ? obj.powerW
          : 0;
    if (totalW <= 0) continue;

    if (objectCellCounts[oi] === 0 && !maskedByOverlap[oi]) {
      // Fallback: inject power into the cell containing the object's center & mark it solid
      const ci = findNearestAxisIdx(xCoords, obj.x + obj.dx * 0.5);
      const cj = findNearestAxisIdx(yCoords, obj.y + obj.dy * 0.5);
      const ck = findNearestAxisIdx(zCoords, obj.z + obj.dz * 0.5);
      const cIdx = ci + cj * nx + ck * nx * ny;
      cellObjectIndex[cIdx] = oi;
      const mat = getMaterial('materialId' in obj ? obj.materialId : 'silicon');
      cellMaterialId[cIdx] = mat.id;
      if (obj.type === 'block' && obj.networkModel === 'TwoResistor') {
        cellKx[cIdx] = 200.0;
        cellKy[cIdx] = 200.0;
        cellKz[cIdx] = 200.0;
      } else if (obj.type === 'block' && obj.networkModel === 'CCM') {
        cellKx[cIdx] = 28.0;
        cellKy[cIdx] = 28.0;
        cellKz[cIdx] = 1.8;
      } else {
        cellKx[cIdx] = mat.kX;
        cellKy[cIdx] = mat.kY;
        cellKz[cIdx] = mat.kZ;
      }
      cellPowerW[cIdx] += totalW;
    }
  }

  for (let idx = 0; idx < totalCells; idx++) {
    const ri = cellOverlapRuleIndex[idx];
    if (ri >= 0) {
      const rule = overlapRules[ri];
      const count = overlapCellCounts[ri];
      if (rule?.mode === 'Custom' && rule.custom && typeof rule.custom.powerW === 'number' && count > 0) {
        cellPowerW[idx] = Math.max(0, rule.custom.powerW) / count;
        continue;
      }
    }
    const oi = cellObjectIndex[idx];
    if (oi < 0) continue;
    const obj = visibleObjects[oi];
    const count = objectCellCounts[oi];
    if (count <= 0) continue;

    if (obj.type === 'source') {
      const totalW =
        obj.powerMode === 'TotalPower'
          ? obj.totalPowerW
          : obj.heatFluxWm2 * (obj.dx * 1e-3) * (obj.dy * 1e-3);
      cellPowerW[idx] += totalW / count;
    } else if (obj.type === 'block' && obj.powerW > 0) {
      cellPowerW[idx] += obj.powerW / count;
    }
  }

  // Compute physical sub-grid fin/pin wetted area multiplier when thin fins/pins
  // are narrower than mesh resolution (PinFin or Extruded fins with finThicknessMm < minCellSizeMm)
  for (let oi = 0; oi < visibleObjects.length; oi++) {
    const obj = visibleObjects[oi];
    if (obj.type !== 'heatsink') continue;
    const isPin = obj.finType === 'PinFin' || obj.finType === 'StaggeredPinFin';
    const isThinUnresolvedFin = obj.finThicknessMm < minCellSizeMm;
    if (!isPin && !isThinUnresolvedFin) continue;

    const finH = Math.max(1, obj.dz - obj.baseThicknessMm) * 1e-3;
    const finT = obj.finThicknessMm * 1e-3;
    const dxM = obj.dx * 1e-3;
    const dyM = obj.dy * 1e-3;
    let physicalArea = dxM * dyM;
    if (isPin) {
      const nPins = Math.max(2, obj.finCount) * Math.max(2, obj.finCount2 ?? obj.finCount);
      physicalArea += nPins * (4 * finT * finH);
    } else {
      const finLen = obj.flowDirection === 'X' ? dxM : dyM;
      physicalArea += Math.max(2, obj.finCount) * (2 * finLen * finH);
    }

    // Measure actual resolved solid-fluid face area of this heatsink on this grid
    let resolvedArea = 0;
    for (let k = 0; k < nz; k++) {
      const dz = (zCoords[k + 1] - zCoords[k]) * 1e-3;
      for (let j = 0; j < ny; j++) {
        const dy = (yCoords[j + 1] - yCoords[j]) * 1e-3;
        for (let i = 0; i < nx; i++) {
          const idx = i + j * nx + k * nx * ny;
          if (cellObjectIndex[idx] !== oi) continue;
          const dx = (xCoords[i + 1] - xCoords[i]) * 1e-3;
          if (i > 0 && cellMaterialId[idx - 1] === 'air') resolvedArea += dy * dz;
          if (i < nx - 1 && cellMaterialId[idx + 1] === 'air') resolvedArea += dy * dz;
          if (j > 0 && cellMaterialId[idx - nx] === 'air') resolvedArea += dx * dz;
          if (j < ny - 1 && cellMaterialId[idx + nx] === 'air') resolvedArea += dx * dz;
          if (k > 0 && cellMaterialId[idx - nx * ny] === 'air') resolvedArea += dx * dy;
          if (k < nz - 1 && cellMaterialId[idx + nx * ny] === 'air') resolvedArea += dx * dy;
        }
      }
    }

    const rawRatio =
      resolvedArea > 1e-6 ? Math.max(1.0, physicalArea / resolvedArea) : 1.0;
    // Account for pin-fin efficiency (eta_f) and wake shielding
    const ratio = Math.min(5.0, 1.0 + 0.75 * (rawRatio - 1.0));
    if (ratio > 1.02) {
      for (let idx = 0; idx < totalCells; idx++) {
        if (cellObjectIndex[idx] === oi) {
          cellAreaFactor[idx] = ratio;
        }
      }
    }
  }

  return {
    nx,
    ny,
    nz,
    totalCells,
    cellObjectIndex,
    cellMaterialId,
    cellPowerW,
    cellKx,
    cellKy,
    cellKz,
    cellAreaFactor,
    cellOverlapRuleIndex,
  };
}

function buildSubRegionMesh(
  region: MeshRegionConfig,
  project: IcepakProject,
  visibleObjects: IcepakObject[],
  resFactor: number,
): SubRegionMesh | null {
  const { cabinet, meshSettings } = project;
  const regionObjects = visibleObjects.filter((o) =>
    region.objectIds.includes(o.id),
  );
  if (regionObjects.length === 0) return null;

  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  let zMin = Infinity;
  let zMax = -Infinity;

  const rawX: number[] = [];
  const rawY: number[] = [];
  const rawZ: number[] = [];

  for (const obj of regionObjects) {
    xMin = Math.min(xMin, obj.x);
    xMax = Math.max(xMax, obj.x + obj.dx);
    yMin = Math.min(yMin, obj.y);
    yMax = Math.max(yMax, obj.y + obj.dy);
    zMin = Math.min(zMin, obj.z);
    zMax = Math.max(zMax, obj.z + obj.dz);

    rawX.push(obj.x, obj.x + obj.dx);
    rawY.push(obj.y, obj.y + obj.dy);
    rawZ.push(obj.z, obj.z + obj.dz);
    if (obj.type === 'heatsink') {
      collectHeatsinkFinPlanes(obj, rawX, rawY, rawZ);
    }
  }

  const slackPlus = region.slackMaxMm ?? region.slackMm;
  const bounds = {
    xMin: Math.max(cabinet.xMin, xMin - region.slackMm.x),
    xMax: Math.min(cabinet.xMax, xMax + slackPlus.x),
    yMin: Math.max(cabinet.yMin, yMin - region.slackMm.y),
    yMax: Math.min(cabinet.yMax, yMax + slackPlus.y),
    zMin: Math.max(cabinet.zMin, zMin - region.slackMm.z),
    zMax: Math.min(cabinet.zMax, zMax + slackPlus.z),
  };

  const levelDiv = Math.max(1, Math.min(4, region.multiLevel));
  const localMaxStepX = Math.max(
    (bounds.xMax - bounds.xMin) / 14,
    (region.maxCellSizeMm * resFactor) / Math.sqrt(levelDiv),
  );
  const localMaxStepY = Math.max(
    (bounds.yMax - bounds.yMin) / 14,
    (region.maxCellSizeMm * resFactor) / Math.sqrt(levelDiv),
  );
  const localMaxStepZ = Math.max(
    (bounds.zMax - bounds.zMin) / 14,
    (region.maxCellSizeMm * resFactor) / Math.sqrt(levelDiv),
  );
  const localMinStep = Math.max(1.5, meshSettings.minCellSizeMm * resFactor);

  const xCoords = buildAxisCoordinates(
    bounds.xMin,
    bounds.xMax,
    rawX,
    localMaxStepX,
    localMinStep,
    meshSettings.maxSizeRatio ?? 1.8,
  );
  const yCoords = buildAxisCoordinates(
    bounds.yMin,
    bounds.yMax,
    rawY,
    localMaxStepY,
    localMinStep,
    meshSettings.maxSizeRatio ?? 1.8,
  );
  const zCoords = buildAxisCoordinates(
    bounds.zMin,
    bounds.zMax,
    rawZ,
    localMaxStepZ,
    localMinStep,
    meshSettings.maxSizeRatio ?? 1.8,
  );

  const grid = populateGridCells(
    xCoords,
    yCoords,
    zCoords,
    visibleObjects,
    meshSettings.minCellSizeMm,
    project.overlapRules ?? [],
  );
  return {
    regionId: region.id,
    name: region.name,
    bounds,
    xCoords,
    yCoords,
    zCoords,
    ...grid,
  };
}

/**
 * Auto-detects Non-Conformal MeshRegions for any Heatsinks not already covered by user regions.
 */
export function buildEffectiveRegions(
  project: IcepakProject,
  visibleObjects: IcepakObject[],
): MeshRegionConfig[] {
  const userRegions = (project.meshSettings.regions ?? []).filter((r) => {
    if (!r.enabled) return false;
    return visibleObjects.some((o) => r.objectIds.includes(o.id));
  });

  if (!(project.meshSettings.autoDetectRegions ?? true)) {
    return userRegions;
  }

  const coveredIds = new Set(userRegions.flatMap((r) => r.objectIds));
  const autoRegions: MeshRegionConfig[] = [];

  for (const obj of visibleObjects) {
    if (obj.type === 'heatsink' && !coveredIds.has(obj.id)) {
      // Group heatsink + any directly touching/nearby blocks/sources
      const groupIds = [obj.id];
      for (const other of visibleObjects) {
        if (other.id === obj.id || coveredIds.has(other.id)) continue;
        if (other.type === 'block' || other.type === 'source') {
          const overlapX = other.x <= obj.x + obj.dx + 4 && other.x + other.dx >= obj.x - 4;
          const overlapY = other.y <= obj.y + obj.dy + 4 && other.y + other.dy >= obj.y - 4;
          const nearZ = other.z <= obj.z + obj.dz + 8 && other.z + other.dz >= obj.z - 8;
          if (overlapX && overlapY && nearZ) {
            groupIds.push(other.id);
          }
        }
      }
      groupIds.forEach((id) => coveredIds.add(id));
      autoRegions.push({
        id: `auto_mr_${obj.id}`,
        name: `AutoRegion_${obj.name}`,
        enabled: true,
        objectIds: groupIds,
        slackMm: { x: 10, y: 10, z: 8 },
        maxCellSizeMm: 5.5,
        multiLevel: 2,
      });
    }
  }

  return [...userRegions, ...autoRegions];
}

/**
 * Generates 3D Hexa-Cartesian mesh supporting 8 ANSYS Icepak / CFD modes:
 * 1. Uniform (Pure uniform structured Cartesian grid across the cabinet)
 * 2. Conformal (Global 1-to-1 object-aligned with fin planes)
 * 3. NonConformal (Coarse background + MeshRegions with Slack & Multi-Level)
 * 4. MultiLevel (Global + multi-level octree-style local regions with buffer layers)
 * 5. CutCell (Object-fitted inflation boundary layers + smooth geometric grading)
 * 6. HexCore (Non-Conformal core + tight grading + downstream wake refinement planes)
 * 7. BoundaryLayer (Multi-layer geometrically graded wall boundary-layer planes)
 * 8. DualAdaptive (Automatic thermal-gradient sub-regions around all heat sources)
 */
export function generateCartesianMesh(
  project: IcepakProject,
  trial?: ParametricTrial,
): CartesianMesh {
  const { cabinet, meshSettings } = project;
  const { objects } = applyTrialOverrides(project, trial);
  const visibleObjects = objects.filter((o) => o.visible);

  const meshMode = meshSettings.meshMode ?? 'NonConformal';
  const rawRatio = meshSettings.maxSizeRatio ?? 1.8;
  const maxSizeRatio =
    meshMode === 'Uniform'
      ? 1.0
      : meshMode === 'HexCore'
        ? Math.min(rawRatio, 1.35)
        : meshMode === 'BoundaryLayer'
          ? Math.min(rawRatio, 1.5)
          : rawRatio;
  const bufferLayers = Math.max(1, meshSettings.bufferLayers ?? 2);

  const resFactor =
    meshSettings.resolution === 'Coarse'
      ? 1.35
      : meshSettings.resolution === 'Fine'
        ? 0.65
        : 1.0;

  const modeStepScale =
    meshMode === 'CutCell' || meshMode === 'BoundaryLayer'
      ? 0.85
      : meshMode === 'DualAdaptive'
        ? 0.78
        : meshMode === 'HexCore'
          ? 0.9
          : 1.0;

  const maxStep = Math.max(
    3,
    meshSettings.maxCellSizeMm * resFactor * modeStepScale,
  );
  const minStep = Math.max(
    0.7,
    meshSettings.minCellSizeMm *
      resFactor *
      (meshMode === 'CutCell' || meshMode === 'BoundaryLayer' ? 0.65 : 1.0),
  );

  const rawX: number[] = [];
  const rawY: number[] = [];
  const rawZ: number[] = [];

  const usesSubRegions =
    meshMode === 'NonConformal' ||
    meshMode === 'MultiLevel' ||
    meshMode === 'HexCore' ||
    meshMode === 'DualAdaptive';

  const baseRegions = usesSubRegions
    ? buildEffectiveRegions(project, visibleObjects)
    : [];

  // DualAdaptive automatically adds sub-regions around every heat-dissipating object not yet covered
  const activeRegions = [...baseRegions];
  if (meshMode === 'DualAdaptive') {
    const covered = new Set(activeRegions.flatMap((r) => r.objectIds));
    for (const obj of visibleObjects) {
      if (covered.has(obj.id)) continue;
      const isHeatObject =
        obj.type === 'source' ||
        (obj.type === 'block' && obj.powerW > 0);
      if (!isHeatObject) continue;
      covered.add(obj.id);
      activeRegions.push({
        id: `adaptive_mr_${obj.id}`,
        name: `Adaptive_${obj.name}`,
        enabled: true,
        objectIds: [obj.id],
        slackMm: { x: 8, y: 8, z: 6 },
        maxCellSizeMm: Math.max(2.5, minStep * 2.5),
        multiLevel: 2,
      });
    }
  }

  const regionObjectIdSet = new Set(activeRegions.flatMap((r) => r.objectIds));

  if (meshMode !== 'Uniform' && meshSettings.objectAligned) {
    for (const obj of visibleObjects) {
      if (
        (meshMode === 'NonConformal' || meshMode === 'DualAdaptive') &&
        regionObjectIdSet.has(obj.id)
      ) {
        continue;
      }
      rawX.push(obj.x, obj.x + obj.dx);
      rawY.push(obj.y, obj.y + obj.dy);
      rawZ.push(obj.z, obj.z + obj.dz);

      // CutCell adds 1 boundary-layer inflation plane; BoundaryLayer adds 3 graded wall-normal layers
      if (
        (meshMode === 'CutCell' || meshMode === 'BoundaryLayer') &&
        obj.type !== 'fan' &&
        obj.type !== 'opening'
      ) {
        const bl = Math.max(1.0, minStep * 1.05);
        const offsets =
          meshMode === 'BoundaryLayer' ? [0.5 * bl, 1.4 * bl, 2.8 * bl] : [bl];
        for (const off of offsets) {
          rawX.push(obj.x - off, obj.x + obj.dx + off);
          rawY.push(obj.y - off, obj.y + obj.dy + off);
          rawZ.push(obj.z - off, obj.z + obj.dz + off);
        }
      }

      // HexCore adds downstream wake refinement planes along fan / heatsink flow direction
      if (meshMode === 'HexCore') {
        if (obj.type === 'fan') {
          const wakeLen = Math.max(30, Math.min(120, 0.35 * (cabinet.xMax - cabinet.xMin)));
          if (obj.direction === '+X') rawX.push(obj.x + obj.dx + wakeLen * 0.5, obj.x + obj.dx + wakeLen);
          else if (obj.direction === '-X') rawX.push(obj.x - wakeLen * 0.5, obj.x - wakeLen);
          else if (obj.direction === '+Y') rawY.push(obj.y + obj.dy + wakeLen * 0.5, obj.y + obj.dy + wakeLen);
          else if (obj.direction === '-Y') rawY.push(obj.y - wakeLen * 0.5, obj.y - wakeLen);
          else if (obj.direction === '+Z') rawZ.push(obj.z + obj.dz + wakeLen * 0.5, obj.z + obj.dz + wakeLen);
          else if (obj.direction === '-Z') rawZ.push(obj.z - wakeLen * 0.5, obj.z - wakeLen);
        }
      }

      if (
        (meshMode === 'Conformal' ||
          meshMode === 'CutCell' ||
          meshMode === 'BoundaryLayer') &&
        obj.type === 'heatsink'
      ) {
        collectHeatsinkFinPlanes(obj, rawX, rawY, rawZ);
      }
    }
  }

  const xCoords = buildAxisCoordinates(
    cabinet.xMin,
    cabinet.xMax,
    rawX,
    maxStep,
    minStep,
    maxSizeRatio,
  );
  const yCoords = buildAxisCoordinates(
    cabinet.yMin,
    cabinet.yMax,
    rawY,
    maxStep,
    minStep,
    maxSizeRatio,
  );
  const zCoords = buildAxisCoordinates(
    cabinet.zMin,
    cabinet.zMax,
    rawZ,
    maxStep,
    minStep,
    maxSizeRatio,
  );

  const globalGrid = populateGridCells(
    xCoords,
    yCoords,
    zCoords,
    visibleObjects,
    meshSettings.minCellSizeMm,
    project.overlapRules ?? [],
  );

  const subRegions: SubRegionMesh[] = [];
  if (usesSubRegions) {
    for (const reg of activeRegions) {
      const effectiveReg: MeshRegionConfig =
        meshMode === 'MultiLevel'
          ? {
              ...reg,
              multiLevel: Math.min(4, reg.multiLevel + 1),
              slackMm: {
                x: reg.slackMm.x + bufferLayers * 2,
                y: reg.slackMm.y + bufferLayers * 2,
                z: reg.slackMm.z + bufferLayers * 1.5,
              },
            }
          : reg;
      const sub = buildSubRegionMesh(
        effectiveReg,
        project,
        visibleObjects,
        resFactor,
      );
      if (sub) subRegions.push(sub);
    }
  }

  const totalCombinedCells =
    globalGrid.totalCells +
    subRegions.reduce((acc, s) => acc + s.totalCells, 0);

  return {
    meshMode,
    xCoords,
    yCoords,
    zCoords,
    ...globalGrid,
    totalCombinedCells,
    quality: computeQualityMetrics(
      xCoords,
      yCoords,
      zCoords,
      visibleObjects,
      meshSettings.minCellSizeMm,
    ),
    subRegions,
  };
}
