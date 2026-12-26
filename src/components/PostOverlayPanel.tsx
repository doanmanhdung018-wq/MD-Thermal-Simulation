import React, { useMemo } from 'react';
import { useIcepakStore } from '../store/useIcepakStore';

export const PostOverlayPanel: React.FC = () => {
  const { project, postSettings, updatePostSettings } = useIcepakStore();
  const activeTrial = project.trials.find(
    (t) => t.id === project.activeTrialId,
  );
  const field = activeTrial?.results.field;

  const { label, vMin, vMax, isClamped } = useMemo(() => {
    const fv = postSettings.fieldVariable ?? 'Temperature';
    if (fv === 'AirSpeed') {
      let maxS = 3.0;
      if (field) {
        maxS = 0.1;
        for (let i = 0; i < field.velX.length; i++) {
          const s = Math.hypot(field.velX[i], field.velY[i], field.velZ[i]);
          if (s > maxS) maxS = s;
        }
      }
      if (postSettings.velRangeMode === 'Custom') {
        const mn = postSettings.velMinMs;
        const mx = Math.max(mn + 0.05, postSettings.velMaxMs);
        return { label: 'Speed (m/s)', vMin: mn, vMax: mx, isClamped: true };
      }
      return { label: 'Speed (m/s)', vMin: 0, vMax: maxS, isClamped: false };
    }
    if (fv === 'HeatFlux') {
      let maxQ = 5000;
      if (field) {
        maxQ = 10;
        for (let i = 0; i < field.heatFluxWm2.length; i++) {
          if (field.heatFluxWm2[i] > maxQ) maxQ = field.heatFluxWm2[i];
        }
      }
      return { label: 'Flux (W/m²)', vMin: 0, vMax: maxQ, isClamped: false };
    }
    if (fv === 'ElectricPotential') {
      let maxV = 0.05;
      if (field?.electricPotentialV) {
        maxV = 1e-4;
        for (let i = 0; i < field.electricPotentialV.length; i++) {
          if (field.electricPotentialV[i] > maxV) maxV = field.electricPotentialV[i];
        }
      }
      return { label: 'Potential (V)', vMin: 0, vMax: maxV, isClamped: false };
    }
    if (postSettings.tempRangeMode === 'Custom') {
      const mn = postSettings.tempMinC;
      const mx = Math.max(mn + 0.1, postSettings.tempMaxC);
      return { label: 'Temp (°C)', vMin: mn, vMax: mx, isClamped: true };
    }
    const tMin = activeTrial?.results.domainMinTempC ?? 25;
    const tMax = Math.max(tMin + 0.1, activeTrial?.results.domainMaxTempC ?? 85);
    return { label: 'Temp (°C)', vMin: tMin, vMax: tMax, isClamped: false };
  }, [
    postSettings.fieldVariable,
    postSettings.tempRangeMode,
    postSettings.tempMinC,
    postSettings.tempMaxC,
    postSettings.velRangeMode,
    postSettings.velMinMs,
    postSettings.velMaxMs,
    field,
    activeTrial,
  ]);

  const cab = project.cabinet;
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

  const ticks = [1, 0.75, 0.5, 0.25, 0].map((f) => {
    const val = vMin + f * (vMax - vMin);
    if (postSettings.fieldVariable === 'ElectricPotential') {
      return val.toFixed(4);
    }
    return val >= 1000 ? val.toFixed(0) : val.toFixed(1);
  });

  const tMin = activeTrial?.results.domainMinTempC ?? 25;
  const tMax = Math.max(tMin + 1, activeTrial?.results.domainMaxTempC ?? 85);

  return (
    <>
      {/* ANSYS Rainbow / Jet Colorbar */}
      <div className="absolute top-3 right-3 bg-black/75 border border-[#343b46] rounded p-2 text-[10px] text-gray-200 select-none pointer-events-auto">
        <div className="text-center font-semibold text-amber-300 mb-1">
          {label}
          {isClamped && (
            <div className="text-[9px] font-normal text-rose-300">(Giới hạn)</div>
          )}
        </div>
        <div className="flex items-stretch gap-1.5">
          <div
            className="w-3.5 h-36 rounded-sm border border-white/20"
            style={{
              background:
                'linear-gradient(to bottom, #ff0000 0%, #ffff00 25%, #00ff00 50%, #00ffff 75%, #0000ff 100%)',
            }}
          />
          <div className="flex flex-col justify-between font-mono text-[10px]">
            {ticks.map((val, i) => (
              <span key={i}>{val}</span>
            ))}
          </div>
        </div>
      </div>

      {/* Plane Cut Slider Control */}
      {postSettings.colorMode === 'PlaneCut' && (
        <div className="absolute bottom-3 left-3 bg-black/80 border border-[#343b46] rounded px-3 py-2 text-xs text-gray-200 flex items-center gap-3 pointer-events-auto">
          <span className="text-[11px] font-medium text-sky-300">
            Mặt cắt ({postSettings.planeAxis}):
          </span>
          <input
            type="range"
            min={axisMin}
            max={axisMax}
            step={1}
            value={Math.min(axisMax, Math.max(axisMin, postSettings.planePositionMm))}
            onChange={(e) =>
              updatePostSettings({ planePositionMm: parseFloat(e.target.value) })
            }
            className="w-40 accent-amber-400"
          />
          <span className="font-mono text-[11px] w-16 text-right">
            {postSettings.planePositionMm.toFixed(0)} mm
          </span>
        </div>
      )}

      {/* Iso-Surface Threshold Slider Control */}
      {postSettings.colorMode === 'IsoSurface' && (
        <div className="absolute bottom-3 left-3 bg-black/80 border border-[#343b46] rounded px-3 py-2 text-xs text-gray-200 flex items-center gap-3 pointer-events-auto">
          <span className="text-[11px] font-medium text-rose-300">
            Ngưỡng Iso-Surface (T ≥):
          </span>
          <input
            type="range"
            min={Math.floor(tMin)}
            max={Math.ceil(tMax)}
            step={0.5}
            value={Math.min(tMax, Math.max(tMin, postSettings.isoThresholdC))}
            onChange={(e) =>
              updatePostSettings({ isoThresholdC: parseFloat(e.target.value) })
            }
            className="w-40 accent-rose-400"
          />
          <span className="font-mono text-[11px] w-16 text-right">
            {postSettings.isoThresholdC.toFixed(1)} °C
          </span>
        </div>
      )}
    </>
  );
};
