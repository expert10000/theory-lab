import type { BoseChainQuenchResult } from "../contracts/bose-chain-quench";
import type { BoseChainOpenResult } from "../contracts/bose-chain-open";
import { isBoseChainTrajectoryRequest, trajectoryParentsMatch,
  type BoseChainTrajectoryRequest, type BoseChainTrajectoryResult,
  type ConditionalState, type SavedTrajectory, type TrajectoryEnsembleRow } from "../contracts/bose-chain-trajectory";
import { boseChainBasis, boseChainEigensystem } from "./bose-chain";

const basis = [0, 1, 2].map(n => boseChainBasis(3, n));
const lookup = basis.map(rows => new Map(rows.map((row, k) => [row.join(","), k])));
type State = ConditionalState;
function norm(state: State) {
  return state.amplitudesRe.reduce((sum, re, k) => sum + re * re + state.amplitudesIm[k] ** 2, 0);
}
function occupation(state: State) {
  const values = [0, 0, 0];
  basis[state.particles].forEach((row, k) => row.forEach((n, site) => {
    values[site] += n * (state.amplitudesRe[k] ** 2 + state.amplitudesIm[k] ** 2);
  }));
  return values;
}
function unitary(state: State, dt: number, eigensystems: NonNullable<ReturnType<typeof boseChainEigensystem>>[]): State {
  if (dt === 0 || state.particles === 0) return state;
  const { energies, vectors } = eigensystems[state.particles], dim = energies.length;
  const re = Array(dim).fill(0) as number[], im = Array(dim).fill(0) as number[];
  for (let mode = 0; mode < dim; mode++) {
    let cr = 0, ci = 0;
    for (let k = 0; k < dim; k++) { cr += vectors[k][mode] * state.amplitudesRe[k]; ci += vectors[k][mode] * state.amplitudesIm[k]; }
    const c = Math.cos(energies[mode] * dt), s = Math.sin(energies[mode] * dt);
    for (let k = 0; k < dim; k++) {
      re[k] += vectors[k][mode] * (cr * c + ci * s);
      im[k] += vectors[k][mode] * (ci * c - cr * s);
    }
  }
  // Cancel only floating point drift; the survival clock is the exact gN hazard.
  const length = Math.sqrt(re.reduce((sum, value, k) => sum + value * value + im[k] * im[k], 0));
  return { particles: state.particles, amplitudesRe: re.map(v => v / length), amplitudesIm: im.map(v => v / length) };
}
function jump(state: State, site: number): State {
  if (state.particles === 0) throw new Error("Vacuum cannot jump");
  const nextN = (state.particles - 1) as 0 | 1;
  const re = Array(basis[nextN].length).fill(0) as number[], im = [...re];
  basis[state.particles].forEach((row, k) => {
    if (!row[site]) return;
    const next = [...row]; next[site]--;
    const target = lookup[nextN].get(next.join(","))!;
    const factor = Math.sqrt(row[site]);
    re[target] += factor * state.amplitudesRe[k];
    im[target] += factor * state.amplitudesIm[k];
  });
  const length = Math.sqrt(re.reduce((sum, value, k) => sum + value * value + im[k] * im[k], 0));
  if (!(length > 0)) throw new Error("Chosen jump has zero probability");
  return { particles: nextN, amplitudesRe: re.map(v => v / length), amplitudesIm: im.map(v => v / length) };
}
function random(seed: number) {
  let value = seed >>> 0;
  return () => { value = (Math.imul(1664525, value) + 1013904223) >>> 0; return (value + 0.5) / 4294967296; };
}
const comparisons = 147 as const;
const probabilityBound = (count: number) => Math.sqrt(Math.log(2 * comparisons / .001) / (2 * count));
function validState(state: State) {
  const dim = basis[state.particles]?.length;
  return dim !== undefined && state.amplitudesRe.length === dim && state.amplitudesIm.length === dim &&
    state.amplitudesRe.every(Number.isFinite) && state.amplitudesIm.every(Number.isFinite) &&
    Math.abs(norm(state) - 1) < 1e-9;
}
/** Exact conditional unitary evolution with exponential gN waiting times and local b_i jumps. */
export function boseChainTrajectories(source: BoseChainQuenchResult, sourceHash: string,
    baseline: BoseChainOpenResult, baselineHash: string, request: BoseChainTrajectoryRequest,
    runId: string, computedAt: string): BoseChainTrajectoryResult {
  if (!isBoseChainTrajectoryRequest(request) || !trajectoryParentsMatch(source, sourceHash, baseline, baselineHash, request))
    throw new Error("Trajectory source or loss baseline changed");
  const frame = source.rows[request.sampleIndex], rate = baseline.model.parameters.rate;
  const ratio = source.model.parameters.targetRatio, duration = baseline.grid.duration;
  const eigensystems = basis.map(rows => boseChainEigensystem(rows, ratio));
  if (eigensystems.some(value => !value)) throw new Error("Conditional Hamiltonian failed to diagonalize");
  const eigens = eigensystems as NonNullable<ReturnType<typeof boseChainEigensystem>>[];
  const draw = random(request.seed), trajectories: SavedTrajectory[] = [];
  for (let index = 0; index < request.trajectoryCount; index++) {
    let state: State = { particles: 2, amplitudesRe: [...frame.amplitudesRe], amplitudesIm: [...frame.amplitudesIm] };
    if (!validState(state)) throw new Error("Source conditional state is not normalized");
    let currentTime = 0;
    let nextJump = rate ? -Math.log(draw()) / (2 * rate) : Infinity;
    const jumps: SavedTrajectory["jumps"] = [], samples: SavedTrajectory["samples"] = [];
    for (let sampleIndex = 0; sampleIndex < 21; sampleIndex++) {
      const time = duration * sampleIndex / 20;
      while (nextJump <= time && state.particles > 0) {
        state = unitary(state, nextJump - currentTime, eigens);
        currentTime = nextJump;
        const weights = occupation(state), target = draw() * state.particles;
        let site = 2, cumulative = 0;
        for (let i = 0; i < 3; i++) { cumulative += weights[i]; if (target < cumulative) { site = i; break; } }
        const particlesBefore = state.particles as 1 | 2;
        state = jump(state, site);
        if (!validState(state)) throw new Error("Jump did not produce a normalized state");
        jumps.push({ time: currentTime, site, particlesBefore, ...state });
        nextJump = state.particles && rate ? currentTime - Math.log(draw()) / (state.particles * rate) : Infinity;
      }
      state = unitary(state, time - currentTime, eigens);
      currentTime = time;
      if (!validState(state)) throw new Error("Conditional state lost normalization");
      samples.push({ index: sampleIndex, time, ...state, occupation: occupation(state) });
    }
    trajectories.push({ index, jumps, samples });
  }
  const ensemble: TrajectoryEnsembleRow[] = baseline.rows.map((row, index) => {
    const samples = trajectories.map(item => item.samples[index]);
    const occupation = [0, 1, 2].map(site => samples.reduce((sum, sample) => sum + sample.occupation[site], 0) / request.trajectoryCount);
    const sectorWeights = [0, 1, 2].map(n => samples.filter(sample => sample.particles === n).length / request.trajectoryCount);
    const noJumpFraction = trajectories.filter(item => !item.jumps.length || item.jumps[0].time > row.time).length / request.trajectoryCount;
    return { index, time: row.time, occupation, sectorWeights, noJumpFraction, noJumpTheory: Math.exp(-2 * rate * row.time) };
  });
  const pBound = probabilityBound(request.trajectoryCount), oBound = 2 * pBound;
  let largestNormalizedDeviation = 0;
  for (const [index, row] of ensemble.entries()) {
    const reference = baseline.rows[index];
    for (let site = 0; site < 3; site++)
      largestNormalizedDeviation = Math.max(largestNormalizedDeviation,
        Math.abs(row.occupation[site] - reference.occupation[site]) / oBound);
    for (let n = 0; n <= 2; n++)
      largestNormalizedDeviation = Math.max(largestNormalizedDeviation,
        Math.abs(row.sectorWeights[n] - reference.sectorWeights[n]) / pBound);
    largestNormalizedDeviation = Math.max(largestNormalizedDeviation,
      Math.abs(row.noJumpFraction - row.noJumpTheory) / pBound);
  }
  if (largestNormalizedDeviation > 1 + 1e-8) throw new Error("Trajectory ensemble exceeded the stated simultaneous sampling bound");
  return { schema: "quantum-bose-chain-trajectory-result/v1", runId,
    source: { runId: source.runId, resultSha256: sourceHash, sampleIndex: request.sampleIndex, time: frame.time },
    baseline: { runId: baseline.runId, resultSha256: baselineHash },
    model: { sites: 3, initialParticles: 2, interactionRatio: ratio, rate, channel: "loss", jumpOperators: "sqrt(g) b_i" },
    grid: { duration, samples: 21, timeUnits: "hbar/J" },
    basisOrdering: "lexicographic occupations ascending within each particle sector",
    seed: request.seed, trajectoryCount: request.trajectoryCount, trajectories, ensemble,
    uncertainty: { confidence: .999, simultaneousComparisons: comparisons, probabilityBound: pBound,
      occupationBound: oBound, largestNormalizedDeviation }, computedAt };
}
export function consistentBoseChainTrajectories(source: BoseChainQuenchResult, sourceHash: string,
    baseline: BoseChainOpenResult, baselineHash: string, result: BoseChainTrajectoryResult): boolean {
  try {
    const request = { sourceRunId: result.source.runId, sourceResultSha256: result.source.resultSha256,
      sampleIndex: result.source.sampleIndex, baselineRunId: result.baseline.runId,
      baselineResultSha256: result.baseline.resultSha256, seed: result.seed, trajectoryCount: result.trajectoryCount };
    const expected = boseChainTrajectories(source, sourceHash, baseline, baselineHash, request, result.runId, result.computedAt);
    return JSON.stringify(expected) === JSON.stringify(result);
  } catch { return false; }
}
