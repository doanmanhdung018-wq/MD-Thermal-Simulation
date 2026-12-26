import { describe, expect, it } from 'vitest';
import { createDefaultIcepakProject } from '../data/defaultProject';
import { generateCartesianMesh } from '../engine/mesher';
import {
  buildTrialResults,
  initSolverContext,
  stepSolverIteration,
} from '../engine/fvmSolver';
import {
  serializeIcepakProject,
  validateIcepakProject,
} from '../io/projectFile';
import {
  buildFieldDataCsv,
  buildTrialMonitorsHistoryCsv,
  buildTrialsSummaryCsv,
} from '../io/csvExporters';

describe('ANSYS Icepak Web End-to-End Verification', () => {
  it('generates all 4 Icepak mesh modes (Conformal, NonConformal, MultiLevel, CutCell) and solves with multi-residuals', () => {
    const project = createDefaultIcepakProject();
    project.meshSettings.resolution = 'Normal';

    project.meshSettings.meshMode = 'Conformal';
    const conformal = generateCartesianMesh(project, project.trials[0]);
    expect(conformal.subRegions.length).toBe(0);
    expect(conformal.quality.faceAlignment).toBe(1.0);

    project.meshSettings.meshMode = 'NonConformal';
    const nonConformal = generateCartesianMesh(project, project.trials[0]);
    expect(nonConformal.subRegions.length).toBeGreaterThanOrEqual(1);
    expect(nonConformal.totalCells).toBeLessThan(conformal.totalCells);

    project.meshSettings.meshMode = 'MultiLevel';
    const multiLevel = generateCartesianMesh(project, project.trials[0]);
    expect(multiLevel.subRegions.length).toBeGreaterThanOrEqual(1);

    project.meshSettings.meshMode = 'CutCell';
    const cutCell = generateCartesianMesh(project, project.trials[0]);
    expect(cutCell.totalCells).toBeGreaterThan(nonConformal.totalCells);

    project.meshSettings.meshMode = 'Uniform';
    const uniform = generateCartesianMesh(project, project.trials[0]);
    expect(uniform.subRegions.length).toBe(0);
    expect(uniform.totalCells).toBeGreaterThan(0);

    project.meshSettings.meshMode = 'HexCore';
    const hexCore = generateCartesianMesh(project, project.trials[0]);
    expect(hexCore.subRegions.length).toBeGreaterThanOrEqual(1);

    project.meshSettings.meshMode = 'BoundaryLayer';
    const boundaryLayer = generateCartesianMesh(project, project.trials[0]);
    expect(boundaryLayer.totalCells).toBeGreaterThanOrEqual(cutCell.totalCells);

    project.meshSettings.meshMode = 'DualAdaptive';
    const dualAdaptive = generateCartesianMesh(project, project.trials[0]);
    expect(dualAdaptive.subRegions.length).toBeGreaterThanOrEqual(1);

    // Solve 20 iterations in NonConformal mode with wall functions + S2S radiation
    project.meshSettings.meshMode = 'NonConformal';
    const ctx = initSolverContext(project, project.trials[0]);
    for (let i = 0; i < 20; i++) {
      stepSolverIteration(ctx);
    }
    const res = buildTrialResults(ctx, 'Paused', true);
    expect(res.domainMaxTempC).toBeGreaterThan(25);
    expect(res.domainMaxTempC).toBeLessThan(180);
    expect(res.history[res.history.length - 1].continuityResidual).toBeGreaterThan(0);
    expect(res.history[res.history.length - 1].velXResidual).toBeGreaterThan(0);
  });

  it('solves with all ANSYS Pressure-Velocity schemes (SIMPLE, SIMPLEC, PISO, Coupled) and Standard k-epsilon', () => {
    for (const scheme of ['SIMPLE', 'SIMPLEC', 'PISO', 'Coupled'] as const) {
      const p = createDefaultIcepakProject();
      p.solverSettings.solutionScheme = scheme;
      p.solverSettings.turbulenceModel = scheme === 'PISO' ? 'KEpsilon' : 'ZeroEquation';
      p.solverSettings.discretizationScheme =
        scheme === 'SIMPLEC' ? 'SecondOrderUpwind' : 'FirstOrderUpwind';
      p.solverSettings.maxIterations = 25;
      const ctx = initSolverContext(p, p.trials[0]);
      for (let i = 0; i < 25; i++) {
        stepSolverIteration(ctx);
      }
      const res = buildTrialResults(ctx, 'Completed', true);
      expect(res.domainMaxTempC).toBeGreaterThan(25);
      expect(res.domainMaxTempC).toBeLessThan(180);
      expect(Number.isFinite(res.energyResidual)).toBe(true);
      expect(Number.isFinite(res.flowResidual)).toBe(true);
    }
  });

  it('solves Energy equation with all 6 Temperature Linear Solvers (GaussSeidel_ACM, RedBlack_SOR, LineTDMA, BiCGSTAB, CG_PCG, GMRES)', () => {
    for (const ts of [
      'GaussSeidel_ACM',
      'RedBlack_SOR',
      'LineTDMA',
      'BiCGSTAB',
      'CG_PCG',
      'GMRES',
    ] as const) {
      const p = createDefaultIcepakProject();
      p.solverSettings.thermalSolver = ts;
      p.solverSettings.maxIterations = 25;
      const ctx = initSolverContext(p, p.trials[0]);
      for (let i = 0; i < 25; i++) {
        stepSolverIteration(ctx);
      }
      const res = buildTrialResults(ctx, 'Completed', true);
      console.log(`[ThermalSolver:${ts}]`, res.domainMaxTempC, res.energyResidual);
      expect(res.domainMaxTempC).toBeGreaterThan(25);
      expect(res.domainMaxTempC).toBeLessThan(200);
      expect(Number.isFinite(res.energyResidual)).toBe(true);
    }
  });

  it('generates object-aligned Hexa-Cartesian meshes for Coarse/Normal/Fine', () => {
    const project = createDefaultIcepakProject();
    project.meshSettings.resolution = 'Coarse';
    const coarse = generateCartesianMesh(project, project.trials[0]);

    project.meshSettings.resolution = 'Normal';
    const normal = generateCartesianMesh(project, project.trials[0]);

    project.meshSettings.resolution = 'Fine';
    const fine = generateCartesianMesh(project, project.trials[0]);

    expect(coarse.totalCells).toBeGreaterThan(100);
    expect(normal.totalCells).toBeGreaterThan(coarse.totalCells);
    expect(fine.totalCells).toBeGreaterThan(normal.totalCells);
  });

  it('supports Pause -> Save .icepak.json -> Reload -> Resume -> Export 3 CSVs', () => {
    const project = createDefaultIcepakProject();
    project.meshSettings.resolution = 'Coarse';
    project.solverSettings.maxIterations = 25;
    project.trials[0].results.maxIterations = 25;

    // 1. Run 10 iterations then Pause
    const ctx1 = initSolverContext(project, project.trials[0]);
    for (let i = 0; i < 10; i++) {
      stepSolverIteration(ctx1);
    }
    const pausedResults = buildTrialResults(ctx1, 'Paused', true);
    expect(pausedResults.currentIteration).toBe(10);
    expect(pausedResults.domainMaxTempC).toBeGreaterThan(25);
    expect(pausedResults.field?.tempC.length).toBe(ctx1.mesh.totalCells);

    // 2. Save to .icepak.json and reload
    project.trials[0].results = pausedResults;
    const jsonText = serializeIcepakProject(project);
    const reloaded = validateIcepakProject(JSON.parse(jsonText));
    expect(reloaded.trials[0].results.status).toBe('Paused');
    expect(reloaded.trials[0].results.currentIteration).toBe(10);

    // 3. Resume from checkpoint to iteration 25
    const ctx2 = initSolverContext(reloaded, reloaded.trials[0]);
    expect(ctx2.currentIteration).toBe(10);
    while (ctx2.currentIteration < 25) {
      stepSolverIteration(ctx2);
    }
    const finalResults = buildTrialResults(ctx2, 'Completed', true);
    reloaded.trials[0].results = finalResults;
    expect(finalResults.currentIteration).toBe(25);
    expect(finalResults.history.length).toBe(25);
    expect(finalResults.domainMaxTempC).toBeGreaterThan(25);

    // 4. Verify all 3 CSV exporters
    const summaryCsv = buildTrialsSummaryCsv(reloaded);
    expect(summaryCsv.split('\r\n')[0]).toContain('Trial_ID,Trial_Name,Simulation_Mode');
    expect(summaryCsv.split('\r\n').length).toBe(1 + reloaded.trials.length);

    const monitorsCsv = buildTrialMonitorsHistoryCsv(reloaded, reloaded.trials[0]);
    expect(monitorsCsv.split('\r\n')[0]).toContain('Energy_Residual,Flow_Residual');
    expect(monitorsCsv.split('\r\n').length).toBe(1 + 25);

    const planeCsv = buildFieldDataCsv(reloaded, reloaded.trials[0], 'PlaneCut', 'Z', 16);
    expect(planeCsv.split('\r\n')[0]).toContain('Cell_ID,Index_I,Index_J,Index_K');
    expect(planeCsv.split('\r\n').length).toBeGreaterThan(10);

    const full3dCsv = buildFieldDataCsv(reloaded, reloaded.trials[0], '3D');
    expect(full3dCsv.split('\r\n').length).toBe(1 + ctx2.mesh.totalCells);
  });

  it('applies Overlap / Intersection rules (UseA, UseB, Custom material & power) for block A inside block B', () => {
    const project = createDefaultIcepakProject();
    project.meshSettings.meshMode = 'Conformal';
    project.meshSettings.resolution = 'Normal';
    const baseObjA = {
      id: 'ov_block_b',
      type: 'block' as const,
      name: 'Outer_Block_B',
      visible: true,
      x: 80,
      y: 60,
      z: 20,
      dx: 60,
      dy: 60,
      dz: 30,
      materialId: 'al_6061',
      solidType: 'Solid' as const,
      powerW: 0,
    };
    const innerObjA = {
      id: 'ov_block_a',
      type: 'block' as const,
      name: 'Inner_Block_A',
      visible: true,
      x: 95,
      y: 75,
      z: 25,
      dx: 30,
      dy: 30,
      dz: 20,
      materialId: 'fr4_pure',
      solidType: 'Solid' as const,
      powerW: 5,
    };
    project.objects = [baseObjA, innerObjA];

    // 1. UseB -> overlap gets Outer_Block_B (Aluminum k=167)
    project.overlapRules = [
      { id: 'r1', objectAId: 'ov_block_a', objectBId: 'ov_block_b', mode: 'UseB' },
    ];
    const meshB = generateCartesianMesh(project, project.trials[0]);
    const idxAtCenter = (() => {
      const i = meshB.xCoords.findIndex((_, s) => s < meshB.nx && 110 >= meshB.xCoords[s] && 110 <= meshB.xCoords[s + 1]);
      const j = meshB.yCoords.findIndex((_, s) => s < meshB.ny && 90 >= meshB.yCoords[s] && 90 <= meshB.yCoords[s + 1]);
      const k = meshB.zCoords.findIndex((_, s) => s < meshB.nz && 35 >= meshB.zCoords[s] && 35 <= meshB.zCoords[s + 1]);
      return i + j * meshB.nx + k * meshB.nx * meshB.ny;
    })();
    expect(meshB.cellKx[idxAtCenter]).toBeGreaterThan(150);

    // 2. UseA -> overlap gets Inner_Block_A (FR4 k~0.35)
    project.overlapRules = [
      { id: 'r1', objectAId: 'ov_block_a', objectBId: 'ov_block_b', mode: 'UseA' },
    ];
    const meshA = generateCartesianMesh(project, project.trials[0]);
    expect(meshA.cellKx[idxAtCenter]).toBeLessThan(1.0);

    // 3. Custom -> overlap gets custom kX/kY/kZ & custom powerW
    project.overlapRules = [
      {
        id: 'r1',
        objectAId: 'ov_block_a',
        objectBId: 'ov_block_b',
        mode: 'Custom',
        custom: {
          name: 'Custom_TIM_Core',
          kX: 42,
          kY: 18,
          kZ: 9,
          density: 3200,
          cp: 750,
          powerW: 12,
        },
      },
    ];
    const meshC = generateCartesianMesh(project, project.trials[0]);
    expect(meshC.cellKx[idxAtCenter]).toBe(42);
    expect(meshC.cellKy[idxAtCenter]).toBe(18);
    expect(meshC.cellKz[idxAtCenter]).toBe(9);
    const totalOvPower = meshC.cellPowerW.reduce((a, b) => a + b, 0);
    expect(totalOvPower).toBeCloseTo(12, 1);

    const ctx = initSolverContext(project, project.trials[0]);
    stepSolverIteration(ctx);
    expect(ctx.tempC[idxAtCenter]).toBeGreaterThan(25);
  });
});
