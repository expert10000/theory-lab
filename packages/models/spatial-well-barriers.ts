import { spatialDoubleWellJob } from "../contracts/spatial-double-well";
import { assertSpatialWellBarrierJob, SPATIAL_WELL_BARRIERS,
  type SpatialWellBarrierJob, type SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { computeSpatialDoubleWell, spatialWellLowEnergies } from "./spatial-double-well";

export function computeSpatialWellBarriers(job: SpatialWellBarrierJob):
  Pick<SpatialWellBarrierResult, "source" | "grid" | "units" | "barriers"> {
  assertSpatialWellBarrierJob(job);
  const { maxDetuning, samples } = job.model.parameters;
  const referenceJob = spatialDoubleWellJob(job.jobId, maxDetuning, samples);
  const panels = SPATIAL_WELL_BARRIERS.map(stiffness => {
    const solved = computeSpatialDoubleWell(referenceJob, stiffness);
    const rows = solved.samples.map(sample => {
      const base = sample.states.map(state => state.energy);
      const drift = (halfWidth: number, points: number) => {
        const refined = spatialWellLowEnergies(sample.detuning, stiffness, halfWidth, points);
        return Math.max(...base.map((energy, level) => Math.abs(energy - refined[level])));
      };
      return { ...sample,
        thirdLevelSeparation: sample.thirdEnergy - sample.states[1].energy,
        convergence: { gridEnergyDifference: drift(5, 481), boxEnergyDifference: drift(6, 289) } };
    });
    const center = rows[(samples - 1) / 2];
    return { stiffness, barrierHeightAtZero: stiffness * 1.5 ** 4,
      tunnelGap: center.gap, thirdLevelSeparationAtZero: center.thirdLevelSeparation, samples: rows };
  });
  const basis = computeSpatialDoubleWell(referenceJob);
  return { source: basis.source, grid: basis.grid, units: basis.units, barriers: panels };
}

export function consistentSpatialWellBarriers(job: SpatialWellBarrierJob, result: SpatialWellBarrierResult) {
  try {
    assertSpatialWellBarrierJob(job);
    if (result.schema !== "quantum-spatial-well-barriers-result/v1" || result.operation !== "spatial_well_barriers" ||
        result.jobId !== job.jobId || !/^[A-Za-z0-9_-]{1,100}$/.test(result.runId) ||
        JSON.stringify(result.model) !== JSON.stringify(job.model) ||
        result.provenance.solver !== "tridiagonal-sturm-inverse-iteration/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellBarriers(job);
    return JSON.stringify({ source: result.source, grid: result.grid, units: result.units,
      barriers: result.barriers }) === JSON.stringify(expected);
  } catch { return false; }
}
