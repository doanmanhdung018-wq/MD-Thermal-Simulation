export type AxisDirection = '+X' | '-X' | '+Y' | '-Y' | '+Z' | '-Z';
export type Axis = 'X' | 'Y' | 'Z';

export type BoundaryConditionType = 'Opening' | 'Wall' | 'Insulated' | 'Symmetry';

export interface CabinetFaceConfig {
  type: BoundaryConditionType;
  ambientTempC: number;
  wallTempC: number;
  heatTransferCoeff: number; // W/m^2-K
}

export interface CabinetConfig {
  name: string;
  xMin: number; // mm
  xMax: number; // mm
  yMin: number; // mm
  yMax: number; // mm
  zMin: number; // mm
  zMax: number; // mm
  boundaries: {
    minX: CabinetFaceConfig;
    maxX: CabinetFaceConfig;
    minY: CabinetFaceConfig;
    maxY: CabinetFaceConfig;
    minZ: CabinetFaceConfig;
    maxZ: CabinetFaceConfig;
  };
}

export type MaterialCategory =
  | 'Fluid'
  | 'Metal'
  | 'Semiconductor'
  | 'PCB'
  | 'Ceramic'
  | 'Polymer';

export interface MaterialDef {
  id: string;
  name: string;
  category: MaterialCategory;
  kX: number; // W/m-K
  kY: number; // W/m-K
  kZ: number; // W/m-K
  density: number; // kg/m^3
  cp: number; // J/kg-K
  viscosity?: number; // kg/m-s (for fluids)
  color: string;
}

export interface BaseObject {
  id: string;
  name: string;
  visible: boolean;
  customColor?: string; // User-chosen display color (hex)
  customMaterialName?: string; // Optional user-renamed material label
  x: number; // min X in mm
  y: number; // min Y in mm
  z: number; // min Z in mm
  dx: number; // size X in mm
  dy: number; // size Y in mm
  dz: number; // size Z in mm
}

export interface PcbTraceLayerConfig {
  topCuOz: number; // oz/ft^2 (1 oz = 0.035 mm Cu)
  bottomCuOz: number;
  internalLayers: number;
  internalCuOz: number;
  coveragePct: number; // % copper coverage (e.g. 30%)
}

export interface PCBObject extends BaseObject {
  type: 'pcb';
  materialId: string;
  kXY: number; // in-plane thermal conductivity W/m-K
  kZ: number; // through-plane thermal conductivity W/m-K
  copperFraction: number; // %
  /** Optional multi-layer Cu-oz trace parameters (Ch. 19 Fig. 19.3) */
  traceLayers?: PcbTraceLayerConfig;
}

export type CompactNetworkModel = 'None' | 'TwoResistor' | 'CCM';

export interface JouleHeatingConfig {
  enabled: boolean;
  /** Injected electrical current in Amps (Ch. 18: 25 A) */
  currentAmps: number;
  /** Reference ground / exit terminal voltage in Volts (default 0 V) */
  exitVoltageV: number;
  /** Electrical resistivity at 20°C in Ohm-m (Copper = 1.724e-8) */
  resistivityOhmM: number;
  /** Temperature coefficient of resistivity (1/K, Copper = 0.00393) */
  tempCoeffPerK?: number;
  /** Primary current flow axis ('X' | 'Y' | 'Z') */
  currentAxis?: Axis;
}

export interface BlockObject extends BaseObject {
  type: 'block';
  materialId: string;
  solidType: 'Solid' | 'Hollow' | 'Fluid';
  /** Fluid medium when solidType === 'Fluid' (Multi-Fluid Cold-Plate — Ch. 5) */
  fluidId?: AmbientFluidId;
  /** Optional prescribed internal circulation velocity (m/s) for Fluid blocks */
  fluidVelMs?: { x: number; y: number; z: number };
  powerW: number;
  /** Microelectronics Compact Package Model (Ch. 19: TwoResistor or CCM) */
  networkModel?: CompactNetworkModel;
  /** Compact/Network model junction-to-case resistance Theta_jc (K/W) */
  rJcKW?: number;
  /** Compact/Network model junction-to-board resistance Theta_jb (K/W) */
  rJbKW?: number;
  /** Reference board-facing side for 2-Resistor Network (Ch. 19) */
  boardSide?: AxisDirection;
  /** Resistive / Joule Trace Heating settings (Ch. 18) */
  jouleHeating?: JouleHeatingConfig;
  /** Prism (default) or Cylinder (for Heat Pipes — Ch. 6) */
  shape?: 'Prism' | 'Cylinder';
  cylinderAxis?: Axis;
  /** Optional orthotropic thermal conductivity override (W/m-K) for Heat Pipes */
  orthotropicK?: { kx: number; ky: number; kz: number };
  /** Optional meshing priority override (Ch. 8) */
  priority?: number;
}

export interface TransientPowerProfile {
  type: 'Constant' | 'Pulse' | 'Step';
  /** Period in seconds (for Pulse) or switch-off time in seconds (for Step) */
  periodS: number;
  /** Duty cycle 0..1 (for Pulse) */
  dutyCycle: number;
  /** Power during OFF phase (W) */
  offPowerW: number;
}

export interface SourceObject extends BaseObject {
  type: 'source';
  powerMode: 'TotalPower' | 'HeatFlux';
  totalPowerW: number;
  heatFluxWm2: number;
  thicknessMode: 'Planar' | 'Volumetric';
  transientProfile?: TransientPowerProfile;
}

export interface HeatsinkObject extends BaseObject {
  type: 'heatsink';
  materialId: string;
  baseThicknessMm: number;
  finType?: 'Extruded' | 'PinFin' | 'StaggeredPinFin';
  finCount: number;
  /** Second-axis pin count when finType is PinFin / StaggeredPinFin (Ch. 7 & Ch. 10) */
  finCount2?: number;
  finHeightMm: number;
  finThicknessMm: number;
  flowDirection: Axis;
}

export interface FanCurvePoint {
  flowCfm: number; // Volume flow rate (CFM)
  pressurePa: number; // Static pressure (Pa)
}

export interface FanObject extends BaseObject {
  type: 'fan';
  face: 'minX' | 'maxX' | 'minY' | 'maxY' | 'minZ' | 'maxZ' | 'Internal';
  flowMode: 'Velocity' | 'CFM' | 'NonLinearCurve';
  velocityMs: number;
  flowCfm: number;
  /** P-Q characteristic curve for NonLinearCurve mode */
  pqCurve?: FanCurvePoint[];
  direction: AxisDirection;
  ambientTempC: number;
}

export interface OpeningObject extends BaseObject {
  type: 'opening';
  ambientTempC: number;
  pressurePa: number;
  /** Grille free-area ratio (0.1..1.0; 1.0 = free opening, 0.5 = 50% grille) */
  freeAreaRatio?: number;
}

export type IcepakObject =
  | PCBObject
  | BlockObject
  | SourceObject
  | HeatsinkObject
  | FanObject
  | OpeningObject;

export type IcepakObjectType = IcepakObject['type'];

export interface MonitorPoint {
  id: string;
  name: string;
  x: number; // mm
  y: number; // mm
  z: number; // mm
  visible: boolean;
  variable?: 'Temperature' | 'Velocity';
}

export type MeshResolution = 'Coarse' | 'Normal' | 'Fine' | 'Custom';
export type MeshMode =
  | 'Uniform'
  | 'Conformal'
  | 'NonConformal'
  | 'MultiLevel'
  | 'CutCell'
  | 'HexCore'
  | 'BoundaryLayer'
  | 'DualAdaptive';

export interface MeshRegionConfig {
  id: string;
  name: string;
  enabled: boolean;
  objectIds: string[];
  /** Optional parent assembly ID for Nested Non-Conformal Meshing (Ch. 6 & Ch. 8) */
  parentRegionId?: string;
  slackMm: { x: number; y: number; z: number };
  /** Optional asymmetric +side slack (e.g., wake downstream slack in Ch. 7) */
  slackMaxMm?: { x: number; y: number; z: number };
  maxCellSizeMm: number;
  multiLevel: number; // 1..4
}

export interface MeshSettings {
  meshMode: MeshMode;
  resolution: MeshResolution;
  objectAligned: boolean;
  maxCellSizeMm: number;
  minCellSizeMm: number;
  maxSizeRatio: number; // geometric grading ratio e.g. 1.5 - 2.0
  bufferLayers: number; // transition layers for Multi-Level / Non-Conformal
  autoDetectRegions: boolean;
  showMesh: boolean;
  regions: MeshRegionConfig[];
}

export interface MeshQualityMetrics {
  maxAspectRatio: number;
  minCellSizeMm: number;
  maxCellSizeMm: number;
  faceAlignment: number; // 0..1 (1 = perfect orthogonal)
  warnings: string[]; // Separation / thin-feature warnings (Ch. 8)
}

export interface SubRegionMesh {
  regionId: string;
  name: string;
  bounds: {
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
    zMin: number;
    zMax: number;
  };
  xCoords: number[];
  yCoords: number[];
  zCoords: number[];
  nx: number;
  ny: number;
  nz: number;
  totalCells: number;
  cellObjectIndex: number[];
  cellMaterialId: string[];
  cellPowerW: number[];
  cellKx: number[];
  cellKy: number[];
  cellKz: number[];
  cellOverlapRuleIndex?: number[];
}

export interface CartesianMesh {
  meshMode: MeshMode;
  xCoords: number[]; // length nx + 1, mm
  yCoords: number[]; // length ny + 1, mm
  zCoords: number[]; // length nz + 1, mm
  nx: number;
  ny: number;
  nz: number;
  totalCells: number;
  totalCombinedCells: number;
  quality: MeshQualityMetrics;
  /** Per-cell object index (-1 = fluid/air) */
  cellObjectIndex: number[];
  /** Per-cell material id */
  cellMaterialId: string[];
  /** Per-cell volumetric heat source in W */
  cellPowerW: number[];
  /** Per-cell effective kX, kY, kZ (W/m-K) */
  cellKx: number[];
  cellKy: number[];
  cellKz: number[];
  /** Physical sub-grid fin/pin wetted area multiplier (>= 1.0) for coarse heatsink cells */
  cellAreaFactor?: number[];
  /** Per-cell custom overlap rule index (-1 = none) */
  cellOverlapRuleIndex?: number[];
  /** Non-conformal local mesh regions (empty in Conformal mode) */
  subRegions: SubRegionMesh[];
}

export type SimulationMode = 'SteadyState' | 'Transient';
export type RadiationModel = 'Off' | 'S2S' | 'DO' | 'RayTracing';
export type SolutionScheme = 'Sequential' | 'SIMPLE' | 'SIMPLEC' | 'PISO' | 'Coupled';
export type DiscretizationScheme = 'FirstOrderUpwind' | 'SecondOrderUpwind' | 'BodyForceWeighted';
export type ThermalSolverType =
  | 'GaussSeidel_ACM'
  | 'RedBlack_SOR'
  | 'LineTDMA'
  | 'BiCGSTAB'
  | 'CG_PCG'
  | 'GMRES';
export type ConvectionMode = 'Forced' | 'Natural' | 'Mixed';
export type AmbientFluidId =
  | 'air'
  | 'water'
  | 'fluorinert'
  | 'transformer_oil'
  | 'helium'
  | 'vacuum';

export interface SolverSettings {
  mode: SimulationMode;
  maxIterations: number;
  /** Energy equation convergence criterion (Icepak default: 1e-7) */
  convergenceTol: number;
  /** Flow (Continuity & Velocity X/Y/Z) convergence criterion (Icepak default: 1e-3) */
  flowConvergenceTol: number;
  /** Turbulence / Viscosity convergence criterion (Icepak default: 1e-3) */
  turbulenceConvergenceTol: number;
  /** Under-relaxation factors */
  relaxPressure: number;
  relaxMomentum: number;
  relaxEnergy: number;
  solutionScheme: SolutionScheme;
  discretizationScheme?: DiscretizationScheme;
  thermalSolver?: ThermalSolverType;
  radiationModel: RadiationModel;
  surfaceEmissivity: number;
  totalTimeS: number;
  timeStepS: number;
  ambientTempC: number;
  ambientFluid: AmbientFluidId;
  convectionMode: ConvectionMode;
  altitudeM: number;
  ambientPressurePa: number;
  ambientWindMs: { x: number; y: number; z: number };
  gravityEnabled: boolean;
  gravityVector: { x: number; y: number; z: number };
  turbulenceModel: 'ZeroEquation' | 'KEpsilon' | 'Laminar';
}

export type TrialStatus =
  | 'Pending'
  | 'Running'
  | 'Paused'
  | 'Converged'
  | 'Completed'
  | 'Error';

export interface TrialOverrides {
  cpuPowerW?: number;
  fanVelocityMs?: number;
  fanPosYMm?: number;
  fanPosZMm?: number;
  fanDirection?: AxisDirection;
  jouleCurrentAmps?: number;
  heatsinkFinCount?: number;
  heatsinkFinThicknessMm?: number;
  heatsinkFinType?: 'Extruded' | 'PinFin' | 'StaggeredPinFin';
  heatsinkMaterialId?: string;
  radiationModel?: RadiationModel;
  ambientTempC?: number;
}

export interface MonitorHistoryPoint {
  iteration: number;
  timeS: number;
  energyResidual: number;
  flowResidual: number;
  continuityResidual: number;
  velXResidual: number;
  velYResidual: number;
  velZResidual: number;
  turbulenceResidual: number;
  domainMaxTempC: number;
  domainAvgTempC: number;
  monitorTemps: Record<string, number>;
}

export interface TrialFieldData {
  nx: number;
  ny: number;
  nz: number;
  xCoords: number[];
  yCoords: number[];
  zCoords: number[];
  tempC: number[];
  velX: number[];
  velY: number[];
  velZ: number[];
  heatFluxWm2: number[];
  /** Electrostatic potential field in Volts for Joule/Trace heating (Ch. 18) */
  electricPotentialV?: number[];
}

export interface TrialResults {
  status: TrialStatus;
  currentIteration: number;
  maxIterations: number;
  currentTimeS: number;
  energyResidual: number;
  flowResidual: number;
  domainMinTempC: number;
  domainMaxTempC: number;
  domainAvgTempC: number;
  maxTempComponent: string;
  monitorValues: Record<string, number>;
  history: MonitorHistoryPoint[];
  field?: TrialFieldData;
  meshCellCount?: number;
  /** Hydraulic metrics (Ch. 9 Hexa-Grille & Ch. 10 Staggered vs Inline) */
  pressureDropPa?: number;
  reynoldsNumber?: number;
  lossCoefficientK?: number;
  /** Optimization metrics (Ch. 11 Minimizing Thermal Resistance) */
  thermalResistanceCW?: number;
  heatsinkMassKg?: number;
  /** Joule / Trace Heating metrics (Ch. 18) */
  maxElectricPotentialV?: number;
  totalJoulePowerW?: number;
  /** Microelectronics Compact Package Junction Temperatures T_j in °C (Ch. 19) */
  junctionTempsC?: Record<string, number>;
  maxJunctionTempC?: number;
  errorMessage?: string;
}

export interface ParametricTrial {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  overrides: TrialOverrides;
  results: TrialResults;
}

export type OverlapMode = 'UseA' | 'UseB' | 'Custom';

export interface OverlapCustomProps {
  name: string;
  kX: number; // W/m-K
  kY: number; // W/m-K
  kZ: number; // W/m-K
  density: number; // kg/m^3
  cp: number; // J/kg-K
  powerW?: number; // Total heat power in the intersection zone (W)
  color?: string; // Display color hex
}

export interface OverlapRule {
  id: string;
  objectAId: string;
  objectBId: string;
  mode: OverlapMode;
  custom?: OverlapCustomProps;
}

export interface IcepakProject {
  schemaVersion: string;
  projectName: string;
  createdAt: string;
  updatedAt: string;
  cabinet: CabinetConfig;
  objects: IcepakObject[];
  overlapRules?: OverlapRule[];
  monitorPoints: MonitorPoint[];
  meshSettings: MeshSettings;
  solverSettings: SolverSettings;
  trials: ParametricTrial[];
  activeTrialId: string;
}

export type TreeSelection =
  | { kind: 'cabinet' }
  | { kind: 'object'; id: string }
  | { kind: 'monitor'; id: string }
  | { kind: 'mesh' }
  | { kind: 'solver' }
  | { kind: 'trial'; id: string };
