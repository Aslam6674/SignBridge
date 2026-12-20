import torch.nn as nn


class Net(nn.Module):
    def __init__(self, n_classes):
        super().__init__()
        self.gru = nn.GRU(201, 128, num_layers=2, batch_first=True, dropout=0.3)
        self.drop = nn.Dropout(0.3)
        self.out = nn.Linear(128, n_classes)

    def forward(self, x):
        h, _ = self.gru(x)
        return self.out(self.drop(h.mean(dim=1)))