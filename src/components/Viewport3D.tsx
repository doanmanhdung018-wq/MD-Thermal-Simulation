import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, ThreeEvent, useThree } from '@react-three/fiber';
import {
  GizmoHelper,
  GizmoViewport,
  Html,
  Line,
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
} from '@react-three/drei';
import * as THREE from 'three';
import {
  CameraViewMode,
  CameraViewRequest,
  PostFieldVariable,
  useIcepakStore,
} from '../store/useIcepakStore';
import { getMaterial } from '../data/materials';
import { applyTrialOverrides } from '../engine/mesher';
import { sampleJetRgb } from '../engine/colormap';
import { HeatsinkObject, IcepakObject, TrialFieldData } from '../types/icepak';

const VIEW_BUTTONS: { mode: CameraViewMode; label: string; title: string }[] = [
  { mode: '+X', label: '+X', title: 'Nhìn vuông góc theo +X (mặt phẳng YZ)' },
  { mode: '-X', label: '-X', title: 'Nhìn vuông góc theo -X (mặt phẳng YZ)' },
  { mode: '+Y', label: '+Y', title: 'Nhìn vuông góc theo +Y (mặt phẳng XZ)' },
  { mode: '-Y', label: '-Y', title: 'Nhìn vuông góc theo -Y (mặt phẳng XZ)' },
  { mode: '+Z', label: '+Z', title: 'Nhìn vuông góc theo +Z (mặt phẳng XY)' },
  { mode: '-Z', label: '-Z', title: 'Nhìn vuông góc theo -Z (mặt phẳng XY)' },
  { mode: 'Iso', label: 'Iso', title: 'Góc nhìn phối cảnh 3D Isometric' },
];

const CameraRig: React.FC<{
  view: CameraViewRequest;
  cx: number;
  cy: number;
  cz: number;
  dx: number;
  dy: number;
  dz: number;
  syncedCamera?: import('../store/useIcepakStore').SyncedCameraState | null;
  onSyncCamera?: (pos: [number, number, number], target: [number, number, number]) => void;
}> = ({ view, cx, cy, cz, dx, dy, dz, syncedCamera, onSyncCamera }) => {
  const { camera, size } = useThree();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const controlsRef = useRef<any>(null);
  const lastAppliedSeqRef = useRef<number>(0);

  useEffect(() => {
    const span = Math.max(dx, dy, dz, 40);
    const dist = view.ortho ? span * 2.5 : span * 1.15;
    let pos: [number, number, number] = [cx + span * 1.15, cy - span * 1.15, cz + span * 0.9];
    let up: [number, number, number] = [0, 0, 1];
    let projW = span;
    let projH = span;

    switch (view.mode) {
      case '+X':
        pos = [cx + dist, cy, cz];
        up = [0, 0, 1];
        projW = dy;
        projH = dz;
        break;
      case '-X':
        pos = [cx - dist, cy, cz];
        up = [0, 0, 1];
        projW = dy;
        projH = dz;
        break;
      case '+Y':
        pos = [cx, cy + dist, cz];
        up = [0, 0, 1];
        projW = dx;
        projH = dz;
        break;
      case '-Y':
        pos = [cx, cy - dist, cz];
        up = [0, 0, 1];
        projW = dx;
        projH = dz;
        break;
      case '+Z':
        pos = [cx, cy, cz + dist];
        up = [0, 1, 0];
        projW = dx;
        projH = dy;
        break;
      case '-Z':
        pos = [cx, cy, cz - dist];
        up = [0, 1, 0];
        projW = dx;
        projH = dy;
        break;
      case 'Iso':
      default:
        pos = [cx + span * 1.15, cy - span * 1.15, cz + span * 0.9];
        up = [0, 0, 1];
        break;
    }

    camera.up.set(up[0], up[1], up[2]);
    camera.position.set(pos[0], pos[1], pos[2]);
    if (view.ortho && camera instanceof THREE.OrthographicCamera) {
      const zFit = Math.min(
        size.width / Math.max(20, projW * 1.28),
        size.height / Math.max(20, projH * 1.28),
      );
      camera.zoom = Math.max(0.2, zFit);
      camera.updateProjectionMatrix();
    }
    camera.lookAt(cx, cy, cz);
    if (controlsRef.current) {
      controlsRef.current.target.set(cx, cy, cz);
      controlsRef.current.update();
    }
  }, [view.seq, view.mode, view.ortho, camera, cx, cy, cz, dx, dy, dz, size.width, size.height]);

  useEffect(() => {
    if (!syncedCamera || syncedCamera.seq === lastAppliedSeqRef.current) return;
    lastAppliedSeqRef.current = syncedCamera.seq;
    camera.position.set(...syncedCamera.position);
    if (controlsRef.current) {
      controlsRef.current.target.set(...syncedCamera.target);
      controlsRef.current.update();
    }
  }, [syncedCamera, camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={[cx, cy, cz]}
      enableDamping
      dampingFactor={0.08}
      onEnd={() => {
        if (!onSyncCamera || !controlsRef.current) return;
        const p = camera.position;
        const t = controlsRef.current.target;
        onSyncCamera([p.x, p.y, p.z], [t.x, t.y, t.z]);
      }}
    />
  );
};

interface Viewport3DProps {
  overrideTrialId?: string;
  hideToolbar?: boolean;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  overrideTrialId,
  hideToolbar = false,
}) => {
  const {
    project,
    selection,
    setSelection,
    meshData,
    postSettings,
    cameraView,
    syncedCamera,
    setSyncedCamera,
    setCameraView,
    updatePostSettings,
    completionNotice,
    setCompletionNotice,
    setActiveRibbonTab,
  } = useIcepakStore();

  const targetTrialId = overrideTrialId ?? project.activeTrialId;
  const activeTrial = project.trials.find((t) => t.id === targetTrialId);
  const { objects: effectiveObjects } = useMemo(
    () => applyTrialOverrides(project, activeTrial),
    [project, activeTrial],
  );

  const cab = project.cabinet;
  const cx = (cab.xMin + cab.xMax) / 2;
  const cy = (cab.yMin + cab.yMax) / 2;
  const cz = (cab.zMin + cab.zMax) / 2;
  const span = Math.max(
    cab.xMax - cab.xMin,
    cab.yMax - cab.yMin,
    cab.zMax - cab.zMin,
  );

  const field = activeTrial?.results.field;
  const fieldVar = postSettings.fieldVariable ?? 'Temperature';
  const { velMin, velMax } = useMemo(() => {
    if (postSettings.velRangeMode === 'Custom') {
      const mn = postSettings.velMinMs;
      const mx = Math.max(mn + 0.05, postSettings.velMaxMs);
      return { velMin: mn, velMax: mx };
    }
    let m = 0.1;
    if (field) {
      for (let i = 0; i < field.velX.length; i++) {
        const s = Math.hypot(field.velX[i], field.velY[i], field.velZ[i]);
        if (s > m) m = s;
      }
    }
    return { velMin: 0, velMax: m };
  }, [field, postSettings.velRangeMode, postSettings.velMinMs, postSettings.velMaxMs]);

  const { vMin, vMax } = useMemo(() => {
    if (fieldVar === 'AirSpeed') {
      return { vMin: velMin, vMax: velMax };
    }
    if (fieldVar === 'HeatFlux' && field) {
      let m = 10;
      for (let i = 0; i < field.heatFluxWm2.length; i++) {
        if (field.heatFluxWm2[i] > m) m = field.heatFluxWm2[i];
      }
      return { vMin: 0, vMax: m };
    }
    if (fieldVar === 'ElectricPotential' && field?.electricPotentialV) {
      let m = 1e-4;
      for (let i = 0; i < field.electricPotentialV.length; i++) {
        if (field.electricPotentialV[i] > m) m = field.electricPotentialV[i];
      }
      return { vMin: 0, vMax: m };
    }
    if (postSettings.tempRangeMode === 'Custom') {
      const mn = postSettings.tempMinC;
      const mx = Math.max(mn + 0.1, postSettings.tempMaxC);
      return { vMin: mn, vMax: mx };
    }
    const tMin = activeTrial?.results.domainMinTempC ?? 25;
    const tMax = Math.max(tMin + 0.1, activeTrial?.results.domainMaxTempC ?? 85);
    return { vMin: tMin, vMax: tMax };
  }, [
    fieldVar,
    field,
    activeTrial,
    velMin,
    velMax,
    postSettings.tempRangeMode,
    postSettings.tempMinC,
    postSettings.tempMaxC,
  ]);

  const isGhostMode =
    Boolean(field) &&
    (postSettings.colorMode === 'PlaneCut' ||
      postSettings.colorMode === 'IsoSurface' ||
      postSettings.colorMode === 'PointCloud');

  return (
    <div className="relative w-full h-full bg-[#12151a]">
      <Canvas>
        <color attach="background" args={['#12151a']} />
        <PerspectiveCamera
          makeDefault={!cameraView.ortho}
          position={[cx + span * 1.15, cy - span * 1.15, cz + span * 0.9]}
          up={[0, 0, 1]}
          fov={42}
          near={1}
          far={6000}
        />
        <OrthographicCamera
          makeDefault={cameraView.ortho}
          position={[cx, cy, cz + span * 2.5]}
          up={[0, 1, 0]}
          near={-5000}
          far={5000}
        />
        <ambientLight intensity={0.65} />
        <directionalLight position={[cx + 200, cy - 200, cz + 300]} intensity={0.9} />
        <directionalLight position={[cx - 200, cy + 200, cz - 100]} intensity={0.35} />

        <CameraRig
          view={cameraView}
          cx={cx}
          cy={cy}
          cz={cz}
          dx={cab.xMax - cab.xMin}
          dy={cab.yMax - cab.yMin}
          dz={cab.zMax - cab.zMin}
          syncedCamera={hideToolbar ? syncedCamera : null}
          onSyncCamera={
            hideToolbar
              ? (pos, target) =>
                  setSyncedCamera({
                    position: pos,
                    target,
                    seq: (syncedCamera?.seq ?? 0) + 1,
                  })
              : undefined
          }
        />

        {/* Cabinet Wireframe */}
        <CabinetWireframe
          xMin={cab.xMin}
          xMax={cab.xMax}
          yMin={cab.yMin}
          yMax={cab.yMax}
          zMin={cab.zMin}
          zMax={cab.zMax}
        />

        {/* Icepak Objects (semi-transparent when PlaneCut is active so thermal contour is clearly visible) */}
        {effectiveObjects
          .filter((o) => o.visible)
          .map((obj) => (
            <IcepakObjectMesh
              key={obj.id}
              obj={obj}
              selected={selection.kind === 'object' && selection.id === obj.id}
              onSelect={() => setSelection({ kind: 'object', id: obj.id })}
              colorByTemp={
                postSettings.colorMode === 'ObjectFace' ? field : undefined
              }
              ghostMode={isGhostMode}
              fieldVar={fieldVar}
              tMin={vMin}
              tMax={vMax}
            />
          ))}

        {/* Highlight custom Overlap / Intersection regions (A ∩ B) */}
        {(project.overlapRules ?? [])
          .filter((r) => r.mode === 'Custom' && r.custom)
          .map((rule) => {
            const oa = effectiveObjects.find((o) => o.id === rule.objectAId);
            const ob = effectiveObjects.find((o) => o.id === rule.objectBId);
            if (!oa || !ob) return null;
            const x0 = Math.max(oa.x, ob.x);
            const x1 = Math.min(oa.x + oa.dx, ob.x + ob.dx);
            const y0 = Math.max(oa.y, ob.y);
            const y1 = Math.min(oa.y + oa.dy, ob.y + ob.dy);
            const z0 = Math.max(oa.z, ob.z);
            const z1 = Math.min(oa.z + oa.dz, ob.z + ob.dz);
            if (x1 <= x0 || y1 <= y0 || z1 <= z0) return null;
            return (
              <mesh
                key={rule.id}
                position={[(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]}
              >
                <boxGeometry args={[x1 - x0 + 0.3, y1 - y0 + 0.3, z1 - z0 + 0.3]} />
                <meshStandardMaterial
                  color={rule.custom!.color ?? '#f59e0b'}
                  transparent
                  opacity={isGhostMode ? 0.25 : 0.68}
                  emissive={rule.custom!.color ?? '#f59e0b'}
                  emissiveIntensity={0.2}
                />
              </mesh>
            );
          })}

        {/* Monitor Points */}
        {project.monitorPoints
          .filter((m) => m.visible)
          .map((mp) => (
            <group
              key={mp.id}
              position={[mp.x, mp.y, mp.z]}
              onClick={(e) => {
                e.stopPropagation();
                setSelection({ kind: 'monitor', id: mp.id });
              }}
            >
              <mesh>
                <sphereGeometry args={[2.6, 16, 16]} />
                <meshStandardMaterial
                  color={
                    selection.kind === 'monitor' && selection.id === mp.id
                      ? '#fbbf24'
                      : '#f43f5e'
                  }
                  emissive="#881337"
                />
              </mesh>
              <Html distanceFactor={180} style={{ pointerEvents: 'none' }}>
                <div className="px-1.5 py-0.5 rounded bg-black/75 border border-rose-500/60 text-[10px] text-rose-200 whitespace-nowrap">
                  {mp.name}
                  {activeTrial?.results.monitorValues[mp.name] !== undefined
                    ? `: ${activeTrial.results.monitorValues[mp.name].toFixed(1)}°C`
                    : ''}
                </div>
              </Html>
            </group>
          ))}

        {/* Hexa-Cartesian Mesh Overlay (Global + Non-Conformal MeshRegions) */}
        {project.meshSettings.showMesh && meshData && (
          <>
            <CartesianMeshWireframe
              xCoords={meshData.xCoords}
              yCoords={meshData.yCoords}
              zCoords={meshData.zCoords}
              color="#38bdf8"
              opacity={0.28}
            />
            {meshData.subRegions.map((sub) => (
              <group key={sub.regionId}>
                <CabinetWireframe
                  xMin={sub.bounds.xMin}
                  xMax={sub.bounds.xMax}
                  yMin={sub.bounds.yMin}
                  yMax={sub.bounds.yMax}
                  zMin={sub.bounds.zMin}
                  zMax={sub.bounds.zMax}
                  color="#e879f9"
                />
                <CartesianMeshWireframe
                  xCoords={sub.xCoords}
                  yCoords={sub.yCoords}
                  zCoords={sub.zCoords}
                  color="#e879f9"
                  opacity={0.42}
                />
              </group>
            ))}
          </>
        )}

        {/* Smooth Interpolated Plane Cut Thermal/Speed/Flux Slice */}
        {postSettings.colorMode === 'PlaneCut' && field && (
          <PlaneCutSlice
            field={field}
            fieldVar={fieldVar}
            axis={postSettings.planeAxis}
            positionMm={postSettings.planePositionMm}
            tMin={vMin}
            tMax={vMax}
            probeEnabled={postSettings.probeEnabled}
            onProbe={(res) => updatePostSettings({ probeResult: res })}
          />
        )}

        {/* 3D Iso-Surface Thermal Plume */}
        {postSettings.colorMode === 'IsoSurface' && field && (
          <IsoSurface3D
            field={field}
            thresholdC={postSettings.isoThresholdC}
            tMin={
              postSettings.tempRangeMode === 'Custom'
                ? postSettings.tempMinC
                : (activeTrial?.results.domainMinTempC ?? 25)
            }
            tMax={
              postSettings.tempRangeMode === 'Custom'
                ? Math.max(postSettings.tempMinC + 0.1, postSettings.tempMaxC)
                : Math.max(26, activeTrial?.results.domainMaxTempC ?? 85)
            }
          />
        )}

        {/* 3D Thermal/Flow Point Cloud */}
        {postSettings.colorMode === 'PointCloud' && field && (
          <PointCloud3D
            field={field}
            fieldVar={fieldVar}
            vMin={vMin}
            vMax={vMax}
          />
        )}

        {/* 3D Airflow Velocity Vectors (Instanced Shafts + Arrowheads) */}
        {postSettings.showVectors && field && (
          <VelocityVectors3D
            field={field}
            axis={postSettings.planeAxis}
            positionMm={postSettings.planePositionMm}
            scale={postSettings.vectorScale}
            velMin={velMin}
            velMax={velMax}
          />
        )}

        {/* 3D Airflow Streamlines */}
        {postSettings.showStreamlines && field && (
          <Streamlines3D field={field} velMin={velMin} velMax={velMax} />
        )}

        {/* ANSYS-style Orientation Gizmo */}
        <GizmoHelper alignment="bottom-right" margin={[64, 64]}>
          <GizmoViewport
            axisColors={['#ef4444', '#22c55e', '#3b82f6']}
            labelColor="white"
          />
        </GizmoHelper>
      </Canvas>

      {/* Top-left Viewport HUD */}
      <div className="absolute top-2.5 left-2.5 flex flex-col gap-1.5 pointer-events-none">
        <div className="px-2.5 py-1 rounded bg-black/70 border border-[#343b46] text-[11px] text-gray-200">
          {activeTrial ? `${activeTrial.name} — ${activeTrial.results.status}` : 'Model View'}
          {meshData
            ? ` | ${meshData.meshMode} Mesh: ${meshData.totalCombinedCells.toLocaleString()} cells` +
              (meshData.subRegions.length > 0
                ? ` (Global ${meshData.totalCells} + ${meshData.subRegions.length} Region)`
                : ` (${meshData.nx}×${meshData.ny}×${meshData.nz})`)
            : ''}
        </div>

        {!field && (
          <div className="px-2.5 py-1 rounded bg-amber-950/80 border border-amber-500/50 text-[11px] text-amber-200">
            Chưa có kết quả trường nhiệt — Bấm <strong>4. Giải & Hội tụ → Run Simulation</strong> để xem mặt cắt nhiệt & vector gió.
          </div>
        )}

        {postSettings.probeEnabled && postSettings.probeResult && (
          <div className="px-2.5 py-1 rounded bg-rose-950/85 border border-rose-500/60 text-[11px] text-rose-100">
            Probe ({postSettings.probeResult.x.toFixed(1)}, {postSettings.probeResult.y.toFixed(1)}, {postSettings.probeResult.z.toFixed(1)} mm):{' '}
            <strong>{postSettings.probeResult.tempC.toFixed(2)} °C</strong> |{' '}
            {postSettings.probeResult.speedMs.toFixed(2)} m/s
          </div>
        )}
      </div>

      {/* Single-Axis Planar / Orthographic View Toolbar */}
      {!hideToolbar && (
        <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-0.5 px-1.5 py-1 rounded bg-black/75 border border-[#343b46] pointer-events-auto">
        {VIEW_BUTTONS.map((vb) => {
          const active =
            cameraView.mode === vb.mode &&
            (vb.mode === 'Iso' ? !cameraView.ortho : cameraView.ortho);
          return (
            <button
              key={vb.mode}
              onClick={() => setCameraView(vb.mode, vb.mode !== 'Iso')}
              title={vb.title}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                active
                  ? 'bg-amber-500 text-black'
                  : 'text-gray-300 hover:bg-[#2c323c] hover:text-amber-300'
              }`}
            >
              {vb.label}
            </button>
          );
        })}
        </div>
      )}

      {/* Simulation Completion Toast Notification */}
      {!hideToolbar && completionNotice && (
        <div className="absolute top-12 left-1/2 -translate-x-1/2 z-20 bg-[#142a1e]/95 border border-emerald-500 shadow-xl rounded-md px-4 py-2.5 text-xs text-emerald-100 flex items-center gap-4 pointer-events-auto">
          <div>
            <div className="font-semibold text-emerald-300 text-sm">
              ✓ Mô phỏng hoàn tất: {completionNotice.trialName} ({completionNotice.status})
            </div>
            <div className="text-[11px] text-emerald-200/90 mt-0.5">
              Iterations: <strong>{completionNotice.iterations}</strong> | Max Temp:{' '}
              <strong>{completionNotice.maxTempC.toFixed(2)} °C</strong> ({completionNotice.maxTempComponent})
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                updatePostSettings({ colorMode: 'PlaneCut', showVectors: true });
                setActiveRibbonTab('Results');
                setCompletionNotice(null);
              }}
              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
            >
              Xem Mặt cắt & Gió
            </button>
            <button
              onClick={() => {
                setActiveRibbonTab('Download');
                setCompletionNotice(null);
              }}
              className="px-2.5 py-1 rounded bg-[#262b33] hover:bg-[#343b46] border border-[#3a4250] text-gray-200"
            >
              Tải về
            </button>
            <button
              onClick={() => setCompletionNotice(null)}
              className="px-1.5 py-1 text-gray-400 hover:text-white"
              title="Đóng thông báo"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const CabinetWireframe: React.FC<{
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  zMin: number;
  zMax: number;
  color?: string;
}> = ({ xMin, xMax, yMin, yMax, zMin, zMax, color = '#fbbf24' }) => {
  const edges = useMemo(() => {
    const p = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
    return [
      [p(xMin, yMin, zMin), p(xMax, yMin, zMin)],
      [p(xMax, yMin, zMin), p(xMax, yMax, zMin)],
      [p(xMax, yMax, zMin), p(xMin, yMax, zMin)],
      [p(xMin, yMax, zMin), p(xMin, yMin, zMin)],
      [p(xMin, yMin, zMax), p(xMax, yMin, zMax)],
      [p(xMax, yMin, zMax), p(xMax, yMax, zMax)],
      [p(xMax, yMax, zMax), p(xMin, yMax, zMax)],
      [p(xMin, yMax, zMax), p(xMin, yMin, zMax)],
      [p(xMin, yMin, zMin), p(xMin, yMin, zMax)],
      [p(xMax, yMin, zMin), p(xMax, yMin, zMax)],
      [p(xMax, yMax, zMin), p(xMax, yMax, zMax)],
      [p(xMin, yMax, zMin), p(xMin, yMax, zMax)],
    ];
  }, [xMin, xMax, yMin, yMax, zMin, zMax]);

  return (
    <group>
      {edges.map((pts, i) => (
        <Line key={i} points={pts} color={color} lineWidth={1.2} />
      ))}
    </group>
  );
};

function sampleFieldValueAtCell(
  field: TrialFieldData,
  cell: number,
  fieldVar: PostFieldVariable,
): number {
  if (fieldVar === 'AirSpeed') {
    return Math.hypot(
      field.velX[cell] ?? 0,
      field.velY[cell] ?? 0,
      field.velZ[cell] ?? 0,
    );
  }
  if (fieldVar === 'HeatFlux') {
    return field.heatFluxWm2[cell] ?? 0;
  }
  if (fieldVar === 'ElectricPotential') {
    return field.electricPotentialV?.[cell] ?? 0;
  }
  return field.tempC[cell] ?? 25;
}

function sampleFieldTempAt(
  field: TrialFieldData,
  x: number,
  y: number,
  z: number,
  fieldVar: PostFieldVariable = 'Temperature',
): number {
  const interpAxis = (coords: number[], val: number, count: number): [number, number, number] => {
    if (count <= 1) return [0, 0, 0];
    const c0 = 0.5 * (coords[0] + coords[1]);
    if (val <= c0) return [0, 0, 0];
    const cLast = 0.5 * (coords[count - 1] + coords[count]);
    if (val >= cLast) return [count - 1, count - 1, 0];
    for (let i = 0; i < count - 1; i++) {
      const ca = 0.5 * (coords[i] + coords[i + 1]);
      const cb = 0.5 * (coords[i + 1] + coords[i + 2]);
      if (val >= ca && val <= cb) {
        const t = (val - ca) / Math.max(1e-6, cb - ca);
        return [i, i + 1, t];
      }
    }
    return [count - 1, count - 1, 0];
  };

  const [i0, i1, tx] = interpAxis(field.xCoords, x, field.nx);
  const [j0, j1, ty] = interpAxis(field.yCoords, y, field.ny);
  const [k0, k1, tz] = interpAxis(field.zCoords, z, field.nz);

  const v = (i: number, j: number, k: number) =>
    sampleFieldValueAtCell(field, i + j * field.nx + k * field.nx * field.ny, fieldVar);

  const c000 = v(i0, j0, k0);
  const c100 = v(i1, j0, k0);
  const c010 = v(i0, j1, k0);
  const c110 = v(i1, j1, k0);
  const c001 = v(i0, j0, k1);
  const c101 = v(i1, j0, k1);
  const c011 = v(i0, j1, k1);
  const c111 = v(i1, j1, k1);

  const c00 = c000 * (1 - tx) + c100 * tx;
  const c10 = c010 * (1 - tx) + c110 * tx;
  const c01 = c001 * (1 - tx) + c101 * tx;
  const c11 = c011 * (1 - tx) + c111 * tx;

  const c0 = c00 * (1 - ty) + c10 * ty;
  const c1 = c01 * (1 - ty) + c11 * ty;

  return c0 * (1 - tz) + c1 * tz;
}

function buildThermalBoxGeometry(
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  field: TrialFieldData,
  fieldVar: PostFieldVariable,
  tMin: number,
  tMax: number,
): THREE.BufferGeometry {
  const segX = Math.max(2, Math.min(18, Math.round(dx / 8)));
  const segY = Math.max(2, Math.min(18, Math.round(dy / 8)));
  const segZ = Math.max(1, Math.min(16, Math.round(dz / 8)));
  const geo = new THREE.BoxGeometry(dx, dy, dz, segX, segY, segZ);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const range = Math.max(1e-5, tMax - tMin);

  // Pull sample point slightly inward along thin axes so surface vertices sample the solid's own cells
  // instead of bleeding into adjacent ambient air cells.
  const shrinkX = dx <= 8 ? 0 : Math.min(0.4, dx * 0.05);
  const shrinkY = dy <= 8 ? 0 : Math.min(0.4, dy * 0.05);
  const shrinkZ = dz <= 8 ? 0 : Math.min(0.4, dz * 0.05);
  const scaleX = dx <= 8 ? 0.0 : (dx - 2 * shrinkX) / Math.max(1e-4, dx);
  const scaleY = dy <= 8 ? 0.0 : (dy - 2 * shrinkY) / Math.max(1e-4, dy);
  const scaleZ = dz <= 8 ? 0.0 : (dz - 2 * shrinkZ) / Math.max(1e-4, dz);

  for (let i = 0; i < pos.count; i++) {
    const val = sampleFieldTempAt(
      field,
      cx + pos.getX(i) * scaleX,
      cy + pos.getY(i) * scaleY,
      cz + pos.getZ(i) * scaleZ,
      fieldVar,
    );
    const [r, g, b] = sampleJetRgb((val - tMin) / range);
    colors[i * 3] = r / 255;
    colors[i * 3 + 1] = g / 255;
    colors[i * 3 + 2] = b / 255;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

const IcepakObjectMesh: React.FC<{
  obj: IcepakObject;
  selected: boolean;
  onSelect: () => void;
  colorByTemp?: TrialFieldData;
  fieldVar?: PostFieldVariable;
  ghostMode?: boolean;
  tMin: number;
  tMax: number;
}> = ({ obj, selected, onSelect, colorByTemp, fieldVar = 'Temperature', ghostMode, tMin, tMax }) => {
  const baseColor = useMemo(() => {
    if (colorByTemp) {
      const t = sampleFieldTempAt(
        colorByTemp,
        obj.x + obj.dx / 2,
        obj.y + obj.dy / 2,
        obj.z + obj.dz / 2,
        fieldVar,
      );
      const norm = (t - tMin) / Math.max(1e-5, tMax - tMin);
      const [r, g, b] = sampleJetRgb(norm);
      return `rgb(${r},${g},${b})`;
    }
    if (obj.customColor) return obj.customColor;
    if (obj.type === 'source') return '#ef4444';
    if (obj.type === 'fan') return '#38bdf8';
    if (obj.type === 'opening') return '#22d3ee';
    if ('materialId' in obj) return getMaterial(obj.materialId).color;
    return '#94a3b8';
  }, [obj, colorByTemp, fieldVar, tMin, tMax]);

  const opacity = ghostMode
    ? 0.2
    : obj.type === 'opening'
      ? 0.35
      : obj.type === 'block' && obj.solidType === 'Fluid'
        ? 0.45
        : obj.type === 'fan'
          ? 0.65
          : 0.92;

  // Smooth per-vertex thermal/speed/flux gradient across Object Faces (like ANSYS Icepak Object Face contours!)
  const vertexColoredGeo = useMemo(() => {
    if (
      !colorByTemp ||
      ghostMode ||
      obj.type === 'heatsink' ||
      obj.type === 'fan' ||
      obj.type === 'opening'
    ) {
      return null;
    }
    return buildThermalBoxGeometry(
      obj.dx,
      obj.dy,
      obj.dz,
      obj.x + obj.dx / 2,
      obj.y + obj.dy / 2,
      obj.z + obj.dz / 2,
      colorByTemp,
      fieldVar,
      tMin,
      tMax,
    );
  }, [colorByTemp, ghostMode, obj, fieldVar, tMin, tMax]);

  if (obj.type === 'heatsink') {
    return (
      <HeatsinkGeometry
        obj={obj}
        color={baseColor}
        selected={selected}
        ghostMode={ghostMode}
        colorByTemp={colorByTemp}
        fieldVar={fieldVar}
        tMin={tMin}
        tMax={tMax}
        onSelect={onSelect}
      />
    );
  }

  if (vertexColoredGeo) {
    return (
      <mesh
        geometry={vertexColoredGeo}
        position={[obj.x + obj.dx / 2, obj.y + obj.dy / 2, obj.z + obj.dz / 2]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <meshStandardMaterial vertexColors roughness={0.4} metalness={0.1} />
      </mesh>
    );
  }

  if (obj.type === 'block' && obj.shape === 'Cylinder') {
    const ax = obj.cylinderAxis ?? 'X';
    const radius =
      ax === 'X'
        ? Math.min(obj.dy, obj.dz) / 2
        : ax === 'Y'
          ? Math.min(obj.dx, obj.dz) / 2
          : Math.min(obj.dx, obj.dy) / 2;
    const length = ax === 'X' ? obj.dx : ax === 'Y' ? obj.dy : obj.dz;
    const rot: [number, number, number] =
      ax === 'X'
        ? [0, 0, Math.PI / 2]
        : ax === 'Y'
          ? [0, 0, 0]
          : [Math.PI / 2, 0, 0];
    return (
      <mesh
        position={[obj.x + obj.dx / 2, obj.y + obj.dy / 2, obj.z + obj.dz / 2]}
        rotation={rot}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <cylinderGeometry args={[radius, radius, length, 20]} />
        <meshStandardMaterial
          color={selected ? '#fbbf24' : baseColor}
          transparent={opacity < 1}
          opacity={opacity}
          depthWrite={!ghostMode}
          metalness={0.5}
          roughness={0.35}
        />
      </mesh>
    );
  }

  return (
    <mesh
      position={[obj.x + obj.dx / 2, obj.y + obj.dy / 2, obj.z + obj.dz / 2]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <boxGeometry args={[obj.dx, obj.dy, obj.dz]} />
      <meshStandardMaterial
        color={selected ? '#fbbf24' : baseColor}
        transparent={opacity < 1}
        opacity={opacity}
        depthWrite={!ghostMode}
        roughness={0.45}
        metalness={obj.type === 'block' ? 0.25 : 0.1}
      />
    </mesh>
  );
};

const HeatsinkGeometry: React.FC<{
  obj: HeatsinkObject;
  color: string;
  selected: boolean;
  ghostMode?: boolean;
  colorByTemp?: TrialFieldData;
  fieldVar?: PostFieldVariable;
  tMin: number;
  tMax: number;
  onSelect: () => void;
}> = ({
  obj,
  color,
  selected,
  ghostMode,
  colorByTemp,
  fieldVar = 'Temperature',
  tMin,
  tMax,
  onSelect,
}) => {
  const finCount = Math.max(2, Math.round(obj.finCount));
  const finHeight = Math.max(1, obj.dz - obj.baseThicknessMm);
  const finColor = selected ? '#fbbf24' : color;
  const opacity = ghostMode ? 0.22 : 1;

  const fins = useMemo(() => {
    const arr: { pos: [number, number, number]; size: [number, number, number] }[] = [];
    if (obj.finType === 'PinFin' || obj.finType === 'StaggeredPinFin') {
      const nxPins = finCount;
      const nyPins = Math.max(2, Math.round(obj.finCount2 ?? finCount));
      const pitchX = (obj.dx - obj.finThicknessMm) / (nxPins - 1);
      const pitchY = (obj.dy - obj.finThicknessMm) / (nyPins - 1);
      for (let fy = 0; fy < nyPins; fy++) {
        const stagger =
          obj.finType === 'StaggeredPinFin' && fy % 2 === 1 ? 0.5 * pitchX : 0;
        const rowPins =
          obj.finType === 'StaggeredPinFin' && fy % 2 === 1 ? nxPins - 1 : nxPins;
        for (let fx = 0; fx < rowPins; fx++) {
          arr.push({
            pos: [
              obj.x + fx * pitchX + stagger + obj.finThicknessMm / 2,
              obj.y + fy * pitchY + obj.finThicknessMm / 2,
              obj.z + obj.baseThicknessMm + finHeight / 2,
            ],
            size: [obj.finThicknessMm, obj.finThicknessMm, finHeight],
          });
        }
      }
      return arr;
    }

    const pitch =
      obj.flowDirection === 'X'
        ? (obj.dy - obj.finThicknessMm) / (finCount - 1)
        : (obj.dx - obj.finThicknessMm) / (finCount - 1);

    for (let f = 0; f < finCount; f++) {
      if (obj.flowDirection === 'X') {
        arr.push({
          pos: [
            obj.x + obj.dx / 2,
            obj.y + f * pitch + obj.finThicknessMm / 2,
            obj.z + obj.baseThicknessMm + finHeight / 2,
          ],
          size: [obj.dx, obj.finThicknessMm, finHeight],
        });
      } else {
        arr.push({
          pos: [
            obj.x + f * pitch + obj.finThicknessMm / 2,
            obj.y + obj.dy / 2,
            obj.z + obj.baseThicknessMm + finHeight / 2,
          ],
          size: [obj.finThicknessMm, obj.dy, finHeight],
        });
      }
    }
    return arr;
  }, [obj, finCount, finHeight]);

  const thermalParts = useMemo(() => {
    if (!colorByTemp || ghostMode) return null;
    const baseGeo = buildThermalBoxGeometry(
      obj.dx,
      obj.dy,
      obj.baseThicknessMm,
      obj.x + obj.dx / 2,
      obj.y + obj.dy / 2,
      obj.z + obj.baseThicknessMm / 2,
      colorByTemp,
      fieldVar,
      tMin,
      tMax,
    );
    const finGeos = fins.map((f) =>
      buildThermalBoxGeometry(
        f.size[0],
        f.size[1],
        f.size[2],
        f.pos[0],
        f.pos[1],
        f.pos[2],
        colorByTemp,
        fieldVar,
        tMin,
        tMax,
      ),
    );
    return { baseGeo, finGeos };
  }, [colorByTemp, ghostMode, obj, fins, fieldVar, tMin, tMax]);

  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {thermalParts ? (
        <>
          <mesh
            geometry={thermalParts.baseGeo}
            position={[
              obj.x + obj.dx / 2,
              obj.y + obj.dy / 2,
              obj.z + obj.baseThicknessMm / 2,
            ]}
          >
            <meshStandardMaterial vertexColors roughness={0.35} metalness={0.15} />
          </mesh>
          {fins.map((f, idx) => (
            <mesh key={idx} geometry={thermalParts.finGeos[idx]} position={f.pos}>
              <meshStandardMaterial vertexColors roughness={0.35} metalness={0.15} />
            </mesh>
          ))}
        </>
      ) : (
        <>
          <mesh
            position={[
              obj.x + obj.dx / 2,
              obj.y + obj.dy / 2,
              obj.z + obj.baseThicknessMm / 2,
            ]}
          >
            <boxGeometry args={[obj.dx, obj.dy, obj.baseThicknessMm]} />
            <meshStandardMaterial
              color={finColor}
              metalness={0.55}
              roughness={0.35}
              transparent={Boolean(ghostMode)}
              opacity={opacity}
              depthWrite={!ghostMode}
            />
          </mesh>
          {fins.map((f, idx) => (
            <mesh key={idx} position={f.pos}>
              <boxGeometry args={f.size} />
              <meshStandardMaterial
                color={finColor}
                metalness={0.55}
                roughness={0.35}
                transparent={Boolean(ghostMode)}
                opacity={opacity}
                depthWrite={!ghostMode}
              />
            </mesh>
          ))}
        </>
      )}
    </group>
  );
};

const CartesianMeshWireframe: React.FC<{
  xCoords: number[];
  yCoords: number[];
  zCoords: number[];
  color?: string;
  opacity?: number;
}> = ({ xCoords, yCoords, zCoords, color = '#38bdf8', opacity = 0.28 }) => {
  const geometry = useMemo(() => {
    const pts: number[] = [];
    const x0 = xCoords[0];
    const x1 = xCoords[xCoords.length - 1];
    const y0 = yCoords[0];
    const y1 = yCoords[yCoords.length - 1];
    const z0 = zCoords[0];
    const z1 = zCoords[zCoords.length - 1];

    for (const x of xCoords) {
      pts.push(x, y0, z0, x, y1, z0);
    }
    for (const y of yCoords) {
      pts.push(x0, y, z0, x1, y, z0);
    }
    for (const x of xCoords) {
      pts.push(x, y1, z0, x, y1, z1);
    }
    for (const z of zCoords) {
      pts.push(x0, y1, z, x1, y1, z);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return geo;
  }, [xCoords, yCoords, zCoords]);

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color={color} transparent opacity={opacity} />
    </lineSegments>
  );
};

const PlaneCutSlice: React.FC<{
  field: TrialFieldData;
  fieldVar: PostFieldVariable;
  axis: 'X' | 'Y' | 'Z';
  positionMm: number;
  tMin: number;
  tMax: number;
  probeEnabled: boolean;
  onProbe: (res: {
    x: number;
    y: number;
    z: number;
    tempC: number;
    speedMs: number;
    objectName: string;
  }) => void;
}> = ({ field, fieldVar, axis, positionMm, tMin, tMax, probeEnabled, onProbe }) => {
  const { geometry, sliceIndex, borderPoints } = useMemo(() => {
    const coords =
      axis === 'X' ? field.xCoords : axis === 'Y' ? field.yCoords : field.zCoords;
    let idx = 0;
    for (let s = 0; s < coords.length - 1; s++) {
      if (positionMm >= coords[s] && positionMm <= coords[s + 1]) {
        idx = s;
        break;
      }
      if (positionMm > coords[s + 1]) idx = s;
    }

    const range = Math.max(1e-5, tMax - tMin);
    const uCount = axis === 'X' ? field.ny : field.nx;
    const vCount = axis === 'Z' ? field.ny : field.nz;

    const getCellVal = (u: number, v: number): number => {
      const cu = Math.max(0, Math.min(uCount - 1, u));
      const cv = Math.max(0, Math.min(vCount - 1, v));
      const cell =
        axis === 'Z'
          ? cu + cv * field.nx + idx * field.nx * field.ny
          : axis === 'Y'
            ? cu + idx * field.nx + cv * field.nx * field.ny
            : idx + cu * field.nx + cv * field.nx * field.ny;
      return sampleFieldValueAtCell(field, cell, fieldVar);
    };

    const nodeTemps = new Float32Array((uCount + 1) * (vCount + 1));
    for (let v = 0; v <= vCount; v++) {
      for (let u = 0; u <= uCount; u++) {
        const t00 = getCellVal(u - 1, v - 1);
        const t10 = getCellVal(u, v - 1);
        const t01 = getCellVal(u - 1, v);
        const t11 = getCellVal(u, v);
        nodeTemps[u + v * (uCount + 1)] = 0.25 * (t00 + t10 + t01 + t11);
      }
    }

    const positions: number[] = [];
    const colors: number[] = [];
    const uCoords = axis === 'X' ? field.yCoords : field.xCoords;
    const vCoords = axis === 'Z' ? field.yCoords : field.zCoords;

    const to3D = (uVal: number, vVal: number): [number, number, number] => {
      if (axis === 'Z') return [uVal, vVal, positionMm];
      if (axis === 'Y') return [uVal, positionMm, vVal];
      return [positionMm, uVal, vVal];
    };

    const pushVertex = (uIdx: number, vIdx: number) => {
      positions.push(...to3D(uCoords[uIdx], vCoords[vIdx]));
      const t = nodeTemps[uIdx + vIdx * (uCount + 1)];
      const [r, g, b] = sampleJetRgb((t - tMin) / range);
      colors.push(r / 255, g / 255, b / 255);
    };

    for (let v = 0; v < vCount; v++) {
      for (let u = 0; u < uCount; u++) {
        pushVertex(u, v);
        pushVertex(u + 1, v);
        pushVertex(u + 1, v + 1);
        pushVertex(u, v);
        pushVertex(u + 1, v + 1);
        pushVertex(u, v + 1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    const u0 = uCoords[0];
    const u1 = uCoords[uCount];
    const v0 = vCoords[0];
    const v1 = vCoords[vCount];
    const borderPoints: [number, number, number][] = [
      to3D(u0, v0),
      to3D(u1, v0),
      to3D(u1, v1),
      to3D(u0, v1),
      to3D(u0, v0),
    ];

    return { geometry: geo, sliceIndex: idx, borderPoints };
  }, [field, fieldVar, axis, positionMm, tMin, tMax]);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!probeEnabled) return;
    e.stopPropagation();
    const pt = e.point;
    const findIdx = (coords: number[], val: number) => {
      for (let s = 0; s < coords.length - 1; s++) {
        if (val >= coords[s] && val <= coords[s + 1]) return s;
      }
      return 0;
    };
    const i = axis === 'X' ? sliceIndex : findIdx(field.xCoords, pt.x);
    const j = axis === 'Y' ? sliceIndex : findIdx(field.yCoords, pt.y);
    const k = axis === 'Z' ? sliceIndex : findIdx(field.zCoords, pt.z);
    const cell = i + j * field.nx + k * field.nx * field.ny;
    const vx = field.velX[cell] ?? 0;
    const vy = field.velY[cell] ?? 0;
    const vz = field.velZ[cell] ?? 0;
    onProbe({
      x: pt.x,
      y: pt.y,
      z: pt.z,
      tempC: field.tempC[cell] ?? 25,
      speedMs: Math.hypot(vx, vy, vz),
      objectName: 'PlaneCut',
    });
  };

  return (
    <group>
      <mesh geometry={geometry} onClick={handleClick}>
        <meshBasicMaterial
          vertexColors
          side={THREE.DoubleSide}
          transparent
          opacity={0.92}
        />
      </mesh>
      <Line points={borderPoints} color="#ffffff" lineWidth={1.5} />
    </group>
  );
};

const VelocityVectors3D: React.FC<{
  field: TrialFieldData;
  axis: 'X' | 'Y' | 'Z';
  positionMm: number;
  scale: number;
  velMin: number;
  velMax: number;
}> = ({ field, axis, positionMm, scale, velMin, velMax }) => {
  const shaftRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);

  const vectors = useMemo(() => {
    const list: {
      origin: THREE.Vector3;
      dir: THREE.Vector3;
      speed: number;
    }[] = [];

    const findIdx = (coords: number[], val: number) => {
      for (let s = 0; s < coords.length - 1; s++) {
        if (val >= coords[s] && val <= coords[s + 1]) return s;
      }
      return Math.floor((coords.length - 1) / 2);
    };
    const fixedIdx = findIdx(
      axis === 'X' ? field.xCoords : axis === 'Y' ? field.yCoords : field.zCoords,
      positionMm,
    );

    const strideI = Math.max(1, Math.floor(field.nx / 12));
    const strideJ = Math.max(1, Math.floor(field.ny / 9));
    const strideK = Math.max(1, Math.floor(field.nz / 7));

    const kStart = axis === 'Z' ? fixedIdx : 0;
    const kEnd = axis === 'Z' ? fixedIdx + 1 : field.nz;
    const jStart = axis === 'Y' ? fixedIdx : 0;
    const jEnd = axis === 'Y' ? fixedIdx + 1 : field.ny;
    const iStart = axis === 'X' ? fixedIdx : 0;
    const iEnd = axis === 'X' ? fixedIdx + 1 : field.nx;

    for (let k = kStart; k < kEnd; k += axis === 'Z' ? 1 : strideK) {
      const cz = 0.5 * (field.zCoords[k] + field.zCoords[k + 1]);
      for (let j = jStart; j < jEnd; j += axis === 'Y' ? 1 : strideJ) {
        const cy = 0.5 * (field.yCoords[j] + field.yCoords[j + 1]);
        for (let i = iStart; i < iEnd; i += axis === 'X' ? 1 : strideI) {
          const cx = 0.5 * (field.xCoords[i] + field.xCoords[i + 1]);
          const cell = i + j * field.nx + k * field.nx * field.ny;
          const vx = field.velX[cell] ?? 0;
          const vy = field.velY[cell] ?? 0;
          const vz = field.velZ[cell] ?? 0;
          const speed = Math.hypot(vx, vy, vz);
          if (speed < 0.05) continue;
          list.push({
            origin: new THREE.Vector3(cx, cy, cz),
            dir: new THREE.Vector3(vx, vy, vz).normalize(),
            speed,
          });
        }
      }
    }
    return list;
  }, [field, axis, positionMm]);

  useEffect(() => {
    const shafts = shaftRef.current;
    const heads = headRef.current;
    if (!shafts || !heads) return;

    const up = new THREE.Vector3(0, 1, 0);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const spanVel = Math.max(0.05, velMax - velMin);

    vectors.forEach((v, idx) => {
      const clampedNorm = Math.max(0, Math.min(1, (v.speed - velMin) / spanVel));
      const totalLen = Math.min(20, Math.max(5, (0.25 + 0.75 * clampedNorm) * 16 * scale));
      const headLen = Math.min(5, totalLen * 0.35);
      const shaftLen = Math.max(2, totalLen - headLen);

      const quat = new THREE.Quaternion().setFromUnitVectors(up, v.dir);
      const [r, g, b] = sampleJetRgb(clampedNorm);
      color.setRGB(r / 255, g / 255, b / 255);

      // Shaft
      dummy.position.copy(v.origin).addScaledVector(v.dir, shaftLen * 0.5);
      dummy.quaternion.copy(quat);
      dummy.scale.set(1, shaftLen, 1);
      dummy.updateMatrix();
      shafts.setMatrixAt(idx, dummy.matrix);
      shafts.setColorAt(idx, color);

      // Cone arrowhead
      dummy.position
        .copy(v.origin)
        .addScaledVector(v.dir, shaftLen + headLen * 0.5);
      dummy.quaternion.copy(quat);
      dummy.scale.set(1, headLen, 1);
      dummy.updateMatrix();
      heads.setMatrixAt(idx, dummy.matrix);
      heads.setColorAt(idx, color);
    });

    shafts.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    if (shafts.instanceColor) shafts.instanceColor.needsUpdate = true;
    if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  }, [vectors, scale, velMin, velMax]);

  if (vectors.length === 0) return null;

  return (
    <group>
      <instancedMesh ref={shaftRef} args={[undefined, undefined, vectors.length]}>
        <cylinderGeometry args={[0.45, 0.45, 1, 6]} />
        <meshBasicMaterial />
      </instancedMesh>
      <instancedMesh ref={headRef} args={[undefined, undefined, vectors.length]}>
        <coneGeometry args={[1.35, 1, 8]} />
        <meshBasicMaterial />
      </instancedMesh>
    </group>
  );
};

const IsoSurface3D: React.FC<{
  field: TrialFieldData;
  thresholdC: number;
  tMin: number;
  tMax: number;
}> = ({ field, thresholdC, tMin, tMax }) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const hotCells = useMemo(() => {
    const arr: {
      cx: number;
      cy: number;
      cz: number;
      dx: number;
      dy: number;
      dz: number;
      tempC: number;
    }[] = [];
    for (let k = 0; k < field.nz; k++) {
      const dz = field.zCoords[k + 1] - field.zCoords[k];
      const cz = 0.5 * (field.zCoords[k] + field.zCoords[k + 1]);
      for (let j = 0; j < field.ny; j++) {
        const dy = field.yCoords[j + 1] - field.yCoords[j];
        const cy = 0.5 * (field.yCoords[j] + field.yCoords[j + 1]);
        for (let i = 0; i < field.nx; i++) {
          const idx = i + j * field.nx + k * field.nx * field.ny;
          const t = field.tempC[idx] ?? 25;
          if (t >= thresholdC) {
            arr.push({
              cx: 0.5 * (field.xCoords[i] + field.xCoords[i + 1]),
              cy,
              cz,
              dx: field.xCoords[i + 1] - field.xCoords[i],
              dy,
              dz,
              tempC: t,
            });
          }
        }
      }
    }
    return arr;
  }, [field, thresholdC]);

  useEffect(() => {
    const m = meshRef.current;
    if (!m) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const range = Math.max(1e-5, tMax - tMin);
    hotCells.forEach((c, idx) => {
      dummy.position.set(c.cx, c.cy, c.cz);
      dummy.scale.set(c.dx * 0.96, c.dy * 0.96, c.dz * 0.96);
      dummy.updateMatrix();
      m.setMatrixAt(idx, dummy.matrix);
      const [r, g, b] = sampleJetRgb((c.tempC - tMin) / range);
      color.setRGB(r / 255, g / 255, b / 255);
      m.setColorAt(idx, color);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [hotCells, tMin, tMax]);

  if (hotCells.length === 0) return null;

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, hotCells.length]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial transparent opacity={0.58} roughness={0.3} />
    </instancedMesh>
  );
};

const PointCloud3D: React.FC<{
  field: TrialFieldData;
  fieldVar: PostFieldVariable;
  vMin: number;
  vMax: number;
}> = ({ field, fieldVar, vMin, vMax }) => {
  const geometry = useMemo(() => {
    const pts: number[] = [];
    const cols: number[] = [];
    const range = Math.max(0.1, vMax - vMin);
    const stride = field.tempC.length > 9000 ? 2 : 1;

    for (let k = 0; k < field.nz; k += stride) {
      const cz = 0.5 * (field.zCoords[k] + field.zCoords[k + 1]);
      for (let j = 0; j < field.ny; j += stride) {
        const cy = 0.5 * (field.yCoords[j] + field.yCoords[j + 1]);
        for (let i = 0; i < field.nx; i += stride) {
          const cx = 0.5 * (field.xCoords[i] + field.xCoords[i + 1]);
          const idx = i + j * field.nx + k * field.nx * field.ny;
          const val = sampleFieldValueAtCell(field, idx, fieldVar);
          const norm = (val - vMin) / range;
          if (norm < 0.08) continue;
          pts.push(cx, cy, cz);
          const [r, g, b] = sampleJetRgb(norm);
          cols.push(r / 255, g / 255, b / 255);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    return geo;
  }, [field, fieldVar, vMin, vMax]);

  return (
    <points geometry={geometry}>
      <pointsMaterial vertexColors size={4.5} sizeAttenuation transparent opacity={0.85} />
    </points>
  );
};

const Streamlines3D: React.FC<{
  field: TrialFieldData;
  velMin: number;
  velMax: number;
}> = ({ field, velMin, velMax }) => {
  const lines = useMemo(() => {
    const xMin = field.xCoords[0];
    const xMax = field.xCoords[field.nx];
    const yMin = field.yCoords[0];
    const yMax = field.yCoords[field.ny];
    const zMin = field.zCoords[0];
    const zMax = field.zCoords[field.nz];

    const findIdx = (coords: number[], val: number) => {
      for (let s = 0; s < coords.length - 1; s++) {
        if (val >= coords[s] && val <= coords[s + 1]) return s;
      }
      return -1;
    };

    const result: { pts: [number, number, number][]; color: string }[] = [];
    const nY = 5;
    const nZ = 4;
    for (let sy = 0; sy < nY; sy++) {
      for (let sz = 0; sz < nZ; sz++) {
        let px = xMin + 3;
        let py = yMin + ((sy + 0.5) / nY) * (yMax - yMin);
        let pz = zMin + ((sz + 0.5) / nZ) * (zMax - zMin);
        const pts: [number, number, number][] = [[px, py, pz]];
        let maxSpd = 0;

        for (let step = 0; step < 55; step++) {
          const i = findIdx(field.xCoords, px);
          const j = findIdx(field.yCoords, py);
          const k = findIdx(field.zCoords, pz);
          if (i < 0 || j < 0 || k < 0) break;
          const idx = i + j * field.nx + k * field.nx * field.ny;
          const vx = field.velX[idx] ?? 0;
          const vy = field.velY[idx] ?? 0;
          const vz = field.velZ[idx] ?? 0;
          const spd = Math.hypot(vx, vy, vz);
          if (spd < 0.05) break;
          maxSpd = Math.max(maxSpd, spd);
          const dtStep = 5.0 / Math.max(0.5, spd);
          px += vx * dtStep;
          py += vy * dtStep;
          pz += vz * dtStep;
          if (px < xMin || px > xMax || py < yMin || py > yMax || pz < zMin || pz > zMax) {
            break;
          }
          pts.push([px, py, pz]);
        }

        if (pts.length >= 3) {
          const spanVel = Math.max(0.05, velMax - velMin);
          const [r, g, b] = sampleJetRgb((maxSpd - velMin) / spanVel);
          result.push({ pts, color: `rgb(${r},${g},${b})` });
        }
      }
    }
    return result;
  }, [field, velMin, velMax]);

  return (
    <group>
      {lines.map((l, idx) => (
        <Line key={idx} points={l.pts} color={l.color} lineWidth={1.6} />
      ))}
    </group>
  );
};
