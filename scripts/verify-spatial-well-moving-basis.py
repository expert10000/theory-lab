"""Independent SciPy tridiagonal modes and matrix exponentials for the moving low pair."""
import json
import sys

import numpy as np
from scipy.linalg import eigh_tridiagonal, expm

data = json.load(sys.stdin)
source, saved = data["map"], data["moving"]
x = np.asarray(source["grid"]["x"], dtype=float)
dx = source["grid"]["dx"]
stiffness = source["model"]["stiffness"]
start, end = source["model"]["startDetuning"], source["model"]["endDetuning"]
interior = x[1:-1]
hop = 1 / (2 * dx * dx)
off = -hop * np.ones(len(interior) - 1)
half = (interior < 0).astype(float) + .5 * (interior == 0)


def basis(detuning, previous=None):
    diagonal = 2 * hop + stiffness * (interior ** 2 - 1.5 ** 2) ** 2 - detuning * interior / 3
    energies, vectors = eigh_tridiagonal(diagonal, off, select="i", select_range=(0, 1))
    if previous is not None:
        for level in range(2):
            if np.dot(previous[1][:, level], vectors[:, level]) < 0:
                vectors[:, level] *= -1
    coupling = np.dot(vectors[:, 0] * interior, vectors[:, 1])
    return energies, vectors, coupling


def left(state, modes):
    return np.sum(half * np.abs(modes @ state) ** 2)


def angle(state):
    return np.angle(state[1]) - np.angle(state[0])


def wrap(value):
    return np.angle(np.exp(1j * value))


for rate_index, row in enumerate(source["rows"]):
    n = 8 * row["substepsPerInterval"]
    previous = basis(start)
    nodes, mids = [previous], []
    for step in range(n):
        previous = basis(start + (end - start) * (step + .5) / n, previous)
        mids.append(previous)
        if (step + 1) % row["substepsPerInterval"] == 0:
            previous = basis(start + (end - start) * (step + 1) / n, previous)
            nodes.append(previous)
    velocity = (end - start) / row["passageDuration"]
    dt = row["passageDuration"] / n
    forward, backward = [], []
    for mode in mids:
        energies, _, x01 = mode
        connection = -velocity * x01 / (3 * (energies[1] - energies[0]))
        h = np.array([[energies[0], -1j * connection],
                      [1j * connection, energies[1]]])
        forward.append(expm(-1j * dt * h))
    for mode in reversed(mids):
        energies, _, x01 = mode
        connection = velocity * x01 / (3 * (energies[1] - energies[0]))
        h = np.array([[energies[0], -1j * connection],
                      [1j * connection, energies[1]]])
        backward.append(expm(-1j * dt * h))
    for hold_index, cell in enumerate(row["cells"]):
        path = saved["rows"][rate_index]["path"] if hold_index == 4 else None
        state = np.array([1 + 0j, 0 + 0j])
        frame_index = 0

        def check(mode):
            if path is None:
                return
            frame = path["frames"][frame_index]
            population = np.abs(state) ** 2
            density = np.abs(mode[1] @ state) ** 2 / dx
            assert abs(left(state, mode[1]) - frame["leftProbability"]) < 2e-6
            assert np.max(np.abs(population - [frame["groundWeight"], frame["excitedWeight"]])) < 2e-6
            assert np.sum(np.abs(density - np.asarray(frame["movingDensity"])[1:-1])) * dx < 2e-5
            for level, name in enumerate(("groundModeDensity", "excitedModeDensity")):
                independent = np.abs(mode[1][:, level]) ** 2 / dx
                assert np.sum(np.abs(independent - np.asarray(frame[name])[1:-1])) * dx < 2e-5

        check(nodes[0])
        for interval in range(8):
            for sub in range(row["substepsPerInterval"]):
                state = forward[interval * row["substepsPerInterval"] + sub] @ state
            frame_index += 1
            check(nodes[interval + 1])
        phase_start = angle(state)
        for _ in range(4):
            state *= np.exp(-1j * nodes[8][0] * cell["holdDuration"] / 4)
            frame_index += 1
            check(nodes[8])
        phase_advance = wrap(angle(state) - phase_start)
        for interval in range(8):
            for sub in range(row["substepsPerInterval"]):
                state = backward[interval * row["substepsPerInterval"] + sub] @ state
            frame_index += 1
            check(nodes[7 - interval])
        point = saved["rows"][rate_index]["points"][hold_index]
        assert abs(left(state, nodes[0][1]) - point["movingLeftProbability"]) < 2e-6
        assert abs(wrap(phase_advance - point["movingPhaseAdvance"])) < 2e-6
        assert abs(np.linalg.norm(state) - 1) < 1e-10

print("PASS: SciPy moving eigenbasis, connection, 27 returns, phases, and three density paths")
