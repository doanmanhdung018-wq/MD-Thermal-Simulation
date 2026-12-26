import React, { useState } from 'react';
import {
  BarChart3,
  Box,
  ChevronDown,
  ChevronRight,
  Columns3,
  Cpu,
  Crosshair,
  Download,
  Eye,
  Fan,
  FileDown,
  Flame,
  FolderOpen,
  Grid,
  Layers,
  Pause,
  Play,
  Plus,
  Radio,
  Settings,
  Sliders,
  Square,
  Table,
  Trash2,
  Wind,
} from 'lucide-react';
import { useIcepakStore } from '../store/useIcepakStore';
import { AMBIENT_FLUIDS } from '../data/materials';
import { detectOverlappingPairs } from '../engine/mesher';
import { createZoomInProject } from '../engine/zoomIn';
import { saveTextFile, pickDirectoryHandle } from '../io/fileSaveHelper';
import { serializeIcepakProject } from '../io/projectFile';
import { ModelTree } from './ModelTree';
import { AxisUnitBar } from './AxisUnitBar';
import { fromMm, toMm } from '../utils/lengthUnits';
import { findOutOfCabinetItems } from '../utils/cabinetValidation';
import {
  AmbientFluidId,
  BoundaryConditionType,
  ConvectionMode,
  MeshMode,
  MeshRegionConfig,
  OverlapMode,
  OverlapRule,
  RadiationModel,
} from '../types/icepak';

interface LeftStageSidebarProps {
  onGenerateMesh: () => void;
  onRunActiveTrial: () => void;
  onRunAllTrials: () => void;
  onPauseSolver: () => void;
  onResumeSolver: () => void;
  onStopSolver: () => void;
  onExportSummaryCsv: () => void;
  onExportMonitorsCsv: () => void;
  onExportFieldCsv: (scope: '3D' | 'PlaneCut') => void;
  onOpenTrialsTable: () => void;
}

export const LeftStageSidebar: React.FC<LeftStageSidebarProps> = ({
  onGenerateMesh,
  onRunActiveTrial,
  onRunAllTrials,
  onPauseSolver,
  onResumeSolver,
  onStopSolver,
  onExportSummaryCsv,
  onExportMonitorsCsv,
  onExportFieldCsv,
  onOpenTrialsTable,
}) => {
  const {
    project,
    lessonMode,
    activeRibbonTab,
    meshData,
    postSettings,
    cameraView,
    showChartsOverlay,
    selectedChartIds,
    showTrialsCompare3D,
    compareTrialIds,
    downloadSettings,
    axisUnits,
    cabinetLocked,
    setCabinetLocked,
    addObject,
    addMonitorPoint,
    upsertOverlapRule,
    deleteOverlapRule,
    setProject,
    updateCabinet,
    updateMeshSettings,
    updateSolverSettings,
    updatePostSettings,
    setCameraView,
    setShowChartsOverlay,
    toggleChartId,
    setShowTrialsCompare3D,
    toggleCompareTrialId,
    updateDownloadSettings,
    setActiveTrial,
    addTrial,
    appendConsoleLog,
  } = useIcepakStore();
  const isReadOnly = lessonMode === 'view_result';

  const activeTrial = project.trials.find(
    (t) => t.id === project.activeTrialId,
  );
  const status = activeTrial?.results.status ?? 'Pending';
  const [zoomBox, setZoomBox] = useState({
    xMin: 40,
    xMax: 160,
    yMin: 30,
    yMax: 130,
    zMin: 0,
    zMax: 80,
  });
  const [overlapPanelOpen, setOverlapPanelOpen] = useState(false);
  const [newOverlapA, setNewOverlapA] = useState('');
  const [newOverlapB, setNewOverlapB] = useState('');

  // Stage 1: Modeling — Add Objects + Overlap Rules (A ∩ B) + Model Tree + Properties
  if (activeRibbonTab === 'Modeling') {
    const detectedPairs = detectOverlappingPairs(project.objects);
    const rules = project.overlapRules ?? [];
    const solidObjs = project.objects.filter(
      (o) => o.type !== 'fan' && o.type !== 'opening',
    );
    const selA = newOverlapA || solidObjs[0]?.id || '';
    const selB = newOverlapB || solidObjs[1]?.id || '';

    const createRuleForPair = (aId: string, bId: string, mode: OverlapMode = 'Custom') => {
      if (!aId || !bId || aId === bId) return;
      const exists = rules.find(
        (r) =>
          (r.objectAId === aId && r.objectBId === bId) ||
          (r.objectAId === bId && r.objectBId === aId),
      );
      if (exists) return;
      const rule: OverlapRule = {
        id: `ov_${Date.now()}`,
        objectAId: aId,
        objectBId: bId,
        mode,
        custom: {
          name: 'Overlap_Mat',
          kX: 50,
          kY: 50,
          kZ: 50,
          density: 2700,
          cp: 900,
          powerW: 0,
          color: '#f59e0b',
        },
      };
      upsertOverlapRule(rule);
      setOverlapPanelOpen(true);
    };

    const outOfCabinetIssues = findOutOfCabinetItems(project);
    const cab = project.cabinet;
    const mUnits = axisUnits.Modeling;
    const cabFaces = ['minX', 'maxX', 'minY', 'maxY', 'minZ', 'maxZ'] as const;

    return (
      <div className="h-full bg-[#20242b] text-xs overflow-y-auto">
        <div className="p-2 border-b border-[#343b46] bg-[#1b1f26] space-y-2">
          {cabinetLocked && outOfCabinetIssues.length > 0 && (
            <div className="p-2 rounded bg-rose-950/80 border border-rose-500 text-rose-200 text-[11px] space-y-1">
              <div className="font-semibold text-rose-300">
                ⚠ Lỗi: {outOfCabinetIssues.length} đối tượng nằm ngoài Cabinet!
              </div>
              <ul className="space-y-0.5 text-[10px] font-mono text-rose-200 max-h-24 overflow-y-auto">
                {outOfCabinetIssues.map((iss) => (
                  <li key={iss.id}>
                    • <strong>{iss.name}</strong>: {iss.reasons.join(', ')}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <CollapsibleGroup title="Cabinet (Tọa độ & 6 Mặt biên)" defaultOpen={false}>
            <div className="grid grid-cols-2 gap-1.5">
              <NumInput
                label={`X min (${mUnits.x})`}
                value={fromMm(cab.xMin, mUnits.x)}
                onChange={(v) => {
                  if (!cabinetLocked) updateCabinet({ xMin: toMm(v, mUnits.x) });
                }}
              />
              <NumInput
                label={`X max (${mUnits.x})`}
                value={fromMm(cab.xMax, mUnits.x)}
                onChange={(v) => {
                  if (!cabinetLocked) updateCabinet({ xMax: toMm(v, mUnits.x) });
                }}
              />
              <NumInput
                label={`Y min (${mUnits.y})`}
                value={fromMm(cab.yMin, mUnits.y)}
                onChange={(v) => {
                  if (!cabinetLocked) updateCabinet({ yMin: toMm(v, mUnits.y) });
                }}
              />
              <NumInput
                label={`Y max (${mUnits.y})`}
                value={fromMm(cab.yMax, mUnits.y)}
                onChange={(v) => {
                  if (!cabinetLocked) updateCabinet({ yMax: toMm(v, mUnits.y) });
                }}
              />
              <NumInput
                label={`Z min (${mUnits.z})`}
                value={fromMm(cab.zMin, mUnits.z)}
                onChange={(v) => {
                  if (!cabinetLocked) updateCabinet({ zMin: toMm(v, mUnits.z) });
                }}
              />
              <NumInput
                label={`Z max (${mUnits.z})`}
                value={fromMm(cab.zMax, mUnits.z)}
                onChange={(v) => {
                  if (!cabinetLocked) updateCabinet({ zMax: toMm(v, mUnits.z) });
                }}
              />
            </div>

            <div className="space-y-1 pt-1 border-t border-[#2e3440]">
              <div className="text-[10px] text-gray-400 font-medium">6 Mặt biên Cabinet</div>
              {cabFaces.map((f) => (
                <div key={f} className="flex items-center justify-between gap-2">
                  <span className="text-gray-400 w-12 uppercase text-[10px]">{f}</span>
                  <select
                    disabled={cabinetLocked}
                    value={cab.boundaries[f].type}
                    onChange={(e) =>
                      updateCabinet({
                        boundaries: {
                          ...cab.boundaries,
                          [f]: {
                            ...cab.boundaries[f],
                            type: e.target.value as BoundaryConditionType,
                          },
                        },
                      })
                    }
                    className="flex-1 bg-[#181b20] disabled:opacity-50 border border-[#343b46] rounded px-1.5 py-0.5 text-gray-200"
                  >
                    <option value="Opening">Opening (Thoáng khí)</option>
                    <option value="Wall">Wall (Vách trao đổi nhiệt)</option>
                    <option value="Insulated">Insulated (Cách nhiệt)</option>
                    <option value="Symmetry">Symmetry (Đối xứng)</option>
                  </select>
                </div>
              ))}
            </div>

            <div className="pt-1 flex items-center gap-1.5">
              {!cabinetLocked ? (
                <button
                  type="button"
                  onClick={() => {
                    setCabinetLocked(true);
                    appendConsoleLog(
                      `Đã áp dụng & khóa kích thước Cabinet [${cab.xMin}..${cab.xMax}, ${cab.yMin}..${cab.yMax}, ${cab.zMin}..${cab.zMax}] mm.`,
                    );
                  }}
                  className="w-full py-1.5 px-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  ✓ Áp dụng Cabinet (Khóa kích thước)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCabinetLocked(false)}
                  className="w-full py-1.5 px-2 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400 text-amber-200 font-semibold"
                >
                  🔒 Đã áp dụng Cabinet — Bấm để sửa lại
                </button>
              )}
            </div>
          </CollapsibleGroup>

          <CollapsibleGroup title="Thêm linh kiện (Modeling)" defaultOpen={false}>
            {isReadOnly ? (
              <div className="text-[11px] text-amber-300 bg-amber-950/60 border border-amber-500/40 rounded p-2">
                Chế độ Xem kết quả — Không cho phép thêm/sửa khối.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-1">
                  <SmallBtn icon={<Layers className="w-3 h-3 text-emerald-400" />} label="+ PCB" onClick={() => addObject('pcb')} />
                  <SmallBtn icon={<Box className="w-3 h-3 text-slate-300" />} label="+ Block" onClick={() => addObject('block')} />
                  <SmallBtn icon={<Flame className="w-3 h-3 text-orange-400" />} label="+ Source" onClick={() => addObject('source')} />
                  <SmallBtn icon={<Cpu className="w-3 h-3 text-amber-300" />} label="+ Heatsink" onClick={() => addObject('heatsink')} />
                  <SmallBtn icon={<Fan className="w-3 h-3 text-sky-400" />} label="+ Fan" onClick={() => addObject('fan')} />
                  <SmallBtn icon={<Wind className="w-3 h-3 text-cyan-300" />} label="+ Opening" onClick={() => addObject('opening')} />
                </div>
                <button
                  onClick={addMonitorPoint}
                  className="mt-1 w-full flex items-center justify-center gap-1.5 px-2 py-1 rounded bg-[#262b33] hover:bg-[#313844] border border-[#343b46] text-rose-300"
                >
                  <Radio className="w-3 h-3" /> + Thêm Điểm đo (Monitor Point)
                </button>
              </>
            )}
          </CollapsibleGroup>

          {/* Overlap / Intersection Configuration (Khối A đặt trong Khối B) */}
          <div className="mt-1.5">
            <CollapsibleGroup title="Đơn vị trục tọa độ (X / Y / Z)" defaultOpen={false}>
              <AxisUnitBar stage="Modeling" compact />
            </CollapsibleGroup>
          </div>
          <button
            onClick={() => setOverlapPanelOpen((v) => !v)}
            className="mt-1.5 w-full flex items-center justify-between px-2 py-1 rounded bg-[#241e2f] hover:bg-[#2f2740] border border-purple-500/45 text-purple-200 text-[11px]"
          >
            <span className="font-medium">Vùng giao nhau (A ∩ B)</span>
            <span className="font-mono text-[10px] px-1.5 rounded bg-purple-500/25 text-purple-200">
              {rules.length > 0 ? `${rules.length} luật` : `${detectedPairs.length} cặp`} {overlapPanelOpen ? '▾' : '▸'}
            </span>
          </button>

          {overlapPanelOpen && (
            <div className="mt-1.5 p-2 rounded bg-[#14171c] border border-purple-500/40 space-y-2 max-h-56 overflow-y-auto">
              <div className="text-[10px] text-gray-400 leading-snug">
                Khi khối A nằm trong / giao khối B, chọn phần giao dùng đặc tính A, B hoặc nhập đặc tính mới.
              </div>

              {/* Manual pair selector */}
              {solidObjs.length >= 2 && (
                <div className="space-y-1">
                  <div className="grid grid-cols-2 gap-1">
                    <select
                      value={selA}
                      onChange={(e) => setNewOverlapA(e.target.value)}
                      className="bg-[#181b20] border border-[#343b46] rounded px-1 py-0.5 text-[10px] text-gray-200"
                    >
                      {solidObjs.map((o) => (
                        <option key={o.id} value={o.id}>
                          A: {o.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={selB}
                      onChange={(e) => setNewOverlapB(e.target.value)}
                      className="bg-[#181b20] border border-[#343b46] rounded px-1 py-0.5 text-[10px] text-gray-200"
                    >
                      {solidObjs.map((o) => (
                        <option key={o.id} value={o.id}>
                          B: {o.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    onClick={() => createRuleForPair(selA, selB, 'Custom')}
                    className="w-full py-1 rounded bg-purple-600/30 hover:bg-purple-600/50 border border-purple-400/50 text-purple-200 text-[10px] font-medium"
                  >
                    + Thiết lập vùng giao (A ∩ B)
                  </button>
                </div>
              )}

              {/* Auto-detected overlapping pairs */}
              {detectedPairs.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-[#262b33]">
                  <div className="text-[10px] text-amber-300 font-medium">
                    Phát hiện tự động ({detectedPairs.length}):
                  </div>
                  {detectedPairs.map((pair) => {
                    const hasRule = rules.some(
                      (r) =>
                        (r.objectAId === pair.objectA.id && r.objectBId === pair.objectB.id) ||
                        (r.objectAId === pair.objectB.id && r.objectBId === pair.objectA.id),
                    );
                    if (hasRule) return null;
                    return (
                      <div
                        key={`${pair.objectA.id}_${pair.objectB.id}`}
                        className="flex items-center justify-between gap-1 bg-[#1b1f26] px-1.5 py-1 rounded text-[10px]"
                      >
                        <span className="truncate text-gray-300">
                          {pair.objectA.name} ∩ {pair.objectB.name}
                        </span>
                        <button
                          onClick={() => createRuleForPair(pair.objectA.id, pair.objectB.id, 'Custom')}
                          className="shrink-0 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200"
                        >
                          Cấu hình
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Configured Overlap Rules */}
              {rules.map((rule) => {
                const nameA = project.objects.find((o) => o.id === rule.objectAId)?.name ?? rule.objectAId;
                const nameB = project.objects.find((o) => o.id === rule.objectBId)?.name ?? rule.objectBId;
                const custom = rule.custom ?? {
                  name: 'Overlap_Mat',
                  kX: 50,
                  kY: 50,
                  kZ: 50,
                  density: 2700,
                  cp: 900,
                  powerW: 0,
                  color: '#f59e0b',
                };
                return (
                  <div
                    key={rule.id}
                    className="bg-[#181b20] border border-purple-500/35 rounded p-1.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-semibold text-purple-200 truncate">
                        {nameA} ∩ {nameB}
                      </span>
                      <button
                        onClick={() => deleteOverlapRule(rule.id)}
                        className="text-rose-400 hover:text-rose-300"
                        title="Xóa quy tắc giao"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <select
                      value={rule.mode}
                      onChange={(e) =>
                        upsertOverlapRule({
                          ...rule,
                          mode: e.target.value as OverlapMode,
                          custom,
                        })
                      }
                      className="w-full bg-[#12151a] border border-[#343b46] rounded px-1.5 py-0.5 text-[10px] text-amber-200"
                    >
                      <option value="UseA">Dùng đặc tính Khối A ({nameA})</option>
                      <option value="UseB">Dùng đặc tính Khối B ({nameB})</option>
                      <option value="Custom">Đặc tính mới (Tự nhập số liệu)</option>
                    </select>
                    {rule.mode === 'Custom' && (
                      <div className="space-y-1 pt-1 border-t border-[#262b33]">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={custom.name}
                            onChange={(e) =>
                              upsertOverlapRule({
                                ...rule,
                                custom: { ...custom, name: e.target.value },
                              })
                            }
                            placeholder="Tên vật liệu vùng giao"
                            className="flex-1 bg-[#12151a] border border-[#343b46] rounded px-1.5 py-0.5 text-[10px] text-gray-200"
                          />
                          <input
                            type="color"
                            value={custom.color ?? '#f59e0b'}
                            onChange={(e) =>
                              upsertOverlapRule({
                                ...rule,
                                custom: { ...custom, color: e.target.value },
                              })
                            }
                            className="w-6 h-5 rounded bg-[#12151a] border border-[#343b46] cursor-pointer"
                            title="Màu hiển thị vùng giao"
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          <NumInput
                            label="kX"
                            value={custom.kX}
                            onChange={(v) =>
                              upsertOverlapRule({
                                ...rule,
                                custom: { ...custom, kX: Math.max(0.01, v) },
                              })
                            }
                          />
                          <NumInput
                            label="kY"
                            value={custom.kY}
                            onChange={(v) =>
                              upsertOverlapRule({
                                ...rule,
                                custom: { ...custom, kY: Math.max(0.01, v) },
                              })
                            }
                          />
                          <NumInput
                            label="kZ"
                            value={custom.kZ}
                            onChange={(v) =>
                              upsertOverlapRule({
                                ...rule,
                                custom: { ...custom, kZ: Math.max(0.01, v) },
                              })
                            }
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          <NumInput
                            label="ρ (kg/m³)"
                            value={custom.density}
                            onChange={(v) =>
                              upsertOverlapRule({
                                ...rule,
                                custom: { ...custom, density: Math.max(1, v) },
                              })
                            }
                          />
                          <NumInput
                            label="Cp"
                            value={custom.cp}
                            onChange={(v) =>
                              upsertOverlapRule({
                                ...rule,
                                custom: { ...custom, cp: Math.max(1, v) },
                              })
                            }
                          />
                          <NumInput
                            label="Power (W)"
                            value={custom.powerW ?? 0}
                            onChange={(v) =>
                              upsertOverlapRule({
                                ...rule,
                                custom: { ...custom, powerW: Math.max(0, v) },
                              })
                            }
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="pb-4">
          <div className="px-2.5 py-1 bg-[#181b20] border-b border-[#2e3440] text-[10px] text-gray-400">
            Bấm vào một khối bên dưới để mở bảng <strong>Properties / Details</strong> ở phía dưới màn hình.
          </div>
          <div>
            <ModelTree />
          </div>
        </div>
      </div>
    );
  }

  // Stage 2: Environment — Fluid Medium, Temp, Convection, Radiation, Gravity, Wind
  if (activeRibbonTab === 'Environment') {
    const s = project.solverSettings;
    return (
      <div className="h-full bg-[#20242b] text-xs overflow-y-auto p-3 space-y-2.5">
        <CollapsibleGroup title="Môi trường xung quanh (Basic Parameters)" defaultOpen={false}>

        <Field label="Môi trường chất lưu (Ambient Medium)">
          <select
            value={s.ambientFluid ?? 'air'}
            onChange={(e) =>
              updateSolverSettings({
                ambientFluid: e.target.value as AmbientFluidId,
              })
            }
            className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
          >
            {AMBIENT_FLUIDS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid grid-cols-2 gap-2">
          <NumInput
            label="Nhiệt độ môi trường (°C)"
            value={s.ambientTempC}
            onChange={(v) => updateSolverSettings({ ambientTempC: v })}
          />
          <NumInput
            label="Độ cao Altitude (m)"
            value={s.altitudeM ?? 0}
            onChange={(v) => {
              const alt = Math.max(0, v);
              const press = Math.round(
                101325 * Math.pow(Math.max(0.1, 1 - 2.25577e-5 * alt), 5.25588),
              );
              updateSolverSettings({ altitudeM: alt, ambientPressurePa: press });
            }}
          />
        </div>

        <Field label="Chế độ Đối lưu (Convection)">
          <select
            value={s.convectionMode ?? 'Mixed'}
            onChange={(e) =>
              updateSolverSettings({
                convectionMode: e.target.value as ConvectionMode,
              })
            }
            className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
          >
            <option value="Forced">Forced Convection (Đối lưu cưỡng bức)</option>
            <option value="Natural">Natural Convection (Đối lưu tự nhiên)</option>
            <option value="Mixed">Mixed Convection (Hỗn hợp)</option>
          </select>
        </Field>

        <div className="space-y-1">
          <div className="text-[11px] text-gray-400">Tốc độ gió môi trường (m/s)</div>
          <div className="grid grid-cols-3 gap-1.5">
            <NumInput
              label="Wind X"
              value={s.ambientWindMs?.x ?? 0}
              onChange={(v) =>
                updateSolverSettings({
                  ambientWindMs: { ...(s.ambientWindMs ?? { x: 0, y: 0, z: 0 }), x: v },
                })
              }
            />
            <NumInput
              label="Wind Y"
              value={s.ambientWindMs?.y ?? 0}
              onChange={(v) =>
                updateSolverSettings({
                  ambientWindMs: { ...(s.ambientWindMs ?? { x: 0, y: 0, z: 0 }), y: v },
                })
              }
            />
            <NumInput
              label="Wind Z"
              value={s.ambientWindMs?.z ?? 0}
              onChange={(v) =>
                updateSolverSettings({
                  ambientWindMs: { ...(s.ambientWindMs ?? { x: 0, y: 0, z: 0 }), z: v },
                })
              }
            />
          </div>
        </div>

        <div className="pt-2 border-t border-[#2e3440] space-y-2">
          <label className="flex items-center gap-2 text-amber-300 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={s.gravityEnabled}
              onChange={(e) =>
                updateSolverSettings({ gravityEnabled: e.target.checked })
              }
            />
            Bật Trọng lực (Gravity Vector m/s²)
          </label>
          {s.gravityEnabled && (
            <div className="grid grid-cols-3 gap-1.5">
              <NumInput
                label="gX"
                value={s.gravityVector?.x ?? 0}
                onChange={(v) =>
                  updateSolverSettings({
                    gravityVector: { ...(s.gravityVector ?? { x: 0, y: 0, z: -9.81 }), x: v },
                  })
                }
              />
              <NumInput
                label="gY"
                value={s.gravityVector?.y ?? 0}
                onChange={(v) =>
                  updateSolverSettings({
                    gravityVector: { ...(s.gravityVector ?? { x: 0, y: 0, z: -9.81 }), y: v },
                  })
                }
              />
              <NumInput
                label="gZ"
                value={s.gravityVector?.z ?? -9.81}
                onChange={(v) =>
                  updateSolverSettings({
                    gravityVector: { ...(s.gravityVector ?? { x: 0, y: 0, z: -9.81 }), z: v },
                  })
                }
              />
            </div>
          )}
        </div>
        </CollapsibleGroup>

        <CollapsibleGroup title="Bức xạ nhiệt & Mô hình rối" defaultOpen={false}>
          <Field label="Bức xạ nhiệt (Radiation Model)">
            <select
              value={s.radiationModel ?? 'S2S'}
              onChange={(e) =>
                updateSolverSettings({
                  radiationModel: e.target.value as RadiationModel,
                })
              }
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
            >
              <option value="S2S">Surface-to-Surface (S2S)</option>
              <option value="DO">Discrete Ordinates (DO)</option>
              <option value="RayTracing">Ray Tracing (RT)</option>
              <option value="Off">Off (Tắt bức xạ)</option>
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <NumInput
              label="Emissivity ε"
              value={s.surfaceEmissivity ?? 0.85}
              onChange={(v) =>
                updateSolverSettings({ surfaceEmissivity: Math.max(0, Math.min(1, v)) })
              }
            />
            <Field label="Mô hình rối">
              <select
                value={s.turbulenceModel}
                onChange={(e) =>
                  updateSolverSettings({
                    turbulenceModel: e.target.value as 'ZeroEquation' | 'KEpsilon' | 'Laminar',
                  })
                }
                className="w-full bg-[#181b20] border border-[#343b46] rounded px-1.5 py-1 text-gray-200"
              >
                <option value="ZeroEquation">Zero-Eq</option>
                <option value="KEpsilon">k-ε</option>
                <option value="Laminar">Laminar</option>
              </select>
            </Field>
          </div>
        </CollapsibleGroup>
      </div>
    );
  }

  // Stage 3: Meshing — Mesh Modes, Global Mesh Params, Assemblies (Non-Conformal Mesh Regions), Quality Stats
  if (activeRibbonTab === 'Meshing') {
    const ms = project.meshSettings;
    const regions = ms.regions ?? [];
    const meshUnits = axisUnits.Meshing;

    const addAssembly = () => {
      const idx = regions.length + 1;
      const newReg: MeshRegionConfig = {
        id: `asm_${Date.now()}_${idx}`,
        name: `Assembly_${idx}`,
        enabled: true,
        objectIds: project.objects.slice(0, 2).map((o) => o.id),
        slackMm: { x: 10, y: 10, z: 8 },
        maxCellSizeMm: 5,
        multiLevel: 2,
      };
      updateMeshSettings({ regions: [...regions, newReg] });
    };

    return (
      <div className="h-full bg-[#20242b] text-xs overflow-y-auto p-3 space-y-2.5">
        <SectionTitle title="Chia lưới & Nhóm Assembly" />

        <div className="grid grid-cols-2 gap-1.5">
          <button
            data-guide="btn-generate-mesh"
            onClick={onGenerateMesh}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded bg-amber-500/25 hover:bg-amber-500/35 border border-amber-500 text-amber-200 font-semibold"
          >
            <Grid className="w-3.5 h-3.5" /> Generate Mesh
          </button>
          <button
            onClick={() => updateMeshSettings({ showMesh: !ms.showMesh })}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded bg-[#262b33] hover:bg-[#313844] border border-[#343b46] text-sky-300"
          >
            <Eye className="w-3.5 h-3.5" /> {ms.showMesh ? 'Ẩn lưới' : 'Hiện lưới'}
          </button>
        </div>

        {/* Mesh Quality Stats */}
        {meshData && (
          <div className="bg-[#14171c] border border-[#2e3440] rounded p-2 space-y-1 text-[11px]">
            <div className="font-semibold text-sky-300">
              Thông số lưới ({meshData.meshMode})
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Tổng số phần tử:</span>
              <span className="font-mono text-amber-300">
                {meshData.totalCombinedCells.toLocaleString()} cells
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Lưới nền / Assemblies:</span>
              <span className="font-mono">
                {meshData.totalCells.toLocaleString()} / {meshData.subRegions.length} nhóm
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Min / Max Cell:</span>
              <span className="font-mono">
                {meshData.quality.minCellSizeMm} / {meshData.quality.maxCellSizeMm} mm
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Max Aspect Ratio / Align:</span>
              <span className="font-mono">
                {meshData.quality.maxAspectRatio} / {meshData.quality.faceAlignment}
              </span>
            </div>
            {meshData.quality.warnings.length > 0 && (
              <div className="mt-1.5 pt-1.5 border-t border-amber-500/40 text-[10px] text-amber-300 space-y-0.5">
                {meshData.quality.warnings.slice(0, 3).map((w, wi) => (
                  <div key={wi}>⚠ {w}</div>
                ))}
              </div>
            )}
          </div>
        )}

        <CollapsibleGroup title="Chế độ & Thông số Chia lưới" defaultOpen={false}>
          <AxisUnitBar stage="Meshing" compact />
          <Field label="Chế độ chia lưới (Meshing Mode)">
          <select
            value={ms.meshMode ?? 'NonConformal'}
            onChange={(e) =>
              updateMeshSettings({ meshMode: e.target.value as MeshMode })
            }
            className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
          >
            <option value="Uniform">Uniform (Structured Đều toàn miền)</option>
            <option value="Conformal">Conformal (Global 1-to-1)</option>
            <option value="NonConformal">Non-Conformal (Assemblies + Slack)</option>
            <option value="MultiLevel">Multi-Level (Octree Buffer Layers)</option>
            <option value="CutCell">Cut-Cell (Boundary Inflation)</option>
            <option value="HexCore">Hex-Core (Wake Refinement + Tight Grading)</option>
            <option value="BoundaryLayer">Boundary-Layer (3-Layer Wall O-Grid)</option>
            <option value="DualAdaptive">Dual-Adaptive (Auto Heat-Source Regions)</option>
          </select>
          <div className="mt-1 text-[10px] text-gray-400 leading-snug">
            {ms.meshMode === 'Uniform' && 'Lưới cấu trúc đều toàn miền, bỏ qua bám cạnh linh kiện.'}
            {ms.meshMode === 'Conformal' && 'Lưới 1-1 bám khít mọi mặt linh kiện & cánh tản nhiệt.'}
            {(ms.meshMode === 'NonConformal' || !ms.meshMode) && 'Lưới nền thô + vùng lưới mịn độc lập cho từng Assembly.'}
            {ms.meshMode === 'MultiLevel' && 'Chia tầng Octree nhiều cấp + lớp đệm chuyển tiếp.'}
            {ms.meshMode === 'CutCell' && 'Chèn lớp biên sát bề mặt rắn để giải gradient nhiệt/vận tốc.'}
            {ms.meshMode === 'HexCore' && 'Lõi mịn theo Assembly + kéo mịn vùng dòng wake sau quạt.'}
            {ms.meshMode === 'BoundaryLayer' && '3 lớp lưới biên phân cấp hình học quanh mọi bề mặt rắn.'}
            {ms.meshMode === 'DualAdaptive' && 'Tự động tạo vùng lưới mịn quanh mọi nguồn nhiệt & chip.'}
          </div>
        </Field>

        <Field label="Mật độ lưới (Resolution)">
          <div className="grid grid-cols-3 gap-1">
            {(['Coarse', 'Normal', 'Fine'] as const).map((r) => (
              <button
                key={r}
                onClick={() =>
                  updateMeshSettings({
                    resolution: r,
                    maxCellSizeMm: r === 'Coarse' ? 18 : r === 'Normal' ? 14 : 8,
                  })
                }
                className={`py-1 rounded border ${
                  ms.resolution === r
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-[#181b20] border-[#343b46] text-gray-300'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-1.5">
          <NumInput
            label={`Global Max (${meshUnits.x})`}
            value={fromMm(ms.maxCellSizeMm, meshUnits.x)}
            onChange={(v) => updateMeshSettings({ maxCellSizeMm: Math.max(2, toMm(v, meshUnits.x)) })}
          />
          <NumInput
            label={`Global Min (${meshUnits.x})`}
            value={fromMm(ms.minCellSizeMm, meshUnits.x)}
            onChange={(v) => updateMeshSettings({ minCellSizeMm: Math.max(0.5, toMm(v, meshUnits.x)) })}
          />
          <NumInput
            label="Max Size Ratio"
            value={ms.maxSizeRatio ?? 1.8}
            onChange={(v) => updateMeshSettings({ maxSizeRatio: Math.max(1.1, Math.min(2.5, v)) })}
          />
          <NumInput
            label="Buffer Layers"
            value={ms.bufferLayers ?? 2}
            onChange={(v) => updateMeshSettings({ bufferLayers: Math.max(1, Math.min(5, Math.round(v))) })}
          />
        </div>

        <label className="flex items-center gap-2 text-gray-300">
          <input
            type="checkbox"
            checked={ms.autoDetectRegions ?? true}
            onChange={(e) => updateMeshSettings({ autoDetectRegions: e.target.checked })}
          />
          Tự động tạo Assembly cho Heatsink
        </label>
        </CollapsibleGroup>

        {/* Assemblies / Non-Conformal Mesh Regions */}
        <CollapsibleGroup title="Nhóm Assembly (Mesh Separately)" defaultOpen={false}>
          <div className="flex items-center justify-end">
            <button
              onClick={addAssembly}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-purple-600/30 hover:bg-purple-600/50 border border-purple-400/50 text-purple-200 text-[11px]"
            >
              <Plus className="w-3 h-3" /> Tạo Assembly
            </button>
          </div>

          {regions.map((reg, idx) => (
            <div
              key={reg.id}
              className="bg-[#181b20] border border-[#343b46] rounded p-2 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-1">
                <input
                  type="text"
                  value={reg.name}
                  onChange={(e) => {
                    const next = [...regions];
                    next[idx] = { ...reg, name: e.target.value };
                    updateMeshSettings({ regions: next });
                  }}
                  className="flex-1 bg-[#12151a] border border-[#343b46] rounded px-1.5 py-0.5 text-purple-200"
                />
                <input
                  type="checkbox"
                  checked={reg.enabled}
                  title="Bật Mesh Separately"
                  onChange={(e) => {
                    const next = [...regions];
                    next[idx] = { ...reg, enabled: e.target.checked };
                    updateMeshSettings({ regions: next });
                  }}
                />
                <button
                  onClick={() =>
                    updateMeshSettings({
                      regions: regions.filter((r) => r.id !== reg.id),
                    })
                  }
                  className="text-rose-400 hover:text-rose-300 p-0.5"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>

              <div className="flex items-center justify-between text-[10px] text-gray-400">
                <span>Slack vùng lưới (mm)</span>
                <button
                  onClick={() => {
                    const next = [...regions];
                    next[idx] = { ...reg, slackMm: { x: 0, y: 0, z: 0 } };
                    updateMeshSettings({ regions: next });
                  }}
                  className="px-1.5 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300"
                  title="Đặt Zero Slack (0, 0, 0 mm) để tránh tràn lưới sang vùng khác (Ch. 22)"
                >
                  Zero Slack (0,0,0)
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <NumInput
                  label={`Slack X (${meshUnits.x})`}
                  value={fromMm(reg.slackMm.x, meshUnits.x)}
                  onChange={(v) => {
                    const next = [...regions];
                    next[idx] = { ...reg, slackMm: { ...reg.slackMm, x: Math.max(0, toMm(v, meshUnits.x)) } };
                    updateMeshSettings({ regions: next });
                  }}
                />
                <NumInput
                  label={`Slack Y (${meshUnits.y})`}
                  value={fromMm(reg.slackMm.y, meshUnits.y)}
                  onChange={(v) => {
                    const next = [...regions];
                    next[idx] = { ...reg, slackMm: { ...reg.slackMm, y: Math.max(0, toMm(v, meshUnits.y)) } };
                    updateMeshSettings({ regions: next });
                  }}
                />
                <NumInput
                  label={`Slack Z (${meshUnits.z})`}
                  value={fromMm(reg.slackMm.z, meshUnits.z)}
                  onChange={(v) => {
                    const next = [...regions];
                    next[idx] = { ...reg, slackMm: { ...reg.slackMm, z: Math.max(0, toMm(v, meshUnits.z)) } };
                    updateMeshSettings({ regions: next });
                  }}
                />
              </div>
              <div className="grid grid-cols-2 gap-1">
                <NumInput
                  label={`Local Max (${meshUnits.x})`}
                  value={fromMm(reg.maxCellSizeMm, meshUnits.x)}
                  onChange={(v) => {
                    const next = [...regions];
                    next[idx] = { ...reg, maxCellSizeMm: Math.max(1, toMm(v, meshUnits.x)) };
                    updateMeshSettings({ regions: next });
                  }}
                />
                <NumInput
                  label="Multi-Level (1-4)"
                  value={reg.multiLevel}
                  onChange={(v) => {
                    const next = [...regions];
                    next[idx] = { ...reg, multiLevel: Math.max(1, Math.min(4, Math.round(v))) };
                    updateMeshSettings({ regions: next });
                  }}
                />
              </div>

              <div className="pt-1 border-t border-[#262b33]">
                <div className="text-[10px] text-gray-400 mb-1">
                  Linh kiện trong Assembly:
                </div>
                <div className="max-h-24 overflow-y-auto space-y-0.5">
                  {project.objects.map((o) => {
                    const checked = reg.objectIds.includes(o.id);
                    return (
                      <label key={o.id} className="flex items-center gap-1.5 text-[11px] text-gray-300">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = [...regions];
                            const ids = e.target.checked
                              ? [...reg.objectIds, o.id]
                              : reg.objectIds.filter((id) => id !== o.id);
                            next[idx] = { ...reg, objectIds: ids };
                            updateMeshSettings({ regions: next });
                          }}
                        />
                        <span className="truncate">{o.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </CollapsibleGroup>
      </div>
    );
  }

  // Stage 4: Solve, Convergence Criteria & Parametric Trials
  if (activeRibbonTab === 'Solve' || activeRibbonTab === 'Trials') {
    const s = project.solverSettings;
    return (
      <div className="h-full bg-[#20242b] text-xs overflow-y-auto p-3 space-y-2.5">
        <SectionTitle title="Giải, Hội tụ & Parametric Trials" />

        <div className="space-y-1.5">
          <button
            data-guide="btn-run-solver"
            onClick={onRunActiveTrial}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
          >
            <Play className="w-4 h-4" />
            Giải Trial hiện tại ({activeTrial?.name ?? 'Trial'})
          </button>
          <div className="grid grid-cols-3 gap-1">
            <button
              onClick={onPauseSolver}
              disabled={status !== 'Running'}
              className="flex items-center justify-center gap-1 py-1.5 rounded bg-amber-600/80 disabled:opacity-40 text-white"
            >
              <Pause className="w-3.5 h-3.5" /> Pause
            </button>
            <button
              onClick={onResumeSolver}
              disabled={status !== 'Paused'}
              className="flex items-center justify-center gap-1 py-1.5 rounded bg-sky-600 disabled:opacity-40 text-white"
            >
              <Play className="w-3.5 h-3.5" /> Resume
            </button>
            <button
              onClick={onStopSolver}
              disabled={status !== 'Running' && status !== 'Paused'}
              className="flex items-center justify-center gap-1 py-1.5 rounded bg-rose-600/80 disabled:opacity-40 text-white"
            >
              <Square className="w-3.5 h-3.5" /> Stop
            </button>
          </div>
        </div>

        <CollapsibleGroup title={`Parametric / Trials (${project.trials.length} kịch bản)`} defaultOpen={false}>
          <Field label="Chọn Trial đang thao tác">
            <select
              value={project.activeTrialId}
              onChange={(e) => setActiveTrial(e.target.value)}
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-sky-300"
            >
              {project.trials.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.results.status})
                </option>
              ))}
            </select>
          </Field>
          <button
            onClick={onRunAllTrials}
            className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-sky-600/30 hover:bg-sky-600/50 border border-sky-400/60 text-sky-200 font-semibold"
          >
            <Play className="w-3.5 h-3.5" /> Chạy tất cả Trials (Batch)
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => {
                addTrial();
                onOpenTrialsTable();
              }}
              className="flex items-center justify-center gap-1 py-1.5 rounded bg-[#262b33] hover:bg-[#313844] border border-[#343b46] text-amber-300"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm Trial mới
            </button>
            <button
              onClick={onOpenTrialsTable}
              className="flex items-center justify-center gap-1 py-1.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 text-amber-200 font-medium"
            >
              <Table className="w-3.5 h-3.5" /> Xem bảng Trials
            </button>
          </div>
        </CollapsibleGroup>

        {/* ANSYS Solver & Discretization Selection */}
        <CollapsibleGroup title="Bộ giải CFD / Nhiệt (ANSYS Solver)" defaultOpen={false}>
          <Field label="Chế độ thời gian">
            <select
              value={s.mode}
              onChange={(e) =>
                updateSolverSettings({
                  mode: e.target.value as 'SteadyState' | 'Transient',
                })
              }
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
            >
              <option value="SteadyState">Steady-State (Ổn định)</option>
              <option value="Transient">Transient (Không ổn định theo thời gian)</option>
            </select>
          </Field>

          <Field label="Ghép Áp suất – Vận tốc (Pressure-Velocity)">
            <select
              value={s.solutionScheme === 'Sequential' ? 'SIMPLE' : (s.solutionScheme ?? 'SIMPLE')}
              onChange={(e) =>
                updateSolverSettings({
                  solutionScheme: e.target.value as
                    | 'SIMPLE'
                    | 'SIMPLEC'
                    | 'PISO'
                    | 'Coupled',
                })
              }
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-sky-200"
            >
              <option value="SIMPLE">SIMPLE (Chuẩn Icepak / Fluent)</option>
              <option value="SIMPLEC">SIMPLEC (Consistent — Hội tụ nhanh)</option>
              <option value="PISO">PISO (2-pass Correction — Transient/Xoáy)</option>
              <option value="Coupled">Coupled (Ghép chặt P–V–T đồng thời)</option>
            </select>
          </Field>

          <Field label="Bộ giải Nhiệt độ (Energy / Thermal Solver)">
            <select
              value={s.thermalSolver ?? 'GaussSeidel_ACM'}
              onChange={(e) =>
                updateSolverSettings({
                  thermalSolver: e.target.value as
                    | 'GaussSeidel_ACM'
                    | 'RedBlack_SOR'
                    | 'LineTDMA'
                    | 'BiCGSTAB'
                    | 'CG_PCG'
                    | 'GMRES',
                })
              }
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-amber-200"
            >
              <option value="GaussSeidel_ACM">Gauss–Seidel SOR + 2-Level ACM (Mặc định Icepak)</option>
              <option value="RedBlack_SOR">Red–Black Checkerboard SOR (Khử nhiễu đối xứng)</option>
              <option value="LineTDMA">Line-by-Line TDMA / ADI (Vây mỏng & PCB dị hướng)</option>
              <option value="BiCGSTAB">BiCGSTAB (Krylov — Đối lưu mạnh bất đối xứng)</option>
              <option value="CG_PCG">Conjugate Gradient PCG (Dẫn nhiệt đối xứng)</option>
              <option value="GMRES">GMRES(4) (Krylov tổng quát — Bức xạ & Joule)</option>
            </select>
            <div className="mt-1 text-[10px] text-gray-400 leading-snug">
              {(s.thermalSolver === 'GaussSeidel_ACM' || !s.thermalSolver) &&
                'Lặp Gauss–Seidel kết hợp hiệu chỉnh đa lưới cộng (ACM) cho bài toán CHT.'}
              {s.thermalSolver === 'RedBlack_SOR' &&
                'Tách ô chẵn/lẻ bàn cờ giúp khử sai số tần số cao đồng đều theo cả 3 trục.'}
              {s.thermalSolver === 'LineTDMA' &&
                'Giải trực tiếp ma trận 3 đường chéo từng hàng X/Y/Z (thuật toán Thomas ADI).'}
              {s.thermalSolver === 'BiCGSTAB' &&
                'Phương pháp Krylov BiCGSTAB tiền điều kiện Jacobi cho đối lưu cưỡng bức mạnh.'}
              {s.thermalSolver === 'CG_PCG' &&
                'Gradient liên hợp tiền điều kiện Jacobi tối ưu cho dẫn nhiệt rắn & đối lưu yếu.'}
              {s.thermalSolver === 'GMRES' &&
                'Tối thiểu hóa phần dư tổng quát Arnoldi–GMRES cho phi tuyến bức xạ & Joule.'}
            </div>
          </Field>

          <Field label="Sơ đồ Rời rạc hóa (Discretization)">
            <select
              value={s.discretizationScheme ?? 'FirstOrderUpwind'}
              onChange={(e) =>
                updateSolverSettings({
                  discretizationScheme: e.target.value as
                    | 'FirstOrderUpwind'
                    | 'SecondOrderUpwind'
                    | 'BodyForceWeighted',
                })
              }
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-gray-200"
            >
              <option value="FirstOrderUpwind">First-Order Upwind (Ổn định)</option>
              <option value="SecondOrderUpwind">Second-Order Upwind (TVD Bậc 2)</option>
              <option value="BodyForceWeighted">Body-Force Weighted (Trọng lực mạnh)</option>
            </select>
          </Field>

          <Field label="Mô hình Nhiễu loạn (Turbulence)">
            <select
              value={s.turbulenceModel ?? 'ZeroEquation'}
              onChange={(e) =>
                updateSolverSettings({
                  turbulenceModel: e.target.value as
                    | 'ZeroEquation'
                    | 'KEpsilon'
                    | 'Laminar',
                })
              }
              className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-emerald-200"
            >
              <option value="ZeroEquation">Zero-Equation (Prandtl Mixing-Length)</option>
              <option value="KEpsilon">Standard k–ε (2 Phương trình vận chuyển)</option>
              <option value="Laminar">Laminar (Chảy tầng, μ_t = 0)</option>
            </select>
          </Field>

        <NumInput
          label="Số vòng lặp tối đa (Max Iterations)"
          value={s.maxIterations}
          onChange={(v) => updateSolverSettings({ maxIterations: Math.max(10, Math.round(v)) })}
        />

        {s.mode === 'Transient' && (
          <div className="grid grid-cols-2 gap-1.5">
            <NumInput
              label="Total Time (s)"
              value={s.totalTimeS}
              onChange={(v) => updateSolverSettings({ totalTimeS: Math.max(1, v) })}
            />
            <NumInput
              label="Time Step Δt (s)"
              value={s.timeStepS}
              onChange={(v) => updateSolverSettings({ timeStepS: Math.max(0.1, v) })}
            />
          </div>
        )}
        </CollapsibleGroup>

        <CollapsibleGroup title="Điều kiện Hội tụ (Convergence Criteria)" defaultOpen={false}>

          <ConvergenceCriterionInput
            label="Hội tụ Nhiệt (Energy Residual)"
            value={s.convergenceTol}
            accentClass="text-amber-300"
            suggestions={[
              { val: 1e-4, label: '1e-4 (Nhanh)' },
              { val: 1e-6, label: '1e-6 (Chuẩn)' },
              { val: 1e-7, label: '1e-7 (Mặc định)' },
            ]}
            onChange={(val) => updateSolverSettings({ convergenceTol: val })}
          />

          <ConvergenceCriterionInput
            label="Hội tụ Gió (Flow / Cont / Vel)"
            value={s.flowConvergenceTol ?? 1e-3}
            accentClass="text-sky-300"
            suggestions={[
              { val: 1e-2, label: '1e-2 (Nhanh)' },
              { val: 1e-3, label: '1e-3 (Mặc định)' },
              { val: 1e-4, label: '1e-4 (Chặt)' },
            ]}
            onChange={(val) => updateSolverSettings({ flowConvergenceTol: val })}
          />

          <ConvergenceCriterionInput
            label="Hội tụ Rối (Turbulence Residual)"
            value={s.turbulenceConvergenceTol ?? 1e-3}
            accentClass="text-emerald-300"
            suggestions={[
              { val: 1e-2, label: '1e-2' },
              { val: 1e-3, label: '1e-3 (Mặc định)' },
              { val: 1e-4, label: '1e-4' },
            ]}
            onChange={(val) =>
              updateSolverSettings({ turbulenceConvergenceTol: val })
            }
          />

          <div className="grid grid-cols-3 gap-1">
            <NumInput
              label="Relax P"
              value={s.relaxPressure ?? 0.3}
              onChange={(v) => updateSolverSettings({ relaxPressure: Math.max(0.05, Math.min(1, v)) })}
            />
            <NumInput
              label="Relax U"
              value={s.relaxMomentum ?? 0.7}
              onChange={(v) => updateSolverSettings({ relaxMomentum: Math.max(0.1, Math.min(1, v)) })}
            />
            <NumInput
              label="Relax T"
              value={s.relaxEnergy ?? 0.9}
              onChange={(v) => updateSolverSettings({ relaxEnergy: Math.max(0.1, Math.min(1, v)) })}
            />
          </div>
        </CollapsibleGroup>
      </div>
    );
  }

  // Stage 5: Results & Post-Processing
  if (activeRibbonTab === 'Results') {
    const cab = project.cabinet;
    const activeTrial = project.trials.find((t) => t.id === project.activeTrialId);
    const domainTMin = Number((activeTrial?.results.domainMinTempC ?? 20).toFixed(1));
    const domainTMax = Number(
      Math.max(domainTMin + 0.5, activeTrial?.results.domainMaxTempC ?? 85).toFixed(1),
    );
    let domainMaxSpeed = 3.0;
    const field = activeTrial?.results.field;
    if (field) {
      domainMaxSpeed = 0.1;
      for (let i = 0; i < field.velX.length; i++) {
        const s = Math.hypot(field.velX[i], field.velY[i], field.velZ[i]);
        if (s > domainMaxSpeed) domainMaxSpeed = s;
      }
      domainMaxSpeed = Number(domainMaxSpeed.toFixed(2));
    }
    const axisMin =
      postSettings.planeAxis === 'X'
        ? cab.xMin
        : postSettings.planeAxis === 'Y'
          ? cab.yMin
          : cab.zMin;
    const axisMax =
      postSettings.planeAxis === 'X'
        ? cab.xMax
        : postSettings.planeAxis === 'Y'
          ? cab.yMax
          : cab.zMax;

    return (
      <div className="h-full bg-[#20242b] text-xs overflow-y-auto p-3 space-y-2.5">
        <SectionTitle title="Quan sát kết quả 3D" />

        <Field label="Chọn Trial để xem kết quả">
          <select
            value={project.activeTrialId}
            onChange={(e) => setActiveTrial(e.target.value)}
            className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-sky-300"
          >
            {project.trials.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.results.status})
              </option>
            ))}
          </select>
        </Field>

        {/* Convergence Charts Overlay & Multi-Trial 3D Comparison (Prominent at top of Stage 5) */}
        <CollapsibleGroup title="Đồ thị Điều kiện Hội tụ" defaultOpen={false}>
          <button
            onClick={() => setShowChartsOverlay(!showChartsOverlay)}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded border ${
              showChartsOverlay
                ? 'bg-amber-500/25 border-amber-400 text-amber-200 font-semibold'
                : 'bg-[#181b20] border-amber-500/50 hover:border-amber-400 text-amber-200'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5" /> Mở Đồ thị Điều kiện Hội tụ
            </span>
            <span>{showChartsOverlay ? 'ĐANG MỞ' : 'MỞ'}</span>
          </button>
          <div className="space-y-1 pt-1">
            <div className="text-[10px] text-gray-400">Chọn đồ thị muốn hiển thị (tự chia ô & cuộn):</div>
            {([
              { id: 'energy_res', label: 'Energy Residual (Hội tụ Nhiệt)' },
              { id: 'flow_res', label: 'Flow / Cont / Vel Residuals' },
              { id: 'max_temp', label: 'Domain Max & Avg Temp (°C)' },
              { id: 'monitors', label: 'Monitor Points History' },
              { id: 'trials_compare', label: 'So sánh Max Temp giữa các Trials' },
            ] as const).map((ch) => (
              <label key={ch.id} className="flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedChartIds.includes(ch.id)}
                  onChange={() => toggleChartId(ch.id)}
                />
                <span>{ch.label}</span>
              </label>
            ))}
          </div>
        </CollapsibleGroup>

        <CollapsibleGroup title="So sánh nhiều Trials 3D đồng bộ" defaultOpen={false}>
          <button
            onClick={() => setShowTrialsCompare3D(!showTrialsCompare3D)}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded border ${
              showTrialsCompare3D
                ? 'bg-sky-500/25 border-sky-400 text-sky-200 font-semibold'
                : 'bg-[#181b20] border-[#343b46] text-gray-300'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Columns3 className="w-3.5 h-3.5" /> Hiển thị nhiều Trials cùng lúc
            </span>
            <span>{showTrialsCompare3D ? 'ĐANG MỞ' : 'TẮT'}</span>
          </button>
          <div className="space-y-1 pt-1">
            <div className="text-[10px] text-gray-400">Chọn Trials để chia lưới & đồng bộ góc nhìn:</div>
            {project.trials.map((tr) => (
              <label key={tr.id} className="flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={compareTrialIds.includes(tr.id)}
                  onChange={() => toggleCompareTrialId(tr.id)}
                />
                <span className="truncate">{tr.name} ({tr.results.domainMaxTempC.toFixed(1)} °C)</span>
              </label>
            ))}
          </div>
        </CollapsibleGroup>

        <CollapsibleGroup title="Chế độ hiển thị & Biến trường" defaultOpen={false}>
        <Field label="Chế độ hiển thị (View Mode)">
          <div className="space-y-1">
            {([
              { id: 'PlaneCut', label: 'Mặt cắt nhiệt 2D (Plane Cut)' },
              { id: 'ObjectFace', label: 'Nhiệt bề mặt linh kiện (Object Face)' },
              { id: 'IsoSurface', label: 'Mặt đẳng nhiệt 3D (Iso-Surface)' },
              { id: 'PointCloud', label: 'Đám mây trường 3D (Point Cloud)' },
              { id: 'None', label: 'Hình học gốc (CAD)' },
            ] as const).map((m) => (
              <button
                key={m.id}
                data-guide={m.id === 'ObjectFace' ? 'btn-view-objectface' : undefined}
                onClick={() => updatePostSettings({ colorMode: m.id })}
                className={`w-full text-left px-2.5 py-1.5 rounded border ${
                  postSettings.colorMode === m.id
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-medium'
                    : 'bg-[#181b20] border-[#343b46] text-gray-300 hover:bg-[#262b33]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Biến trường hiển thị (Field Variable)">
          <select
            value={postSettings.fieldVariable ?? 'Temperature'}
            onChange={(e) =>
              updatePostSettings({
                fieldVariable: e.target.value as
                  | 'Temperature'
                  | 'AirSpeed'
                  | 'HeatFlux'
                  | 'ElectricPotential',
              })
            }
            className="w-full bg-[#181b20] border border-[#343b46] rounded px-2 py-1 text-emerald-300"
          >
            <option value="Temperature">Nhiệt độ — Temperature (°C)</option>
            <option value="AirSpeed">Tốc độ gió — Air Speed (m/s)</option>
            <option value="HeatFlux">Mật độ dòng nhiệt — Heat Flux (W/m²)</option>
            <option value="ElectricPotential">Điện thế Joule — Electric Potential (V)</option>
          </select>
        </Field>
        </CollapsibleGroup>

        {/* Axis Limits for Temperature & Velocity */}
        <CollapsibleGroup title="Giới hạn trục Nhiệt độ & Tốc độ" defaultOpen={false}>

          {/* Temperature Axis Clamp */}
          <div className="bg-[#181b20] border border-[#2e3440] rounded p-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-rose-300">Trục Nhiệt độ (°C)</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => updatePostSettings({ tempRangeMode: 'Auto' })}
                  className={`px-1.5 py-0.5 rounded text-[10px] border ${
                    postSettings.tempRangeMode === 'Auto'
                      ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                      : 'bg-[#20242b] border-[#343b46] text-gray-400'
                  }`}
                >
                  Tự động
                </button>
                <button
                  onClick={() =>
                    updatePostSettings({
                      tempRangeMode: 'Custom',
                      tempMinC: postSettings.tempRangeMode === 'Auto' ? domainTMin : postSettings.tempMinC,
                      tempMaxC: postSettings.tempRangeMode === 'Auto' ? domainTMax : postSettings.tempMaxC,
                    })
                  }
                  className={`px-1.5 py-0.5 rounded text-[10px] border ${
                    postSettings.tempRangeMode === 'Custom'
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-[#20242b] border-[#343b46] text-gray-400'
                  }`}
                >
                  Giới hạn
                </button>
              </div>
            </div>
            {postSettings.tempRangeMode === 'Custom' && (
              <div className="space-y-1">
                <div className="grid grid-cols-2 gap-1.5">
                  <NumInput
                    label="Min (°C)"
                    value={postSettings.tempMinC}
                    onChange={(v) => updatePostSettings({ tempMinC: v })}
                  />
                  <NumInput
                    label="Max (°C)"
                    value={postSettings.tempMaxC}
                    onChange={(v) => updatePostSettings({ tempMaxC: v })}
                  />
                </div>
                <button
                  onClick={() =>
                    updatePostSettings({ tempMinC: domainTMin, tempMaxC: domainTMax })
                  }
                  className="w-full py-0.5 rounded bg-[#262b33] hover:bg-[#313844] border border-[#343b46] text-[10px] text-gray-300"
                >
                  Lấy theo miền ({domainTMin} .. {domainTMax} °C)
                </button>
              </div>
            )}
          </div>

          {/* Velocity Axis Clamp */}
          <div className="bg-[#181b20] border border-[#2e3440] rounded p-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-cyan-300">Trục Tốc độ gió (m/s)</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => updatePostSettings({ velRangeMode: 'Auto' })}
                  className={`px-1.5 py-0.5 rounded text-[10px] border ${
                    postSettings.velRangeMode === 'Auto'
                      ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                      : 'bg-[#20242b] border-[#343b46] text-gray-400'
                  }`}
                >
                  Tự động
                </button>
                <button
                  onClick={() =>
                    updatePostSettings({
                      velRangeMode: 'Custom',
                      velMinMs: postSettings.velRangeMode === 'Auto' ? 0 : postSettings.velMinMs,
                      velMaxMs: postSettings.velRangeMode === 'Auto' ? domainMaxSpeed : postSettings.velMaxMs,
                    })
                  }
                  className={`px-1.5 py-0.5 rounded text-[10px] border ${
                    postSettings.velRangeMode === 'Custom'
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-[#20242b] border-[#343b46] text-gray-400'
                  }`}
                >
                  Giới hạn
                </button>
              </div>
            </div>
            {postSettings.velRangeMode === 'Custom' && (
              <div className="space-y-1">
                <div className="grid grid-cols-2 gap-1.5">
                  <NumInput
                    label="Min (m/s)"
                    value={postSettings.velMinMs}
                    onChange={(v) => updatePostSettings({ velMinMs: Math.max(0, v) })}
                  />
                  <NumInput
                    label="Max (m/s)"
                    value={postSettings.velMaxMs}
                    onChange={(v) => updatePostSettings({ velMaxMs: Math.max(0.05, v) })}
                  />
                </div>
                <button
                  onClick={() =>
                    updatePostSettings({ velMinMs: 0, velMaxMs: domainMaxSpeed })
                  }
                  className="w-full py-0.5 rounded bg-[#262b33] hover:bg-[#313844] border border-[#343b46] text-[10px] text-gray-300"
                >
                  Lấy theo miền (0 .. {domainMaxSpeed} m/s)
                </button>
              </div>
            )}
          </div>
        </CollapsibleGroup>

        <CollapsibleGroup title="Góc nhìn dựng đứng & Mặt cắt 2D" defaultOpen={false}>
          <div className="text-[11px] font-semibold text-sky-300 uppercase">
            Góc nhìn dựng đứng 1 phương (X / Y / Z)
          </div>
          <div className="grid grid-cols-3 gap-1">
            {([
              { mode: '+X', label: '+X (YZ)' },
              { mode: '-X', label: '-X (YZ)' },
              { mode: '+Y', label: '+Y (XZ)' },
              { mode: '-Y', label: '-Y (XZ)' },
              { mode: '+Z', label: '+Z (XY)' },
              { mode: '-Z', label: '-Z (XY)' },
            ] as const).map((v) => (
              <button
                key={v.mode}
                onClick={() => setCameraView(v.mode, true)}
                className={`py-1 rounded border text-[10px] font-medium ${
                  cameraView.mode === v.mode && cameraView.ortho
                    ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                    : 'bg-[#181b20] border-[#343b46] text-gray-300 hover:bg-[#262b33]'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
          <button
            onClick={() => setCameraView('Iso', false)}
            className={`w-full py-1 rounded border text-[10px] font-medium ${
              cameraView.mode === 'Iso'
                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                : 'bg-[#181b20] border-[#343b46] text-gray-300 hover:bg-[#262b33]'
            }`}
          >
            Góc nhìn 3D Isometric
          </button>

        <div className="pt-2 border-t border-[#2e3440] space-y-2">
          <div className="text-[11px] text-gray-400">Trục & Vị trí mặt cắt</div>
          <div className="grid grid-cols-3 gap-1">
            {(['X', 'Y', 'Z'] as const).map((ax) => (
              <button
                key={ax}
                onClick={() => updatePostSettings({ planeAxis: ax })}
                className={`py-1 rounded border ${
                  postSettings.planeAxis === ax
                    ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                    : 'bg-[#181b20] border-[#343b46] text-gray-300'
                }`}
              >
                Trục {ax}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={axisMin}
            max={axisMax}
            step={1}
            value={Math.min(axisMax, Math.max(axisMin, postSettings.planePositionMm))}
            onChange={(e) =>
              updatePostSettings({ planePositionMm: parseFloat(e.target.value) })
            }
            className="w-full accent-amber-400"
          />
          <div className="text-right font-mono text-[11px] text-sky-300">
            Vị trí: {postSettings.planePositionMm.toFixed(0)} mm
          </div>
        </div>

        <div className="pt-2 border-t border-[#2e3440] space-y-1.5">
          <div className="text-[11px] font-semibold text-cyan-300 uppercase">
            Hiển thị dòng chảy & Dò điểm
          </div>
          <button
            onClick={() =>
              updatePostSettings({ showVectors: !postSettings.showVectors })
            }
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded border ${
              postSettings.showVectors
                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                : 'bg-[#181b20] border-[#343b46] text-gray-300'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Wind className="w-3.5 h-3.5" /> Vector gió 3D (Mũi tên)
            </span>
            <span>{postSettings.showVectors ? 'BẬT' : 'TẮT'}</span>
          </button>
          <NumInput
            label="Tỷ lệ cỡ mũi tên Vector"
            value={postSettings.vectorScale}
            onChange={(v) =>
              updatePostSettings({ vectorScale: Math.max(0.4, Math.min(3, v)) })
            }
          />
          <button
            onClick={() =>
              updatePostSettings({ showStreamlines: !postSettings.showStreamlines })
            }
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded border ${
              postSettings.showStreamlines
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                : 'bg-[#181b20] border-[#343b46] text-gray-300'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Wind className="w-3.5 h-3.5" /> Đường dòng 3D (Streamlines)
            </span>
            <span>{postSettings.showStreamlines ? 'BẬT' : 'TẮT'}</span>
          </button>
          <button
            onClick={() =>
              updatePostSettings({ probeEnabled: !postSettings.probeEnabled })
            }
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded border ${
              postSettings.probeEnabled
                ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                : 'bg-[#181b20] border-[#343b46] text-gray-300'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Crosshair className="w-3.5 h-3.5" /> Dò điểm trên mặt cắt (Probe)
            </span>
            <span>{postSettings.probeEnabled ? 'BẬT' : 'TẮT'}</span>
          </button>
        </div>
        </CollapsibleGroup>

        {/* Zoom-In Sub-Model Generator */}
        <CollapsibleGroup title="Tạo Mô hình Zoom-In" defaultOpen={false}>
          <div className="grid grid-cols-2 gap-1">
            <NumInput label="X min (mm)" value={zoomBox.xMin} onChange={(v) => setZoomBox({ ...zoomBox, xMin: v })} />
            <NumInput label="X max (mm)" value={zoomBox.xMax} onChange={(v) => setZoomBox({ ...zoomBox, xMax: v })} />
            <NumInput label="Y min (mm)" value={zoomBox.yMin} onChange={(v) => setZoomBox({ ...zoomBox, yMin: v })} />
            <NumInput label="Y max (mm)" value={zoomBox.yMax} onChange={(v) => setZoomBox({ ...zoomBox, yMax: v })} />
            <NumInput label="Z min (mm)" value={zoomBox.zMin} onChange={(v) => setZoomBox({ ...zoomBox, zMin: v })} />
            <NumInput label="Z max (mm)" value={zoomBox.zMax} onChange={(v) => setZoomBox({ ...zoomBox, zMax: v })} />
          </div>
          <button
            disabled={isReadOnly}
            onClick={() => {
              const subProj = createZoomInProject(project, activeTrial, zoomBox);
              setProject(subProj);
              appendConsoleLog(
                `Đã trích xuất Zoom-In Sub-Model (${subProj.projectName}) với biên nhiệt & vận tốc từ ${activeTrial?.name ?? 'System'}.`,
              );
            }}
            className="w-full py-1.5 px-2 rounded bg-amber-500/20 hover:bg-amber-500/35 disabled:opacity-40 border border-amber-400 text-amber-200 font-medium"
          >
            Trích xuất & Mở Zoom-In Sub-Model
          </button>
        </CollapsibleGroup>
      </div>
    );
  }

  // Stage 6: Download — Custom File Name, Directory Picker & Default Folder Setting
  const safeBaseName =
    (downloadSettings.customFileName || project.projectName)
      .trim()
      .replace(/[^\w.-]+/g, '_') || 'icepak_export';

  return (
    <div className="h-full bg-[#20242b] text-xs overflow-y-auto p-3 space-y-2.5">
      <SectionTitle title="Tải về & Cài đặt Thư mục" />

      {/* Filename + Folder Picker + Default Folder Setting */}
      <div className="bg-[#181b20] border border-[#343b46] rounded p-2.5 space-y-2">
        <Field label="Đặt tên file trước khi tải">
          <input
            type="text"
            value={downloadSettings.customFileName}
            onChange={(e) =>
              updateDownloadSettings({ customFileName: e.target.value })
            }
            placeholder={project.projectName}
            className="w-full bg-[#12151a] border border-[#343b46] rounded px-2 py-1 text-amber-200"
          />
        </Field>

        <div className="space-y-1">
          <div className="text-[11px] text-gray-400 flex items-center justify-between">
            <span>Địa chỉ / Thư mục tải về:</span>
            <span className="font-mono text-sky-300 truncate max-w-[140px]">
              {downloadSettings.dirHandle ? `📁 ${downloadSettings.defaultDirName}` : `📁 ${downloadSettings.defaultDirName} (Mặc định)`}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1">
            <button
              onClick={async () => {
                const picked = await pickDirectoryHandle();
                if (picked) {
                  updateDownloadSettings({
                    dirHandle: picked.handle,
                    defaultDirName: picked.name,
                  });
                  appendConsoleLog(`Đã chọn thư mục tải về: ${picked.name}`);
                } else {
                  alert('Trình duyệt của bạn không hỗ trợ chọn thư mục trực tiếp (hoặc đã hủy). File sẽ tải vào thư mục Downloads mặc định.');
                }
              }}
              className="flex items-center justify-center gap-1 py-1 px-2 rounded bg-sky-600/25 hover:bg-sky-600/40 border border-sky-400/50 text-sky-200 text-[11px]"
            >
              <FolderOpen className="w-3.5 h-3.5" /> Chọn thư mục
            </button>
            <button
              onClick={() =>
                updateDownloadSettings({
                  dirHandle: null,
                  defaultDirName: 'Downloads',
                })
              }
              className="flex items-center justify-center gap-1 py-1 px-2 rounded bg-[#262b33] hover:bg-[#313844] border border-[#343b46] text-gray-300 text-[11px]"
            >
              <Settings className="w-3.5 h-3.5" /> Mặc định
            </button>
          </div>
        </div>

        <Field label="Setting: Tên thư mục mặc định">
          <input
            type="text"
            value={downloadSettings.defaultDirName}
            onChange={(e) =>
              updateDownloadSettings({ defaultDirName: e.target.value })
            }
            className="w-full bg-[#12151a] border border-[#343b46] rounded px-2 py-1 text-gray-300 text-[11px]"
          />
        </Field>
      </div>

      <DownloadCard
        icon={<Table className="w-4 h-4 text-emerald-400" />}
        title="Bảng Tổng hợp So sánh Trials"
        format={`${safeBaseName}_trials_summary.csv`}
        desc="Gồm toàn bộ thông số cấu hình, nhiệt độ Min/Max, linh kiện nóng nhất và các Monitor Points của tất cả Trials."
        onClick={onExportSummaryCsv}
      />
      <DownloadCard
        icon={<Sliders className="w-4 h-4 text-sky-400" />}
        title="Lịch sử Hội tụ & Điểm đo"
        format={`${safeBaseName}_trial_monitors_history.csv`}
        desc="Residual từng vòng lặp (Energy, Flow) và nhiệt độ các điểm đo theo Iteration / Time (s)."
        onClick={onExportMonitorsCsv}
      />
      <DownloadCard
        icon={<Download className="w-4 h-4 text-amber-400" />}
        title="Dữ liệu Nhiệt & Gió Mặt cắt"
        format={`${safeBaseName}_plane_cut_field.csv`}
        desc={`Xuất tọa độ (X,Y,Z), nhiệt độ (°C), vận tốc gió (Vx,Vy,Vz) tại mặt cắt ${postSettings.planeAxis} = ${postSettings.planePositionMm} mm.`}
        onClick={() => onExportFieldCsv('PlaneCut')}
      />
      <DownloadCard
        icon={<Download className="w-4 h-4 text-purple-400" />}
        title="Dữ liệu Nhiệt & Gió Toàn miền 3D"
        format={`${safeBaseName}_3d_field.csv`}
        desc="Xuất toàn bộ các cell 3D kèm vật liệu, độ dẫn nhiệt, công suất, nhiệt độ và vận tốc gió."
        onClick={() => onExportFieldCsv('3D')}
      />
      <DownloadCard
        icon={<FileDown className="w-4 h-4 text-amber-300" />}
        title="Mô hình + Kết quả 3D đầy đủ"
        format={`${safeBaseName}.icepak.json`}
        desc="Lưu trọn hình học, lưới, mặt cắt nhiệt, phân bố vector gió và checkpoint chạy dở để mở lại bất cứ lúc nào."
        onClick={async () => {
          const json = serializeIcepakProject(project);
          const savedToDir = await saveTextFile(
            `${safeBaseName}.icepak.json`,
            json,
            'application/json',
            downloadSettings.dirHandle,
          );
          appendConsoleLog(
            `Đã tải ${safeBaseName}.icepak.json${savedToDir ? ` vào thư mục ${downloadSettings.defaultDirName}` : ''}`,
          );
        }}
      />
    </div>
  );
};

const CollapsibleGroup: React.FC<{
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-[#2e3440] rounded bg-[#1b1f26]/60 shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-2.5 py-1.5 bg-[#181b20] hover:bg-[#232832] text-left"
      >
        <span className="text-[11px] font-semibold text-amber-300 uppercase tracking-wide">
          {title}
        </span>
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
        )}
      </button>
      {open && <div className="p-2 space-y-2">{children}</div>}
    </div>
  );
};

const SectionTitle: React.FC<{ title: string }> = ({ title }) => (
  <div className="text-[11px] font-semibold text-amber-400 uppercase tracking-wide border-b border-[#343b46] pb-1">
    {title}
  </div>
);

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <label className="block space-y-1">
    <span className="text-[11px] text-gray-400">{label}</span>
    {children}
  </label>
);

const NumInput: React.FC<{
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

const SmallBtn: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}> = ({ icon, label, onClick }) => (
  <button
    onClick={onClick}
    className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#262b33] hover:bg-[#313844] border border-[#343b46] text-gray-200"
  >
    {icon}
    <span className="truncate">{label}</span>
  </button>
);

const DownloadCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  format: string;
  desc: string;
  onClick: () => void;
}> = ({ icon, title, format, desc, onClick }) => (
  <button
    onClick={onClick}
    className="w-full text-left bg-[#181b20] hover:bg-[#262b33] border border-[#343b46] hover:border-amber-500/60 rounded p-2.5 transition-colors space-y-1"
  >
    <div className="flex items-center gap-2">
      {icon}
      <span className="font-semibold text-gray-100">{title}</span>
    </div>
    <div className="inline-block text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono">
      {format}
    </div>
    <p className="text-[11px] text-gray-400 leading-snug">{desc}</p>
  </button>
);

const ConvergenceCriterionInput: React.FC<{
  label: string;
  value: number;
  accentClass: string;
  suggestions: { val: number; label: string }[];
  onChange: (val: number) => void;
}> = ({ label, value, accentClass, suggestions, onChange }) => {
  const [text, setText] = React.useState(value.toExponential(1));

  React.useEffect(() => {
    const parsed = parseFloat(text);
    if (Number.isNaN(parsed) || Math.abs(parsed - value) / Math.max(1e-12, value) > 1e-6) {
      setText(value < 1e-2 ? value.toExponential(1) : String(value));
    }
  }, [value, text]);

  return (
    <div className="space-y-1 bg-[#181b20] border border-[#343b46] rounded p-1.5">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] text-gray-300 font-medium">{label}</span>
        <span className="text-[9px] text-gray-500">Nhập số hoặc chọn đề xuất</span>
      </div>
      <input
        type="text"
        value={text}
        onChange={(e) => {
          const raw = e.target.value;
          setText(raw);
          const parsed = parseFloat(raw);
          if (Number.isFinite(parsed) && parsed > 0 && parsed <= 1) {
            onChange(parsed);
          }
        }}
        placeholder="VD: 1e-6 hoặc 0.0001"
        className={`w-full bg-[#12151a] border border-[#343b46] rounded px-2 py-1 font-mono text-[11px] ${accentClass} focus:outline-none focus:border-amber-400`}
      />
      <div className="flex flex-wrap gap-1">
        {suggestions.map((s) => {
          const active = Math.abs(value - s.val) / Math.max(1e-12, s.val) < 1e-4;
          return (
            <button
              key={s.val}
              type="button"
              onClick={() => {
                onChange(s.val);
                setText(s.val < 1e-2 ? s.val.toExponential(0) : String(s.val));
              }}
              className={`px-1.5 py-0.5 rounded text-[9px] border ${
                active
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-semibold'
                  : 'bg-[#12151a] border-[#2c323c] text-gray-400 hover:text-gray-200'
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
