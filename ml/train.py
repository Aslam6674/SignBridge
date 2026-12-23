import json

import matplotlib
import numpy as np
import torch
import torch.nn as nn
from sklearn.metrics import classification_report, confusion_matrix
from model import Net

matplotlib.use("Agg")
import matplotlib.pyplot as plt

torch.manual_seed(0)
np.random.seed(0)

d = np.load("data/dataset.npz")
X, y, split = d["X"], d["y"], d["split"]
labels = json.load(open("data/labels.json"))


def part(name):
    m = split == name
    return torch.tensor(X[m]), torch.tensor(y[m], dtype=torch.long)


Xtr, ytr = part("train")
Xva, yva = part("val")
Xte, yte = part("test")
print(f"train {len(Xtr)}  val {len(Xva)}  test {len(Xte)}  classes {len(labels)}")


def augment(x):
    """Small random rotation, scale, shift and noise. Missing points stay 0."""
    b, t, _ = x.shape
    p = x.view(b, t, 67, 3).clone()
    mask = (p.abs().sum(-1, keepdim=True) > 0).float()
    ang = (torch.rand(b, 1, 1) * 2 - 1) * 0.17          # about +-10 degrees
    c, s = torch.cos(ang), torch.sin(ang)
    px, py = p[..., 0].clone(), p[..., 1].clone()
    p[..., 0] = c * px - s * py
    p[..., 1] = s * px + c * py
    p = p * (0.9 + 0.2 * torch.rand(b, 1, 1, 1))
    p = p + (torch.rand(b, 1, 1, 3) - 0.5) * 0.2
    p = p + torch.randn_like(p) * 0.01
    return (p * mask).view(b, t, 201)

def time_warp(x):
    """Random speed (0.7x to 1.3x) and shift (up to 10 frames), edges held."""
    b, t, _ = x.shape
    out = torch.empty_like(x)
    for i in range(b):
        if torch.rand(1).item() < 0.3:      # keep 30% of clips unchanged
            out[i] = x[i]
            continue
        speed = 0.7 + 0.6 * torch.rand(1).item()
        shift = int(torch.randint(-10, 11, (1,)).item())
        idx = (torch.arange(t, dtype=torch.float32) * speed + shift).round().long().clamp(0, t - 1)
        out[i] = x[i, idx]
    return out

model = Net(len(labels))
opt = torch.optim.AdamW(model.parameters(), lr=1e-3, weight_decay=1e-2)
loss_fn = nn.CrossEntropyLoss(label_smoothing=0.05)


def accuracy(xs, ys):
    if len(xs) == 0:
        return float("nan")
    model.eval()
    with torch.no_grad():
        return (model(xs).argmax(1) == ys).float().mean().item()


best, best_state = -1.0, None
for epoch in range(1, 81):
    model.train()
    perm = torch.randperm(len(Xtr))
    for i in range(0, len(Xtr), 32):
        idx = perm[i:i + 32]
        opt.zero_grad()
        loss = loss_fn(model(augment(time_warp(Xtr[idx]))), ytr[idx])
        loss.backward()
        opt.step()
    va = accuracy(Xva, yva)
    score = va if len(Xva) else accuracy(Xtr, ytr)
    if score > best:
        best = score
        best_state = {k: v.clone() for k, v in model.state_dict().items()}
    if epoch % 10 == 0:
        print(f"epoch {epoch:3d}  train {accuracy(Xtr, ytr):.3f}  val {va:.3f}")

model.load_state_dict(best_state)
print(f"\nBest val accuracy {best:.3f}   TEST accuracy {accuracy(Xte, yte):.3f}")

if len(Xte):
    torch.manual_seed(123)
    warped = time_warp(Xte)
    print(f"TEST accuracy on shifted/speed-changed clips: {accuracy(warped, yte):.3f}")

if len(Xte):
    model.eval()
    with torch.no_grad():
        pred = model(Xte).argmax(1).numpy()
    ids = list(range(len(labels)))
    print(classification_report(yte.numpy(), pred, labels=ids, target_names=labels, zero_division=0))
    cm = confusion_matrix(yte.numpy(), pred, labels=ids)
    fig, ax = plt.subplots(figsize=(max(6, len(labels)), max(5, len(labels) * 0.8)))
    ax.imshow(cm, cmap="Blues")
    ax.set_xticks(ids)
    ax.set_xticklabels(labels, rotation=90)
    ax.set_yticks(ids)
    ax.set_yticklabels(labels)
    ax.set_xlabel("Predicted")
    ax.set_ylabel("Actual")
    for i in ids:
        for j in ids:
            if cm[i, j]:
                ax.text(j, i, cm[i, j], ha="center", va="center")
    fig.tight_layout()
    fig.savefig("data/confusion.png")
    print("saved data/confusion.png")

torch.save(model.state_dict(), "data/model.pt")
print("saved data/model.pt")