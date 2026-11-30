"""Independent finite Lindblad checks for source-bound lattice dephasing and loss."""
import copy
import json
import unittest

import numpy as np
from scipy.linalg import expm

from quantum_worker.engines.bose_chain import basis_states, hamiltonian, solve as static_solve
from quantum_worker.engines.bose_chain_quench import solve as quench_solve
from quantum_worker.engines.bose_chain_open import solve, sector_basis
from quantum_worker.main import handle


def job(sites=3, channel="loss", rate=.3):
    static = static_solve({"schema": "quantum-bose-chain-job/v1", "jobId": "open-static",
        "engine": "native", "model": {"type": "bose_hubbard_chain", "parameters": {
            "sites": sites, "particles": 2, "interactionRatio": 2, "hopping": 1, "boundary": "open"}}})
    quench = quench_solve({"schema": "quantum-bose-chain-quench-job/v1", "jobId": "open-quench",
        "engine": "native", "source": {"runId": static["runId"], "resultSha256": "a" * 64},
        "model": {"type": "bose_hubbard_chain_quench", "parameters": {
            "sites": sites, "particles": 2, "initialRatio": 2, "targetRatio": 6,
            "hopping": 1, "boundary": "open"}},
        "grid": {"duration": 4, "samples": 21, "timeUnits": "hbar/J"},
        "initial": {"groundEnergyJ": static["spectrum"]["energies"][0],
                    "gapJ": static["spectrum"]["gap"],
                    "amplitudes": static["states"][0]["amplitudes"]}})
    frame = quench["rows"][10]
    return {"schema": "quantum-bose-chain-open-job/v1", "jobId": "open-test", "engine": "native",
        "source": {"runId": quench["runId"], "resultSha256": "b" * 64,
                   "sampleIndex": 10, "time": frame["time"]},
        "model": {"type": "bose_hubbard_chain_open", "parameters": {
            "sites": sites, "initialParticles": 2, "interactionRatio": 6,
            "hopping": 1, "boundary": "open", "channel": channel, "rate": rate}},
        "grid": {"duration": 2, "samples": 21, "timeUnits": "hbar/J"},
        "initial": {"amplitudesRe": frame["amplitudesRe"],
                    "amplitudesIm": frame["amplitudesIm"]}}


def density(row, dimension):
    matrix = np.zeros((dimension, dimension), dtype=complex)
    upper = np.triu_indices(dimension)
    matrix[upper] = np.array(row["densityRe"]) + 1j * np.array(row["densityIm"])
    matrix[(upper[1], upper[0])] = np.conj(matrix[upper])
    return matrix


class BoseChainOpenTests(unittest.TestCase):
    def test_zero_rate_matches_independent_unitary_reference(self):
        for channel in ("dephasing", "loss"):
            source = job(channel=channel, rate=0)
            result = solve(source)
            basis = sector_basis(3)
            matrix = hamiltonian(np, basis_states(3, 2), 6)
            initial = np.array(source["initial"]["amplitudesRe"]) + 1j * np.array(source["initial"]["amplitudesIm"])
            for index in (0, 7, 20):
                row = result["rows"][index]
                expected = expm(-1j * matrix * row["time"]) @ initial
                projected = density(row, len(basis))[-len(initial):, -len(initial):]
                np.testing.assert_allclose(projected, np.outer(expected, np.conj(expected)), atol=2e-9)
                np.testing.assert_allclose(row["sectorWeights"], [0, 0, 1], atol=2e-9)
                self.assertAlmostEqual(row["purity"], 1, places=8)

    def test_dephasing_and_loss_have_distinct_sector_and_purity_evidence(self):
        for sites in (3, 4):
            dephasing = solve(job(sites, "dephasing", .3))
            loss = solve(job(sites, "loss", .3))
            for result in (dephasing, loss):
                self.assertEqual(len(result["rows"]), 21)
                self.assertLess(result["diagnostics"]["maximumTraceError"], 1e-8)
                self.assertGreater(result["diagnostics"]["minimumEigenvalue"], -1e-8)
                for row in result["rows"]:
                    self.assertAlmostEqual(sum(row["parityProbabilities"]), 1, places=8)
                    self.assertAlmostEqual(sum(row["sectorWeights"]), 1, places=8)
                    self.assertGreater(np.linalg.eigvalsh(density(row, len(result["basis"]["occupations"])))[0], -1e-8)
            self.assertLess(dephasing["rows"][-1]["purity"], .99)
            np.testing.assert_allclose(dephasing["rows"][-1]["sectorWeights"], [0, 0, 1], atol=1e-8)
            final = loss["rows"][-1]
            survival = np.exp(-.3 * final["time"])
            np.testing.assert_allclose(final["sectorWeights"], [(1-survival)**2,
                2*survival*(1-survival), survival**2], atol=2e-8)
            self.assertLess(len(json.dumps(loss).encode()), 262144)

    def test_contract_and_rpc_reject_unsupported_scope(self):
        source = job()
        response, _ = handle(json.dumps({"jsonrpc": "2.0", "id": "open", "method": "quantum.boseChainOpen", "params": source}))
        self.assertEqual(response["result"]["schema"], "quantum-bose-chain-open-result/v1")
        for part, changes in (("model", {"sites": 5}), ("model", {"rate": 1.1}),
                              ("grid", {"samples": 41}), ("grid", {"duration": 6})):
            invalid = copy.deepcopy(source)
            target = invalid["model"]["parameters"] if part == "model" else invalid["grid"]
            target.update(changes)
            with self.assertRaises(Exception):
                solve(invalid)
        invalid = copy.deepcopy(source)
        invalid["initial"]["amplitudesRe"][0] += .3
        with self.assertRaises(Exception):
            solve(invalid)


if __name__ == "__main__":
    unittest.main()
