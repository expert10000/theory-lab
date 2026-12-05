"""Independent SciPy propagation of fast, middle, and slow rate–hold cells."""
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
hop = 1 / (2 * dx * dx)
off = -hop * np.ones(len(x) - 3)
half = (x < 0).astype(float) + .5 * (x == 0)
panel = source["barriers"][1]
zero = panel["samples"][len(panel["samples"]) // 2]
even = np.asarray(zero["states"][0]["amplitude"])
odd = np.asarray(zero["states"][1]["amplitude"])
left, right = (even + odd) / np.sqrt(2), (even - odd) / np.sqrt(2)
if np.sum(half * left ** 2) < np.sum(half * right ** 2):
    left, right = right, left
initial = np.asarray(run["initialAmplitude"])
reduced = np.array([np.sum(left * initial) * dx, np.sum(right * initial) * dx], dtype=complex)
reduced /= np.linalg.norm(reduced)
first, last = panel["samples"][0]["model"], panel["samples"][-1]["model"]
endpoint_diagonal = 2 * hop + stiffness * (x[1:-1] ** 2 - 1.5 ** 2) ** 2 - end * x[1:-1] / 3
_, endpoint_vectors = eigh_tridiagonal(endpoint_diagonal, off, select="i", select_range=(0, 1))
model_endpoint = np.array([[last["leftEnergy"], last["tunnel"]],
                           [last["tunnel"], last["rightEnergy"]]])
_, model_vectors = np.linalg.eigh(model_endpoint)


def point(index, passage, hold):
    if index <= 8:
        return index * passage / 8, start + (end - start) * index / 8
    if index <= 12:
        return passage + (index - 8) * hold / 4, end
    return passage + hold + (index - 12) * passage / 8, end + (start - end) * (index - 12) / 8


def wrap(angle):
    return np.angle(np.exp(1j * angle))


for row in run["rows"]:
    spatial = np.array([cell["finalLeftProbability"] for cell in row["cells"]])
    projected = np.array([cell["finalModelLeftProbability"] for cell in row["cells"]])
    assert abs((spatial.max() - spatial.min()) / (spatial.max() + spatial.min()) - row["fringeVisibility"]) < 1e-12
    assert abs((projected.max() - projected.min()) / (projected.max() + projected.min()) - row["modelFringeVisibility"]) < 1e-12

for rate_index, hold_index in ((0, 0), (1, 4), (2, 8)):
    row = run["rows"][rate_index]
    cell = row["cells"][hold_index]
    passage, hold = row["passageDuration"], cell["holdDuration"]
    psi = initial[1:-1].astype(complex)
    model = reduced.copy()
    phase_start = model_phase_start = None
    peak_outside = 0
    for frame_index in range(21):
        saved = cell["frames"][frame_index]
        full = np.r_[0, psi, 0]
        density = np.abs(full) ** 2
        assert np.sum(np.abs(density - np.asarray(saved["density"]))) * dx < .035, (rate_index, hold_index, frame_index)
        assert abs(np.sum(half * density) * dx - saved["leftProbability"]) < .01
        reconstructed = model[0] * left + model[1] * right
        model_left = np.sum(half * np.abs(reconstructed) ** 2) * dx
        assert abs(model_left - saved["modelLeftProbability"]) < .0002
        assert abs(saved["energy"] - cell["frames"][0]["energy"] - saved["accumulatedWork"]) < 1e-8
        instant_diagonal = 2 * hop + stiffness * (x[1:-1] ** 2 - 1.5 ** 2) ** 2 - saved["detuning"] * x[1:-1] / 3
        _, instant_vectors = eigh_tridiagonal(instant_diagonal, off, select="i", select_range=(0, 1))
        instant_weights = np.abs(np.sqrt(dx) * (instant_vectors.conj().T @ psi)) ** 2
        outside = max(0, 1 - np.sum(instant_weights))
        peak_outside = max(peak_outside, outside)
        assert abs(outside - saved["outsideInstantaneousTwoLevels"]) < .03
        if frame_index in (8, 12):
            coefficients = np.sqrt(dx) * (endpoint_vectors.conj().T @ psi)
            phase = np.angle(coefficients[1]) - np.angle(coefficients[0])
            model_coefficients = model_vectors.conj().T @ model
            model_phase = np.angle(model_coefficients[1]) - np.angle(model_coefficients[0])
            if frame_index == 8:
                phase_start, model_phase_start = phase, model_phase
            else:
                assert abs(wrap(phase - phase_start - cell["spatialRelativePhaseAdvance"])) < .03
                assert abs(wrap(model_phase - model_phase_start - cell["modelRelativePhaseAdvance"])) < .005
        if frame_index == 20:
            assert abs(np.sum(half * density) * dx - cell["finalLeftProbability"]) < .01
            low = 0
            for state in panel["samples"][0]["states"][:2]:
                amplitude = np.asarray(state["amplitude"])[1:-1]
                low += abs(np.vdot(amplitude, psi) * dx) ** 2
            assert abs(1 - low - cell["finalOutsideTwoLevels"]) < .02
            assert abs(peak_outside - cell["maxOutsideInstantaneousTwoLevels"]) < .03
            break
        t0, d0 = point(frame_index, passage, hold)
        t1, d1 = point(frame_index + 1, passage, hold)
        substeps = 2 * row["substepsPerInterval"]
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

print("PASS: SciPy finer-step fast, middle and slow rate–hold cells reproduce densities, phases and leakage")
