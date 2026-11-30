"""Bounded Lindblad continuation of one verified finite-chain quench frame."""
from datetime import datetime, timezone
import platform
from time import perf_counter
from uuid import uuid4

from quantum_worker import __version__
from quantum_worker.contracts import validate
from quantum_worker.engines.bose_chain import basis_states, hamiltonian
from quantum_worker.engines.native_engine import libraries


def sector_basis(sites):
    return [row for particles in range(3) for row in basis_states(sites, particles)]


def operators(np, basis, ratio):
    size, sites = len(basis), len(basis[0])
    lookup = {row: k for k, row in enumerate(basis)}
    h = np.zeros((size, size), dtype=float)
    offset = 0
    for particles in range(3):
        block_basis = basis_states(sites, particles)
        block = hamiltonian(np, block_basis, ratio)
        width = len(block_basis)
        h[offset:offset + width, offset:offset + width] = block
        offset += width
    losses = []
    for site in range(sites):
        collapse = np.zeros((size, size), dtype=float)
        for k, row in enumerate(basis):
            if row[site]:
                target = list(row)
                target[site] -= 1
                collapse[lookup[tuple(target)], k] = np.sqrt(row[site])
        losses.append(collapse)
    return h, losses


def observables(np, basis, patterns, rho):
    sites = len(basis[0])
    lookup = {row: k for k, row in enumerate(basis)}
    diagonal = np.real(np.diag(rho))
    occupation = [float(sum(diagonal[k] * row[i] for k, row in enumerate(basis)))
                  for i in range(sites)]
    sector = [float(sum(diagonal[k] for k, row in enumerate(basis) if sum(row) == n))
              for n in range(3)]
    parity_lookup = {pattern: k for k, pattern in enumerate(patterns)}
    parity = [0.0] * len(patterns)
    for k, row in enumerate(basis):
        parity[parity_lookup[tuple(n % 2 for n in row)]] += float(diagonal[k])
    coherence_re, coherence_im, connected = [], [], []
    for site in range(sites - 1):
        re, im, pair = 0.0, 0.0, 0.0
        for k, row in enumerate(basis):
            pair += diagonal[k] * row[site] * row[site + 1]
            if row[site + 1]:
                next_row = list(row)
                next_row[site] += 1
                next_row[site + 1] -= 1
                value = rho[k, lookup[tuple(next_row)]] * np.sqrt((row[site] + 1) * row[site + 1])
                re += float(np.real(value))
                im += float(np.imag(value))
        coherence_re.append(re)
        coherence_im.append(im)
        connected.append(float(pair - occupation[site] * occupation[site + 1]))
    return occupation, coherence_re, coherence_im, connected, sector, parity


def solve(job):
    validate("quantum-bose-chain-open-job", job)
    started = perf_counter()
    np, scipy, _ = libraries()
    from scipy.integrate import solve_ivp
    p = job["model"]["parameters"]
    basis = sector_basis(p["sites"])
    size = len(basis)
    fixed = basis_states(p["sites"], 2)
    initial = np.asarray(job["initial"]["amplitudesRe"], dtype=float) + 1j * np.asarray(job["initial"]["amplitudesIm"], dtype=float)
    if initial.size != len(fixed) or abs(np.vdot(initial, initial).real - 1) > 1e-8:
        raise ValueError("Invalid open-chain source state")
    psi = np.zeros(size, dtype=complex)
    psi[size - len(fixed):] = initial
    rho0 = np.outer(psi, np.conj(psi))
    h, losses = operators(np, basis, p["interactionRatio"])
    rate, channel = p["rate"], p["channel"]
    numbers = np.asarray(basis, dtype=float)
    dephasing = sum((numbers[:, i, None] - numbers[None, :, i]) ** 2 for i in range(p["sites"]))
    total_number = numbers.sum(axis=1)

    def derivative(_time, flat):
        rho = flat.reshape(size, size)
        action = -1j * (h @ rho - rho @ h)
        if channel == "dephasing":
            action -= rate * .5 * dephasing * rho
        else:
            action -= rate * .5 * (total_number[:, None] + total_number[None, :]) * rho
            for collapse in losses:
                action += rate * (collapse @ rho @ collapse.T)
        return action.reshape(-1)

    times = np.linspace(0, job["grid"]["duration"], 21)
    solution = solve_ivp(derivative, (0, job["grid"]["duration"]), rho0.reshape(-1),
                         t_eval=times, method="DOP853", rtol=2e-10, atol=2e-12,
                         max_step=.05)
    if not solution.success or solution.y.shape[1] != 21:
        raise ValueError("Open-chain integration failed")
    patterns = sorted({tuple(n % 2 for n in row) for row in basis})
    triangle = np.triu_indices(size)
    rows = []
    max_trace, max_hermiticity, min_eigenvalue = 0.0, 0.0, 1.0
    for index, time in enumerate(times):
        rho = solution.y[:, index].reshape(size, size)
        trace = float(np.real(np.trace(rho)))
        hermiticity = float(np.max(abs(rho - rho.conj().T)))
        eigenvalue = float(np.linalg.eigvalsh((rho + rho.conj().T) / 2)[0])
        max_trace = max(max_trace, abs(trace - 1))
        max_hermiticity = max(max_hermiticity, hermiticity)
        min_eigenvalue = min(min_eigenvalue, eigenvalue)
        if abs(trace - 1) > 1e-7 or hermiticity > 1e-7 or eigenvalue < -1e-7:
            raise ValueError("Open-chain density matrix lost physicality")
        values = observables(np, basis, patterns, rho)
        occupation, coherence_re, coherence_im, connected, sector, parity = values
        expected_number = 2 * (np.exp(-rate * time) if channel == "loss" else 1)
        if abs(sum(n * sector[n] for n in range(3)) - expected_number) > 2e-6:
            raise ValueError("Open-chain particle-number law failed")
        rows.append({"index": index, "time": float(time),
                     "densityRe": np.real(rho[triangle]).tolist(),
                     "densityIm": np.imag(rho[triangle]).tolist(),
                     "occupation": occupation, "coherenceRe": coherence_re,
                     "coherenceIm": coherence_im, "connectedDensity": connected,
                     "sectorWeights": sector, "parityProbabilities": parity,
                     "trace": trace, "purity": float(np.real(np.trace(rho @ rho)))})
    result = {"schema": "quantum-bose-chain-open-result/v1", "jobId": job["jobId"],
              "runId": "run-" + uuid4().hex, "status": "completed",
              "source": job["source"], "model": job["model"], "grid": job["grid"],
              "basis": {"occupations": [list(row) for row in basis],
                        "ordering": "particle number ascending, then lexicographic occupations ascending"},
              "parityPatterns": [list(row) for row in patterns], "rows": rows,
              "diagnostics": {"maximumTraceError": max_trace,
                              "maximumHermiticityError": max_hermiticity,
                              "minimumEigenvalue": min_eigenvalue},
              "provenance": {"pythonVersion": platform.python_version(),
                             "workerVersion": __version__,
                             "computedAt": datetime.now(timezone.utc).isoformat(),
                             "durationMs": (perf_counter() - started) * 1000}}
    validate("quantum-bose-chain-open-result", result)
    return result
