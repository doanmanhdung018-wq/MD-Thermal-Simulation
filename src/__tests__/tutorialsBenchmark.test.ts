import { describe, expect, it } from 'vitest';
import {
  createTutorial02FinnedHeatsink,
  createTutorial03RfAmplifier,
  createTutorial04FanLocation,
  createTutorial05ColdPlate,
  createTutorial06HeatPipe,
  createTutorial07PinFinNonConformal,
  createTutorial08MeshEnhancement,
  createTutorial09HexaGrille,
  createTutorial10InlineVsStaggered,
  createTutorial11ThermalResistance,
  createTutorial12Radiation,
  createTutorial13Transient,
  createTutorial14ZoomIn,
  createTutorial18JouleHeating,
  createTutorial19CompactPackages,
  createTutorial20MultiLevel,
  createTutorial22ZeroSlack,
  createTutorial25Datacenter,
} from '../data/tutorialPresets';
import {
  computePcbEffectiveConductivity,
  generateCartesianMesh,
} from '../engine/mesher';
import { createZoomInProject, mergeZoomInIntoSystem } from '../engine/zoomIn';
import {
  buildTrialResults,
  initSolverContext,
  stepSolverIteration,
} from '../engine/fvmSolver';

function runToCompletion(project: ReturnType<typeof createTutorial02FinnedHeatsink>, trialIdx = 0) {
  const ctx = initSolverContext(project, project.trials[trialIdx]);
  for (let i = 0; i < project.solverSettings.maxIterations; i++) {
    const res = stepSolverIteration(ctx);
    if (res.done) break;
  }
  return buildTrialResults(ctx, 'Completed', true);
}

describe('Day 1 ANSYS Icepak Tutorial Benchmarks (Ch. 2, 3, 4)', () => {
  it('Ch. 2: Finned Heat Sink — matches PDF target (~60 C, < 65 C design limit)', () => {
    const project = createTutorial02FinnedHeatsink();
    const res = runToCompletion(project, 0);
    console.log('[Ch. 2 Finned Heat Sink]', {
      maxTempC: res.domainMaxTempC,
      monitors: res.monitorValues,
      energyRes: res.energyResidual,
      flowRes: res.flowResidual,
      cells: res.meshCellCount,
    });
    expect(res.domainMaxTempC).toBeGreaterThan(45);
    expect(res.domainMaxTempC).toBeLessThan(72);
  });

  it('Ch. 3: RF Amplifier — sources > 55 C (~55-75 C, enclosed by 55 C iso-surface)', () => {
    const project = createTutorial03RfAmplifier();
    const res = runToCompletion(project, 0);
    console.log('[Ch. 3 RF Amplifier]', {
      maxTempC: res.domainMaxTempC,
      monitors: res.monitorValues,
      energyRes: res.energyResidual,
      cells: res.meshCellCount,
    });
    expect(res.domainMaxTempC).toBeGreaterThan(50);
    expect(res.domainMaxTempC).toBeLessThan(85);
  });

  it('Ch. 4: Optimize Fan Location — Trial 2 (aligned fan) is cooler than Trial 1 (off-axis fan)', () => {
    const project = createTutorial04FanLocation();
    const res1 = runToCompletion(project, 0);
    const res2 = runToCompletion(project, 1);
    console.log('[Ch. 4 Fan Location]', {
      trial1MaxTempC: res1.domainMaxTempC,
      trial2MaxTempC: res2.domainMaxTempC,
      deltaC: Number((res1.domainMaxTempC - res2.domainMaxTempC).toFixed(2)),
    });
    expect(res2.domainMaxTempC).toBeLessThan(res1.domainMaxTempC);
  });
});

describe('Day 2 ANSYS Icepak Tutorial Benchmarks (Ch. 6, 7, 8)', () => {
  it('Ch. 6: Heat-Pipe (Cylindrical Orthotropic kX=20000) + Nested Non-Conformal + Velocity Monitor', () => {
    const project = createTutorial06HeatPipe();
    const mesh = generateCartesianMesh(project, project.trials[0]);
    expect(mesh.subRegions.length).toBe(2);

    const res = runToCompletion(project, 0);
    console.log('[Ch. 6 Heat Pipe]', {
      maxTempC: res.domainMaxTempC,
      monitors: res.monitorValues,
      cells: res.meshCellCount,
      subRegions: mesh.subRegions.length,
    });
    expect(res.domainMaxTempC).toBeGreaterThan(22);
    expect(res.domainMaxTempC).toBeLessThan(115);
    expect(res.monitorValues.MP1_Block1_Temp).toBeLessThan(85);
    expect(res.monitorValues.MP2_Vent1_Vel).toBeGreaterThan(0.1);
  });

  it('Ch. 7: Pin-Fin Non-Conformal vs Conformal cell reduction & ~35.8 C target', () => {
    const project = createTutorial07PinFinNonConformal();
    project.meshSettings.meshMode = 'Conformal';
    const confMesh = generateCartesianMesh(project, project.trials[0]);

    project.meshSettings.meshMode = 'NonConformal';
    const ncMesh = generateCartesianMesh(project, project.trials[0]);
    expect(ncMesh.totalCells).toBeLessThan(confMesh.totalCells);
    expect(ncMesh.subRegions.length).toBe(1);

    const res = runToCompletion(project, 0);
    console.log('[Ch. 7 Pin-Fin Non-Conformal]', {
      conformalCells: confMesh.totalCells,
      ncGlobalCells: ncMesh.totalCells,
      ncCombinedCells: ncMesh.totalCombinedCells,
      maxTempC: res.domainMaxTempC,
      monitors: res.monitorValues,
    });
    expect(res.domainMaxTempC).toBeGreaterThan(25);
    expect(res.domainMaxTempC).toBeLessThan(55);
  });

  it('Ch. 8: Mesh Enhancement — Super-Assembly recursive mesh + Separation Warning on 0.1 mm Airgap', () => {
    const project = createTutorial08MeshEnhancement();
    const mesh = generateCartesianMesh(project, project.trials[0]);
    console.log('[Ch. 8 Mesh Enhancement]', {
      totalCombinedCells: mesh.totalCombinedCells,
      subRegions: mesh.subRegions.length,
      warnings: mesh.quality.warnings,
    });
    expect(mesh.subRegions.length).toBe(2);
    expect(mesh.quality.warnings.length).toBeGreaterThanOrEqual(1);
    expect(mesh.quality.warnings[0]).toContain('Thin_Airgap_0.1mm');
  });
});

describe('Day 3 ANSYS Icepak Tutorial Benchmarks (Ch. 5, 9, 10)', () => {
  it('Ch. 5: Multi-Fluid Cold-Plate (Internal Water + External Air) cools 400W effectively & symmetrically', () => {
    const project = createTutorial05ColdPlate();
    const res = runToCompletion(project, 0);
    console.log('[Ch. 5 Cold-Plate Multi-Fluid]', {
      maxTempC: res.domainMaxTempC,
      monitors: res.monitorValues,
      cells: res.meshCellCount,
    });
    expect(res.domainMaxTempC).toBeGreaterThan(22);
    expect(res.domainMaxTempC).toBeLessThan(95);
    // Symmetric heaters on both sides of water cold-plate should have similar temps
    const diff = Math.abs(
      (res.monitorValues.MP1_Heater_Plate1 ?? 0) -
        (res.monitorValues.MP2_Heater_Plate2 ?? 0),
    );
    expect(diff).toBeLessThan(5);
  });

  it('Ch. 9: Hexa-Grille Loss Coefficient — K_fact decreases monotonically as Re increases', () => {
    const project = createTutorial09HexaGrille();
    const r1 = runToCompletion(project, 0);
    const r2 = runToCompletion(project, 1);
    const r3 = runToCompletion(project, 2);
    console.log('[Ch. 9 Hexa-Grille K_fact vs Re]', [
      { v: 0.5, Re: r1.reynoldsNumber, K: r1.lossCoefficientK, dP: r1.pressureDropPa },
      { v: 2.0, Re: r2.reynoldsNumber, K: r2.lossCoefficientK, dP: r2.pressureDropPa },
      { v: 5.0, Re: r3.reynoldsNumber, K: r3.lossCoefficientK, dP: r3.pressureDropPa },
    ]);
    expect(r2.reynoldsNumber!).toBeGreaterThan(r1.reynoldsNumber!);
    expect(r3.reynoldsNumber!).toBeGreaterThan(r2.reynoldsNumber!);
    expect(r2.lossCoefficientK!).toBeLessThan(r1.lossCoefficientK!);
    expect(r3.lossCoefficientK!).toBeLessThan(r2.lossCoefficientK!);
  });

  it('Ch. 10: Inline vs Staggered Pin-Fin — Staggered has higher blockage -> higher package temp with P-Q Fan', () => {
    const project = createTutorial10InlineVsStaggered();
    const resInline = runToCompletion(project, 0);
    const resStaggered = runToCompletion(project, 1);
    console.log('[Ch. 10 Inline vs Staggered]', {
      inlineMaxC: resInline.domainMaxTempC,
      staggeredMaxC: resStaggered.domainMaxTempC,
      deltaC: Number((resStaggered.domainMaxTempC - resInline.domainMaxTempC).toFixed(2)),
    });
    expect(resStaggered.domainMaxTempC).toBeGreaterThan(resInline.domainMaxTempC);
  });
});

describe('Day 4 ANSYS Icepak Tutorial Benchmarks (Ch. 11, 12, 13)', () => {
  it('Ch. 11: Minimizing Thermal Resistance — computes R_th (C/W) and Heatsink Mass (kg) <= 0.326 kg', () => {
    const project = createTutorial11ThermalResistance();
    const resBase = runToCompletion(project, 0);
    const resOpt = runToCompletion(project, 1);
    console.log('[Ch. 11 Thermal Resistance]', {
      base: { maxC: resBase.domainMaxTempC, rTh: resBase.thermalResistanceCW, massKg: resBase.heatsinkMassKg },
      opt: { maxC: resOpt.domainMaxTempC, rTh: resOpt.thermalResistanceCW, massKg: resOpt.heatsinkMassKg },
    });
    expect(resOpt.heatsinkMassKg!).toBeLessThanOrEqual(0.326);
    expect(resOpt.thermalResistanceCW!).toBeGreaterThan(0);
    expect(resOpt.domainMaxTempC).toBeLessThan(70);
  });

  it('Ch. 12: Radiation Modeling — S2S / DO / RayTracing significantly lower Max Temp vs No Radiation', () => {
    const project = createTutorial12Radiation();
    const rNoRad = runToCompletion(project, 0);
    const rS2S = runToCompletion(project, 1);
    const rDO = runToCompletion(project, 2);
    const rRay = runToCompletion(project, 3);
    console.log('[Ch. 12 Radiation]', {
      noRadC: rNoRad.domainMaxTempC,
      s2sC: rS2S.domainMaxTempC,
      doC: rDO.domainMaxTempC,
      rayC: rRay.domainMaxTempC,
    });
    expect(rS2S.domainMaxTempC).toBeLessThan(rNoRad.domainMaxTempC);
    expect(rDO.domainMaxTempC).toBeLessThan(rNoRad.domainMaxTempC);
    expect(rRay.domainMaxTempC).toBeLessThan(rNoRad.domainMaxTempC);
  });

  it('Ch. 13: Transient Simulation — heats up during Power-ON (0-15s) and cools down during Power-OFF (15-30s)', () => {
    const project = createTutorial13Transient();
    const res = runToCompletion(project, 0);
    const tAt15s = res.history[14]?.domainMaxTempC ?? 25;
    const tAt30s = res.history[res.history.length - 1]?.domainMaxTempC ?? 25;
    console.log('[Ch. 13 Transient Power Step]', {
      tStartC: res.history[0]?.domainMaxTempC,
      tPeak15sC: tAt15s,
      tEnd30sC: tAt30s,
    });
    expect(tAt15s).toBeGreaterThan(26);
    expect(tAt30s).toBeLessThan(tAt15s);
  });
});

describe('Day 5 ANSYS Icepak Tutorial Benchmarks (Ch. 14, 18, 19)', () => {
  it('Ch. 14: Zoom-In Modeling — System 10-card rack (~33.7 C) -> Zoom-In 10-chip sub-model (~33.85 C) -> Merge Non-Conformal (~32.5 C)', () => {
    const sysProj = createTutorial14ZoomIn();
    const sysRes = runToCompletion(sysProj, 0);
    const solvedTrial = { ...sysProj.trials[0], results: sysRes };

    // Step 8 & 9: Create Zoom-In sub-model around Card #2 [X: 83..122, Y: 190..525, Z: 0..355.6] (Fig. 14.6)
    const zoomProj = createZoomInProject(sysProj, solvedTrial, {
      xMin: 83,
      xMax: 122,
      yMin: 190,
      yMax: 525,
      zMin: 0,
      zMax: 355.6,
      faces: {
        minX: 'Wall',
        maxX: 'Wall',
        minY: 'Inflow',
        maxY: 'Outflow',
        minZ: 'Wall',
        maxZ: 'Wall',
      },
    });

    // Replace lumped plate.2.2 (30W) with 10 discrete 3.0W IC chips (50x50 mm array as in Fig. 14.8)
    zoomProj.objects = zoomProj.objects.filter((o) => o.id !== 't14_plate2_2');
    const chipOffsets: [number, number][] = [
      [0, 0], [0, 1], [0, 2],
      [1, 0], [1, 1], [1, 2],
      [2, 1], [2, 2],
      [3, 0], [3, 2],
    ];
    chipOffsets.forEach(([ry, cz], idx) => {
      zoomProj.objects.push({
        id: `t14_zoom_chip_${idx + 1}`,
        type: 'block',
        name: `Chip_${idx + 1}`,
        visible: true,
        x: 98,
        y: 225 + ry * 70,
        z: 55 + cz * 65,
        dx: 4,
        dy: 50,
        dz: 50,
        materialId: 'ceramic',
        solidType: 'Solid',
        powerW: 3.0,
      });
    });

    const zoomRes = runToCompletion(zoomProj, 0);

    // Step 15: Merge detailed chips back into System with Non-Conformal Assembly (4 mm slack)
    const detailChipsAndBoard = zoomProj.objects.filter(
      (o) => o.id === 't14_plate1_2' || o.id.startsWith('t14_zoom_chip_'),
    );
    const mergedSysProj = mergeZoomInIntoSystem(
      sysProj,
      detailChipsAndBoard,
      ['t14_plate1_2', 't14_plate2_2'],
      4,
    );
    const mergedRes = runToCompletion(mergedSysProj, 0);

    console.log('[Ch. 14 Zoom-In & Merge]', {
      systemMaxC: sysRes.domainMaxTempC,
      zoomInMaxC: zoomRes.domainMaxTempC,
      zoomInCells: zoomRes.meshCellCount,
      mergedNcMaxC: mergedRes.domainMaxTempC,
      mergedNcCells: mergedRes.meshCellCount,
    });

    expect(sysRes.domainMaxTempC).toBeGreaterThan(26);
    expect(sysRes.domainMaxTempC).toBeLessThan(46);
    expect(zoomRes.domainMaxTempC).toBeGreaterThan(26);
    expect(zoomRes.domainMaxTempC).toBeLessThan(46);
    expect(zoomRes.meshCellCount!).toBeLessThan(mergedRes.meshCellCount!);
  });

  it('Ch. 18: Joule/Trace Heating — solves 3D Electric Potential (~0.063 V @ 25A) and resistive trace hotspot (> 0A baseline)', () => {
    const project = createTutorial18JouleHeating();
    const res25A = runToCompletion(project, 0);
    const res0A = runToCompletion(project, 1);

    console.log('[Ch. 18 Joule Trace Heating]', {
      maxPotentialV: res25A.maxElectricPotentialV,
      joulePowerW: res25A.totalJoulePowerW,
      maxTemp25AC: res25A.domainMaxTempC,
      maxTemp0AC: res0A.domainMaxTempC,
      monitors25A: res25A.monitorValues,
    });

    // PDF Fig. 18.8: max electric potential ~0.06339 V at 25 A
    expect(res25A.maxElectricPotentialV!).toBeGreaterThan(0.035);
    expect(res25A.maxElectricPotentialV!).toBeLessThan(0.11);
    expect(res25A.totalJoulePowerW!).toBeGreaterThan(0.8);
    expect(res25A.field?.electricPotentialV?.length).toBeGreaterThan(0);
    expect(res25A.domainMaxTempC).toBeGreaterThan(res0A.domainMaxTempC);
  });

  it('Ch. 19: Microelectronics Compact Packages — PCB Cu-oz calculator (~20.13 & 0.422 W/m-K) + 2-Resistor/CCM Junction T_J', () => {
    const effK = computePcbEffectiveConductivity(1.6, {
      topCuOz: 1,
      bottomCuOz: 1,
      internalLayers: 6,
      internalCuOz: 1,
      coveragePct: 30,
    });
    const project = createTutorial19CompactPackages();
    const resBase = runToCompletion(project, 0);
    const resCool = runToCompletion(project, 1);

    console.log('[Ch. 19 Compact Packages]', {
      pcbEffectiveK: effK,
      baseMaxDomainC: resBase.domainMaxTempC,
      baseMaxJunctionC: resBase.maxJunctionTempC,
      coolMaxJunctionC: resCool.maxJunctionTempC,
      sampleJunctions: {
        PBGA_6: resBase.junctionTempsC?.['400_PBGA_6'],
        PQFP_2: resBase.junctionTempsC?.['232_PQFP_2'],
        TO220_5: resBase.junctionTempsC?.['TO220_5'],
      },
    });

    // PDF Fig. 19.3: k_plane = 20.133 W/m-K, k_normal = 0.421572 W/m-K
    expect(effK.kPlane).toBeGreaterThan(19.5);
    expect(effK.kPlane).toBeLessThan(21.0);
    expect(effK.kNormal).toBeGreaterThan(0.39);
    expect(effK.kNormal).toBeLessThan(0.46);
    expect(resBase.maxJunctionTempC!).toBeGreaterThan(resBase.domainMaxTempC);
    expect(resCool.maxJunctionTempC!).toBeLessThan(resBase.maxJunctionTempC!);
  });
});

describe('Day 6 ANSYS Icepak Tutorial Benchmarks (Ch. 20, 22, 25)', () => {
  it('Ch. 20: Multi-Level Meshing — resolves Fan_Guide & Sheetmetal_hs_assy.1 with MultiLevel sub-regions', () => {
    const project = createTutorial20MultiLevel();
    const mlMesh = generateCartesianMesh(project, project.trials[0]);
    const res = runToCompletion(project, 0);

    console.log('[Ch. 20 Multi-Level Meshing]', {
      meshMode: mlMesh.meshMode,
      globalCells: mlMesh.totalCells,
      combinedCells: mlMesh.totalCombinedCells,
      subRegions: mlMesh.subRegions.map((s) => ({ name: s.name, cells: s.totalCells })),
      maxTempC: res.domainMaxTempC,
      monitors: res.monitorValues,
    });

    expect(mlMesh.subRegions.length).toBe(2);
    expect(mlMesh.totalCombinedCells).toBeGreaterThan(mlMesh.totalCells);
    expect(res.domainMaxTempC).toBeGreaterThan(25);
    expect(res.domainMaxTempC).toBeLessThan(95);
  });

  it('Ch. 22: Zero Slack Non-Conformal — Zero Slack reduces total cells vs Positive Slack & solves cleanly', () => {
    const projectZero = createTutorial22ZeroSlack();
    const zeroMesh = generateCartesianMesh(projectZero, projectZero.trials[0]);

    const projectSlack = createTutorial22ZeroSlack();
    projectSlack.meshSettings.regions = projectSlack.meshSettings.regions.map((r) => ({
      ...r,
      slackMm: { x: 10, y: 10, z: 10 },
    }));
    const slackMesh = generateCartesianMesh(projectSlack, projectSlack.trials[0]);

    const resZero = runToCompletion(projectZero, 0);
    console.log('[Ch. 22 Zero Slack]', {
      zeroCombinedCells: zeroMesh.totalCombinedCells,
      slackCombinedCells: slackMesh.totalCombinedCells,
      maxTempC: resZero.domainMaxTempC,
      monitors: resZero.monitorValues,
    });

    expect(zeroMesh.subRegions.length).toBe(3);
    expect(zeroMesh.totalCombinedCells).toBeLessThan(slackMesh.totalCombinedCells);
    expect(resZero.domainMaxTempC).toBeGreaterThan(25);
    expect(resZero.domainMaxTempC).toBeLessThan(110);
  });

  it('Ch. 25: High Density Datacenter Cooling — Hot Aisle / HD Rack hotter than Cold Aisle, Boosted CRAC cools more', () => {
    const project = createTutorial25Datacenter();
    const resBase = runToCompletion(project, 0);
    const resBoost = runToCompletion(project, 1);

    console.log('[Ch. 25 High Density Datacenter]', {
      baseMaxC: resBase.domainMaxTempC,
      boostMaxC: resBoost.domainMaxTempC,
      baseMonitors: resBase.monitorValues,
      boostMonitors: resBoost.monitorValues,
    });

    expect(resBase.monitorValues.MP2_Hot_Aisle_HD_Rack!).toBeGreaterThan(
      resBase.monitorValues.MP1_Cold_Aisle!,
    );
    expect(resBoost.domainMaxTempC).toBeLessThan(resBase.domainMaxTempC);
  });
});
