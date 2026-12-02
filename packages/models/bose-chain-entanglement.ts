import { isBoseChainEntanglementSource, type BoseChainEntanglementCut,
  type BoseChainEntanglementRequest, type BoseChainEntanglementResult,
  type BoseChainEntanglementSector } from "../contracts/bose-chain-entanglement";
import type { BoseChainQuenchResult, BoseChainQuenchRow } from "../contracts/bose-chain-quench";

type Complex = { re: number; im: number };
const near = (a: number, b: number) => Number.isFinite(a) && Math.abs(a - b) <= 2e-8 * (1 + Math.abs(b));
const entropy = (values: number[]) => -values.reduce((sum, p) => sum + (p > 1e-14 ? p * Math.log(p) : 0), 0);
const squared = (z: Complex) => z.re * z.re + z.im * z.im;
const sectorWeight = (z: Complex[]) => z.reduce((sum, value) => sum + squared(value), 0);

function matrix(source: BoseChainQuenchResult, row: BoseChainQuenchRow, afterSite: number,
  particlesLeft: number): Complex[][] {
  const entries = source.basis.occupations.map((basis, index) => ({ basis, index })).filter(({ basis }) =>
    basis.slice(0, afterSite).reduce((a, b) => a + b, 0) === particlesLeft);
  const left = [...new Set(entries.map(({ basis }) => basis.slice(0, afterSite).join(",")))];
  const right = [...new Set(entries.map(({ basis }) => basis.slice(afterSite).join(",")))];
  const result = left.map(() => right.map(() => ({ re: 0, im: 0 })));
  for (const { basis, index } of entries) {
    const a = left.indexOf(basis.slice(0, afterSite).join(","));
    const b = right.indexOf(basis.slice(afterSite).join(","));
    result[a][b] = { re: row.amplitudesRe[index], im: row.amplitudesIm[index] };
  }
  return result;
}

/** Direct partial trace over right modes, diagonalized within fixed local-N blocks. */
function tracedSpectrum(coefficients: Complex[][]): number[] {
  const rows = coefficients.length, columns = coefficients[0]?.length ?? 0;
  if (!rows || !columns) return [];
  const diagonal = coefficients.map(row => sectorWeight(row));
  const weight = diagonal.reduce((a, b) => a + b, 0);
  if (weight < 1e-14) return [];
  if (rows === 1 || columns === 1) return [weight];
  if (rows !== 2 || columns !== 2) throw new Error("Unsupported bounded entanglement block");
  let overlapRe = 0, overlapIm = 0;
  for (let column = 0; column < columns; column++) {
    const a = coefficients[0][column], b = coefficients[1][column];
    overlapRe += a.re * b.re + a.im * b.im;
    overlapIm += a.im * b.re - a.re * b.im;
  }
  const radius = Math.sqrt(Math.max(0, (diagonal[0] - diagonal[1]) ** 2 +
    4 * (overlapRe ** 2 + overlapIm ** 2)));
  return [(weight + radius) / 2, (weight - radius) / 2].filter(value => value > 1e-14);
}

/** Independent singular-value invariant of the 2×2 coefficient block. */
function coefficientSpectrum(coefficients: Complex[][]): number[] {
  const rows = coefficients.length, columns = coefficients[0]?.length ?? 0;
  const weight = coefficients.reduce((sum, row) => sum + sectorWeight(row), 0);
  if (weight < 1e-14) return [];
  if (rows === 1 || columns === 1) return [weight];
  if (rows !== 2 || columns !== 2) throw new Error("Unsupported bounded entanglement block");
  const [a, b] = coefficients[0], [c, d] = coefficients[1];
  const ad = { re: a.re * d.re - a.im * d.im, im: a.re * d.im + a.im * d.re };
  const bc = { re: b.re * c.re - b.im * c.im, im: b.re * c.im + b.im * c.re };
  const determinant = squared({ re: ad.re - bc.re, im: ad.im - bc.im });
  const radius = Math.sqrt(Math.max(0, weight * weight - 4 * determinant));
  return [(weight + radius) / 2, (weight - radius) / 2].filter(value => value > 1e-14);
}

function cut(source: BoseChainQuenchResult, row: BoseChainQuenchRow, afterSite: number,
  spectral: (m: Complex[][]) => number[]): BoseChainEntanglementCut {
  const sectors: BoseChainEntanglementSector[] = Array.from({ length: 3 }, (_, particlesLeft) => {
    const spectrum = spectral(matrix(source, row, afterSite, particlesLeft));
    return { particlesLeft, probability: spectrum.reduce((a, b) => a + b, 0), spectrum };
  });
  const weights = sectors.map(sector => sector.probability);
  const numberEntropy = entropy(weights);
  const total = entropy(sectors.flatMap(sector => sector.spectrum));
  const configurationEntropy = sectors.reduce((sum, sector) => sector.probability > 1e-14 ?
    sum + sector.probability * entropy(sector.spectrum.map(value => value / sector.probability)) : sum, 0);
  return { afterSite, sectors, entropy: total, numberEntropy, configurationEntropy };
}

export function boseChainEntanglement(source: BoseChainQuenchResult, sourceResultSha256: string,
  runId: string, computedAt: string): BoseChainEntanglementResult {
  if (!isBoseChainEntanglementSource(source) || !/^[a-f0-9]{64}$/.test(sourceResultSha256))
    throw new Error("Entanglement requires a verified four-site, N=2 open-chain quench");
  return { schema: "quantum-bose-chain-entanglement-result/v1", runId,
    source: { sourceRunId: source.runId, sourceResultSha256 },
    model: { sites: 4, particles: 2, boundary: "open", entropyUnits: "nats", partition: "spatial modes" },
    frames: source.rows.map((row, sampleIndex) => ({ sampleIndex, time: row.time,
      cuts: [1, 2, 3].map(afterSite => cut(source, row, afterSite, tracedSpectrum)) })),
    computedAt };
}

/** Source-bound validation recomputes from coefficient-matrix singular-value invariants. */
export function consistentBoseChainEntanglement(source: BoseChainQuenchResult,
  sourceResultSha256: string, request: BoseChainEntanglementRequest,
  result: BoseChainEntanglementResult): boolean {
  if (!isBoseChainEntanglementSource(source) || request.sourceRunId !== source.runId ||
      request.sourceResultSha256 !== sourceResultSha256 ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(result?.runId ?? "") ||
      !Number.isFinite(Date.parse(result?.computedAt ?? "")) ||
      result.schema !== "quantum-bose-chain-entanglement-result/v1" ||
      JSON.stringify(result.source) !== JSON.stringify(request) ||
      result.model?.sites !== 4 || result.model.particles !== 2 ||
      result.model.boundary !== "open" || result.model.entropyUnits !== "nats" ||
      result.model.partition !== "spatial modes" || result.frames?.length !== source.rows.length)
    return false;
  for (const [index, frame] of result.frames.entries()) {
    if (frame.sampleIndex !== index || !near(frame.time, source.rows[index].time) || frame.cuts?.length !== 3) return false;
    for (let part = 1; part <= 3; part++) {
      const actual = frame.cuts[part - 1];
      const expected = cut(source, source.rows[index], part, coefficientSpectrum);
      if (actual.afterSite !== part || actual.sectors?.length !== 3 ||
          !near(actual.entropy, expected.entropy) || !near(actual.numberEntropy, expected.numberEntropy) ||
          !near(actual.configurationEntropy, expected.configurationEntropy) ||
          !near(actual.entropy, actual.numberEntropy + actual.configurationEntropy)) return false;
      const eigenvalues = actual.sectors.flatMap(sector => sector.spectrum);
      if (!near(eigenvalues.reduce((a, b) => a + b, 0), 1) || eigenvalues.some(value => value < -1e-12 || value > 1 + 1e-12)) return false;
      for (let n = 0; n <= 2; n++) {
        const found = actual.sectors[n], reference = expected.sectors[n];
        if (found.particlesLeft !== n || !near(found.probability, reference.probability) ||
            found.spectrum?.length !== reference.spectrum.length ||
            found.spectrum.some((value, i) => !near(value, reference.spectrum[i]))) return false;
      }
      // Transpose each coefficient block to trace the other side of this same cut.
      const rightSpectrum = [0, 1, 2].flatMap(n => {
        const coefficients = matrix(source, source.rows[index], part, n);
        if (!coefficients.length) return [];
        const transpose = coefficients[0].map((_, column) => coefficients.map(row => row[column]));
        return coefficientSpectrum(transpose);
      });
      if (!near(actual.entropy, entropy(rightSpectrum))) return false;
    }
  }
  return true;
}
