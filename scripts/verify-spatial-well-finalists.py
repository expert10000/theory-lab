"""Independent SciPy check of the source-linked Chapter 51 held-out finalists."""
import json
import sys

import numpy as np
from scipy.linalg import eigh_tridiagonal, solve_banded

data = json.load(sys.stdin)
result, study, shaped, atlas, barrier = (data[key] for key in
    ("result", "map", "shaped", "atlas", "barrier"))
assert result["source"]["atlasRunId"] == atlas["runId"]
assert result["source"]["mapRunId"] == study["runId"]
assert result["source"]["barrierRunId"] == barrier["runId"]
assert len(data["resultSha256"]) == 64
start0, end0 = study["model"]["startDetuning"], study["model"]["endDetuning"]
nominal = np.asarray(barrier["barriers"][1]["samples"][0]["states"][0]["amplitude"])


def modes(x, delta, stiffness):
    dx = x[1] - x[0]
    hop = 1 / (2 * dx * dx)
    diagonal = 2 * hop + stiffness * (x[1:-1] ** 2 - 1.5 ** 2) ** 2 - delta * x[1:-1] / 3
    _, vectors = eigh_tridiagonal(diagonal, np.full(len(diagonal) - 1, -hop),
                                   select="i", select_range=(0, 1))
    vectors /= np.sqrt(dx)
    for level in range(2):
        if vectors[int(.35 * len(diagonal)), level] < 0:
            vectors[:, level] *= -1
    return vectors


def ease(shape, progress):
    if shape == "cosine":
        return (1 - np.cos(np.pi * progress)) / 2
    if shape == "smoothstep":
        return progress * progress * (3 - 2 * progress)
    return progress


def schedule(index, control, forward, reverse, start, end):
    passage, return_passage = forward["passageDuration"], reverse["passageDuration"]
    hold = control["holdDuration"]
    excursion = control["family"] == "hold-detuning"
    hold_delta = control["holdDetuning"] + (start - start0)
    connector = passage / 4 if excursion and hold_delta != end else 0
    shape = control["shape"]
    if excursion:
        if index <= 8:
            return index * passage / 8, start + (end - start) * ease(shape, index / 8)
        if index <= 10:
            return passage + (index - 8) * connector / 2, end + (hold_delta - end) * (index - 8) / 2
        if index <= 14:
            return passage + connector + (index - 10) * hold / 4, hold_delta
        if index <= 16:
            return passage + connector + hold + (index - 14) * connector / 2, hold_delta + (end - hold_delta) * (index - 14) / 2
        return passage + 2 * connector + hold + (index - 16) * return_passage / 8, end + (start - end) * ease(shape, (index - 16) / 8)
    if index <= 8:
        return index * passage / 8, start + (end - start) * ease(shape, index / 8)
    if index <= 12:
        return passage + (index - 8) * hold / 4, end
    return passage + hold + (index - 12) * return_passage / 8, end + (start - end) * ease(shape, (index - 12) / 8)


def propagate(x, initial, control, forward, reverse, start, end, stiffness, steps):
    dx = x[1] - x[0]
    hop = 1 / (2 * dx * dx)
    psi = np.asarray(initial[1:-1], dtype=complex).copy()
    count = 25 if control["family"] == "hold-detuning" else 21
    states = []
    for frame in range(count):
        states.append(np.r_[0, psi, 0].copy())
        if frame + 1 == count:
            break
        before_t, before_d = schedule(frame, control, forward, reverse, start, end)
        after_t, after_d = schedule(frame + 1, control, forward, reverse, start, end)
        dt = (after_t - before_t) / steps
        for sub in range(steps):
            if dt == 0:
                continue
            linear = control["shape"] == "linear" or (count == 25 and 8 <= frame < 16)
            if linear:
                delta = before_d + (after_d - before_d) * (sub + .5) / steps
            else:
                _, d0 = schedule(frame + sub / steps, control, forward, reverse, start, end)
                _, d1 = schedule(frame + (sub + 1) / steps, control, forward, reverse, start, end)
                delta = (d0 + d1) / 2
            diagonal = 2 * hop + stiffness * (x[1:-1] ** 2 - 1.5 ** 2) ** 2 - delta * x[1:-1] / 3
            hpsi = diagonal * psi - hop * (np.r_[0, psi[:-1]] + np.r_[psi[1:], 0])
            rhs = psi - .5j * dt * hpsi
            ab = np.zeros((3, len(psi)), dtype=complex)
            ab[0, 1:] = -.5j * dt * hop
            ab[1] = 1 + .5j * dt * diagonal
            ab[2, :-1] = -.5j * dt * hop
            psi = solve_banded((1, 1), ab, rhs, check_finite=False)
    return states


x = np.asarray(study["grid"]["x"])
dx = study["grid"]["dx"]
half = (x < 0).astype(float) + .5 * (x == 0)
max_f, max_left, max_density, max_phase, max_refinement = (0.,) * 5
checks = 0
for evaluation in result["evaluations"]:
    control = atlas["candidates"][evaluation["atlasIndex"]]
    forward = shaped["rows"][control["shapeIndex"]]["rates"][control["rateIndex"]]
    reverse = shaped["rows"][control["shapeIndex"]]["rates"][control["returnRateIndex"]]
    steps = max(forward["substepsPerInterval"], reverse["substepsPerInterval"])
    for ci, cell in enumerate(evaluation["cells"]):
        stiffness = .3 + cell["barrierOffset"]
        start, end = start0 + cell["detuningOffset"], end0 + cell["detuningOffset"]
        pair = modes(x, start, stiffness)
        target = np.r_[0, pair[:, 0], 0]
        for convention, initial in (("fixed", nominal), ("reprepared", target)):
            states = propagate(x, initial, control, forward, reverse, start, end, stiffness, steps)
            for state in states:
                assert abs(np.sum(np.abs(state) ** 2) * dx - 1) < 1e-8
            final = states[-1]
            reference = nominal if convention == "fixed" else target
            fidelity = abs(np.vdot(reference, final) * dx) ** 2
            left = np.sum(half * np.abs(final) ** 2) * dx
            saved = cell[convention]
            max_f = max(max_f, abs(fidelity - saved["fidelity"]))
            max_left = max(max_left, abs(left - saved["leftProbability"]))
            checks += 1
            if convention == "reprepared" and ci == evaluation["representativeCellIndex"]:
                for state, frame in zip(states, evaluation["frames"], strict=True):
                    max_density = max(max_density, np.sum(np.abs(np.abs(state) ** 2 - frame["density"])) * dx)
                    overlap = np.vdot(target, state) * dx
                    if frame["overlapPhase"] is not None:
                        phase_delta = np.angle(np.exp(1j * (np.angle(overlap) - frame["overlapPhase"])))
                        max_phase = max(max_phase, abs(phase_delta))
                finer = propagate(x, target, control, forward, reverse, start, end, stiffness, 2 * steps)[-1]
                fine_f = abs(np.vdot(target, finer) * dx) ** 2
                max_refinement = max(max_refinement, abs(fidelity - fine_f))
                for half_width, count in ((5, 481), (5.5, 529)):
                    xx = np.linspace(-half_width, half_width, count)
                    dxx = xx[1] - xx[0]
                    mode = modes(xx, start, stiffness)[:, 0]
                    initial_fine = np.r_[0, mode, 0]
                    endpoint = propagate(xx, initial_fine, control, forward, reverse, start, end,
                                         stiffness, steps)[-1]
                    refined_f = abs(np.vdot(initial_fine, endpoint) * dxx) ** 2
                    max_refinement = max(max_refinement, abs(fidelity - refined_f))

assert max_f < .01, ("fidelity", max_f)
assert max_left < .01, ("left", max_left)
assert max_density < .035, ("density", max_density)
assert max_phase < .05, ("phase", max_phase)
assert max_refinement < .03, ("grid/box/timestep", max_refinement)
print(f"PASS: SciPy replays {checks} finalist paths; max dF={max_f:.4g}, dP(L)={max_left:.4g}, density L1={max_density:.4g}, phase={max_phase:.4g}, refinement={max_refinement:.4g}; verified source {data['resultSha256'][:16]}...")
