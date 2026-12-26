# ANSYS Icepak Web — Workspace Agent Rules

## 1. Tutorial-Driven Self-Upgrade Protocol (Mandatory)
Whenever running any tutorial from the ANSYS Icepak 14.0 manual (`BENCHMARK_STATE.json`), you MUST:
1. **Extract exact specs & reference figures** (geometry, materials, fan P–Q curves, grilles, boundary conditions, ambient medium, meshing mode, convergence criteria, and colorbar Min/Max °C) from the PDF.
2. **Identify missing CAE capabilities** in the web app (solver equations, object properties, meshing modes/assemblies, post-processing views, or UI controls).
3. **Upgrade the web app with real, general-purpose physics and UI tools** — **NEVER** hardcode, fudge, or force-fit numbers just to make a specific tutorial match.
4. **Verify & Deploy:** Run `npm test` (including `tutorialsBenchmark.test.ts`), ensure `npm run build` passes with 0 errors, update `BENCHMARK_STATE.json`, and deploy to Netlify (`ansys-icepak-web`, siteId `192f2eae-e01c-47dc-a2e5-ec32eacc2a9a`).

## 2. UI Architecture Rule
- **Top horizontal bar (`RibbonBar.tsx`)**: Show ONLY the major workflow stages (`1. Mô hình hóa`, `2. Môi trường & Cabinet`, `3. Chia lưới`, `4. Giải & Hội tụ`, `Parametric / Trials`, `5. Quan sát kết quả`, `6. Tải về`) and compact project I/O actions.
- **Left sidebar (`LeftStageSidebar.tsx`)**: Show all sub-features, detailed inputs, Assemblies, Mesh quality stats, Environment parameters, Convergence criteria, Post-processing controls, and Download cards for the currently active stage.
- **Modeling**: Always preserve custom 3D color selection (`customColor`) and custom material naming (`customMaterialName`) for components.

## 3. Checkpoint & Toolchain Notes
- Check `DEVELOPMENT_STATE.json` and `BENCHMARK_STATE.json` at the start of every session; continue from the recorded state without resetting existing work.
- Portable Node.js v22 LTS is located at `$env:LOCALAPPDATA\Programs\nodejs`; prepend it to `$env:Path` before running `npm` / `npx` commands in PowerShell.
