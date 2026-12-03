import type { SpectrumResult } from "../contracts";

export const CHAPTER51_SOURCE_URL = "https://github.com/expert10000/theory/blob/48e2036ba7c7dd5c79d54749341a79d41770cbb7/book/development/volume08_schrodinger_hamiltonian_physics/chapters/chapter51_bound_and_engineered_quantum_systems/sections/51_26_coupled_well_spectroscopy_and_anticrossings.tex";

/** Chapter 51's localized-well basis: H = (δ/2)σz + tσx, with t = Ω/2. */
export function coupledWellEnergy(detuning: number, tunnel: number): number {
  return Math.hypot(detuning / 2, tunnel);
}

export function coupledWellPolarization(detuning: number, tunnel: number): number | null {
  const gap = 2 * coupledWellEnergy(detuning, tunnel);
  return gap === 0 ? null : detuning === 0 ? 0 : -detuning / gap;
}

export function coupledWellFromRun(result: SpectrumResult) {
  const detuning = result.model.parameters.delta;
  const tunnel = result.model.parameters.omega / 2;
  const energy = coupledWellEnergy(detuning, tunnel);
  const [lower, upper] = result.spectrum.eigenvalues;
  if (![detuning, tunnel, lower, upper].every(Number.isFinite) ||
      Math.abs(lower + energy) > 1e-7 || Math.abs(upper - energy) > 1e-7)
    throw new Error("Saved two-level spectrum does not match the coupled-well Hamiltonian");
  const states = result.stateAnalysis?.status === "resolved" ? result.stateAnalysis.states : null;
  if (states) for (const [level, state] of states.entries()) {
    const [left, right] = state.populations;
    const polarization = coupledWellPolarization(detuning, tunnel);
    const expectedLeft = polarization === null ? .5 : (1 + (level === 0 ? polarization : -polarization)) / 2;
    if (![left, right].every(Number.isFinite) || left < -1e-8 || right < -1e-8 ||
        Math.abs(left + right - 1) > 1e-7 || Math.abs(state.bloch.z - (left - right)) > 1e-7 ||
        Math.abs(left - expectedLeft) > 1e-7)
      throw new Error("Saved two-level eigenstate populations are inconsistent");
  }
  return { detuning, tunnel, lower, upper, gap: upper - lower,
    minimumGap: 2 * Math.abs(tunnel), states,
    polarization: states ? states[0].populations[0] - states[0].populations[1] : coupledWellPolarization(detuning, tunnel) };
}
