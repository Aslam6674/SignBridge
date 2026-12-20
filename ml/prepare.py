import collections
import json
from pathlib import Path

import numpy as np
from features import T, POINTS, normalize

MIN_PER_CLASS = 2

rng = np.random.default_rng(42)
rows = json.load(open("data/samples.json"))

counts = collections.Counter(r["sign_id"] for r in rows)
labels = sorted(s for s, c in counts.items() if c >= MIN_PER_CLASS)
print("classes kept:", labels)
print("skipped (too few clips):", {s: c for s, c in counts.items() if c < MIN_PER_CLASS})
if not labels:
    raise SystemExit("No class has enough clips yet. Record more at /collect, then export again.")




X, y, g, skipped = [], [], [], 0
for r in rows:
    if r["sign_id"] not in labels:
        continue
    f = normalize(r["frames"])
    if f is None:
        skipped += 1
        continue
    X.append(f)
    y.append(labels.index(r["sign_id"]))
    # the same code (P1) may be used by different accounts, so combine both
    g.append(f"{r['contributor'][:8]}-{r['performer']}")

X, y, g = np.stack(X), np.array(y), np.array(g)
print(f"{len(X)} usable clips, {skipped} dropped (shoulders not visible)")

groups = sorted(set(g))
print("performers:", {k: int((g == k).sum()) for k in groups})

split = np.array(["train"] * len(X), dtype=object)
if len(groups) >= 3:
    shuffled = list(groups)
    rng.shuffle(shuffled)
    n_test = max(1, round(len(shuffled) * 0.2))
    n_val = max(1, round(len(shuffled) * 0.2))
    test_g = set(shuffled[:n_test])
    val_g = set(shuffled[n_test:n_test + n_val])
    for i, who in enumerate(g):
        split[i] = "test" if who in test_g else "val" if who in val_g else "train"
    print("SPLIT BY PERSON. Test performers:", sorted(test_g), "Val:", sorted(val_g))
else:
    print("WARNING: fewer than 3 performers. Using a random split, so the accuracy")
    print("will be inflated and will NOT predict how it works for other people.")
    for c in range(len(labels)):
        ids = np.where(y == c)[0]
        rng.shuffle(ids)
        n = len(ids)
        split[ids[: max(1, int(n * 0.15))]] = "test"
        split[ids[max(1, int(n * 0.15)): max(1, int(n * 0.15)) + max(1, int(n * 0.15))]] = "val"

for s in ("train", "val", "test"):
    print(s, int((split == s).sum()))

Path("data").mkdir(exist_ok=True)
np.savez_compressed("data/dataset.npz", X=X, y=y, split=split.astype(str))
json.dump(labels, open("data/labels.json", "w"))
print("saved data/dataset.npz and data/labels.json")