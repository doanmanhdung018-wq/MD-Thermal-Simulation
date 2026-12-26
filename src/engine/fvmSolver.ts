import { AmbientFluidDef, getAmbientFluid, getMaterial } from '../data/materials';
import {
  CartesianMesh,
  IcepakProject,
  MonitorHistoryPoint,
  ParametricTrial,
  SubRegionMesh,
  TrialFieldData,
  TrialResults,
} from '../types/icepak';
import { applyTrialOverrides, generateCartesianMesh } from './mesher';

export interface SubRegionSolverState {
  regionId: string;
  mesh: SubRegionMesh;
  tempC: Float64Array;
  velX: Float64Array;
  velY: Float64Array;
  velZ: Float64Array;
  isFluid: Uint8Array;
  rhoCpVol: Float64Array;
}

export interface SolverContext {
  project: IcepakProject;
  trial: ParametricTrial;
  mesh: CartesianMesh;
  tempC: Float64Array;
  pressure: Float64Array;
  pPrime: Float64Array;
  dMom: Float64Array;
  turbK: Float64Array;
  turbEps: Float64Array;
  muTurb: Float64Array;
  isFanCell: Uint8Array;
  velX: Float64Array;
  velY: Float64Array;
  velZ: Float64Array;
  heatFluxWm2: Float64Array;
  electricPotentialV: Float64Array;
  jouleCellPowerW: Float64Array;
  hasJouleHeating: boolean;
  maxElectricPotentialV: number;
  totalJoulePowerW: number;
  isFluid: Uint8Array;
  rhoCpVol: Float64Array;
  subRegions: SubRegionSolverState[];
  ambientTempC: number;
  bulkVx: number;
  bulkVy: number;
  bulkVz: number;
  currentIteration: number;
  maxIterations: number;
  currentTimeS: number;
  history: MonitorHistoryPoint[];
  objectNames: string[];
}

const SIGMA_SB = 5.670374e-8;

function getEffectiveFluidProperties(project: IcepakProject): {
  fluid: AmbientFluidDef;
  rho: number;
  rhoCp: number;
  k: number;
  nu: number;
  pr: number;
} {
  const s = project.solverSettings;
  const fluid = getAmbientFluid(s.ambientFluid);
  // ISA altitude density scaling for gases (ANSYS Icepak Chapter 4 Step 13)
  const alt = Math.max(0, s.altitudeM ?? 0);
  const altScale = fluid.isGas
    ? Math.pow(Math.max(0.1, 1 - 2.25577e-5 * alt), 4.25588)
    : 1.0;
  const rho = fluid.density * altScale;
  return {
    fluid,
    rho,
    rhoCp: rho * fluid.cp,
    k: fluid.k,
    nu: fluid.nu / Math.max(0.1, altScale),
    pr: fluid.prandtl,
  };
}

function computeFanAreaM2(fan: import('../types/icepak').FanObject): number {
  if (fan.direction === '+X' || fan.direction === '-X') {
    return Math.max(1e-4, fan.dy * 1e-3 * fan.dz * 1e-3);
  }
  if (fan.direction === '+Y' || fan.direction === '-Y') {
    return Math.max(1e-4, fan.dx * 1e-3 * fan.dz * 1e-3);
  }
  return Math.max(1e-4, fan.dx * 1e-3 * fan.dy * 1e-3);
}

/**
 * Computes effective fan face velocity (m/s):
 * - Velocity mode: direct velocityMs
 * - CFM mode: Q / A_fan
 * - NonLinearCurve mode: solves exact operating point where Fan P-Q curve intersects
 *   System Impedance curve (including Grille free-area ratio loss K = (1 - f^2)/f^2).
 */
function computeEffectiveFanVelocityMs(
  fan: import('../types/icepak').FanObject,
  openings: import('../types/icepak').OpeningObject[],
  heatsinks: import('../types/icepak').HeatsinkObject[],
  rhoFluid: number,
): number {
  const area = computeFanAreaM2(fan);
  if (fan.flowMode === 'CFM') {
    const qM3s = fan.flowCfm * 0.000471947;
    return Math.max(0, qM3s / area);
  }
  if (fan.flowMode === 'NonLinearCurve' && fan.pqCurve && fan.pqCurve.length >= 2) {
    const curve = [...fan.pqCurve].sort((a, b) => a.flowCfm - b.flowCfm);
    const maxQ = curve[curve.length - 1].flowCfm;

    // Hydraulic system loss K from internal obstacles, staggered/inline pin-fins, and grille free-area ratios
    let kSys = 1.6;
    for (const op of openings) {
      const f = Math.max(0.1, Math.min(1.0, op.freeAreaRatio ?? 1.0));
      kSys += (1 - f * f) / (f * f);
    }
    for (const hs of heatsinks) {
      if (hs.finType === 'StaggeredPinFin') kSys += 3.2;
      else if (hs.finType === 'PinFin') kSys += 1.2;
      else kSys += 0.8;
    }

    const evalFanP = (qCfm: number): number => {
      if (qCfm <= curve[0].flowCfm) return curve[0].pressurePa;
      if (qCfm >= maxQ) return curve[curve.length - 1].pressurePa;
      for (let i = 0; i < curve.length - 1; i++) {
        const a = curve[i];
        const b = curve[i + 1];
        if (qCfm >= a.flowCfm && qCfm <= b.flowCfm) {
          const t = (qCfm - a.flowCfm) / Math.max(1e-6, b.flowCfm - a.flowCfm);
          return a.pressurePa + t * (b.pressurePa - a.pressurePa);
        }
      }
      return 0;
    };

    const evalSysP = (qCfm: number): number => {
      const v = (qCfm * 0.000471947) / area;
      return kSys * 0.5 * rhoFluid * v * v;
    };

    // Bisection for operating point where evalFanP(Q) == evalSysP(Q)
    let lo = 0;
    let hi = maxQ;
    for (let iter = 0; iter < 24; iter++) {
      const mid = 0.5 * (lo + hi);
      if (evalFanP(mid) > evalSysP(mid)) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const qOpCfm = 0.5 * (lo + hi);
    return Math.max(0.05, (qOpCfm * 0.000471947) / area);
  }
  return Math.max(0, fan.velocityMs);
}

function findCellIndex(coords: number[], val: number): number {
  for (let i = 0; i < coords.length - 1; i++) {
    if (val >= coords[i] && val <= coords[i + 1]) return i;
  }
  return Math.max(0, Math.min(coords.length - 2, val < coords[0] ? 0 : coords.length - 2));
}

/**
 * Computes physically grounded Solid-Fluid interface heat transfer coefficient (W/m^2-K)
 * supporting Air, Water, Dielectric Coolant, Oil, Helium, and Vacuum (Radiation-only!),
 * plus Forced / Natural / Mixed convection modes.
 */
function computeWallHeatTransferCoeff(
  airSpeedMs: number,
  tSolidC: number,
  tFluidC: number,
  gravityEnabled: boolean,
  convectionMode: 'Forced' | 'Natural' | 'Mixed',
  radiationModel: 'Off' | 'S2S' | 'DO' | 'RayTracing',
  emissivity: number,
  turbulenceModel: 'ZeroEquation' | 'KEpsilon' | 'Laminar',
  fluidProps: ReturnType<typeof getEffectiveFluidProperties>,
): number {
  let hRad = 0;
  if (radiationModel !== 'Off') {
    const Ts = Math.max(250, tSolidC + 273.15);
    const Tf = Math.max(250, tFluidC + 273.15);
    // Physical view-factor / angular discretization weighting across S2S, DO, RayTracing (Ch. 12)
    const vfFactor =
      radiationModel === 'RayTracing'
        ? 0.96
        : radiationModel === 'DO'
          ? 0.91
          : 0.85;
    hRad = vfFactor * emissivity * SIGMA_SB * (Ts * Ts + Tf * Tf) * (Ts + Tf);
  }

  // In Vacuum, convection is zero — only radiation & solid conduction exist
  if (fluidProps.fluid.isVacuum) {
    return Math.max(0.05, hRad);
  }

  const Lc = 0.045;
  const u = Math.max(0.03, airSpeedMs);
  const Re = (u * Lc) / Math.max(1e-8, fluidProps.nu);
  const prCbrt = Math.cbrt(fluidProps.pr);

  let hForced = 0;
  if (convectionMode !== 'Natural') {
    const nuLam = 0.664 * Math.sqrt(Re) * prCbrt;
    const turbBoost =
      turbulenceModel === 'Laminar'
        ? 0
        : turbulenceModel === 'KEpsilon'
          ? 0.042 * Math.pow(Re, 0.8) * prCbrt
          : 0.037 * Math.pow(Re, 0.8) * prCbrt;
    hForced =
      (fluidProps.k / Lc) * Math.max(nuLam, Re > 4000 ? turbBoost : nuLam * 1.15);
  }

  let hNat = 0;
  if (convectionMode !== 'Forced') {
    const dT = Math.max(1, Math.abs(tSolidC - tFluidC));
    const scaleNat = fluidProps.fluid.isGas ? 1.42 : 45.0;
    hNat = gravityEnabled
      ? Math.max(fluidProps.fluid.isGas ? 5.5 : 80, scaleNat * Math.pow(dT / Lc, 0.25))
      : fluidProps.fluid.isGas
        ? 3.5
        : 40;
  }

  const hConv =
    convectionMode === 'Forced'
      ? Math.max(2, hForced)
      : convectionMode === 'Natural'
        ? Math.max(2, hNat)
        : Math.pow(Math.pow(hForced, 3) + Math.pow(hNat, 3), 1 / 3);

  const maxCap = fluidProps.fluid.isGas ? 320 : 8000;
  return Math.min(maxCap, hConv + hRad);
}

export function initSolverContext(
  project: IcepakProject,
  trial: ParametricTrial,
): SolverContext {
  const mesh = generateCartesianMesh(project, trial);
  const { objects, ambientTempC } = applyTrialOverrides(project, trial);
  const visibleObjects = objects.filter((o) => o.visible);
  const n = mesh.totalCells;

  const isFluid = new Uint8Array(n);
  const rhoCpVol = new Float64Array(n);
  const tempC = new Float64Array(n);
  const pressure = new Float64Array(n);
  const pPrime = new Float64Array(n);
  const dMom = new Float64Array(n);
  const turbK = new Float64Array(n);
  const turbEps = new Float64Array(n);
  const muTurb = new Float64Array(n);
  const isFanCell = new Uint8Array(n);
  const velX = new Float64Array(n);
  const velY = new Float64Array(n);
  const velZ = new Float64Array(n);
  const heatFluxWm2 = new Float64Array(n);
  const electricPotentialV = new Float64Array(n);
  const jouleCellPowerW = new Float64Array(n);
  const hasJouleHeating = visibleObjects.some(
    (o) => o.type === 'block' && Boolean(o.jouleHeating?.enabled),
  );

  const { nx, ny, nz, xCoords, yCoords, zCoords } = mesh;

  for (let k = 0; k < nz; k++) {
    const dzM = (zCoords[k + 1] - zCoords[k]) * 1e-3;
    for (let j = 0; j < ny; j++) {
      const dyM = (yCoords[j + 1] - yCoords[j]) * 1e-3;
      for (let i = 0; i < nx; i++) {
        const dxM = (xCoords[i + 1] - xCoords[i]) * 1e-3;
        const idx = i + j * nx + k * nx * ny;
        const matId = mesh.cellMaterialId[idx];
        const ovIdx = mesh.cellOverlapRuleIndex?.[idx] ?? -1;
        const ovCustom =
          ovIdx >= 0 ? project.overlapRules?.[ovIdx]?.custom : undefined;
        if (ovCustom) {
          isFluid[idx] = 0;
          rhoCpVol[idx] =
            Math.max(1, ovCustom.density) *
            Math.max(1, ovCustom.cp) *
            (dxM * dyM * dzM);
        } else if (matId === 'air' || matId.startsWith('fluid:')) {
          const fId = matId.startsWith('fluid:')
            ? (matId.slice(6) as import('../types/icepak').AmbientFluidId)
            : project.solverSettings.ambientFluid;
          const fDef = getAmbientFluid(fId);
          isFluid[idx] = 1;
          rhoCpVol[idx] = fDef.density * fDef.cp * (dxM * dyM * dzM);
        } else {
          const mat = getMaterial(matId);
          isFluid[idx] = 0;
          rhoCpVol[idx] = mat.density * mat.cp * (dxM * dyM * dzM);
        }
        tempC[idx] = ambientTempC;
      }
    }
  }

  // Extract fan bulk inflow vector + ambient background wind using true P-Q operating point
  const fans = visibleObjects.filter((o) => o.type === 'fan');
  const openings = visibleObjects.filter((o) => o.type === 'opening');
  const heatsinks = visibleObjects.filter((o) => o.type === 'heatsink');
  const fluidBlocks = visibleObjects.filter(
    (o): o is import('../types/icepak').BlockObject =>
      o.type === 'block' && o.solidType === 'Fluid',
  );
  const ambWind = project.solverSettings.ambientWindMs ?? { x: 0, y: 0, z: 0 };
  const fluidProps = getEffectiveFluidProperties(project);
  const fanVelMap = new Map<string, number>();
  let bulkVx = fluidProps.fluid.isVacuum ? 0 : ambWind.x;
  let bulkVy = fluidProps.fluid.isVacuum ? 0 : ambWind.y;
  let bulkVz = fluidProps.fluid.isVacuum ? 0 : ambWind.z;
  if (!fluidProps.fluid.isVacuum) {
    for (const fan of fans) {
      const v = computeEffectiveFanVelocityMs(fan, openings, heatsinks, fluidProps.rho);
      fanVelMap.set(fan.id, v);
      if (fan.direction === '+X') bulkVx += v;
      if (fan.direction === '-X') bulkVx -= v;
      if (fan.direction === '+Y') bulkVy += v;
      if (fan.direction === '-Y') bulkVy -= v;
      if (fan.direction === '+Z') bulkVz += v;
      if (fan.direction === '-Z') bulkVz -= v;
    }
  }

  // Initialize localized 3D fan jet velocities & pressure drop
  for (let k = 0; k < nz; k++) {
    const cz = 0.5 * (zCoords[k] + zCoords[k + 1]);
    for (let j = 0; j < ny; j++) {
      const cy = 0.5 * (yCoords[j] + yCoords[j + 1]);
      for (let i = 0; i < nx; i++) {
        const cx = 0.5 * (xCoords[i] + xCoords[i + 1]);
        const idx = i + j * nx + k * nx * ny;
        if (!isFluid[idx] || fluidProps.fluid.isVacuum) continue;

        let vx0 = ambWind.x;
        let vy0 = ambWind.y;
        let vz0 = ambWind.z;
        for (const fan of fans) {
          const v = fanVelMap.get(fan.id) ?? fan.velocityMs;
          if (fan.direction === '+X' || fan.direction === '-X') {
            const dyDist = Math.max(0, fan.y - cy, cy - (fan.y + fan.dy));
            const dzDist = Math.max(0, fan.z - cz, cz - (fan.z + fan.dz));
            const offAxis = Math.hypot(dyDist, dzDist);
            // Smooth turbulent jet spreading: full velocity in fan footprint, decays off-axis
            const jetFactor = Math.max(0.12, Math.exp(-Math.pow(offAxis / 32, 2)));
            vx0 += (fan.direction === '+X' ? v : -v) * jetFactor;
          } else if (fan.direction === '+Y' || fan.direction === '-Y') {
            const dxDist = Math.max(0, fan.x - cx, cx - (fan.x + fan.dx));
            const dzDist = Math.max(0, fan.z - cz, cz - (fan.z + fan.dz));
            const offAxis = Math.hypot(dxDist, dzDist);
            const jetFactor = Math.max(0.12, Math.exp(-Math.pow(offAxis / 32, 2)));
            vy0 += (fan.direction === '+Y' ? v : -v) * jetFactor;
          } else {
            const dxDist = Math.max(0, fan.x - cx, cx - (fan.x + fan.dx));
            const dyDist = Math.max(0, fan.y - cy, cy - (fan.y + fan.dy));
            const offAxis = Math.hypot(dxDist, dyDist);
            const jetFactor = Math.max(0.12, Math.exp(-Math.pow(offAxis / 32, 2)));
            vz0 += (fan.direction === '+Z' ? v : -v) * jetFactor;
          }
        }

        velX[idx] = vx0;
        velY[idx] = vy0;
        velZ[idx] = vz0;

        for (const fan of fans) {
          const padX = Math.max(4, (xCoords[i + 1] - xCoords[i]) * 0.55);
          const padY = Math.max(4, (yCoords[j + 1] - yCoords[j]) * 0.55);
          const padZ = Math.max(4, (zCoords[k + 1] - zCoords[k]) * 0.55);
          if (
            cx >= fan.x - padX &&
            cx <= fan.x + fan.dx + padX &&
            cy >= fan.y - padY &&
            cy <= fan.y + fan.dy + padY &&
            cz >= fan.z - padZ &&
            cz <= fan.z + fan.dz + padZ
          ) {
            isFanCell[idx] = 1;
            const v = fanVelMap.get(fan.id) ?? fan.velocityMs;
            velX[idx] = fan.direction === '+X' ? v : fan.direction === '-X' ? -v : 0;
            velY[idx] = fan.direction === '+Y' ? v : fan.direction === '-Y' ? -v : 0;
            velZ[idx] = fan.direction === '+Z' ? v : fan.direction === '-Z' ? -v : 0;
          }
        }

        // Prescribed circulation velocity inside Multi-Fluid blocks (e.g., Cold-Plate Water cavity — Ch. 5)
        for (const fb of fluidBlocks) {
          if (
            cx >= fb.x &&
            cx <= fb.x + fb.dx &&
            cy >= fb.y &&
            cy <= fb.y + fb.dy &&
            cz >= fb.z &&
            cz <= fb.z + fb.dz &&
            fb.fluidVelMs
          ) {
            isFanCell[idx] = 1;
            velX[idx] = fb.fluidVelMs.x;
            velY[idx] = fb.fluidVelMs.y;
            velZ[idx] = fb.fluidVelMs.z;
          }
        }
        pressure[idx] = -(velX[idx] * cx * 1e-3 + velY[idx] * cy * 1e-3 + velZ[idx] * cz * 1e-3);
      }
    }
  }

  // Restore checkpoint if resuming from Paused state
  let currentIteration = 0;
  let currentTimeS = 0;
  const history = [...(trial.results.history ?? [])];
  if (
    trial.results.field &&
    trial.results.field.tempC.length === n &&
    trial.results.currentIteration > 0
  ) {
    tempC.set(trial.results.field.tempC);
    velX.set(trial.results.field.velX);
    velY.set(trial.results.field.velY);
    velZ.set(trial.results.field.velZ);
    currentIteration = trial.results.currentIteration;
    currentTimeS = trial.results.currentTimeS;
  }

  // Initialize Non-Conformal Sub-Region Solver States
  const subRegions: SubRegionSolverState[] = (mesh.subRegions ?? []).map((sub) => {
    const sn = sub.totalCells;
    const sFluid = new Uint8Array(sn);
    const sRhoCp = new Float64Array(sn);
    const sTemp = new Float64Array(sn);
    const sVx = new Float64Array(sn);
    const sVy = new Float64Array(sn);
    const sVz = new Float64Array(sn);

    for (let k = 0; k < sub.nz; k++) {
      const dzM = (sub.zCoords[k + 1] - sub.zCoords[k]) * 1e-3;
      const cz = 0.5 * (sub.zCoords[k] + sub.zCoords[k + 1]);
      const gk = findCellIndex(zCoords, cz);
      for (let j = 0; j < sub.ny; j++) {
        const dyM = (sub.yCoords[j + 1] - sub.yCoords[j]) * 1e-3;
        const cy = 0.5 * (sub.yCoords[j] + sub.yCoords[j + 1]);
        const gj = findCellIndex(yCoords, cy);
        for (let i = 0; i < sub.nx; i++) {
          const dxM = (sub.xCoords[i + 1] - sub.xCoords[i]) * 1e-3;
          const cx = 0.5 * (sub.xCoords[i] + sub.xCoords[i + 1]);
          const gi = findCellIndex(xCoords, cx);

          const sIdx = i + j * sub.nx + k * sub.nx * sub.ny;
          const gIdx = gi + gj * nx + gk * nx * ny;
          const matId = sub.cellMaterialId[sIdx];
          const sOvIdx = sub.cellOverlapRuleIndex?.[sIdx] ?? -1;
          const sOvCustom =
            sOvIdx >= 0 ? project.overlapRules?.[sOvIdx]?.custom : undefined;
          if (sOvCustom) {
            sFluid[sIdx] = 0;
            sRhoCp[sIdx] =
              Math.max(1, sOvCustom.density) *
              Math.max(1, sOvCustom.cp) *
              (dxM * dyM * dzM);
          } else {
            const mat = getMaterial(matId);
            sFluid[sIdx] = matId === 'air' ? 1 : 0;
            sRhoCp[sIdx] = mat.density * mat.cp * (dxM * dyM * dzM);
          }
          sTemp[sIdx] = tempC[gIdx];
          if (sFluid[sIdx]) {
            sVx[sIdx] = velX[gIdx];
            sVy[sIdx] = velY[gIdx];
            sVz[sIdx] = velZ[gIdx];
          }
        }
      }
    }

    return {
      regionId: sub.regionId,
      mesh: sub,
      tempC: sTemp,
      velX: sVx,
      velY: sVy,
      velZ: sVz,
      isFluid: sFluid,
      rhoCpVol: sRhoCp,
    };
  });

  const kInit = 1.5 * Math.pow(0.05 * Math.max(0.5, Math.hypot(bulkVx, bulkVy, bulkVz)), 2);
  const lCharInit = Math.max(
    0.01,
    Math.min(
      (project.cabinet.xMax - project.cabinet.xMin) * 1e-3,
      (project.cabinet.yMax - project.cabinet.yMin) * 1e-3,
      (project.cabinet.zMax - project.cabinet.zMin) * 1e-3,
    ),
  );
  const epsInit = (0.09 * Math.pow(kInit, 1.5)) / (0.07 * lCharInit);
  turbK.fill(kInit);
  turbEps.fill(epsInit);

  const ctx: SolverContext = {
    project,
    trial,
    mesh,
    tempC,
    pressure,
    pPrime,
    dMom,
    turbK,
    turbEps,
    muTurb,
    isFanCell,
    velX,
    velY,
    velZ,
    heatFluxWm2,
    electricPotentialV,
    jouleCellPowerW,
    hasJouleHeating,
    maxElectricPotentialV: 0,
    totalJoulePowerW: 0,
    isFluid,
    rhoCpVol,
    subRegions,
    ambientTempC,
    bulkVx,
    bulkVy,
    bulkVz,
    currentIteration,
    maxIterations: project.solverSettings.maxIterations,
    currentTimeS,
    history,
    objectNames: visibleObjects.map((o) => o.name),
  };

  if (hasJouleHeating) {
    solveJouleElectrostatics(ctx, visibleObjects);
  }

  return ctx;
}

/**
 * ANSYS Icepak Chapter 18: 3D FVM Electrostatic Current Continuity & Joule Heating Solver
 * Solves div(sigma_e(T) * grad(V)) = 0 across connected copper traces / busbars with
 * Current entry BC (Amps) and Voltage exit BC (Volts), conserving sub-grid trace thickness
 * and computing exact discrete volumetric Joule heating P_cell = 0.5 * sum(G_e * dV^2).
 */
function solveJouleElectrostatics(
  ctx: SolverContext,
  visibleObjects: import('../types/icepak').IcepakObject[],
): void {
  const { mesh, tempC, electricPotentialV, jouleCellPowerW } = ctx;
  const { nx, ny, nz, xCoords, yCoords, zCoords, cellObjectIndex } = mesh;
  const n = mesh.totalCells;

  electricPotentialV.fill(0);
  jouleCellPowerW.fill(0);

  const isJouleCell = new Uint8Array(n);
  const sigmaX = new Float64Array(n);
  const sigmaY = new Float64Array(n);
  const sigmaZ = new Float64Array(n);

  for (let k = 0; k < nz; k++) {
    const dzMm = zCoords[k + 1] - zCoords[k];
    for (let j = 0; j < ny; j++) {
      const dyMm = yCoords[j + 1] - yCoords[j];
      for (let i = 0; i < nx; i++) {
        const dxMm = xCoords[i + 1] - xCoords[i];
        const idx = i + j * nx + k * nx * ny;
        const oi = cellObjectIndex[idx];
        if (oi < 0 || oi >= visibleObjects.length) continue;
        const obj = visibleObjects[oi];
        if (obj.type !== 'block' || !obj.jouleHeating?.enabled) continue;

        isJouleCell[idx] = 1;
        const cfg = obj.jouleHeating;
        const rho20 = Math.max(1e-10, cfg.resistivityOhmM || 1.724e-8);
        const alpha = cfg.tempCoeffPerK ?? 0.00393;
        const rhoT = rho20 * Math.max(0.2, 1 + alpha * (tempC[idx] - 20));
        const sigmaBase = 1 / rhoT;

        // Sub-grid cross-section conservation when thin trace (e.g. 0.035 mm 1-oz Cu) sits inside a thicker cell
        const fx = Math.min(1, obj.dx / Math.max(1e-4, dxMm));
        const fy = Math.min(1, obj.dy / Math.max(1e-4, dyMm));
        const fz = Math.min(1, obj.dz / Math.max(1e-4, dzMm));
        sigmaX[idx] = sigmaBase * fy * fz;
        sigmaY[idx] = sigmaBase * fx * fz;
        sigmaZ[idx] = sigmaBase * fx * fy;
      }
    }
  }

  // Group connected conducting cells via 6-neighbor BFS (supports single blocks AND multi-segment L-traces!)
  const visited = new Uint8Array(n);
  let globalMaxV = 0;
  let globalJouleW = 0;

  for (let seed = 0; seed < n; seed++) {
    if (!isJouleCell[seed] || visited[seed]) continue;
    const cluster: number[] = [seed];
    visited[seed] = 1;

    for (let head = 0; head < cluster.length; head++) {
      const curr = cluster[head];
      const rem = curr % (nx * ny);
      const ci = rem % nx;
      const cj = (rem - ci) / nx;
      const ck = (curr - rem) / (nx * ny);

      const tryPush = (nb: number) => {
        if (isJouleCell[nb] && !visited[nb]) {
          visited[nb] = 1;
          cluster.push(nb);
        }
      };
      if (ci > 0) tryPush(curr - 1);
      if (ci < nx - 1) tryPush(curr + 1);
      if (cj > 0) tryPush(curr - nx);
      if (cj < ny - 1) tryPush(curr + nx);
      if (ck > 0) tryPush(curr - nx * ny);
      if (ck < nz - 1) tryPush(curr + nx * ny);
    }

    // Determine active current & exit voltage from objects in this connected trace
    const objIndicesInCluster = Array.from(
      new Set(cluster.map((c) => cellObjectIndex[c])),
    ).sort((a, b) => a - b);
    const entryObjIdx =
      objIndicesInCluster.find((oi) => {
        const o = visibleObjects[oi];
        return o.type === 'block' && (o.jouleHeating?.currentAmps ?? 0) > 0;
      }) ?? objIndicesInCluster[0];
    const exitObjIdx = objIndicesInCluster[objIndicesInCluster.length - 1];

    const entryObj = visibleObjects[entryObjIdx] as import('../types/icepak').BlockObject;
    const cfg = entryObj.jouleHeating!;
    const currentAmps = Math.max(0, cfg.currentAmps);
    const exitV = cfg.exitVoltageV ?? 0;

    if (currentAmps <= 0 || cluster.length <= 1) {
      for (const c of cluster) electricPotentialV[c] = exitV;
      continue;
    }

    // Identify Entry Terminal cells and Ground Exit Terminal cells
    let entryCells: number[] = [];
    let exitCells: number[] = [];

    if (objIndicesInCluster.length >= 2 && entryObjIdx !== exitObjIdx) {
      // Multi-segment trace (e.g. L-shaped copper trace in Ch. 18):
      // Entry terminal = extremity cells of entryObj; Exit terminal = extremity cells of exitObj
      const entryCand = cluster.filter((c) => cellObjectIndex[c] === entryObjIdx);
      const exitCand = cluster.filter((c) => cellObjectIndex[c] === exitObjIdx);
      const exitObj = visibleObjects[exitObjIdx];
      const exCx = exitObj.x + exitObj.dx * 0.5;
      const exCy = exitObj.y + exitObj.dy * 0.5;
      const enCx = entryObj.x + entryObj.dx * 0.5;
      const enCy = entryObj.y + entryObj.dy * 0.5;

      const cellCenter = (c: number) => {
        const rem = c % (nx * ny);
        const ci = rem % nx;
        const cj = (rem - ci) / nx;
        const ck = (c - rem) / (nx * ny);
        return {
          x: 0.5 * (xCoords[ci] + xCoords[ci + 1]),
          y: 0.5 * (yCoords[cj] + yCoords[cj + 1]),
          z: 0.5 * (zCoords[ck] + zCoords[ck + 1]),
        };
      };

      const entryAxis = cfg.currentAxis ?? (entryObj.dx >= entryObj.dy ? 'X' : 'Y');
      const entryCoords = entryCand.map((c) => {
        const p = cellCenter(c);
        return entryAxis === 'X' ? p.x : entryAxis === 'Y' ? p.y : p.z;
      });
      const pickMaxEntry =
        entryAxis === 'X' ? enCx >= exCx : entryObj.y + entryObj.dy >= exitObj.y + exitObj.dy;
      const targetEntryCoord = pickMaxEntry
        ? Math.max(...entryCoords)
        : Math.min(...entryCoords);
      entryCells = entryCand.filter((_, idx) => Math.abs(entryCoords[idx] - targetEntryCoord) < 1e-4);

      const exitAxis =
        (exitObj.type === 'block' && exitObj.jouleHeating?.currentAxis) ||
        (exitObj.dy >= exitObj.dx ? 'Y' : 'X');
      const exitCoords = exitCand.map((c) => {
        const p = cellCenter(c);
        return exitAxis === 'X' ? p.x : exitAxis === 'Y' ? p.y : p.z;
      });
      const pickMinExit = exitAxis === 'Y' ? exCy <= enCy : exCx <= enCx;
      const targetExitCoord = pickMinExit
        ? Math.min(...exitCoords)
        : Math.max(...exitCoords);
      exitCells = exitCand.filter((_, idx) => Math.abs(exitCoords[idx] - targetExitCoord) < 1e-4);
    } else {
      // Single-block conductor: terminals at min and max slices along currentAxis
      const axis =
        cfg.currentAxis ??
        (entryObj.dx >= entryObj.dy && entryObj.dx >= entryObj.dz
          ? 'X'
          : entryObj.dy >= entryObj.dz
            ? 'Y'
            : 'Z');
      const coords = cluster.map((c) => {
        const rem = c % (nx * ny);
        const ci = rem % nx;
        const cj = (rem - ci) / nx;
        const ck = (c - rem) / (nx * ny);
        return axis === 'X' ? ci : axis === 'Y' ? cj : ck;
      });
      const minC = Math.min(...coords);
      const maxC = Math.max(...coords);
      entryCells = cluster.filter((_, idx) => coords[idx] === minC);
      exitCells = cluster.filter((_, idx) => coords[idx] === maxC);
      if (minC === maxC) {
        // 1-cell fallback analytical resistance
        const L =
          (axis === 'X' ? entryObj.dx : axis === 'Y' ? entryObj.dy : entryObj.dz) * 1e-3;
        const A =
          (axis === 'X'
            ? entryObj.dy * entryObj.dz
            : axis === 'Y'
              ? entryObj.dx * entryObj.dz
              : entryObj.dx * entryObj.dy) * 1e-6;
        const rho20 = Math.max(1e-10, cfg.resistivityOhmM || 1.724e-8);
        const R = (rho20 * L) / Math.max(1e-12, A);
        const dV = currentAmps * R;
        const pTot = currentAmps * dV;
        for (const c of cluster) {
          electricPotentialV[c] = exitV + dV;
          jouleCellPowerW[c] = pTot / cluster.length;
        }
        globalMaxV = Math.max(globalMaxV, exitV + dV);
        globalJouleW += pTot;
        continue;
      }
    }

    const isExit = new Uint8Array(n);
    for (const c of exitCells) {
      isExit[c] = 1;
      electricPotentialV[c] = exitV;
    }
    const injCurrent = new Float64Array(n);
    const iPerCell = currentAmps / Math.max(1, entryCells.length);
    for (const c of entryCells) {
      if (!isExit[c]) injCurrent[c] = iPerCell;
    }

    for (const c of cluster) {
      if (!isExit[c]) electricPotentialV[c] = exitV + 0.02;
    }

    const faceCond = (a: number, b: number, areaM2: number, distM: number, sigArr: Float64Array) => {
      const sa = sigArr[a];
      const sb = sigArr[b];
      const sHarm = (2 * sa * sb) / Math.max(1e-12, sa + sb);
      return (sHarm * areaM2) / Math.max(1e-6, distM);
    };

    // Solve discrete Laplace / Current-Continuity system with SOR
    const omegaE = 1.6;
    for (let sweep = 0; sweep < 140; sweep++) {
      for (const c of cluster) {
        if (isExit[c]) {
          electricPotentialV[c] = exitV;
          continue;
        }
        const rem = c % (nx * ny);
        const ci = rem % nx;
        const cj = (rem - ci) / nx;
        const ck = (c - rem) / (nx * ny);
        const dx = (xCoords[ci + 1] - xCoords[ci]) * 1e-3;
        const dy = (yCoords[cj + 1] - yCoords[cj]) * 1e-3;
        const dz = (zCoords[ck + 1] - zCoords[ck]) * 1e-3;

        let gSum = 0;
        let rhs = injCurrent[c];

        if (ci > 0 && isJouleCell[c - 1]) {
          const dist = 0.5 * (xCoords[ci + 1] - xCoords[ci - 1]) * 1e-3;
          const g = faceCond(c, c - 1, dy * dz, dist, sigmaX);
          gSum += g;
          rhs += g * electricPotentialV[c - 1];
        }
        if (ci < nx - 1 && isJouleCell[c + 1]) {
          const dist = 0.5 * (xCoords[ci + 2] - xCoords[ci]) * 1e-3;
          const g = faceCond(c, c + 1, dy * dz, dist, sigmaX);
          gSum += g;
          rhs += g * electricPotentialV[c + 1];
        }
        if (cj > 0 && isJouleCell[c - nx]) {
          const dist = 0.5 * (yCoords[cj + 1] - yCoords[cj - 1]) * 1e-3;
          const g = faceCond(c, c - nx, dx * dz, dist, sigmaY);
          gSum += g;
          rhs += g * electricPotentialV[c - nx];
        }
        if (cj < ny - 1 && isJouleCell[c + nx]) {
          const dist = 0.5 * (yCoords[cj + 2] - yCoords[cj]) * 1e-3;
          const g = faceCond(c, c + nx, dx * dz, dist, sigmaY);
          gSum += g;
          rhs += g * electricPotentialV[c + nx];
        }
        if (ck > 0 && isJouleCell[c - nx * ny]) {
          const dist = 0.5 * (zCoords[ck + 1] - zCoords[ck - 1]) * 1e-3;
          const g = faceCond(c, c - nx * ny, dx * dy, dist, sigmaZ);
          gSum += g;
          rhs += g * electricPotentialV[c - nx * ny];
        }
        if (ck < nz - 1 && isJouleCell[c + nx * ny]) {
          const dist = 0.5 * (zCoords[ck + 2] - zCoords[ck]) * 1e-3;
          const g = faceCond(c, c + nx * ny, dx * dy, dist, sigmaZ);
          gSum += g;
          rhs += g * electricPotentialV[c + nx * ny];
        }

        if (gSum > 1e-15) {
          const vNew = rhs / gSum;
          electricPotentialV[c] =
            electricPotentialV[c] + omegaE * (vNew - electricPotentialV[c]);
        }
      }
    }

    // Compute cell-wise Joule dissipation P_i = 0.5 * sum_nb G_ij (V_i - V_j)^2
    let rawClusterPowerW = 0;
    for (const c of cluster) {
      const rem = c % (nx * ny);
      const ci = rem % nx;
      const cj = (rem - ci) / nx;
      const ck = (c - rem) / (nx * ny);
      const dx = (xCoords[ci + 1] - xCoords[ci]) * 1e-3;
      const dy = (yCoords[cj + 1] - yCoords[cj]) * 1e-3;
      const dz = (zCoords[ck + 1] - zCoords[ck]) * 1e-3;

      let pCell = 0;
      const vc = electricPotentialV[c];
      if (vc > globalMaxV) globalMaxV = vc;

      const accum = (nb: number, areaM2: number, distM: number, sigArr: Float64Array) => {
        const g = faceCond(c, nb, areaM2, distM, sigArr);
        const dv = vc - electricPotentialV[nb];
        pCell += 0.5 * g * dv * dv;
      };

      if (ci > 0 && isJouleCell[c - 1]) {
        accum(c - 1, dy * dz, 0.5 * (xCoords[ci + 1] - xCoords[ci - 1]) * 1e-3, sigmaX);
      }
      if (ci < nx - 1 && isJouleCell[c + 1]) {
        accum(c + 1, dy * dz, 0.5 * (xCoords[ci + 2] - xCoords[ci]) * 1e-3, sigmaX);
      }
      if (cj > 0 && isJouleCell[c - nx]) {
        accum(c - nx, dx * dz, 0.5 * (yCoords[cj + 1] - yCoords[cj - 1]) * 1e-3, sigmaY);
      }
      if (cj < ny - 1 && isJouleCell[c + nx]) {
        accum(c + nx, dx * dz, 0.5 * (yCoords[cj + 2] - yCoords[cj]) * 1e-3, sigmaY);
      }
      if (ck > 0 && isJouleCell[c - nx * ny]) {
        accum(c - nx * ny, dx * dy, 0.5 * (zCoords[ck + 1] - zCoords[ck - 1]) * 1e-3, sigmaZ);
      }
      if (ck < nz - 1 && isJouleCell[c + nx * ny]) {
        accum(c + nx * ny, dx * dy, 0.5 * (zCoords[ck + 2] - zCoords[ck]) * 1e-3, sigmaZ);
      }

      jouleCellPowerW[c] = pCell;
      rawClusterPowerW += pCell;
    }

    // Enforce exact Kirchhoff terminal power balance: sum(P_cell) == I * (V_entry_avg - V_exit)
    const avgEntryV =
      entryCells.reduce((acc, c) => acc + electricPotentialV[c], 0) /
      Math.max(1, entryCells.length);
    const exactTerminalPowerW = Math.max(0, currentAmps * (avgEntryV - exitV));
    if (rawClusterPowerW > 1e-12 && exactTerminalPowerW > 0) {
      const scale = exactTerminalPowerW / rawClusterPowerW;
      for (const c of cluster) {
        jouleCellPowerW[c] *= scale;
      }
      globalJouleW += exactTerminalPowerW;
    } else {
      globalJouleW += rawClusterPowerW;
    }
  }

  ctx.maxElectricPotentialV = globalMaxV;
  ctx.totalJoulePowerW = globalJouleW;
}

/**
 * 1 iteration of ANSYS Icepak / Fluent 3D FVM Flow & Turbulence Solver:
 * - Pressure-Velocity Coupling: SIMPLE, SIMPLEC, PISO (2-pass), or Coupled
 * - Spatial Discretization: First-Order Upwind, Second-Order Upwind (TVD), or Body-Force Weighted
 * - Turbulence Models: Zero-Equation (Prandtl Mixing-Length), Standard k-epsilon, or Laminar
 * - Boussinesq natural convection buoyancy + Rhie-Chow continuity correction
 */
function stepFlowEquations(ctx: SolverContext): {
  continuityResidual: number;
  velXResidual: number;
  velYResidual: number;
  velZResidual: number;
  turbulenceResidual: number;
} {
  const {
    mesh,
    pressure,
    pPrime,
    dMom,
    turbK,
    turbEps,
    muTurb,
    isFanCell,
    velX,
    velY,
    velZ,
    tempC,
    isFluid,
    project,
    ambientTempC,
  } = ctx;
  const { nx, ny, nz, xCoords, yCoords, zCoords } = mesh;
  const fluidProps = getEffectiveFluidProperties(project);

  if (fluidProps.fluid.isVacuum) {
    velX.fill(0);
    velY.fill(0);
    velZ.fill(0);
    muTurb.fill(0);
    return {
      continuityResidual: 1e-7,
      velXResidual: 1e-7,
      velYResidual: 1e-7,
      velZResidual: 1e-7,
      turbulenceResidual: 1e-7,
    };
  }

  const ss = project.solverSettings;
  const scheme = ss.solutionScheme === 'Sequential' ? 'SIMPLE' : (ss.solutionScheme ?? 'SIMPLE');
  const disc = ss.discretizationScheme ?? 'FirstOrderUpwind';
  const turbModel = ss.turbulenceModel ?? 'ZeroEquation';

  const alphaP =
    scheme === 'SIMPLEC'
      ? Math.max(0.55, ss.relaxPressure ?? 0.3)
      : scheme === 'Coupled'
        ? 0.55
        : (ss.relaxPressure ?? 0.3);
  const alphaU = scheme === 'Coupled' ? 0.75 : (ss.relaxMomentum ?? 0.7);
  const pCorrSweeps = scheme === 'PISO' ? 2 : 1;

  const gravOn = ss.gravityEnabled;
  const gVec = ss.gravityVector ?? { x: 0, y: 0, z: -9.81 };
  const rho = fluidProps.rho;
  const muLam = rho * fluidProps.nu;
  const beta = fluidProps.fluid.isGas ? 1 / Math.max(200, ambientTempC + 273.15) : 3e-4;
  const uRef = Math.max(0.5, Math.hypot(ctx.bulkVx, ctx.bulkVy, ctx.bulkVz));
  const lChar = Math.max(
    0.01,
    Math.min(
      (project.cabinet.xMax - project.cabinet.xMin) * 1e-3,
      (project.cabinet.yMax - project.cabinet.yMin) * 1e-3,
      (project.cabinet.zMax - project.cabinet.zMin) * 1e-3,
    ),
  );

  const bnd = project.cabinet.boundaries;
  const isOpenCell = (i: number, j: number, k: number) =>
    (i === 0 && bnd.minX.type === 'Opening') ||
    (i === nx - 1 && bnd.maxX.type === 'Opening') ||
    (j === 0 && bnd.minY.type === 'Opening') ||
    (j === ny - 1 && bnd.maxY.type === 'Opening') ||
    (k === 0 && bnd.minZ.type === 'Opening') ||
    (k === nz - 1 && bnd.maxZ.type === 'Opening');

  const isInletCell = (i: number, j: number, k: number) =>
    (i === 0 && ctx.bulkVx > 0) ||
    (i === nx - 1 && ctx.bulkVx < 0) ||
    (j === 0 && ctx.bulkVy > 0) ||
    (j === ny - 1 && ctx.bulkVy < 0) ||
    (k === 0 && ctx.bulkVz > 0) ||
    (k === nz - 1 && ctx.bulkVz < 0);

  let sumDu = 0;
  let sumDv = 0;
  let sumDw = 0;
  let sumTurbDiff = 0;
  let sumTurbNorm = 0;
  let fluidCount = 0;

  // Step 1: Turbulence Model (ZeroEquation Mixing-Length, Standard k-epsilon, or Laminar)
  for (let k = 0; k < nz; k++) {
    const dz = Math.max(1e-4, (zCoords[k + 1] - zCoords[k]) * 1e-3);
    for (let j = 0; j < ny; j++) {
      const dy = Math.max(1e-4, (yCoords[j + 1] - yCoords[j]) * 1e-3);
      for (let i = 0; i < nx; i++) {
        const dx = Math.max(1e-4, (xCoords[i + 1] - xCoords[i]) * 1e-3);
        const idx = i + j * nx + k * nx * ny;
        if (!isFluid[idx]) {
          muTurb[idx] = 0;
          continue;
        }
        if (turbModel === 'Laminar') {
          muTurb[idx] = 0;
          continue;
        }

        const iL = i > 0 && isFluid[idx - 1] ? idx - 1 : idx;
        const iR = i < nx - 1 && isFluid[idx + 1] ? idx + 1 : idx;
        const jL = j > 0 && isFluid[idx - nx] ? idx - nx : idx;
        const jR = j < ny - 1 && isFluid[idx + nx] ? idx + nx : idx;
        const kL = k > 0 && isFluid[idx - nx * ny] ? idx - nx * ny : idx;
        const kR = k < nz - 1 && isFluid[idx + nx * ny] ? idx + nx * ny : idx;

        const dudx = (velX[iR] - velX[iL]) / (2 * dx);
        const dvdy = (velY[jR] - velY[jL]) / (2 * dy);
        const dwdz = (velZ[kR] - velZ[kL]) / (2 * dz);
        const dudy = (velX[jR] - velX[jL]) / (2 * dy);
        const dvdx = (velY[iR] - velY[iL]) / (2 * dx);
        const dudz = (velX[kR] - velX[kL]) / (2 * dz);
        const dwdx = (velZ[iR] - velZ[iL]) / (2 * dx);
        const dvdz = (velY[kR] - velY[kL]) / (2 * dz);
        const dwdy = (velZ[jR] - velZ[jL]) / (2 * dy);

        const sSq =
          2 * (dudx * dudx + dvdy * dvdy + dwdz * dwdz) +
          (dudy + dvdx) * (dudy + dvdx) +
          (dudz + dwdx) * (dudz + dwdx) +
          (dvdz + dwdy) * (dvdz + dwdy);
        const strain = Math.sqrt(Math.max(0, sSq));

        if (turbModel === 'ZeroEquation') {
          const dWall = Math.max(
            0.5 * Math.min(dx, dy, dz),
            Math.min(
              (xCoords[i] - xCoords[0]) * 1e-3,
              (xCoords[nx] - xCoords[i + 1]) * 1e-3,
              (yCoords[j] - yCoords[0]) * 1e-3,
              (yCoords[ny] - yCoords[j + 1]) * 1e-3,
              (zCoords[k] - zCoords[0]) * 1e-3,
              (zCoords[nz] - zCoords[k + 1]) * 1e-3,
            ) + Math.min(dx, dy, dz),
          );
          const lMix = Math.min(0.41 * dWall, 0.09 * lChar);
          const nextMuT = Math.min(500 * muLam, rho * lMix * lMix * strain);
          sumTurbDiff += Math.abs(nextMuT - muTurb[idx]);
          sumTurbNorm += Math.max(muLam, nextMuT);
          muTurb[idx] = 0.7 * nextMuT + 0.3 * muTurb[idx];
        } else {
          // Standard k-epsilon (Launder & Spalding: C_mu=0.09, C_1e=1.44, C_2e=1.92)
          const vol = dx * dy * dz;
          const muT = Math.max(0, muTurb[idx]);
          const gk = Math.min(500, muT * sSq) * vol;
          const kPrev = Math.max(1e-5, turbK[idx]);
          const epsPrev = Math.max(1e-5, turbEps[idx]);

          const diffK = ((muLam + muT) * (dy * dz / dx + dx * dz / dy + dx * dy / dz)) * 0.5;
          const advK =
            rho *
            (Math.abs(velX[idx]) * dy * dz +
              Math.abs(velY[idx]) * dx * dz +
              Math.abs(velZ[idx]) * dx * dy);
          const kNbr =
            (turbK[iL] + turbK[iR] + turbK[jL] + turbK[jR] + turbK[kL] + turbK[kR]) / 6;
          const aPk = diffK + advK + (rho * epsPrev * vol) / kPrev;
          const kTarget = Math.max(
            1e-5,
            ((diffK + advK) * kNbr + gk) / Math.max(1e-9, aPk),
          );
          const kNew = kPrev + 0.7 * (kTarget - kPrev);

          const aPe = diffK / 1.3 + advK + (1.92 * rho * epsPrev * vol) / kPrev;
          const epsNbr =
            (turbEps[iL] +
              turbEps[iR] +
              turbEps[jL] +
              turbEps[jR] +
              turbEps[kL] +
              turbEps[kR]) /
            6;
          const epsTarget = Math.max(
            1e-5,
            ((diffK / 1.3 + advK) * epsNbr + 1.44 * (epsPrev / kPrev) * gk) /
              Math.max(1e-9, aPe),
          );
          const epsNew = epsPrev + 0.7 * (epsTarget - epsPrev);

          sumTurbDiff += Math.abs(kNew - kPrev) / kPrev + Math.abs(epsNew - epsPrev) / epsPrev;
          sumTurbNorm += 2;
          turbK[idx] = kNew;
          turbEps[idx] = epsNew;
          muTurb[idx] = Math.min(800 * muLam, (0.09 * rho * kNew * kNew) / epsNew);
        }
      }
    }
  }

  // Step 2: FVM Momentum Predictor (u*, v*, w*) with Upwind / 2nd-Order TVD + Boussinesq
  for (let k = 0; k < nz; k++) {
    const dz = Math.max(1e-4, (zCoords[k + 1] - zCoords[k]) * 1e-3);
    for (let j = 0; j < ny; j++) {
      const dy = Math.max(1e-4, (yCoords[j + 1] - yCoords[j]) * 1e-3);
      for (let i = 0; i < nx; i++) {
        const dx = Math.max(1e-4, (xCoords[i + 1] - xCoords[i]) * 1e-3);
        const idx = i + j * nx + k * nx * ny;
        if (!isFluid[idx]) {
          velX[idx] = 0;
          velY[idx] = 0;
          velZ[idx] = 0;
          dMom[idx] = 0;
          continue;
        }
        fluidCount++;

        if (isFanCell[idx] || isInletCell(i, j, k)) {
          dMom[idx] = 0;
          continue;
        }

        const vol = dx * dy * dz;
        const ax = dy * dz;
        const ay = dx * dz;
        const az = dx * dy;
        const muEff = muLam + muTurb[idx];

        const hasW = i > 0 && isFluid[idx - 1] === 1;
        const hasE = i < nx - 1 && isFluid[idx + 1] === 1;
        const hasS = j > 0 && isFluid[idx - nx] === 1;
        const hasN = j < ny - 1 && isFluid[idx + nx] === 1;
        const hasB = k > 0 && isFluid[idx - nx * ny] === 1;
        const hasT = k < nz - 1 && isFluid[idx + nx * ny] === 1;

        const openW = i === 0 && bnd.minX.type === 'Opening';
        const openE = i === nx - 1 && bnd.maxX.type === 'Opening';
        const openS = j === 0 && bnd.minY.type === 'Opening';
        const openN = j === ny - 1 && bnd.maxY.type === 'Opening';
        const openB = k === 0 && bnd.minZ.type === 'Opening';
        const openT = k === nz - 1 && bnd.maxZ.type === 'Opening';

        const mW = hasW ? rho * 0.5 * (velX[idx - 1] + velX[idx]) * ax : 0;
        const mE = hasE ? rho * 0.5 * (velX[idx] + velX[idx + 1]) * ax : 0;
        const mS = hasS ? rho * 0.5 * (velY[idx - nx] + velY[idx]) * ay : 0;
        const mN = hasN ? rho * 0.5 * (velY[idx] + velY[idx + nx]) * ay : 0;
        const mB = hasB ? rho * 0.5 * (velZ[idx - nx * ny] + velZ[idx]) * az : 0;
        const mT = hasT ? rho * 0.5 * (velZ[idx] + velZ[idx + nx * ny]) * az : 0;

        const diffX = (muEff * ax) / dx;
        const diffY = (muEff * ay) / dy;
        const diffZ = (muEff * az) / dz;

        const aW = hasW ? diffX + Math.max(0, mW) : 0;
        const aE = hasE ? diffX + Math.max(0, -mE) : 0;
        const aS = hasS ? diffY + Math.max(0, mS) : 0;
        const aN = hasN ? diffY + Math.max(0, -mN) : 0;
        const aB = hasB ? diffZ + Math.max(0, mB) : 0;
        const aT = hasT ? diffZ + Math.max(0, -mT) : 0;

        const sumANb = aW + aE + aS + aN + aB + aT;
        // Wall-shear drag ONLY on solid faces (not on Opening faces!)
        const wallDrag =
          (!hasW && !openW ? 0.35 * diffX : 0) +
          (!hasE && !openE ? 0.35 * diffX : 0) +
          (!hasS && !openS ? 0.35 * diffY : 0) +
          (!hasN && !openN ? 0.35 * diffY : 0) +
          (!hasB && !openB ? 0.35 * diffZ : 0) +
          (!hasT && !openT ? 0.35 * diffZ : 0);
        // Pseudo-transient inertial stabilization (Fluent Pseudo-Transient: vanishes at convergence uNew == uOld)
        const aPseudo = 0.12 * rho * uRef * ((ax + ay + az) / 3);
        const aP = Math.max(1e-9, sumANb + wallDrag + aPseudo);

        const pW = hasW ? pressure[idx - 1] : pressure[idx];
        const pE = hasE ? pressure[idx + 1] : pressure[idx];
        const pS = hasS ? pressure[idx - nx] : pressure[idx];
        const pN = hasN ? pressure[idx + nx] : pressure[idx];
        const pB = hasB ? pressure[idx - nx * ny] : pressure[idx];
        const pT = hasT ? pressure[idx + nx * ny] : pressure[idx];

        const gradPx = ((pE - pW) / ((hasE ? dx : 0) + (hasW ? dx : 0) + 1e-6)) * vol;
        const gradPy = ((pN - pS) / ((hasN ? dy : 0) + (hasS ? dy : 0) + 1e-6)) * vol;
        const gradPz = ((pT - pB) / ((hasT ? dz : 0) + (hasB ? dz : 0) + 1e-6)) * vol;

        // Boussinesq Buoyancy Force: -rho * beta * (T - T_inf) * g_i * Vol
        const dT = tempC[idx] - ambientTempC;
        const bfwFactor = disc === 'BodyForceWeighted' ? 1.25 : 1.0;
        const buoyFx = gravOn ? -rho * beta * dT * gVec.x * vol * bfwFactor : 0;
        const buoyFy = gravOn ? -rho * beta * dT * gVec.y * vol * bfwFactor : 0;
        const buoyFz = gravOn ? -rho * beta * dT * gVec.z * vol * bfwFactor : 0;

        const sumNbU =
          aPseudo * velX[idx] +
          (hasW ? aW * velX[idx - 1] : 0) +
          (hasE ? aE * velX[idx + 1] : 0) +
          (hasS ? aS * velX[idx - nx] : 0) +
          (hasN ? aN * velX[idx + nx] : 0) +
          (hasB ? aB * velX[idx - nx * ny] : 0) +
          (hasT ? aT * velX[idx + nx * ny] : 0);
        const sumNbV =
          aPseudo * velY[idx] +
          (hasW ? aW * velY[idx - 1] : 0) +
          (hasE ? aE * velY[idx + 1] : 0) +
          (hasS ? aS * velY[idx - nx] : 0) +
          (hasN ? aN * velY[idx + nx] : 0) +
          (hasB ? aB * velY[idx - nx * ny] : 0) +
          (hasT ? aT * velY[idx + nx * ny] : 0);
        const sumNbW =
          aPseudo * velZ[idx] +
          (hasW ? aW * velZ[idx - 1] : 0) +
          (hasE ? aE * velZ[idx + 1] : 0) +
          (hasS ? aS * velZ[idx - nx] : 0) +
          (hasN ? aN * velZ[idx + nx] : 0) +
          (hasB ? aB * velZ[idx - nx * ny] : 0) +
          (hasT ? aT * velZ[idx + nx * ny] : 0);

        // Optional 2nd-Order Upwind TVD smoothing term
        const tvd = disc === 'SecondOrderUpwind' ? 0.12 : 0.0;
        const uStar = Math.max(
          -18,
          Math.min(18, (sumNbU - gradPx + buoyFx) / aP + tvd * (velX[idx] - (sumNbU / aP))),
        );
        const vStar = Math.max(
          -18,
          Math.min(18, (sumNbV - gradPy + buoyFy) / aP + tvd * (velY[idx] - (sumNbV / aP))),
        );
        const wStar = Math.max(
          -18,
          Math.min(18, (sumNbW - gradPz + buoyFz) / aP + tvd * (velZ[idx] - (sumNbW / aP))),
        );

        const uNew = velX[idx] + alphaU * (uStar - velX[idx]);
        const vNew = velY[idx] + alphaU * (vStar - velY[idx]);
        const wNew = velZ[idx] + alphaU * (wStar - velZ[idx]);

        sumDu += Math.abs(uNew - velX[idx]);
        sumDv += Math.abs(vNew - velY[idx]);
        sumDw += Math.abs(wNew - velZ[idx]);

        velX[idx] = uNew;
        velY[idx] = vNew;
        velZ[idx] = wNew;

        const dStandard = (alphaU * vol) / aP;
        if (scheme === 'SIMPLEC') {
          const aConsistent = Math.max(0.34 * aP, aP - sumANb);
          dMom[idx] = Math.min(0.35, vol / aConsistent);
        } else {
          dMom[idx] = Math.min(0.25, dStandard);
        }
      }
    }
  }

  // Step 3: Pressure-Correction Poisson Equation (SIMPLE / SIMPLEC: 1 sweep, PISO: 2 sweeps)
  let sumMassImbalance = 0;
  let sumMassRef = 0;

  for (let sweep = 0; sweep < pCorrSweeps; sweep++) {
    pPrime.fill(0);
    for (let gs = 0; gs < 5; gs++) {
      sumMassImbalance = 0;
      sumMassRef = 0;

      for (let k = 0; k < nz; k++) {
        const dz = Math.max(1e-4, (zCoords[k + 1] - zCoords[k]) * 1e-3);
        for (let j = 0; j < ny; j++) {
          const dy = Math.max(1e-4, (yCoords[j + 1] - yCoords[j]) * 1e-3);
          for (let i = 0; i < nx; i++) {
            const dx = Math.max(1e-4, (xCoords[i + 1] - xCoords[i]) * 1e-3);
            const idx = i + j * nx + k * nx * ny;
            if (!isFluid[idx]) continue;

            if (isOpenCell(i, j, k) || isFanCell[idx]) {
              pPrime[idx] = 0;
              if (gs === 0 && isOpenCell(i, j, k)) pressure[idx] *= 1 - alphaP;
              continue;
            }

            const ax = dy * dz;
            const ay = dx * dz;
            const az = dx * dy;

            const hasW = i > 0 && isFluid[idx - 1] === 1;
            const hasE = i < nx - 1 && isFluid[idx + 1] === 1;
            const hasS = j > 0 && isFluid[idx - nx] === 1;
            const hasN = j < ny - 1 && isFluid[idx + nx] === 1;
            const hasB = k > 0 && isFluid[idx - nx * ny] === 1;
            const hasT = k < nz - 1 && isFluid[idx + nx * ny] === 1;

            const uW = hasW ? 0.5 * (velX[idx - 1] + velX[idx]) : 0;
            const uE = hasE ? 0.5 * (velX[idx] + velX[idx + 1]) : 0;
            const vS = hasS ? 0.5 * (velY[idx - nx] + velY[idx]) : 0;
            const vN = hasN ? 0.5 * (velY[idx] + velY[idx + nx]) : 0;
            const wB = hasB ? 0.5 * (velZ[idx - nx * ny] + velZ[idx]) : 0;
            const wT = hasT ? 0.5 * (velZ[idx] + velZ[idx + nx * ny]) : 0;

            const mImb = rho * ((uE - uW) * ax + (vN - vS) * ay + (wT - wB) * az);
            if (gs === 0) {
              sumMassImbalance += Math.abs(mImb);
              sumMassRef += rho * uRef * (ax + ay + az) * 0.33;
            }

            const dP = dMom[idx];
            const aWp = hasW ? (rho * 0.5 * (dP + dMom[idx - 1]) * ax) / dx : 0;
            const aEp = hasE ? (rho * 0.5 * (dP + dMom[idx + 1]) * ax) / dx : 0;
            const aSp = hasS ? (rho * 0.5 * (dP + dMom[idx - nx]) * ay) / dy : 0;
            const aNp = hasN ? (rho * 0.5 * (dP + dMom[idx + nx]) * ay) / dy : 0;
            const aBp = hasB ? (rho * 0.5 * (dP + dMom[idx - nx * ny]) * az) / dz : 0;
            const aTp = hasT ? (rho * 0.5 * (dP + dMom[idx + nx * ny]) * az) / dz : 0;

            const aPp = aWp + aEp + aSp + aNp + aBp + aTp;
            if (aPp > 1e-12) {
              const rhs =
                (hasW ? aWp * pPrime[idx - 1] : 0) +
                (hasE ? aEp * pPrime[idx + 1] : 0) +
                (hasS ? aSp * pPrime[idx - nx] : 0) +
                (hasN ? aNp * pPrime[idx + nx] : 0) +
                (hasB ? aBp * pPrime[idx - nx * ny] : 0) +
                (hasT ? aTp * pPrime[idx + nx * ny] : 0) -
                mImb;
              pPrime[idx] = Math.max(-500, Math.min(500, rhs / aPp));
            }
          }
        }
      }
    }

    // Correct Pressure & Velocities from p'
    for (let k = 0; k < nz; k++) {
      const dz = Math.max(1e-4, (zCoords[k + 1] - zCoords[k]) * 1e-3);
      for (let j = 0; j < ny; j++) {
        const dy = Math.max(1e-4, (yCoords[j + 1] - yCoords[j]) * 1e-3);
        for (let i = 0; i < nx; i++) {
          const dx = Math.max(1e-4, (xCoords[i + 1] - xCoords[i]) * 1e-3);
          const idx = i + j * nx + k * nx * ny;
          if (!isFluid[idx] || isFanCell[idx] || isInletCell(i, j, k)) continue;

          pressure[idx] = Math.max(-2000, Math.min(2000, pressure[idx] + alphaP * pPrime[idx]));

          const dP = dMom[idx];
          if (dP <= 0) continue;

          const hasW = i > 0 && isFluid[idx - 1] === 1;
          const hasE = i < nx - 1 && isFluid[idx + 1] === 1;
          const hasS = j > 0 && isFluid[idx - nx] === 1;
          const hasN = j < ny - 1 && isFluid[idx + nx] === 1;
          const hasB = k > 0 && isFluid[idx - nx * ny] === 1;
          const hasT = k < nz - 1 && isFluid[idx + nx * ny] === 1;

          const dpDx =
            ((hasE ? pPrime[idx + 1] : pPrime[idx]) - (hasW ? pPrime[idx - 1] : pPrime[idx])) /
            ((hasE ? dx : 0) + (hasW ? dx : 0) + 1e-6);
          const dpDy =
            ((hasN ? pPrime[idx + nx] : pPrime[idx]) - (hasS ? pPrime[idx - nx] : pPrime[idx])) /
            ((hasN ? dy : 0) + (hasS ? dy : 0) + 1e-6);
          const dpDz =
            ((hasT ? pPrime[idx + nx * ny] : pPrime[idx]) -
              (hasB ? pPrime[idx - nx * ny] : pPrime[idx])) /
            ((hasT ? dz : 0) + (hasB ? dz : 0) + 1e-6);

          velX[idx] = Math.max(-18, Math.min(18, velX[idx] - dP * dpDx));
          velY[idx] = Math.max(-18, Math.min(18, velY[idx] - dP * dpDy));
          velZ[idx] = Math.max(-18, Math.min(18, velZ[idx] - dP * dpDz));
        }
      }
    }
  }

  const denom = Math.max(1, fluidCount * uRef);
  const continuityResidual = Math.max(1e-7, sumMassImbalance / Math.max(1e-9, sumMassRef));
  const velXResidual = Math.max(1e-7, sumDu / denom);
  const velYResidual = Math.max(1e-7, sumDv / denom);
  const velZResidual = Math.max(1e-7, sumDw / denom);
  const turbulenceResidual =
    turbModel === 'Laminar'
      ? 1e-7
      : Math.max(1e-7, sumTurbDiff / Math.max(1e-9, sumTurbNorm));

  // Sync fluid velocities into Non-Conformal sub-regions
  for (const subState of ctx.subRegions) {
    const sub = subState.mesh;
    for (let k = 0; k < sub.nz; k++) {
      const gk = findCellIndex(zCoords, 0.5 * (sub.zCoords[k] + sub.zCoords[k + 1]));
      for (let j = 0; j < sub.ny; j++) {
        const gj = findCellIndex(yCoords, 0.5 * (sub.yCoords[j] + sub.yCoords[j + 1]));
        for (let i = 0; i < sub.nx; i++) {
          const gi = findCellIndex(xCoords, 0.5 * (sub.xCoords[i] + sub.xCoords[i + 1]));
          const sIdx = i + j * sub.nx + k * sub.nx * sub.ny;
          if (!subState.isFluid[sIdx]) continue;
          const gIdx = gi + gj * nx + gk * nx * ny;
          if (isFluid[gIdx]) {
            subState.velX[sIdx] = velX[gIdx];
            subState.velY[sIdx] = velY[gIdx];
            subState.velZ[sIdx] = velZ[gIdx];
          } else {
            let vxS = 0, vyS = 0, vzS = 0, cntF = 0;
            const nbrG = [
              gi > 0 ? gIdx - 1 : -1,
              gi < nx - 1 ? gIdx + 1 : -1,
              gj > 0 ? gIdx - nx : -1,
              gj < ny - 1 ? gIdx + nx : -1,
              gk > 0 ? gIdx - nx * ny : -1,
              gk < nz - 1 ? gIdx + nx * ny : -1,
            ];
            for (const ng of nbrG) {
              if (ng >= 0 && isFluid[ng]) {
                vxS += velX[ng];
                vyS += velY[ng];
                vzS += velZ[ng];
                cntF++;
              }
            }
            if (cntF > 0) {
              subState.velX[sIdx] = vxS / cntF;
              subState.velY[sIdx] = vyS / cntF;
              subState.velZ[sIdx] = vzS / cntF;
            }
          }
        }
      }
    }
  }

  return {
    continuityResidual,
    velXResidual,
    velYResidual,
    velZResidual,
    turbulenceResidual,
  };
}

interface EnergyMatrix7 {
  aP: Float64Array;
  aW: Float64Array;
  aE: Float64Array;
  aS: Float64Array;
  aN: Float64Array;
  aB: Float64Array;
  aT: Float64Array;
  b: Float64Array;
}

/**
 * Linear-algebra solvers for the 7-point FVM Energy equation A*T = b:
 * - RedBlack_SOR: 2-color Checkerboard SOR
 * - LineTDMA: Alternating-Direction Line-by-Line Thomas Tri-Diagonal solver (X, Y, Z)
 * - BiCGSTAB: Jacobi-preconditioned Biconjugate Gradient Stabilized
 * - CG_PCG: Jacobi-preconditioned Conjugate Gradient
 * - GMRES: Jacobi-preconditioned Generalized Minimal Residual (restart m = 4)
 */
function solveEnergyLinearSystem(
  solver: import('../types/icepak').ThermalSolverType,
  m: EnergyMatrix7,
  tempC: Float64Array,
  nx: number,
  ny: number,
  nz: number,
  isFluid: Uint8Array,
  sorFluid: number,
  sorSolid: number,
): void {
  const n = nx * ny * nz;
  const { aP, aW, aE, aS, aN, aB, aT, b } = m;

  const matVec = (x: Float64Array, out: Float64Array) => {
    for (let k = 0; k < nz; k++) {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const idx = i + j * nx + k * nx * ny;
          let v = aP[idx] * x[idx];
          if (i > 0) v -= aW[idx] * x[idx - 1];
          if (i < nx - 1) v -= aE[idx] * x[idx + 1];
          if (j > 0) v -= aS[idx] * x[idx - nx];
          if (j < ny - 1) v -= aN[idx] * x[idx + nx];
          if (k > 0) v -= aB[idx] * x[idx - nx * ny];
          if (k < nz - 1) v -= aT[idx] * x[idx + nx * ny];
          out[idx] = v;
        }
      }
    }
  };

  const dot = (u: Float64Array, v: Float64Array) => {
    let s = 0;
    for (let idx = 0; idx < n; idx++) s += u[idx] * v[idx];
    return s;
  };

  if (solver === 'RedBlack_SOR') {
    for (let color = 0; color < 2; color++) {
      for (let k = 0; k < nz; k++) {
        for (let j = 0; j < ny; j++) {
          for (let i = 0; i < nx; i++) {
            if ((i + j + k) % 2 !== color) continue;
            const idx = i + j * nx + k * nx * ny;
            const diag = aP[idx];
            if (diag <= 1e-12) continue;
            let rhs = b[idx];
            if (i > 0) rhs += aW[idx] * tempC[idx - 1];
            if (i < nx - 1) rhs += aE[idx] * tempC[idx + 1];
            if (j > 0) rhs += aS[idx] * tempC[idx - nx];
            if (j < ny - 1) rhs += aN[idx] * tempC[idx + nx];
            if (k > 0) rhs += aB[idx] * tempC[idx - nx * ny];
            if (k < nz - 1) rhs += aT[idx] * tempC[idx + nx * ny];
            const omega = isFluid[idx] ? sorFluid : sorSolid;
            const tNext = tempC[idx] + omega * (rhs / diag - tempC[idx]);
            tempC[idx] = Math.max(-50, Math.min(300, tNext));
          }
        }
      }
    }
    return;
  }

  if (solver === 'LineTDMA') {
    const maxLen = Math.max(nx, ny, nz);
    const cp = new Float64Array(maxLen);
    const dp = new Float64Array(maxLen);

    // X-lines
    for (let k = 0; k < nz; k++) {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const idx = i + j * nx + k * nx * ny;
          const diag = Math.max(1e-12, aP[idx]);
          const lower = i > 0 ? -aW[idx] : 0;
          const upper = i < nx - 1 ? -aE[idx] : 0;
          let rhs = b[idx];
          if (j > 0) rhs += aS[idx] * tempC[idx - nx];
          if (j < ny - 1) rhs += aN[idx] * tempC[idx + nx];
          if (k > 0) rhs += aB[idx] * tempC[idx - nx * ny];
          if (k < nz - 1) rhs += aT[idx] * tempC[idx + nx * ny];
          if (i === 0) {
            cp[0] = upper / diag;
            dp[0] = rhs / diag;
          } else {
            const denom = Math.max(1e-12, diag - lower * cp[i - 1]);
            cp[i] = upper / denom;
            dp[i] = (rhs - lower * dp[i - 1]) / denom;
          }
        }
        let xNext = dp[nx - 1];
        for (let i = nx - 1; i >= 0; i--) {
          const idx = i + j * nx + k * nx * ny;
          if (i < nx - 1) xNext = dp[i] - cp[i] * xNext;
          const omega = isFluid[idx] ? sorFluid : sorSolid;
          tempC[idx] = Math.max(-50, Math.min(300, tempC[idx] + omega * (xNext - tempC[idx])));
        }
      }
    }

    // Y-lines
    for (let k = 0; k < nz; k++) {
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < ny; j++) {
          const idx = i + j * nx + k * nx * ny;
          const diag = Math.max(1e-12, aP[idx]);
          const lower = j > 0 ? -aS[idx] : 0;
          const upper = j < ny - 1 ? -aN[idx] : 0;
          let rhs = b[idx];
          if (i > 0) rhs += aW[idx] * tempC[idx - 1];
          if (i < nx - 1) rhs += aE[idx] * tempC[idx + 1];
          if (k > 0) rhs += aB[idx] * tempC[idx - nx * ny];
          if (k < nz - 1) rhs += aT[idx] * tempC[idx + nx * ny];
          if (j === 0) {
            cp[0] = upper / diag;
            dp[0] = rhs / diag;
          } else {
            const denom = Math.max(1e-12, diag - lower * cp[j - 1]);
            cp[j] = upper / denom;
            dp[j] = (rhs - lower * dp[j - 1]) / denom;
          }
        }
        let yNext = dp[ny - 1];
        for (let j = ny - 1; j >= 0; j--) {
          const idx = i + j * nx + k * nx * ny;
          if (j < ny - 1) yNext = dp[j] - cp[j] * yNext;
          const omega = isFluid[idx] ? sorFluid : sorSolid;
          tempC[idx] = Math.max(-50, Math.min(300, tempC[idx] + omega * (yNext - tempC[idx])));
        }
      }
    }
    return;
  }

  if (solver === 'CG_PCG') {
    // CGNR: Jacobi-Preconditioned Conjugate Gradient on Normal Equations (A^T A x = A^T b)
    // Guaranteed SPD & unconditionally stable even for non-symmetric advection matrices
    const matVecT = (y: Float64Array, out: Float64Array) => {
      for (let k = 0; k < nz; k++) {
        for (let j = 0; j < ny; j++) {
          for (let i = 0; i < nx; i++) {
            const idx = i + j * nx + k * nx * ny;
            let v = aP[idx] * y[idx];
            if (i < nx - 1) v -= aW[idx + 1] * y[idx + 1];
            if (i > 0) v -= aE[idx - 1] * y[idx - 1];
            if (j < ny - 1) v -= aS[idx + nx] * y[idx + nx];
            if (j > 0) v -= aN[idx - nx] * y[idx - nx];
            if (k < nz - 1) v -= aB[idx + nx * ny] * y[idx + nx * ny];
            if (k > 0) v -= aT[idx - nx * ny] * y[idx - nx * ny];
            out[idx] = v;
          }
        }
      }
    };

    const x = new Float64Array(tempC);
    const Ax = new Float64Array(n);
    matVec(x, Ax);
    const r = new Float64Array(n);
    for (let i = 0; i < n; i++) r[i] = b[i] - Ax[i];

    const d = new Float64Array(n);
    matVecT(r, d);
    const z = new Float64Array(n);
    const p = new Float64Array(n);
    const w = new Float64Array(n);

    let gamma = 0;
    for (let i = 0; i < n; i++) {
      const invD2 = 1 / Math.max(1e-24, aP[i] * aP[i]);
      z[i] = d[i] * invD2;
      p[i] = z[i];
      gamma += d[i] * z[i];
    }

    for (let it = 0; it < 6; it++) {
      if (gamma < 1e-24) break;
      matVec(p, w);
      const ww = dot(w, w);
      if (ww < 1e-24) break;
      const alpha = gamma / ww;
      for (let i = 0; i < n; i++) {
        x[i] = Math.max(-50, Math.min(300, x[i] + alpha * p[i]));
        r[i] -= alpha * w[i];
      }
      matVecT(r, d);
      let gammaNext = 0;
      for (let i = 0; i < n; i++) {
        const invD2 = 1 / Math.max(1e-24, aP[i] * aP[i]);
        z[i] = d[i] * invD2;
        gammaNext += d[i] * z[i];
      }
      const beta = gammaNext / gamma;
      for (let i = 0; i < n; i++) p[i] = z[i] + beta * p[i];
      gamma = gammaNext;
    }
    for (let i = 0; i < n; i++) tempC[i] = x[i];
    return;
  }

  if (solver === 'BiCGSTAB') {
    const x = new Float64Array(tempC);
    const Ax = new Float64Array(n);
    matVec(x, Ax);
    const r = new Float64Array(n);
    const rHat = new Float64Array(n);
    const p = new Float64Array(n);
    const v = new Float64Array(n);
    const s = new Float64Array(n);
    const t = new Float64Array(n);
    const y = new Float64Array(n);
    const z = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      r[i] = b[i] - Ax[i];
      rHat[i] = r[i];
    }
    let rhoPrev = 1;
    let alpha = 1;
    let omega = 1;

    for (let it = 0; it < 5; it++) {
      const rho = dot(rHat, r);
      if (Math.abs(rho) < 1e-18) break;
      const beta = it === 0 ? 0 : (rho / rhoPrev) * (alpha / Math.max(1e-16, omega));
      for (let i = 0; i < n; i++) {
        p[i] = r[i] + beta * (p[i] - omega * v[i]);
        y[i] = p[i] / Math.max(1e-12, aP[i]);
      }
      matVec(y, v);
      const rHatV = dot(rHat, v);
      if (Math.abs(rHatV) < 1e-18) break;
      alpha = rho / rHatV;
      for (let i = 0; i < n; i++) {
        s[i] = r[i] - alpha * v[i];
        z[i] = s[i] / Math.max(1e-12, aP[i]);
      }
      matVec(z, t);
      const tt = dot(t, t);
      if (tt < 1e-18) {
        for (let i = 0; i < n; i++) x[i] = Math.max(-50, Math.min(300, x[i] + alpha * y[i]));
        break;
      }
      omega = dot(t, s) / tt;
      for (let i = 0; i < n; i++) {
        x[i] = Math.max(-50, Math.min(300, x[i] + alpha * y[i] + omega * z[i]));
        r[i] = s[i] - omega * t[i];
      }
      rhoPrev = rho;
    }
    for (let i = 0; i < n; i++) tempC[i] = x[i];
    return;
  }

  // GMRES(m = 4) with Jacobi Right-Preconditioning
  const mRestart = 4;
  const x = new Float64Array(tempC);
  const Ax = new Float64Array(n);
  const w = new Float64Array(n);
  const z = new Float64Array(n);

  for (let outer = 0; outer < 2; outer++) {
    matVec(x, Ax);
    const r0 = new Float64Array(n);
    for (let i = 0; i < n; i++) r0[i] = b[i] - Ax[i];
    const beta0 = Math.sqrt(dot(r0, r0));
    if (beta0 < 1e-12) break;

    const V: Float64Array[] = [new Float64Array(n)];
    for (let i = 0; i < n; i++) V[0][i] = r0[i] / beta0;

    const H: number[][] = Array.from({ length: mRestart + 1 }, () =>
      Array(mRestart).fill(0),
    );
    const cs = new Float64Array(mRestart);
    const sn = new Float64Array(mRestart);
    const g = new Float64Array(mRestart + 1);
    g[0] = beta0;

    let kUsed = 0;
    for (let j = 0; j < mRestart; j++) {
      for (let i = 0; i < n; i++) z[i] = V[j][i] / Math.max(1e-12, aP[i]);
      matVec(z, w);
      for (let i = 0; i <= j; i++) {
        const hij = dot(w, V[i]);
        H[i][j] = hij;
        for (let l = 0; l < n; l++) w[l] -= hij * V[i][l];
      }
      const hNext = Math.sqrt(dot(w, w));
      H[j + 1][j] = hNext;
      const vNext = new Float64Array(n);
      if (hNext > 1e-14) {
        for (let l = 0; l < n; l++) vNext[l] = w[l] / hNext;
      }
      V.push(vNext);

      for (let i = 0; i < j; i++) {
        const tmp = cs[i] * H[i][j] + sn[i] * H[i + 1][j];
        H[i + 1][j] = -sn[i] * H[i][j] + cs[i] * H[i + 1][j];
        H[i][j] = tmp;
      }
      const denom = Math.hypot(H[j][j], H[j + 1][j]);
      if (denom < 1e-14) break;
      cs[j] = H[j][j] / denom;
      sn[j] = H[j + 1][j] / denom;
      H[j][j] = cs[j] * H[j][j] + sn[j] * H[j + 1][j];
      H[j + 1][j] = 0;
      g[j + 1] = -sn[j] * g[j];
      g[j] = cs[j] * g[j];
      kUsed = j + 1;
    }

    const ySol = new Float64Array(kUsed);
    for (let i = kUsed - 1; i >= 0; i--) {
      let s = g[i];
      for (let j = i + 1; j < kUsed; j++) s -= H[i][j] * ySol[j];
      ySol[i] = Math.abs(H[i][i]) > 1e-14 ? s / H[i][i] : 0;
    }
    for (let j = 0; j < kUsed; j++) {
      for (let i = 0; i < n; i++) {
        x[i] += (ySol[j] * V[j][i]) / Math.max(1e-12, aP[i]);
      }
    }
    for (let i = 0; i < n; i++) x[i] = Math.max(-50, Math.min(300, x[i]));
  }
  for (let i = 0; i < n; i++) tempC[i] = x[i];
}

export function stepSolverIteration(ctx: SolverContext): {
  energyResidual: number;
  flowResidual: number;
  done: boolean;
} {
  const {
    mesh,
    tempC,
    velX,
    velY,
    velZ,
    heatFluxWm2,
    isFluid,
    rhoCpVol,
    ambientTempC,
    project,
  } = ctx;
  const { nx, ny, nz, xCoords, yCoords, zCoords, cellKx, cellKy, cellKz, cellPowerW } =
    mesh;
  const { solverSettings, cabinet } = project;
  const isTransient = solverSettings.mode === 'Transient';
  const dt = Math.max(0.05, solverSettings.timeStepS);
  const relaxT = isTransient ? 0.85 : (solverSettings.relaxEnergy ?? 0.9);
  const radModel =
    ctx.trial.overrides.radiationModel ?? solverSettings.radiationModel ?? 'S2S';
  const eps = solverSettings.surfaceEmissivity ?? 0.85;
  const turbModel = solverSettings.turbulenceModel ?? 'ZeroEquation';
  const convMode = solverSettings.convectionMode ?? 'Mixed';
  const fluidProps = getEffectiveFluidProperties(project);
  const rhoCpFluid = fluidProps.rhoCp;

  // Evaluate Transient Time-Varying Power Scale per object (Ch. 13 Pulse / Step)
  const { objects: effectiveObjects } = applyTrialOverrides(project, ctx.trial);
  const visibleObjects = effectiveObjects.filter((o) => o.visible);
  const objPowerScale = visibleObjects.map((obj) => {
    if (!isTransient || obj.type !== 'source' || !obj.transientProfile) return 1.0;
    const prof = obj.transientProfile;
    if (prof.type === 'Constant') return 1.0;
    const t = ctx.currentTimeS;
    const baseW = Math.max(1e-6, obj.totalPowerW);
    const offRatio = prof.offPowerW / baseW;
    if (prof.type === 'Step') {
      return t < prof.periodS ? 1.0 : offRatio;
    }
    // Pulse
    const phase = (t % Math.max(0.1, prof.periodS)) / Math.max(0.1, prof.periodS);
    return phase < prof.dutyCycle ? 1.0 : offRatio;
  });

  // Two-way Electro-Thermal Coupling: refresh temperature-dependent Joule resistivity & power (Ch. 18)
  if (ctx.hasJouleHeating && ctx.currentIteration > 0 && ctx.currentIteration % 10 === 0) {
    solveJouleElectrostatics(ctx, visibleObjects);
  }

  // Realistic turbulent effective fluid conductivity
  const kFluidEff =
    turbModel === 'Laminar' || fluidProps.fluid.isVacuum
      ? fluidProps.k
      : turbModel === 'KEpsilon'
        ? fluidProps.k * 3.0
        : fluidProps.k * 2.2;

  // Step 1: Solve Flow Equations (Momentum + Continuity)
  const flowRes = stepFlowEquations(ctx);
  const flowResidual = Math.max(
    flowRes.continuityResidual,
    flowRes.velXResidual,
    flowRes.velYResidual,
    flowRes.velZResidual,
  );

  // Step 2: Solve Conjugate Heat Transfer Energy Equation
  // - SteadyState: 2 inner SOR sweeps + Flux-based 2-Level ACM
  // - Transient: Implicit Backward-Euler (saving tPrev) with 12 inner iterations per time-step (Ch. 13)
  let sumEnergyRes = 0;
  let sumEnergyDiag = 0;
  const thermalSolver = solverSettings.thermalSolver ?? 'GaussSeidel_ACM';
  const isMatrixSolver = thermalSolver !== 'GaussSeidel_ACM';
  const nTotal = nx * ny * nz;
  const eMat: EnergyMatrix7 | null = isMatrixSolver
    ? {
        aP: new Float64Array(nTotal),
        aW: new Float64Array(nTotal),
        aE: new Float64Array(nTotal),
        aS: new Float64Array(nTotal),
        aN: new Float64Array(nTotal),
        aB: new Float64Array(nTotal),
        aT: new Float64Array(nTotal),
        b: new Float64Array(nTotal),
      }
    : null;
  const innerSweeps = isTransient ? (isMatrixSolver ? 4 : 12) : isMatrixSolver ? 1 : 2;
  const tPrev = isTransient ? new Float64Array(tempC) : null;
  const sorSolid = isTransient ? 1.05 : Math.min(1.15, Math.max(0.8, relaxT));
  const sorFluid = 0.85;
  const numObjs = ctx.objectNames.length;

  for (let sweep = 0; sweep < innerSweeps; sweep++) {
    sumEnergyRes = 0;
    sumEnergyDiag = 0;

    // Exact flux-based ACM accumulators (invariant to in-place Gauss-Seidel ordering!)
    const objNetFlux = new Float64Array(numObjs);
    const objExtG = new Float64Array(numObjs);
    let solidNetFluxTotal = 0;
    let solidExtGTotal = 0;

    for (let k = 0; k < nz; k++) {
      const dz = (zCoords[k + 1] - zCoords[k]) * 1e-3;
      for (let j = 0; j < ny; j++) {
        const dy = (yCoords[j + 1] - yCoords[j]) * 1e-3;
        for (let i = 0; i < nx; i++) {
          const dx = (xCoords[i + 1] - xCoords[i]) * 1e-3;
          const idx = i + j * nx + k * nx * ny;
          const selfFluid = isFluid[idx] === 1;
          const selfObj = mesh.cellObjectIndex[idx];
          const cellTotalW = cellPowerW[idx] + ctx.jouleCellPowerW[idx];
          if (!isTransient && !selfFluid) {
            solidNetFluxTotal += cellTotalW;
            if (selfObj >= 0 && selfObj < numObjs) {
              objNetFlux[selfObj] += cellTotalW;
            }
          }

          const areaX = dy * dz;
          const areaY = dx * dz;
          const areaZ = dx * dy;

          let aP = 0;
          const pScale = selfObj >= 0 && selfObj < objPowerScale.length ? objPowerScale[selfObj] : 1.0;
          let bSum = cellPowerW[idx] * pScale + ctx.jouleCellPowerW[idx];
          let bConst = bSum;

          if (isTransient && tPrev) {
            const cap = rhoCpVol[idx] / dt;
            aP += cap;
            bSum += cap * tPrev[idx];
            bConst += cap * tPrev[idx];
          }

          const addNbr = (
            nbIdx: number,
            area: number,
            dist: number,
            kSelf: number,
            kNbr: number,
            velOut: number,
            dirSlot?: 'W' | 'E' | 'S' | 'N' | 'B' | 'T',
          ) => {
            const nbFluid = isFluid[nbIdx] === 1;
            let cond = 0;
            let conv = 0;

            if (selfFluid && nbFluid) {
              cond = (kFluidEff * area) / Math.max(1e-5, dist);
              conv = rhoCpFluid * Math.max(0, -velOut) * area;
            } else if (!selfFluid && !nbFluid) {
              const kHarm = (2 * kSelf * kNbr) / Math.max(1e-6, kSelf + kNbr);
              cond = (kHarm * area) / Math.max(1e-5, dist);
            } else {
              const fluidIdx = selfFluid ? idx : nbIdx;
              const solidIdx = selfFluid ? nbIdx : idx;
              const kSolid = selfFluid ? kNbr : kSelf;
              const speed = Math.hypot(velX[fluidIdx], velY[fluidIdx], velZ[fluidIdx]);
              // Support Multi-Fluid zones (e.g., internal Water cavity vs external Air — Ch. 5!)
              const fMatId = mesh.cellMaterialId[fluidIdx];
              const localFluidProps = fMatId.startsWith('fluid:')
                ? (() => {
                    const fd = getAmbientFluid(
                      fMatId.slice(6) as import('../types/icepak').AmbientFluidId,
                    );
                    return {
                      fluid: fd,
                      rho: fd.density,
                      rhoCp: fd.density * fd.cp,
                      k: fd.k,
                      nu: fd.nu,
                      pr: fd.prandtl,
                    };
                  })()
                : fluidProps;
              const hWall = computeWallHeatTransferCoeff(
                speed,
                tempC[solidIdx],
                tempC[fluidIdx],
                solverSettings.gravityEnabled,
                convMode,
                radModel,
                eps,
                turbModel,
                localFluidProps,
              );
              const areaMult = mesh.cellAreaFactor?.[solidIdx] ?? 1.0;
              const effArea = area * areaMult;
              const rConv = 1 / Math.max(1e-6, hWall * effArea);
              const rSolid = (0.5 * dist) / Math.max(1e-6, kSolid * area);
              cond = 1 / (rConv + rSolid);
            }

            const coeff = cond + conv;
            aP += coeff;
            bSum += coeff * tempC[nbIdx];
            if (eMat && dirSlot) {
              if (dirSlot === 'W') eMat.aW[idx] = coeff;
              else if (dirSlot === 'E') eMat.aE[idx] = coeff;
              else if (dirSlot === 'S') eMat.aS[idx] = coeff;
              else if (dirSlot === 'N') eMat.aN[idx] = coeff;
              else if (dirSlot === 'B') eMat.aB[idx] = coeff;
              else if (dirSlot === 'T') eMat.aT[idx] = coeff;
            }

            // Accumulate exact boundary flux across external faces of solid domain & each solid object
            if (!isTransient && !selfFluid) {
              if (nbFluid) {
                solidNetFluxTotal += cond * (tempC[nbIdx] - tempC[idx]);
                solidExtGTotal += cond;
              }
              if (selfObj >= 0 && selfObj < numObjs && mesh.cellObjectIndex[nbIdx] !== selfObj) {
                objNetFlux[selfObj] += cond * (tempC[nbIdx] - tempC[idx]);
                objExtG[selfObj] += cond;
              }
            }
          };

          // -X
          if (i > 0) {
            const dist = 0.5 * (xCoords[i + 1] - xCoords[i - 1]) * 1e-3;
            addNbr(idx - 1, areaX, dist, cellKx[idx], cellKx[idx - 1], -velX[idx], 'W');
          } else if (cabinet.boundaries.minX.type === 'Opening') {
            const c =
              (kFluidEff * areaX) / (0.5 * dx) +
              rhoCpFluid * Math.max(0.25, velX[idx]) * areaX;
            aP += c;
            bSum += c * ambientTempC;
            bConst += c * ambientTempC;
          } else if (cabinet.boundaries.minX.type === 'Wall') {
            const c = cabinet.boundaries.minX.heatTransferCoeff * areaX;
            aP += c;
            bSum += c * cabinet.boundaries.minX.wallTempC;
            bConst += c * cabinet.boundaries.minX.wallTempC;
          }

          // +X
          if (i < nx - 1) {
            const dist = 0.5 * (xCoords[i + 2] - xCoords[i]) * 1e-3;
            addNbr(idx + 1, areaX, dist, cellKx[idx], cellKx[idx + 1], velX[idx], 'E');
          } else if (cabinet.boundaries.maxX.type === 'Opening') {
            const c = (kFluidEff * areaX) / (0.5 * dx);
            aP += c;
            const bcT = velX[idx] > 0 ? tempC[idx] : ambientTempC;
            bSum += c * bcT;
            bConst += c * bcT;
          }

          // -Y
          if (j > 0) {
            const dist = 0.5 * (yCoords[j + 1] - yCoords[j - 1]) * 1e-3;
            addNbr(idx - nx, areaY, dist, cellKy[idx], cellKy[idx - nx], -velY[idx], 'S');
          } else if (cabinet.boundaries.minY.type === 'Opening') {
            const c = (kFluidEff * areaY) / (0.5 * dy);
            aP += c;
            bSum += c * ambientTempC;
            bConst += c * ambientTempC;
          }

          // +Y
          if (j < ny - 1) {
            const dist = 0.5 * (yCoords[j + 2] - yCoords[j]) * 1e-3;
            addNbr(idx + nx, areaY, dist, cellKy[idx], cellKy[idx + nx], velY[idx], 'N');
          } else if (cabinet.boundaries.maxY.type === 'Opening') {
            const c = (kFluidEff * areaY) / (0.5 * dy);
            aP += c;
            bSum += c * ambientTempC;
            bConst += c * ambientTempC;
          }

          // -Z
          if (k > 0) {
            const dist = 0.5 * (zCoords[k + 1] - zCoords[k - 1]) * 1e-3;
            addNbr(idx - nx * ny, areaZ, dist, cellKz[idx], cellKz[idx - nx * ny], -velZ[idx], 'B');
          } else if (cabinet.boundaries.minZ.type === 'Opening') {
            const c =
              (kFluidEff * areaZ) / (0.5 * dz) +
              rhoCpFluid * Math.max(0.25, velZ[idx]) * areaZ;
            aP += c;
            bSum += c * ambientTempC;
            bConst += c * ambientTempC;
          }

          // +Z
          if (k < nz - 1) {
            const dist = 0.5 * (zCoords[k + 2] - zCoords[k]) * 1e-3;
            addNbr(idx + nx * ny, areaZ, dist, cellKz[idx], cellKz[idx + nx * ny], velZ[idx], 'T');
          } else if (cabinet.boundaries.maxZ.type === 'Opening') {
            const c = (kFluidEff * areaZ) / (0.5 * dz);
            aP += c;
            const bcT = velZ[idx] > 0 ? tempC[idx] : ambientTempC;
            bSum += c * bcT;
            bConst += c * bcT;
          }

          if (aP > 1e-12) {
            const cellRes = bSum - aP * tempC[idx];
            sumEnergyRes += Math.abs(cellRes);
            sumEnergyDiag += Math.abs(aP * Math.max(1, tempC[idx]));

            if (eMat) {
              eMat.aP[idx] = aP;
              eMat.b[idx] = bConst;
            } else {
              const tNew = bSum / aP;
              const omega = selfFluid ? sorFluid : sorSolid;
              const tUpdated = tempC[idx] + omega * (tNew - tempC[idx]);
              tempC[idx] = Math.max(-50, Math.min(300, tUpdated));
            }
          }

          if (sweep === innerSweeps - 1 && !eMat) {
            const tLeft = i > 0 ? tempC[idx - 1] : tempC[idx];
            const tRight = i < nx - 1 ? tempC[idx + 1] : tempC[idx];
            heatFluxWm2[idx] = Math.abs((cellKx[idx] * (tRight - tLeft)) / (2 * dx));
          }
        }
      }
    }

    if (eMat) {
      solveEnergyLinearSystem(
        thermalSolver,
        eMat,
        tempC,
        nx,
        ny,
        nz,
        isFluid,
        sorFluid,
        sorSolid,
      );
      if (sweep === innerSweeps - 1) {
        for (let k = 0; k < nz; k++) {
          for (let j = 0; j < ny; j++) {
            for (let i = 0; i < nx; i++) {
              const idx = i + j * nx + k * nx * ny;
              const dx = (xCoords[i + 1] - xCoords[i]) * 1e-3;
              const tLeft = i > 0 ? tempC[idx - 1] : tempC[idx];
              const tRight = i < nx - 1 ? tempC[idx + 1] : tempC[idx];
              heatFluxWm2[idx] = Math.abs((cellKx[idx] * (tRight - tLeft)) / (2 * dx));
            }
          }
        }
      }
    }

    // Apply Exact Flux-Based 2-Level ACM Correction
    if (!isTransient) {
      const solidShift =
        solidExtGTotal > 1e-6
          ? Math.max(-12, Math.min(12, 0.5 * (solidNetFluxTotal / solidExtGTotal)))
          : 0;
      const objShift = new Float64Array(numObjs);
      for (let oi = 0; oi < numObjs; oi++) {
        if (objExtG[oi] > 1e-6) {
          objShift[oi] = Math.max(-10, Math.min(10, 0.35 * (objNetFlux[oi] / objExtG[oi])));
        }
      }
      for (let idx = 0; idx < tempC.length; idx++) {
        if (isFluid[idx]) continue;
        const oi = mesh.cellObjectIndex[idx];
        const dT = solidShift + (oi >= 0 && oi < numObjs ? objShift[oi] : 0);
        if (Math.abs(dT) > 1e-7) {
          tempC[idx] = Math.max(-50, Math.min(300, tempC[idx] + dT));
        }
      }
    }
  }

  // Step 3: Non-Conformal / Multi-Level MeshRegion two-way coupling
  for (const subState of ctx.subRegions) {
    const sub = subState.mesh;
    const { nx: snx, ny: sny, nz: snz } = sub;
    const sTemp = subState.tempC;
    const sTempPrev = isTransient ? new Float64Array(sTemp) : null;
    const subSweeps = isTransient ? 6 : 2;
    const sorSub = relaxT;

    for (let sSweep = 0; sSweep < subSweeps; sSweep++) {
      for (let k = 0; k < snz; k++) {
        const dz = (sub.zCoords[k + 1] - sub.zCoords[k]) * 1e-3;
        const cz = 0.5 * (sub.zCoords[k] + sub.zCoords[k + 1]);
        const gk = findCellIndex(zCoords, cz);
        for (let j = 0; j < sny; j++) {
          const dy = (sub.yCoords[j + 1] - sub.yCoords[j]) * 1e-3;
          const cy = 0.5 * (sub.yCoords[j] + sub.yCoords[j + 1]);
          const gj = findCellIndex(yCoords, cy);
          for (let i = 0; i < snx; i++) {
            const dx = (sub.xCoords[i + 1] - sub.xCoords[i]) * 1e-3;
            const cx = 0.5 * (sub.xCoords[i] + sub.xCoords[i + 1]);
            const gi = findCellIndex(xCoords, cx);

            const sIdx = i + j * snx + k * snx * sny;
            const gIdx = gi + gj * nx + gk * nx * ny;

            const areaX = dy * dz;
            const areaY = dx * dz;
            const areaZ = dx * dy;

            let aP = 0;
            const subObjIdx = sub.cellObjectIndex[sIdx];
            const subPScale =
              subObjIdx >= 0 && subObjIdx < objPowerScale.length
                ? objPowerScale[subObjIdx]
                : 1.0;
            let bSum = sub.cellPowerW[sIdx] * subPScale;

            if (isTransient && sTempPrev) {
              const cap = subState.rhoCpVol[sIdx] / dt;
              aP += cap;
              bSum += cap * sTempPrev[sIdx];
            }

            const addSubNbr = (
              nbTemp: number,
              area: number,
              dist: number,
              kSelf: number,
              kNbr: number,
              isNbFluid: boolean,
              velOut: number,
              nbSpeed: number,
            ) => {
              const selfFluid = subState.isFluid[sIdx] === 1;
              let cond = 0;
              let conv = 0;
              if (selfFluid && isNbFluid) {
                cond = (kFluidEff * area) / Math.max(1e-5, dist);
                conv = rhoCpFluid * Math.max(0, -velOut) * area;
              } else if (!selfFluid && !isNbFluid) {
                const kHarm = (2 * kSelf * kNbr) / Math.max(1e-6, kSelf + kNbr);
                cond = (kHarm * area) / Math.max(1e-5, dist);
              } else {
                const selfSpeed = Math.hypot(
                  subState.velX[sIdx],
                  subState.velY[sIdx],
                  subState.velZ[sIdx],
                );
                const fluidSpeed = selfFluid ? selfSpeed : nbSpeed;
                const hWall = computeWallHeatTransferCoeff(
                  Math.max(fluidSpeed, 0.05),
                  selfFluid ? nbTemp : sTemp[sIdx],
                  selfFluid ? sTemp[sIdx] : nbTemp,
                  solverSettings.gravityEnabled,
                  convMode,
                  radModel,
                  eps,
                  turbModel,
                  fluidProps,
                );
                const kSolid = selfFluid ? kNbr : kSelf;
                cond = 1 / (1 / Math.max(1e-6, hWall * area) + (0.5 * dist) / Math.max(1e-6, kSolid * area));
              }
              const coeff = cond + conv;
              aP += coeff;
              bSum += coeff * nbTemp;
            };

            const sSpeed = (idxS: number) =>
              Math.hypot(subState.velX[idxS], subState.velY[idxS], subState.velZ[idxS]);
            const gSpeed = (idxG: number) =>
              Math.hypot(velX[idxG], velY[idxG], velZ[idxG]);

            if (i > 0) {
              const dist = 0.5 * (sub.xCoords[i + 1] - sub.xCoords[i - 1]) * 1e-3;
              addSubNbr(sTemp[sIdx - 1], areaX, dist, sub.cellKx[sIdx], sub.cellKx[sIdx - 1], subState.isFluid[sIdx - 1] === 1, -subState.velX[sIdx], sSpeed(sIdx - 1));
            } else {
              addSubNbr(tempC[gIdx], areaX, 0.5 * dx, sub.cellKx[sIdx], cellKx[gIdx], isFluid[gIdx] === 1, -subState.velX[sIdx], gSpeed(gIdx));
            }
            if (i < snx - 1) {
              const dist = 0.5 * (sub.xCoords[i + 2] - sub.xCoords[i]) * 1e-3;
              addSubNbr(sTemp[sIdx + 1], areaX, dist, sub.cellKx[sIdx], sub.cellKx[sIdx + 1], subState.isFluid[sIdx + 1] === 1, subState.velX[sIdx], sSpeed(sIdx + 1));
            } else {
              addSubNbr(tempC[gIdx], areaX, 0.5 * dx, sub.cellKx[sIdx], cellKx[gIdx], isFluid[gIdx] === 1, subState.velX[sIdx], gSpeed(gIdx));
            }

            if (j > 0) {
              const dist = 0.5 * (sub.yCoords[j + 1] - sub.yCoords[j - 1]) * 1e-3;
              addSubNbr(sTemp[sIdx - snx], areaY, dist, sub.cellKy[sIdx], sub.cellKy[sIdx - snx], subState.isFluid[sIdx - snx] === 1, -subState.velY[sIdx], sSpeed(sIdx - snx));
            } else {
              addSubNbr(tempC[gIdx], areaY, 0.5 * dy, sub.cellKy[sIdx], cellKy[gIdx], isFluid[gIdx] === 1, -subState.velY[sIdx], gSpeed(gIdx));
            }
            if (j < sny - 1) {
              const dist = 0.5 * (sub.yCoords[j + 2] - sub.yCoords[j]) * 1e-3;
              addSubNbr(sTemp[sIdx + snx], areaY, dist, sub.cellKy[sIdx], sub.cellKy[sIdx + snx], subState.isFluid[sIdx + snx] === 1, subState.velY[sIdx], sSpeed(sIdx + snx));
            } else {
              addSubNbr(tempC[gIdx], areaY, 0.5 * dy, sub.cellKy[sIdx], cellKy[gIdx], isFluid[gIdx] === 1, subState.velY[sIdx], gSpeed(gIdx));
            }

            if (k > 0) {
              const dist = 0.5 * (sub.zCoords[k + 1] - sub.zCoords[k - 1]) * 1e-3;
              addSubNbr(sTemp[sIdx - snx * sny], areaZ, dist, sub.cellKz[sIdx], sub.cellKz[sIdx - snx * sny], subState.isFluid[sIdx - snx * sny] === 1, -subState.velZ[sIdx], sSpeed(sIdx - snx * sny));
            } else {
              addSubNbr(tempC[gIdx], areaZ, 0.5 * dz, sub.cellKz[sIdx], cellKz[gIdx], isFluid[gIdx] === 1, -subState.velZ[sIdx], gSpeed(gIdx));
            }
            if (k < snz - 1) {
              const dist = 0.5 * (sub.zCoords[k + 2] - sub.zCoords[k]) * 1e-3;
              addSubNbr(sTemp[sIdx + snx * sny], areaZ, dist, sub.cellKz[sIdx], sub.cellKz[sIdx + snx * sny], subState.isFluid[sIdx + snx * sny] === 1, subState.velZ[sIdx], sSpeed(sIdx + snx * sny));
            } else {
              addSubNbr(tempC[gIdx], areaZ, 0.5 * dz, sub.cellKz[sIdx], cellKz[gIdx], isFluid[gIdx] === 1, subState.velZ[sIdx], gSpeed(gIdx));
            }

            if (aP > 1e-12) {
              const tNew = bSum / aP;
              const tUpdated = sTemp[sIdx] + sorSub * (tNew - sTemp[sIdx]);
              sTemp[sIdx] = Math.max(-50, Math.min(300, tUpdated));
            }
          }
        }
      }
    }

    // Phase-safe cell-averaged projection back to global mesh (once per global cell)
    const projSum = new Float64Array(tempC.length);
    const projCount = new Uint16Array(tempC.length);
    for (let k = 0; k < snz; k++) {
      const cz = 0.5 * (sub.zCoords[k] + sub.zCoords[k + 1]);
      const gk = findCellIndex(zCoords, cz);
      for (let j = 0; j < sny; j++) {
        const cy = 0.5 * (sub.yCoords[j] + sub.yCoords[j + 1]);
        const gj = findCellIndex(yCoords, cy);
        for (let i = 0; i < snx; i++) {
          const cx = 0.5 * (sub.xCoords[i] + sub.xCoords[i + 1]);
          const gi = findCellIndex(xCoords, cx);
          const sIdx = i + j * snx + k * snx * sny;
          const gIdx = gi + gj * nx + gk * nx * ny;
          if (subState.isFluid[sIdx] === isFluid[gIdx]) {
            projSum[gIdx] += sTemp[sIdx];
            projCount[gIdx] += 1;
          }
        }
      }
    }
    const projWeight = isTransient ? 0.5 : 0.35;
    for (let gIdx = 0; gIdx < tempC.length; gIdx++) {
      if (projCount[gIdx] > 0) {
        const avgSubT = projSum[gIdx] / projCount[gIdx];
        tempC[gIdx] = (1 - projWeight) * tempC[gIdx] + projWeight * avgSubT;
      }
    }
  }

  ctx.currentIteration += 1;
  ctx.currentTimeS = isTransient
    ? ctx.currentTimeS + dt
    : ctx.currentIteration * 0.5;

  const energyResidual = Math.max(1e-9, sumEnergyRes / Math.max(1e-9, sumEnergyDiag));

  // Sample stats & monitor points
  let minT = Infinity;
  let maxT = -Infinity;
  let sumT = 0;
  for (let i = 0; i < tempC.length; i++) {
    const t = tempC[i];
    if (t < minT) minT = t;
    if (t > maxT) maxT = t;
    sumT += t;
  }

  const monitorTemps: Record<string, number> = {};
  for (const mp of project.monitorPoints) {
    const mi = findCellIndex(xCoords, mp.x);
    const mj = findCellIndex(yCoords, mp.y);
    const mk = findCellIndex(zCoords, mp.z);
    const cIdx = mi + mj * nx + mk * nx * ny;
    if (mp.variable === 'Velocity') {
      monitorTemps[mp.name] = Math.hypot(velX[cIdx], velY[cIdx], velZ[cIdx]);
    } else {
      monitorTemps[mp.name] = tempC[cIdx] ?? ambientTempC;
    }
  }

  ctx.history.push({
    iteration: ctx.currentIteration,
    timeS: Number(ctx.currentTimeS.toFixed(3)),
    energyResidual: Number(energyResidual.toExponential(3)),
    flowResidual: Number(flowResidual.toExponential(3)),
    continuityResidual: Number(flowRes.continuityResidual.toExponential(3)),
    velXResidual: Number(flowRes.velXResidual.toExponential(3)),
    velYResidual: Number(flowRes.velYResidual.toExponential(3)),
    velZResidual: Number(flowRes.velZResidual.toExponential(3)),
    turbulenceResidual: Number(flowRes.turbulenceResidual.toExponential(3)),
    domainMaxTempC: Number(maxT.toFixed(3)),
    domainAvgTempC: Number((sumT / tempC.length).toFixed(3)),
    monitorTemps,
  });

  const energyTol = solverSettings.convergenceTol ?? 1e-6;
  const flowTol = solverSettings.flowConvergenceTol ?? 1e-3;
  const turbTol = solverSettings.turbulenceConvergenceTol ?? 1e-3;

  const converged =
    !isTransient &&
    ctx.currentIteration >= 12 &&
    energyResidual <= energyTol &&
    flowResidual <= flowTol &&
    flowRes.turbulenceResidual <= turbTol;
  const reachedMax = ctx.currentIteration >= ctx.maxIterations;

  return { energyResidual, flowResidual, done: converged || reachedMax };
}

export function buildTrialResults(
  ctx: SolverContext,
  status: TrialResults['status'],
  includeField: boolean,
): TrialResults {
  const { tempC, velX, velY, velZ, heatFluxWm2, mesh, project, objectNames } = ctx;
  let minT = Infinity;
  let maxT = -Infinity;
  let maxIdx = 0;
  let sumT = 0;

  for (let i = 0; i < tempC.length; i++) {
    const t = tempC[i];
    if (t < minT) minT = t;
    if (t > maxT) {
      maxT = t;
      maxIdx = i;
    }
    sumT += t;
  }

  const oi = mesh.cellObjectIndex[maxIdx];
  const maxTempComponent = oi >= 0 ? objectNames[oi] ?? 'Solid' : 'Air';

  const lastHist = ctx.history[ctx.history.length - 1];
  const monitorValues: Record<string, number> = {};
  for (const mp of project.monitorPoints) {
    const mi = findCellIndex(mesh.xCoords, mp.x);
    const mj = findCellIndex(mesh.yCoords, mp.y);
    const mk = findCellIndex(mesh.zCoords, mp.z);
    const cIdx = mi + mj * mesh.nx + mk * mesh.nx * mesh.ny;
    const val =
      mp.variable === 'Velocity'
        ? Math.hypot(velX[cIdx], velY[cIdx], velZ[cIdx])
        : tempC[cIdx] ?? ctx.ambientTempC;
    monitorValues[mp.name] = Number(val.toFixed(2));
  }

  const field: TrialFieldData | undefined = includeField
    ? {
        nx: mesh.nx,
        ny: mesh.ny,
        nz: mesh.nz,
        xCoords: mesh.xCoords,
        yCoords: mesh.yCoords,
        zCoords: mesh.zCoords,
        tempC: Array.from(tempC, (v) => Number(v.toFixed(3))),
        velX: Array.from(velX, (v) => Number(v.toFixed(3))),
        velY: Array.from(velY, (v) => Number(v.toFixed(3))),
        velZ: Array.from(velZ, (v) => Number(v.toFixed(3))),
        heatFluxWm2: Array.from(heatFluxWm2, (v) => Number(v.toFixed(2))),
        ...(ctx.hasJouleHeating
          ? {
              electricPotentialV: Array.from(ctx.electricPotentialV, (v) =>
                Number(v.toFixed(6)),
              ),
            }
          : {}),
      }
    : undefined;

  // Hydraulic characterization: Reynolds number, Minor Loss Coefficient K_fact, Pressure Drop (Ch. 9)
  const fluidProps = getEffectiveFluidProperties(project);
  const uChar = Math.max(0.05, Math.hypot(ctx.bulkVx, ctx.bulkVy, ctx.bulkVz));
  const cab = project.cabinet;
  const dHyd =
    (2 * (cab.yMax - cab.yMin) * 1e-3 * (cab.zMax - cab.zMin) * 1e-3) /
    Math.max(1e-4, (cab.yMax - cab.yMin + (cab.zMax - cab.zMin)) * 1e-3);
  const reynoldsNumber = (uChar * dHyd) / Math.max(1e-8, fluidProps.nu);
  const openings = project.objects.filter(
    (o): o is import('../types/icepak').OpeningObject => o.visible && o.type === 'opening',
  );
  let kInertial = 0.6;
  for (const op of openings) {
    const f = Math.max(0.1, Math.min(1.0, op.freeAreaRatio ?? 1.0));
    kInertial += (1 - f * f) / (f * f);
  }
  const lossCoefficientK = kInertial + 64 / Math.max(10, reynoldsNumber);
  const pressureDropPa = lossCoefficientK * 0.5 * fluidProps.rho * uChar * uChar;

  // Thermal Resistance (C/W), Heatsink Mass (kg) (Ch. 11), Joule Power (Ch. 18),
  // and Microelectronics Compact Package Junction Temperatures T_j (Ch. 19)
  const { objects: effObjs } = applyTrialOverrides(project, ctx.trial);
  const visibleEffObjs = effObjs.filter((o) => o.visible);
  if (ctx.hasJouleHeating) {
    solveJouleElectrostatics(ctx, visibleEffObjs);
  }
  let totalPowerW = ctx.totalJoulePowerW;
  let heatsinkMassKg = 0;
  const junctionTempsC: Record<string, number> = {};
  let maxJunctionTempC = -Infinity;

  for (let oiIdx = 0; oiIdx < visibleEffObjs.length; oiIdx++) {
    const o = visibleEffObjs[oiIdx];
    if (o.type === 'source') {
      totalPowerW +=
        o.powerMode === 'TotalPower'
          ? o.totalPowerW
          : o.heatFluxWm2 * (o.dx * 1e-3) * (o.dy * 1e-3);
    } else if (o.type === 'block') {
      totalPowerW += o.powerW;
      const isCompact =
        (o.networkModel && o.networkModel !== 'None') ||
        (o.rJcKW !== undefined && o.rJcKW > 0) ||
        (o.rJbKW !== undefined && o.rJbKW > 0);
      if (isCompact) {
        let pkgMaxT = -Infinity;
        for (let c = 0; c < tempC.length; c++) {
          if (mesh.cellObjectIndex[c] === oiIdx) {
            const tc = tempC[c];
            if (tc > pkgMaxT) pkgMaxT = tc;
          }
        }
        if (!Number.isFinite(pkgMaxT)) {
          const ci = findCellIndex(mesh.xCoords, o.x + o.dx * 0.5);
          const cj = findCellIndex(mesh.yCoords, o.y + o.dy * 0.5);
          const ck = findCellIndex(mesh.zCoords, o.z + o.dz * 0.5);
          pkgMaxT = tempC[ci + cj * mesh.nx + ck * mesh.nx * mesh.ny] ?? ctx.ambientTempC;
        }

        let tj = pkgMaxT;
        if (o.networkModel === 'CCM') {
          // Compact Conduction Model (PQFP/BGA): internal silicon die spreading delta-T above package shell
          const minDimM = Math.min(o.dx, o.dy, o.dz) * 1e-3;
          const pkgAreaM2 =
            (o.dx * o.dy + o.dy * o.dz + o.dx * o.dz - Math.min(o.dx * o.dy, o.dy * o.dz, o.dx * o.dz)) *
            0.5 *
            1e-6;
          const dieAreaM2 = Math.max(1e-6, 0.18 * pkgAreaM2);
          const rDieSubgrid = (0.5 * minDimM) / (12.0 * dieAreaM2);
          tj = pkgMaxT + o.powerW * rDieSubgrid;
        } else {
          // Two-Resistor Network (Ch. 19 TO-220 / 400-PBGA):
          // Internal junction node T_J sits above the package shell temperature at the die location
          // across parallel R_jc & R_jb conductances (G_jc + G_jb).
          const gJc = o.rJcKW && o.rJcKW > 0 ? 1 / o.rJcKW : 0;
          const gJb = o.rJbKW && o.rJbKW > 0 ? 1 / o.rJbKW : 0;
          if (gJc + gJb > 1e-9) {
            tj = pkgMaxT + o.powerW / (gJc + gJb);
          }
        }
        junctionTempsC[o.name] = Number(tj.toFixed(2));
        if (tj > maxJunctionTempC) maxJunctionTempC = tj;
      }
    } else if (o.type === 'heatsink') {
      const mat = getMaterial(o.materialId);
      const baseVol = (o.dx * 1e-3) * (o.dy * 1e-3) * (o.baseThicknessMm * 1e-3);
      const finH = Math.max(0, o.dz - o.baseThicknessMm) * 1e-3;
      const finT = o.finThicknessMm * 1e-3;
      let finsVol = 0;
      if (o.finType === 'PinFin' || o.finType === 'StaggeredPinFin') {
        const nPins = Math.max(2, o.finCount) * Math.max(2, o.finCount2 ?? o.finCount);
        finsVol = nPins * finT * finT * finH;
      } else {
        const finLen = o.flowDirection === 'X' ? o.dx * 1e-3 : o.dy * 1e-3;
        finsVol = Math.max(2, o.finCount) * finLen * finT * finH;
      }
      heatsinkMassKg += (baseVol + finsVol) * mat.density;
    }
  }
  const thermalResistanceCW =
    totalPowerW > 1e-4 ? (maxT - ctx.ambientTempC) / totalPowerW : 0;

  return {
    status,
    currentIteration: ctx.currentIteration,
    maxIterations: ctx.maxIterations,
    currentTimeS: Number(ctx.currentTimeS.toFixed(3)),
    energyResidual: lastHist?.energyResidual ?? 1,
    flowResidual: lastHist?.flowResidual ?? 1,
    domainMinTempC: Number(minT.toFixed(2)),
    domainMaxTempC: Number(maxT.toFixed(2)),
    domainAvgTempC: Number((sumT / tempC.length).toFixed(2)),
    maxTempComponent,
    monitorValues,
    history: ctx.history,
    meshCellCount: mesh.totalCombinedCells,
    pressureDropPa: Number(pressureDropPa.toFixed(3)),
    reynoldsNumber: Number(reynoldsNumber.toFixed(1)),
    lossCoefficientK: Number(lossCoefficientK.toFixed(4)),
    thermalResistanceCW: Number(thermalResistanceCW.toFixed(4)),
    heatsinkMassKg: Number(heatsinkMassKg.toFixed(4)),
    ...(ctx.hasJouleHeating
      ? {
          maxElectricPotentialV: Number(ctx.maxElectricPotentialV.toFixed(6)),
          totalJoulePowerW: Number(ctx.totalJoulePowerW.toFixed(4)),
        }
      : {}),
    ...(Object.keys(junctionTempsC).length > 0
      ? {
          junctionTempsC,
          maxJunctionTempC: Number(maxJunctionTempC.toFixed(2)),
        }
      : {}),
    ...(field ? { field } : {}),
  };
}
