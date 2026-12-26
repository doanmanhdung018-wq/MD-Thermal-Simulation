import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  BookOpen,
  CloudUpload,
  Compass,
  Eye,
  FileDown,
  FilePlus2,
  FileText,
  FileUp,
  GraduationCap,
  Hammer,
  Lock,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
  Unlock,
} from 'lucide-react';
import { LessonMode, RibbonTab, useIcepakStore } from '../store/useIcepakStore';
import { downloadIcepakProject, validateIcepakProject } from '../io/projectFile';
import { loadTutorialSnapshot } from '../io/cloudTutorialStore';
import {
  UserLessonRecord,
  deleteUserLesson,
  getUserLesson,
  listUserLessons,
  saveUserLesson,
  updateUserLesson,
} from '../io/userLessonsStore';
import { generateCartesianMesh } from '../engine/mesher';
import {
  createBlankIcepakProject,
  createDefaultIcepakProject,
} from '../data/defaultProject';
import {
  createTutorial02FinnedHeatsink,
  createTutorial03RfAmplifier,
  createTutorial04FanLocation,
  createTutorial05ColdPlate,
  createTutorial06HeatPipe,
  createTutorial07PinFinNonConformal,
  createTutorial08MeshEnhancement,
  createTutorial09HexaGrille,
  createTutorial10InlineVsStaggered,
  createTutorial11ThermalResistance,
  createTutorial12Radiation,
  createTutorial13Transient,
  createTutorial14ZoomIn,
  createTutorial18JouleHeating,
  createTutorial19CompactPackages,
  createTutorial20MultiLevel,
  createTutorial22ZeroSlack,
  createTutorial25Datacenter,
} from '../data/tutorialPresets';
import {
  openDetailedTheoryWindow,
  openLessonScriptWindow,
} from '../utils/lessonWindows';
import {
  getTutorialGuideSteps,
  inferClosestGuideStepIndex,
} from '../data/tutorialGuides';

const TABS: { id: RibbonTab; label: string }[] = [
  { id: 'Modeling', label: '1. Mô hình hóa' },
  { id: 'Environment', label: '2. Môi trường' },
  { id: 'Meshing', label: '3. Chia lưới' },
  { id: 'Solve', label: '4. Giải, Hội tụ & Trials' },
  { id: 'Results', label: '5. Quan sát kết quả' },
  { id: 'Download', label: '6. Tải về' },
];

interface RibbonBarProps {
  onOpenKakashi: (startStep?: number) => void;
  onCloseKakashi: () => void;
  onOpenHelpDrawer: (tab: 'ui' | 'theory') => void;
}

export function buildFreshPresetById(id: string) {
  switch (id) {
    case 'default':
      return createDefaultIcepakProject();
    case 'blank':
      return createBlankIcepakProject();
    case 'tut02':
      return createTutorial02FinnedHeatsink();
    case 'tut03':
      return createTutorial03RfAmplifier();
    case 'tut04':
      return createTutorial04FanLocation();
    case 'tut05':
      return createTutorial05ColdPlate();
    case 'tut06':
      return createTutorial06HeatPipe();
    case 'tut07':
      return createTutorial07PinFinNonConformal();
    case 'tut08':
      return createTutorial08MeshEnhancement();
    case 'tut09':
      return createTutorial09HexaGrille();
    case 'tut10':
      return createTutorial10InlineVsStaggered();
    case 'tut11':
      return createTutorial11ThermalResistance();
    case 'tut12':
      return createTutorial12Radiation();
    case 'tut13':
      return createTutorial13Transient();
    case 'tut14':
      return createTutorial14ZoomIn();
    case 'tut18':
      return createTutorial18JouleHeating();
    case 'tut19':
      return createTutorial19CompactPackages();
    case 'tut20':
      return createTutorial20MultiLevel();
    case 'tut22':
      return createTutorial22ZeroSlack();
    case 'tut25':
      return createTutorial25Datacenter();
    default:
      return null;
  }
}

export const RibbonBar: React.FC<RibbonBarProps> = ({
  onOpenKakashi,
  onCloseKakashi,
  onOpenHelpDrawer,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [cloudStatus, setCloudStatus] = useState<string | null>(null);
  const [showResumePrompt, setShowResumePrompt] = useState(false);
  const [userLessons, setUserLessons] = useState<UserLessonRecord[]>([]);
  const [activeUserLessonAllowCloudEdit, setActiveUserLessonAllowCloudEdit] = useState(false);
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [newProjectNameInput, setNewProjectNameInput] = useState('My_Icepak_Project');
  const [showAddLessonModal, setShowAddLessonModal] = useState(false);
  const [newLessonTitleInput, setNewLessonTitleInput] = useState('');
  const [newLessonAllowCloudEdit, setNewLessonAllowCloudEdit] = useState(false);

  useEffect(() => {
    void listUserLessons().then(setUserLessons).catch(() => {});
  }, []);

  const {
    project,
    activePresetId,
    lessonMode,
    activeRibbonTab,
    pastProjects,
    futureProjects,
    meshData,
    setActiveRibbonTab,
    setProject,
    setMeshData,
    newBlankProject,
    resetProject,
    undo,
    redo,
    appendConsoleLog,
  } = useIcepakStore();

  const getReferenceProject = async (presetId: string) => {
    if (presetId.startsWith('user_lesson_')) {
      const rec = await getUserLesson(presetId);
      if (rec) return rec.project;
      const inMem = userLessons.find((u) => u.id === presetId);
      return inMem?.project ?? null;
    }
    return buildFreshPresetById(presetId);
  };

  const applyLessonMode = async (presetId: string, mode: LessonMode) => {
    const isUser = presetId.startsWith('user_lesson_');
    if (mode === 'view_result') {
      const userRec = isUser ? await getUserLesson(presetId) : null;
      const cloudSnap = isUser ? null : await loadTutorialSnapshot(presetId);
      const targetProj = userRec?.project ?? cloudSnap?.project ?? buildFreshPresetById(presetId);
      if (targetProj) {
        if (isUser) {
          // Rule: When opening a user lesson, Cloud edit defaults to locked (false)
          setActiveUserLessonAllowCloudEdit(false);
        }
        setProject(targetProj, presetId, { lessonMode: 'view_result' });
        const trial =
          targetProj.trials.find((t) => t.id === targetProj.activeTrialId) ??
          targetProj.trials[0];
        setMeshData(generateCartesianMesh(targetProj, trial));
        setActiveRibbonTab('Results');
        onCloseKakashi();
        setCloudStatus(
          isUser
            ? '🔒 Cấm sửa Cloud (Mặc định)'
            : cloudSnap
              ? '✓ Chỉ xem KQ'
              : 'Mặc định hệ thống',
        );
        appendConsoleLog(
          `[Bài học] Đang mở "${presetId}" ở chế độ Xem kết quả (chỉ quan sát, khóa chỉnh sửa).`,
        );
      }
      return;
    }

    if (mode === 'self_do') {
      const refProj = (await getReferenceProject(presetId)) ?? createDefaultIcepakProject();
      const blank = createBlankIcepakProject(`SelfDo_${presetId}`, {
        xMax: refProj.cabinet.xMax,
        yMax: refProj.cabinet.yMax,
        zMax: refProj.cabinet.zMax,
      });
      setProject(blank, presetId, { lessonMode: 'self_do' });
      setActiveRibbonTab('Modeling');
      onCloseKakashi();
      setCloudStatus('Tự làm');
      appendConsoleLog(
        `[Bài học] Đã chuyển sang chế độ Tự làm cho "${presetId}" với Project trống.`,
      );
      return;
    }

    if (mode === 'guided') {
      // If transitioning from Self-Do, ask whether to continue from closest step or start from beginning
      if (lessonMode === 'self_do' && presetId === activePresetId) {
        setShowResumePrompt(true);
        return;
      }
      const fresh = await getReferenceProject(presetId);
      if (fresh) {
        setProject(fresh, presetId, { lessonMode: 'guided' });
        setActiveRibbonTab('Modeling');
        setCloudStatus('Hướng dẫn Kakashi');
        onOpenKakashi(0);
      }
    }
  };

  const handleSelectLesson = async (v: string) => {
    if (!v) return;
    if (v === 'default' || v === 'blank') {
      const fresh = buildFreshPresetById(v);
      if (fresh) {
        setProject(fresh, v, { lessonMode: 'none' });
        setCloudStatus(null);
        setActiveUserLessonAllowCloudEdit(false);
        onCloseKakashi();
      }
      return;
    }
    const refProj = await getReferenceProject(v);
    if (refProj) {
      openLessonScriptWindow(v, refProj);
    }
    await applyLessonMode(v, 'view_result');
  };

  const activeTrial = project.trials.find(
    (t) => t.id === project.activeTrialId,
  );

  const handleFileOpen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validated = validateIcepakProject(parsed);
      setProject(validated, 'custom', { lessonMode: 'none' });
      appendConsoleLog(
        `Đã mở mô hình: ${file.name} (${validated.trials.length} trials)`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse file';
      appendConsoleLog(`ERROR loading file: ${msg}`);
      alert(`Không thể mở file .icepak.json: ${msg}`);
    } finally {
      e.target.value = '';
    }
  };

  const isBuiltInLesson = /^tut\d+$/.test(activePresetId);
  const isUserLesson = activePresetId.startsWith('user_lesson_');
  const isLessonSelected = isBuiltInLesson || isUserLesson;

  return (
    <header className="bg-[#1b1f26] border-b border-[#343b46] select-none shrink-0 relative">
      {/* Top Title & Bài học / Project / Undo-Redo Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-[#2c323c] bg-[#181b20]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="w-2.5 h-2.5 rounded-sm bg-[#ffb71b]" />
            <span className="font-semibold text-xs tracking-wide text-amber-400">
              MD THERMAL SIMULATION
            </span>
          </div>
          <span className="text-xs text-gray-600">|</span>
          <span className="text-xs text-gray-200 font-medium truncate max-w-[190px]">
            {project.projectName}
          </span>
          {activeTrial && (
            <span className="text-[11px] px-2 py-0.5 rounded bg-[#262b33] border border-[#343b46] text-sky-300 whitespace-nowrap">
              {activeTrial.name} ({activeTrial.results.status})
            </span>
          )}
        </div>

        {/* Center/Right Controls: Bài học + Tạo Project mới + Reset + Undo/Redo + I/O */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Mục BÀI HỌC */}
          <div className="flex items-center gap-1 bg-[#20242b] border border-amber-500/45 rounded px-1.5 py-0.5">
            <GraduationCap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="text-[10px] font-bold text-amber-300 uppercase">
              Bài học:
            </span>
            <select
              value={isLessonSelected ? activePresetId : 'default'}
              onChange={(e) => {
                void handleSelectLesson(e.target.value);
              }}
              className="bg-[#11151d] text-white border border-[#3a4354] rounded px-1.5 py-0.5 text-xs focus:outline-none focus:border-amber-400 max-w-[205px]"
              title="Chọn Bài học (tự động mở Đề bài và 3 chế độ học)"
            >
              <option value="default" className="bg-[#11151d] text-white">-- Chọn Bài học --</option>
              <optgroup label="Bài học mặc định (Chỉ hướng dẫn, không sửa Cloud)" className="bg-[#11151d] text-amber-300">
                <option value="tut02" className="bg-[#11151d] text-white">Bài 2: Finned Heat Sink (165W)</option>
                <option value="tut03" className="bg-[#11151d] text-white">Bài 3: RF Amplifier</option>
                <option value="tut04" className="bg-[#11151d] text-white">Bài 4: Optimize Fan Location</option>
                <option value="tut05" className="bg-[#11151d] text-white">Bài 5: Cold-Plate Multi-Fluid</option>
                <option value="tut06" className="bg-[#11151d] text-white">Bài 6: Heat-Pipe & Nested NC</option>
                <option value="tut07" className="bg-[#11151d] text-white">Bài 7: Non-Conformal Pin-Fin</option>
                <option value="tut08" className="bg-[#11151d] text-white">Bài 8: Mesh Enhancement</option>
                <option value="tut09" className="bg-[#11151d] text-white">Bài 9: Hexa-Grille K_fact</option>
                <option value="tut10" className="bg-[#11151d] text-white">Bài 10: Inline vs Staggered Pin-Fin</option>
                <option value="tut11" className="bg-[#11151d] text-white">Bài 11: Minimize R_th</option>
                <option value="tut12" className="bg-[#11151d] text-white">Bài 12: Radiation (S2S/DO/RT)</option>
                <option value="tut13" className="bg-[#11151d] text-white">Bài 13: Transient Power Step</option>
                <option value="tut14" className="bg-[#11151d] text-white">Bài 14: Zoom-In Modeling</option>
                <option value="tut18" className="bg-[#11151d] text-white">Bài 18: Joule Heating (25A)</option>
                <option value="tut19" className="bg-[#11151d] text-white">Bài 19: Compact Packages</option>
                <option value="tut20" className="bg-[#11151d] text-white">Bài 20: Multi-Level Meshing</option>
                <option value="tut22" className="bg-[#11151d] text-white">Bài 22: Zero Slack Non-Conformal</option>
                <option value="tut25" className="bg-[#11151d] text-white">Bài 25: High Density Datacenter</option>
              </optgroup>
              {userLessons.length > 0 && (
                <optgroup label="Bài học của tôi (Tự thêm)" className="bg-[#11151d] text-emerald-300">
                  {userLessons.map((ul) => (
                    <option key={ul.id} value={ul.id} className="bg-[#11151d] text-white">
                      ★ {ul.title}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            {isLessonSelected && (
              <>
                {/* 3 Chế độ của Bài học */}
                <button
                  onClick={() => void applyLessonMode(activePresetId, 'view_result')}
                  className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                    lessonMode === 'view_result'
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                      : 'bg-[#181b20] border-[#343b46] text-gray-300 hover:text-white'
                  }`}
                  title="Chế độ 1: Xem kết quả bài hướng dẫn (chỉ quan sát, khóa chỉnh sửa)"
                >
                  <Eye className="w-3 h-3" /> Xem KQ
                </button>
                <button
                  onClick={() => void applyLessonMode(activePresetId, 'guided')}
                  className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                    lessonMode === 'guided'
                      ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                      : 'bg-[#181b20] border-[#343b46] text-gray-300 hover:text-white'
                  }`}
                  title="Chế độ 2: Gọi Hatake Kakashi hướng dẫn từng bước"
                >
                  <Compass className="w-3 h-3" /> Hướng dẫn
                </button>
                <button
                  onClick={() => void applyLessonMode(activePresetId, 'self_do')}
                  className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                    lessonMode === 'self_do'
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-[#181b20] border-[#343b46] text-gray-300 hover:text-white'
                  }`}
                  title="Chế độ 3: Tự làm trên project trống"
                >
                  <Hammer className="w-3 h-3" /> Tự làm
                </button>
                <button
                  onClick={async () => {
                    const refProj = await getReferenceProject(activePresetId);
                    if (refProj) openLessonScriptWindow(activePresetId, refProj);
                  }}
                  className="flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] bg-[#262b33] hover:bg-[#313844] border border-[#3a4250] text-amber-200"
                  title="Mở cửa sổ Đề bài & thông số bài học"
                >
                  <FileText className="w-3 h-3" /> Đề bài
                </button>
                {isBuiltInLesson && (
                  <span
                    className="flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] rounded bg-[#262b33] border border-[#3a4250] text-amber-300/90"
                    title="Bài học mặc định của hệ thống: không cho phép sửa đổi nội dung trên Cloud"
                  >
                    <Lock className="w-2.5 h-2.5" /> Mặc định
                  </span>
                )}
                {isUserLesson && (
                  <>
                    <button
                      onClick={() => {
                        const next = !activeUserLessonAllowCloudEdit;
                        setActiveUserLessonAllowCloudEdit(next);
                        setCloudStatus(
                          next ? '🔓 Cho phép sửa KQ Cloud' : '🔒 Cấm sửa Cloud',
                        );
                      }}
                      className={`flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] rounded border ${
                        activeUserLessonAllowCloudEdit
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                          : 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                      }`}
                      title="Chuyển đổi 2 chế độ Cloud cho bài học tự thêm (mặc định khi mở là Cấm sửa)"
                    >
                      {activeUserLessonAllowCloudEdit ? (
                        <>
                          <Unlock className="w-2.5 h-2.5" /> Cho phép sửa KQ
                        </>
                      ) : (
                        <>
                          <Lock className="w-2.5 h-2.5" /> Cấm sửa Cloud
                        </>
                      )}
                    </button>
                    <button
                      disabled={!activeUserLessonAllowCloudEdit}
                      onClick={async () => {
                        const updated = await updateUserLesson(activePresetId, project, true);
                        if (updated) {
                          setUserLessons(await listUserLessons());
                          setCloudStatus('✓ Đã cập nhật KQ');
                          appendConsoleLog(
                            `Đã cập nhật kết quả lên Cloud cho bài học "${updated.title}".`,
                          );
                        }
                      }}
                      className="flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] rounded bg-sky-600/25 hover:bg-sky-600/45 disabled:opacity-35 border border-sky-400/50 text-sky-200"
                      title={
                        activeUserLessonAllowCloudEdit
                          ? 'Lưu thay đổi kết quả vào bài học này'
                          : 'Đang ở chế độ Cấm sửa Cloud — bấm nút khóa bên cạnh để mở khóa cập nhật'
                      }
                    >
                      <CloudUpload className="w-3 h-3" /> Lưu KQ
                    </button>
                    <button
                      onClick={async () => {
                        await deleteUserLesson(activePresetId);
                        const remaining = await listUserLessons();
                        setUserLessons(remaining);
                        const defProj = buildFreshPresetById('default');
                        if (defProj) {
                          setProject(defProj, 'default', { lessonMode: 'none' });
                        }
                        setActiveUserLessonAllowCloudEdit(false);
                        setCloudStatus('Đã xóa bài học');
                        appendConsoleLog('Đã xóa bài học tự thêm.');
                      }}
                      className="flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] rounded bg-rose-600/25 hover:bg-rose-600/45 border border-rose-400/50 text-rose-200"
                      title="Xóa bài học tự thêm này"
                    >
                      <Trash2 className="w-3 h-3" /> Xóa
                    </button>
                  </>
                )}
              </>
            )}

            {!isBuiltInLesson && (
              <button
                onClick={() => {
                  setNewLessonTitleInput(project.projectName || 'Bai_hoc_moi');
                  setNewLessonAllowCloudEdit(false);
                  setShowAddLessonModal(true);
                }}
                className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/55 text-emerald-200 whitespace-nowrap"
                title="Lưu Project hiện tại thành một Bài học mới trong danh sách Bài học"
              >
                <BookmarkPlus className="w-3 h-3" /> Thêm thành bài học
              </button>
            )}

            {/* Nút Lý thuyết (mở sang cửa sổ mới chi tiết) */}
            <button
              onClick={() => {
                const ok = openDetailedTheoryWindow();
                if (!ok) onOpenHelpDrawer('theory');
              }}
              className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/60 text-purple-200 whitespace-nowrap"
              title="Mở cửa sổ Lý thuyết Mô phỏng Nhiệt, Chia lưới & FVM/FEM chi tiết"
            >
              <BookOpen className="w-3 h-3" /> Lý thuyết
            </button>

            {!isLessonSelected && (
              <button
                onClick={() => onOpenHelpDrawer('ui')}
                className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-sky-200 whitespace-nowrap"
                title="Mở Sổ tay Hướng dẫn Giao diện & Các nút bấm"
              >
                <Compass className="w-3 h-3" /> Hướng dẫn Web
              </button>
            )}

            {cloudStatus && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 whitespace-nowrap">
                {cloudStatus}
              </span>
            )}
          </div>

          {/* Tạo Project mới, Reset, Undo, Redo */}
          <button
            onClick={() => {
              setNewProjectNameInput('My_Icepak_Project');
              setShowNewProjectModal(true);
            }}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/50 text-emerald-200 font-medium"
            title="Đặt tên và tạo Project mới trống hoàn toàn"
          >
            <FilePlus2 className="w-3.5 h-3.5" /> Tạo Project mới
          </button>

          <button
            onClick={resetProject}
            disabled={lessonMode === 'view_result'}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-[#262b33] hover:bg-[#313844] disabled:opacity-40 border border-[#3a4250] text-gray-200"
            title="Reset: Đưa về hình gốc ban đầu trước khi chỉnh sửa"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-300" /> Reset
          </button>

          <button
            onClick={undo}
            disabled={pastProjects.length === 0 || lessonMode === 'view_result'}
            className="flex items-center gap-0.5 px-2 py-1 text-xs rounded bg-[#262b33] hover:bg-[#313844] disabled:opacity-35 border border-[#3a4250] text-gray-200"
            title="Undo (Hoàn tác)"
          >
            <Undo2 className="w-3.5 h-3.5" /> Undo
          </button>

          <button
            onClick={redo}
            disabled={futureProjects.length === 0 || lessonMode === 'view_result'}
            className="flex items-center gap-0.5 px-2 py-1 text-xs rounded bg-[#262b33] hover:bg-[#313844] disabled:opacity-35 border border-[#3a4250] text-gray-200"
            title="Redo (Làm lại)"
          >
            <Redo2 className="w-3.5 h-3.5" /> Redo
          </button>

          <button
            onClick={() => {
              downloadIcepakProject(project);
              appendConsoleLog(`Đã lưu ${project.projectName}.icepak.json`);
            }}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-[#262b33] hover:bg-[#313844] border border-[#3a4250] text-gray-200"
          >
            <FileDown className="w-3.5 h-3.5 text-amber-400" /> Lưu
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-[#262b33] hover:bg-[#313844] border border-[#3a4250] text-gray-200"
          >
            <FileUp className="w-3.5 h-3.5 text-sky-400" /> Mở
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.icepak.json"
            onChange={handleFileOpen}
            className="hidden"
          />
        </div>
      </div>

      {/* Read-only Banner for View Result Lesson Mode */}
      {lessonMode === 'view_result' && (
        <div className="px-3 py-1 bg-amber-950/85 border-b border-amber-500/50 text-[11px] text-amber-200 flex items-center justify-between">
          <span>
            🔒 <strong>Chế độ Xem kết quả bài hướng dẫn:</strong> Chỉ cho phép quan sát (3D, Mặt cắt, Vector, Đồ thị). <strong>Không cho phép chỉnh sửa</strong> ở chế độ này.
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => void applyLessonMode(activePresetId, 'self_do')}
              className="px-2 py-0.5 rounded bg-amber-500 text-black font-semibold text-[10px]"
            >
              Chuyển sang Tự làm
            </button>
            <button
              onClick={() => void applyLessonMode(activePresetId, 'guided')}
              className="px-2 py-0.5 rounded bg-sky-500 text-black font-semibold text-[10px]"
            >
              Gọi Kakashi hướng dẫn
            </button>
          </div>
        </div>
      )}

      {/* Modal Đặt tên Project mới */}
      {showNewProjectModal && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-[380px] max-w-[95vw] bg-[#161c26] border-2 border-emerald-500/80 rounded-xl p-4 shadow-2xl space-y-3 text-xs">
            <div className="font-semibold text-sm text-emerald-300 flex items-center gap-1.5">
              <FilePlus2 className="w-4 h-4" /> Tạo Project mới
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] text-gray-300">
                Nhập tên Project trước khi khởi tạo:
              </label>
              <input
                type="text"
                autoFocus
                value={newProjectNameInput}
                onChange={(e) => setNewProjectNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onCloseKakashi();
                    newBlankProject(newProjectNameInput);
                    setCloudStatus(null);
                    setShowNewProjectModal(false);
                  }
                }}
                placeholder="Ví dụ: Power_Supply_Thermal_01"
                className="w-full px-2.5 py-1.5 rounded bg-[#0f131a] border border-[#3a4354] text-white focus:outline-none focus:border-emerald-400"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => setShowNewProjectModal(false)}
                className="px-3 py-1.5 rounded bg-[#262b33] text-gray-300 hover:text-white"
              >
                Hủy
              </button>
              <button
                onClick={() => {
                  onCloseKakashi();
                  newBlankProject(newProjectNameInput);
                  setCloudStatus(null);
                  setShowNewProjectModal(false);
                }}
                className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
              >
                Tạo Project
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Thêm thành bài học */}
      {showAddLessonModal && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-[420px] max-w-[95vw] bg-[#161c26] border-2 border-amber-500/80 rounded-xl p-4 shadow-2xl space-y-3 text-xs">
            <div className="font-semibold text-sm text-amber-300 flex items-center gap-1.5">
              <BookmarkPlus className="w-4 h-4" /> Thêm Project thành Bài học
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] text-gray-300">Tên bài học:</label>
              <input
                type="text"
                autoFocus
                value={newLessonTitleInput}
                onChange={(e) => setNewLessonTitleInput(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-[#0f131a] border border-[#3a4354] text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] text-gray-300">Chế độ lưu trữ Cloud cho bài học này:</div>
              <label className="flex items-start gap-2 p-2 rounded bg-[#11151d] border border-[#2c323c] cursor-pointer">
                <input
                  type="radio"
                  name="cloudMode"
                  checked={!newLessonAllowCloudEdit}
                  onChange={() => setNewLessonAllowCloudEdit(false)}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-rose-300">
                    🔒 Cấm sửa trong Cloud (Mặc định khi mở lại)
                  </div>
                  <div className="text-[10px] text-gray-400">
                    Bảo vệ dữ liệu mẫu, không cho ghi đè kết quả lên Cloud khi mở bài học.
                  </div>
                </div>
              </label>
              <label className="flex items-start gap-2 p-2 rounded bg-[#11151d] border border-[#2c323c] cursor-pointer">
                <input
                  type="radio"
                  name="cloudMode"
                  checked={newLessonAllowCloudEdit}
                  onChange={() => setNewLessonAllowCloudEdit(true)}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-emerald-300">
                    🔓 Cho phép sửa để thay đổi kết quả
                  </div>
                  <div className="text-[10px] text-gray-400">
                    Cho phép bấm "Lưu KQ" ngay sau khi tạo để cập nhật kết quả mới lên Cloud.
                  </div>
                </div>
              </label>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => setShowAddLessonModal(false)}
                className="px-3 py-1.5 rounded bg-[#262b33] text-gray-300 hover:text-white"
              >
                Hủy
              </button>
              <button
                onClick={async () => {
                  const title = newLessonTitleInput.trim() || 'Bai_hoc_cua_toi';
                  const saved = await saveUserLesson(title, project, newLessonAllowCloudEdit);
                  const all = await listUserLessons();
                  setUserLessons(all);
                  setProject(saved.project, saved.id, { lessonMode: 'view_result' });
                  setActiveUserLessonAllowCloudEdit(newLessonAllowCloudEdit);
                  setCloudStatus(
                    newLessonAllowCloudEdit
                      ? '🔓 Đã thêm (Cho phép sửa KQ)'
                      : '🔒 Đã thêm (Cấm sửa Cloud)',
                  );
                  setShowAddLessonModal(false);
                  appendConsoleLog(`Đã thêm "${title}" vào danh sách Bài học của tôi.`);
                }}
                className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-semibold"
              >
                Lưu thành Bài học
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Prompt when switching from Self-Do to Guided */}
      {showResumePrompt && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-[420px] max-w-[95vw] bg-[#161c26] border-2 border-sky-500 rounded-xl p-4 shadow-2xl space-y-3 text-xs">
            <div className="font-semibold text-sm text-amber-300">
              Chuyển từ Tự làm → Hướng dẫn Kakashi
            </div>
            <p className="text-gray-300 leading-relaxed">
              Bạn đang ở chế độ Tự làm. Hãy chọn cách Kakashi bắt đầu hướng dẫn:
            </p>
            <div className="space-y-2">
              <button
                onClick={() => {
                  setShowResumePrompt(false);
                  const plan = getTutorialGuideSteps(activePresetId, project);
                  const closest = inferClosestGuideStepIndex(
                    project,
                    Boolean(meshData),
                    plan.steps,
                  );
                  useIcepakStore.getState().setLessonMode('guided');
                  onOpenKakashi(closest);
                }}
                className="w-full px-3 py-2 rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold text-left"
              >
                1. Hướng dẫn tiếp từ bước đúng gần nhất (dựa theo mô hình bạn đã dựng)
              </button>
              <button
                onClick={() => {
                  setShowResumePrompt(false);
                  const fresh = buildFreshPresetById(activePresetId);
                  if (fresh) {
                    setProject(fresh, activePresetId, { lessonMode: 'guided' });
                    setActiveRibbonTab('Modeling');
                    onOpenKakashi(0);
                  }
                }}
                className="w-full px-3 py-2 rounded bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400 text-amber-200 font-semibold text-left"
              >
                2. Hướng dẫn lại từ đầu (Bước 1)
              </button>
            </div>
            <button
              onClick={() => setShowResumePrompt(false)}
              className="w-full py-1 rounded bg-[#262b33] text-gray-400 hover:text-white"
            >
              Hủy
            </button>
          </div>
        </div>
      )}

      {/* Horizontal Major Stage Tabs ONLY */}
      <div className="flex items-center gap-1 px-3 pt-1.5 bg-[#1b1f26] overflow-x-auto">
        {TABS.map((t) => {
          const active = activeRibbonTab === t.id;
          return (
            <button
              key={t.id}
              data-guide={`tab-${t.id}`}
              onClick={() => setActiveRibbonTab(t.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-t border-t border-x whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[#262b33] text-amber-400 border-[#3a4250]'
                  : 'bg-[#1b1f26] text-gray-400 border-transparent hover:text-gray-200 hover:bg-[#222730]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
