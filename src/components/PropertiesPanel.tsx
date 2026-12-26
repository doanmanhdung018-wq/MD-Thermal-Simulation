import React from 'react';
import { useIcepakStore } from '../store/useIcepakStore';
import { AxisUnitBar } from './AxisUnitBar';
import { fromMm, toMm } from '../utils/lengthUnits';
import { findOutOfCabinetItems } from '../utils/cabinetValidation';
import { AMBIENT_FLUIDS, ELECTRONICS_MATERIALS } from '../data/materials';
import { computePcbEffectiveConductivity } from '../engine/mesher';
import {
  AmbientFluidId,
  Axis,
  AxisDirection,
  BoundaryConditionType,
  CabinetConfig,
  CompactNetworkModel,
  IcepakObject,
} from '../types/icepak';

export const PropertiesPanel: React.FC = () => {
  const {
    project,
    selection,
    axisUnits,
    cabinetLocked,
    updateCabinet,
    updateObject,
    updateMonitorPoint,
    updateMeshSettings,
    updateSolverSettings,
    updateTrial,
  } = useIcepakStore();
  const mUnits = axisUnits.Modeling;

  return (
    <div className="flex flex-col h-full bg-[#20242b] border-t border-[#343b46] text-xs overflow-y-auto">
      <div className="px-3 py-1.5 border-b border-[#343b46] font-semibold text-gray-300 uppercase text-[11px] tracking-wide bg-[#1b1f26]">
        Properties / Details
      </div>

      <div className="p-3 space-y-2.5">
        {cabinetLocked && (() => {
          const issues = findOutOfCabinetItems(project);
          const curIssue =
            selection.kind === 'object' || selection.kind === 'monitor'
              ? issues.find((i) => i.id === selection.id)
              : null;
          if (!curIssue) return null;
          return (
            <div className="p-2 rounded bg-rose-950/75 border border-rose-500/70 text-rose-200 text-[11px] space-y-0.5">
              <div className="font-semibold">
                ⚠ Lỗi: "{curIssue.name}" nằm ngoài kích thước Cabinet đã khóa!
              </div>
              <div className="text-[10px] font-mono text-rose-300">
                {curIssue.reasons.join(' | ')}
              </div>
            </div>
          );
        })()}
        {(selection.kind === 'cabinet' || selection.kind === 'object' || selection.kind === 'monitor') && (
          <AxisUnitBar stage="Modeling" compact />
        )}
        {selection.kind === 'cabinet' && (
          <CabinetProperties cabinet={project.cabinet} onChange={updateCabinet} />
        )}

        {selection.kind === 'object' && (() => {
          const obj = project.objects.find((o) => o.id === selection.id);
          if (!obj) return <EmptyNote />;
          return (
            <ObjectProperties
              obj={obj}
              onChange={(patch) => updateObject(obj.id, patch)}
            />
          );
        })()}

        {selection.kind === 'monitor' && (() => {
          const mp = project.monitorPoints.find((m) => m.id === selection.id);
          if (!mp) return <EmptyNote />;
          return (
            <div className="space-y-2">
              <FieldRow label="Name">
                <TextInput
                  value={mp.name}
                  onChange={(v) => updateMonitorPoint(mp.id, { name: v })}
                />
              </FieldRow>
              <div className="grid grid-cols-3 gap-1.5">
                <NumField
                  label={`X (${mUnits.x})`}
                  value={fromMm(mp.x, mUnits.x)}
                  onChange={(v) => updateMonitorPoint(mp.id, { x: toMm(v, mUnits.x) })}
                />
                <NumField
                  label={`Y (${mUnits.y})`}
                  value={fromMm(mp.y, mUnits.y)}
                  onChange={(v) => updateMonitorPoint(mp.id, { y: toMm(v, mUnits.y) })}
                />
                <NumField
                  label={`Z (${mUnits.z})`}
                  value={fromMm(mp.z, mUnits.z)}
                  onChange={(v) => updateMonitorPoint(mp.id, { z: toMm(v, mUnits.z) })}
                />
              </div>
              <FieldRow label="Biến theo dõi (Monitor Variable)">
                <select
                  value={mp.variable ?? 'Temperature'}
                  onChange={(e) =>
                    updateMonitorPoint(mp.id, {
                      variable: e.target.value as 'Temperature' | 'Velocity',
                    })
                  }
                  className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
                >
                  <option value="Temperature">Temperature (°C)</option>
                  <option value="Velocity">Velocity (m/s)</option>
                </select>
              </FieldRow>
            </div>
          );
        })()}

        {selection.kind === 'mesh' && (
          <div className="space-y-2">
            <FieldRow label="Meshing Mode (Icepak)">
              <select
                value={project.meshSettings.meshMode ?? 'NonConformal'}
                onChange={(e) =>
                  updateMeshSettings({
                    meshMode: e.target.value as
                      | 'Uniform'
                      | 'Conformal'
                      | 'NonConformal'
                      | 'MultiLevel'
                      | 'CutCell'
                      | 'HexCore'
                      | 'BoundaryLayer'
                      | 'DualAdaptive',
                  })
                }
                className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
              >
                <option value="Uniform">Uniform (Structured Đều toàn miền)</option>
                <option value="Conformal">Conformal (Global 1-to-1)</option>
                <option value="NonConformal">Non-Conformal (Mesh Regions + Slack)</option>
                <option value="MultiLevel">Multi-Level (Octree Buffer Layers)</option>
                <option value="CutCell">Cut-Cell (Boundary Layer Inflation)</option>
                <option value="HexCore">Hex-Core (Wake Refinement + Tight Grading)</option>
                <option value="BoundaryLayer">Boundary-Layer (3-Layer Wall O-Grid)</option>
                <option value="DualAdaptive">Dual-Adaptive (Auto Heat-Source Regions)</option>
              </select>
            </FieldRow>
            <FieldRow label="Resolution">
              <select
                value={project.meshSettings.resolution}
                onChange={(e) =>
                  updateMeshSettings({
                    resolution: e.target.value as 'Coarse' | 'Normal' | 'Fine' | 'Custom',
                  })
                }
                className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
              >
                <option value="Coarse">Coarse</option>
                <option value="Normal">Normal</option>
                <option value="Fine">Fine</option>
                <option value="Custom">Custom</option>
              </select>
            </FieldRow>
            <div className="grid grid-cols-2 gap-1.5">
              <NumField
                label="Global Max (mm)"
                value={project.meshSettings.maxCellSizeMm}
                onChange={(v) => updateMeshSettings({ maxCellSizeMm: Math.max(2, v) })}
              />
              <NumField
                label="Global Min (mm)"
                value={project.meshSettings.minCellSizeMm}
                onChange={(v) => updateMeshSettings({ minCellSizeMm: Math.max(0.5, v) })}
              />
              <NumField
                label="Max Size Ratio"
                value={project.meshSettings.maxSizeRatio ?? 1.8}
                onChange={(v) =>
                  updateMeshSettings({ maxSizeRatio: Math.max(1.1, Math.min(2.5, v)) })
                }
              />
              <NumField
                label="Buffer Layers"
                value={project.meshSettings.bufferLayers ?? 2}
                onChange={(v) =>
                  updateMeshSettings({ bufferLayers: Math.max(1, Math.min(5, Math.round(v))) })
                }
              />
            </div>
            <label className="flex items-center gap-2 text-gray-300 pt-1">
              <input
                type="checkbox"
                checked={project.meshSettings.objectAligned}
                onChange={(e) =>
                  updateMeshSettings({ objectAligned: e.target.checked })
                }
              />
              Object-Aligned Hexa-Cartesian
            </label>
            <label className="flex items-center gap-2 text-gray-300">
              <input
                type="checkbox"
                checked={project.meshSettings.autoDetectRegions ?? true}
                onChange={(e) =>
                  updateMeshSettings({ autoDetectRegions: e.target.checked })
                }
              />
              Auto-Detect Heatsink Mesh Regions
            </label>

            {(project.meshSettings.meshMode ?? 'Conformal') === 'NonConformal' &&
              (project.meshSettings.regions ?? []).map((reg, idx) => (
                <div
                  key={reg.id}
                  className="mt-2 pt-2 border-t border-[#2e3440] space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[11px] font-medium text-sky-300">
                    <span>{reg.name}</span>
                    <input
                      type="checkbox"
                      checked={reg.enabled}
                      onChange={(e) => {
                        const nextRegs = [...project.meshSettings.regions];
                        nextRegs[idx] = { ...reg, enabled: e.target.checked };
                        updateMeshSettings({ regions: nextRegs });
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <NumField
                      label="Slack X"
                      value={reg.slackMm.x}
                      onChange={(v) => {
                        const nextRegs = [...project.meshSettings.regions];
                        nextRegs[idx] = {
                          ...reg,
                          slackMm: { ...reg.slackMm, x: Math.max(0, v) },
                        };
                        updateMeshSettings({ regions: nextRegs });
                      }}
                    />
                    <NumField
                      label="Slack Y"
                      value={reg.slackMm.y}
                      onChange={(v) => {
                        const nextRegs = [...project.meshSettings.regions];
                        nextRegs[idx] = {
                          ...reg,
                          slackMm: { ...reg.slackMm, y: Math.max(0, v) },
                        };
                        updateMeshSettings({ regions: nextRegs });
                      }}
                    />
                    <NumField
                      label="Slack Z"
                      value={reg.slackMm.z}
                      onChange={(v) => {
                        const nextRegs = [...project.meshSettings.regions];
                        nextRegs[idx] = {
                          ...reg,
                          slackMm: { ...reg.slackMm, z: Math.max(0, v) },
                        };
                        updateMeshSettings({ regions: nextRegs });
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumField
                      label="Local Max (mm)"
                      value={reg.maxCellSizeMm}
                      onChange={(v) => {
                        const nextRegs = [...project.meshSettings.regions];
                        nextRegs[idx] = { ...reg, maxCellSizeMm: Math.max(1, v) };
                        updateMeshSettings({ regions: nextRegs });
                      }}
                    />
                    <NumField
                      label="Multi-Level (1-3)"
                      value={reg.multiLevel}
                      onChange={(v) => {
                        const nextRegs = [...project.meshSettings.regions];
                        nextRegs[idx] = {
                          ...reg,
                          multiLevel: Math.max(1, Math.min(3, Math.round(v))),
                        };
                        updateMeshSettings({ regions: nextRegs });
                      }}
                    />
                  </div>
                </div>
              ))}
          </div>
        )}

        {selection.kind === 'solver' && (
          <div className="space-y-2">
            <FieldRow label="Simulation Mode">
              <select
                value={project.solverSettings.mode}
                onChange={(e) =>
                  updateSolverSettings({
                    mode: e.target.value as 'SteadyState' | 'Transient',
                  })
                }
                className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
              >
                <option value="SteadyState">Steady-State</option>
                <option value="Transient">Transient</option>
              </select>
            </FieldRow>
            <div className="grid grid-cols-2 gap-1.5">
              <NumField
                label="Max Iterations"
                value={project.solverSettings.maxIterations}
                onChange={(v) =>
                  updateSolverSettings({ maxIterations: Math.max(10, Math.round(v)) })
                }
              />
              <NumField
                label="Ambient Temp (°C)"
                value={project.solverSettings.ambientTempC}
                onChange={(v) => updateSolverSettings({ ambientTempC: v })}
              />
            </div>

            <div className="pt-1 border-t border-[#2e3440] space-y-1.5">
              <div className="text-[11px] font-medium text-amber-300">
                Convergence Criteria (Residuals)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <NumField
                  label="Energy Tol"
                  value={project.solverSettings.convergenceTol}
                  onChange={(v) =>
                    updateSolverSettings({ convergenceTol: Math.max(1e-9, v) })
                  }
                />
                <NumField
                  label="Flow (Vel/Cont) Tol"
                  value={project.solverSettings.flowConvergenceTol ?? 1e-3}
                  onChange={(v) =>
                    updateSolverSettings({ flowConvergenceTol: Math.max(1e-6, v) })
                  }
                />
              </div>
              <div className="grid grid-cols-3 gap-1">
                <NumField
                  label="Relax P"
                  value={project.solverSettings.relaxPressure ?? 0.3}
                  onChange={(v) =>
                    updateSolverSettings({ relaxPressure: Math.max(0.05, Math.min(1, v)) })
                  }
                />
                <NumField
                  label="Relax U"
                  value={project.solverSettings.relaxMomentum ?? 0.7}
                  onChange={(v) =>
                    updateSolverSettings({ relaxMomentum: Math.max(0.1, Math.min(1, v)) })
                  }
                />
                <NumField
                  label="Relax T"
                  value={project.solverSettings.relaxEnergy ?? 0.9}
                  onChange={(v) =>
                    updateSolverSettings({ relaxEnergy: Math.max(0.1, Math.min(1, v)) })
                  }
                />
              </div>
            </div>

            <div className="pt-1 border-t border-[#2e3440] space-y-1.5">
              <div className="text-[11px] font-medium text-sky-300">
                Physics Models
              </div>
              <FieldRow label="Turbulence Model">
                <select
                  value={project.solverSettings.turbulenceModel}
                  onChange={(e) =>
                    updateSolverSettings({
                      turbulenceModel: e.target.value as 'ZeroEquation' | 'KEpsilon' | 'Laminar',
                    })
                  }
                  className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
                >
                  <option value="ZeroEquation">Zero-Equation (Icepak Default)</option>
                  <option value="KEpsilon">Enhanced k-ε</option>
                  <option value="Laminar">Laminar</option>
                </select>
              </FieldRow>
              <div className="grid grid-cols-2 gap-1.5">
                <FieldRow label="Radiation">
                  <select
                    value={project.solverSettings.radiationModel ?? 'S2S'}
                    onChange={(e) =>
                      updateSolverSettings({
                        radiationModel: e.target.value as 'Off' | 'S2S',
                      })
                    }
                    className="w-full bg-[#181b20] border border-[#343b46] rounded px-1.5 py-1 text-gray-200"
                  >
                    <option value="S2S">S2S Radiation</option>
                    <option value="Off">Off</option>
                  </select>
                </FieldRow>
                <NumField
                  label="Emissivity ε"
                  value={project.solverSettings.surfaceEmissivity ?? 0.85}
                  onChange={(v) =>
                    updateSolverSettings({
                      surfaceEmissivity: Math.max(0, Math.min(1, v)),
                    })
                  }
                />
              </div>
            </div>

            {project.solverSettings.mode === 'Transient' && (
              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#2e3440]">
                <NumField
                  label="Total Time (s)"
                  value={project.solverSettings.totalTimeS}
                  onChange={(v) => updateSolverSettings({ totalTimeS: Math.max(1, v) })}
                />
                <NumField
                  label="Time Step Δt (s)"
                  value={project.solverSettings.timeStepS}
                  onChange={(v) => updateSolverSettings({ timeStepS: Math.max(0.1, v) })}
                />
              </div>
            )}
          </div>
        )}

        {selection.kind === 'trial' && (() => {
          const trial = project.trials.find((t) => t.id === selection.id);
          if (!trial) return <EmptyNote />;
          return (
            <div className="space-y-2">
              <FieldRow label="Trial Name">
                <TextInput
                  value={trial.name}
                  onChange={(v) => updateTrial(trial.id, { name: v })}
                />
              </FieldRow>
              <NumField
                label="CPU Power Override (W)"
                value={trial.overrides.cpuPowerW ?? 45}
                onChange={(v) =>
                  updateTrial(trial.id, {
                    overrides: { ...trial.overrides, cpuPowerW: v },
                  })
                }
              />
              <NumField
                label="Fan Velocity Override (m/s)"
                value={trial.overrides.fanVelocityMs ?? 2.5}
                onChange={(v) =>
                  updateTrial(trial.id, {
                    overrides: { ...trial.overrides, fanVelocityMs: v },
                  })
                }
              />
              <NumField
                label="Heatsink Fin Count"
                value={trial.overrides.heatsinkFinCount ?? 9}
                onChange={(v) =>
                  updateTrial(trial.id, {
                    overrides: {
                      ...trial.overrides,
                      heatsinkFinCount: Math.max(2, Math.round(v)),
                    },
                  })
                }
              />
            </div>
          );
        })()}
      </div>
    </div>
  );
};

const EmptyNote = () => (
  <div className="text-gray-500 italic">Select an item in the Model Tree.</div>
);

const CabinetProperties: React.FC<{
  cabinet: CabinetConfig;
  onChange: (patch: Partial<CabinetConfig>) => void;
}> = ({ cabinet, onChange }) => {
  const locked = useIcepakStore((s) => s.cabinetLocked);
  const faces = ['minX', 'maxX', 'minY', 'maxY', 'minZ', 'maxZ'] as const;
  return (
    <div className="space-y-2.5">
      {locked && (
        <div className="p-1.5 rounded bg-amber-950/60 border border-amber-500/50 text-amber-200 text-[10px]">
          🔒 Cabinet đang bị khóa sau khi bấm "Áp dụng Cabinet" ở Mục 1.
        </div>
      )}
      <div className={`grid grid-cols-2 gap-1.5 ${locked ? 'opacity-60 pointer-events-none' : ''}`}>
        <NumField
          label={`X min (${useIcepakStore.getState().axisUnits.Modeling.x})`}
          value={fromMm(cabinet.xMin, useIcepakStore.getState().axisUnits.Modeling.x)}
          onChange={(v) =>
            onChange({ xMin: toMm(v, useIcepakStore.getState().axisUnits.Modeling.x) })
          }
        />
        <NumField
          label={`X max (${useIcepakStore.getState().axisUnits.Modeling.x})`}
          value={fromMm(cabinet.xMax, useIcepakStore.getState().axisUnits.Modeling.x)}
          onChange={(v) =>
            onChange({ xMax: toMm(v, useIcepakStore.getState().axisUnits.Modeling.x) })
          }
        />
        <NumField
          label={`Y min (${useIcepakStore.getState().axisUnits.Modeling.y})`}
          value={fromMm(cabinet.yMin, useIcepakStore.getState().axisUnits.Modeling.y)}
          onChange={(v) =>
            onChange({ yMin: toMm(v, useIcepakStore.getState().axisUnits.Modeling.y) })
          }
        />
        <NumField
          label={`Y max (${useIcepakStore.getState().axisUnits.Modeling.y})`}
          value={fromMm(cabinet.yMax, useIcepakStore.getState().axisUnits.Modeling.y)}
          onChange={(v) =>
            onChange({ yMax: toMm(v, useIcepakStore.getState().axisUnits.Modeling.y) })
          }
        />
        <NumField
          label={`Z min (${useIcepakStore.getState().axisUnits.Modeling.z})`}
          value={fromMm(cabinet.zMin, useIcepakStore.getState().axisUnits.Modeling.z)}
          onChange={(v) =>
            onChange({ zMin: toMm(v, useIcepakStore.getState().axisUnits.Modeling.z) })
          }
        />
        <NumField
          label={`Z max (${useIcepakStore.getState().axisUnits.Modeling.z})`}
          value={fromMm(cabinet.zMax, useIcepakStore.getState().axisUnits.Modeling.z)}
          onChange={(v) =>
            onChange({ zMax: toMm(v, useIcepakStore.getState().axisUnits.Modeling.z) })
          }
        />
      </div>

      <div className="pt-1 border-t border-[#2e3440]">
        <div className="text-[11px] font-medium text-gray-400 mb-1.5">
          6-Face Boundaries
        </div>
        <div className="space-y-1">
          {faces.map((f) => (
            <div key={f} className="flex items-center justify-between gap-2">
              <span className="text-gray-400 w-12 uppercase text-[11px]">{f}</span>
              <select
                value={cabinet.boundaries[f].type}
                onChange={(e) =>
                  onChange({
                    boundaries: {
                      ...cabinet.boundaries,
                      [f]: {
                        ...cabinet.boundaries[f],
                        type: e.target.value as BoundaryConditionType,
                      },
                    },
                  })
                }
                className="flex-1 bg-[#181b20] border border-[#343b46] rounded px-1.5 py-0.5 text-gray-200"
              >
                <option value="Opening">Opening</option>
                <option value="Wall">Wall</option>
                <option value="Insulated">Insulated</option>
              </select>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const ObjectProperties: React.FC<{
  obj: IcepakObject;
  onChange: (patch: Partial<IcepakObject>) => void;
}> = ({ obj, onChange }) => {
  const u = useIcepakStore((s) => s.axisUnits.Modeling);
  return (
    <div className="space-y-2">
      <FieldRow label="Tên linh kiện (Object Name)">
        <TextInput value={obj.name} onChange={(v) => onChange({ name: v })} />
      </FieldRow>

      {/* Custom Display Color & Custom Material Name */}
      <div className="grid grid-cols-2 gap-1.5 items-end">
        <label className="block space-y-0.5">
          <span className="text-[10px] text-gray-400">Màu hiển thị 3D</span>
          <div className="flex items-center gap-1.5">
            <input
              type="color"
              value={
                obj.customColor ??
                ('materialId' in obj
                  ? ELECTRONICS_MATERIALS.find((m) => m.id === obj.materialId)?.color ?? '#94a3b8'
                  : obj.type === 'source'
                    ? '#ef4444'
                    : '#38bdf8')
              }
              onChange={(e) => onChange({ customColor: e.target.value })}
              className="w-8 h-6 rounded bg-[#181b20] border border-[#343b46] cursor-pointer"
            />
            {obj.customColor && (
              <button
                onClick={() => onChange({ customColor: undefined })}
                className="text-[10px] text-gray-400 hover:text-amber-300 underline"
              >
                Mặc định
              </button>
            )}
          </div>
        </label>
        <FieldRow label="Đặt tên vật liệu riêng">
          <TextInput
            value={obj.customMaterialName ?? ''}
            onChange={(v) => onChange({ customMaterialName: v })}
          />
        </FieldRow>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <NumField
          label={`X (${u.x})`}
          value={fromMm(obj.x, u.x)}
          onChange={(v) => onChange({ x: toMm(v, u.x) })}
        />
        <NumField
          label={`Y (${u.y})`}
          value={fromMm(obj.y, u.y)}
          onChange={(v) => onChange({ y: toMm(v, u.y) })}
        />
        <NumField
          label={`Z (${u.z})`}
          value={fromMm(obj.z, u.z)}
          onChange={(v) => onChange({ z: toMm(v, u.z) })}
        />
        <NumField
          label={`dX (${u.x})`}
          value={fromMm(obj.dx, u.x)}
          onChange={(v) => onChange({ dx: Math.max(0.5, toMm(v, u.x)) })}
        />
        <NumField
          label={`dY (${u.y})`}
          value={fromMm(obj.dy, u.y)}
          onChange={(v) => onChange({ dy: Math.max(0.5, toMm(v, u.y)) })}
        />
        <NumField
          label={`dZ (${u.z})`}
          value={fromMm(obj.dz, u.z)}
          onChange={(v) => onChange({ dz: Math.max(0.5, toMm(v, u.z)) })}
        />
      </div>

      {'materialId' in obj && (
        <FieldRow label="Material">
          <select
            value={obj.materialId}
            onChange={(e) => onChange({ materialId: e.target.value })}
            className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
          >
            {ELECTRONICS_MATERIALS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} (k={m.kX} W/m·K)
              </option>
            ))}
          </select>
        </FieldRow>
      )}

      {obj.type === 'pcb' && (
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <NumField
              label="k_plane (W/m·K)"
              value={obj.kXY}
              onChange={(v) => onChange({ kXY: Math.max(0.1, v) })}
            />
            <NumField
              label="k_normal (W/m·K)"
              value={obj.kZ}
              onChange={(v) => onChange({ kZ: Math.max(0.05, v) })}
            />
          </div>
          <label className="flex items-center gap-1.5 text-[11px] text-emerald-300">
            <input
              type="checkbox"
              checked={Boolean(obj.traceLayers)}
              onChange={(e) => {
                if (!e.target.checked) {
                  onChange({ traceLayers: undefined });
                } else {
                  const tl = {
                    topCuOz: 1,
                    bottomCuOz: 1,
                    internalLayers: 6,
                    internalCuOz: 1,
                    coveragePct: 30,
                  };
                  const eff = computePcbEffectiveConductivity(
                    Math.min(obj.dx, obj.dy, obj.dz),
                    tl,
                  );
                  onChange({
                    traceLayers: tl,
                    kXY: eff.kPlane,
                    kZ: eff.kNormal,
                  });
                }
              }}
            />
            Tính tự động lớp đồng PCB (Cu-oz/ft² — Ch. 19)
          </label>
          {obj.traceLayers && (
            <div className="bg-[#14201c] border border-emerald-500/40 rounded p-1.5 grid grid-cols-2 gap-1">
              <NumField
                label="Top/Bot Cu (oz)"
                value={obj.traceLayers.topCuOz}
                onChange={(v) => {
                  const tl = {
                    ...obj.traceLayers!,
                    topCuOz: Math.max(0, v),
                    bottomCuOz: Math.max(0, v),
                  };
                  const eff = computePcbEffectiveConductivity(
                    Math.min(obj.dx, obj.dy, obj.dz),
                    tl,
                  );
                  onChange({ traceLayers: tl, kXY: eff.kPlane, kZ: eff.kNormal });
                }}
              />
              <NumField
                label="Internal Layers"
                value={obj.traceLayers.internalLayers}
                onChange={(v) => {
                  const tl = {
                    ...obj.traceLayers!,
                    internalLayers: Math.max(0, Math.round(v)),
                  };
                  const eff = computePcbEffectiveConductivity(
                    Math.min(obj.dx, obj.dy, obj.dz),
                    tl,
                  );
                  onChange({ traceLayers: tl, kXY: eff.kPlane, kZ: eff.kNormal });
                }}
              />
              <NumField
                label="Int Cu (oz/ft²)"
                value={obj.traceLayers.internalCuOz}
                onChange={(v) => {
                  const tl = { ...obj.traceLayers!, internalCuOz: Math.max(0, v) };
                  const eff = computePcbEffectiveConductivity(
                    Math.min(obj.dx, obj.dy, obj.dz),
                    tl,
                  );
                  onChange({ traceLayers: tl, kXY: eff.kPlane, kZ: eff.kNormal });
                }}
              />
              <NumField
                label="% Cu Coverage"
                value={obj.traceLayers.coveragePct}
                onChange={(v) => {
                  const tl = {
                    ...obj.traceLayers!,
                    coveragePct: Math.max(0, Math.min(100, v)),
                  };
                  const eff = computePcbEffectiveConductivity(
                    Math.min(obj.dx, obj.dy, obj.dz),
                    tl,
                  );
                  onChange({ traceLayers: tl, kXY: eff.kPlane, kZ: eff.kNormal });
                }}
              />
            </div>
          )}
        </div>
      )}

      {obj.type === 'block' && (
        <div className="space-y-1.5">
          <FieldRow label="Loại khối (Block Type)">
            <select
              value={obj.solidType}
              onChange={(e) =>
                onChange({
                  solidType: e.target.value as 'Solid' | 'Hollow' | 'Fluid',
                  ...(e.target.value === 'Fluid' && !obj.fluidId
                    ? { fluidId: 'water', fluidVelMs: { x: 0.2, y: 0, z: 0 } }
                    : {}),
                })
              }
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
            >
              <option value="Solid">Solid (Khối rắn)</option>
              <option value="Hollow">Hollow (Khối rỗng)</option>
              <option value="Fluid">Fluid (Vùng chất lưu — Cold-Plate Ch. 5)</option>
            </select>
          </FieldRow>

          {obj.solidType === 'Fluid' && (
            <div className="bg-[#141c24] border border-sky-500/40 rounded p-1.5 space-y-1.5">
              <FieldRow label="Chất lưu bên trong (Fluid Medium)">
                <select
                  value={obj.fluidId ?? 'water'}
                  onChange={(e) =>
                    onChange({ fluidId: e.target.value as AmbientFluidId })
                  }
                  className="w-full bg-[#181b20] border border-[#343b46] rounded px-1.5 py-1 text-sky-300"
                >
                  {AMBIENT_FLUIDS.filter((f) => !f.isVacuum).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </FieldRow>
              <div className="grid grid-cols-3 gap-1">
                <NumField
                  label="Vx (m/s)"
                  value={obj.fluidVelMs?.x ?? 0.2}
                  onChange={(v) =>
                    onChange({
                      fluidVelMs: { ...(obj.fluidVelMs ?? { x: 0, y: 0, z: 0 }), x: v },
                    })
                  }
                />
                <NumField
                  label="Vy (m/s)"
                  value={obj.fluidVelMs?.y ?? 0}
                  onChange={(v) =>
                    onChange({
                      fluidVelMs: { ...(obj.fluidVelMs ?? { x: 0, y: 0, z: 0 }), y: v },
                    })
                  }
                />
                <NumField
                  label="Vz (m/s)"
                  value={obj.fluidVelMs?.z ?? 0}
                  onChange={(v) =>
                    onChange({
                      fluidVelMs: { ...(obj.fluidVelMs ?? { x: 0, y: 0, z: 0 }), z: v },
                    })
                  }
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <NumField
              label="Internal Power (W)"
              value={obj.powerW}
              onChange={(v) => onChange({ powerW: Math.max(0, v) })}
            />
            <FieldRow label="Compact Model (Ch. 19)">
              <select
                value={obj.networkModel ?? 'None'}
                onChange={(e) =>
                  onChange({ networkModel: e.target.value as CompactNetworkModel })
                }
                className="w-full bg-[#181b20] border border-[#343b46] rounded px-1.5 py-1 text-gray-200"
              >
                <option value="None">None (3D Solid)</option>
                <option value="TwoResistor">2-Resistor (R_jc / R_jb)</option>
                <option value="CCM">CCM (Compact Conduction)</option>
              </select>
            </FieldRow>
          </div>
          {(obj.networkModel === 'TwoResistor' || (obj.rJcKW ?? 0) > 0 || (obj.rJbKW ?? 0) > 0) && (
            <div className="bg-[#1b1926] border border-purple-500/40 rounded p-1.5 grid grid-cols-3 gap-1">
              <NumField
                label="R_jc (°C/W)"
                value={obj.rJcKW ?? 0}
                onChange={(v) => onChange({ rJcKW: Math.max(0, v) })}
              />
              <NumField
                label="R_jb (°C/W)"
                value={obj.rJbKW ?? 0}
                onChange={(v) => onChange({ rJbKW: Math.max(0, v) })}
              />
              <FieldRow label="Board Side">
                <select
                  value={obj.boardSide ?? '-Z'}
                  onChange={(e) =>
                    onChange({ boardSide: e.target.value as AxisDirection })
                  }
                  className="w-full bg-[#181b20] border border-[#343b46] rounded px-1 py-1 text-purple-200"
                >
                  <option value="-Z">Min Z</option>
                  <option value="+Z">Max Z</option>
                  <option value="-Y">Min Y</option>
                  <option value="+Y">Max Y</option>
                  <option value="-X">Min X</option>
                  <option value="+X">Max X</option>
                </select>
              </FieldRow>
            </div>
          )}

          {/* Joule / Trace Heating (Ch. 18) */}
          <label className="flex items-center gap-1.5 text-[11px] text-orange-300">
            <input
              type="checkbox"
              checked={Boolean(obj.jouleHeating?.enabled)}
              onChange={(e) =>
                onChange({
                  jouleHeating: e.target.checked
                    ? {
                        enabled: true,
                        currentAmps: obj.jouleHeating?.currentAmps ?? 25,
                        exitVoltageV: obj.jouleHeating?.exitVoltageV ?? 0,
                        resistivityOhmM: obj.jouleHeating?.resistivityOhmM ?? 1.724e-8,
                        tempCoeffPerK: 0.00393,
                        currentAxis: obj.jouleHeating?.currentAxis ?? 'X',
                      }
                    : undefined,
                })
              }
            />
            Phát nhiệt dòng điện Joule / Trace (I²R — Ch. 18)
          </label>
          {obj.jouleHeating?.enabled && (
            <div className="bg-[#241a14] border border-orange-500/40 rounded p-1.5 grid grid-cols-3 gap-1">
              <NumField
                label="Current I (A)"
                value={obj.jouleHeating.currentAmps}
                onChange={(v) =>
                  onChange({
                    jouleHeating: { ...obj.jouleHeating!, currentAmps: Math.max(0, v) },
                  })
                }
              />
              <NumField
                label="Exit V (Volts)"
                value={obj.jouleHeating.exitVoltageV}
                onChange={(v) =>
                  onChange({
                    jouleHeating: { ...obj.jouleHeating!, exitVoltageV: v },
                  })
                }
              />
              <FieldRow label="Trục dòng">
                <select
                  value={obj.jouleHeating.currentAxis ?? 'X'}
                  onChange={(e) =>
                    onChange({
                      jouleHeating: {
                        ...obj.jouleHeating!,
                        currentAxis: e.target.value as Axis,
                      },
                    })
                  }
                  className="w-full bg-[#181b20] border border-[#343b46] rounded px-1 py-1 text-orange-200"
                >
                  <option value="X">X</option>
                  <option value="Y">Y</option>
                  <option value="Z">Z</option>
                </select>
              </FieldRow>
            </div>
          )}
          <div className="grid grid-cols-3 gap-1">
            <FieldRow label="Hình dạng">
              <select
                value={obj.shape ?? 'Prism'}
                onChange={(e) =>
                  onChange({ shape: e.target.value as 'Prism' | 'Cylinder' })
                }
                className="w-full bg-[#181b20] border border-[#343b46] rounded px-1 py-1 text-gray-200"
              >
                <option value="Prism">Prism</option>
                <option value="Cylinder">Cylinder</option>
              </select>
            </FieldRow>
            <FieldRow label="Trục trụ">
              <select
                value={obj.cylinderAxis ?? 'X'}
                onChange={(e) =>
                  onChange({ cylinderAxis: e.target.value as Axis })
                }
                className="w-full bg-[#181b20] border border-[#343b46] rounded px-1 py-1 text-gray-200"
              >
                <option value="X">X</option>
                <option value="Y">Y</option>
                <option value="Z">Z</option>
              </select>
            </FieldRow>
            <NumField
              label="Priority"
              value={obj.priority ?? 3}
              onChange={(v) => onChange({ priority: Math.max(1, Math.round(v)) })}
            />
          </div>
          <label className="flex items-center gap-1.5 text-[11px] text-amber-300">
            <input
              type="checkbox"
              checked={Boolean(obj.orthotropicK)}
              onChange={(e) =>
                onChange({
                  orthotropicK: e.target.checked
                    ? { kx: 20000, ky: 100, kz: 100 }
                    : undefined,
                })
              }
            />
            Dẫn nhiệt dị hướng (Orthotropic / Heat Pipe)
          </label>
          {obj.orthotropicK && (
            <div className="grid grid-cols-3 gap-1">
              <NumField
                label="kX (W/m·K)"
                value={obj.orthotropicK.kx}
                onChange={(v) =>
                  onChange({
                    orthotropicK: { ...obj.orthotropicK!, kx: Math.max(0.01, v) },
                  })
                }
              />
              <NumField
                label="kY (W/m·K)"
                value={obj.orthotropicK.ky}
                onChange={(v) =>
                  onChange({
                    orthotropicK: { ...obj.orthotropicK!, ky: Math.max(0.01, v) },
                  })
                }
              />
              <NumField
                label="kZ (W/m·K)"
                value={obj.orthotropicK.kz}
                onChange={(v) =>
                  onChange({
                    orthotropicK: { ...obj.orthotropicK!, kz: Math.max(0.01, v) },
                  })
                }
              />
            </div>
          )}
        </div>
      )}

      {obj.type === 'source' && (
        <>
          <FieldRow label="Power Mode">
            <select
              value={obj.powerMode}
              onChange={(e) =>
                onChange({
                  powerMode: e.target.value as 'TotalPower' | 'HeatFlux',
                })
              }
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
            >
              <option value="TotalPower">Total Power (W)</option>
              <option value="HeatFlux">Heat Flux (W/m²)</option>
            </select>
          </FieldRow>
          {obj.powerMode === 'TotalPower' ? (
            <NumField
              label="Total Power (W)"
              value={obj.totalPowerW}
              onChange={(v) => onChange({ totalPowerW: Math.max(0, v) })}
            />
          ) : (
            <NumField
              label="Heat Flux (W/m²)"
              value={obj.heatFluxWm2}
              onChange={(v) => onChange({ heatFluxWm2: Math.max(0, v) })}
            />
          )}
          <FieldRow label="Công suất theo thời gian (Transient — Ch. 13)">
            <select
              value={obj.transientProfile?.type ?? 'Constant'}
              onChange={(e) => {
                const t = e.target.value as 'Constant' | 'Pulse' | 'Step';
                onChange({
                  transientProfile:
                    t === 'Constant'
                      ? undefined
                      : {
                          type: t,
                          periodS: obj.transientProfile?.periodS ?? 20,
                          dutyCycle: obj.transientProfile?.dutyCycle ?? 0.5,
                          offPowerW: obj.transientProfile?.offPowerW ?? 0,
                        },
                });
              }}
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
            >
              <option value="Constant">Constant (Không đổi)</option>
              <option value="Step">Step (Tắt sau thời điểm T)</option>
              <option value="Pulse">Pulse (Xung tuần hoàn)</option>
            </select>
          </FieldRow>
          {obj.transientProfile && obj.transientProfile.type !== 'Constant' && (
            <div className="grid grid-cols-3 gap-1">
              <NumField
                label={obj.transientProfile.type === 'Step' ? 'T_off (s)' : 'Chu kỳ (s)'}
                value={obj.transientProfile.periodS}
                onChange={(v) =>
                  onChange({
                    transientProfile: { ...obj.transientProfile!, periodS: Math.max(1, v) },
                  })
                }
              />
              <NumField
                label="Duty (0-1)"
                value={obj.transientProfile.dutyCycle}
                onChange={(v) =>
                  onChange({
                    transientProfile: {
                      ...obj.transientProfile!,
                      dutyCycle: Math.max(0.05, Math.min(1, v)),
                    },
                  })
                }
              />
              <NumField
                label="P_off (W)"
                value={obj.transientProfile.offPowerW}
                onChange={(v) =>
                  onChange({
                    transientProfile: { ...obj.transientProfile!, offPowerW: Math.max(0, v) },
                  })
                }
              />
            </div>
          )}
        </>
      )}

      {obj.type === 'heatsink' && (
        <div className="space-y-1.5">
          <FieldRow label="Kiểu cánh (Fin Type)">
            <select
              value={obj.finType ?? 'Extruded'}
              onChange={(e) =>
                onChange({
                  finType: e.target.value as 'Extruded' | 'PinFin' | 'StaggeredPinFin',
                })
              }
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
            >
              <option value="Extruded">Extruded Plate Fins</option>
              <option value="PinFin">Inline Pin-Fin Array (Ch. 7 & 10)</option>
              <option value="StaggeredPinFin">Staggered Pin-Fin Array (Ch. 10)</option>
            </select>
          </FieldRow>
          <div className="grid grid-cols-2 gap-1.5">
            <NumField
              label="Base Thick (mm)"
              value={obj.baseThicknessMm}
              onChange={(v) => onChange({ baseThicknessMm: Math.max(1, v) })}
            />
            <NumField
              label={obj.finType === 'PinFin' ? 'Pins X' : 'Fin Count'}
              value={obj.finCount}
              onChange={(v) => onChange({ finCount: Math.max(2, Math.round(v)) })}
            />
            {obj.finType === 'PinFin' && (
              <NumField
                label="Pins Y"
                value={obj.finCount2 ?? obj.finCount}
                onChange={(v) => onChange({ finCount2: Math.max(2, Math.round(v)) })}
              />
            )}
            <NumField
              label="Fin/Pin Thick (mm)"
              value={obj.finThicknessMm}
              onChange={(v) => onChange({ finThicknessMm: Math.max(0.5, v) })}
            />
            <FieldRow label="Flow Dir">
              <select
                value={obj.flowDirection}
                onChange={(e) => onChange({ flowDirection: e.target.value as Axis })}
                className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
              >
                <option value="X">X</option>
                <option value="Y">Y</option>
                <option value="Z">Z</option>
              </select>
            </FieldRow>
          </div>
        </div>
      )}

      {obj.type === 'fan' && (
        <div className="space-y-1.5">
          <FieldRow label="Fan Flow Mode">
            <select
              value={obj.flowMode}
              onChange={(e) => {
                const mode = e.target.value as 'Velocity' | 'CFM' | 'NonLinearCurve';
                onChange({
                  flowMode: mode,
                  ...(mode === 'NonLinearCurve' && !obj.pqCurve
                    ? {
                        pqCurve: [
                          { flowCfm: 0, pressurePa: 45 },
                          { flowCfm: 15, pressurePa: 32 },
                          { flowCfm: 30, pressurePa: 16 },
                          { flowCfm: 42, pressurePa: 0 },
                        ],
                      }
                    : {}),
                });
              }}
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
            >
              <option value="Velocity">Fixed Velocity (m/s)</option>
              <option value="CFM">Fixed Volumetric (CFM)</option>
              <option value="NonLinearCurve">Non-Linear P–Q Curve (Icepak)</option>
            </select>
          </FieldRow>

          {obj.flowMode === 'Velocity' && (
            <NumField
              label="Air Velocity (m/s)"
              value={obj.velocityMs}
              onChange={(v) => onChange({ velocityMs: Math.max(0, v) })}
            />
          )}
          {obj.flowMode === 'CFM' && (
            <NumField
              label="Volume Flow (CFM)"
              value={obj.flowCfm}
              onChange={(v) => onChange({ flowCfm: Math.max(0, v) })}
            />
          )}
          {obj.flowMode === 'NonLinearCurve' && (
            <div className="bg-[#14171c] border border-[#2e3440] rounded p-1.5 space-y-1">
              <div className="text-[10px] text-sky-300 font-medium">
                P–Q Curve (CFM → Static Pressure Pa)
              </div>
              {(obj.pqCurve ?? []).map((pt, i) => (
                <div key={i} className="grid grid-cols-2 gap-1">
                  <NumField
                    label={`Q${i + 1} (CFM)`}
                    value={pt.flowCfm}
                    onChange={(v) => {
                      const next = [...(obj.pqCurve ?? [])];
                      next[i] = { ...pt, flowCfm: Math.max(0, v) };
                      onChange({ pqCurve: next });
                    }}
                  />
                  <NumField
                    label={`ΔP${i + 1} (Pa)`}
                    value={pt.pressurePa}
                    onChange={(v) => {
                      const next = [...(obj.pqCurve ?? [])];
                      next[i] = { ...pt, pressurePa: Math.max(0, v) };
                      onChange({ pqCurve: next });
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          <NumField
            label="Intake Temp (°C)"
            value={obj.ambientTempC}
            onChange={(v) => onChange({ ambientTempC: v })}
          />
          <FieldRow label="Direction">
            <select
              value={obj.direction}
              onChange={(e) =>
                onChange({ direction: e.target.value as AxisDirection })
              }
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
            >
              <option value="+X">+X</option>
              <option value="-X">-X</option>
              <option value="+Y">+Y</option>
              <option value="-Y">-Y</option>
              <option value="+Z">+Z</option>
              <option value="-Z">-Z</option>
            </select>
          </FieldRow>
        </div>
      )}

      {obj.type === 'opening' && (
        <div className="grid grid-cols-2 gap-1.5">
          <NumField
            label="Ambient Temp (°C)"
            value={obj.ambientTempC}
            onChange={(v) => onChange({ ambientTempC: v })}
          />
          <NumField
            label="Grille Free Area (0.1–1)"
            value={obj.freeAreaRatio ?? 1.0}
            onChange={(v) =>
              onChange({ freeAreaRatio: Math.max(0.1, Math.min(1.0, v)) })
            }
          />
        </div>
      )}

      {/* Icepak Copy / Array Tool */}
      <CopyArrayBar objectId={obj.id} />
    </div>
  );
};

const CopyArrayBar: React.FC<{ objectId: string }> = ({ objectId }) => {
  const duplicateObject = useIcepakStore((s) => s.duplicateObject);
  const [dx, setDx] = React.useState(50);
  const [dy, setDy] = React.useState(0);
  const [dz, setDz] = React.useState(0);
  const [cnt, setCnt] = React.useState(1);

  return (
    <div className="pt-2 mt-2 border-t border-[#2e3440] space-y-1.5">
      <div className="text-[10px] font-semibold text-amber-300 uppercase">
        Nhân bản mảng (Copy / Array)
      </div>
      <div className="grid grid-cols-4 gap-1">
        <NumField label="ΔX" value={dx} onChange={setDx} />
        <NumField label="ΔY" value={dy} onChange={setDy} />
        <NumField label="ΔZ" value={dz} onChange={setDz} />
        <NumField label="SL" value={cnt} onChange={(v) => setCnt(Math.max(1, Math.round(v)))} />
      </div>
      <button
        onClick={() => duplicateObject(objectId, dx, dy, dz, cnt)}
        className="w-full py-1 rounded bg-[#262b33] hover:bg-[#313844] border border-[#3a4250] text-amber-300 text-[11px]"
      >
        + Copy / Nhân bản ({cnt} bản)
      </button>
    </div>
  );
};

const FieldRow: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <label className="block space-y-0.5">
    <span className="text-[11px] text-gray-400">{label}</span>
    {children}
  </label>
);

const TextInput: React.FC<{
  value: string;
  onChange: (v: string) => void;
}> = ({ value, onChange }) => (
  <input
    type="text"
    value={value}
    onChange={(e) => onChange(e.target.value)}
    className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200 focus:outline-none focus:border-amber-400"
  />
);

const NumField: React.FC<{
  label: string;
  value: number;
  onChange: (v: number) => void;
}> = ({ label, value, onChange }) => (
  <label className="block space-y-0.5">
    <span className="text-[10px] text-gray-400">{label}</span>
    <input
      type="number"
      step="any"
      value={Number.isFinite(value) ? value : 0}
      onChange={(e) => {
        const parsed = parseFloat(e.target.value);
        if (!Number.isNaN(parsed)) onChange(parsed);
      }}
      className="w-full bg-[#181b20] border border-[#343b46] rounded px-1.5 py-1 text-gray-200 focus:outline-none focus:border-amber-400"
    />
  </label>
);
