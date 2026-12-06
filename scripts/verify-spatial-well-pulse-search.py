"""Independent SciPy finer-step check of the selected shaped pulse."""
import json
import sys

import numpy as np
from scipy.linalg import expm, solve_banded

data = json.load(sys.stdin)
barrier, run, shaped, pulse = (data[key] for key in ("barrier", "map", "shaped", "pulse"))
winner = pulse["winner"]
panel = barrier["barriers"][1]
x = np.asarray(run["grid"]["x"], dtype=float)
dx = run["grid"]["dx"]
hop = 1 / (2 * dx * dx)
start, end = run["model"]["startDetuning"], run["model"]["endDetuning"]
stiffness = panel["stiffness"]
shape = winner["shape"]
rate = shaped["rows"][winner["shapeIndex"]]["rates"][winner["rateIndex"]]
hold = rate["points"][winner["holdIndex"]]["holdDuration"]
passage = rate["passageDuration"]
substeps = 2 * rate["substepsPerInterval"]
frames = pulse["verification"]["frames"]
half = (x < 0).astype(float) + .5 * (x == 0)
initial = np.asarray(panel["samples"][0]["states"][0]["amplitude"])
psi = initial[1:-1].astype(complex)

zero = panel["samples"][len(panel["samples"]) // 2]
even = np.asarray(zero["states"][0]["amplitude"])
odd = np.asarray(zero["states"][1]["amplitude"])
left, right = (even + odd) / np.sqrt(2), (even - odd) / np.sqrt(2)
if np.sum(half * left ** 2) < np.sum(half * right ** 2):
    left, right = right, left
model = np.array([np.sum(left * initial) * dx, np.sum(right * initial) * dx], dtype=complex)
model /= np.linalg.norm(model)
first_model = panel["samples"][0]["model"]
last_model = panel["samples"][-1]["model"]


def ease(s):
    if shape == "cosine":
        return (1 - np.cos(np.pi * s)) / 2
    if shape == "smoothstep":
        return s * s * (3 - 2 * s)
    return s


def schedule(sample):
    if sample <= 8:
        return sample * passage / 8, start + (end - start) * ease(sample / 8)
    if sample <= 12:
        return passage + (sample - 8) * hold / 4, end
    k = sample - 12
    return passage + hold + k * passage / 8, end + (start - end) * ease(k / 8)


source_scores = []
for source_shape in shaped["rows"]:
    for source_rate in source_shape["rates"]:
        for point in source_rate["points"]:
            source_scores.append(point["fullGridLeftProbability"] - .25 * point["finalOutsideLowPair"])
assert len(source_scores) == 81
assert abs(max(source_scores) - winner["score"]) < 1e-12

for frame_index, saved in enumerate(frames):
    full = np.r_[0, psi, 0]
    density = np.abs(full) ** 2
    assert np.sum(np.abs(density - np.asarray(saved["density"]))) * dx < .035, frame_index
    left_probability = np.sum(half * density) * dx
    assert abs(left_probability - saved["leftProbability"]) < .01
    reconstructed = model[0] * left + model[1] * right
    model_left = np.sum(half * np.abs(reconstructed) ** 2) * dx
    assert abs(model_left - saved["twoStateLeftProbability"]) < .0003
    assert abs(np.sum(density) * dx - 1) < 1e-8
    if frame_index == 20:
        assert abs(left_probability - winner["leftProbability"]) < .01
        break
    t0, _ = schedule(frame_index)
    t1, _ = schedule(frame_index + 1)
    dt = (t1 - t0) / substeps
    for sub in range(substeps):
        if dt == 0:
            continue
        d0 = schedule(frame_index + sub / substeps)[1]
        d1 = schedule(frame_index + (sub + 1) / substeps)[1]
        delta = (d0 + d1) / 2
        diagonal = 2 * hop + stiffness * (x[1:-1] ** 2 - 1.5 ** 2) ** 2 - delta * x[1:-1] / 3
        hpsi = diagonal * psi - hop * (np.r_[0, psi[:-1]] + np.r_[psi[1:], 0])
        rhs = psi - .5j * dt * hpsi
        ab = np.zeros((3, len(psi)), dtype=complex)
        ab[0, 1:] = -.5j * dt * hop
        ab[1] = 1 + .5j * dt * diagonal
        ab[2, :-1] = -.5j * dt * hop
        psi = solve_banded((1, 1), ab, rhs, check_finite=False)
        fraction = (delta - start) / (end - start)
        el = first_model["leftEnergy"] + fraction * (last_model["leftEnergy"] - first_model["leftEnergy"])
        er = first_model["rightEnergy"] + fraction * (last_model["rightEnergy"] - first_model["rightEnergy"])
        model = expm(-1j * dt * np.array([[el, last_model["tunnel"]],
                                          [last_model["tunnel"], er]])) @ model

print(f"PASS: SciPy finer-step winner ({shape}, rate factor {winner['factor']}, hold index {winner['holdIndex']}) reproduces density and two-state curve")
