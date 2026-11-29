"""Independent small-sector checks for the open Bose–Hubbard chain."""
import copy
import json
import unittest

import numpy as np

from quantum_worker.engines.bose_chain import basis_states, hamiltonian, solve
from quantum_worker.main import handle


def job(sites=3, particles=2, interaction=0):
    return {"schema": "quantum-bose-chain-job/v1", "jobId": "chain-test", "engine": "native",
            "model": {"type": "bose_hubbard_chain", "parameters": {
                "sites": sites, "particles": particles, "interactionRatio": interaction,
                "hopping": 1, "boundary": "open"}}}


def independent_full_fock(sites, particles, interaction):
    """Use tensor-product ladder operators, then project onto fixed N."""
    local = particles + 1
    annihilate = np.zeros((local, local))
    for n in range(1, local):
        annihilate[n - 1, n] = np.sqrt(n)
    eye = np.eye(local)
    operators = []
    for i in range(sites):
        factors = [annihilate if j == i else eye for j in range(sites)]
        op = factors[0]
        for factor in factors[1:]:
            op = np.kron(op, factor)
        operators.append(op)
    dimension = local ** sites
    full = np.zeros((dimension, dimension))
    numbers = [op.T @ op for op in operators]
    for i in range(sites):
        full += interaction / 2 * numbers[i] @ (numbers[i] - np.eye(dimension))
        if i + 1 < sites:
            full -= operators[i].T @ operators[i + 1] + operators[i + 1].T @ operators[i]
    basis = basis_states(sites, particles)
    selected = [sum(n * local ** (sites - i - 1) for i, n in enumerate(row)) for row in basis]
    return full[np.ix_(selected, selected)], operators, selected


class BoseChainTests(unittest.TestCase):
    def test_noninteracting_three_site_limit(self):
        result = solve(job())
        self.assertEqual(result["basis"]["occupations"], [list(row) for row in basis_states(3, 2)])
        self.assertAlmostEqual(result["spectrum"]["energies"][0], -2 * np.sqrt(2), places=11)
        self.assertAlmostEqual(result["spectrum"]["gap"], np.sqrt(2), places=11)
        ground = result["states"][0]
        np.testing.assert_allclose(ground["occupation"], [.5, 1, .5], atol=1e-12)
        self.assertAlmostEqual(ground["oneBody"][0][1], np.sqrt(.5), places=11)
        self.assertAlmostEqual(ground["connectedDensity"][0][1], -.25, places=11)

    def test_full_fock_reference_and_correlations(self):
        for sites, particles, interaction in ((3, 2, 2), (4, 3, 1.5), (5, 2, 20)):
            result = solve(job(sites, particles, interaction))
            basis = basis_states(sites, particles)
            reference, operators, selected = independent_full_fock(sites, particles, interaction)
            np.testing.assert_allclose(hamiltonian(np, basis, interaction), reference, atol=1e-12)
            energies, _ = np.linalg.eigh(reference)
            np.testing.assert_allclose(result["spectrum"]["energies"], energies, atol=1e-10)
            for state in result["states"]:
                amplitudes = np.asarray(state["amplitudes"])
                full_state = np.zeros((particles + 1) ** sites)
                full_state[selected] = amplitudes
                self.assertLess(state["residual"], 1e-10)
                self.assertAlmostEqual(sum(state["occupation"]), particles, places=10)
                for i in range(sites):
                    for j in range(sites):
                        one_body = full_state @ operators[i].T @ operators[j] @ full_state
                        self.assertAlmostEqual(state["oneBody"][i][j], one_body, places=9)
                        density_i = operators[i].T @ operators[i]
                        density_j = operators[j].T @ operators[j]
                        connected = full_state @ density_i @ density_j @ full_state - state["occupation"][i] * state["occupation"][j]
                        self.assertAlmostEqual(state["connectedDensity"][i][j], connected, places=9)

    def test_bounds_and_rpc(self):
        for change in ({"sites": 2}, {"sites": 6}, {"particles": 1}, {"particles": 4},
                       {"interactionRatio": -1}, {"interactionRatio": 21},
                       {"boundary": "periodic"}, {"hopping": 2}):
            invalid = copy.deepcopy(job())
            invalid["model"]["parameters"].update(change)
            with self.assertRaises(Exception):
                solve(invalid)
        response, _ = handle(json.dumps({"jsonrpc": "2.0", "id": "chain", "method": "quantum.boseChain", "params": job()}))
        self.assertEqual(response["result"]["schema"], "quantum-bose-chain-result/v1")


if __name__ == "__main__":
    unittest.main()
