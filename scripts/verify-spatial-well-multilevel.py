"""Independent SciPy eigensystem and matrix-exponential check of fixed-basis paths."""
import json
import sys

import numpy as np
from scipy.linalg import eigh_tridiagonal, expm

data = json.load(sys.stdin)
source, run = data["map"], data["run"]
x = np.asarray(source["grid"]["x"], dtype=float)
dx = source["grid"]["dx"]
stiffness = source["model"]["stiffness"]
start, end = source["model"]["startDetuning"], source["model"]["endDetuning"]
basis = np.asarray(run["basis"]["amplitudes"], dtype=float)
energies = np.asarray(run["basis"]["energies"], dtype=float)
half = (x < 0).astype(float) + .5 * (x == 0)
hop = 1 / (2 * dx * dx)
diagonal = 2 * hop + stiffness * (x[1:-1] ** 2 - 1.5 ** 2) ** 2
independent, vectors = eigh_tridiagonal(diagonal, -hop * np.ones(len(x) - 3),
                                         select="i", select_range=(0, 5))
assert np.max(np.abs(independent - energies)) < 1e-8
assert np.max(np.abs(np.abs(basis[:, 1:-1] @ vectors * np.sqrt(dx)) - np.eye(6))) < 1e-5
assert np.max(np.abs(basis @ basis.T * dx - np.eye(6))) < 1e-6
x_matrix = basis @ np.diag(x) @ basis.T * dx
left_matrix = basis @ np.diag(half) @ basis.T * dx
end_diagonal = diagonal - end * x[1:-1] / 3
_, endpoint = eigh_tridiagonal(end_diagonal, -hop * np.ones(len(x) - 3),
                               select="i", select_range=(0, 1))
endpoint_overlap = endpoint.T @ basis[:, 1:-1].T * np.sqrt(dx)
initial = np.asarray(source["initialAmplitude"])


def point(index, passage, hold):
    if index <= 8:
        return index * passage / 8, start + (end - start) * index / 8
    if index <= 12:
        return passage + (index - 8) * hold / 4, end
    return (passage + hold + (index - 12) * passage / 8,
            end + (start - end) * (index - 12) / 8)


def wrap(value):
    return np.angle(np.exp(1j * value))


for rate_index, row in enumerate(source["rows"]):
    saved_row = run["rows"][rate_index]
    assert saved_row["factor"] == row["factor"]
    for hold_index in (0, 4, 8):
        cell = row["cells"][hold_index]
        for size in (2, 4, 6):
            projected = basis[:size] @ initial * dx
            state = projected.astype(complex) / np.linalg.norm(projected)
            saved_path = saved_row["path"]["models"][str(size)] if hold_index == 4 else None
            phase_start = None
            for frame_index in range(21):
                left = np.real(np.vdot(state, left_matrix[:size, :size] @ state))
                if saved_path:
                    frame = saved_path["frames"][frame_index]
                    assert abs(left - frame["leftProbability"]) < .02, (rate_index, size, frame_index)
                    assert np.max(np.abs(np.abs(state) ** 2 - frame["fixedLevelWeights"])) < .03
                    if frame_index in (8, 12):
                        components = endpoint_overlap[:, :size] @ state
                        phase = np.angle(components[1]) - np.angle(components[0])
                        if frame_index == 8:
                            phase_start = phase
                        else:
                            assert abs(wrap(phase - phase_start - saved_path["phaseAdvance"])) < .03
                if frame_index == 20:
                    assert abs(left - saved_row["points"][hold_index]["finalLeftProbability"][str(size)]) < .02
                    break
                t0, d0 = point(frame_index, row["passageDuration"], cell["holdDuration"])
                t1, d1 = point(frame_index + 1, row["passageDuration"], cell["holdDuration"])
                substeps = 2 * row["substepsPerInterval"]
                dt = (t1 - t0) / substeps
                for sub in range(substeps):
                    delta = d0 + (d1 - d0) * (sub + .5) / substeps
                    h = np.diag(energies[:size]) - delta * x_matrix[:size, :size] / 3
                    if dt:
                        state = expm(-1j * dt * h) @ state

print("PASS: SciPy eigenvectors and exact matrix exponentials reproduce selected 2/4/6-level paths")
