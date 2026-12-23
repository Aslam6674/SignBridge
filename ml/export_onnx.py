import json
import shutil
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch

from features import T, normalize
from model import Net

labels = json.load(open("data/labels.json"))
model = Net(len(labels))
model.load_state_dict(torch.load("data/model.pt", map_location="cpu"))
model.eval()

import sys
version = sys.argv[1] if len(sys.argv) > 1 else "isl_v1"
out = Path(f"../web/public/models/{version}")

out.mkdir(parents=True, exist_ok=True)
path = str(out / "model.onnx")

dummy = torch.zeros(1, T, 201)
kw = dict(input_names=["input"], output_names=["logits"], opset_version=17)
try:
    torch.onnx.export(model, dummy, path, dynamo=False, **kw)
except TypeError:  # older torch has no "dynamo" argument
    torch.onnx.export(model, dummy, path, **kw)
shutil.copy("data/labels.json", out / "labels.json")

# 1. Does ONNX agree with PyTorch?
sess = ort.InferenceSession(path)
x = np.random.default_rng(1).normal(size=(1, T, 201)).astype(np.float32)
with torch.no_grad():
    ref = model(torch.tensor(x)).numpy()
got = sess.run(None, {"input": x})[0]
print("PyTorch vs ONNX max difference:", float(np.abs(ref - got).max()))

# 2. Parity fixture: one real clip, its normalized form and its logits
rows = json.load(open("data/samples.json"))
for r in rows:
    norm = normalize(r["frames"])
    if norm is not None and r["sign_id"] in labels:
        logits = sess.run(None, {"input": norm[None].astype(np.float32)})[0][0]
        json.dump(
            {
                "frames": r["frames"],
                "normalized": norm.tolist(),
                "logits": logits.tolist(),
            },
            open(out / "parity.json", "w"),
        )
        print("parity fixture saved from a", r["sign_id"], "clip")
        break

print("model size (KB):", Path(path).stat().st_size // 1024)