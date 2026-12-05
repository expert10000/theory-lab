"""Independent SciPy banded propagation and endpoint phase check for round trips."""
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
passage = run["model"]["passageDuration"]
half = (x < 0).astype(float) + 0.5 * (x == 0)
hop = 1 / (2 * dx * dx)
off = -hop * np.ones(len(x) - 3)
panel = source["barriers"][1]
zero = panel["samples"][len(panel["samples"]) // 2]
even = np.asarray(zero["states"][0]["amplitude"])
odd = np.asarray(zero["states"][1]["amplitude"])
left, right = (even + odd) / np.sqrt(2), (even - odd) / np.sqrt(2)
if np.sum(half * left ** 2) < np.sum(half * right ** 2):
    left, right = right, left
initial = np.asarray(run["initialAmplitude"], dtype=float)
reduced = np.array([np.sum(left * initial) * dx, np.sum(right * initial) * dx], dtype=complex)
reduced /= np.linalg.norm(reduced)
first, last = panel["samples"][0]["model"], panel["samples"][-1]["model"]


def point(index, hold):
    if index <= 8:
        return index * passage / 8, start + (end - start) * index / 8
    if index <= 12:
        return passage + (index - 8) * hold / 4, end
    return passage + hold + (index - 12) * passage / 8, end + (start - end) * (index - 12) / 8


def wrap(angle):
    return np.angle(np.exp(1j * angle))


for hold_index in (0, 4, 8):
    saved_hold = run["holds"][hold_index]
    hold = saved_hold["holdDuration"]
    psi = initial[1:-1].astype(complex)
    model = reduced.copy()
    phase_start = None
    model_phase_start = None
    for frame_index in range(21):
        saved = saved_hold["frames"][frame_index]
        full = np.r_[0, psi, 0]
        density = np.abs(full) ** 2
        saved_density = np.asarray(saved["density"])
        assert np.sum(np.abs(density - saved_density)) * dx < .025, (hold_index, frame_index)
        assert abs(np.sum(half * density) * dx - saved["leftProbability"]) < .008
        reconstructed = model[0] * left + model[1] * right
        model_left = np.sum(half * np.abs(reconstructed) ** 2) * dx
        assert abs(model_left - saved["modelLeftProbability"]) < 1e-4, (hold_index, frame_index, model_left, saved["modelLeftProbability"])
        if frame_index in (8, 12):
            diagonal = 2 * hop + stiffness * (x[1:-1] ** 2 - 1.5 ** 2) ** 2 - end * x[1:-1] / 3
            _, vectors = eigh_tridiagonal(diagonal, off, select="i", select_range=(0, 1))
            saved_psi = np.asarray(saved["real"][1:-1]) + 1j * np.asarray(saved["imaginary"][1:-1])
            coefficients = np.sqrt(dx) * (vectors.conj().T @ saved_psi)
            phase = np.angle(coefficients[1]) - np.angle(coefficients[0])
            if frame_index == 8:
                phase_start = phase
            else:
                assert abs(wrap(phase - phase_start - saved_hold["spatialRelativePhaseAdvance"])) < .002
                assert abs(wrap(saved_hold["spatialRelativePhaseAdvance"] + run["model"]["endpointGap"] * hold)) < .01
            endpoint_model = np.array([[last["leftEnergy"], last["tunnel"]],
                                       [last["tunnel"], last["rightEnergy"]]])
            _, model_vectors = np.linalg.eigh(endpoint_model)
            model_coefficients = model_vectors.conj().T @ model
            model_phase = np.angle(model_coefficients[1]) - np.angle(model_coefficients[0])
            if frame_index == 8:
                model_phase_start = model_phase
            else:
                assert abs(wrap(model_phase - model_phase_start - saved_hold["modelRelativePhaseAdvance"])) < .001
                assert abs(wrap(saved_hold["modelRelativePhaseAdvance"] + run["model"]["modelEndpointGap"] * hold)) < .001
        if frame_index == 20:
            assert abs(saved_hold["finalLeftProbability"] - saved["leftProbability"]) < 1e-12
            assert abs(saved["energy"] - saved_hold["frames"][0]["energy"] - saved["accumulatedWork"]) < 1e-8
            break
        t0, d0 = point(frame_index, hold)
        t1, d1 = point(frame_index + 1, hold)
        substeps = 128
        dt = (t1 - t0) / substeps
        for sub in range(substeps):
            if dt == 0:
                continue
            delta = d0 + (d1 - d0) * (sub + .5) / substeps
            diagonal = 2 * hop + stiffness * (x[1:-1] ** 2 - 1.5 ** 2) ** 2 - delta * x[1:-1] / 3
            hpsi = diagonal * psi - hop * (np.r_[0, psi[:-1]] + np.r_[psi[1:], 0])
            rhs = psi - .5j * dt * hpsi
            ab = np.zeros((3, len(psi)), dtype=complex)
            ab[0, 1:] = -.5j * dt * hop
            ab[1] = 1 + .5j * dt * diagonal
            ab[2, :-1] = -.5j * dt * hop
            psi = solve_banded((1, 1), ab, rhs, check_finite=False)
            fraction = (delta - start) / (end - start)
            el = first["leftEnergy"] + fraction * (last["leftEnergy"] - first["leftEnergy"])
            er = first["rightEnergy"] + fraction * (last["rightEnergy"] - first["rightEnergy"])
            model = expm(-1j * dt * np.array([[el, last["tunnel"]],
                                              [last["tunnel"], er]])) @ model

print("PASS: SciPy finer-step round trips reproduce densities, two-state transfer, and hold phase")
