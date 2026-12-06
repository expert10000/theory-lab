import { assertSpatialWellMovingBasisRequest, type MovingBasisFrame,
  type SpatialWellMovingBasisRequest, type SpatialWellMovingBasisResult } from "../contracts/spatial-well-moving-basis";
import type { SpatialWellInterferenceMapResult, SpatialWellInterferenceMapCell } from "../contracts/spatial-well-interference-map";
import type { SpatialWellMultilevelResult } from "../contracts/spatial-well-multilevel";
import { spatialWellEigensystem } from "./spatial-double-well";
import { dot, halfLine } from "./spatial-well-sweep";

type State = [number, number, number, number];
type BasisSample = { energies: [number, number]; vectors: [number[], number[]];
  x01: number; left: [number, number, number] };
type Prepared = { nodes: BasisSample[]; mids: BasisSample[]; substeps: number;
  x: number[]; dx: number; maxConnectionMagnitude: number };
const wrap = (value: number) => Math.atan2(Math.sin(value), Math.cos(value));
const norm = (state: State) => state.reduce((sum, value) => sum + value * value, 0);
const phase = (state: State) => Math.atan2(state[3], state[2]) - Math.atan2(state[1], state[0]);

function makeBasis(x: number[], dx: number, detuning: number, stiffness: number,
  previous?: BasisSample, flipRaw = false, sampleIndex = 0): BasisSample {
  const solved = spatialWellEigensystem(x, dx, detuning, stiffness);
  const vectors = solved.vectors.slice(0, 2).map((vector, level) => {
    let values = vector;
    if (flipRaw && ((level === 0 && sampleIndex % 3 === 1) ||
        (level === 1 && sampleIndex % 4 === 2))) values = values.map(value => -value);
    if (previous && dot(previous.vectors[level], values, dx) < 0)
      values = values.map(value => -value);
    return values;
  }) as [number[], number[]];
  const [ground, excited] = vectors;
  const x01 = dot(ground.map((value, i) => value * x[i]), excited, dx);
  const left: [number, number, number] = [
    halfLine(x, ground.map(value => value * value), dx),
    halfLine(x, ground.map((value, i) => value * excited[i]), dx),
    halfLine(x, excited.map(value => value * value), dx)];
  return { energies: [solved.energies[0], solved.energies[1]], vectors, x01, left };
}

export function prepareMovingBasis(x: number[], dx: number, stiffness: number,
  start: number, end: number, passageDuration: number, substeps: number, flipRaw = false): Prepared {
  if (!Number.isInteger(substeps) || substeps < 16 || substeps > 384 || x.length > 481)
    throw new Error("Unbounded moving-basis preparation");
  const n = 8 * substeps, nodes: BasisSample[] = [], mids: BasisSample[] = [];
  let sampleIndex = 0, previous = makeBasis(x, dx, start, stiffness, undefined, flipRaw, sampleIndex++);
  nodes.push(previous);
  let maxConnectionMagnitude = 0;
  for (let step = 0; step < n; step++) {
    const midpoint = start + (end - start) * (step + .5) / n;
    previous = makeBasis(x, dx, midpoint, stiffness, previous, flipRaw, sampleIndex++);
    mids.push(previous);
    const gap = previous.energies[1] - previous.energies[0];
    if (gap <= 1e-8) throw new Error("Moving low pair lost its gap");
    maxConnectionMagnitude = Math.max(maxConnectionMagnitude,
      Math.abs((end - start) / passageDuration * previous.x01 / (3 * gap)));
    if ((step + 1) % substeps === 0) {
      const detuning = start + (end - start) * (step + 1) / n;
      previous = makeBasis(x, dx, detuning, stiffness, previous, flipRaw, sampleIndex++);
      nodes.push(previous);
    }
  }
  return { nodes, mids, substeps, x, dx, maxConnectionMagnitude };
}

function step(state: State, energies: [number, number], connection: number, dt: number): State {
  const [r0, i0, r1, i1] = state;
  const mean = (energies[0] + energies[1]) / 2, z = (energies[0] - energies[1]) / 2;
  const radius = Math.hypot(z, connection), c = Math.cos(radius * dt),
    s = radius ? Math.sin(radius * dt) / radius : dt;
  const a = c * r0 + s * (z * i0 - connection * r1);
  const b = c * i0 - s * (z * r0 + connection * i1);
  const d = c * r1 + s * (connection * r0 - z * i1);
  const e = c * i1 + s * (connection * i0 + z * r1);
  const cg = Math.cos(mean * dt), sg = Math.sin(mean * dt);
  return [cg * a + sg * b, cg * b - sg * a,
    cg * d + sg * e, cg * e - sg * d];
}

function leftProbability(state: State, basis: BasisSample) {
  const [r0, i0, r1, i1] = state, [l00, l01, l11] = basis.left;
  return l00 * (r0 * r0 + i0 * i0) + l11 * (r1 * r1 + i1 * i1) +
    2 * l01 * (r0 * r1 + i0 * i1);
}
function frameOf(state: State, basis: BasisSample, reference: SpatialWellInterferenceMapCell["frames"][number],
  x: number[]): MovingBasisFrame {
  const [r0, i0, r1, i1] = state, [ground, excited] = basis.vectors;
  const movingDensity = x.map((_, i) =>
    (r0 * ground[i] + r1 * excited[i]) ** 2 + (i0 * ground[i] + i1 * excited[i]) ** 2);
  return { time: reference.time, detuning: reference.detuning, stage: reference.stage,
    leftProbability: leftProbability(state, basis), norm: norm(state),
    groundWeight: r0 * r0 + i0 * i0, excitedWeight: r1 * r1 + i1 * i1,
    movingDensity, groundModeDensity: ground.map(value => value * value),
    excitedModeDensity: excited.map(value => value * value) };
}

export function simulateMovingBasis(prepared: Prepared, cell: SpatialWellInterferenceMapCell,
  start: number, end: number, passageDuration: number, record = false) {
  const { nodes, mids, substeps, x } = prepared, n = mids.length;
  let state: State = [1, 0, 0, 0], maxNormError = 0;
  const frames: MovingBasisFrame[] = [];
  const recordFrame = (index: number, basis: BasisSample) => {
    maxNormError = Math.max(maxNormError, Math.abs(norm(state) - 1));
    if (record) frames.push(frameOf(state, basis, cell.frames[index], x));
  };
  recordFrame(0, nodes[0]);
  const forwardVelocity = (end - start) / passageDuration;
  const forwardDt = passageDuration / (8 * substeps);
  for (let interval = 0; interval < 8; interval++) {
    for (let sub = 0; sub < substeps; sub++) {
      const mid = mids[interval * substeps + sub];
      const connection = -forwardVelocity * mid.x01 / (3 * (mid.energies[1] - mid.energies[0]));
      state = step(state, mid.energies, connection, forwardDt);
    }
    recordFrame(interval + 1, nodes[interval + 1]);
  }
  const phaseStart = phase(state), endpoint = nodes[8];
  for (let hold = 0; hold < 4; hold++) {
    state = step(state, endpoint.energies, 0, cell.holdDuration / 4);
    recordFrame(9 + hold, endpoint);
  }
  const phaseAdvance = wrap(phase(state) - phaseStart);
  for (let interval = 0; interval < 8; interval++) {
    for (let sub = 0; sub < substeps; sub++) {
      const mid = mids[n - 1 - interval * substeps - sub];
      const connection = forwardVelocity * mid.x01 / (3 * (mid.energies[1] - mid.energies[0]));
      state = step(state, mid.energies, connection, forwardDt);
    }
    recordFrame(13 + interval, nodes[7 - interval]);
  }
  return { finalLeftProbability: leftProbability(state, nodes[0]), phaseAdvance,
    maxNormError, frames, maxConnectionMagnitude: prepared.maxConnectionMagnitude };
}

export function computeSpatialWellMovingBasis(request: SpatialWellMovingBasisRequest,
  fixed: SpatialWellMultilevelResult, map: SpatialWellInterferenceMapResult):
  Pick<SpatialWellMovingBasisResult, "source" | "model" | "rows"> {
  assertSpatialWellMovingBasisRequest(request);
  if (request.sourceRunId !== fixed.runId || fixed.source.mapRunId !== map.runId ||
      map.model.stiffness !== .3 || map.grid.points !== 241)
    throw new Error("Invalid moving-basis source chain");
  const { x, dx } = map.grid, stiffness = map.model.stiffness;
  const start = map.model.startDetuning, end = map.model.endDetuning;
  const fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480;
  const rows = map.rows.map((row, rateIndex) => {
    const prepared = prepareMovingBasis(x, dx, stiffness, start, end,
      row.passageDuration, row.substepsPerInterval);
    const points = row.cells.map((cell, holdIndex) => {
      const moving = simulateMovingBasis(prepared, cell, start, end, row.passageDuration);
      if (moving.maxNormError > 1e-8) throw new Error("Moving-basis fringe lost norm");
      const fixedPoint = fixed.rows[rateIndex].points[holdIndex];
      if (Math.abs(fixedPoint.fullGridLeftProbability - cell.finalLeftProbability) > 1e-12)
        throw new Error("Fixed benchmark no longer matches map");
      return { holdPhaseGuide: cell.holdPhaseGuide,
        fullGridLeftProbability: cell.finalLeftProbability,
        legacyTwoStateLeftProbability: cell.finalModelLeftProbability,
        fixedLeftProbability: fixedPoint.finalLeftProbability,
        movingLeftProbability: moving.finalLeftProbability,
        movingAbsoluteError: Math.abs(moving.finalLeftProbability - cell.finalLeftProbability),
        fullGridPhaseAdvance: cell.spatialRelativePhaseAdvance,
        movingPhaseAdvance: moving.phaseAdvance,
        wrappedPhaseDifference: wrap(moving.phaseAdvance - cell.spatialRelativePhaseAdvance),
        finalOutsideInstantaneousPair: cell.finalOutsideTwoLevels };
    });
    const cell = row.cells[4];
    const base = simulateMovingBasis(prepared, cell, start, end, row.passageDuration, true);
    const refinedPrepared = prepareMovingBasis(x, dx, stiffness, start, end,
      row.passageDuration, row.substepsPerInterval * 2);
    const refined = simulateMovingBasis(refinedPrepared, cell, start, end, row.passageDuration, true);
    const finePrepared = prepareMovingBasis(fineX, fineDx, stiffness, start, end,
      row.passageDuration, row.substepsPerInterval);
    const fine = simulateMovingBasis(finePrepared, cell, start, end, row.passageDuration, true);
    const flippedPrepared = prepareMovingBasis(x, dx, stiffness, start, end,
      row.passageDuration, row.substepsPerInterval, true);
    const flipped = simulateMovingBasis(flippedPrepared, cell, start, end, row.passageDuration, true);
    const maxHalvedStepLeftDifference = Math.max(...base.frames.map((frame, i) =>
      Math.abs(frame.leftProbability - refined.frames[i].leftProbability)));
    const maxGridLeftDifference = Math.max(...base.frames.map((frame, i) =>
      Math.abs(frame.leftProbability - fine.frames[i].leftProbability)));
    const maxGaugeLeftDifference = Math.max(...base.frames.map((frame, i) =>
      Math.abs(frame.leftProbability - flipped.frames[i].leftProbability)));
    if (base.maxNormError > 1e-8 || maxHalvedStepLeftDifference > .02 ||
        maxGridLeftDifference > .03 || maxGaugeLeftDifference > 1e-10)
      throw new Error(`Moving low pair failed convergence at rate ${row.factor}`);
    return { factor: row.factor, points, path: { holdIndex: 4 as const, frames: base.frames,
      maxNormError: base.maxNormError, maxHalvedStepLeftDifference,
      maxGridLeftDifference, maxGaugeLeftDifference,
      maxConnectionMagnitude: base.maxConnectionMagnitude } };
  });
  return { source: { fixedRunId: fixed.runId, fixedResultSha256: request.sourceResultSha256,
      mapRunId: fixed.source.mapRunId, mapResultSha256: fixed.source.mapResultSha256,
      barrierRunId: fixed.source.barrierRunId,
      barrierResultSha256: fixed.source.barrierResultSha256 },
    model: { stiffness, gridPoints: 241, reference: "instantaneous-low-pair",
      coupling: "hellmann-feynman-connection", retainedLevels: 2,
      passageIntervals: 8, holdIntervals: 4, recordedFrames: 21 }, rows };
}

export function consistentSpatialWellMovingBasis(request: SpatialWellMovingBasisRequest,
  fixed: SpatialWellMultilevelResult, map: SpatialWellInterferenceMapResult,
  result: SpatialWellMovingBasisResult) {
  try {
    if (result.schema !== "quantum-spatial-well-moving-basis-result/v1" ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(result.runId) ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "instantaneous-pair-connection/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellMovingBasis(request, fixed, map);
    return JSON.stringify({ source: result.source, model: result.model, rows: result.rows }) === JSON.stringify(expected);
  } catch { return false; }
}
