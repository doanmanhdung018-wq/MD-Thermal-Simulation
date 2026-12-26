import React from 'react';
import { Eye, Maximize2, Minimize2, Pause, Play, RotateCcw, Trash2, X } from 'lucide-react';
import { useIcepakStore } from '../store/useIcepakStore';
import { ELECTRONICS_MATERIALS } from '../data/materials';

interface TrialsPanelProps {
  onRunTrial: (trialId: string) => void;
  onPause: () => void;
  onResume: (trialId: string) => void;
  expanded?: boolean;
  onToggleExpand?: () => void;
  onClose?: () => void;
}

export const TrialsPanel: React.FC<TrialsPanelProps> = ({
  onRunTrial,
  onPause,
  onResume,
  expanded = false,
  onToggleExpand,
  onClose,
}) => {
  const {
    project,
    setActiveTrial,
    updateTrial,
    deleteTrial,
    resetTrialResults,
    setActiveRibbonTab,
  } = useIcepakStore();

  const heatsinkMats = ELECTRONICS_MATERIALS.filter((m) => m.category === 'Metal');

  return (
    <div className="flex flex-col h-full bg-[#181b20] text-xs overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 bg-[#20242b] border-b border-[#343b46] shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-amber-400">
            Bảng Parametric / Trials ({project.trials.length} kịch bản)
          </h2>
          <p className="text-[11px] text-gray-400">
            So sánh thông số & kết quả các Trial; bấm nút Giải hoặc Xem KQ trực tiếp trên từng dòng.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {onToggleExpand && (
            <button
              onClick={onToggleExpand}
              className="flex items-center gap-1 px-2 py-1 rounded bg-[#262b33] hover:bg-[#313844] border border-[#3a4250] text-[11px] text-sky-300"
              title={expanded ? 'Thu về cỡ vừa' : 'Nâng cao bảng Trials che mô hình để xem rõ'}
            >
              {expanded ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" /> Cỡ vừa
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" /> Mở rộng
                </>
              )}
            </button>
          )}
          {onClose && (
            <button
              onClick={onClose}
              className="flex items-center gap-1 px-2 py-1 rounded bg-rose-600/20 hover:bg-rose-600/40 border border-rose-400/50 text-[11px] text-rose-200 font-semibold"
              title="Đóng bảng Trials ở thanh ngang dưới"
            >
              <X className="w-3.5 h-3.5" /> Tắt bảng
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto p-3">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="bg-[#20242b] text-gray-300 border-b border-[#343b46]">
              <th className="p-2">On</th>
              <th className="p-2">Trial Name</th>
              <th className="p-2">CPU Power (W)</th>
              <th className="p-2">Fan Vel (m/s)</th>
              <th className="p-2">Fins</th>
              <th className="p-2">Heatsink Mat</th>
              <th className="p-2">Ambient (°C)</th>
              <th className="p-2">Status</th>
              <th className="p-2">Max Temp (°C)</th>
              <th className="p-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {project.trials.map((t) => {
              const isActive = t.id === project.activeTrialId;
              const st = t.results.status;
              return (
                <tr
                  key={t.id}
                  className={`border-b border-[#262b33] ${
                    isActive ? 'bg-sky-950/30' : 'hover:bg-[#20242b]/60'
                  }`}
                >
                  <td className="p-2">
                    <input
                      type="checkbox"
                      checked={t.enabled}
                      onChange={(e) =>
                        updateTrial(t.id, { enabled: e.target.checked })
                      }
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={t.name}
                      onChange={(e) =>
                        updateTrial(t.id, { name: e.target.value })
                      }
                      className="w-36 bg-[#14171c] border border-[#343b46] rounded px-1.5 py-0.5 text-gray-200"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="number"
                      value={t.overrides.cpuPowerW ?? 45}
                      onChange={(e) =>
                        updateTrial(t.id, {
                          overrides: {
                            ...t.overrides,
                            cpuPowerW: parseFloat(e.target.value) || 0,
                          },
                        })
                      }
                      className="w-16 bg-[#14171c] border border-[#343b46] rounded px-1.5 py-0.5 text-gray-200"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="number"
                      step="0.1"
                      value={t.overrides.fanVelocityMs ?? 2.5}
                      onChange={(e) =>
                        updateTrial(t.id, {
                          overrides: {
                            ...t.overrides,
                            fanVelocityMs: parseFloat(e.target.value) || 0,
                          },
                        })
                      }
                      className="w-16 bg-[#14171c] border border-[#343b46] rounded px-1.5 py-0.5 text-gray-200"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="number"
                      value={t.overrides.heatsinkFinCount ?? 9}
                      onChange={(e) =>
                        updateTrial(t.id, {
                          overrides: {
                            ...t.overrides,
                            heatsinkFinCount: Math.max(
                              2,
                              Math.round(parseFloat(e.target.value) || 2),
                            ),
                          },
                        })
                      }
                      className="w-14 bg-[#14171c] border border-[#343b46] rounded px-1.5 py-0.5 text-gray-200"
                    />
                  </td>
                  <td className="p-2">
                    <select
                      value={t.overrides.heatsinkMaterialId ?? 'al_6061'}
                      onChange={(e) =>
                        updateTrial(t.id, {
                          overrides: {
                            ...t.overrides,
                            heatsinkMaterialId: e.target.value,
                          },
                        })
                      }
                      className="bg-[#14171c] border border-[#343b46] rounded px-1.5 py-0.5 text-gray-200"
                    >
                      {heatsinkMats.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-2">
                    <input
                      type="number"
                      value={t.overrides.ambientTempC ?? 25}
                      onChange={(e) =>
                        updateTrial(t.id, {
                          overrides: {
                            ...t.overrides,
                            ambientTempC: parseFloat(e.target.value) || 25,
                          },
                        })
                      }
                      className="w-14 bg-[#14171c] border border-[#343b46] rounded px-1.5 py-0.5 text-gray-200"
                    />
                  </td>
                  <td className="p-2 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        st === 'Converged' || st === 'Completed'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : st === 'Running'
                            ? 'bg-sky-500/20 text-sky-300'
                            : st === 'Paused'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-[#262b33] text-gray-400'
                      }`}
                    >
                      {st} ({t.results.currentIteration}/{t.results.maxIterations})
                    </span>
                  </td>
                  <td className="p-2 font-mono text-amber-300">
                    {t.results.currentIteration > 0
                      ? `${t.results.domainMaxTempC.toFixed(2)} °C`
                      : '—'}
                  </td>
                  <td className="p-2 text-right whitespace-nowrap space-x-1">
                    {st === 'Running' ? (
                      <button
                        onClick={onPause}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-600/80 hover:bg-amber-500 text-white"
                        title="Pause"
                      >
                        <Pause className="w-3 h-3" />
                      </button>
                    ) : st === 'Paused' ? (
                      <button
                        onClick={() => onResume(t.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white"
                        title="Resume from Checkpoint"
                      >
                        <Play className="w-3 h-3" />
                        Resume
                      </button>
                    ) : (
                      <button
                        onClick={() => onRunTrial(t.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white"
                        title="Run Trial"
                      >
                        <Play className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setActiveTrial(t.id);
                        setActiveRibbonTab('Results');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#262b33] hover:bg-[#343b46] text-sky-300"
                      title="View 3D Results"
                    >
                      <Eye className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => resetTrialResults(t.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#262b33] hover:bg-[#343b46] text-gray-300"
                      title="Reset Trial"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => deleteTrial(t.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#262b33] hover:bg-rose-900/60 text-rose-400"
                      title="Delete Trial"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
