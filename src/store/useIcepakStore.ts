import { create } from 'zustand';
import {
  Axis,
  CabinetConfig,
  CartesianMesh,
  IcepakObject,
  IcepakObjectType,
  IcepakProject,
  MeshSettings,
  MonitorPoint,
  OverlapRule,
  ParametricTrial,
  SolverSettings,
  TreeSelection,
  TrialOverrides,
  TrialResults,
} from '../types/icepak';
import {
  createBlankIcepakProject,
  createDefaultIcepakProject,
  createEmptyTrialResults,
  createTrial,
} from '../data/defaultProject';
import { saveProjectToIndexedDb } from '../io/indexedDbStorage';
import { LengthUnit } from '../utils/lengthUnits';

export type UnitStage = 'Modeling' | 'Environment' | 'Meshing';
export interface StageAxisUnits {
  x: LengthUnit;
  y: LengthUnit;
  z: LengthUnit;
}

export type RibbonTab =
  | 'Modeling'
  | 'Environment'
  | 'Meshing'
  | 'Solve'
  | 'Trials'
  | 'Results'
  | 'Download';
export type BottomPanelTab = 'Monitors' | 'TrialsSummary' | 'Console';

export interface CompletionNotice {
  trialId: string;
  trialName: string;
  status: string;
  iterations: number;
  maxTempC: number;
  maxTempComponent: string;
}

export type PostColorMode =
  | 'None'
  | 'ObjectFace'
  | 'PlaneCut'
  | 'IsoSurface'
  | 'PointCloud';

export type PostFieldVariable =
  | 'Temperature'
  | 'AirSpeed'
  | 'HeatFlux'
  | 'ElectricPotential';

export type CameraViewMode = 'Iso' | '+X' | '-X' | '+Y' | '-Y' | '+Z' | '-Z';

export interface CameraViewRequest {
  mode: CameraViewMode;
  ortho: boolean;
  seq: number;
}

export type LessonMode = 'none' | 'view_result' | 'guided' | 'self_do';

export interface DownloadSettings {
  customFileName: string;
  defaultDirName: string;
  dirHandle: unknown | null;
}

export interface SyncedCameraState {
  position: [number, number, number];
  target: [number, number, number];
  seq: number;
}

export interface PostProcessingSettings {
  colorMode: PostColorMode;
  fieldVariable: PostFieldVariable;
  planeAxis: Axis;
  planePositionMm: number;
  isoThresholdC: number;
  tempRangeMode: 'Auto' | 'Custom';
  tempMinC: number;
  tempMaxC: number;
  velRangeMode: 'Auto' | 'Custom';
  velMinMs: number;
  velMaxMs: number;
  showVectors: boolean;
  showStreamlines: boolean;
  vectorScale: number;
  probeEnabled: boolean;
  probeResult: {
    x: number;
    y: number;
    z: number;
    tempC: number;
    speedMs: number;
    objectName: string;
  } | null;
}

interface IcepakState {
  project: IcepakProject;
  baselineProject: IcepakProject;
  pastProjects: IcepakProject[];
  futureProjects: IcepakProject[];
  activePresetId: string;
  lessonMode: LessonMode;
  selection: TreeSelection;
  activeRibbonTab: RibbonTab;
  bottomTab: BottomPanelTab;
  meshData: CartesianMesh | null;
  postSettings: PostProcessingSettings;
  cameraView: CameraViewRequest;
  syncedCamera: SyncedCameraState | null;
  showChartsOverlay: boolean;
  selectedChartIds: string[];
  showTrialsCompare3D: boolean;
  compareTrialIds: string[];
  downloadSettings: DownloadSettings;
  cabinetLocked: boolean;
  setCabinetLocked: (locked: boolean) => void;
  axisUnits: Record<UnitStage, StageAxisUnits>;
  setAxisUnit: (stage: UnitStage, axis: 'x' | 'y' | 'z', unit: LengthUnit) => void;
  syncStageUnits: (stage: UnitStage, unit: LengthUnit) => void;
  resetStageUnitsDefault: (stage: UnitStage) => void;
  consoleLogs: string[];
  isBatchRunning: boolean;
  completionNotice: CompletionNotice | null;

  setActiveRibbonTab: (tab: RibbonTab) => void;
  setBottomTab: (tab: BottomPanelTab) => void;
  setSelection: (sel: TreeSelection) => void;
  setMeshData: (mesh: CartesianMesh | null) => void;
  setIsBatchRunning: (running: boolean) => void;
  setCompletionNotice: (notice: CompletionNotice | null) => void;
  updatePostSettings: (patch: Partial<PostProcessingSettings>) => void;
  setCameraView: (mode: CameraViewMode, ortho?: boolean) => void;
  setSyncedCamera: (cam: SyncedCameraState | null) => void;
  setShowChartsOverlay: (show: boolean) => void;
  toggleChartId: (id: string) => void;
  setShowTrialsCompare3D: (show: boolean) => void;
  toggleCompareTrialId: (id: string) => void;
  updateDownloadSettings: (patch: Partial<DownloadSettings>) => void;
  setLessonMode: (mode: LessonMode) => void;
  appendConsoleLog: (msg: string) => void;

  setProject: (
    project: IcepakProject,
    presetId?: string,
    opts?: { lessonMode?: LessonMode; setAsBaseline?: boolean },
  ) => void;
  setActivePresetId: (presetId: string) => void;
  newBlankProject: (projectName?: string) => void;
  resetProject: () => void;
  resetToDefault: () => void;
  undo: () => void;
  redo: () => void;
  updateProjectName: (name: string) => void;
  updateCabinet: (patch: Partial<CabinetConfig>) => void;

  addObject: (type: IcepakObjectType) => void;
  duplicateObject: (id: string, dxMm: number, dyMm: number, dzMm: number, count: number) => void;
  updateObject: (id: string, patch: Partial<IcepakObject>) => void;
  deleteObject: (id: string) => void;
  toggleObjectVisibility: (id: string) => void;

  upsertOverlapRule: (rule: OverlapRule) => void;
  deleteOverlapRule: (ruleId: string) => void;

  addMonitorPoint: () => void;
  updateMonitorPoint: (id: string, patch: Partial<MonitorPoint>) => void;
  deleteMonitorPoint: (id: string) => void;

  updateMeshSettings: (patch: Partial<MeshSettings>) => void;
  updateSolverSettings: (patch: Partial<SolverSettings>) => void;

  setActiveTrial: (trialId: string) => void;
  addTrial: (name?: string, overrides?: TrialOverrides) => void;
  updateTrial: (trialId: string, patch: Partial<ParametricTrial>) => void;
  deleteTrial: (trialId: string) => void;
  updateTrialResults: (trialId: string, results: Partial<TrialResults>) => void;
  resetTrialResults: (trialId: string) => void;
}

let autosaveTimer: number | null = null;
function scheduleAutosave(project: IcepakProject) {
  if (typeof window === 'undefined') return;
  if (autosaveTimer !== null) {
    window.clearTimeout(autosaveTimer);
  }
  autosaveTimer = window.setTimeout(() => {
    void saveProjectToIndexedDb(project);
  }, 500);
}

function makeNewObject(type: IcepakObjectType, count: number): IcepakObject {
  const id = `${type}_${Date.now()}_${count}`;
  switch (type) {
    case 'pcb':
      return {
        id,
        type: 'pcb',
        name: `PCB_${count}`,
        visible: true,
        x: 30,
        y: 30,
        z: 10,
        dx: 140,
        dy: 100,
        dz: 2,
        materialId: 'fr4_cu',
        kXY: 24.5,
        kZ: 0.35,
        copperFraction: 18,
      };
    case 'block':
      return {
        id,
        type: 'block',
        name: `IC_Block_${count}`,
        visible: true,
        x: 60,
        y: 60,
        z: 12,
        dx: 24,
        dy: 24,
        dz: 4,
        materialId: 'silicon',
        solidType: 'Solid',
        powerW: 5,
      };
    case 'source':
      return {
        id,
        type: 'source',
        name: `Heat_Source_${count}`,
        visible: true,
        x: 70,
        y: 70,
        z: 16,
        dx: 20,
        dy: 20,
        dz: 1,
        powerMode: 'TotalPower',
        totalPowerW: 15,
        heatFluxWm2: 37500,
        thicknessMode: 'Volumetric',
      };
    case 'heatsink':
      return {
        id,
        type: 'heatsink',
        name: `Heatsink_${count}`,
        visible: true,
        x: 80,
        y: 50,
        z: 16,
        dx: 50,
        dy: 50,
        dz: 30,
        materialId: 'al_6061',
        baseThicknessMm: 5,
        finCount: 8,
        finHeightMm: 25,
        finThicknessMm: 2,
        flowDirection: 'X',
      };
    case 'fan':
      return {
        id,
        type: 'fan',
        name: `Fan_${count}`,
        visible: true,
        x: 0,
        y: 50,
        z: 20,
        dx: 4,
        dy: 60,
        dz: 60,
        face: 'minX',
        flowMode: 'Velocity',
        velocityMs: 2.0,
        flowCfm: 15.2,
        direction: '+X',
        ambientTempC: 25,
      };
    case 'opening':
      return {
        id,
        type: 'opening',
        name: `Opening_${count}`,
        visible: true,
        x: 238,
        y: 40,
        z: 20,
        dx: 2,
        dy: 80,
        dz: 60,
        ambientTempC: 25,
        pressurePa: 0,
      };
  }
}

const initialProject = createDefaultIcepakProject();

function pushUndo(
  s: IcepakState,
  next: IcepakProject,
  extra?: Partial<IcepakState>,
): Partial<IcepakState> {
  if (s.lessonMode === 'view_result') return {};
  scheduleAutosave(next);
  return {
    project: next,
    pastProjects: [...s.pastProjects.slice(-29), s.project],
    futureProjects: [],
    ...extra,
  };
}

export const useIcepakStore = create<IcepakState>((set) => ({
  project: initialProject,
  baselineProject: initialProject,
  pastProjects: [],
  futureProjects: [],
  activePresetId: 'default',
  lessonMode: 'none',
  selection: { kind: 'cabinet' },
  activeRibbonTab: 'Modeling',
  bottomTab: 'Monitors',
  meshData: null,
  isBatchRunning: false,
  completionNotice: null,
  syncedCamera: null,
  showChartsOverlay: false,
  selectedChartIds: ['energy_res', 'flow_res', 'max_temp', 'monitors', 'trials_compare'],
  showTrialsCompare3D: false,
  compareTrialIds: initialProject.trials.map((t) => t.id),
  downloadSettings: {
    customFileName: initialProject.projectName,
    defaultDirName: 'Downloads',
    dirHandle: null,
  },
  cabinetLocked: false,
  setCabinetLocked: (cabinetLocked) => set({ cabinetLocked }),
  axisUnits: {
    Modeling: { x: 'mm', y: 'mm', z: 'mm' },
    Environment: { x: 'mm', y: 'mm', z: 'mm' },
    Meshing: { x: 'mm', y: 'mm', z: 'mm' },
  },
  setAxisUnit: (stage, axis, unit) =>
    set((s) => ({
      axisUnits: {
        ...s.axisUnits,
        [stage]: { ...s.axisUnits[stage], [axis]: unit },
      },
    })),
  syncStageUnits: (stage, unit) =>
    set((s) => ({
      axisUnits: {
        ...s.axisUnits,
        [stage]: { x: unit, y: unit, z: unit },
      },
    })),
  resetStageUnitsDefault: (stage) =>
    set((s) => ({
      axisUnits: {
        ...s.axisUnits,
        [stage]: { x: 'mm', y: 'mm', z: 'mm' },
      },
    })),
  postSettings: {
    colorMode: 'PlaneCut',
    fieldVariable: 'Temperature',
    planeAxis: 'Z',
    planePositionMm: 18,
    isoThresholdC: 45,
    tempRangeMode: 'Auto',
    tempMinC: 20,
    tempMaxC: 85,
    velRangeMode: 'Auto',
    velMinMs: 0,
    velMaxMs: 5,
    showVectors: true,
    showStreamlines: false,
    vectorScale: 1.3,
    probeEnabled: false,
    probeResult: null,
  },
  cameraView: { mode: 'Iso', ortho: false, seq: 0 },
  consoleLogs: [
    '[Icepak Web] Initialized default model: CPU_Heatsink_Cooling_Bench',
    '[Icepak Web] Ready. Build mesh or start Parametric Trials.',
  ],

  setActiveRibbonTab: (tab) => set({ activeRibbonTab: tab }),
  setBottomTab: (tab) => set({ bottomTab: tab }),
  setSelection: (sel) => set({ selection: sel }),
  setMeshData: (meshData) => set({ meshData }),
  setIsBatchRunning: (isBatchRunning) => set({ isBatchRunning }),
  setCompletionNotice: (completionNotice) => set({ completionNotice }),
  updatePostSettings: (patch) =>
    set((s) => ({ postSettings: { ...s.postSettings, ...patch } })),
  setCameraView: (mode, ortho) =>
    set((s) => ({
      cameraView: {
        mode,
        ortho: ortho !== undefined ? ortho : mode !== 'Iso',
        seq: s.cameraView.seq + 1,
      },
    })),
  setSyncedCamera: (syncedCamera) => set({ syncedCamera }),
  setShowChartsOverlay: (showChartsOverlay) => set({ showChartsOverlay }),
  toggleChartId: (id) =>
    set((s) => ({
      selectedChartIds: s.selectedChartIds.includes(id)
        ? s.selectedChartIds.filter((c) => c !== id)
        : [...s.selectedChartIds, id],
    })),
  setShowTrialsCompare3D: (showTrialsCompare3D) => set({ showTrialsCompare3D }),
  toggleCompareTrialId: (id) =>
    set((s) => ({
      compareTrialIds: s.compareTrialIds.includes(id)
        ? s.compareTrialIds.filter((c) => c !== id)
        : [...s.compareTrialIds, id],
    })),
  updateDownloadSettings: (patch) =>
    set((s) => ({ downloadSettings: { ...s.downloadSettings, ...patch } })),
  setLessonMode: (lessonMode) => set({ lessonMode }),
  appendConsoleLog: (msg) =>
    set((s) => ({
      consoleLogs: [
        ...s.consoleLogs.slice(-149),
        `[${new Date().toLocaleTimeString()}] ${msg}`,
      ],
    })),

  setProject: (project, presetId, opts) => {
    scheduleAutosave(project);
    set((s) => {
      const activeTrial =
        project.trials.find((t) => t.id === project.activeTrialId) ??
        project.trials[0];
      const field = activeTrial?.results.field;
      const axis = s.postSettings.planeAxis;
      let nextPos =
        axis === 'X'
          ? 0.5 * (project.cabinet.xMin + project.cabinet.xMax)
          : axis === 'Y'
            ? 0.5 * (project.cabinet.yMin + project.cabinet.yMax)
            : 0.5 * (project.cabinet.zMin + project.cabinet.zMax);

      if (field && field.tempC.length > 0) {
        let maxIdx = 0;
        let maxT = -Infinity;
        for (let idx = 0; idx < field.tempC.length; idx++) {
          if (field.tempC[idx] > maxT) {
            maxT = field.tempC[idx];
            maxIdx = idx;
          }
        }
        const rem = maxIdx % (field.nx * field.ny);
        const hi = rem % field.nx;
        const hj = (rem - hi) / field.nx;
        const hk = (maxIdx - rem) / (field.nx * field.ny);
        nextPos =
          axis === 'X'
            ? 0.5 * (field.xCoords[hi] + field.xCoords[hi + 1])
            : axis === 'Y'
              ? 0.5 * (field.yCoords[hj] + field.yCoords[hj + 1])
              : 0.5 * (field.zCoords[hk] + field.zCoords[hk + 1]);
      }

      return {
        project,
        baselineProject: opts?.setAsBaseline === false ? s.baselineProject : project,
        pastProjects: [],
        futureProjects: [],
        activePresetId: presetId ?? s.activePresetId,
        lessonMode: opts?.lessonMode ?? s.lessonMode,
        cabinetLocked: false,
        selection: { kind: 'cabinet' },
        meshData: null,
        isBatchRunning: false,
        compareTrialIds: project.trials.map((t) => t.id),
        downloadSettings: {
          ...s.downloadSettings,
          customFileName: project.projectName,
        },
        postSettings: {
          ...s.postSettings,
          planePositionMm: Math.round(nextPos),
        },
      };
    });
  },
  setActivePresetId: (activePresetId) => set({ activePresetId }),

  newBlankProject: (projectName?: string) => {
    const cleanName = projectName?.trim() || 'New_Icepak_Project';
    const blank = createBlankIcepakProject(cleanName);
    scheduleAutosave(blank);
    set((s) => ({
      project: blank,
      baselineProject: blank,
      pastProjects: [],
      futureProjects: [],
      activePresetId: 'blank',
      lessonMode: 'none',
      cabinetLocked: false,
      selection: { kind: 'cabinet' },
      meshData: null,
      isBatchRunning: false,
      activeRibbonTab: 'Modeling',
      compareTrialIds: blank.trials.map((t) => t.id),
      downloadSettings: {
        ...s.downloadSettings,
        customFileName: blank.projectName,
      },
      consoleLogs: ['[Icepak Web] Đã tạo Project mới trống để tự xây dựng từ đầu.'],
    }));
  },

  resetProject: () =>
    set((s) => {
      const base = s.baselineProject ?? createDefaultIcepakProject();
      scheduleAutosave(base);
      return {
        project: base,
        pastProjects: [...s.pastProjects.slice(-29), s.project],
        futureProjects: [],
        selection: { kind: 'cabinet' },
        meshData: null,
        isBatchRunning: false,
        compareTrialIds: base.trials.map((t) => t.id),
        consoleLogs: [
          ...s.consoleLogs.slice(-149),
          `[${new Date().toLocaleTimeString()}] Đã Reset về hình gốc ban đầu của ${base.projectName}.`,
        ],
      };
    }),

  resetToDefault: () => {
    const fresh = createDefaultIcepakProject();
    scheduleAutosave(fresh);
    set((s) => ({
      project: fresh,
      baselineProject: fresh,
      pastProjects: [],
      futureProjects: [],
      activePresetId: 'default',
      lessonMode: 'none',
      selection: { kind: 'cabinet' },
      meshData: null,
      isBatchRunning: false,
      compareTrialIds: fresh.trials.map((t) => t.id),
      downloadSettings: {
        ...s.downloadSettings,
        customFileName: fresh.projectName,
      },
      consoleLogs: ['[Icepak Web] Reset to default CPU Heatsink Cooling Bench.'],
    }));
  },

  undo: () =>
    set((s) => {
      if (s.pastProjects.length === 0 || s.lessonMode === 'view_result') return s;
      const prev = s.pastProjects[s.pastProjects.length - 1];
      scheduleAutosave(prev);
      return {
        project: prev,
        pastProjects: s.pastProjects.slice(0, -1),
        futureProjects: [s.project, ...s.futureProjects.slice(0, 29)],
        meshData: null,
      };
    }),

  redo: () =>
    set((s) => {
      if (s.futureProjects.length === 0 || s.lessonMode === 'view_result') return s;
      const next = s.futureProjects[0];
      scheduleAutosave(next);
      return {
        project: next,
        pastProjects: [...s.pastProjects.slice(-29), s.project],
        futureProjects: s.futureProjects.slice(1),
        meshData: null,
      };
    }),

  updateProjectName: (projectName) =>
    set((s) => pushUndo(s, { ...s.project, projectName })),

  updateCabinet: (patch) =>
    set((s) =>
      pushUndo(
        s,
        { ...s.project, cabinet: { ...s.project.cabinet, ...patch } },
        { meshData: null },
      ),
    ),

  addObject: (type) =>
    set((s) => {
      const count = s.project.objects.filter((o) => o.type === type).length + 1;
      const obj = makeNewObject(type, count);
      return pushUndo(
        s,
        { ...s.project, objects: [...s.project.objects, obj] },
        { selection: { kind: 'object', id: obj.id }, meshData: null },
      );
    }),

  duplicateObject: (id, dxMm, dyMm, dzMm, count) =>
    set((s) => {
      const src = s.project.objects.find((o) => o.id === id);
      if (!src) return s;
      const n = Math.max(1, Math.min(20, Math.round(count)));
      const copies: IcepakObject[] = [];
      for (let i = 1; i <= n; i++) {
        copies.push({
          ...src,
          id: `${src.type}_${Date.now()}_${i}`,
          name: `${src.name}_copy${i}`,
          x: Number((src.x + dxMm * i).toFixed(2)),
          y: Number((src.y + dyMm * i).toFixed(2)),
          z: Number((src.z + dzMm * i).toFixed(2)),
        } as IcepakObject);
      }
      return pushUndo(
        s,
        { ...s.project, objects: [...s.project.objects, ...copies] },
        {
          selection: { kind: 'object', id: copies[copies.length - 1].id },
          meshData: null,
        },
      );
    }),

  updateObject: (id, patch) =>
    set((s) =>
      pushUndo(
        s,
        {
          ...s.project,
          objects: s.project.objects.map((o) =>
            o.id === id ? ({ ...o, ...patch } as IcepakObject) : o,
          ),
        },
        { meshData: null },
      ),
    ),

  deleteObject: (id) =>
    set((s) =>
      pushUndo(
        s,
        { ...s.project, objects: s.project.objects.filter((o) => o.id !== id) },
        { selection: { kind: 'cabinet' }, meshData: null },
      ),
    ),

  toggleObjectVisibility: (id) =>
    set((s) => {
      const next = {
        ...s.project,
        objects: s.project.objects.map((o) =>
          o.id === id ? { ...o, visible: !o.visible } : o,
        ),
      };
      scheduleAutosave(next);
      return { project: next };
    }),

  upsertOverlapRule: (rule) =>
    set((s) => {
      const existing = s.project.overlapRules ?? [];
      const idx = existing.findIndex((r) => r.id === rule.id);
      const nextRules =
        idx >= 0
          ? existing.map((r, i) => (i === idx ? rule : r))
          : [...existing, rule];
      return pushUndo(s, { ...s.project, overlapRules: nextRules });
    }),

  deleteOverlapRule: (ruleId) =>
    set((s) => {
      const nextRules = (s.project.overlapRules ?? []).filter(
        (r) => r.id !== ruleId,
      );
      return pushUndo(s, { ...s.project, overlapRules: nextRules });
    }),

  addMonitorPoint: () =>
    set((s) => {
      const idx = s.project.monitorPoints.length + 1;
      const mp: MonitorPoint = {
        id: `mp_${Date.now()}_${idx}`,
        name: `MP${idx}_Sensor`,
        x: Math.round((s.project.cabinet.xMin + s.project.cabinet.xMax) / 2),
        y: Math.round((s.project.cabinet.yMin + s.project.cabinet.yMax) / 2),
        z: Math.round((s.project.cabinet.zMin + s.project.cabinet.zMax) / 2),
        visible: true,
      };
      return pushUndo(
        s,
        { ...s.project, monitorPoints: [...s.project.monitorPoints, mp] },
        { selection: { kind: 'monitor', id: mp.id } },
      );
    }),

  updateMonitorPoint: (id, patch) =>
    set((s) =>
      pushUndo(s, {
        ...s.project,
        monitorPoints: s.project.monitorPoints.map((m) =>
          m.id === id ? { ...m, ...patch } : m,
        ),
      }),
    ),

  deleteMonitorPoint: (id) =>
    set((s) =>
      pushUndo(
        s,
        {
          ...s.project,
          monitorPoints: s.project.monitorPoints.filter((m) => m.id !== id),
        },
        { selection: { kind: 'cabinet' } },
      ),
    ),

  updateMeshSettings: (patch) =>
    set((s) =>
      pushUndo(s, {
        ...s.project,
        meshSettings: { ...s.project.meshSettings, ...patch },
      }),
    ),

  updateSolverSettings: (patch) =>
    set((s) =>
      pushUndo(s, {
        ...s.project,
        solverSettings: { ...s.project.solverSettings, ...patch },
      }),
    ),

  setActiveTrial: (activeTrialId) =>
    set((s) => {
      const next = { ...s.project, activeTrialId };
      scheduleAutosave(next);
      return { project: next };
    }),

  addTrial: (name, overrides) =>
    set((s) => {
      const num = s.project.trials.length + 1;
      const id = `trial_${Date.now()}_${num}`;
      const trialName =
        name ?? `Trial_${String(num).padStart(2, '0')}_Custom`;
      const newTrial = createTrial(
        id,
        trialName,
        'Custom parametric trial',
        overrides ?? {
          cpuPowerW: 45,
          fanVelocityMs: 2.5,
          heatsinkFinCount: 9,
          heatsinkMaterialId: 'al_6061',
          ambientTempC: s.project.solverSettings.ambientTempC,
        },
        s.project.solverSettings.maxIterations,
      );
      const next = {
        ...s.project,
        trials: [...s.project.trials, newTrial],
        activeTrialId: id,
      };
      scheduleAutosave(next);
      return { project: next };
    }),

  updateTrial: (trialId, patch) =>
    set((s) => {
      const next = {
        ...s.project,
        trials: s.project.trials.map((t) =>
          t.id === trialId ? { ...t, ...patch } : t,
        ),
      };
      scheduleAutosave(next);
      return { project: next };
    }),

  deleteTrial: (trialId) =>
    set((s) => {
      if (s.project.trials.length <= 1) return s;
      const remaining = s.project.trials.filter((t) => t.id !== trialId);
      const activeTrialId =
        s.project.activeTrialId === trialId
          ? remaining[0].id
          : s.project.activeTrialId;
      const next = { ...s.project, trials: remaining, activeTrialId };
      scheduleAutosave(next);
      return { project: next };
    }),

  updateTrialResults: (trialId, resultsPatch) =>
    set((s) => {
      const next = {
        ...s.project,
        trials: s.project.trials.map((t) =>
          t.id === trialId
            ? { ...t, results: { ...t.results, ...resultsPatch } }
            : t,
        ),
      };
      scheduleAutosave(next);
      return { project: next };
    }),

  resetTrialResults: (trialId) =>
    set((s) => {
      const next = {
        ...s.project,
        trials: s.project.trials.map((t) =>
          t.id === trialId
            ? {
                ...t,
                results: createEmptyTrialResults(
                  s.project.solverSettings.maxIterations,
                ),
              }
            : t,
        ),
      };
      scheduleAutosave(next);
      return { project: next };
    }),
}));
