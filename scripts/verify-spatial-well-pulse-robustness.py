"""Independent SciPy propagation of all nine saved pulse-offset cells."""
import json
import sys

import numpy as np
from scipy.linalg import eigh_tridiagonal, solve_banded

data = json.load(sys.stdin)
barrier, study, shaped, pulse, result = (data[key] for key in
    ("barrier", "map", "shaped", "pulse", "robustness"))
x = np.asarray(study["grid"]["x"], dtype=float)
dx = study["grid"]["dx"]
hop = 1 / (2 * dx * dx)
off = np.full(len(x) - 3, -hop)
half = (x < 0).astype(float) + .5 * (x == 0)
winner = pulse["winner"]
rate = shaped["rows"][winner["shapeIndex"]]["rates"][winner["rateIndex"]]
passage = rate["passageDuration"]
hold = rate["points"][winner["holdIndex"]]["holdDuration"]
substeps = 2 * rate["substepsPerInterval"]
nominal = np.asarray(barrier["barriers"][1]["samples"][0]["states"][0]["amplitude"], dtype=float)


def ease(s):
    if winner["shape"] == "cosine":
        return (1 - np.cos(np.pi * s)) / 2
    if winner["shape"] == "smoothstep":
        return s * s * (3 - 2 * s)
    return s


def detuning(sample, start, end):
    if sample <= 8:
        return start + (end - start) * ease(sample / 8)
    if sample <= 12:
        return end
    return end + (start - end) * ease((sample - 12) / 8)


def frame_time(index):
    if index <= 8:
        return index * passage / 8
    if index <= 12:
        return passage + (index - 8) * hold / 4
    return passage + hold + (index - 12) * passage / 8


def eigensystem(delta, stiffness):
    diagonal = 2 * hop + stiffness * (x[1:-1] ** 2 - 1.5 ** 2) ** 2 - delta * x[1:-1] / 3
    _, vectors = eigh_tridiagonal(diagonal, off, select="i", select_range=(0, 1))
    return vectors


def advance(psi, start, end, stiffness, frame):
    dt = (frame_time(frame + 1) - frame_time(frame)) / substeps
    for sub in range(substeps):
        if dt == 0:
            continue
        before = detuning(frame + sub / substeps, start, end)
        after = detuning(frame + (sub + 1) / substeps, start, end)
        delta = (before + after) / 2
        diagonal = 2 * hop + stiffness * (x[1:-1] ** 2 - 1.5 ** 2) ** 2 - delta * x[1:-1] / 3
        hpsi = diagonal * psi - hop * (np.r_[0, psi[:-1]] + np.r_[psi[1:], 0])
        rhs = psi - .5j * dt * hpsi
        ab = np.zeros((3, len(psi)), dtype=complex)
        ab[0, 1:] = -.5j * dt * hop
        ab[1] = 1 + .5j * dt * diagonal
        ab[2, :-1] = -.5j * dt * hop
        psi = solve_banded((1, 1), ab, rhs, check_finite=False)
    return psi


max_left_error = 0.0
max_density_l1 = 0.0
max_leakage_error = 0.0
for cell in result["cells"]:
    start = study["model"]["startDetuning"] + cell["detuningOffset"]
    end = study["model"]["endDetuning"] + cell["detuningOffset"]
    stiffness = cell["stiffness"]
    modes = eigensystem(start, stiffness)
    for convention, initial in (("nominal", nominal), ("reprepared", np.r_[0, modes[:, 0] / np.sqrt(dx), 0])):
        psi = np.asarray(initial[1:-1], dtype=complex)
        for index in range(21):
            density = np.abs(np.r_[0, psi, 0]) ** 2
            left = np.sum(half * density) * dx
            expected = (cell["nominalPreparedTrack"][index] if convention == "nominal"
                        else cell["frames"][index]["leftProbability"])
            max_left_error = max(max_left_error, abs(left - expected))
            assert abs(np.sum(density) * dx - 1) < 1e-8, (convention, index, "norm")
            if convention == "reprepared":
                saved_density = np.asarray(cell["frames"][index]["density"])
                max_density_l1 = max(max_density_l1, np.sum(np.abs(density - saved_density)) * dx)
            if index < 20:
                psi = advance(psi, start, end, stiffness, index)
        coefficients = np.sqrt(dx) * (modes.T @ psi)
        leakage = max(0, 1 - np.sum(np.abs(coefficients) ** 2))
        expected_leakage = (cell["nominalPreparedOutsideLowPair"] if convention == "nominal"
                            else cell["repreparedOutsideLowPair"])
        max_leakage_error = max(max_leakage_error, abs(leakage - expected_leakage))

assert max_left_error < .01, max_left_error
assert max_density_l1 < .035, max_density_l1
assert max_leakage_error < .01, max_leakage_error
assert abs(result["cells"][4]["repreparedLeftProbability"] - pulse["winner"]["leftProbability"]) < 1e-9
print(f"PASS: SciPy replays 9 pulse offsets x 2 preparations; max dP(L)={max_left_error:.4g}, density L1={max_density_l1:.4g}, leakage difference={max_leakage_error:.4g}")
