import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Maximize2, Minimize2, X } from 'lucide-react';
import { useIcepakStore } from '../store/useIcepakStore';
import { MonitorHistoryPoint, ParametricTrial } from '../types/icepak';

const MONITOR_COLORS = ['#fbbf24', '#38bdf8', '#34d399', '#f472b6', '#a78bfa'];

interface MonitorsChartsPanelProps {
  collapsed: boolean;
  expanded: boolean;
  onToggleCollapse: () => void;
  onToggleExpand: () => void;
  onClose?: () => void;
}

export const MonitorsChartsPanel: React.FC<MonitorsChartsPanelProps> = ({
  collapsed,
  expanded,
  onToggleCollapse,
  onToggleExpand,
  onClose,
}) => {
  const { project, bottomTab, setBottomTab, consoleLogs } = useIcepakStore();
  const [compareAllTrials, setCompareAllTrials] = useState(false);

  const activeTrial = project.trials.find(
    (t) => t.id === project.activeTrialId,
  );
  const history = activeTrial?.results.history ?? [];
  const monitorNames = project.monitorPoints.map((m) => m.name);

  return (
    <div className="flex flex-col h-full bg-[#181b20] border-t border-[#343b46] text-xs">
      {/* Bottom Dock Tabs + Collapse/Expand Controls */}
      <div className="flex items-center justify-between px-3 py-1 bg-[#20242b] border-b border-[#343b46] shrink-0">
        <div className="flex items-center gap-1">
          {(['Monitors', 'TrialsSummary', 'Console'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => {
                setBottomTab(tab);
                if (collapsed) onToggleCollapse();
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                bottomTab === tab && !collapsed
                  ? 'bg-[#2c323c] text-amber-400'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              {tab === 'Monitors'
                ? 'Đồ thị Hội tụ & Điểm đo'
                : tab === 'TrialsSummary'
                  ? 'Thông số Trial hiện tại'
                  : 'Solver Console'}
            </button>
          ))}

          {bottomTab === 'Monitors' && !collapsed && (
            <div className="ml-2 flex items-center gap-1 border-l border-[#343b46] pl-2">
              <button
                onClick={() => setCompareAllTrials(false)}
                className={`px-2 py-0.5 rounded text-[10px] border ${
                  !compareAllTrials
                    ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                    : 'bg-[#181b20] border-[#343b46] text-gray-400'
                }`}
              >
                Active Trial (5 Residuals)
              </button>
              <button
                onClick={() => setCompareAllTrials(true)}
                className={`px-2 py-0.5 rounded text-[10px] border ${
                  compareAllTrials
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-[#181b20] border-[#343b46] text-gray-400'
                }`}
              >
                So sánh tất cả Trials ({project.trials.length})
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {activeTrial && (
            <div className="text-[11px] text-gray-400 font-mono hidden xl:block">
              {activeTrial.name} | Iter {activeTrial.results.currentIteration}/
              {activeTrial.results.maxIterations} | Energy:{' '}
              <span className="text-amber-300">
                {activeTrial.results.energyResidual.toExponential(1)}
              </span>{' '}
              | Flow:{' '}
              <span className="text-sky-300">
                {activeTrial.results.flowResidual.toExponential(1)}
              </span>{' '}
              | Max:{' '}
              <span className="text-rose-300">
                {activeTrial.results.domainMaxTempC.toFixed(1)} °C
              </span>
            </div>
          )}

          <div className="flex items-center gap-1 border-l border-[#343b46] pl-2">
            {!collapsed && (
              <button
                onClick={onToggleExpand}
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#262b33] hover:bg-[#313844] border border-[#3a4250] text-[10px] text-sky-300"
                title={expanded ? 'Thu về cỡ vừa' : 'Nâng cao đồ thị để xem rõ'}
              >
                {expanded ? (
                  <>
                    <Minimize2 className="w-3 h-3" /> Cỡ vừa
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3 h-3" /> Mở rộng
                  </>
                )}
              </button>
            )}
            <button
              onClick={onToggleCollapse}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#262b33] hover:bg-[#313844] border border-[#3a4250] text-[10px] text-amber-300"
              title={collapsed ? 'Mở khung đồ thị dưới' : 'Thu gọn khung đồ thị dưới'}
            >
              {collapsed ? (
                <>
                  <ChevronUp className="w-3 h-3" /> Mở đồ thị
                </>
              ) : (
                <>
                  <ChevronDown className="w-3 h-3" /> Thu gọn
                </>
              )}
            </button>
            {onClose && (
              <button
                onClick={onClose}
                className="flex items-center gap-0.5 px-2 py-0.5 rounded bg-rose-600/20 hover:bg-rose-600/40 border border-rose-400/50 text-[10px] text-rose-200 font-semibold"
                title="Đóng khung đồ thị dưới"
              >
                <X className="w-3 h-3" /> Tắt
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      {!collapsed && (
        <div className="flex-1 overflow-hidden p-2">
        {bottomTab === 'Monitors' && !compareAllTrials && (
          <div className="grid grid-cols-2 gap-3 h-full">
            <MultiResidualChart
              history={history}
              maxIterations={
                activeTrial?.results.maxIterations ??
                project.solverSettings.maxIterations
              }
              energyTol={project.solverSettings.convergenceTol}
              flowTol={project.solverSettings.flowConvergenceTol ?? 1e-3}
            />
            <MonitorTempChart
              history={history}
              maxIterations={
                activeTrial?.results.maxIterations ??
                project.solverSettings.maxIterations
              }
              monitorNames={monitorNames}
            />
          </div>
        )}

        {bottomTab === 'Monitors' && compareAllTrials && (
          <div className="grid grid-cols-2 gap-3 h-full">
            <TrialsResidualCompareChart trials={project.trials} />
            <TrialsMaxTempCompareChart trials={project.trials} />
          </div>
        )}

        {bottomTab === 'TrialsSummary' && activeTrial && (
          <div className="grid grid-cols-4 gap-2 h-full overflow-y-auto p-1">
            <MetricCard
              label="Trạng thái"
              value={activeTrial.results.status}
              sub={`${activeTrial.results.currentIteration} / ${activeTrial.results.maxIterations} iter`}
            />
            <MetricCard
              label="Domain Max Temp & R_th"
              value={
                activeTrial.results.maxJunctionTempC !== undefined
                  ? `T_max=${activeTrial.results.domainMaxTempC.toFixed(1)}°C | T_J=${activeTrial.results.maxJunctionTempC.toFixed(1)}°C`
                  : `${activeTrial.results.domainMaxTempC.toFixed(2)} °C`
              }
              sub={
                activeTrial.results.maxElectricPotentialV !== undefined
                  ? `Joule ΔV=${(activeTrial.results.maxElectricPotentialV * 1000).toFixed(2)} mV | P_J=${activeTrial.results.totalJoulePowerW?.toFixed(2)} W`
                  : activeTrial.results.thermalResistanceCW !== undefined
                    ? `R_th=${activeTrial.results.thermalResistanceCW.toFixed(3)} °C/W | HS=${activeTrial.results.heatsinkMassKg?.toFixed(3) ?? 0} kg`
                    : `Hotspot: ${activeTrial.results.maxTempComponent}`
              }
            />
            <MetricCard
              label="Energy / Flow Residual"
              value={`${activeTrial.results.energyResidual.toExponential(1)} / ${activeTrial.results.flowResidual.toExponential(1)}`}
              sub={`Tol: E≤${project.solverSettings.convergenceTol.toExponential(0)}, F≤${(project.solverSettings.flowConvergenceTol ?? 1e-3).toExponential(0)}`}
            />
            <MetricCard
              label="Mesh & Hydraulic (ΔP / K)"
              value={`${activeTrial.results.meshCellCount ?? '-'} cells`}
              sub={
                activeTrial.results.lossCoefficientK !== undefined
                  ? `ΔP=${activeTrial.results.pressureDropPa}Pa | K=${activeTrial.results.lossCoefficientK} | Re=${activeTrial.results.reynoldsNumber}`
                  : `${project.meshSettings.meshMode} | ${project.solverSettings.turbulenceModel}`
              }
            />
          </div>
        )}

        {bottomTab === 'Console' && (
          <div className="h-full overflow-y-auto bg-[#12151a] border border-[#2c323c] rounded p-2 font-mono text-[11px] text-gray-300 space-y-0.5">
            {consoleLogs.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
        )}
        </div>
      )}
    </div>
  );
};

const MetricCard: React.FC<{ label: string; value: string; sub: string }> = ({
  label,
  value,
  sub,
}) => (
  <div className="bg-[#20242b] border border-[#343b46] rounded p-2.5 flex flex-col justify-center">
    <div className="text-[10px] text-gray-400 uppercase">{label}</div>
    <div className="text-sm font-semibold text-amber-300 mt-0.5">{value}</div>
    <div className="text-[10px] text-gray-500 mt-0.5 truncate">{sub}</div>
  </div>
);

const MultiResidualChart: React.FC<{
  history: MonitorHistoryPoint[];
  maxIterations: number;
  energyTol: number;
  flowTol: number;
}> = ({ history, maxIterations, energyTol, flowTol }) => {
  const w = 440;
  const h = 152;
  const padL = 32;
  const padR = 14;
  const padT = 12;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxIter = Math.max(
    10,
    maxIterations,
    history[history.length - 1]?.iteration ?? 10,
  );
  const iterToX = (iter: number) =>
    padL + (Math.max(0, iter - 1) / Math.max(1, maxIter - 1)) * plotW;

  const logToY = (v: number) => {
    const logV = Math.max(-8, Math.min(0, Math.log10(Math.max(1e-8, v))));
    return padT + ((0 - logV) / 8) * plotH;
  };

  const buildCoords = (getter: (p: MonitorHistoryPoint) => number) =>
    history.map((p) => ({
      x: iterToX(p.iteration),
      y: logToY(getter(p)),
      iter: p.iteration,
    }));

  const toPolyline = (pts: { x: number; y: number }[]) =>
    pts.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');

  const xTicks = [1, Math.round(maxIter * 0.25), Math.round(maxIter * 0.5), Math.round(maxIter * 0.75), maxIter];
  const uniqueXTicks = Array.from(new Set(xTicks.filter((t) => t >= 1)));
  const dotStride = history.length > 90 ? Math.ceil(history.length / 60) : 1;

  const series = [
    { key: 'energy', color: '#fbbf24', width: 1.6, pts: buildCoords((p) => p.energyResidual) },
    { key: 'cont', color: '#38bdf8', width: 1.3, pts: buildCoords((p) => p.continuityResidual ?? p.flowResidual) },
    { key: 'velx', color: '#34d399', width: 1.2, pts: buildCoords((p) => p.velXResidual ?? p.flowResidual) },
    { key: 'velyz', color: '#f472b6', width: 1.1, pts: buildCoords((p) => Math.max(p.velYResidual ?? 1e-6, p.velZResidual ?? 1e-6)) },
  ];

  return (
    <div className="bg-[#12151a] border border-[#2c323c] rounded p-1.5 flex flex-col h-full">
      <div className="flex items-center justify-between px-1 text-[10px] text-gray-400">
        <span className="font-medium text-gray-200">
          Scaled Residuals (Log10) — từng Iteration
        </span>
        <div className="flex gap-2">
          <span className="text-amber-400">● Energy</span>
          <span className="text-sky-400">● Cont</span>
          <span className="text-emerald-400">● Vel-X</span>
          <span className="text-pink-400">● Vel-Y/Z</span>
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full flex-1">
        <rect
          x={padL}
          y={padT}
          width={plotW}
          height={plotH}
          fill="#0d1014"
          stroke="#2c323c"
          strokeWidth="1"
        />
        {[0, -2, -4, -6, -8].map((lv) => {
          const y = padT + ((0 - lv) / 8) * plotH;
          return (
            <g key={lv}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="#232830"
                strokeDasharray="2,2"
              />
              <text x={3} y={y + 3} fill="#6b7280" fontSize="8">
                1e{lv}
              </text>
            </g>
          );
        })}

        {/* Fixed Iteration X-axis ticks */}
        {uniqueXTicks.map((tk) => {
          const x = iterToX(tk);
          return (
            <g key={tk}>
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={h - padB}
                stroke="#1e222a"
                strokeDasharray="2,3"
              />
              <text x={x} y={h - 8} fill="#6b7280" fontSize="8" textAnchor="middle">
                {tk}
              </text>
            </g>
          );
        })}

        {/* Threshold reference lines */}
        <line
          x1={padL}
          y1={logToY(flowTol)}
          x2={w - padR}
          y2={logToY(flowTol)}
          stroke="#38bdf8"
          strokeOpacity="0.45"
          strokeDasharray="4,3"
        />
        <line
          x1={padL}
          y1={logToY(energyTol)}
          x2={w - padR}
          y2={logToY(energyTol)}
          stroke="#fbbf24"
          strokeOpacity="0.45"
          strokeDasharray="4,3"
        />

        {/* Connected iteration polyline + per-iteration point markers */}
        {series.map((s) => (
          <g key={s.key}>
            {s.pts.length >= 2 && (
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth={s.width}
                strokeLinejoin="round"
                points={toPolyline(s.pts)}
              />
            )}
            {s.pts
              .filter((_, i) => i % dotStride === 0 || i === s.pts.length - 1)
              .map((pt, i) => (
                <circle
                  key={`${s.key}_${i}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={s.key === 'energy' ? 1.9 : 1.3}
                  fill={s.color}
                />
              ))}
          </g>
        ))}
      </svg>
    </div>
  );
};

const TrialsResidualCompareChart: React.FC<{ trials: ParametricTrial[] }> = ({
  trials,
}) => {
  const w = 420;
  const h = 140;
  const pad = 28;
  const maxLen = Math.max(
    2,
    ...trials.map((t) => t.results.history.length),
  );

  const toPoints = (vals: number[]) => {
    if (vals.length < 2) return '';
    return vals
      .map((v, i) => {
        const x = pad + (i / (maxLen - 1)) * (w - pad * 2);
        const logV = Math.max(-8, Math.min(0, Math.log10(Math.max(1e-8, v))));
        const y = pad + ((0 - logV) / 8) * (h - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <div className="bg-[#12151a] border border-[#2c323c] rounded p-1.5 flex flex-col h-full">
      <div className="flex items-center justify-between px-1 text-[10px] text-gray-400">
        <span className="font-medium text-gray-200">
          So sánh Hội tụ Energy Residual các Trials
        </span>
        <div className="flex gap-2 overflow-hidden">
          {trials.slice(0, 4).map((t, idx) => (
            <span
              key={t.id}
              style={{ color: MONITOR_COLORS[idx % MONITOR_COLORS.length] }}
            >
              ● {t.name.slice(0, 12)}
            </span>
          ))}
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full flex-1">
        {[0, -2, -4, -6, -8].map((lv) => {
          const y = pad + ((0 - lv) / 8) * (h - pad * 2);
          return (
            <g key={lv}>
              <line
                x1={pad}
                y1={y}
                x2={w - pad}
                y2={y}
                stroke="#262b33"
                strokeDasharray="2,2"
              />
              <text x={3} y={y + 3} fill="#6b7280" fontSize="8.5">
                1e{lv}
              </text>
            </g>
          );
        })}
        {trials.map((t, idx) =>
          t.results.history.length >= 1 ? (
            <g key={t.id}>
              {t.results.history.length >= 2 && (
                <polyline
                  fill="none"
                  stroke={MONITOR_COLORS[idx % MONITOR_COLORS.length]}
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                  points={toPoints(t.results.history.map((p) => p.energyResidual))}
                />
              )}
              {(() => {
                const last = t.results.history[t.results.history.length - 1];
                const i = t.results.history.length - 1;
                const x = pad + (i / (maxLen - 1)) * (w - pad * 2);
                const logV = Math.max(-8, Math.min(0, Math.log10(Math.max(1e-8, last.energyResidual))));
                const y = pad + ((0 - logV) / 8) * (h - pad * 2);
                return (
                  <circle
                    cx={x}
                    cy={y}
                    r={2.2}
                    fill={MONITOR_COLORS[idx % MONITOR_COLORS.length]}
                  />
                );
              })()}
            </g>
          ) : null,
        )}
      </svg>
    </div>
  );
};

const TrialsMaxTempCompareChart: React.FC<{ trials: ParametricTrial[] }> = ({
  trials,
}) => {
  const w = 420;
  const h = 140;
  const pad = 28;
  const maxLen = Math.max(
    2,
    ...trials.map((t) => t.results.history.length),
  );

  let minT = 20;
  let maxT = 90;
  const allVals = trials.flatMap((t) =>
    t.results.history.map((p) => p.domainMaxTempC),
  );
  if (allVals.length > 0) {
    minT = Math.min(...allVals);
    maxT = Math.max(...allVals);
    if (maxT - minT < 5) maxT = minT + 5;
  }

  const toPoints = (vals: number[]) => {
    if (vals.length < 2) return '';
    return vals
      .map((v, i) => {
        const x = pad + (i / (maxLen - 1)) * (w - pad * 2);
        const y =
          pad + (1 - (v - minT) / Math.max(0.1, maxT - minT)) * (h - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <div className="bg-[#12151a] border border-[#2c323c] rounded p-1.5 flex flex-col h-full">
      <div className="flex items-center justify-between px-1 text-[10px] text-gray-400">
        <span className="font-medium text-gray-200">
          So sánh Domain Max Temp (°C) các Trials
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full flex-1">
        {[0, 0.5, 1].map((frac) => {
          const y = pad + (1 - frac) * (h - pad * 2);
          const val = (minT + frac * (maxT - minT)).toFixed(0);
          return (
            <g key={frac}>
              <line
                x1={pad}
                y1={y}
                x2={w - pad}
                y2={y}
                stroke="#262b33"
                strokeDasharray="2,2"
              />
              <text x={3} y={y + 3} fill="#6b7280" fontSize="8.5">
                {val}°
              </text>
            </g>
          );
        })}
        {trials.map((t, idx) =>
          t.results.history.length >= 2 ? (
            <polyline
              key={t.id}
              fill="none"
              stroke={MONITOR_COLORS[idx % MONITOR_COLORS.length]}
              strokeWidth="1.5"
              points={toPoints(t.results.history.map((p) => p.domainMaxTempC))}
            />
          ) : null,
        )}
      </svg>
    </div>
  );
};

const MonitorTempChart: React.FC<{
  history: MonitorHistoryPoint[];
  maxIterations: number;
  monitorNames: string[];
}> = ({ history, maxIterations, monitorNames }) => {
  const w = 440;
  const h = 152;
  const padL = 32;
  const padR = 14;
  const padT = 12;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxIter = Math.max(
    10,
    maxIterations,
    history[history.length - 1]?.iteration ?? 10,
  );
  const iterToX = (iter: number) =>
    padL + (Math.max(0, iter - 1) / Math.max(1, maxIter - 1)) * plotW;

  let minT = 20;
  let maxT = 90;
  if (history.length > 0) {
    minT = Infinity;
    maxT = -Infinity;
    for (const pt of history) {
      maxT = Math.max(maxT, pt.domainMaxTempC);
      for (const name of monitorNames) {
        const v = pt.monitorTemps[name];
        if (v !== undefined) {
          minT = Math.min(minT, v);
          maxT = Math.max(maxT, v);
        }
      }
    }
    if (!Number.isFinite(minT)) minT = 20;
    if (maxT - minT < 5) maxT = minT + 5;
  }

  const valToY = (v: number) =>
    padT + (1 - (v - minT) / Math.max(0.1, maxT - minT)) * plotH;

  const xTicks = [1, Math.round(maxIter * 0.25), Math.round(maxIter * 0.5), Math.round(maxIter * 0.75), maxIter];
  const uniqueXTicks = Array.from(new Set(xTicks.filter((t) => t >= 1)));
  const dotStride = history.length > 90 ? Math.ceil(history.length / 60) : 1;

  return (
    <div className="bg-[#12151a] border border-[#2c323c] rounded p-1.5 flex flex-col h-full">
      <div className="flex items-center justify-between px-1 text-[10px] text-gray-400">
        <span className="font-medium text-gray-200">
          Nhiệt độ Điểm đo Monitor Points (°C)
        </span>
        <div className="flex gap-2 overflow-hidden">
          {monitorNames.slice(0, 3).map((name, i) => (
            <span
              key={name}
              style={{ color: MONITOR_COLORS[i % MONITOR_COLORS.length] }}
            >
              ● {name}
            </span>
          ))}
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full flex-1">
        <rect
          x={padL}
          y={padT}
          width={plotW}
          height={plotH}
          fill="#0d1014"
          stroke="#2c323c"
          strokeWidth="1"
        />
        {[0, 0.5, 1].map((frac) => {
          const y = padT + (1 - frac) * plotH;
          const val = (minT + frac * (maxT - minT)).toFixed(0);
          return (
            <g key={frac}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="#232830"
                strokeDasharray="2,2"
              />
              <text x={3} y={y + 3} fill="#6b7280" fontSize="8">
                {val}°
              </text>
            </g>
          );
        })}
        {uniqueXTicks.map((tk) => {
          const x = iterToX(tk);
          return (
            <g key={tk}>
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={h - padB}
                stroke="#1e222a"
                strokeDasharray="2,3"
              />
              <text x={x} y={h - 8} fill="#6b7280" fontSize="8" textAnchor="middle">
                {tk}
              </text>
            </g>
          );
        })}
        {monitorNames.map((name, idx) => {
          const color = MONITOR_COLORS[idx % MONITOR_COLORS.length];
          const pts = history.map((p) => ({
            x: iterToX(p.iteration),
            y: valToY(p.monitorTemps[name] ?? minT),
          }));
          return (
            <g key={name}>
              {pts.length >= 2 && (
                <polyline
                  fill="none"
                  stroke={color}
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                  points={pts.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ')}
                />
              )}
              {pts
                .filter((_, i) => i % dotStride === 0 || i === pts.length - 1)
                .map((pt, i) => (
                  <circle key={`${name}_${i}`} cx={pt.x} cy={pt.y} r={1.8} fill={color} />
                ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
