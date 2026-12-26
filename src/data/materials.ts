import { AmbientFluidId, MaterialDef } from '../types/icepak';

export interface AmbientFluidDef {
  id: AmbientFluidId;
  name: string;
  isGas: boolean;
  isVacuum: boolean;
  density: number; // kg/m^3
  cp: number; // J/kg-K
  k: number; // W/m-K
  nu: number; // kinematic viscosity m^2/s
  prandtl: number;
}

export const AMBIENT_FLUIDS: AmbientFluidDef[] = [
  {
    id: 'air',
    name: 'Air — Không khí (Mặc định)',
    isGas: true,
    isVacuum: false,
    density: 1.1614,
    cp: 1007,
    k: 0.0263,
    nu: 1.58e-5,
    prandtl: 0.71,
  },
  {
    id: 'water',
    name: 'Water — Nước làm mát',
    isGas: false,
    isVacuum: false,
    density: 997,
    cp: 4182,
    k: 0.607,
    nu: 8.9e-7,
    prandtl: 6.1,
  },
  {
    id: 'fluorinert',
    name: 'Fluorinert FC-77 — Chất lỏng điện môi',
    isGas: false,
    isVacuum: false,
    density: 1780,
    cp: 1050,
    k: 0.063,
    nu: 8.0e-7,
    prandtl: 23.7,
  },
  {
    id: 'transformer_oil',
    name: 'Transformer Oil — Dầu cách điện',
    isGas: false,
    isVacuum: false,
    density: 870,
    cp: 1900,
    k: 0.13,
    nu: 1.4e-5,
    prandtl: 178,
  },
  {
    id: 'helium',
    name: 'Helium — Khí Heli',
    isGas: true,
    isVacuum: false,
    density: 0.1625,
    cp: 5193,
    k: 0.152,
    nu: 1.22e-4,
    prandtl: 0.68,
  },
  {
    id: 'vacuum',
    name: 'Vacuum — Chân không (Chỉ dẫn nhiệt & bức xạ)',
    isGas: false,
    isVacuum: true,
    density: 1e-6,
    cp: 1,
    k: 1e-6,
    nu: 1,
    prandtl: 1,
  },
];

export function getAmbientFluid(id?: AmbientFluidId): AmbientFluidDef {
  return AMBIENT_FLUIDS.find((f) => f.id === id) ?? AMBIENT_FLUIDS[0];
}

export const ELECTRONICS_MATERIALS: MaterialDef[] = [
  {
    id: 'air',
    name: 'Air (Default Fluid)',
    category: 'Fluid',
    kX: 0.026,
    kY: 0.026,
    kZ: 0.026,
    density: 1.1614,
    cp: 1007,
    viscosity: 1.84e-5,
    color: '#60a5fa',
  },
  {
    id: 'al_6061',
    name: 'Aluminum 6061-T6',
    category: 'Metal',
    kX: 167,
    kY: 167,
    kZ: 167,
    density: 2700,
    cp: 896,
    color: '#94a3b8',
  },
  {
    id: 'al_extruded',
    name: 'Aluminum Extruded (1050)',
    category: 'Metal',
    kX: 205,
    kY: 205,
    kZ: 205,
    density: 2705,
    cp: 900,
    color: '#cbd5e1',
  },
  {
    id: 'copper',
    name: 'Copper (Pure C11000)',
    category: 'Metal',
    kX: 398,
    kY: 398,
    kZ: 398,
    density: 8933,
    cp: 385,
    color: '#d97706',
  },
  {
    id: 'steel_stainless',
    name: 'Stainless Steel 304',
    category: 'Metal',
    kX: 16.2,
    kY: 16.2,
    kZ: 16.2,
    density: 8000,
    cp: 500,
    color: '#64748b',
  },
  {
    id: 'silicon',
    name: 'Silicon (IC Die)',
    category: 'Semiconductor',
    kX: 148,
    kY: 148,
    kZ: 148,
    density: 2330,
    cp: 700,
    color: '#334155',
  },
  {
    id: 'fr4_cu',
    name: 'FR4 + 2oz Copper PCB',
    category: 'PCB',
    kX: 24.5,
    kY: 24.5,
    kZ: 0.35,
    density: 1900,
    cp: 1100,
    color: '#15803d',
  },
  {
    id: 'fr4_pure',
    name: 'FR4 Epoxy Glass',
    category: 'PCB',
    kX: 0.35,
    kY: 0.35,
    kZ: 0.25,
    density: 1850,
    cp: 1150,
    color: '#166534',
  },
  {
    id: 'alumina_ceramic',
    name: 'Alumina Ceramic (Al2O3)',
    category: 'Ceramic',
    kX: 30,
    kY: 30,
    kZ: 30,
    density: 3950,
    cp: 880,
    color: '#e2e8f0',
  },
  {
    id: 'epoxy_mold',
    name: 'Epoxy Mold Compound',
    category: 'Polymer',
    kX: 0.75,
    kY: 0.75,
    kZ: 0.75,
    density: 1800,
    cp: 1000,
    color: '#1e293b',
  },
  {
    id: 'tim_pad',
    name: 'Thermal Interface Pad',
    category: 'Polymer',
    kX: 5.0,
    kY: 5.0,
    kZ: 5.0,
    density: 2500,
    cp: 1050,
    color: '#38bdf8',
  },
];

export const MATERIAL_MAP: Record<string, MaterialDef> = Object.fromEntries(
  ELECTRONICS_MATERIALS.map((m) => [m.id, m]),
);

export function getMaterial(id: string): MaterialDef {
  return MATERIAL_MAP[id] ?? ELECTRONICS_MATERIALS[0];
}
