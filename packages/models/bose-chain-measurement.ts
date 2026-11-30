import type { BoseChainQuenchResult } from "../contracts/bose-chain-quench";
import type { BoseChainMeasurementRequest, BoseChainMeasurementResult } from "../contracts/bose-chain-measurement";

/** Ideal projective Fock readout; parity is the sitewise image of the same draw. */
export function boseChainMeasurement(source: BoseChainQuenchResult, sourceHash: string,
  request: BoseChainMeasurementRequest, runId: string, computedAt: string): BoseChainMeasurementResult {
  if (source.runId !== request.sourceRunId || sourceHash !== request.sourceResultSha256 ||
      request.sampleIndex >= source.rows.length) throw new Error("Measurement source changed or frame is absent");
  const frame = source.rows[request.sampleIndex], sites = source.model.parameters.sites;
  const outcomes = source.basis.occupations.map((occupations, index) => ({
    occupations: [...occupations], parity: occupations.map(n => n % 2),
    probability: frame.amplitudesRe[index] ** 2 + frame.amplitudesIm[index] ** 2
  }));
  const sum = outcomes.reduce((total, item) => total + item.probability, 0);
  if (Math.abs(sum - 1) > 1e-8) throw new Error("Saved frame is not normalized");
  const expectedOccupation = Array(sites).fill(0) as number[];
  const expectedParity = Array(sites).fill(0) as number[];
  const parityMap = new Map<string, { parity: number[]; probability: number }>();
  for (const item of outcomes) {
    for (let site = 0; site < sites; site++) {
      expectedOccupation[site] += item.probability * item.occupations[site];
      expectedParity[site] += item.probability * item.parity[site];
    }
    const key = item.parity.join("");
    const prior = parityMap.get(key);
    if (prior) prior.probability += item.probability;
    else parityMap.set(key, { parity: [...item.parity], probability: item.probability });
  }
  if (expectedOccupation.some((value, site) => Math.abs(value - frame.occupation[site]) > 1e-8))
    throw new Error("Measurement mean disagrees with saved quench occupation");
  const parityOutcomes = [...parityMap.values()].sort((a, b) => a.parity.join("").localeCompare(b.parity.join("")));
  let state = request.seed >>> 0;
  const shots: number[] = [];
  for (let shot = 0; shot < request.shotCount; shot++) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const draw = state / 4294967296;
    let cumulative = 0, choice = outcomes.length - 1;
    for (let index = 0; index < outcomes.length; index++) {
      cumulative += outcomes[index].probability;
      if (draw < cumulative) { choice = index; break; }
    }
    shots.push(choice);
  }
  return { schema: "quantum-bose-chain-measurement-result/v1", runId,
    source: { runId: source.runId, resultSha256: sourceHash, sampleIndex: request.sampleIndex, time: frame.time },
    model: { sites, particles: 2, readout: "ideal-number-and-parity" },
    seed: request.seed, shotCount: request.shotCount, outcomes, parityOutcomes,
    expectedOccupation, expectedParity, shots, computedAt };
}

export function consistentBoseChainMeasurement(source: BoseChainQuenchResult, sourceHash: string,
  result: BoseChainMeasurementResult): boolean {
  try {
    const request = { sourceRunId: result.source.runId, sourceResultSha256: result.source.resultSha256,
      sampleIndex: result.source.sampleIndex, seed: result.seed, shotCount: result.shotCount };
    const expected = boseChainMeasurement(source, sourceHash, request, result.runId, result.computedAt);
    return JSON.stringify(result) === JSON.stringify(expected);
  } catch { return false; }
}
