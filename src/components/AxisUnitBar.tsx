import React from 'react';
import { Link2, RotateCcw } from 'lucide-react';
import { UnitStage, useIcepakStore } from '../store/useIcepakStore';
import { LENGTH_UNITS, LengthUnit } from '../utils/lengthUnits';

interface AxisUnitBarProps {
  stage: UnitStage;
  compact?: boolean;
}

export const AxisUnitBar: React.FC<AxisUnitBarProps> = ({ stage, compact = false }) => {
  const { axisUnits, setAxisUnit, syncStageUnits, resetStageUnitsDefault } =
    useIcepakStore();
  const units = axisUnits[stage];
  const isAllDefault = units.x === 'mm' && units.y === 'mm' && units.z === 'mm';
  const isSynced = units.x === units.y && units.y === units.z;

  return (
    <div
      className={`bg-[#14171d] border border-[#2e3440] rounded ${
        compact ? 'p-1.5 space-y-1' : 'p-2 space-y-1.5'
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] font-semibold text-sky-300 uppercase">
          Đơn vị trục tọa độ (X / Y / Z)
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => syncStageUnits(stage, units.x)}
            className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] border ${
              isSynced
                ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                : 'bg-[#20242b] hover:bg-[#2a303b] border-[#3a4354] text-gray-200'
            }`}
            title={`Đồng bộ cả 3 trục X, Y, Z theo đơn vị trục X (${units.x})`}
          >
            <Link2 className="w-2.5 h-2.5" /> Đồng bộ ({units.x})
          </button>
          <button
            type="button"
            onClick={() => resetStageUnitsDefault(stage)}
            className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] border ${
              isAllDefault
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                : 'bg-[#20242b] hover:bg-[#2a303b] border-[#3a4354] text-gray-300'
            }`}
            title="Đồng bộ tất cả trục về đơn vị mặc định hiện tại (mm)"
          >
            <RotateCcw className="w-2.5 h-2.5" /> Mặc định (mm)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {(['x', 'y', 'z'] as const).map((axis) => (
          <label key={axis} className="flex items-center gap-1 text-[10px] text-gray-300">
            <span className="font-mono font-bold uppercase text-amber-300 w-3">
              {axis}:
            </span>
            <select
              value={units[axis]}
              onChange={(e) => setAxisUnit(stage, axis, e.target.value as LengthUnit)}
              className="flex-1 bg-[#11151d] text-white border border-[#3a4354] rounded px-1 py-0.5 text-[10px] focus:outline-none focus:border-amber-400"
            >
              {LENGTH_UNITS.map((u) => (
                <option key={u.id} value={u.id} className="bg-[#11151d] text-white">
                  {u.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </div>
  );
};
