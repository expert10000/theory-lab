# Chapter 51 spatial double well

This is a finite 1D companion to the Chapter 51 two-state well lens. Volume VIII
§51.5 introduces the localized-state reduction, §51.13 calls for independent
grid and box checks, and §51.26 gives the two-state anticrossing. The companion
uses the inspected `theory` revision
`48e2036ba7c7dd5c79d54749341a79d41770cbb7`. It is not a measured device
or a calibrated Rb87 potential.

The declared dimensionless Hamiltonian is

\[
H=-\frac12\frac{d^2}{dx^2}+0.3(x^2-1.5^2)^2-\frac{\delta x}{3},
\qquad m=\hbar=1.
\]

The physical solve has 241 points on `[-5,5]`, Dirichlet endpoints, and 5 or 9
recorded detunings across a user-selected span `±0.4` through `±4`. The
three lowest tridiagonal eigenvalues and the first two normalized real
eigenvectors are computed. Each record saves the potential, signed wavefunction,
probability density, energy, left/right half-line probabilities, residual,
normalization, overlap, and comparison values. The third energy marks the
first omitted level; its eigenvector is not presented as a recorded state.

The zero-detuning even and odd eigenstates define one fixed localized
left/right basis for the entire sweep. Projecting the spatial Hamiltonian into
that basis gives the comparison 2×2 matrix. This shares the form of the
existing Chapter 51 lens; its coefficients come from this declared potential,
so a prior unrelated two-level run is never treated as the same system. The
comparison reports the spatial and projected gaps, physical `P(x<0)`, projected
left occupation, and each spatial state's weight outside the fixed two-state
subspace. A 5% guide marks where any gap error, half-line probability error,
or subspace leakage exceeds its threshold. That threshold is a display guide,
not a transition or universal validity boundary.

Grid convergence compares 241 with 481 points at fixed `[-5,5]`. Box convergence
compares `[-5,5]` with `[-6,6]` at fixed spacing. Both checks cover every
saved detuning. The lab exposes their maximum energy shifts,
plus the largest state norm error, overlap, and residual. An independent SciPy
`eigh_tridiagonal` check reproduces all saved energies, eigenvector magnitudes,
and left probabilities.

Runs are saved with job/result hashes and exact source metadata. Reopening
recomputes the bounded scientific arrays, so changing and rehashing a result
does not pass. Scenes steps through the recorded detunings and produces a QVIS
scene for the selected sample. Each scene includes the saved potential and
both densities as verified scalar datasets; Math3D opens that selected scene.
The scene's 3D height and separate display rows are visual aids, not extra
spatial dimensions. They are explicitly labelled, with the unscaled numerical
arrays retained in the bundle.

## Fixed barrier panel

The next saved run type varies the quartic strength over exactly
`a = 0.20, 0.30, 0.45, 0.65`, with 5 or 9 detunings for each. It keeps the
same 241-point, dimensionless Dirichlet grid and gives each barrier its own
zero-detuning localized basis. Every saved barrier/detuning cell contains the
two spatial eigenstates, the third-level separation, projected 2×2 gap and
left probabilities, approximation errors, and separate grid and box energy
differences. The zero-detuning tunnel gap decreases across the four declared
barriers. This is a finite model result, not a universal monotonicity claim.

Barrier runs have a separate versioned schema and store, so existing saved
`spatial_double_well` runs continue to reopen with their original potential.
SciPy independently reproduces all 36 spectra, eigenvector magnitudes,
half-line probabilities, and per-cell convergence differences.

## Bounded localized-state dynamics

The dynamics run names one hash-verified barrier study, one of its four barrier
strengths, and one recorded final detuning. At zero detuning, its saved lowest
two signed eigenvectors form a left-localized initial state. The detuning is
switched once at `t = 0`, and the entire 241-point Dirichlet state propagates
under the final Hamiltonian. This is a sudden finite-grid quench, with no
detector or time-dependent device model.

The duration `T = pi / Δ₀` is one resonant transfer time for the selected
barrier's zero-detuning gap. A complex tridiagonal Crank–Nicolson solve records
49 densities and their physical half-line probability. The dashed comparison
is the fixed localized-basis 2×2 evolution integrated over the *same* half
line, so its curve is comparable with the spatial probability. The run saves
the initial amplitude, post-quench potential, exact source hash, norm and
post-quench energy at every frame, and the maximum left-probability change
when the internal timestep is halved. Reopen recomputes both resolutions and
refuses changed result or source bytes. Independent SciPy spectral evolution
checks representative resonance and detuned density frames.

## Verified Math3D playback

The saved barrier study opens one scene per selected barrier with 5 or 9
detuning frames. Each frame carries the recorded potential and two density
curves. The dynamics run opens one scene with all 49 density frames and a
persistent post-quench potential. Math3D's sample scrubber switches the
visible polylines without interpolating the data. Two timeline tracks retain
the spatial gap and ground-state left probability for the barrier study, or
the full-grid and projected left probabilities for dynamics.

The optional `quantum-scene/v2` `time.frameObjects` map binds each visible
curve to one frame identity. The scene bundle is verified before launch and
again on import. The source run and, for dynamics, its barrier ancestor are
rechecked on every scene construction. The scene stores scaled display
positions separately from unscaled saved potential and density values.
Each playback uses one density-height scale for all its frames so the visual
height changes are comparable while scrubbing.
Choose the updated Math3D checkout as the handoff target if an older installed
Math3D does not yet support `frameObjects`.

Checks:

```text
npm run typecheck
npm test
npm run verify:spatial-double-well-scipy
npm run verify:spatial-well-barriers-scipy
npm run verify:spatial-well-dynamics-scipy
npm run test:spatial-double-well-desktop
```
