import { assertSpatialWellMultilevelRequest, MULTILEVEL_SIZES, type MultilevelFrame,
  type MultilevelSize, type SpatialWellMultilevelRequest, type SpatialWellMultilevelResult } from "../contracts/spatial-well-multilevel";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { spatialWellEigensystem, spatialWellPotential } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { dot, halfLine } from "./spatial-well-sweep";

type Complex = { re: number[]; im: number[] };
const HOLD_INDEX = 4;
const wrap = (value: number) => Math.atan2(Math.sin(value), Math.cos(value));
const norm = (state: Complex) => state.re.reduce((sum, re, i) => sum + re * re + state.im[i] ** 2, 0);
const weight = (state: Complex, index: number) => state.re[index] ** 2 + state.im[index] ** 2;

function solve(matrix: number[][], rhs: number[]) {
  const n = rhs.length, a = matrix.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    if (Math.abs(a[pivot][col]) < 1e-14) throw new Error("Singular multilevel Cayley step");
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const scale = a[col][col];
    for (let j = col; j <= n; j++) a[col][j] /= scale;
    for (let row = col + 1; row < n; row++) {
      const factor = a[row][col];
      for (let j = col; j <= n; j++) a[row][j] -= factor * a[col][j];
    }
  }
  const out = new Array<number>(n);
  for (let row = n - 1; row >= 0; row--) {
    let value = a[row][n];
    for (let j = row + 1; j < n; j++) value -= a[row][j] * out[j];
    out[row] = value;
  }
  return out;
}

function cayley(state: Complex, energies: number[], xMatrix: number[][], detuning: number, dt: number): Complex {
  const k = state.re.length, alpha = dt / 2;
  const h = energies.slice(0, k).map((energy, i) => energies.slice(0, k).map((_, j) =>
    (i === j ? energy : 0) - detuning * xMatrix[i][j] / 3));
  const matrix = Array.from({ length: 2 * k }, () => new Array<number>(2 * k).fill(0));
  const rhs = new Array<number>(2 * k).fill(0);
  for (let i = 0; i < k; i++) {
    rhs[i] = state.re[i]; rhs[k + i] = state.im[i];
    for (let j = 0; j < k; j++) {
      const v = alpha * h[i][j];
      matrix[i][j] = i === j ? 1 : 0; matrix[k + i][k + j] = i === j ? 1 : 0;
      matrix[i][k + j] = -v; matrix[k + i][j] = v;
      rhs[i] += v * state.im[j]; rhs[k + i] -= v * state.re[j];
    }
  }
  const next = solve(matrix, rhs);
  return { re: next.slice(0, k), im: next.slice(k) };
}

function basisMatrices(x: number[], dx: number, basis: number[][]) {
  const xMatrix = basis.map(a => basis.map(b => dot(a.map((value, i) => value * x[i]), b, dx)));
  const leftMatrix = basis.map(a => basis.map(b => halfLine(x, a.map((value, i) => value * b[i]), dx)));
  return { xMatrix, leftMatrix };
}
function leftProbability(state: Complex, matrix: number[][]) {
  let value = 0;
  for (let i = 0; i < state.re.length; i++) for (let j = 0; j < state.re.length; j++)
    value += matrix[i][j] * (state.re[i] * state.re[j] + state.im[i] * state.im[j]);
  return value;
}
function phase(state: Complex, overlaps: number[][]) {
  const pairs = overlaps.map(row => ({ re: row.reduce((sum, value, i) => sum + value * state.re[i], 0),
    im: row.reduce((sum, value, i) => sum + value * state.im[i], 0) }));
  return Math.atan2(pairs[1].im, pairs[1].re) - Math.atan2(pairs[0].im, pairs[0].re);
}
function gridPhase(endpoint: number[][], re: number[], im: number[], dx: number) {
  const pairs = endpoint.map(vector => ({ re: dot(vector, re, dx), im: dot(vector, im, dx) }));
  return Math.atan2(pairs[1].im, pairs[1].re) - Math.atan2(pairs[0].im, pairs[0].re);
}
function schedule(frame: number, passage: number, hold: number, start: number, end: number) {
  if (frame <= 8) return { time: frame * passage / 8, detuning: start + (end - start) * frame / 8 };
  if (frame <= 12) return { time: passage + (frame - 8) * hold / 4, detuning: end };
  const step = frame - 12;
  return { time: passage + hold + step * passage / 8, detuning: end + (start - end) * step / 8 };
}
function reducedPath(x: number[], dx: number, basis: number[][], energies: number[], initial: number[],
  endpoint: number[][], start: number, end: number, passage: number, hold: number, substeps: number,
  size: MultilevelSize, record: boolean) {
  const { xMatrix, leftMatrix } = basisMatrices(x, dx, basis);
  const projected = basis.slice(0, size).map(vector => dot(vector, initial, dx));
  const initialProjectionWeight = projected.reduce((sum, value) => sum + value * value, 0);
  if (initialProjectionWeight < .1) throw new Error("Multilevel initial projection is too small");
  let state: Complex = { re: projected.map(value => value / Math.sqrt(initialProjectionWeight)),
    im: new Array<number>(size).fill(0) };
  const overlaps = endpoint.map(vector => basis.slice(0, size).map(item => dot(vector, item, dx)));
  const frames: MultilevelFrame[] = [];
  let holdStart = 0, phaseAdvance = 0, maxNormError = 0;
  for (let frame = 0; frame < 21; frame++) {
    const currentNorm = norm(state);
    maxNormError = Math.max(maxNormError, Math.abs(currentNorm - 1));
    if (record) frames.push({ leftProbability: leftProbability(state, leftMatrix), norm: currentNorm,
      fixedLevelWeights: Array.from({ length: size }, (_, i) => weight(state, i)) });
    if (frame === 8) holdStart = phase(state, overlaps);
    if (frame === 12) phaseAdvance = wrap(phase(state, overlaps) - holdStart);
    if (frame === 20) break;
    const point = schedule(frame, passage, hold, start, end), next = schedule(frame + 1, passage, hold, start, end);
    const dt = (next.time - point.time) / substeps;
    for (let step = 0; step < substeps; step++) {
      const detuning = point.detuning + (next.detuning - point.detuning) * (step + .5) / substeps;
      if (dt) state = cayley(state, energies.slice(0, size), xMatrix, detuning, dt);
    }
  }
  return { finalLeftProbability: leftProbability(state, leftMatrix), frames,
    phaseAdvance, maxNormError, initialProjectionWeight };
}
function projectedFrame(basis: number[][], re: number[], im: number[], dx: number, left: number, gridNorm: number): MultilevelFrame {
  return { leftProbability: left, norm: gridNorm, fixedLevelWeights: basis.map(vector =>
    dot(vector, re, dx) ** 2 + dot(vector, im, dx) ** 2) };
}

export function computeSpatialWellMultilevel(request: SpatialWellMultilevelRequest,
  map: SpatialWellInterferenceMapResult, barrier: SpatialWellBarrierResult): Pick<SpatialWellMultilevelResult,
    "source" | "basis" | "rows"> {
  assertSpatialWellMultilevelRequest(request);
  if (request.sourceRunId !== map.runId || map.source.runId !== barrier.runId ||
      map.model.stiffness !== .3 || map.grid.points !== 241) throw new Error("Invalid multilevel source chain");
  const { x, dx } = map.grid, stiffness = map.model.stiffness;
  const zero = spatialWellEigensystem(x, dx, 0, stiffness, 6), basis = zero.vectors;
  const hopping = 1 / (2 * dx * dx);
  let maxOrthogonalityError = 0, maxEigenResidual = 0;
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++)
      maxOrthogonalityError = Math.max(maxOrthogonalityError, Math.abs(dot(basis[i], basis[j], dx) - (i === j ? 1 : 0)));
    let residual = 0;
    for (let p = 1; p < x.length - 1; p++) {
      const hpsi = (2 * hopping + spatialWellPotential(x[p], 0, stiffness)) * basis[i][p] -
        hopping * (basis[i][p - 1] + basis[i][p + 1]);
      residual += (hpsi - zero.energies[i] * basis[i][p]) ** 2 * dx;
    }
    maxEigenResidual = Math.max(maxEigenResidual, Math.sqrt(residual));
  }
  if (maxOrthogonalityError > 1e-6 || maxEigenResidual > 1e-5)
    throw new Error("Fixed multilevel basis failed eigenvector checks");
  const fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480;
  const fine = spatialWellEigensystem(fineX, fineDx, 0, stiffness, 6);
  const fineInitial = spatialWellEigensystem(fineX, fineDx, map.model.startDetuning, stiffness).vectors[0];
  const endpoint = barrier.barriers[1].samples.at(-1)!.states.map(state => state.amplitude);
  const fineEndpoint = spatialWellEigensystem(fineX, fineDx, map.model.endDetuning, stiffness).vectors;
  const rows = map.rows.map(row => {
    const points = row.cells.map(cell => {
      const finalLeftProbability = {} as Record<MultilevelSize, number>;
      const absoluteError = {} as Record<MultilevelSize, number>;
      for (const size of MULTILEVEL_SIZES) {
        const reduced = reducedPath(x, dx, basis, zero.energies, map.initialAmplitude,
          endpoint, map.model.startDetuning, map.model.endDetuning,
          row.passageDuration, cell.holdDuration, row.substepsPerInterval, size, false);
        if (reduced.maxNormError > 1e-7) throw new Error(`Multilevel ${size}-state fringe lost norm`);
        finalLeftProbability[size] = reduced.finalLeftProbability;
        absoluteError[size] = Math.abs(reduced.finalLeftProbability - cell.finalLeftProbability);
      }
      return { holdPhaseGuide: cell.holdPhaseGuide, fullGridLeftProbability: cell.finalLeftProbability,
        legacyTwoStateLeftProbability: cell.finalModelLeftProbability, finalLeftProbability, absoluteError };
    });
    const cell = row.cells[HOLD_INDEX];
    const full = simulateSpatialWellRoundtrip(x, dx, stiffness, map.model.startDetuning,
      map.model.endDetuning, map.initialAmplitude, row.passageDuration, cell.holdDuration,
      row.substepsPerInterval);
    const fullGridFrames = full.frames.map(frame => projectedFrame(basis, frame.real, frame.imaginary,
      dx, frame.leftProbability, frame.norm));
    const maxDensityReplayDifference = Math.max(...full.frames.map((frame, i) =>
      Math.max(...frame.density.map((value, j) => Math.abs(value - cell.frames[i].density[j])))));
    if (maxDensityReplayDifference > 1e-10) throw new Error("Saved full-grid map path did not replay");
    const models = {} as SpatialWellMultilevelResult["rows"][number]["path"]["models"];
    for (const size of MULTILEVEL_SIZES) {
      const reduced = reducedPath(x, dx, basis, zero.energies, map.initialAmplitude,
        endpoint, map.model.startDetuning, map.model.endDetuning,
        row.passageDuration, cell.holdDuration, row.substepsPerInterval, size, true);
      const refined = reducedPath(x, dx, basis, zero.energies, map.initialAmplitude,
        endpoint, map.model.startDetuning, map.model.endDetuning,
        row.passageDuration, cell.holdDuration, row.substepsPerInterval * 2, size, true);
      const finePath = reducedPath(fineX, fineDx, fine.vectors, fine.energies, fineInitial,
        fineEndpoint, map.model.startDetuning, map.model.endDetuning,
        row.passageDuration, cell.holdDuration, row.substepsPerInterval, size, true);
      const maxHalvedStepLeftDifference = Math.max(...reduced.frames.map((frame, i) =>
        Math.abs(frame.leftProbability - refined.frames[i].leftProbability)));
      const maxGridLeftDifference = Math.max(...reduced.frames.map((frame, i) =>
        Math.abs(frame.leftProbability - finePath.frames[i].leftProbability)));
      if (reduced.maxNormError > 1e-7 || maxHalvedStepLeftDifference > .02 || maxGridLeftDifference > .03)
        throw new Error(`Multilevel ${size}-state path failed convergence`);
      models[size] = { initialProjectionWeight: reduced.initialProjectionWeight,
        frames: reduced.frames, phaseAdvance: reduced.phaseAdvance, maxNormError: reduced.maxNormError,
        maxHalvedStepLeftDifference, maxGridLeftDifference };
    }
    const fullGridPhaseAdvance = wrap(gridPhase(endpoint, full.frames[12].real, full.frames[12].imaginary, dx) -
      gridPhase(endpoint, full.frames[8].real, full.frames[8].imaginary, dx));
    if (Math.abs(wrap(fullGridPhaseAdvance - cell.spatialRelativePhaseAdvance)) > 1e-10)
      throw new Error("Saved full-grid phase did not replay");
    return { factor: row.factor, points, path: { holdIndex: HOLD_INDEX as 4, fullGridFrames,
      models, fullGridPhaseAdvance, maxDensityReplayDifference } };
  });
  return { source: { mapRunId: map.runId, mapResultSha256: request.sourceResultSha256,
      barrierRunId: map.source.runId, barrierResultSha256: map.source.resultSha256 },
    basis: { referenceDetuning: 0, levels: 6, gridPoints: 241, stiffness,
      energies: zero.energies.slice(0, 6), amplitudes: basis, maxOrthogonalityError, maxEigenResidual }, rows };
}

export function consistentSpatialWellMultilevel(request: SpatialWellMultilevelRequest,
  map: SpatialWellInterferenceMapResult, barrier: SpatialWellBarrierResult,
  result: SpatialWellMultilevelResult) {
  try {
    if (result.schema !== "quantum-spatial-well-multilevel-result/v1" ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(result.runId) ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "fixed-basis-cn-multilevel/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellMultilevel(request, map, barrier);
    return JSON.stringify({ source: result.source, basis: result.basis, rows: result.rows }) === JSON.stringify(expected);
  } catch { return false; }
}
