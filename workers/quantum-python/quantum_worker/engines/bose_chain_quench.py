"""Sudden U/J quench from a hash-bound fixed-N chain ground eigenvector."""
from datetime import datetime, timezone
import platform
from time import perf_counter
from uuid import uuid4

from quantum_worker import __version__
from quantum_worker.contracts import validate
from quantum_worker.engines.native_engine import libraries
from quantum_worker.engines.bose_chain import basis_states, hamiltonian


def observables(np, basis, state):
    sites = len(basis[0])
    lookup = {row: index for index, row in enumerate(basis)}
    probability = abs(state) ** 2
    occupation = [float(sum(probability[k] * row[i] for k, row in enumerate(basis)))
                  for i in range(sites)]
    coherence_re, coherence_im, connected = [], [], []
    for i in range(sites - 1):
        j = i + 1
        value = sum(np.conj(state[lookup[tuple(row[:i] + (row[i] + 1, row[j] - 1) + row[j + 1:])]])
                    * state[k] * np.sqrt((row[i] + 1) * row[j])
                    for k, row in enumerate(basis) if row[j])
        coherence_re.append(float(np.real(value)))
        coherence_im.append(float(np.imag(value)))
        pair = sum(probability[k] * row[i] * row[j] for k, row in enumerate(basis))
        connected.append(float(pair - occupation[i] * occupation[j]))
    return occupation, coherence_re, coherence_im, connected


def solve(job):
    validate("quantum-bose-chain-quench-job", job)
    started = perf_counter()
    np, scipy, _ = libraries()
    p = job["model"]["parameters"]
    basis = basis_states(p["sites"], 2)
    initial = np.asarray(job["initial"]["amplitudes"], dtype=np.float64)
    if initial.size != len(basis) or abs(np.linalg.norm(initial) - 1) > 1e-8:
        raise ValueError("Invalid quench initial state")
    hi = hamiltonian(np, basis, p["initialRatio"])
    initial_energies = np.linalg.eigvalsh(hi)
    gap = float(initial_energies[1] - initial_energies[0])
    if gap <= 1e-8 * max(1, abs(initial_energies[0])):
        raise ValueError("Initial ground state is unresolved")
    if (abs(initial_energies[0] - job["initial"]["groundEnergyJ"]) > 1e-7 or
            abs(gap - job["initial"]["gapJ"]) > 1e-7 or
            np.linalg.norm(hi @ initial - initial_energies[0] * initial) > 1e-7):
        raise ValueError("Initial state disagrees with saved source")
    hf = hamiltonian(np, basis, p["targetRatio"])
    energies, vectors = np.linalg.eigh(hf)
    coefficients = vectors.T @ initial
    rows = []
    for index, time in enumerate(np.linspace(0, job["grid"]["duration"], job["grid"]["samples"])):
        state = vectors @ (np.exp(-1j * energies * time) * coefficients)
        occupation, coherence_re, coherence_im, connected = observables(np, basis, state)
        rows.append({"index": index, "time": float(time),
                     "amplitudesRe": np.real(state).tolist(), "amplitudesIm": np.imag(state).tolist(),
                     "occupation": occupation, "coherenceRe": coherence_re,
                     "coherenceIm": coherence_im, "connectedDensity": connected,
                     "norm": float(np.vdot(state, state).real),
                     "energyJ": float(np.vdot(state, hf @ state).real)})
    norm_drift = max(abs(row["norm"] - 1) for row in rows)
    energy_drift = max(abs(row["energyJ"] - rows[0]["energyJ"]) for row in rows)
    if norm_drift > 1e-8 or energy_drift > 1e-8:
        raise ValueError("Quench conservation check failed")
    result = {
        "schema": "quantum-bose-chain-quench-result/v1", "jobId": job["jobId"],
        "runId": "run-" + uuid4().hex, "status": "completed",
        "source": job["source"], "model": job["model"], "grid": job["grid"],
        "basis": {"occupations": [list(row) for row in basis],
                  "ordering": "lexicographic occupations ascending"},
        "rows": rows,
        "diagnostics": {"postQuenchEnergyJ": rows[0]["energyJ"],
                        "maximumNormDrift": norm_drift, "maximumEnergyDriftJ": energy_drift},
        "provenance": {"pythonVersion": platform.python_version(), "workerVersion": __version__,
                       "computedAt": datetime.now(timezone.utc).isoformat(),
                       "durationMs": (perf_counter() - started) * 1000},
    }
    validate("quantum-bose-chain-quench-result", result)
    return result
