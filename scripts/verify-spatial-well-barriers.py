"""Independent SciPy acceptance for every recorded barrier and detuning."""
import json
import sys

import numpy as np
from scipy.linalg import eigh_tridiagonal

study = json.load(sys.stdin)
x = np.asarray(study["grid"]["x"], dtype=float)
dx = study["grid"]["dx"]


def spectrum(nodes, detuning, stiffness):
    step = nodes[1] - nodes[0]
    hop = 1 / (2 * step * step)
    potential = stiffness * (nodes[1:-1] ** 2 - 1.5**2) ** 2 - detuning * nodes[1:-1] / 3
    diagonal = 2 * hop + potential
    return eigh_tridiagonal(diagonal, np.full(len(diagonal) - 1, -hop),
                            select="i", select_range=(0, 2), check_finite=True)


for panel in study["barriers"]:
    stiffness = panel["stiffness"]
    for sample in panel["samples"]:
        delta = sample["detuning"]
        energies, vectors = spectrum(x, delta, stiffness)
        assert np.max(np.abs(energies - np.asarray([
            sample["states"][0]["energy"], sample["states"][1]["energy"], sample["thirdEnergy"]]))) < 1e-9
        assert abs(energies[2] - energies[1] - sample["thirdLevelSeparation"]) < 1e-9
        for level in (0, 1):
            wave = np.r_[0, vectors[:, level] / np.sqrt(dx), 0]
            saved = np.asarray(sample["states"][level]["amplitude"])
            assert np.max(np.abs(np.abs(wave) - np.abs(saved))) < 1e-7
            left = np.sum(wave[x < 0] ** 2) * dx + np.sum(wave[x == 0] ** 2) * dx / 2
            assert abs(left - sample["states"][level]["leftProbability"]) < 1e-8
        for label, nodes in (("gridEnergyDifference", np.linspace(-5, 5, 481)),
                             ("boxEnergyDifference", np.linspace(-6, 6, 289))):
            refined = spectrum(nodes, delta, stiffness)[0]
            assert abs(np.max(np.abs(energies[:2] - refined[:2])) - sample["convergence"][label]) < 1e-8

print("PASS: SciPy reproduces all 4 x 9 barrier spectra, eigenvectors, half-line probabilities, and grid/box checks")
