export const T = 30;
export const POINTS = 67;
export const FRAME_SIZE = POINTS * 3; // 201
const L_SH = 42 + 11;
const R_SH = 42 + 12;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Same as NumPy's round(): halves go to the nearest even number
function roundHalfEven(x: number): number {
  const f = Math.floor(x);
  const d = x - f;
  if (d < 0.5) return f;
  if (d > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

const present = (f: number[], p: number) =>
  f[p * 3] !== 0 || f[p * 3 + 1] !== 0 || f[p * 3 + 2] !== 0;

/** Raw frames (n x 201) -> model input (30 x 201), or null if shoulders are not visible. */
export function normalize(frames: number[][]): Float32Array | null {
  const n = frames.length;
  if (n < 2) return null;

  const ok = frames.filter((f) => present(f, L_SH) && present(f, R_SH));
  if (ok.length < n * 0.5) return null;

  const center = [0, 1, 2].map((k) =>
    median(ok.map((f) => (f[L_SH * 3 + k] + f[R_SH * 3 + k]) / 2))
  );
  const scale = median(
    ok.map((f) =>
      Math.hypot(
        f[L_SH * 3] - f[R_SH * 3],
        f[L_SH * 3 + 1] - f[R_SH * 3 + 1]
      )
    )
  );
  if (scale < 1e-3) return null;

  const out = new Float32Array(T * FRAME_SIZE);
  for (let i = 0; i < T; i++) {
    const f = frames[roundHalfEven((i * (n - 1)) / (T - 1))];
    for (let p = 0; p < POINTS; p++) {
      if (!present(f, p)) continue;
      for (let k = 0; k < 3; k++) {
        out[i * FRAME_SIZE + p * 3 + k] = (f[p * 3 + k] - center[k]) / scale;
      }
    }
  }
  return out;
}