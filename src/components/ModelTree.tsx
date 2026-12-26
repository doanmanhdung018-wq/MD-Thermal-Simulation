import React from 'react';
import {
  Box,
  Cpu,
  Eye,
  EyeOff,
  Fan,
  Flame,
  Grid,
  Layers,
  PlayCircle,
  Radio,
  Sliders,
  Trash2,
  Wind,
} from 'lucide-react';
import { useIcepakStore } from '../store/useIcepakStore';
import { IcepakObject, IcepakObjectType } from '../types/icepak';

const CATEGORY_ORDER: {
  type: IcepakObjectType;
  label: string;
  icon: React.ReactNode;
}[] = [
  { type: 'pcb', label: 'PCBs', icon: <Layers className="w-3.5 h-3.5 text-emerald-400" /> },
  { type: 'block', label: 'Blocks', icon: <Box className="w-3.5 h-3.5 text-slate-300" /> },
  { type: 'source', label: 'Sources', icon: <Flame className="w-3.5 h-3.5 text-orange-400" /> },
  { type: 'heatsink', label: 'Heatsinks', icon: <Cpu className="w-3.5 h-3.5 text-amber-300" /> },
  { type: 'fan', label: 'Fans', icon: <Fan className="w-3.5 h-3.5 text-sky-400" /> },
  { type: 'opening', label: 'Openings', icon: <Wind className="w-3.5 h-3.5 text-cyan-300" /> },
];

export const ModelTree: React.FC = () => {
  const {
    project,
    selection,
    setSelection,
    toggleObjectVisibility,
    deleteObject,
    deleteMonitorPoint,
    setActiveTrial,
  } = useIcepakStore();

  const isSelected = (kind: string, id?: string) => {
    if (selection.kind !== kind) return false;
    if ('id' in selection) return selection.id === id;
    return true;
  };

  return (
    <div className="flex flex-col h-full bg-[#20242b] text-xs select-none overflow-y-auto">
      <div className="px-3 py-2 border-b border-[#343b46] font-semibold text-gray-300 tracking-wide uppercase text-[11px] flex items-center justify-between">
        <span>Model Tree</span>
        <span className="text-[10px] text-gray-500">mm / W / °C</span>
      </div>

      <div className="p-1.5 space-y-1">
        {/* Cabinet */}
        <TreeItem
          label={`Cabinet (${project.cabinet.xMax - project.cabinet.xMin}×${project.cabinet.yMax - project.cabinet.yMin}×${project.cabinet.zMax - project.cabinet.zMin} mm)`}
          icon={<Box className="w-3.5 h-3.5 text-amber-400" />}
          active={isSelected('cabinet')}
          onClick={() => setSelection({ kind: 'cabinet' })}
        />

        {/* Object Categories */}
        {CATEGORY_ORDER.map((cat) => {
          const items = project.objects.filter((o) => o.type === cat.type);
          return (
            <div key={cat.type} className="pt-1">
              <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-gray-400">
                {cat.icon}
                <span>
                  {cat.label} ({items.length})
                </span>
              </div>
              <div className="pl-3 space-y-0.5">
                {items.map((obj: IcepakObject) => (
                  <div
                    key={obj.id}
                    onClick={() => setSelection({ kind: 'object', id: obj.id })}
                    className={`group flex items-center justify-between px-2 py-1 rounded cursor-pointer ${
                      isSelected('object', obj.id)
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                        : 'hover:bg-[#2a303a] text-gray-200 border border-transparent'
                    }`}
                  >
                    <span className="truncate">{obj.name}</span>
                    <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleObjectVisibility(obj.id);
                        }}
                        className="p-0.5 hover:text-amber-300"
                        title={obj.visible ? 'Hide' : 'Show'}
                      >
                        {obj.visible ? (
                          <Eye className="w-3 h-3" />
                        ) : (
                          <EyeOff className="w-3 h-3 text-gray-500" />
                        )}
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteObject(obj.id);
                        }}
                        className="p-0.5 hover:text-rose-400"
                        title="Delete"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}

        {/* Monitor Points */}
        <div className="pt-1">
          <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-gray-400">
            <Radio className="w-3.5 h-3.5 text-rose-400" />
            <span>Monitor Points ({project.monitorPoints.length})</span>
          </div>
          <div className="pl-3 space-y-0.5">
            {project.monitorPoints.map((mp) => (
              <div
                key={mp.id}
                onClick={() => setSelection({ kind: 'monitor', id: mp.id })}
                className={`group flex items-center justify-between px-2 py-1 rounded cursor-pointer ${
                  isSelected('monitor', mp.id)
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                    : 'hover:bg-[#2a303a] text-gray-200 border border-transparent'
                }`}
              >
                <span className="truncate">{mp.name}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteMonitorPoint(mp.id);
                  }}
                  className="p-0.5 opacity-70 hover:opacity-100 hover:text-rose-400"
                  title="Delete Monitor Point"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Mesh & Solver */}
        <div className="pt-2 border-t border-[#2c323c] space-y-0.5">
          <TreeItem
            label={`Mesh (${project.meshSettings.resolution})`}
            icon={<Grid className="w-3.5 h-3.5 text-amber-400" />}
            active={isSelected('mesh')}
            onClick={() => setSelection({ kind: 'mesh' })}
          />
          <TreeItem
            label={`Solver (${project.solverSettings.mode})`}
            icon={<Sliders className="w-3.5 h-3.5 text-sky-400" />}
            active={isSelected('solver')}
            onClick={() => setSelection({ kind: 'solver' })}
          />
        </div>

        {/* Parametric Trials */}
        <div className="pt-2 border-t border-[#2c323c]">
          <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-gray-400">
            <PlayCircle className="w-3.5 h-3.5 text-emerald-400" />
            <span>Parametric Trials ({project.trials.length})</span>
          </div>
          <div className="pl-3 space-y-0.5">
            {project.trials.map((t) => (
              <div
                key={t.id}
                onClick={() => {
                  setActiveTrial(t.id);
                  setSelection({ kind: 'trial', id: t.id });
                }}
                className={`flex items-center justify-between px-2 py-1 rounded cursor-pointer ${
                  project.activeTrialId === t.id
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40'
                    : 'hover:bg-[#2a303a] text-gray-300 border border-transparent'
                }`}
              >
                <span className="truncate">{t.name}</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#181b20] text-gray-400">
                  {t.results.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

const TreeItem: React.FC<{
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
}> = ({ label, icon, active, onClick }) => (
  <div
    onClick={onClick}
    className={`flex items-center gap-1.5 px-2 py-1.5 rounded cursor-pointer ${
      active
        ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
        : 'hover:bg-[#2a303a] text-gray-200 border border-transparent'
    }`}
  >
    {icon}
    <span className="truncate font-medium">{label}</span>
  </div>
);
