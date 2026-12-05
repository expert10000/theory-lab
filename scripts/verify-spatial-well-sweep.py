"""Independent SciPy tridiagonal propagation and eigenspace checks for finite-rate passage."""
import json
import sys

import numpy as np
from scipy.linalg import eigh_tridiagonal, expm, solve_banded

data = json.load(sys.stdin)
source, run = data["source"], data["run"]
x = np.asarray(run["grid"]["x"], dtype=float)
dx = run["grid"]["dx"]
stiffness = run["model"]["stiffness"]
start, end = run["model"]["startDetuning"], run["model"]["endDetuning"]
panel = source["barriers"][1]
zero = panel["samples"][len(panel["samples"]) // 2]
even = np.asarray(zero["states"][0]["amplitude"])
odd = np.asarray(zero["states"][1]["amplitude"])
left, right = (even + odd) / np.sqrt(2), (even - odd) / np.sqrt(2)
half = (x < 0).astype(float) + 0.5 * (x == 0)
if np.sum(half * left ** 2) < np.sum(half * right ** 2):
    left, right = right, left
initial = np.asarray(run["initialAmplitude"], dtype=float)
reduced = np.array([np.sum(left * initial) * dx, np.sum(right * initial) * dx], dtype=complex)
reduced /= np.linalg.norm(reduced)

for rate in (run["rates"][0], run["rates"][2]):
    duration = rate["duration"]
    substeps = 128
    dt = duration / (24 * substeps)
    hop = 1 / (2 * dx * dx)
    off = -hop * np.ones(len(x) - 3)
    psi = initial[1:-1].astype(complex)
    model = reduced.copy()
    for frame_index in range(25):
        if frame_index in (0, 6, 12, 18, 24):
            saved = rate["frames"][frame_index]
            full = np.r_[0, psi, 0]
            density = np.abs(full) ** 2
            left_probability = np.sum(half * density) * dx
            assert abs(left_probability - saved["leftProbability"]) < 0.005
            assert np.sum(np.abs(density - np.asarray(saved["density"]))) * dx < 0.02
            reconstructed = model[0] * left + model[1] * right
            model_left = np.sum(half * np.abs(reconstructed) ** 2) * dx
            assert abs(model_left - saved["modelLeftProbability"]) < 1e-5, (frame_index, model_left, saved["modelLeftProbability"])
            diagonal = 2 * hop + stiffness * (x[1:-1] ** 2 - 1.5 ** 2) ** 2 - saved["detuning"] * x[1:-1] / 3
            energies, vectors = eigh_tridiagonal(diagonal, off, select="i", select_range=(0, 1))
            saved_psi = np.asarray(saved["real"][1:-1]) + 1j * np.asarray(saved["imaginary"][1:-1])
            weights = np.abs(np.sqrt(dx) * (vectors.conj().T @ saved_psi)) ** 2
            assert abs(weights[0] - saved["instantaneousGroundWeight"]) < 2e-6, (frame_index, weights[0], saved["instantaneousGroundWeight"])
            assert abs(weights[1] - saved["instantaneousExcitedWeight"]) < 2e-6, (frame_index, weights[1], saved["instantaneousExcitedWeight"])
            expectation = np.vdot(psi, diagonal * psi - hop *
                (np.r_[0, psi[:-1]] + np.r_[psi[1:], 0])).real * dx
            assert abs(expectation - saved["energy"]) < 0.005
            assert abs(saved["energy"] - rate["frames"][0]["energy"] - saved["accumulatedWork"]) < 1e-8
        if frame_index == 24:
            break
        for sub in range(substeps):
            time = (frame_index * substeps + sub + .5) * dt
            delta = start + (end - start) * time / duration
            diagonal = 2 * hop + stiffness * (x[1:-1] ** 2 - 1.5 ** 2) ** 2 - delta * x[1:-1] / 3
            hpsi = diagonal * psi - hop * (np.r_[0, psi[:-1]] + np.r_[psi[1:], 0])
            rhs = psi - .5j * dt * hpsi
            ab = np.zeros((3, len(psi)), dtype=complex)
            ab[0, 1:] = -.5j * dt * hop
            ab[1] = 1 + .5j * dt * diagonal
            ab[2, :-1] = -.5j * dt * hop
            psi = solve_banded((1, 1), ab, rhs, check_finite=False)
            fraction = (delta - start) / (end - start)
            first, last = panel["samples"][0]["model"], panel["samples"][-1]["model"]
            el = first["leftEnergy"] + fraction * (last["leftEnergy"] - first["leftEnergy"])
            er = first["rightEnergy"] + fraction * (last["rightEnergy"] - first["rightEnergy"])
            tunnel = first["tunnel"] + fraction * (last["tunnel"] - first["tunnel"])
            model = expm(-1j * dt * np.array([[el, tunnel], [tunnel, er]])) @ model
print("PASS: SciPy finer-step spatial and 2x2 sweeps match saved densities, low-pair weights, and work")
