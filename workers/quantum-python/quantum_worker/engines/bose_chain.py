"""Small fixed-N Bose–Hubbard open chain, with exact finite-sector eigenvectors."""
from datetime import datetime, timezone
from itertools import product
import platform
from time import perf_counter
from uuid import uuid4

from quantum_worker import __version__
from quantum_worker.contracts import validate
from quantum_worker.engines.native_engine import libraries


def basis_states(sites, particles):
    return [row for row in product(range(particles + 1), repeat=sites)
            if sum(row) == particles]


def hamiltonian(np, basis, interaction_ratio):
    """H/J=-sum_<i,i+1>(b†i b(i+1)+h.c.)+U/(2J) sum_i ni(ni-1)."""
    size, sites = len(basis), len(basis[0])
    lookup = {row: index for index, row in enumerate(basis)}
    matrix = np.zeros((size, size), dtype=np.float64)
    for index, row in enumerate(basis):
        matrix[index, index] = interaction_ratio * sum(n * (n - 1) for n in row) / 2
        for site in range(sites - 1):
            if row[site + 1]:
                neighbor = list(row)
                neighbor[site] += 1
                neighbor[site + 1] -= 1
                matrix[lookup[tuple(neighbor)], index] = -np.sqrt((row[site] + 1) * row[site + 1])
            if row[site]:
                neighbor = list(row)
                neighbor[site] -= 1
                neighbor[site + 1] += 1
                matrix[lookup[tuple(neighbor)], index] = -np.sqrt(row[site] * (row[site + 1] + 1))
    return matrix


def observables(np, basis, amplitudes):
    sites = len(basis[0])
    lookup = {row: index for index, row in enumerate(basis)}
    probabilities = amplitudes**2
    occupancy = [float(sum(probabilities[k] * row[i] for k, row in enumerate(basis)))
                 for i in range(sites)]
    one_body = [[0.0] * sites for _ in range(sites)]
    density = [[0.0] * sites for _ in range(sites)]
    for i in range(sites):
        for j in range(sites):
            density[i][j] = float(sum(probabilities[k] * row[i] * row[j]
                                      for k, row in enumerate(basis)) - occupancy[i] * occupancy[j])
            if i == j:
                one_body[i][j] = occupancy[i]
            else:
                one_body[i][j] = float(sum(
                    amplitudes[lookup[tuple(row[:i] + (row[i] + 1,) + row[i + 1:j] + (row[j] - 1,) + row[j + 1:])]]
                    * amplitudes[k] * np.sqrt((row[i] + 1) * row[j])
                    for k, row in enumerate(basis) if i < j and row[j]
                )) if i < j else one_body[j][i]
    return occupancy, one_body, density


def solve(job):
    validate("quantum-bose-chain-job", job)
    started = perf_counter()
    np, scipy, _ = libraries()
    parameters = job["model"]["parameters"]
    basis = basis_states(parameters["sites"], parameters["particles"])
    matrix = hamiltonian(np, basis, parameters["interactionRatio"])
    energies, vectors = np.linalg.eigh(matrix)
    states = []
    for index in range(min(8, len(basis))):
        amplitudes = vectors[:, index].copy()
        first = next(k for k, value in enumerate(amplitudes) if abs(value) > 1e-12)
        if amplitudes[first] < 0:
            amplitudes *= -1
        occupation, one_body, density = observables(np, basis, amplitudes)
        states.append({"index": index, "amplitudes": amplitudes.tolist(),
                       "occupation": occupation, "oneBody": one_body,
                       "connectedDensity": density,
                       "residual": float(np.linalg.norm(matrix @ amplitudes - energies[index] * amplitudes)),
                       "normalizationError": float(abs(np.linalg.norm(amplitudes) - 1))})
    result = {
        "schema": "quantum-bose-chain-result/v1", "jobId": job["jobId"],
        "runId": "run-" + uuid4().hex, "status": "completed", "model": job["model"],
        "engine": {"name": "native", "version": scipy.__version__},
        "basis": {"occupations": [list(row) for row in basis],
                  "ordering": "lexicographic occupations ascending"},
        "spectrum": {"energies": energies.tolist(), "gap": float(energies[1] - energies[0]),
                     "energyUnits": "J"},
        "states": states,
        "units": {"occupation": "bosons per site", "oneBody": "bosons", "connectedDensity": "bosons^2"},
        "provenance": {"pythonVersion": platform.python_version(), "workerVersion": __version__,
                       "computedAt": datetime.now(timezone.utc).isoformat(),
                       "durationMs": (perf_counter() - started) * 1000},
    }
    validate("quantum-bose-chain-result", result)
    return result
