"""Independent SciPy check of the saved 1D finite-difference eigensystem."""
import json
import sys

import numpy as np
from scipy.linalg import eigh_tridiagonal

data = json.load(sys.stdin)
x = np.asarray(data["grid"]["x"], dtype=float)
dx = float(data["grid"]["dx"])
hopping = 1.0 / (2.0 * dx * dx)
grid_drift = 0.0
box_drift = 0.0
refined_x = np.linspace(-5.0, 5.0, 481)
box_x = np.linspace(-6.0, 6.0, 289)


def low_energies(nodes, delta):
    step = nodes[1] - nodes[0]
    hop = 1.0 / (2.0 * step * step)
    diagonal = 2.0 * hop + 0.3 * (nodes[1:-1] ** 2 - 1.5**2) ** 2 - delta * nodes[1:-1] / 3.0
    return eigh_tridiagonal(diagonal, np.full(len(diagonal) - 1, -hop),
                            select="i", select_range=(0, 1), eigvals_only=True)


for sample in data["samples"]:
    potential = 0.3 * (x * x - 1.5**2) ** 2 - sample["detuning"] * x / 3.0
    diagonal = 2.0 * hopping + potential[1:-1]
    energies, vectors = eigh_tridiagonal(
        diagonal, np.full(len(diagonal) - 1, -hopping),
        select="i", select_range=(0, 2), check_finite=True,
    )
    assert np.max(np.abs(energies - np.asarray([
        sample["states"][0]["energy"], sample["states"][1]["energy"], sample["thirdEnergy"]
    ]))) < 1e-9
    grid_drift = max(grid_drift, np.max(np.abs(energies[:2] - low_energies(refined_x, sample["detuning"]))))
    box_drift = max(box_drift, np.max(np.abs(energies[:2] - low_energies(box_x, sample["detuning"]))))
    for level in (0, 1):
        expected = np.r_[0.0, vectors[:, level] / np.sqrt(dx), 0.0]
        stored = np.asarray(sample["states"][level]["amplitude"])
        assert np.max(np.abs(np.abs(expected) - np.abs(stored))) < 1e-7
        left = np.sum(expected[x < 0] ** 2) * dx + np.sum(expected[x == 0] ** 2) * dx / 2
        assert abs(left - sample["states"][level]["leftProbability"]) < 1e-8
assert abs(grid_drift - data["reference"]["maxGridEnergyDifference"]) < 1e-8
assert abs(box_drift - data["reference"]["maxBoxEnergyDifference"]) < 1e-8
print("PASS: SciPy independently reproduces saved energies, eigenvectors, left probabilities, and grid/box convergence")
