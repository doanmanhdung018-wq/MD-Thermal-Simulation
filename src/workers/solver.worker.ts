import {
  buildTrialResults,
  initSolverContext,
  SolverContext,
  stepSolverIteration,
} from '../engine/fvmSolver';
import { IcepakProject, ParametricTrial, TrialResults } from '../types/icepak';

export type WorkerInMessage =
  | { type: 'START_OR_RESUME'; project: IcepakProject; trial: ParametricTrial }
  | { type: 'PAUSE' }
  | { type: 'STOP' };

export type WorkerOutMessage =
  | { type: 'PROGRESS'; trialId: string; results: TrialResults }
  | { type: 'PAUSED'; trialId: string; results: TrialResults }
  | { type: 'COMPLETED'; trialId: string; results: TrialResults }
  | { type: 'STOPPED'; trialId: string; results: TrialResults }
  | { type: 'ERROR'; trialId: string; message: string };

let activeCtx: SolverContext | null = null;
let timerId: number | null = null;
let isPaused = false;

function clearLoop() {
  if (timerId !== null) {
    self.clearTimeout(timerId);
    timerId = null;
  }
}

function runTick() {
  if (!activeCtx || isPaused) return;

  // Advance 1 iteration per tick so the convergence plot records & connects every iteration live
  const res = stepSolverIteration(activeCtx);
  const done = res.done;
  const converged =
    done &&
    activeCtx.project.solverSettings.mode === 'SteadyState' &&
    res.energyResidual <= activeCtx.project.solverSettings.convergenceTol &&
    res.flowResidual <= (activeCtx.project.solverSettings.flowConvergenceTol ?? 1e-3);

  if (done) {
    const finalStatus = converged ? 'Converged' : 'Completed';
    const results = buildTrialResults(activeCtx, finalStatus, true);
    const trialId = activeCtx.trial.id;
    activeCtx = null;
    self.postMessage({ type: 'COMPLETED', trialId, results } satisfies WorkerOutMessage);
    return;
  }

  // Send live history every single iteration; send full 3D field every 4 iterations
  const includeField =
    activeCtx.currentIteration === 1 || activeCtx.currentIteration % 4 === 0;
  const results = buildTrialResults(activeCtx, 'Running', includeField);
  self.postMessage({
    type: 'PROGRESS',
    trialId: activeCtx.trial.id,
    results,
  } satisfies WorkerOutMessage);

  timerId = self.setTimeout(runTick, 28);
}

self.onmessage = (e: MessageEvent<WorkerInMessage>) => {
  const msg = e.data;
  if (msg.type === 'START_OR_RESUME') {
    clearLoop();
    isPaused = false;
    try {
      activeCtx = initSolverContext(msg.project, msg.trial);
      runTick();
    } catch (err) {
      self.postMessage({
        type: 'ERROR',
        trialId: msg.trial.id,
        message: err instanceof Error ? err.message : 'Solver initialization failed',
      } satisfies WorkerOutMessage);
    }
  } else if (msg.type === 'PAUSE') {
    isPaused = true;
    clearLoop();
    if (activeCtx) {
      const results = buildTrialResults(activeCtx, 'Paused', true);
      self.postMessage({
        type: 'PAUSED',
        trialId: activeCtx.trial.id,
        results,
      } satisfies WorkerOutMessage);
    }
  } else if (msg.type === 'STOP') {
    isPaused = true;
    clearLoop();
    if (activeCtx) {
      const results = buildTrialResults(activeCtx, 'Completed', true);
      const trialId = activeCtx.trial.id;
      activeCtx = null;
      self.postMessage({
        type: 'STOPPED',
        trialId,
        results,
      } satisfies WorkerOutMessage);
    }
  }
};
