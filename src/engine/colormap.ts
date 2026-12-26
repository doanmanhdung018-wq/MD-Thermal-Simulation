/**
 * ANSYS Rainbow / Jet colormap:
 * 0.0 -> Blue (#0000ff)
 * 0.25 -> Cyan (#00ffff)
 * 0.5 -> Green (#00ff00)
 * 0.75 -> Yellow (#ffff00)
 * 1.0 -> Red (#ff0000)
 */
export function sampleJetRgb(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  let r = 0;
  let g = 0;
  let b = 0;

  if (x < 0.25) {
    r = 0;
    g = x / 0.25;
    b = 1;
  } else if (x < 0.5) {
    r = 0;
    g = 1;
    b = 1 - (x - 0.25) / 0.25;
  } else if (x < 0.75) {
    r = (x - 0.5) / 0.25;
    g = 1;
    b = 0;
  } else {
    r = 1;
    g = 1 - (x - 0.75) / 0.25;
    b = 0;
  }

  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

export function sampleJetHex(t: number): string {
  const [r, g, b] = sampleJetRgb(t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}
