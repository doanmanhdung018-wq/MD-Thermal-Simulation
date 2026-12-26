import { Axis, IcepakProject } from '../types/icepak';
import { PostColorMode, RibbonTab } from '../store/useIcepakStore';

export interface GuideStep {
  id: string;
  title: string;
  stage: RibbonTab;
  targetId: string;
  whatToClick: string;
  parameters: string;
  whyReason: string;
  /** Optional post-processing view action executed during Auto-Demo mode */
  postAction?: {
    colorMode?: PostColorMode;
    planeAxis?: Axis;
    showVectors?: boolean;
    showStreamlines?: boolean;
    tempRangeMode?: 'Auto' | 'Custom';
    tempMinC?: number;
    tempMaxC?: number;
  };
  /** When true, Auto-Demo runs the solver (or loads/waits for completion) at this step */
  runSolver?: boolean;
  /** When true, Auto-Demo generates the mesh at this step */
  generateMesh?: boolean;
  /** Optional bottom panel tab to open */
  bottomTab?: 'Monitors' | 'Console';
}

export interface TutorialGuidePlan {
  tutorialTitle: string;
  objective: string;
  steps: GuideStep[];
}

const PRESET_METADATA: Record<
  string,
  { title: string; objective: string; keyHighlight: string }
> = {
  default: {
    title: 'Bài mặc định: CPU + Heatsink + Cooling Fan',
    objective:
      'Làm quen quy trình chuẩn 6 bước của ANSYS Icepak: Dựng khối → Môi trường → Chia lưới → Giải FVM → Quan sát kết quả → Xuất CSV.',
    keyHighlight:
      'So sánh hiệu quả tản nhiệt khi thay đổi vận tốc quạt và số cánh Heatsink bằng Parametric Trials.',
  },
  tut02: {
    title: 'Bài 2: Finned Heat Sink (165 W)',
    objective:
      'Mô phỏng bộ khuếch đại công suất 5×33 W gắn trên đế nhôm tản nhiệt 10 cánh, làm mát cưỡng bức bằng 3 quạt 18 CFM.',
    keyHighlight:
      'Đảm bảo nhiệt độ chip cực đại dưới ngưỡng giới hạn thiết kế < 65 °C (~60 °C theo tài liệu).',
  },
  tut03: {
    title: 'Bài 3: RF Amplifier',
    objective:
      'Phân tích mạch khuếch đại cao tần RF với nhiều nguồn nhiệt trên PCB và mặt đẳng nhiệt Iso-Surface 55 °C.',
    keyHighlight:
      'Sử dụng Iso-Surface để khoanh vùng bao nhiệt độ > 55 °C xung quanh các tầng khuếch đại.',
  },
  tut04: {
    title: 'Bài 4: Optimize Fan Location',
    objective:
      'Dùng Parametric Trials so sánh vị trí đặt quạt (zC = 100 mm vs zC = 165 mm) để tối ưu làm mát cho cả chip và PCB FR-4.',
    keyHighlight:
      'Khi dịch quạt thẳng hàng vùng chip/heatsink (Trial 2), nhiệt độ đỉnh giảm rõ rệt (~10–13 °C) so với lệch trục (Trial 1).',
  },
  tut05: {
    title: 'Bài 5: Cold-Plate Multi-Fluid (Water + Air)',
    objective:
      'Mô phỏng tấm tản nhiệt lỏng (Cold-Plate) dùng nước tuần hoàn bên trong kết hợp không khí đối lưu bên ngoài để giải nhiệt 400 W.',
    keyHighlight:
      'Khai báo Block dạng Fluid (Water) với vận tốc tuần hoàn nội bộ giúp tản công suất lớn đối xứng hai mặt.',
  },
  tut06: {
    title: 'Bài 6: Heat-Pipe & Nested Non-Conformal',
    objective:
      'Mô hình hóa ống dẫn nhiệt (Heat Pipe) trụ dẫn nhiệt dị hướng cực cao (kX = 20,000 W/m·K) và chia lưới lồng nhau (Nested Non-Conformal).',
    keyHighlight:
      'Đặt Monitor Point đo vận tốc (Velocity Monitor) tại cửa gió và dẫn nhiệt dọc trục ống Heat Pipe.',
  },
  tut07: {
    title: 'Bài 7: Non-Conformal Pin-Fin (10 W)',
    objective:
      'So sánh số phần tử lưới và độ chính xác giữa Conformal và Non-Conformal cho tản nhiệt Pin-Fin 10 W.',
    keyHighlight:
      'Non-Conformal giảm mạnh số ô lưới nền ngoài vùng Assembly nhưng vẫn giữ độ mịn cao quanh các chốt Pin-Fin.',
  },
  tut08: {
    title: 'Bài 8: Mesh Enhancement & Super-Assembly',
    objective:
      'Xử lý khe hở siêu mỏng (0.1 mm airgap) bằng cảnh báo Separation Warning và chia lưới đệ quy Super-Assembly.',
    keyHighlight:
      'Phát hiện khe hở nhỏ hơn 50% kích thước lưới tối thiểu để tránh mất liên kết nhiệt/gió.',
  },
  tut09: {
    title: 'Bài 9: Hexa-Grille Loss Coefficient',
    objective:
      'Xác định hệ số tổn thất áp suất K_fact của lưới chắn lỗ lục giác (Hexa-Grille) theo số Reynolds (Re).',
    keyHighlight:
      'Dùng biên đối xứng Symmetry trên Cabinet và quan sát K_fact giảm đơn điệu khi vận tốc/Re tăng.',
  },
  tut10: {
    title: 'Bài 10: Inline vs Staggered Pin-Fin',
    objective:
      'So sánh tản nhiệt Pin-Fin thẳng hàng (Inline) và so le (Staggered) khi kết hợp với quạt đường cong P–Q phi tuyến.',
    keyHighlight:
      'Staggered tạo trở lực thủy lực lớn hơn làm giảm lưu lượng qua đường cong P–Q của quạt.',
  },
  tut11: {
    title: 'Bài 11: Minimize Thermal Resistance (R_th)',
    objective:
      'Tối ưu hóa điện trở nhiệt R_th (°C/W) của Heatsink trong giới hạn khối lượng cho phép (≤ 0.326 kg).',
    keyHighlight:
      'Tăng số cánh mỏng hợp lý giúp tăng diện tích tiếp xúc nhiệt mà không vượt quá giới hạn khối lượng.',
  },
  tut12: {
    title: 'Bài 12: Radiation (NoRad / S2S / DO / RT)',
    objective:
      'Đánh giá ảnh hưởng của bức xạ nhiệt (Surface-to-Surface, Discrete Ordinates, Ray Tracing) trong bài toán đối lưu tự nhiên.',
    keyHighlight:
      'Khi tắt bức xạ nhiệt độ rất cao (~120 °C); bật S2S/DO/RT giúp hạ nhiệt độ đỉnh xuống ~82–84 °C.',
  },
  tut13: {
    title: 'Bài 13: Transient Power Step (0–30 s)',
    objective:
      'Mô phỏng quá độ theo thời gian (Backward-Euler) với xung công suất BẬT (0–15 s) rồi TẮT (15–30 s).',
    keyHighlight:
      'Quan sát đường cong gia nhiệt và nguội dần theo thời gian thực trên biểu đồ Monitor Points.',
  },
  tut14: {
    title: 'Bài 14: Zoom-In Modeling (10-Card Rack)',
    objective:
      'Kỹ thuật Zoom-In từ tủ rack 10 card (System level) xuống mô hình chi tiết 1 card (Sub-model) và trộn Non-Conformal.',
    keyHighlight:
      'Tiết kiệm hàng trăm nghìn ô lưới nhưng vẫn lấy được phân bố nhiệt chi tiết từng chip.',
  },
  tut18: {
    title: 'Bài 18: Joule / Trace Heating (25 A Cu Trace)',
    objective:
      'Giải bài toán kết hợp Điện–Nhiệt: dòng điện 25 A chạy qua mạch đồng chữ U sinh nhiệt Joule P = I²R.',
    keyHighlight:
      'Quan sát cả trường Điện thế (Electric Potential, V) và điểm nóng nhiệt tại cổ thắt mạch đồng.',
  },
  tut19: {
    title: 'Bài 19: Compact Packages (2-Resistor & CCM)',
    objective:
      'Tính hệ số dẫn nhiệt tương đương PCB theo lớp đồng (Cu-oz) và nhiệt độ tiếp giáp T_J của chip PBGA/PQFP/TO220.',
    keyHighlight:
      'Mô hình 2-Resistor (Theta_jc, Theta_jb) cho phép tính chính xác nhiệt độ lõi chip T_J.',
  },
  tut20: {
    title: 'Bài 20: Multi-Level Meshing (Max Levels 2)',
    objective:
      'Dùng chia lưới đa cấp Multi-Level (Max Levels = 2, Buffer Layers = 1) để tinh chỉnh quanh Fan_Guide và Sheetmetal Heatsink.',
    keyHighlight:
      'Chuyển tiếp kích thước lưới mượt mà từ vùng mịn (3.5–4 mm) ra nền thô để giảm tổng số ô lưới.',
  },
  tut22: {
    title: 'Bài 22: Zero Slack Non-Conformal',
    objective:
      'So sánh Non-Conformal có Slack dương vs Zero Slack (0, 0, 0 mm) cho các cụm Heatsink, BGA Package và Board.',
    keyHighlight:
      'Zero Slack loại bỏ hoàn toàn hiện tượng tràn lưới (mesh bleeding) ra ngoài board và giảm > 50% số ô lưới.',
  },
  tut25: {
    title: 'Bài 25: High Density Datacenter Cooling',
    objective:
      'Mô phỏng phòng máy chủ Datacenter: sàn nâng, gạch thông gió 50%, máy lạnh CRAC cấp khí 12.8 °C (55 °F) và tủ rack mật độ cao.',
    keyHighlight:
      'Bật trọng lực (-Y = 9.81 m/s²) để mô phỏng phân tầng khí lạnh ở Cold Aisle và khí nóng thoát ra Hot Aisle.',
  },
};

export function getTutorialGuideSteps(
  presetId: string,
  project: IcepakProject,
): TutorialGuidePlan {
  const meta = PRESET_METADATA[presetId] ?? {
    title: project.projectName,
    objective:
      'Thực hiện mô phỏng nhiệt điện tử chuẩn ANSYS Icepak từ mô hình hóa đến hậu xử lý.',
    keyHighlight: 'Kiểm tra nhiệt độ đỉnh linh kiện và dòng khí làm mát trong Cabinet.',
  };

  const cab = project.cabinet;
  const cabSize = `${cab.xMax - cab.xMin} × ${cab.yMax - cab.yMin} × ${cab.zMax - cab.zMin} mm`;
  const totalPower = project.objects.reduce((acc, o) => {
    if (o.type === 'source') return acc + o.totalPowerW;
    if (o.type === 'block') return acc + o.powerW;
    return acc;
  }, 0);
  const ms = project.meshSettings;
  const ss = project.solverSettings;
  const activeTrial =
    project.trials.find((t) => t.id === project.activeTrialId) ?? project.trials[0];

  const steps: GuideStep[] = [
    {
      id: 'step_modeling',
      title: 'Bước 1: Kiểm tra Mô hình hóa & Linh kiện (Modeling)',
      stage: 'Modeling',
      targetId: 'tab-Modeling',
      whatToClick:
        'Bấm vào tab "1. Mô hình hóa" ở thanh ngang trên cùng và quan sát danh sách linh kiện ở cột trái.',
      parameters: `${project.objects.length} đối tượng | Tổng công suất nhiệt: ${totalPower.toFixed(1)} W | ${project.monitorPoints.length} Monitor Points.`,
      whyReason: `Trong Icepak, hình học và công suất phát nhiệt quyết định trực tiếp nguồn nhiệt đầu vào (Q). ${meta.keyHighlight}`,
    },
    {
      id: 'step_environment',
      title: 'Bước 2: Thiết lập Môi trường & Cabinet',
      stage: 'Environment',
      targetId: 'tab-Environment',
      whatToClick:
        'Chuyển sang tab "2. Môi trường & Cabinet" để kiểm tra kích thước hộp tính toán và điều kiện biên 6 mặt.',
      parameters: `Cabinet: ${cabSize} | Môi trường: ${ss.ambientFluid} (${ss.ambientTempC} °C) | Đối lưu: ${ss.convectionMode} | Trọng lực: ${ss.gravityEnabled ? 'BẬT' : 'TẮT'} | Bức xạ: ${ss.radiationModel}.`,
      whyReason:
        'Cabinet xác định miền không gian CFD. Đặt đúng Opening (thoáng khí), Insulated (cách nhiệt) hay Symmetry giúp bài toán bảo toàn khối lượng và năng lượng chính xác.',
    },
    {
      id: 'step_mesh_setup',
      title: 'Bước 3: Chọn chế độ Chia lưới & Sinh lưới 3D',
      stage: 'Meshing',
      targetId: 'btn-generate-mesh',
      whatToClick:
        'Mở tab "3. Chia lưới", kiểm tra thông số lưới rồi bấm nút "Tạo lưới 3D (Generate Mesh)".',
      parameters: `Chế độ: ${ms.meshMode} | Độ phân giải: ${ms.resolution} | Max: ${ms.maxCellSizeMm} mm, Min: ${ms.minCellSizeMm} mm | Assemblies: ${ms.regions.length}.`,
      whyReason:
        'Lưới Hexa-Cartesian bám cạnh linh kiện giúp giải chính xác lớp biên nhiệt trên bề mặt chip/heatsink. Non-Conformal hoặc Multi-Level giúp giảm số ô lưới ở vùng xa mà vẫn mịn tại linh kiện.',
      generateMesh: true,
    },
    {
      id: 'step_solver_run',
      title: 'Bước 4: Thiết lập Hội tụ & Chạy bộ giải FVM',
      stage: 'Solve',
      targetId: 'btn-run-solver',
      whatToClick:
        'Mở tab "4. Giải & Hội tụ", kiểm tra tiêu chuẩn hội tụ Energy/Flow rồi bấm "Chạy mô phỏng (Run)".',
      parameters: `Chế độ: ${ss.mode} | Max Iter: ${ss.maxIterations} | Energy Tol: ${ss.convergenceTol.toExponential(0)} | Flow Tol: ${ss.flowConvergenceTol.toExponential(0)} | Turbulence: ${ss.turbulenceModel}.`,
      whyReason:
        'Bộ giải Web Worker giải đồng thời phương trình Navier-Stokes (vận tốc, áp suất) và phương trình năng lượng. Theo dõi đồ thị Residuals giảm dần để đảm bảo nghiệm hội tụ vật lý.',
      runSolver: true,
      bottomTab: 'Monitors',
    },
    {
      id: 'step_post_planecut',
      title: 'Bước 5: Quan sát Mặt cắt nhiệt 2D & Vector gió',
      stage: 'Results',
      targetId: 'tab-Results',
      whatToClick:
        'Sau khi giải xong, vào tab "5. Quan sát kết quả", chọn chế độ "Mặt cắt nhiệt 2D (Plane Cut)" và bật "Vector gió 3D".',
      parameters: `Trial đang xem: ${activeTrial?.name ?? 'Trial 1'} | Kéo thanh trượt vị trí mặt cắt qua tâm chip/heatsink.`,
      whyReason:
        'Plane Cut kết hợp Vector gió cho thấy ngay luồng khí lạnh có đi xuyên qua khe cánh tản nhiệt hay bị tắc/quẩn gió ở góc khuất (đặc biệt quan trọng ở Bài 4, 10, 25).',
      postAction: {
        colorMode: 'PlaneCut',
        showVectors: true,
        tempRangeMode: 'Auto',
      },
      bottomTab: 'Monitors',
    },
    {
      id: 'step_post_objectface',
      title: 'Bước 6: Kiểm tra Nhiệt độ Bề mặt Linh kiện & Giới hạn trục',
      stage: 'Results',
      targetId: 'btn-view-objectface',
      whatToClick:
        'Chọn chế độ "Nhiệt bề mặt linh kiện (Object Face)" và thử dùng mục "Giới hạn trục Nhiệt độ & Tốc độ" khi cần so sánh giữa các Trial.',
      parameters:
        'Chế độ Object Face tô màu trực tiếp lên chip, PCB, heatsink; có thể bấm +X / +Y / +Z để dựng đứng góc nhìn 1 phương.',
      whyReason:
        'Giúp kiểm tra điểm nóng (Hotspot) trên bề mặt chip, độ lan truyền nhiệt xuống PCB FR-4, và khóa cùng một dải Min/Max °C khi so sánh nhiều phương án thiết kế.',
      postAction: {
        colorMode: 'ObjectFace',
        showVectors: false,
      },
    },
  ];

  if (project.trials.length > 1) {
    steps.splice(4, 0, {
      id: 'step_trials_compare',
      title: 'Bước 4b: Chạy & So sánh Parametric Trials',
      stage: 'Solve',
      targetId: 'tab-Solve',
      whatToClick:
        'Trong mục "4. Giải, Hội tụ & Trials", mở nhóm "Parametric / Trials" ở thanh bên hoặc xem bảng Trials ở thanh ngang bên dưới để so sánh nhiệt độ đỉnh giữa các kịch bản.',
      parameters: `Số kịch bản: ${project.trials.length} Trials (${project.trials.map((t) => t.name).join(' vs ')}).`,
      whyReason:
        'Parametric Trials giúp đánh giá định lượng phương án nào giảm nhiệt độ tốt hơn (ví dụ vị trí quạt, số cánh heatsink, vận tốc CRAC) trước khi chốt thiết kế.',
    });
  }

  return {
    tutorialTitle: meta.title,
    objective: meta.objective,
    steps,
  };
}

/**
 * Infers the closest valid guide step when transitioning from "Tự làm" (Self-Do)
 * to "Hướng dẫn" (Guided Kakashi) based on what the user has already built/meshed/solved.
 */
export function inferClosestGuideStepIndex(
  project: IcepakProject,
  hasMesh: boolean,
  steps: GuideStep[],
): number {
  const hasSolved = project.trials.some(
    (t) => Boolean(t.results.field) || t.results.currentIteration > 0,
  );
  if (hasSolved) {
    const idx = steps.findIndex((s) => s.stage === 'Results');
    return idx >= 0 ? idx : steps.length - 1;
  }
  if (hasMesh) {
    const idx = steps.findIndex((s) => s.stage === 'Solve');
    return idx >= 0 ? idx : Math.min(3, steps.length - 1);
  }
  if (project.objects.length > 0) {
    const idx = steps.findIndex((s) => s.stage === 'Meshing');
    return idx >= 0 ? idx : Math.min(2, steps.length - 1);
  }
  return 0;
}
