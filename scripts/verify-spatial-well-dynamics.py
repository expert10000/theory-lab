"""Independent exact spectral propagation of selected saved finite-grid quenches."""
import json
import sys

import numpy as np
from scipy.linalg import eigh_tridiagonal

runs = json.load(sys.stdin)
for run in runs:
    x = np.asarray(run["grid"]["x"], dtype=float)
    dx = run["grid"]["dx"]
    hop = 1 / (2 * dx * dx)
    diagonal = 2 * hop + np.asarray(run["postQuenchPotential"][1:-1])
    energies, vectors = eigh_tridiagonal(diagonal, np.full(len(diagonal) - 1, -hop))
    initial = np.asarray(run["initialAmplitude"][1:-1])
    coefficients = np.sqrt(dx) * (vectors.T @ initial)
    assert abs(np.sum(np.abs(coefficients) ** 2) - 1) < 1e-10
    for frame_index in (0, 12, 24, 36, 48):
        row = run["frames"][frame_index]
        wave = np.r_[0, vectors @ (coefficients * np.exp(-1j * energies * row["time"])) / np.sqrt(dx), 0]
        exact_density = np.abs(wave) ** 2
        left = np.sum(exact_density[x < 0]) * dx + np.sum(exact_density[x == 0]) * dx / 2
        assert abs(left - row["leftProbability"]) < 0.01
        assert np.sum(np.abs(exact_density - np.asarray(row["density"]))) * dx < 0.05
        assert abs(np.sum(exact_density) * dx - 1) < 1e-10
print("PASS: SciPy spectral evolution matches saved resonance and detuned density frames")
