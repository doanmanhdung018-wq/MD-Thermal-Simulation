import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { KakashiAvatar } from './KakashiAvatar';
import { getTutorialGuideSteps } from '../data/tutorialGuides';
import { useIcepakStore } from '../store/useIcepakStore';
import { generateCartesianMesh } from '../engine/mesher';

interface KakashiGuideOverlayProps {
  isOpen: boolean;
  initialStepIdx?: number;
  onClose: () => void;
  onTriggerAutoSolve: () => void;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
  cx: number;
  cy: number;
}

interface BubblePlacement {
  left: number;
  top: number;
  side: 'right' | 'below' | 'above' | 'left';
}

const BUBBLE_W = 365;
const BUBBLE_H_EST = 275;
const GAP = 18;

function computeNonOverlappingPlacement(rect: TargetRect | null): BubblePlacement {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const w = Math.min(BUBBLE_W, vw - 24);
  const h = Math.min(BUBBLE_H_EST, vh - 24);

  if (!rect) {
    return {
      left: Math.max(12, vw - w - 24),
      top: Math.max(12, vh - h - 24),
      side: 'left',
    };
  }

  const clampX = (x: number) => Math.max(12, Math.min(vw - w - 12, x));
  const clampY = (y: number) => Math.max(12, Math.min(vh - h - 12, y));

  const overlaps = (bx: number, by: number) =>
    bx < rect.right + 8 &&
    bx + w > rect.left - 8 &&
    by < rect.bottom + 8 &&
    by + h > rect.top - 8;

  // 1. Prefer Right of target (great for Left Sidebar buttons)
  if (rect.right + GAP + w <= vw - 12) {
    const bx = rect.right + GAP;
    const by = clampY(rect.cy - h * 0.4);
    if (!overlaps(bx, by)) return { left: bx, top: by, side: 'right' };
  }

  // 2. Prefer Below target (great for Top Ribbon tabs)
  if (rect.bottom + GAP + h <= vh - 12) {
    const bx = clampX(rect.cx - w * 0.35);
    const by = rect.bottom + GAP;
    if (!overlaps(bx, by)) return { left: bx, top: by, side: 'below' };
  }

  // 3. Above target
  if (rect.top - GAP - h >= 12) {
    const bx = clampX(rect.cx - w * 0.5);
    const by = rect.top - GAP - h;
    if (!overlaps(bx, by)) return { left: bx, top: by, side: 'above' };
  }

  // 4. Left of target
  if (rect.left - GAP - w >= 12) {
    const bx = rect.left - GAP - w;
    const by = clampY(rect.cy - h * 0.4);
    if (!overlaps(bx, by)) return { left: bx, top: by, side: 'left' };
  }

  // Fallback: place in the corner furthest from target center
  const farLeft = rect.cx > vw / 2 ? 16 : vw - w - 16;
  const farTop = rect.cy > vh / 2 ? 72 : vh - h - 16;
  return { left: farLeft, top: farTop, side: rect.cx > vw / 2 ? 'left' : 'right' };
}

export const KakashiGuideOverlay: React.FC<KakashiGuideOverlayProps> = ({
  isOpen,
  initialStepIdx = 0,
  onClose,
  onTriggerAutoSolve,
}) => {
  const {
    project,
    activePresetId,
    setActiveRibbonTab,
    setBottomTab,
    setMeshData,
    updatePostSettings,
    isBatchRunning,
    appendConsoleLog,
  } = useIcepakStore();

  const [mode, setMode] = useState<'auto' | 'coach'>('coach');
  const [stepIdx, setStepIdx] = useState(0);
  const [autoRunning, setAutoRunning] = useState(false);
  const [waitingForSolver, setWaitingForSolver] = useState(false);
  const [spotlight, setSpotlight] = useState<TargetRect | null>(null);
  const prevBatchRunningRef = useRef(isBatchRunning);

  const plan = useMemo(
    () => getTutorialGuideSteps(activePresetId, project),
    [activePresetId, project],
  );

  const safeIdx = Math.min(stepIdx, Math.max(0, plan.steps.length - 1));
  const currentStep = plan.steps[safeIdx];

  useEffect(() => {
    if (isOpen) {
      setStepIdx(Math.max(0, Math.min(plan.steps.length - 1, initialStepIdx)));
      setAutoRunning(false);
      setWaitingForSolver(false);
    }
  }, [isOpen, activePresetId, initialStepIdx, plan.steps.length]);

  // Switch tab automatically in coach mode too if user advances step so target exists on screen
  useEffect(() => {
    if (!isOpen || !currentStep) return;
    setActiveRibbonTab(currentStep.stage);
    if (currentStep.bottomTab) {
      setBottomTab(currentStep.bottomTab);
    }
  }, [isOpen, currentStep, setActiveRibbonTab, setBottomTab]);

  // Locate & scroll to target DOM element for spotlight + Kakashi movement
  useEffect(() => {
    if (!isOpen || !currentStep) {
      setSpotlight(null);
      return;
    }

    const measure = () => {
      const el = document.querySelector(
        `[data-guide="${currentStep.targetId}"]`,
      ) as HTMLElement | null;
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          setSpotlight({
            top: r.top - 4,
            left: r.left - 4,
            width: r.width + 8,
            height: r.height + 8,
            right: r.right + 4,
            bottom: r.bottom + 4,
            cx: r.left + r.width / 2,
            cy: r.top + r.height / 2,
          });
          return;
        }
      }
      setSpotlight(null);
    };

    const scrollAndMeasure = () => {
      const el = document.querySelector(
        `[data-guide="${currentStep.targetId}"]`,
      ) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
      measure();
    };

    const t1 = window.setTimeout(scrollAndMeasure, 90);
    const t2 = window.setTimeout(measure, 320);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [isOpen, currentStep, safeIdx]);

  // Execute step action when Auto-Demo is running
  useEffect(() => {
    if (!isOpen || mode !== 'auto' || !autoRunning || !currentStep) return;

    setActiveRibbonTab(currentStep.stage);
    if (currentStep.bottomTab) {
      setBottomTab(currentStep.bottomTab);
    }

    if (currentStep.generateMesh) {
      const trial =
        project.trials.find((t) => t.id === project.activeTrialId) ??
        project.trials[0];
      const m = generateCartesianMesh(project, trial);
      setMeshData(m);
      appendConsoleLog(
        `[Kakashi Auto-Demo] Đã tạo lưới ${m.meshMode}: ${m.totalCombinedCells.toLocaleString()} cells.`,
      );
    }

    if (currentStep.postAction) {
      updatePostSettings(currentStep.postAction);
    }

    if (currentStep.runSolver) {
      if (!isBatchRunning && !waitingForSolver) {
        setWaitingForSolver(true);
        appendConsoleLog(
          `[Kakashi Auto-Demo] Bắt đầu chạy bộ giải FVM cho ${plan.tutorialTitle}...`,
        );
        onTriggerAutoSolve();
      }
      return;
    }

    const timer = window.setTimeout(() => {
      if (safeIdx < plan.steps.length - 1) {
        setStepIdx((i) => i + 1);
      } else {
        setAutoRunning(false);
        appendConsoleLog(
          `[Kakashi Auto-Demo] Đã hoàn tất hướng dẫn ${plan.tutorialTitle}!`,
        );
      }
    }, 3400);

    return () => window.clearTimeout(timer);
  }, [
    isOpen,
    mode,
    autoRunning,
    safeIdx,
    currentStep,
    plan.steps.length,
    plan.tutorialTitle,
    isBatchRunning,
    waitingForSolver,
  ]);

  useEffect(() => {
    const wasRunning = prevBatchRunningRef.current;
    prevBatchRunningRef.current = isBatchRunning;
    if (
      wasRunning &&
      !isBatchRunning &&
      waitingForSolver &&
      mode === 'auto' &&
      autoRunning
    ) {
      setWaitingForSolver(false);
      const timer = window.setTimeout(() => {
        if (safeIdx < plan.steps.length - 1) {
          setStepIdx((i) => i + 1);
        } else {
          setAutoRunning(false);
        }
      }, 1200);
      return () => window.clearTimeout(timer);
    }
  }, [isBatchRunning, waitingForSolver, mode, autoRunning, safeIdx, plan.steps.length]);

  const placement = useMemo(
    () => computeNonOverlappingPlacement(spotlight),
    [spotlight],
  );

  if (!isOpen || !currentStep) return null;

  // Compute pointing line from Kakashi avatar center to target button edge
  const kakashiCenterX = placement.left + 38;
  const kakashiCenterY = placement.top + 48;

  return (
    <>
      {/* Spotlight Ring around the exact button to click (non-blocking pointer-events-none) */}
      {spotlight && (
        <div
          className="fixed z-40 pointer-events-none rounded-md border-2 border-amber-400 shadow-[0_0_0_4px_rgba(251,191,36,0.3),0_0_24px_rgba(56,189,248,0.65)] animate-pulse transition-all duration-300"
          style={{
            top: spotlight.top,
            left: spotlight.left,
            width: spotlight.width,
            height: spotlight.height,
          }}
        />
      )}

      {/* Animated Pointer Arrow connecting Kakashi to the target control */}
      {spotlight && (
        <svg
          className="fixed inset-0 z-40 pointer-events-none w-screen h-screen"
          aria-hidden="true"
        >
          <defs>
            <marker
              id="kakashiPointerArrow"
              markerWidth="10"
              markerHeight="10"
              refX="8"
              refY="5"
              orient="auto"
            >
              <path d="M0,1 L9,5 L0,9 L2,5 Z" fill="#fbbf24" />
            </marker>
          </defs>
          <line
            x1={kakashiCenterX}
            y1={kakashiCenterY}
            x2={spotlight.cx}
            y2={spotlight.cy}
            stroke="#fbbf24"
            strokeWidth="2.5"
            strokeDasharray="6 4"
            markerEnd="url(#kakashiPointerArrow)"
            opacity="0.9"
          />
        </svg>
      )}

      {/* Moving Kakashi + Non-Overlapping Speech Bubble */}
      <div
        className="fixed z-50 pointer-events-auto flex items-start gap-2 transition-all duration-500 ease-out"
        style={{
          left: placement.left,
          top: placement.top,
          width: `min(${BUBBLE_W}px, calc(100vw - 24px))`,
        }}
      >
        {/* Floating Moving Kakashi Avatar */}
        <div className="flex flex-col items-center shrink-0 -mt-1">
          <div className="animate-bounce" style={{ animationDuration: '2.6s' }}>
            <KakashiAvatar mode={mode} size={66} />
          </div>
          <span className="mt-1 px-1.5 py-0.5 rounded bg-[#0f172a]/95 border border-sky-400/60 text-sky-300 font-bold text-[9px] shadow">
            {safeIdx + 1}/{plan.steps.length}
          </span>
        </div>

        {/* Compact Speech Bubble (never covers the target button) */}
        <div className="flex-1 bg-[#131822]/95 backdrop-blur-md border-2 border-sky-500/75 rounded-xl shadow-[0_14px_38px_rgba(0,0,0,0.85)] text-[11px] text-gray-200 overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-2.5 py-1.5 bg-[#1b2330] border-b border-sky-500/35">
            <span className="font-semibold text-amber-300 truncate pr-1">
              {currentStep.title}
            </span>
            <button
              onClick={() => {
                setAutoRunning(false);
                onClose();
              }}
              className="p-0.5 rounded hover:bg-white/10 text-gray-400 hover:text-white shrink-0"
              title="Đóng Kakashi"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 2 Modes */}
          <div className="px-2.5 py-1.5 bg-[#0f141c] border-b border-[#27303f] grid grid-cols-2 gap-1">
            <button
              onClick={() => {
                setMode('auto');
                setAutoRunning(true);
              }}
              className={`flex items-center justify-center gap-1 px-1.5 py-1 rounded border text-[10px] font-medium ${
                mode === 'auto'
                  ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                  : 'bg-[#181f2a] border-[#2e3847] text-gray-400 hover:text-gray-200'
              }`}
            >
              <Sparkles className="w-3 h-3" /> 1. Tự thao tác
            </button>
            <button
              onClick={() => {
                setMode('coach');
                setAutoRunning(false);
                setWaitingForSolver(false);
                setActiveRibbonTab(currentStep.stage);
              }}
              className={`flex items-center justify-center gap-1 px-1.5 py-1 rounded border text-[10px] font-medium ${
                mode === 'coach'
                  ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                  : 'bg-[#181f2a] border-[#2e3847] text-gray-400 hover:text-gray-200'
              }`}
            >
              <UserCheck className="w-3 h-3" /> 2. Bạn tự bấm
            </button>
          </div>

          {/* Speech Content */}
          <div className="p-2.5 space-y-1.5 max-h-[175px] overflow-y-auto">
            <div>
              <span className="text-[10px] font-bold uppercase text-amber-300">
                👉 Bấm vào ô này để:
              </span>
              <p className="text-gray-100 mt-0.5 leading-snug">
                {currentStep.whatToClick}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-sky-300">
                ⚙ Thông số:
              </span>
              <p className="text-sky-100/90 mt-0.5 font-mono text-[10px] leading-snug">
                {currentStep.parameters}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-emerald-300">
                💡 Vì sao:
              </span>
              <p className="text-gray-300 mt-0.5 leading-snug">
                {currentStep.whyReason}
              </p>
            </div>

            {waitingForSolver && (
              <div className="px-2 py-1 rounded bg-emerald-950/75 border border-emerald-500/50 text-emerald-200 text-[10px] animate-pulse">
                ⏳ Đang chờ bộ giải chạy xong...
              </div>
            )}
          </div>

          {/* Footer Controls */}
          <div className="px-2.5 py-1.5 bg-[#0f141c] border-t border-[#27303f] flex items-center justify-between gap-1">
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  setAutoRunning(false);
                  setWaitingForSolver(false);
                  setStepIdx(0);
                  setActiveRibbonTab(plan.steps[0].stage);
                }}
                className="px-1.5 py-0.5 rounded bg-[#1b2330] hover:bg-[#263042] border border-[#2e3847] text-gray-300 flex items-center gap-0.5 text-[10px]"
                title="Từ đầu"
              >
                <RotateCcw className="w-2.5 h-2.5" /> Lại
              </button>
              {mode === 'auto' && (
                <button
                  onClick={() => setAutoRunning((v) => !v)}
                  className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium flex items-center gap-0.5 text-[10px]"
                >
                  {autoRunning ? (
                    <>
                      <Pause className="w-2.5 h-2.5" /> Dừng
                    </>
                  ) : (
                    <>
                      <Play className="w-2.5 h-2.5" /> Chạy
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                disabled={safeIdx === 0}
                onClick={() => {
                  setAutoRunning(false);
                  setWaitingForSolver(false);
                  const next = Math.max(0, safeIdx - 1);
                  setStepIdx(next);
                  setActiveRibbonTab(plan.steps[next].stage);
                }}
                className="px-1.5 py-0.5 rounded bg-[#1b2330] hover:bg-[#263042] disabled:opacity-40 border border-[#2e3847] text-gray-200 flex items-center text-[10px]"
              >
                <ChevronLeft className="w-3 h-3" /> Trước
              </button>
              <button
                onClick={() => {
                  setAutoRunning(false);
                  setWaitingForSolver(false);
                  if (safeIdx < plan.steps.length - 1) {
                    const next = safeIdx + 1;
                    setStepIdx(next);
                    setActiveRibbonTab(plan.steps[next].stage);
                    if (plan.steps[next].postAction) {
                      updatePostSettings(plan.steps[next].postAction);
                    }
                  } else {
                    onClose();
                  }
                }}
                className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-semibold flex items-center text-[10px]"
              >
                {safeIdx < plan.steps.length - 1 ? (
                  <>
                    Tiếp <ChevronRight className="w-3 h-3" />
                  </>
                ) : (
                  'Xong ✓'
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
