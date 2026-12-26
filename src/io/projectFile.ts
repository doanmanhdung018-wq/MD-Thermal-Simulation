import { IcepakProject } from '../types/icepak';

export const ICEPAK_FILE_EXTENSION = '.icepak.json';

export function serializeIcepakProject(project: IcepakProject): string {
  const payload: IcepakProject = {
    ...project,
    updatedAt: new Date().toISOString(),
  };
  return JSON.stringify(payload, null, 2);
}

export function validateIcepakProject(data: unknown): IcepakProject {
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid .icepak.json file: root must be a JSON object.');
  }
  const obj = data as Partial<IcepakProject>;
  if (!obj.cabinet || typeof obj.cabinet.xMax !== 'number') {
    throw new Error('Invalid .icepak.json file: missing cabinet geometry.');
  }
  if (!Array.isArray(obj.objects)) {
    throw new Error('Invalid .icepak.json file: missing objects array.');
  }
  if (!Array.isArray(obj.monitorPoints)) {
    throw new Error('Invalid .icepak.json file: missing monitorPoints array.');
  }
  if (!obj.meshSettings || !obj.solverSettings) {
    throw new Error('Invalid .icepak.json file: missing mesh or solver settings.');
  }
  // Backward-compatible defaults for older .icepak.json files
  if (!obj.meshSettings.meshMode) {
    obj.meshSettings.meshMode = 'Conformal';
  }
  if (!Array.isArray(obj.meshSettings.regions)) {
    obj.meshSettings.regions = [];
  }
  if (typeof obj.meshSettings.maxSizeRatio !== 'number') {
    obj.meshSettings.maxSizeRatio = 1.8;
  }
  if (typeof obj.meshSettings.bufferLayers !== 'number') {
    obj.meshSettings.bufferLayers = 2;
  }
  if (typeof obj.meshSettings.autoDetectRegions !== 'boolean') {
    obj.meshSettings.autoDetectRegions = true;
  }
  if (typeof obj.solverSettings.flowConvergenceTol !== 'number') {
    obj.solverSettings.flowConvergenceTol = 1e-3;
  }
  if (typeof obj.solverSettings.turbulenceConvergenceTol !== 'number') {
    obj.solverSettings.turbulenceConvergenceTol = 1e-3;
  }
  if (typeof obj.solverSettings.relaxPressure !== 'number') {
    obj.solverSettings.relaxPressure = 0.3;
  }
  if (typeof obj.solverSettings.relaxMomentum !== 'number') {
    obj.solverSettings.relaxMomentum = 0.7;
  }
  if (typeof obj.solverSettings.relaxEnergy !== 'number') {
    obj.solverSettings.relaxEnergy = 0.9;
  }
  if (!obj.solverSettings.solutionScheme) {
    obj.solverSettings.solutionScheme = 'Sequential';
  }
  if (!obj.solverSettings.radiationModel) {
    obj.solverSettings.radiationModel = 'S2S';
  }
  if (typeof obj.solverSettings.surfaceEmissivity !== 'number') {
    obj.solverSettings.surfaceEmissivity = 0.85;
  }
  if (!obj.solverSettings.ambientFluid) {
    obj.solverSettings.ambientFluid = 'air';
  }
  if (!obj.solverSettings.convectionMode) {
    obj.solverSettings.convectionMode = 'Mixed';
  }
  if (typeof obj.solverSettings.altitudeM !== 'number') {
    obj.solverSettings.altitudeM = 0;
  }
  if (typeof obj.solverSettings.ambientPressurePa !== 'number') {
    obj.solverSettings.ambientPressurePa = 101325;
  }
  if (!obj.solverSettings.ambientWindMs) {
    obj.solverSettings.ambientWindMs = { x: 0, y: 0, z: 0 };
  }
  if (!obj.solverSettings.gravityVector) {
    obj.solverSettings.gravityVector = { x: 0, y: 0, z: -9.81 };
  }
  if (!Array.isArray(obj.overlapRules)) {
    obj.overlapRules = [];
  }
  if (!Array.isArray(obj.trials) || obj.trials.length === 0) {
    throw new Error('Invalid .icepak.json file: must contain at least one trial.');
  }
  return obj as IcepakProject;
}

export function downloadIcepakProject(project: IcepakProject): void {
  const json = serializeIcepakProject(project);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = project.projectName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  a.href = url;
  a.download = `${safeName}${ICEPAK_FILE_EXTENSION}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
