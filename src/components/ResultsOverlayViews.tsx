import React from 'react';
import { BarChart3, Columns3, X } from 'lucide-react';
import { useIcepakStore } from '../store/useIcepakStore';
import { Viewport3D } from './Viewport3D';
import { MonitorHistoryPoint } from '../types/icepak';

const CHART_DEFS = [
  { id: 'energy_res', label: 'Energy Residual (Hội tụ Nhiệt)' },
  { id: 'flow_res', label: 'Flow / Cont / Vel Residuals' },
  { id: 'max_temp', label: 'Domain Max & Avg Temp (°C)' },
  { id: 'monitors', label: 'Monitor Points (°C / m/s)' },
  { id: 'trials_compare', label: 'So sánh Max Temp các Trials' },
];

export const MultiChartOverlay: React.FC = () => {
  const {
    project,
    selectedChartIds,
    toggleChartId,
    setShowChartsOverlay,
  } = useIcepakStore();

  const activeTrial =
    project.trials.find((t) => t.id === project.activeTrialId) ?? project.trials[0];
  const history = activeTrial?.results.history ?? [];

  const gridCols =
    selectedChartIds.length <= 1
      ? 'grid-cols-1'
      : selectedChartIds.length <= 4
        ? 'grid-cols-1 lg:grid-cols-2'
        : 'grid-cols-1 lg:grid-cols-2 xl:grid-cols-3';

  return (
    <div className="absolute inset-0 z-30 bg-[#11151d]/96 backdrop-blur-sm flex flex-col overflow-hidden">
      {/* Header + Chart Selector Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#181d26] border-b border-[#343b46] shrink-0">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-amber-400" />
          <span className="font-semibold text-xs text-amber-300">
            Đồ thị Hội tụ & Phân tích ({activeTrial?.name ?? 'Trial'})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CHART_DEFS.map((ch) => {
            const active = selectedChartIds.includes(ch.id);
            return (
              <button
                key={ch.id}
                onClick={() => toggleChartId(ch.id)}
                className={`px-2 py-0.5 rounded text-[11px] border transition-colors ${
                  active
                    ? 'bg-sky-500/25 border-sky-400 text-sky-200 font-medium'
                    : 'bg-[#202631] border-[#343b46] text-gray-400 hover:text-gray-200'
                }`}
              >
                {active ? '✓ ' : '+ '}
                {ch.label}
              </button>
            );
          })}
          <button
            onClick={() => setShowChartsOverlay(false)}
            className="ml-2 flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600/80 hover:bg-rose-500 text-white text-[11px] font-semibold"
          >
            <X className="w-3.5 h-3.5" /> Đóng đồ thị
          </button>
        </div>
      </div>

      {/* Scrollable Auto-Grid of Charts */}
      <div className="flex-1 overflow-y-auto p-4">
        {selectedChartIds.length === 0 ? (
          <div className="h-full flex items-center justify-center text-gray-400 text-xs">
            Hãy chọn ít nhất 1 đồ thị ở thanh phía trên để hiển thị.
          </div>
        ) : (
          <div className={`grid ${gridCols} gap-4`}>
            {selectedChartIds.includes('energy_res') && (
              <SvgLineChartCard
                title="Energy Residual (Log10)"
                history={history}
                series={[
                  {
                    name: 'Energy',
                    color: '#fbbf24',
                    getValue: (h) => Math.log10(Math.max(1e-9, h.energyResidual)),
                  },
                ]}
                formatY={(v) => `1e${v.toFixed(1)}`}
              />
            )}

            {selectedChartIds.includes('flow_res') && (
              <SvgLineChartCard
                title="Flow / Continuity / Velocity / Turbulence Residuals (Log10)"
                history={history}
                series={[
                  {
                    name: 'Continuity',
                    color: '#38bdf8',
                    getValue: (h) => Math.log10(Math.max(1e-9, h.continuityResidual)),
                  },
                  {
                    name: 'Vel X',
                    color: '#34d399',
                    getValue: (h) => Math.log10(Math.max(1e-9, h.velXResidual)),
                  },
                  {
                    name: 'Vel Y',
                    color: '#a78bfa',
                    getValue: (h) => Math.log10(Math.max(1e-9, h.velYResidual)),
                  },
                  {
                    name: 'Vel Z',
                    color: '#fb7185',
                    getValue: (h) => Math.log10(Math.max(1e-9, h.velZResidual)),
                  },
                ]}
                formatY={(v) => `1e${v.toFixed(1)}`}
              />
            )}

            {selectedChartIds.includes('max_temp') && (
              <SvgLineChartCard
                title="Nhiệt độ Domain Max & Avg (°C)"
                history={history}
                series={[
                  {
                    name: 'Domain Max (°C)',
                    color: '#ef4444',
                    getValue: (h) => h.domainMaxTempC,
                  },
                  {
                    name: 'Domain Avg (°C)',
                    color: '#38bdf8',
                    getValue: (h) => h.domainAvgTempC,
                  },
                ]}
                formatY={(v) => `${v.toFixed(1)}°C`}
              />
            )}

            {selectedChartIds.includes('monitors') && (
              <SvgLineChartCard
                title="Monitor Points (°C / m/s)"
                history={history}
                series={project.monitorPoints.map((mp, idx) => {
                  const palette = ['#fbbf24', '#34d399', '#38bdf8', '#f472b6', '#a78bfa'];
                  return {
                    name: mp.name,
                    color: palette[idx % palette.length],
                    getValue: (h) => h.monitorTemps[mp.name] ?? project.solverSettings.ambientTempC,
                  };
                })}
                formatY={(v) => v.toFixed(1)}
              />
            )}

            {selectedChartIds.includes('trials_compare') && (
              <div className="bg-[#181d26] border border-[#2f3746] rounded-lg p-3 space-y-2 min-h-[250px] flex flex-col">
                <div className="text-xs font-semibold text-emerald-300">
                  So sánh Domain Max Temp (°C) giữa các Trials
                </div>
                <div className="flex-1 flex flex-col justify-center space-y-2.5">
                  {project.trials.map((t) => {
                    const maxAll = Math.max(
                      1,
                      ...project.trials.map((tr) => tr.results.domainMaxTempC || 25),
                    );
                    const pct = Math.min(100, Math.max(4, (t.results.domainMaxTempC / maxAll) * 100));
                    return (
                      <div key={t.id} className="space-y-0.5 text-[11px]">
                        <div className="flex justify-between text-gray-300">
                          <span className="truncate font-medium">{t.name}</span>
                          <span className="font-mono text-amber-300">
                            {t.results.domainMaxTempC.toFixed(2)} °C ({t.results.status})
                          </span>
                        </div>
                        <div className="w-full h-3 rounded bg-[#10141b] overflow-hidden border border-[#2a3240]">
                          <div
                            className="h-full bg-gradient-to-r from-sky-500 via-amber-400 to-rose-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface SvgSeries {
  name: string;
  color: string;
  getValue: (h: MonitorHistoryPoint) => number;
}

const SvgLineChartCard: React.FC<{
  title: string;
  history: MonitorHistoryPoint[];
  series: SvgSeries[];
  formatY: (v: number) => string;
}> = ({ title, history, series, formatY }) => {
  const W = 520;
  const H = 210;
  const padL = 54;
  const padR = 14;
  const padT = 14;
  const padB = 26;

  let yMin = Infinity;
  let yMax = -Infinity;
  for (const h of history) {
    for (const s of series) {
      const val = s.getValue(h);
      if (Number.isFinite(val)) {
        if (val < yMin) yMin = val;
        if (val > yMax) yMax = val;
      }
    }
  }
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    yMin = 0;
    yMax = 1;
  }
  if (Math.abs(yMax - yMin) < 1e-6) {
    yMin -= 0.5;
    yMax += 0.5;
  }

  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const nPts = history.length;

  return (
    <div className="bg-[#181d26] border border-[#2f3746] rounded-lg p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-sky-300">{title}</span>
        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          {series.map((s) => (
            <span key={s.name} className="flex items-center gap-1 text-gray-300">
              <span className="w-2.5 h-1 rounded" style={{ backgroundColor: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      </div>

      {nPts < 2 ? (
        <div className="h-[190px] flex items-center justify-center text-gray-500 text-xs">
          Chưa có đủ dữ liệu lịch sử (hãy chạy bộ giải).
        </div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto bg-[#10141b] rounded border border-[#252c38]">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const y = padT + f * plotH;
            const val = yMax - f * (yMax - yMin);
            return (
              <g key={f}>
                <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#1f2735" strokeWidth="1" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fill="#94a3b8" fontSize="9.5">
                  {formatY(val)}
                </text>
              </g>
            );
          })}
          {series.map((s) => {
            const pts = history
              .map((h, idx) => {
                const x = padL + (idx / Math.max(1, nPts - 1)) * plotW;
                const val = s.getValue(h);
                const y = padT + (1 - (val - yMin) / (yMax - yMin)) * plotH;
                return `${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <polyline
                key={s.name}
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                points={pts}
              />
            );
          })}
          <text x={padL} y={H - 7} fill="#64748b" fontSize="9.5">
            Iter {history[0].iteration}
          </text>
          <text x={W - padR} y={H - 7} textAnchor="end" fill="#64748b" fontSize="9.5">
            Iter {history[nPts - 1].iteration}
          </text>
        </svg>
      )}
    </div>
  );
};

export const MultiTrialCompare3D: React.FC = () => {
  const {
    project,
    compareTrialIds,
    postSettings,
    setShowTrialsCompare3D,
    setCameraView,
  } = useIcepakStore();

  const selectedTrials = project.trials.filter((t) =>
    compareTrialIds.includes(t.id),
  );
  const cols =
    selectedTrials.length <= 1
      ? 'grid-cols-1'
      : selectedTrials.length <= 4
        ? 'grid-cols-1 md:grid-cols-2'
        : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3';

  return (
    <div className="absolute inset-0 z-20 bg-[#11151d] flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-[#181d26] border-b border-[#343b46] shrink-0">
        <div className="flex items-center gap-2">
          <Columns3 className="w-4 h-4 text-sky-400" />
          <span className="font-semibold text-xs text-sky-300">
            So sánh 3D nhiều Trials đồng bộ ({selectedTrials.length} Trials — Chế độ: {postSettings.colorMode})
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {(['Iso', '+X', '+Y', '+Z'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setCameraView(m, m !== 'Iso')}
              className="px-2 py-0.5 rounded bg-[#232a36] hover:bg-[#2f3848] border border-[#3a4354] text-[10px] text-gray-200"
            >
              {m}
            </button>
          ))}
          <button
            onClick={() => setShowTrialsCompare3D(false)}
            className="ml-2 flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600/80 hover:bg-rose-500 text-white text-[11px] font-semibold"
          >
            <X className="w-3.5 h-3.5" /> Đóng so sánh 3D
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {selectedTrials.length === 0 ? (
          <div className="h-full flex items-center justify-center text-gray-400 text-xs">
            Hãy tích chọn ít nhất 1 Trial ở thanh bên trái để so sánh.
          </div>
        ) : (
          <div className={`grid ${cols} gap-3`}>
            {selectedTrials.map((tr) => (
              <div
                key={tr.id}
                className="border border-[#343b46] rounded-lg overflow-hidden bg-[#141820] flex flex-col h-[380px]"
              >
                <div className="px-3 py-1.5 bg-[#1b2029] border-b border-[#2e3440] flex items-center justify-between text-[11px] shrink-0">
                  <span className="font-semibold text-amber-300 truncate">
                    {tr.name}
                  </span>
                  <span className="font-mono text-sky-300">
                    Max: {tr.results.domainMaxTempC.toFixed(2)} °C | {tr.results.status}
                  </span>
                </div>
                <div className="flex-1 relative min-h-0">
                  <Viewport3D overrideTrialId={tr.id} hideToolbar />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
