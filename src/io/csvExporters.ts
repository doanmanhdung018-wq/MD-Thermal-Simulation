import { getMaterial } from '../data/materials';
import { applyTrialOverrides, generateCartesianMesh } from '../engine/mesher';
import { Axis, IcepakProject, ParametricTrial } from '../types/icepak';

const UTF8_BOM = '\uFEFF';

function csvCell(val: string | number | undefined | null): string {
  if (val === undefined || val === null) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([UTF8_BOM + content], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * 1. Trials Summary CSV (*_trials_summary.csv)
 */
export function buildTrialsSummaryCsv(project: IcepakProject): string {
  const mpNames = project.monitorPoints.map((m) => m.name);
  const headers = [
    'Trial_ID',
    'Trial_Name',
    'Simulation_Mode',
    'Status',
    'Completed_Iterations',
    'Simulated_Time_s',
    'Ambient_Temp_C',
    'Total_Heat_Power_W',
    'Fan_Velocity_ms',
    'Heatsink_Material',
    'Heatsink_Fin_Count',
    'Mesh_Cell_Count',
    'Domain_Min_Temp_C',
    'Domain_Max_Temp_C',
    'Max_Temp_Component',
    'Energy_Residual',
    ...mpNames.map((n) => `${n}_Temp_C`),
  ];

  const rows = project.trials.map((trial) => {
    const { objects, ambientTempC } = applyTrialOverrides(project, trial);
    let totalPowerW = 0;
    for (const o of objects) {
      if (!o.visible) continue;
      if (o.type === 'source') {
        totalPowerW +=
          o.powerMode === 'TotalPower'
            ? o.totalPowerW
            : o.heatFluxWm2 * (o.dx * 1e-3) * (o.dy * 1e-3);
      } else if (o.type === 'block') {
        totalPowerW += o.powerW;
      }
    }
    const fan = objects.find((o) => o.type === 'fan');
    const hs = objects.find((o) => o.type === 'heatsink');
    const hsMatName = hs ? getMaterial(hs.materialId).name : 'N/A';

    const r = trial.results;
    return [
      trial.id,
      trial.name,
      project.solverSettings.mode,
      r.status,
      r.currentIteration,
      r.currentTimeS.toFixed(3),
      ambientTempC.toFixed(2),
      totalPowerW.toFixed(2),
      (fan?.type === 'fan' ? fan.velocityMs : 0).toFixed(2),
      hsMatName,
      hs?.type === 'heatsink' ? hs.finCount : 0,
      r.meshCellCount ?? 0,
      r.domainMinTempC.toFixed(2),
      r.domainMaxTempC.toFixed(2),
      r.maxTempComponent,
      r.energyResidual.toExponential(3),
      ...mpNames.map((n) =>
        r.monitorValues[n] !== undefined ? r.monitorValues[n].toFixed(2) : '',
      ),
    ]
      .map(csvCell)
      .join(',');
  });

  return [headers.map(csvCell).join(','), ...rows].join('\r\n');
}

/**
 * 2. Trial Monitors & Residuals History CSV (*_trial_monitors_history.csv)
 */
export function buildTrialMonitorsHistoryCsv(
  project: IcepakProject,
  trial: ParametricTrial,
): string {
  const mpNames = project.monitorPoints.map((m) => m.name);
  const headers = [
    'Trial_ID',
    'Trial_Name',
    'Iteration',
    'Time_s',
    'Energy_Residual',
    'Flow_Residual',
    'Domain_Max_Temp_C',
    'Domain_Avg_Temp_C',
    ...mpNames.map((n) => `${n}_Temp_C`),
  ];

  const rows = trial.results.history.map((h) =>
    [
      trial.id,
      trial.name,
      h.iteration,
      h.timeS.toFixed(3),
      h.energyResidual.toExponential(3),
      h.flowResidual.toExponential(3),
      h.domainMaxTempC.toFixed(2),
      h.domainAvgTempC.toFixed(2),
      ...mpNames.map((n) =>
        h.monitorTemps[n] !== undefined ? h.monitorTemps[n].toFixed(2) : '',
      ),
    ]
      .map(csvCell)
      .join(','),
  );

  return [headers.map(csvCell).join(','), ...rows].join('\r\n');
}

/**
 * 3. Detailed 3D or Plane Cut Field Data CSV (*_field_data.csv)
 */
export function buildFieldDataCsv(
  project: IcepakProject,
  trial: ParametricTrial,
  scope: '3D' | 'PlaneCut',
  planeAxis: Axis = 'Z',
  planePositionMm = 18,
): string {
  const field = trial.results.field;
  if (!field) {
    throw new Error('No solved field data available for this trial yet.');
  }

  const mesh = generateCartesianMesh(project, trial);
  const { objects } = applyTrialOverrides(project, trial);
  const visibleObjects = objects.filter((o) => o.visible);

  const findSliceIdx = (coords: number[], val: number) => {
    for (let s = 0; s < coords.length - 1; s++) {
      if (val >= coords[s] && val <= coords[s + 1]) return s;
    }
    return 0;
  };

  const fixedI =
    scope === 'PlaneCut' && planeAxis === 'X'
      ? findSliceIdx(field.xCoords, planePositionMm)
      : -1;
  const fixedJ =
    scope === 'PlaneCut' && planeAxis === 'Y'
      ? findSliceIdx(field.yCoords, planePositionMm)
      : -1;
  const fixedK =
    scope === 'PlaneCut' && planeAxis === 'Z'
      ? findSliceIdx(field.zCoords, planePositionMm)
      : -1;

  const headers = [
    'Trial_ID',
    'Trial_Name',
    'Iteration',
    'Time_s',
    'Cell_ID',
    'Index_I',
    'Index_J',
    'Index_K',
    'X_mm',
    'Y_mm',
    'Z_mm',
    'Object_Name',
    'Object_Type',
    'Material_Name',
    'Thermal_Conductivity_WmK',
    'Cell_Power_W',
    'Temperature_C',
    'Air_Vel_X_ms',
    'Air_Vel_Y_ms',
    'Air_Vel_Z_ms',
    'Air_Speed_ms',
    'Heat_Flux_Wm2',
  ];

  const lines: string[] = [headers.map(csvCell).join(',')];

  const kStart = fixedK >= 0 ? fixedK : 0;
  const kEnd = fixedK >= 0 ? fixedK + 1 : field.nz;
  const jStart = fixedJ >= 0 ? fixedJ : 0;
  const jEnd = fixedJ >= 0 ? fixedJ + 1 : field.ny;
  const iStart = fixedI >= 0 ? fixedI : 0;
  const iEnd = fixedI >= 0 ? fixedI + 1 : field.nx;

  for (let k = kStart; k < kEnd; k++) {
    const cz = 0.5 * (field.zCoords[k] + field.zCoords[k + 1]);
    for (let j = jStart; j < jEnd; j++) {
      const cy = 0.5 * (field.yCoords[j] + field.yCoords[j + 1]);
      for (let i = iStart; i < iEnd; i++) {
        const cx = 0.5 * (field.xCoords[i] + field.xCoords[i + 1]);
        const idx = i + j * field.nx + k * field.nx * field.ny;

        const oi = mesh.cellObjectIndex[idx] ?? -1;
        const obj = oi >= 0 ? visibleObjects[oi] : undefined;
        const mat = getMaterial(mesh.cellMaterialId[idx] ?? 'air');

        const vx = field.velX[idx] ?? 0;
        const vy = field.velY[idx] ?? 0;
        const vz = field.velZ[idx] ?? 0;
        const speed = Math.hypot(vx, vy, vz);

        lines.push(
          [
            trial.id,
            trial.name,
            trial.results.currentIteration,
            trial.results.currentTimeS.toFixed(3),
            idx,
            i,
            j,
            k,
            cx.toFixed(2),
            cy.toFixed(2),
            cz.toFixed(2),
            obj ? obj.name : 'Air_Domain',
            obj ? obj.type : 'fluid',
            mat.name,
            (mesh.cellKx[idx] ?? mat.kX).toFixed(3),
            (mesh.cellPowerW[idx] ?? 0).toFixed(4),
            (field.tempC[idx] ?? 25).toFixed(3),
            vx.toFixed(3),
            vy.toFixed(3),
            vz.toFixed(3),
            speed.toFixed(3),
            (field.heatFluxWm2[idx] ?? 0).toFixed(2),
          ]
            .map(csvCell)
            .join(','),
        );
      }
    }
  }

  return lines.join('\r\n');
}

export function exportTrialsSummaryCsv(project: IcepakProject): void {
  const safe = project.projectName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  downloadCsv(`${safe}_trials_summary.csv`, buildTrialsSummaryCsv(project));
}

export function exportTrialMonitorsCsv(
  project: IcepakProject,
  trial: ParametricTrial,
): void {
  const safe = trial.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
  downloadCsv(
    `${safe}_trial_monitors_history.csv`,
    buildTrialMonitorsHistoryCsv(project, trial),
  );
}

export function exportFieldDataCsv(
  project: IcepakProject,
  trial: ParametricTrial,
  scope: '3D' | 'PlaneCut',
  planeAxis: Axis,
  planePositionMm: number,
): void {
  const safe = trial.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
  downloadCsv(
    `${safe}_${scope.toLowerCase()}_field_data.csv`,
    buildFieldDataCsv(project, trial, scope, planeAxis, planePositionMm),
  );
}
