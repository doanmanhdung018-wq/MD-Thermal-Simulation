import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { RibbonBar } from './components/RibbonBar';
import { LeftStageSidebar } from './components/LeftStageSidebar';
import { Viewport3D } from './components/Viewport3D';
import { PostOverlayPanel } from './components/PostOverlayPanel';
import { TrialsPanel } from './components/TrialsPanel';
import { MonitorsChartsPanel } from './components/MonitorsChartsPanel';
import { PropertiesPanel } from './components/PropertiesPanel';
import { MultiChartOverlay, MultiTrialCompare3D } from './components/ResultsOverlayViews';
import { KakashiGuideOverlay } from './components/KakashiGuideOverlay';
import { HelpDrawerTab, HelpTheoryDrawer } from './components/HelpTheoryDrawer';
import { useIcepakStore } from './store/useIcepakStore';
import { generateCartesianMesh } from './engine/mesher';
import { loadProjectFromIndexedDb } from './io/indexedDbStorage';
import { saveTutorialSnapshot } from './io/cloudTutorialStore';
import { validateIcepakProject } from './io/projectFile';
import { saveTextFile } from './io/fileSaveHelper';
import {
  buildFieldDataCsv,
  buildTrialMonitorsHistoryCsv,
  buildTrialsSummaryCsv,
} from './io/csvExporters';
import { WorkerInMessage, WorkerOutMessage } from './workers/solver.worker';

export function App() {
  const workerRef = useRef<Worker | null>(null);
  const batchQueueRef = useRef<string[]>([]);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(320);
  const [bottomCollapsed, setBottomCollapsed] = useState(false);
  const [bottomHeight, setBottomHeight] = useState(210);
  const [solveBottomMode, setSolveBottomMode] = useState<'hidden' | 'trials' | 'charts'>('hidden');
  const [kakashiOpen, setKakashiOpen] = useState(false);
  const [kakashiStartStep, setKakashiStartStep] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpTab, setHelpTab] = useState<HelpDrawerTab>('ui');

  const startResizeSidebar = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(240, Math.min(480, startW + (ev.clientX - startX)));
      setSidebarWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeBottom = (e: React.MouseEvent) => {
    e.preventDefault();
    if (bottomCollapsed) setBottomCollapsed(false);
    const startY = e.clientY;
    const startH = bottomCollapsed ? 210 : bottomHeight;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(130, Math.min(540, startH - (ev.clientY - startY)));
      setBottomHeight(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const {
    project,
    selection,
    activeRibbonTab,
    postSettings,
    showChartsOverlay,
    showTrialsCompare3D,
    downloadSettings,
    setProject,
    setMeshData,
    setActiveTrial,
    updateTrialResults,
    setIsBatchRunning,
    setCompletionNotice,
    appendConsoleLog,
  } = useIcepakStore();

  // Restore autosaved project from IndexedDB on first mount
  useEffect(() => {
    void (async () => {
      const saved = await loadProjectFromIndexedDb();
      if (saved) {
        try {
          const valid = validateIcepakProject(saved);
          setProject(valid);
          appendConsoleLog(
            `Restored autosaved session (${valid.projectName}) from IndexedDB.`,
          );
        } catch {
          // ignore corrupted autosave
        }
      }
    })();
  }, [setProject, appendConsoleLog]);

  const startWorkerForTrial = useCallback(
    (trialId: string) => {
      const state = useIcepakStore.getState();
      const trial = state.project.trials.find((t) => t.id === trialId);
      if (!trial) return;

      const mesh = generateCartesianMesh(state.project, trial);
      setMeshData(mesh);
      setActiveTrial(trialId);
      updateTrialResults(trialId, { status: 'Running' });
      appendConsoleLog(
        `Starting solver for ${trial.name} (${mesh.totalCells} cells, ${state.project.solverSettings.mode})...`,
      );

      workerRef.current?.postMessage({
        type: 'START_OR_RESUME',
        project: state.project,
        trial,
      } satisfies WorkerInMessage);
    },
    [setMeshData, setActiveTrial, updateTrialResults, appendConsoleLog],
  );

  // Initialize Solver Web Worker
  useEffect(() => {
    const worker = new Worker(
      new URL('./workers/solver.worker.ts', import.meta.url),
      { type: 'module' },
    );

    worker.onmessage = (e: MessageEvent<WorkerOutMessage>) => {
      const msg = e.data;
      if (msg.type === 'PROGRESS') {
        updateTrialResults(msg.trialId, msg.results);
      } else if (msg.type === 'PAUSED') {
        updateTrialResults(msg.trialId, msg.results);
        batchQueueRef.current = [];
        setIsBatchRunning(false);
        appendConsoleLog(
          `Paused ${msg.trialId} at iteration ${msg.results.currentIteration}. Checkpoint saved.`,
        );
      } else if (msg.type === 'STOPPED') {
        updateTrialResults(msg.trialId, msg.results);
        batchQueueRef.current = [];
        setIsBatchRunning(false);
        appendConsoleLog(`Stopped ${msg.trialId}.`);
      } else if (msg.type === 'COMPLETED') {
        updateTrialResults(msg.trialId, msg.results);
        const finishedTrial = useIcepakStore
          .getState()
          .project.trials.find((t) => t.id === msg.trialId);
        appendConsoleLog(
          `Hoàn tất ${finishedTrial?.name ?? msg.trialId}: ${msg.results.status} | Max Temp = ${msg.results.domainMaxTempC.toFixed(2)} °C`,
        );

        const nextTrialId = batchQueueRef.current.shift();
        if (nextTrialId) {
          startWorkerForTrial(nextTrialId);
        } else {
          setIsBatchRunning(false);
          const latestState = useIcepakStore.getState();
          void saveTutorialSnapshot(latestState.activePresetId, latestState.project);
          setCompletionNotice({
            trialId: msg.trialId,
            trialName: finishedTrial?.name ?? msg.trialId,
            status: msg.results.status,
            iterations: msg.results.currentIteration,
            maxTempC: msg.results.domainMaxTempC,
            maxTempComponent: msg.results.maxTempComponent,
          });
        }
      } else if (msg.type === 'ERROR') {
        updateTrialResults(msg.trialId, {
          status: 'Error',
          errorMessage: msg.message,
        });
        batchQueueRef.current = [];
        setIsBatchRunning(false);
        appendConsoleLog(`ERROR in ${msg.trialId}: ${msg.message}`);
      }
    };

    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [updateTrialResults, setIsBatchRunning, setCompletionNotice, appendConsoleLog, startWorkerForTrial]);

  const handleGenerateMesh = () => {
    const activeTrial = project.trials.find(
      (t) => t.id === project.activeTrialId,
    );
    const mesh = generateCartesianMesh(project, activeTrial);
    setMeshData(mesh);
    useIcepakStore.getState().updateMeshSettings({ showMesh: true });
    appendConsoleLog(
      `Generated ${mesh.meshMode} Hexa-Cartesian Mesh: Global ${mesh.nx}×${mesh.ny}×${mesh.nz} (${mesh.totalCells} cells)` +
        (mesh.subRegions.length > 0
          ? ` + ${mesh.subRegions.length} Non-Conformal Region(s) = ${mesh.totalCombinedCells} total cells.`
          : '.'),
    );
  };

  const expandBottomForSolve = () => {
    setSolveBottomMode('charts');
    setBottomCollapsed(false);
    setBottomHeight(Math.max(460, window.innerHeight - 150));
  };

  const handleRunActiveTrial = () => {
    if (activeRibbonTab === 'Solve') expandBottomForSolve();
    batchQueueRef.current = [];
    setIsBatchRunning(false);
    startWorkerForTrial(project.activeTrialId);
  };

  const handleRunAllTrials = () => {
    if (activeRibbonTab === 'Solve') expandBottomForSolve();
    const enabled = project.trials.filter((t) => t.enabled).map((t) => t.id);
    if (enabled.length === 0) return;
    const [first, ...rest] = enabled;
    batchQueueRef.current = rest;
    setIsBatchRunning(true);
    appendConsoleLog(`Batch queue started (${enabled.length} trials).`);
    startWorkerForTrial(first);
  };

  const handlePauseSolver = () => {
    workerRef.current?.postMessage({ type: 'PAUSE' } satisfies WorkerInMessage);
  };

  const handleResumeSolver = (trialId?: string) => {
    if (activeRibbonTab === 'Solve') expandBottomForSolve();
    const targetId = trialId ?? project.activeTrialId;
    startWorkerForTrial(targetId);
  };

  const handleStopSolver = () => {
    workerRef.current?.postMessage({ type: 'STOP' } satisfies WorkerInMessage);
  };

  const safeBaseName =
    (downloadSettings.customFileName || project.projectName)
      .trim()
      .replace(/[^\w.-]+/g, '_') || 'icepak_export';

  const handleExportSummaryCsv = async () => {
    const csv = buildTrialsSummaryCsv(project);
    await saveTextFile(
      `${safeBaseName}_trials_summary.csv`,
      csv,
      'text/csv;charset=utf-8;',
      downloadSettings.dirHandle,
    );
    appendConsoleLog(`Đã xuất ${safeBaseName}_trials_summary.csv.`);
  };

  const handleExportMonitorsCsv = async () => {
    const trial = project.trials.find((t) => t.id === project.activeTrialId);
    if (!trial) return;
    const csv = buildTrialMonitorsHistoryCsv(project, trial);
    await saveTextFile(
      `${safeBaseName}_trial_monitors_history.csv`,
      csv,
      'text/csv;charset=utf-8;',
      downloadSettings.dirHandle,
    );
    appendConsoleLog(`Đã xuất ${safeBaseName}_trial_monitors_history.csv.`);
  };

  const handleExportFieldCsv = async (scope: '3D' | 'PlaneCut') => {
    const trial = project.trials.find((t) => t.id === project.activeTrialId);
    if (!trial) return;
    try {
      const csv = buildFieldDataCsv(
        project,
        trial,
        scope,
        postSettings.planeAxis,
        postSettings.planePositionMm,
      );
      const fname =
        scope === 'PlaneCut'
          ? `${safeBaseName}_plane_cut_field.csv`
          : `${safeBaseName}_3d_field.csv`;
      await saveTextFile(
        fname,
        csv,
        'text/csv;charset=utf-8;',
        downloadSettings.dirHandle,
      );
      appendConsoleLog(`Đã xuất ${fname}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed';
      alert(msg);
    }
  };

  const showModelingProperties =
    activeRibbonTab === 'Modeling' &&
    (selection.kind === 'object' || selection.kind === 'monitor');
  const showSolveBottom =
    (activeRibbonTab === 'Solve' || activeRibbonTab === 'Trials') &&
    solveBottomMode !== 'hidden';
  const hasBottomDock = showModelingProperties || showSolveBottom;

  return (
    <div className="flex flex-col h-screen w-screen bg-[#181b20] text-[#e5e7eb] overflow-hidden">
      <RibbonBar
        onOpenKakashi={(startStep = 0) => {
          setHelpOpen(false);
          setKakashiStartStep(startStep);
          setKakashiOpen(true);
        }}
        onCloseKakashi={() => setKakashiOpen(false)}
        onOpenHelpDrawer={(tab) => {
          setKakashiOpen(false);
          setHelpTab(tab);
          setHelpOpen(true);
        }}
      />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left Sidebar: Collapsible & Resizable Stage Controls */}
        {sidebarCollapsed ? (
          <div className="w-8 bg-[#1b1f26] border-r border-[#343b46] flex flex-col items-center py-2 shrink-0 select-none">
            <button
              onClick={() => setSidebarCollapsed(false)}
              className="p-1 rounded bg-[#262b33] hover:bg-[#313844] border border-[#3a4250] text-amber-400"
              title="Mở thanh bên"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span
              className="mt-4 text-[10px] text-gray-400 tracking-wider uppercase"
              style={{ writingMode: 'vertical-rl' }}
            >
              Thanh thông số
            </span>
          </div>
        ) : (
          <div className="flex shrink-0 min-h-0">
            <aside
              style={{ width: `${sidebarWidth}px` }}
              className="border-r border-[#343b46] flex flex-col min-h-0 overflow-hidden relative"
            >
              <div className="flex items-center justify-between px-2.5 py-1 bg-[#181b20] border-b border-[#2c323c] shrink-0">
                <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide">
                  Bảng điều khiển chi tiết
                </span>
                <button
                  onClick={() => setSidebarCollapsed(true)}
                  className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#262b33] hover:bg-[#313844] border border-[#3a4250] text-[10px] text-amber-300"
                  title="Thu gọn thanh bên để mở rộng khung 3D"
                >
                  <ChevronLeft className="w-3 h-3" /> Thu gọn
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-hidden">
                <LeftStageSidebar
                  onGenerateMesh={handleGenerateMesh}
                  onRunActiveTrial={handleRunActiveTrial}
                  onRunAllTrials={handleRunAllTrials}
                  onPauseSolver={handlePauseSolver}
                  onResumeSolver={() => handleResumeSolver()}
                  onStopSolver={handleStopSolver}
                  onExportSummaryCsv={handleExportSummaryCsv}
                  onExportMonitorsCsv={handleExportMonitorsCsv}
                  onExportFieldCsv={handleExportFieldCsv}
                  onOpenTrialsTable={() => {
                    setSolveBottomMode('trials');
                    setBottomCollapsed(false);
                  }}
                />
              </div>
            </aside>
            {/* Drag handle to resize left sidebar */}
            <div
              onMouseDown={startResizeSidebar}
              className="w-1 bg-transparent hover:bg-amber-400/60 cursor-col-resize transition-colors shrink-0"
              title="Kéo để thay đổi độ rộng thanh bên"
            />
          </div>
        )}

        {/* Main Center Workspace + Stage-Aware Bottom Dock */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <div className="flex-1 relative min-h-0 overflow-hidden">
            <Viewport3D />
            <PostOverlayPanel />

            {activeRibbonTab === 'Results' && showTrialsCompare3D && (
              <MultiTrialCompare3D />
            )}
            {activeRibbonTab === 'Results' && showChartsOverlay && (
              <MultiChartOverlay />
            )}
          </div>

          {hasBottomDock && (
            <>
              <div
                onMouseDown={startResizeBottom}
                className="h-1.5 bg-[#20242b] hover:bg-amber-400/70 border-t border-[#343b46] cursor-row-resize transition-colors shrink-0 flex items-center justify-center"
                title="Kéo lên/xuống để chỉnh độ cao khung dưới"
              >
                <div className="w-10 h-0.5 rounded bg-gray-500/70" />
              </div>

              <div
                style={{
                  height:
                    showSolveBottom && bottomCollapsed
                      ? '36px'
                      : `${Math.max(showModelingProperties || (showSolveBottom && solveBottomMode === 'trials') ? 250 : 210, bottomHeight)}px`,
                }}
                className="shrink-0 transition-[height] duration-75 overflow-hidden border-t border-[#343b46] bg-[#1b1f26]"
              >
                {showModelingProperties && (
                  <div className="h-full flex flex-col overflow-hidden">
                    <div className="flex items-center justify-between px-3 py-1 bg-[#16191f] border-b border-[#2c323c] shrink-0">
                      <span className="text-[11px] font-semibold text-amber-300 uppercase tracking-wide">
                        Properties / Details
                      </span>
                      <button
                        onClick={() =>
                          useIcepakStore.getState().setSelection({ kind: 'cabinet' })
                        }
                        className="px-2.5 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/45 border border-emerald-400/60 text-emerald-200 text-[11px] font-semibold"
                        title="Đóng bảng Details sau khi chỉnh xong (bấm vào linh kiện để mở lại)"
                      >
                        Đóng Details / Xong ✓
                      </button>
                    </div>
                    <div className="flex-1 overflow-y-auto">
                      <PropertiesPanel />
                    </div>
                  </div>
                )}
                {showSolveBottom && (
                  <div className="h-full overflow-hidden">
                    {solveBottomMode === 'trials' ? (
                      <TrialsPanel
                        onRunTrial={(id) => {
                          expandBottomForSolve();
                          batchQueueRef.current = [];
                          startWorkerForTrial(id);
                        }}
                        onPause={handlePauseSolver}
                        onResume={(id) => handleResumeSolver(id)}
                        expanded={bottomHeight >= 340}
                        onToggleExpand={() =>
                          setBottomHeight((h) =>
                            h >= 340 ? 250 : Math.max(460, window.innerHeight - 150),
                          )
                        }
                        onClose={() => setSolveBottomMode('hidden')}
                      />
                    ) : (
                      <MonitorsChartsPanel
                        collapsed={bottomCollapsed}
                        expanded={bottomHeight >= 340}
                        onToggleCollapse={() => setBottomCollapsed((c) => !c)}
                        onToggleExpand={() =>
                          setBottomHeight((h) =>
                            h >= 340 ? 210 : Math.max(460, window.innerHeight - 150),
                          )
                        }
                        onClose={() => setSolveBottomMode('hidden')}
                      />
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>

      <KakashiGuideOverlay
        isOpen={kakashiOpen}
        initialStepIdx={kakashiStartStep}
        onClose={() => setKakashiOpen(false)}
        onTriggerAutoSolve={handleRunAllTrials}
      />
      <HelpTheoryDrawer
        isOpen={helpOpen}
        activeTab={helpTab}
        onChangeTab={setHelpTab}
        onClose={() => setHelpOpen(false)}
        onLaunchKakashi={() => setKakashiOpen(true)}
      />
    </div>
  );
}

export default App;
