import { IcepakProject } from '../types/icepak';
import { getTutorialGuideSteps } from '../data/tutorialGuides';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Opens a dedicated standalone window displaying the full Problem Statement &
 * step-by-step specification script for the selected tutorial.
 */
export function openLessonScriptWindow(
  presetId: string,
  refProject: IcepakProject,
): boolean {
  const plan = getTutorialGuideSteps(presetId, refProject);
  const cab = refProject.cabinet;
  const ss = refProject.solverSettings;
  const ms = refProject.meshSettings;

  const objectsRows = refProject.objects
    .map((o, idx) => {
      let extra = '';
      if (o.type === 'pcb') extra = `kXY=${o.kXY}, kZ=${o.kZ} W/m·K`;
      else if (o.type === 'block') extra = `${o.solidType}, P=${o.powerW} W, Mat=${o.materialId}`;
      else if (o.type === 'source') extra = `${o.powerMode}: ${o.totalPowerW} W`;
      else if (o.type === 'heatsink') extra = `${o.finCount} fins (${o.finType ?? 'Extruded'}), dir=${o.flowDirection}`;
      else if (o.type === 'fan') extra = `${o.flowMode}, v=${o.velocityMs} m/s, dir=${o.direction}, T=${o.ambientTempC}°C`;
      else if (o.type === 'opening') extra = `T=${o.ambientTempC}°C, freeArea=${o.freeAreaRatio ?? 1}`;
      return `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(o.name)}</strong></td>
        <td><code>${o.type}</code></td>
        <td>(${o.x}, ${o.y}, ${o.z})</td>
        <td>${o.dx} × ${o.dy} × ${o.dz} mm</td>
        <td>${escapeHtml(extra)}</td>
      </tr>`;
    })
    .join('');

  const trialsRows = refProject.trials
    .map(
      (t, i) => `<tr>
        <td>${i + 1}</td>
        <td><strong>${escapeHtml(t.name)}</strong></td>
        <td>${escapeHtml(t.description)}</td>
        <td><code>${escapeHtml(JSON.stringify(t.overrides))}</code></td>
      </tr>`,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>Đề bài: ${escapeHtml(plan.tutorialTitle)}</title>
  <style>
    body { font-family: 'Segoe UI', system-ui, sans-serif; background: #0f141c; color: #e2e8f0; margin: 0; padding: 24px; line-height: 1.6; }
    .container { max-width: 920px; margin: 0 auto; }
    .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; background: #1e293b; border: 1px solid #38bdf8; color: #7dd3fc; font-size: 12px; font-weight: 700; }
    h1 { color: #fbbf24; margin: 10px 0 6px; font-size: 22px; }
    h2 { color: #38bdf8; font-size: 15px; border-bottom: 1px solid #263142; padding-bottom: 6px; margin-top: 22px; }
    .card { background: #171e29; border: 1px solid #2a3648; border-radius: 10px; padding: 14px 16px; margin-top: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12.5px; }
    th, td { border: 1px solid #2a3648; padding: 7px 9px; text-align: left; }
    th { background: #1e293b; color: #fbbf24; }
    code { background: #0b0f15; padding: 2px 5px; border-radius: 4px; color: #93c5fd; font-size: 12px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
    .kv { background: #11161f; border: 1px solid #253041; border-radius: 8px; padding: 10px; font-size: 12.5px; }
    .kv strong { color: #34d399; display: block; font-size: 11px; text-transform: uppercase; }
  </style>
</head>
<body>
  <div class="container">
    <span class="badge">ĐỀ BÀI & KỊCH BẢN MÔ PHỎNG — ANSYS ICEPAK</span>
    <h1>${escapeHtml(plan.tutorialTitle)}</h1>
    <p style="color:#cbd5e1">${escapeHtml(plan.objective)}</p>

    <h2>1. Thông số Cabinet & Môi trường</h2>
    <div class="grid">
      <div class="kv"><strong>Kích thước Cabinet</strong>${cab.xMin}..${cab.xMax} × ${cab.yMin}..${cab.yMax} × ${cab.zMin}..${cab.zMax} mm</div>
      <div class="kv"><strong>Biên 6 mặt</strong>minX: ${cab.boundaries.minX.type}, maxX: ${cab.boundaries.maxX.type}<br/>minY: ${cab.boundaries.minY.type}, maxY: ${cab.boundaries.maxY.type}<br/>minZ: ${cab.boundaries.minZ.type}, maxZ: ${cab.boundaries.maxZ.type}</div>
      <div class="kv"><strong>Môi trường & Vật lý</strong>Chất lưu: ${ss.ambientFluid} (${ss.ambientTempC} °C)<br/>Đối lưu: ${ss.convectionMode} | Trọng lực: ${ss.gravityEnabled ? 'BẬT' : 'TẮT'}<br/>Bức xạ: ${ss.radiationModel}</div>
      <div class="kv"><strong>Chia lưới & Bộ giải</strong>Mesh: ${ms.meshMode} (${ms.resolution}, Max ${ms.maxCellSizeMm} mm)<br/>Solver: ${ss.mode}, MaxIter=${ss.maxIterations}, Scheme=${ss.solutionScheme}</div>
    </div>

    <h2>2. Danh sách Linh kiện cần dựng (${refProject.objects.length} đối tượng)</h2>
    <table>
      <thead><tr><th>#</th><th>Tên khối</th><th>Loại</th><th>Tọa độ gốc (X,Y,Z)</th><th>Kích thước (dx×dy×dz)</th><th>Thông số vật lý</th></tr></thead>
      <tbody>${objectsRows}</tbody>
    </table>

    <h2>3. Điểm đo Monitor Points (${refProject.monitorPoints.length})</h2>
    <div class="card">
      ${refProject.monitorPoints.map((m) => `<code>${escapeHtml(m.name)}</code> tại (${m.x}, ${m.y}, ${m.z}) mm [${m.variable ?? 'Temperature'}]`).join('<br/>') || 'Không có Monitor Point'}
    </div>

    <h2>4. Kịch bản Parametric Trials (${refProject.trials.length})</h2>
    <table>
      <thead><tr><th>#</th><th>Tên Trial</th><th>Mô tả</th><th>Thông số biến thiên</th></tr></thead>
      <tbody>${trialsRows}</tbody>
    </table>
  </div>
</body>
</html>`;

  const win = window.open(
    '',
    'icepak_lesson_script',
    'width=920,height=820,scrollbars=yes,resizable=yes',
  );
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  return true;
}

/**
 * Opens a comprehensive standalone window for Thermal / CFD / Meshing / FVM & FEM Theory
 * with rich SVG diagrams and detailed equations.
 */
export function openDetailedTheoryWindow(): boolean {
  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>Giáo trình Lý thuyết Mô phỏng Nhiệt, Chia lưới & FVM/FEM — ANSYS Icepak</title>
  <style>
    body { font-family: 'Segoe UI', system-ui, sans-serif; background: #0d121a; color: #e2e8f0; margin: 0; padding: 28px; line-height: 1.7; }
    .wrap { max-width: 1020px; margin: 0 auto; }
    .tag { display: inline-block; padding: 4px 12px; border-radius: 999px; background: #1e293b; border: 1px solid #a855f7; color: #e9d5ff; font-size: 12px; font-weight: 700; }
    h1 { color: #fbbf24; font-size: 25px; margin: 10px 0 6px; }
    h2 { color: #38bdf8; font-size: 18px; border-bottom: 1px solid #283548; padding-bottom: 6px; margin-top: 28px; }
    h3 { color: #34d399; font-size: 14.5px; margin-top: 16px; }
    .box { background: #161d29; border: 1px solid #2a364a; border-radius: 10px; padding: 16px 18px; margin-top: 12px; }
    .eq { background: #0a0e14; border-left: 3px solid #fbbf24; padding: 8px 12px; margin: 8px 0; font-family: 'Consolas', monospace; color: #fde68a; font-size: 13px; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
    th, td { border: 1px solid #2c384b; padding: 8px 10px; text-align: left; }
    th { background: #1d2738; color: #fbbf24; }
    svg { width: 100%; height: auto; background: #0b1017; border: 1px solid #293548; border-radius: 8px; margin: 10px 0; }
    ul { padding-left: 20px; }
    li { margin-bottom: 6px; }
  </style>
</head>
<body>
  <div class="wrap">
    <span class="tag">TÀI LIỆU LÝ THUYẾT CHUYÊN SÂU — ELECTRONICS COOLING CFD & THERMAL</span>
    <h1>Lý thuyết Mô hình hóa, Truyền nhiệt, Chia lưới & Phương pháp Số (FVM / FEM)</h1>
    <p style="color:#94a3b8">Tài liệu nền tảng áp dụng trong ANSYS Icepak, ANSYS Fluent và ANSYS Mechanical.</p>

    <h2>Chương 1: Cơ chế Truyền nhiệt & Mô hình hóa Thiết bị Điện tử</h2>
    <div class="box">
      <svg viewBox="0 0 680 170">
        <rect x="30" y="120" width="320" height="24" fill="#15803d" stroke="#22c55e" stroke-width="1.5"/>
        <text x="190" y="136" text-anchor="middle" fill="#dcfce7" font-size="11" font-weight="700">PCB FR-4 nhiều lớp đồng (k_xy ≈ 20 W/m·K, k_z ≈ 0.42 W/m·K)</text>
        <rect x="125" y="92" width="130" height="28" fill="#dc2626" stroke="#f87171" stroke-width="1.5"/>
        <text x="190" y="110" text-anchor="middle" fill="#fee2e2" font-size="11" font-weight="700">IC / Chip (Nguồn Q, W)</text>
        <path d="M100 92 L100 78 L280 78 L280 92 Z M108 78 L108 26 L120 26 L120 78 M145 78 L145 26 L157 26 L157 78 M184 78 L184 26 L196 26 L196 78 M223 78 L223 26 L235 26 L235 78 M260 78 L260 26 L272 26 L272 78" fill="#94a3b8" stroke="#cbd5e1"/>
        <path d="M25 52 L92 52" stroke="#38bdf8" stroke-width="2.5" marker-end="url(#a1)"/>
        <path d="M288 52 L365 52" stroke="#fb923c" stroke-width="2.5" marker-end="url(#a2)"/>
        <text x="58" y="42" text-anchor="middle" fill="#7dd3fc" font-size="10">Khí lạnh T_∞</text>
        <text x="330" y="42" text-anchor="middle" fill="#fdba74" font-size="10">Khí nóng đối lưu</text>

        <rect x="405" y="18" width="250" height="132" rx="8" fill="#141c28" stroke="#475569"/>
        <text x="530" y="38" text-anchor="middle" fill="#fbbf24" font-size="12" font-weight="700">Mô hình Nhiệt 2 Điện trở (2-Resistor)</text>
        <circle cx="530" cy="84" r="7" fill="#ef4444"/>
        <text x="546" y="88" fill="#fca5a5" font-size="11" font-weight="700">T_J (Junction)</text>
        <line x1="530" y1="77" x2="530" y2="48" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="585" y="64" fill="#93c5fd" font-size="10.5">θ_jc (lên vỏ / HS)</text>
        <line x1="530" y1="91" x2="530" y2="122" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="585" y="112" fill="#86efac" font-size="10.5">θ_jb (xuống PCB)</text>
        <text x="530" y="139" text-anchor="middle" fill="#e2e8f0" font-size="10.5">T_J = T_case + Q_top · θ_jc</text>
        <defs>
          <marker id="a1" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 Z" fill="#38bdf8"/></marker>
          <marker id="a2" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 Z" fill="#fb923c"/></marker>
        </defs>
      </svg>

      <h3>1.1. Dẫn nhiệt (Conduction — Định luật Fourier)</h3>
      <div class="eq">∂(ρ·c_p·T)/∂t = ∂/∂x(k_x · ∂T/∂x) + ∂/∂y(k_y · ∂T/∂y) + ∂/∂z(k_z · ∂T/∂z) + q_gen</div>
      <ul>
        <li><strong>PCB dị hướng nhiều lớp đồng (Cu-oz):</strong> Độ dẫn nhiệt theo mặt phẳng <code>k_xy = (∑ k_i·t_i) / ∑ t_i</code> (thường 15–35 W/m·K nhờ lớp đồng), còn xuyên lớp <code>k_z = (∑ t_i) / (∑ t_i / k_i)</code> (thường 0.35–0.5 W/m·K do nhựa FR-4 cách nhiệt).</li>
        <li><strong>Trung bình điều hòa (Harmonic Mean):</strong> Tại mặt tiếp xúc hai vật liệu A và B, Icepak dùng <code>k_face = 2·k_A·k_B / (k_A + k_B)</code> để đảm bảo liên tục thông lượng nhiệt.</li>
      </ul>

      <h3>1.2. Đối lưu (Convection) & Lực nổi Boussinesq</h3>
      <div class="eq">q_conv = h · A · (T_s - T_∞)   |   F_buoy = -ρ · β · (T - T_∞) · g   (β ≈ 1 / T_abs)</div>
      <ul>
        <li><strong>Đối lưu cưỡng bức (Forced):</strong> Quạt tạo dòng khí tốc độ cao; số Reynolds <code>Re = u·L/ν</code> quyết định chế độ chảy tầng hay chảy rối.</li>
        <li><strong>Đối lưu tự nhiên / hỗn hợp (Natural / Mixed):</strong> Khi bật trọng lực <code>g</code>, khí nóng nhẹ hơn nổi lên tạo vòng tuần hoàn tự nhiên (đặc trưng bởi số Rayleigh <code>Ra</code>).</li>
        <li><strong>Ảnh hưởng độ cao (Altitude):</strong> Ở độ cao lớn, khối lượng riêng không khí <code>ρ</code> giảm theo áp suất khí quyển ISA nên khả năng mang nhiệt <code>ṁ·c_p</code> giảm.</li>
      </ul>

      <h3>1.3. Bức xạ Nhiệt (Radiation) & Nhiệt Joule (Electro-Thermal)</h3>
      <div class="eq">q_rad = ε · σ · (T_s⁴ - T_surr⁴)   |   ∇·(σ(T)∇V) = 0,   q_Joule = σ(T) · |∇V|²</div>
      <ul>
        <li><strong>3 mô hình bức xạ trong Icepak:</strong> <code>S2S</code> (Surface-to-Surface View Factor), <code>DO</code> (Discrete Ordinates — giải phương trình truyền bức xạ theo góc rời rạc), và <code>RayTracing</code> (dò tia chính xác cao).</li>
      </ul>
    </div>

    <h2>Chương 2: Lý thuyết Chia lưới (Hexa-Cartesian Meshing)</h2>
    <div class="box">
      <svg viewBox="0 0 680 135">
        <g>
          <text x="110" y="18" text-anchor="middle" fill="#cbd5e1" font-size="11" font-weight="700">1. Conformal (1-to-1)</text>
          <rect x="25" y="26" width="170" height="86" fill="none" stroke="#475569"/>
          <path d="M55 26 V112 M85 26 V112 M115 26 V112 M145 26 V112 M175 26 V112 M25 48 H195 M25 70 H195 M25 92 H195" stroke="#334155"/>
          <rect x="85" y="48" width="60" height="44" fill="#ef4444" fill-opacity="0.35" stroke="#f87171"/>
          <text x="110" y="126" text-anchor="middle" fill="#94a3b8" font-size="9.5">Dải lưới mảnh lan ra toàn miền</text>
        </g>
        <g>
          <text x="340" y="18" text-anchor="middle" fill="#c084fc" font-size="11" font-weight="700">2. Non-Conformal / Zero Slack</text>
          <rect x="255" y="26" width="170" height="86" fill="none" stroke="#475569"/>
          <path d="M298 26 V112 M340 26 V112 M382 26 V112 M255 55 H425 M255 84 H425" stroke="#334155"/>
          <rect x="305" y="44" width="70" height="50" fill="#a855f7" fill-opacity="0.2" stroke="#c084fc" stroke-dasharray="4 3"/>
          <path d="M319 44 V94 M333 44 V94 M347 44 V94 M361 44 V94 M305 56 H375 M305 69 H375 M305 82 H375" stroke="#a855f7"/>
          <text x="340" y="126" text-anchor="middle" fill="#94a3b8" font-size="9.5">Mịn cục bộ, giảm >50% số ô</text>
        </g>
        <g>
          <text x="570" y="18" text-anchor="middle" fill="#38bdf8" font-size="11" font-weight="700">3. Multi-Level / Boundary Layer</text>
          <rect x="485" y="26" width="170" height="86" fill="none" stroke="#475569"/>
          <rect x="520" y="42" width="100" height="56" fill="none" stroke="#38bdf8"/>
          <rect x="535" y="51" width="70" height="38" fill="none" stroke="#38bdf8"/>
          <rect x="548" y="59" width="44" height="22" fill="#ef4444" fill-opacity="0.4" stroke="#f87171"/>
          <text x="570" y="126" text-anchor="middle" fill="#94a3b8" font-size="9.5">Lớp biên sát tường & Octree</text>
        </g>
      </svg>
      <ul>
        <li><strong>8 Chế độ lưới trong Web:</strong> <code>Uniform</code>, <code>Conformal</code>, <code>Non-Conformal</code>, <code>Multi-Level</code>, <code>Cut-Cell</code>, <code>Hex-Core</code> (mịn vùng wake sau quạt), <code>Boundary-Layer</code> (3 lớp biên O-Grid), và <code>Dual-Adaptive</code> (tự động mịn quanh nguồn nhiệt).</li>
        <li><strong>Zero Slack (Bài 22):</strong> Đặt khoảng đệm Slack = (0, 0, 0) mm giúp lưới Assembly không tràn sang linh kiện lân cận.</li>
        <li><strong>Chất lượng lưới:</strong> <code>Max Aspect Ratio</code> (tỉ lệ cạnh ô lưới không quá lớn), <code>Face Alignment</code> (≈ 1.0 với Hexa-Cartesian), và <code>Separation Warning</code> (khi khe hở &lt; 50% kích thước lưới min).</li>
      </ul>
    </div>

    <h2>Chương 3: Phương pháp Số — FVM (ANSYS Icepak) vs FEM (ANSYS Mechanical)</h2>
    <div class="box">
      <table>
        <thead>
          <tr><th>Tiêu chí</th><th>FVM — Thể tích hữu hạn (ANSYS Icepak / Fluent)</th><th>FEM — Phần tử hữu hạn (ANSYS Mechanical)</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Nguyên lý</strong></td><td>Tích phân bảo toàn thông lượng trên từng Control Volume: <code>∮(ρuφ - Γ∇φ)·dA = ∫S dV</code></td><td>Xấp xỉ hàm dạng nút <code>T = ∑ N_i T_i</code> và phương pháp biến phân Galerkin: <code>[K]{T} = {Q}</code></td></tr>
          <tr><td><strong>Bảo toàn</strong></td><td>Bảo toàn khối lượng, động lượng, năng lượng tuyệt đối ở từng ô lưới</td><td>Bảo toàn toàn cục theo dạng yếu (Weak Form)</td></tr>
          <tr><td><strong>Ứng dụng mạnh</strong></td><td>CFD dòng chảy khí/lỏng, đối lưu cưỡng bức & tự nhiên, quạt P–Q, bức xạ</td><td>Dẫn nhiệt rắn hình học phức tạp, ứng suất nhiệt & biến dạng cơ-nhiệt (BGA warpage)</td></tr>
        </tbody>
      </table>

      <h3>3.1. Thuật toán ghép Áp suất – Vận tốc (Navier–Stokes)</h3>
      <ul>
        <li><strong>SIMPLE:</strong> Giải dự đoán vận tốc <code>u*, v*, w*</code> từ phương trình động lượng, rồi giải phương trình Poisson hiệu chỉnh áp suất <code>p'</code> để triệt tiêu sai số liên tục <code>∇·u = 0</code>.</li>
        <li><strong>SIMPLEC:</strong> Dùng hệ số nhất quán <code>d_P = V / (a_P - ∑a_nb)</code> giúp áp suất hội tụ nhanh hơn SIMPLE.</li>
        <li><strong>PISO:</strong> Thực hiện 2 vòng hiệu chỉnh áp suất liên tiếp mỗi bước lặp — rất chính xác cho Transient và dòng xoáy.</li>
        <li><strong>Coupled:</strong> Ghép chặt Áp suất – Vận tốc – Nhiệt đồng thời với ổn định giả-quá-độ (Pseudo-Transient).</li>
      </ul>

      <h3>3.2. Các bộ giải Tuyến tính Nhiệt độ (Energy Linear Solvers)</h3>
      <ul>
        <li><strong>Gauss–Seidel SOR + 2-Level ACM:</strong> Kết hợp lặp tại chỗ và hiệu chỉnh bảo toàn thông lượng khối (Additive Correction Multigrid).</li>
        <li><strong>Red–Black SOR:</strong> Chia lưới kiểu bàn cờ chẵn/lẻ giúp khử nhiễu tần số cao đối xứng.</li>
        <li><strong>Line-by-Line TDMA (ADI):</strong> Giải trực tiếp từng hàng X, Y bằng thuật toán Thomas — hội tụ rất nhanh cho PCB dị hướng và vây mỏng.</li>
        <li><strong>BiCGSTAB / CGNR (PCG) / GMRES(4):</strong> Các bộ giải không gian Krylov tiền điều kiện Jacobi cho ma trận dẫn nhiệt–đối lưu lớn hoặc phi tuyến bức xạ/Joule.</li>
      </ul>
    </div>
  </div>
</body>
</html>`;

  const win = window.open(
    '',
    'icepak_detailed_theory',
    'width=1060,height=860,scrollbars=yes,resizable=yes',
  );
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  return true;
}
