import React from 'react';
import { BookOpen, Cpu, Grid3x3, HelpCircle, Layers, X } from 'lucide-react';

export type HelpDrawerTab = 'ui' | 'theory';

interface HelpTheoryDrawerProps {
  isOpen: boolean;
  activeTab: HelpDrawerTab;
  onChangeTab: (tab: HelpDrawerTab) => void;
  onClose: () => void;
  onLaunchKakashi?: () => void;
}

export const HelpTheoryDrawer: React.FC<HelpTheoryDrawerProps> = ({
  isOpen,
  activeTab,
  onChangeTab,
  onClose,
  onLaunchKakashi,
}) => {
  if (!isOpen) return null;

  return (
    <aside className="fixed inset-y-0 right-0 z-50 w-[540px] max-w-[95vw] bg-[#141820] border-l border-[#343b46] shadow-[0_0_50px_rgba(0,0,0,0.85)] flex flex-col text-xs text-gray-200">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-[#1b2029] border-b border-[#343b46] shrink-0">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-amber-400" />
          <span className="font-semibold text-sm text-amber-300">
            Sổ tay Hướng dẫn & Lý thuyết Mô phỏng Nhiệt
          </span>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded hover:bg-[#2a313e] text-gray-400 hover:text-white"
          title="Đóng bảng hướng dẫn"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-2 px-4 py-2 bg-[#181c24] border-b border-[#2c3340] shrink-0">
        <button
          onClick={() => onChangeTab('ui')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded border text-xs font-medium transition-colors ${
            activeTab === 'ui'
              ? 'bg-sky-500/20 border-sky-400 text-sky-200'
              : 'bg-[#202631] border-[#343b46] text-gray-400 hover:text-gray-200'
          }`}
        >
          <HelpCircle className="w-3.5 h-3.5" />
          Hướng dẫn Giao diện & Nút bấm
        </button>
        <button
          onClick={() => onChangeTab('theory')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded border text-xs font-medium transition-colors ${
            activeTab === 'theory'
              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
              : 'bg-[#202631] border-[#343b46] text-gray-400 hover:text-gray-200'
          }`}
        >
          <Cpu className="w-3.5 h-3.5" />
          Lý thuyết Nhiệt, Chia lưới & FEM/FVM
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 leading-relaxed">
        {activeTab === 'ui' ? (
          <>
            {/* Quick launch Kakashi */}
            {onLaunchKakashi && (
              <div className="bg-gradient-to-r from-sky-950/80 to-indigo-950/80 border border-sky-500/50 rounded-lg p-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-sky-200">
                    Muốn Kakashi hướng dẫn từng bước trực tiếp trên màn hình?
                  </div>
                  <div className="text-[11px] text-sky-200/80 mt-0.5">
                    Hỗ trợ cả chế độ tự động thao tác từ đầu đến cuối hoặc chỉ điểm để bạn tự bấm.
                  </div>
                </div>
                <button
                  onClick={() => {
                    onClose();
                    onLaunchKakashi();
                  }}
                  className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-semibold whitespace-nowrap"
                >
                  Gọi Kakashi
                </button>
              </div>
            )}

            {/* Visual Workflow Diagram (SVG) */}
            <div className="bg-[#1b212b] border border-[#2f3746] rounded-lg p-3">
              <div className="text-[11px] font-semibold text-amber-300 uppercase mb-2">
                Sơ đồ Luồng làm việc Chuẩn ANSYS Icepak Web
              </div>
              <svg viewBox="0 0 500 95" className="w-full h-auto">
                {[
                  { x: 6, label: '1. Mô hình', sub: 'PCB/Chip/Fan', color: '#38bdf8' },
                  { x: 88, label: '2. Môi trường', sub: 'Cabinet/Biên', color: '#34d399' },
                  { x: 170, label: '3. Chia lưới', sub: '8 Chế độ Hex', color: '#a78bfa' },
                  { x: 252, label: '4. Giải FVM', sub: 'Hội tụ / Worker', color: '#fbbf24' },
                  { x: 334, label: '5. Quan sát', sub: 'PlaneCut / Gió', color: '#fb7185' },
                  { x: 416, label: '6. Tải về', sub: 'JSON / 3 CSV', color: '#2dd4bf' },
                ].map((box, idx) => (
                  <g key={box.label}>
                    <rect
                      x={box.x}
                      y={16}
                      width={74}
                      height={56}
                      rx={8}
                      fill="#12161e"
                      stroke={box.color}
                      strokeWidth={1.6}
                    />
                    <text
                      x={box.x + 37}
                      y={38}
                      textAnchor="middle"
                      fill={box.color}
                      fontSize="9.5"
                      fontWeight="700"
                    >
                      {box.label}
                    </text>
                    <text
                      x={box.x + 37}
                      y={55}
                      textAnchor="middle"
                      fill="#cbd5e1"
                      fontSize="8"
                    >
                      {box.sub}
                    </text>
                    {idx < 5 && (
                      <path
                        d={`M ${box.x + 75} 44 L ${box.x + 87} 44`}
                        stroke="#64748b"
                        strokeWidth={1.5}
                        markerEnd="url(#arrowHead)"
                      />
                    )}
                  </g>
                ))}
                <defs>
                  <marker
                    id="arrowHead"
                    markerWidth="6"
                    markerHeight="6"
                    refX="5"
                    refY="3"
                    orient="auto"
                  >
                    <path d="M0,0 L6,3 L0,6 Z" fill="#94a3b8" />
                  </marker>
                </defs>
              </svg>
            </div>

            {/* Stage-by-Stage Guide Cards */}
            <div className="space-y-2.5">
              {[
                {
                  stage: '1. Mô hình hóa (Modeling)',
                  color: 'text-sky-300 border-sky-500/40',
                  items: [
                    'Các nút thêm linh kiện: PCB (dị hướng kXY/kZ), Block (Solid/Hollow/Fluid, 2-Resistor, Joule), Source (W hoặc W/m²), Heatsink (Extruded/Pin-Fin/Staggered), Fan (Velocity/CFM/P–Q), Opening/Grille, Monitor Points.',
                    'Màu sắc & Tên vật liệu: Chọn màu 3D tùy ý và đặt tên vật liệu riêng cho từng khối.',
                    'Xử lý khối giao nhau (A ∩ B): Khi khối A nằm trong B, chọn dùng đặc tính A, B hoặc nhập thông số riêng cho vùng giao.',
                  ],
                },
                {
                  stage: '2. Môi trường & Cabinet',
                  color: 'text-emerald-300 border-emerald-500/40',
                  items: [
                    '6 mặt biên Cabinet: Opening (thoáng khí), Wall (vách trao đổi nhiệt), Insulated (cách nhiệt), Symmetry (đối xứng).',
                    'Chất lưu môi trường: Air, Water, Fluorinert, Transformer Oil, Helium, Vacuum.',
                    'Vật lý: Đối lưu (Forced/Natural/Mixed), Trọng lực (X/Y/Z), Độ cao (Altitude áp suất), Bức xạ (Off / S2S / DO / RayTracing).',
                  ],
                },
                {
                  stage: '3. Chia lưới (Meshing)',
                  color: 'text-purple-300 border-purple-500/40',
                  items: [
                    '8 chế độ lưới: Uniform, Conformal, Non-Conformal, Multi-Level, Cut-Cell, Hex-Core, Boundary-Layer, Dual-Adaptive.',
                    'Assemblies (Mesh Separately): Tạo vùng lưới mịn cục bộ + tùy chọn Zero Slack (0,0,0 mm) tránh tràn lưới.',
                    'Thống kê chất lượng: Số cells Global + Sub-Regions, Max Aspect Ratio, Face Alignment, cảnh báo Separation Warning.',
                  ],
                },
                {
                  stage: '4. Giải & Hội tụ + Parametric Trials',
                  color: 'text-amber-300 border-amber-500/40',
                  items: [
                    'Điều kiện hội tụ: Đề xuất chuẩn Icepak (1e-7 Energy, 1e-3 Flow) hoặc tự nhập số tùy ý.',
                    'Chế độ giải: Steady-State hoặc Transient (Implicit Backward-Euler). Chạy trên Web Worker không đơ giao diện, hỗ trợ Pause / Resume / Stop.',
                    'Parametric Trials: Tạo nhiều Trial thay đổi công suất, vận tốc quạt, vị trí quạt, số cánh để chạy hàng loạt và so sánh.',
                  ],
                },
                {
                  stage: '5. Quan sát kết quả & 6. Tải về',
                  color: 'text-rose-300 border-rose-500/40',
                  items: [
                    'Chế độ xem: Plane Cut 2D (kéo X/Y/Z), Object Face (nhiệt bề mặt), Iso-Surface, Point Cloud, Vector gió 3D, Streamlines, Probe dò điểm.',
                    'Giới hạn trục Nhiệt độ & Tốc độ: Khóa dải Min/Max °C và Min/Max m/s để làm nổi bật vùng nhiệt/gió yếu hoặc so sánh giữa các Trial.',
                    'Dựng đứng 1 phương (+X, -X, +Y, -Y, +Z, -Z) và Zoom-In Sub-Model (Bài 14).',
                    'Tải về: Lưu file .icepak.json để mở lại chạy tiếp, hoặc xuất 3 chuẩn CSV (Trials Summary, Monitors History, Field Data).',
                  ],
                },
              ].map((sec) => (
                <div
                  key={sec.stage}
                  className={`bg-[#1a1f28] border ${sec.color} rounded-lg p-3 space-y-1.5`}
                >
                  <div className={`font-semibold text-xs ${sec.color.split(' ')[0]}`}>
                    {sec.stage}
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-gray-300">
                    {sec.items.map((it, i) => (
                      <li key={i}>{it}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            {/* Theory Tab: Modeling, Meshing, FVM & FEM */}
            {/* Section 1: Heat Transfer & Modeling */}
            <div className="bg-[#1a202a] border border-sky-500/40 rounded-lg p-3 space-y-2.5">
              <div className="flex items-center gap-2 font-semibold text-sky-300 text-xs uppercase">
                <Layers className="w-4 h-4" />
                I. Lý thuyết Mô hình hóa & Truyền nhiệt Điện tử
              </div>

              {/* SVG Thermal Path Diagram */}
              <svg viewBox="0 0 460 120" className="w-full h-auto bg-[#11151c] rounded border border-[#2c3442]">
                {/* PCB */}
                <rect x="20" y="88" width="220" height="16" fill="#15803d" stroke="#22c55e" strokeWidth="1" />
                <text x="130" y="99" textAnchor="middle" fill="#dcfce7" fontSize="9">
                  PCB FR-4 (Dị hướng k_xy ≈ 20, k_z ≈ 0.4 W/m·K)
                </text>
                {/* Chip */}
                <rect x="85" y="68" width="90" height="20" fill="#dc2626" stroke="#f87171" strokeWidth="1" />
                <text x="130" y="81" textAnchor="middle" fill="#fee2e2" fontSize="9" fontWeight="700">
                  IC / Nguồn nhiệt Q (W)
                </text>
                {/* Heatsink */}
                <path
                  d="M70 68 L70 58 L190 58 L190 68 Z M75 58 L75 22 L83 22 L83 58 M98 58 L98 22 L106 22 L106 58 M121 58 L121 22 L129 22 L129 58 M144 58 L144 22 L152 22 L152 58 M167 58 L167 22 L175 22 L175 58"
                  fill="#94a3b8"
                  stroke="#cbd5e1"
                  strokeWidth="1"
                />
                {/* Airflow arrows */}
                <path d="M20 38 L62 38" stroke="#38bdf8" strokeWidth="2" markerEnd="url(#tArrow)" />
                <path d="M198 38 L245 38" stroke="#fb923c" strokeWidth="2" markerEnd="url(#tArrowHot)" />
                <text x="40" y="31" textAnchor="middle" fill="#7dd3fc" fontSize="8.5">Khí lạnh T_∞</text>
                <text x="225" y="31" textAnchor="middle" fill="#fdba74" fontSize="8.5">Khí nóng</text>

                {/* 2-Resistor Network on right */}
                <rect x="275" y="14" width="170" height="92" rx="6" fill="#18202c" stroke="#475569" />
                <text x="360" y="29" textAnchor="middle" fill="#fbbf24" fontSize="9" fontWeight="700">
                  Mạng 2-Resistor (Ch. 19)
                </text>
                <circle cx="360" cy="60" r="5" fill="#ef4444" />
                <text x="372" y="63" fill="#fca5a5" fontSize="8.5">T_J (Junction)</text>
                <line x1="360" y1="55" x2="360" y2="38" stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="3 2" />
                <text x="392" y="47" fill="#93c5fd" fontSize="8">θ_jc (lên vỏ/HS)</text>
                <line x1="360" y1="65" x2="360" y2="85" stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="3 2" />
                <text x="392" y="80" fill="#86efac" fontSize="8">θ_jb (xuống PCB)</text>
                <text x="360" y="97" textAnchor="middle" fill="#e2e8f0" fontSize="8">T_J = T_case + Q_top · θ_jc</text>

                <defs>
                  <marker id="tArrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                    <path d="M0,0 L6,3 L0,6 Z" fill="#38bdf8" />
                  </marker>
                  <marker id="tArrowHot" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                    <path d="M0,0 L6,3 L0,6 Z" fill="#fb923c" />
                  </marker>
                </defs>
              </svg>

              <div className="space-y-1.5 text-[11px] text-gray-300">
                <p>
                  <strong className="text-white">1. Dẫn nhiệt (Conduction — Định luật Fourier):</strong>{' '}
                  <code className="text-amber-200">q = -k · ∇T</code>. Với PCB nhiều lớp đồng, hệ số dẫn nhiệt có tính dị hướng: dẫn mạnh dọc mặt phẳng (<code className="text-sky-200">k_xy ≈ 15–35 W/m·K</code>) và dẫn yếu xuyên lớp FR-4 (<code className="text-sky-200">k_z ≈ 0.3–0.5 W/m·K</code>).
                </p>
                <p>
                  <strong className="text-white">2. Đối lưu (Convection — Định luật Newton):</strong>{' '}
                  <code className="text-amber-200">q = h · (T_s - T_∞)</code>. Hệ số trao đổi nhiệt <code className="text-sky-200">h</code> phụ thuộc vận tốc gió (<code className="text-sky-200">Re</code>), tính chất chất lưu (<code className="text-sky-200">Pr</code>) và lực nổi Boussinesq khi bật trọng lực (đối lưu tự nhiên/hỗn hợp).
                </p>
                <p>
                  <strong className="text-white">3. Bức xạ nhiệt (Radiation — Stefan-Boltzmann):</strong>{' '}
                  <code className="text-amber-200">q_rad = ε·σ·(T_s⁴ - T_surr⁴)</code>. Quan trọng khi không có quạt (làm mát thụ động, Bài 12) thông qua 3 mô hình: <strong>S2S</strong> (View Factor bề mặt), <strong>DO</strong> (Discrete Ordinates) và <strong>Ray Tracing</strong>.
                </p>
                <p>
                  <strong className="text-white">4. Nhiệt Joule (Joule Heating — Bài 18):</strong>{' '}
                  Giải phương trình bảo toàn dòng điện <code className="text-amber-200">∇·(σ(T)∇V) = 0</code> để tìm phân bố điện thế <code className="text-sky-200">V</code> và mật độ sinh nhiệt <code className="text-amber-200">q_J = σ|∇V|²</code>.
                </p>
              </div>
            </div>

            {/* Section 2: Meshing Theory */}
            <div className="bg-[#1a202a] border border-purple-500/40 rounded-lg p-3 space-y-2.5">
              <div className="flex items-center gap-2 font-semibold text-purple-300 text-xs uppercase">
                <Grid3x3 className="w-4 h-4" />
                II. Lý thuyết Chia lưới (Hexa-Cartesian Meshing)
              </div>

              <svg viewBox="0 0 460 105" className="w-full h-auto bg-[#11151c] rounded border border-[#2c3442]">
                {/* Conformal */}
                <g>
                  <text x="75" y="15" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontWeight="700">Conformal (1-to-1)</text>
                  <rect x="20" y="22" width="110" height="72" fill="none" stroke="#475569" />
                  {[38, 56, 74, 92, 110].map((x) => (
                    <line key={x} x1={x} y1={22} x2={x} y2={94} stroke="#334155" strokeWidth="1" />
                  ))}
                  {[36, 50, 64, 78].map((y) => (
                    <line key={y} x1={20} y1={y} x2={130} y2={y} stroke="#334155" strokeWidth="1" />
                  ))}
                  <rect x="56" y="50" width="36" height="28" fill="#ef4444" fillOpacity="0.35" stroke="#f87171" />
                  <text x="75" y="102" textAnchor="middle" fill="#94a3b8" fontSize="7.5">Đường lưới xuyên toàn miền</text>
                </g>

                {/* Non-Conformal + Zero Slack */}
                <g>
                  <text x="230" y="15" textAnchor="middle" fill="#c084fc" fontSize="9" fontWeight="700">Non-Conformal / Zero Slack</text>
                  <rect x="175" y="22" width="110" height="72" fill="none" stroke="#475569" />
                  {[202, 230, 258].map((x) => (
                    <line key={x} x1={x} y1={22} x2={x} y2={94} stroke="#334155" strokeWidth="1" />
                  ))}
                  {[46, 70].map((y) => (
                    <line key={y} x1={175} y1={y} x2={285} y2={y} stroke="#334155" strokeWidth="1" />
                  ))}
                  <rect x="205" y="42" width="50" height="36" fill="#a855f7" fillOpacity="0.18" stroke="#c084fc" strokeDasharray="3 2" />
                  {[215, 225, 235, 245].map((x) => (
                    <line key={x} x1={x} y1={42} x2={x} y2={78} stroke="#a855f7" strokeWidth="0.9" />
                  ))}
                  {[51, 60, 69].map((y) => (
                    <line key={y} x1={205} y1={y} x2={255} y2={y} stroke="#a855f7" strokeWidth="0.9" />
                  ))}
                  <text x="230" y="102" textAnchor="middle" fill="#94a3b8" fontSize="7.5">Mịn cục bộ, không tràn lưới</text>
                </g>

                {/* Multi-Level & Boundary Layer */}
                <g>
                  <text x="385" y="15" textAnchor="middle" fill="#38bdf8" fontSize="9" fontWeight="700">Multi-Level / Boundary</text>
                  <rect x="330" y="22" width="110" height="72" fill="none" stroke="#475569" />
                  <rect x="355" y="38" width="60" height="42" fill="none" stroke="#38bdf8" strokeWidth="1" />
                  <rect x="366" y="46" width="38" height="26" fill="none" stroke="#38bdf8" strokeWidth="1" />
                  <rect x="373" y="52" width="24" height="14" fill="#ef4444" fillOpacity="0.4" stroke="#f87171" />
                  <text x="385" y="102" textAnchor="middle" fill="#94a3b8" fontSize="7.5">Phân cấp lớp đệm mượt</text>
                </g>
              </svg>

              <ul className="list-disc pl-4 space-y-1 text-[11px] text-gray-300">
                <li><strong>Conformal:</strong> Lưới 1-1 khít cạnh, độ chính xác cao nhưng dễ bị "mesh bleeding" (dải lưới mảnh kéo dài ra tận vách Cabinet).</li>
                <li><strong>Non-Conformal & Zero Slack (Bài 7, 22):</strong> Tách Assembly thành lưới con độc lập. Đặt <strong>Zero Slack (0,0,0)</strong> giúp không giao cắt với Assembly bên cạnh và giảm &gt;50% số ô lưới.</li>
                <li><strong>Multi-Level & Boundary-Layer (Bài 20):</strong> Chuyển tiếp kích thước theo cấp (Max Size Ratio ≤ 1.8) và chèn lớp mỏng sát tường rắn để bắt đúng gradient nhiệt độ/vận tốc lớp biên (<code className="text-sky-200">y⁺</code>).</li>
              </ul>
            </div>

            {/* Section 3: Numerical Methods (FVM vs FEM) */}
            <div className="bg-[#1a202a] border border-amber-500/40 rounded-lg p-3 space-y-2.5">
              <div className="flex items-center gap-2 font-semibold text-amber-300 text-xs uppercase">
                <Cpu className="w-4 h-4" />
                III. Phương pháp Số: FVM (Icepak) vs FEM (Cơ-Nhiệt)
              </div>

              <svg viewBox="0 0 460 92" className="w-full h-auto bg-[#11151c] rounded border border-[#2c3442]">
                {/* FVM */}
                <g>
                  <text x="115" y="15" textAnchor="middle" fill="#38bdf8" fontSize="9.5" fontWeight="700">
                    FVM — Thể tích hữu hạn (ANSYS Icepak)
                  </text>
                  <rect x="45" y="25" width="52" height="44" fill="#0ea5e9" fillOpacity="0.18" stroke="#38bdf8" />
                  <circle cx="71" cy="47" r="3.5" fill="#fbbf24" />
                  <text x="71" y="61" textAnchor="middle" fill="#fde68a" fontSize="8">T_P (tâm ô)</text>
                  <path d="M18 47 L43 47" stroke="#22c55e" strokeWidth="1.5" markerEnd="url(#fArrow)" />
                  <path d="M99 47 L125 47" stroke="#fb923c" strokeWidth="1.5" markerEnd="url(#fArrowHot)" />
                  <text x="170" y="42" fill="#cbd5e1" fontSize="8">Bảo toàn thông lượng</text>
                  <text x="170" y="54" fill="#cbd5e1" fontSize="8">trên từng mặt ô (Flux)</text>
                  <text x="115" y="83" textAnchor="middle" fill="#94a3b8" fontSize="7.5">Giải được CFD dòng khí + Truyền nhiệt</text>
                </g>

                <line x1="230" y1="10" x2="230" y2="85" stroke="#334155" strokeDasharray="3 3" />

                {/* FEM */}
                <g>
                  <text x="345" y="15" textAnchor="middle" fill="#fbbf24" fontSize="9.5" fontWeight="700">
                    FEM — Phần tử hữu hạn (ANSYS Mechanical)
                  </text>
                  <polygon points="275,68 310,26 348,65" fill="#f59e0b" fillOpacity="0.18" stroke="#fbbf24" />
                  <circle cx="275" cy="68" r="3" fill="#f87171" />
                  <circle cx="310" cy="26" r="3" fill="#f87171" />
                  <circle cx="348" cy="65" r="3" fill="#f87171" />
                  <text x="398" y="42" fill="#cbd5e1" fontSize="8">Nội suy tại nút</text>
                  <text x="398" y="54" fill="#cbd5e1" fontSize="8">[K]{'{T}'} = {'{Q}'}</text>
                  <text x="345" y="83" textAnchor="middle" fill="#94a3b8" fontSize="7.5">Mạnh về dẫn nhiệt rắn & ứng suất nhiệt</text>
                </g>

                <defs>
                  <marker id="fArrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                    <path d="M0,0 L6,3 L0,6 Z" fill="#22c55e" />
                  </marker>
                  <marker id="fArrowHot" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                    <path d="M0,0 L6,3 L0,6 Z" fill="#fb923c" />
                  </marker>
                </defs>
              </svg>

              <div className="space-y-1.5 text-[11px] text-gray-300">
                <p>
                  <strong className="text-sky-300">• FVM (Finite Volume Method):</strong> Chia miền thành các ô thể tích kiểm soát (Control Volume), tích phân phương trình Navier-Stokes và năng lượng theo định lý Gauss: <code className="text-amber-200">∮ (ρ·u·φ - Γ·∇φ)·dA = ∫ S_φ dV</code>. Đảm bảo bảo toàn khối lượng, động lượng và nhiệt lượng tuyệt đối tại mọi ô lưới, nên là tiêu chuẩn vàng cho CFD làm mát điện tử (ANSYS Icepak / Fluent).
                </p>
                <p>
                  <strong className="text-amber-300">• FEM (Finite Element Method):</strong> Xấp xỉ trường nhiệt độ bằng hàm dạng <code className="text-amber-200">T(x) = ∑ N_i(x)·T_i</code> tại các nút phần tử (tứ diện/lục diện) rồi áp dụng phương pháp biến phân Galerkin tạo hệ phương trình đại số <code className="text-amber-200">[K]&#123;T&#125; = &#123;Q&#125;</code>. FEM rất mạnh khi phân tích dẫn nhiệt kết cấu phức tạp và bài toán ghép đôi Nhiệt–Cơ (ứng suất giãn nở nhiệt trên mối hàn BGA, Bài 23).
                </p>
                <p>
                  <strong className="text-emerald-300">• Tiêu chuẩn Hội tụ (Residuals):</strong> Trong mỗi vòng lặp, sai số dư chuẩn hóa của Phương trình Năng lượng phải giảm xuống dưới <code className="text-sky-200">10⁻⁶ – 10⁻⁷</code> và Dòng chảy (Continuity, Vx, Vy, Vz) dưới <code className="text-sky-200">10⁻³</code>, đồng thời nhiệt độ tại các Monitor Points đi ngang ổn định.
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
