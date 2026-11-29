"""Independent small-sector evolution and scope checks for the chain quench."""
import copy
import json
import unittest

import numpy as np
from scipy.linalg import expm

from quantum_worker.engines.bose_chain import basis_states, hamiltonian, solve as static_solve
from quantum_worker.engines.bose_chain_quench import solve
from quantum_worker.main import handle


def job(sites=3, initial_ratio=2, target_ratio=6, duration=6, samples=41):
    static = static_solve({"schema": "quantum-bose-chain-job/v1", "jobId": "source-test",
                           "engine": "native", "model": {"type": "bose_hubbard_chain", "parameters": {
                               "sites": sites, "particles": 2, "interactionRatio": initial_ratio,
                               "hopping": 1, "boundary": "open"}}})
    return {"schema": "quantum-bose-chain-quench-job/v1", "jobId": "quench-test", "engine": "native",
            "source": {"runId": static["runId"], "resultSha256": "a" * 64},
            "model": {"type": "bose_hubbard_chain_quench", "parameters": {
                "sites": sites, "particles": 2, "initialRatio": initial_ratio,
                "targetRatio": target_ratio, "hopping": 1, "boundary": "open"}},
            "grid": {"duration": duration, "samples": samples, "timeUnits": "hbar/J"},
            "initial": {"groundEnergyJ": static["spectrum"]["energies"][0],
                        "gapJ": static["spectrum"]["gap"],
                        "amplitudes": static["states"][0]["amplitudes"]}}


class BoseChainQuenchTests(unittest.TestCase):
    def test_exact_exponential_and_conservation(self):
        for sites in (3, 4):
            source = job(sites=sites)
            result = solve(source)
            self.assertEqual(len(result["rows"]), 41)
            np.testing.assert_allclose(result["rows"][0]["occupation"],
                                       [sum(a*a*n[i] for a, n in zip(source["initial"]["amplitudes"], basis_states(sites, 2)))
                                        for i in range(sites)], atol=1e-11)
            target_h = hamiltonian(np, basis_states(sites, 2), 6)
            initial = np.array(source["initial"]["amplitudes"])
            for index in (0, 7, 20, 40):
                row = result["rows"][index]
                expected = expm(-1j * target_h * row["time"]) @ initial
                np.testing.assert_allclose(np.array(row["amplitudesRe"]) + 1j*np.array(row["amplitudesIm"]),
                                           expected, atol=2e-11)
                self.assertAlmostEqual(row["norm"], 1, places=10)
                self.assertAlmostEqual(row["energyJ"], result["diagnostics"]["postQuenchEnergyJ"], places=10)
            self.assertLess(result["diagnostics"]["maximumNormDrift"], 1e-10)
            self.assertLess(result["diagnostics"]["maximumEnergyDriftJ"], 1e-10)

    def test_no_quench_is_stationary_and_rpc_is_bounded(self):
        source = job(initial_ratio=4, target_ratio=4, duration=10, samples=61)
        result = solve(source)
        first = result["rows"][0]
        for row in result["rows"]:
            np.testing.assert_allclose(row["occupation"], first["occupation"], atol=1e-10)
            np.testing.assert_allclose(row["connectedDensity"], first["connectedDensity"], atol=1e-10)
        response, _ = handle(json.dumps({"jsonrpc": "2.0", "id": "bhq", "method": "quantum.boseChainQuench", "params": source}))
        self.assertEqual(response["result"]["schema"], "quantum-bose-chain-quench-result/v1")
        self.assertLess(len(json.dumps(response).encode()), 65536)

    def test_rejects_out_of_scope_and_wrong_initial_state(self):
        source = job()
        for part, change in (("model", {"sites": 5}), ("model", {"particles": 3}),
                             ("model", {"targetRatio": 21}), ("grid", {"duration": 11}),
                             ("grid", {"samples": 20})):
            invalid = copy.deepcopy(source)
            key = "parameters" if part == "model" else part
            if part == "model":
                invalid["model"][key].update(change)
            else:
                invalid[key].update(change)
            with self.assertRaises(Exception):
                solve(invalid)
        invalid = copy.deepcopy(source)
        invalid["initial"]["amplitudes"][0] += .1
        with self.assertRaises(Exception):
            solve(invalid)


if __name__ == "__main__":
    unittest.main()
