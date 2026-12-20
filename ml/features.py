import numpy as np

T = 30
POINTS = 67
L_SH, R_SH = 42 + 11, 42 + 12


def normalize(frames):
    """Center on the shoulders, scale by shoulder width. Missing points stay 0."""
    a = np.asarray(frames, dtype=np.float32).reshape(len(frames), POINTS, 3)
    present = np.abs(a).sum(axis=2) > 0
    ok = present[:, L_SH] & present[:, R_SH]
    if ok.sum() < len(a) * 0.5:
        return None
    ls, rs = a[ok, L_SH], a[ok, R_SH]
    center = np.median((ls + rs) / 2, axis=0)
    scale = float(np.median(np.linalg.norm((ls - rs)[:, :2], axis=1)))
    if scale < 1e-3:
        return None
    out = (a - center) / scale
    out[~present] = 0
    idx = np.linspace(0, len(a) - 1, T).round().astype(int)
    return out[idx].reshape(T, POINTS * 3)