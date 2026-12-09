# Chapter 51 spatial double well

In the desktop app, choose **Models → Two-level → Explore** and use the **Chapter 51
experiment trail** below the two-state lens to jump to each spatial study.
The later studies appear after their parent run has been saved. The trail
keeps the run chain visible and points back to its parent when a study is
not yet available.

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

## Finite-rate passage through the avoided crossing

A sweep run starts from the saved spatial ground state at the negative end of
one verified barrier study. For each of three fixed durations
`TΔ₀ = 1, 4, 12`, the detuning changes linearly to the positive end. Here
`Δ₀` is that barrier's zero-detuning tunnel gap. Midpoint Crank–Nicolson
propagates the 241-point Dirichlet state, while a midpoint unitary propagates
the fixed localized-basis 2×2 Hamiltonian under the same schedule. The
two-state initial condition is the normalized projection of the spatial
state; its retained weight is reported. Each rate saves 25 complex spatial
states, densities, half-line probabilities, energies, accumulated work,
instantaneous low-pair weights, and the 2×2 comparison curve.

The lab plots the finite-time full-grid and two-state half-line probabilities
together. Population outside the two lowest *instantaneous* spatial levels
shows when the moving state leaves that pair. The asymptotic Landau–Zener
exponential is labelled only as a guide; it is not substituted for the
finite-time 2×2 propagation. The selected frame shows the tilted potential
and density, and Math3D plays all 25 recorded frames in one verified scene
with one potential and one density curve per frame. The scene uses a fixed
density height scale across time and retains raw values in separate datasets.

The saved result records maximum norm error, energy–work residual
`E(t) − E(0) − W(t)`, change in `P(L)` on halving the internal timestep, and
change on refining 241 to 481 grid points. Work uses
`dW = −⟨x⟩ dδ / 3`; energy is not expected to remain constant under this
drive. Reopening recomputes the scientific arrays and verifies the barrier
ancestor hash. Independent SciPy banded propagation at half the timestep,
tridiagonal eigenspaces, and a matrix-exponential two-state calculation
check representative frames and the energy–work record. This remains a
finite 1D calculation, without a measured-device claim.

## Bounded forward–hold–return interference

One verified barrier study supplies the initial negative-detuning spatial
ground state and the endpoint Hamiltonians. The protocol sweeps to positive
detuning in `4/Δ₀`, holds there, then returns at the same rate. Nine fixed
hold durations are chosen so the *spatial endpoint gap times duration* spans
`0` through `2π` in steps of `π/4`. This phase coordinate is a protocol
guide, not a measured phase. Each hold saves 21 full complex-grid states and
densities: eight forward intervals, four hold intervals, and eight return
intervals. A fixed localized-basis 2×2 state follows the identical schedule.
Internal steps per recorded interval are fixed by barrier strength at
`64, 64, 128, 256` for the four saved strengths, keeping the longer
high-barrier passages within the declared convergence limits.

The lab shows the final `P(x<0)` fringe for the full grid and 2×2 model,
the selected hold's moving density and potential, and the relative phase
advance of the two endpoint eigenstate amplitudes during the hold. Phases
are wrapped to `[-π,π]`; their branch cut is a plotting convention. The
reported final population outside the lowest two levels uses the *returned*
negative-detuning eigenbasis. The model starts from the normalized
projection of the spatial initial state, and its retained weight is shown.
Differences between the curves therefore expose the limits of that fixed
two-state comparison for the declared barrier and sweep.

Every saved hold records norm, energy–work residual, halved-timestep
`P(x<0)` change, and 241-versus-481-grid change. During the positive-end
hold, detuning is fixed and work does not accumulate; during the passages,
`dW = −⟨x⟩ dδ/3`. Reopen recomputes all numerical arrays and verifies the
barrier ancestor hash. Independent SciPy banded propagation at half the
timestep checks three representative hold paths, endpoint relative phase,
densities, and the 2×2 transfer. Math3D plays the selected hold's 21 saved
potential/density pairs in one source-bound QVIS scene. This is a finite 1D
coherent calculation, with no measured-device claim or decoherence model.
The playback scrubber uses recorded sample order; the zero-duration hold has
several distinct saved protocol frames at the same physical time. Exact
physical times remain in the scene's `physical-times` dataset.

## Bounded rate–hold interference map

The map fixes the reference barrier at `a = 0.30` from one hash-verified
barrier study. It runs the same forward–hold–return protocol at passage
durations `TΔ₀ = 1, 4, 12`, each with the nine endpoint hold phases from
`0` through `2π`. Each of the 27 cells saves 21 full-grid probability
densities, half-line probabilities, energies, accumulated work, and the
finite-time 2×2 prediction. Complex amplitudes are recomputed for scientific
verification, while the map stores density frames instead of repeating the
larger single-rate complex-state archive.

For every rate, the lab compares full-grid and projected final `P(x<0)`
over all holds. Its sampled fringe visibility is
`(max P − min P)/(max P + min P)` over the nine recorded points; the
corresponding range is saved separately. Each cell records the absolute
2×2 error, phase advance, final population outside the returned
negative-detuning lowest pair, and peak population outside the two
instantaneous levels across the saved frames. This distinguishes weak fringe contrast,
two-state error, and higher-level population without treating any one of
them as an inferred decoherence measurement.

Internal steps per recorded interval are `32, 64, 192` for the three rates.
Each cell separately saves the maximum norm error, driven energy–work
residual, halved-timestep change in `P(x<0)`, and 241-versus-481-point
grid change. Reopen verifies both map and barrier hashes and recomputes all
saved scientific values; a process-local digest cache only avoids repeating
that computation for the same already-verified bytes. Selecting a cell opens
its 21 saved potential/density pairs in Math3D. Playback uses sample order
as its strict axis and retains exact physical times separately, including
the repeated timestamps in the zero-duration hold. This remains a finite
1D calculation, without a measured-device claim.

## Fixed-basis multilevel check

The saved rate–hold map can launch a separate, source-bound multilevel
benchmark. It builds the first six zero-detuning eigenfunctions on the same
241-point Dirichlet grid, then projects the spatial Hamiltonian into fixed
2-, 4-, and 6-level subspaces. Each reduced state starts from the normalized
projection of the map's negative-detuning ground state and follows the same
midpoint sweep schedule with unitary Cayley steps. All nine hold times at
each of the three rates save final left probabilities and absolute errors
against the full grid. The existing Chapter 51 2×2 prediction remains a
separate reference; the fixed-basis two-level calculation need not coincide
with its localized-basis approximation.

For the middle hold phase, `π`, at each rate, the benchmark replays the full
complex-grid path and saves 21 fixed-basis level populations alongside the
2/4/6-level paths, hold-phase advances, norms, and initial projection
weights. The full-grid densities and phase must reproduce the parent map.
Each reduced path checks norm, halved timestep, and 241-versus-481-point
grid convergence. Basis orthogonality and eigen residuals are checked before
propagation. A fresh process verifies both ancestor hashes and recomputes
the saved values on reopen. Independent SciPy eigenvectors and exact matrix
exponentials check selected paths and final fringe points.

The lab overlays the return fringes and level populations, and opens a
verified Math3D scene with the selected rate's potential/density playback
beside fixed-basis probability curves. Higher fixed-basis weights should
not be interpreted as instantaneous excited-state populations. Differences
among truncations diagnose approximation error; they do not uniquely
assign its physical cause. This is a finite 1D calculation, without a
measured-device claim.

## Moving instantaneous low pair

A second source-bound benchmark starts from the verified fixed-basis result
and follows the two lowest *spatial* eigenstates as detuning changes. It
aligns eigenvector signs continuously and propagates the two amplitudes
with the instantaneous energies and the basis connection. For real modes,
the off-diagonal connection is obtained from the spatial Hamiltonian via
`A01 = −(dδ/dt)⟨φ0|x|φ1⟩/[3(E1−E0)]`; the effective two-state Hamiltonian
is `diag(E0,E1) − iA`. The connection reverses sign on the return passage
and vanishes during the hold. Exact two-state midpoint exponentials keep
the retained pair normalized. This calculation retains two modes; it does
not include actual transitions to higher instantaneous states.

All three passage rates and nine saved holds compare final `P(x<0)` and
hold-phase advances against the full grid, the older localized 2×2 model,
and the fixed 2/4/6-level benchmark. The `π` hold at each rate saves 21
moving-pair densities, ground and excited spatial mode densities, mode
weights, and probabilities. For each of these three paths the benchmark
checks norm, halved timestep, 241-versus-481-point grid, and artificial
eigenvector-sign flips. Reopen verifies the fixed, map, and barrier source
hashes and recomputes all numerical values. Independent SciPy tridiagonal
eigenvectors and matrix exponentials reproduce all 27 returns, phases,
and three density paths.

The Lab plots the moving return fringe and changing mode shapes. Math3D
plays 11 evenly selected frames from each 21-frame saved path, alongside
the tilting potential, full-grid density, and moving-pair density; this
respects the QVIS dataset bound. For the `±2` detuning source, the slow
`π`-hold result is `P(L)=0.594` on the full grid, `0.457` in the old 2×2
model, and `0.609` in the moving low pair. The remaining difference is a
model error, not a detector or measured-device observation. This remains a
finite 1D calculation.

## Coherent return pathways

The saved moving-basis benchmark can launch a source-bound accounting of the
full-grid return. For each of the 27 rate–hold cells, the solver replays the
complex spatial state and projects it onto the first six zero-detuning fixed
eigenfunctions from the multilevel benchmark. The left projector in that
basis yields low-pair and higher-level diagonal terms plus low–low,
low–higher, and higher–higher coherent cross terms. Their sum is the left
probability of the projected six-mode wavefunction. A separately saved
residual is the exact full-grid left probability minus that projected
quantity; it includes omitted amplitudes and their cross terms and is not
itself a population.

All 27 final decompositions are saved. The three `π`-hold cells also save
the decomposition at every one of the map's 21 time samples. The solver
checks full-grid density replay, direct projection against the projector
matrix identity, reconstruction, norm, and invariance under fixed-mode sign
changes. Reopen checks the moving, fixed, and map hashes and recomputes the
scientific values. The Lab plots signed contributions at the selected time;
Math3D plays the tilting potential and density beside contribution tracks.
Mode-relative phases are basis-convention dependent and are omitted when
either contributing mode has negligible weight. This is a finite 1D
calculation, without a measured-device claim.

## Barrier–rate validity atlas

The saved reference rate–hold map launches a four-barrier atlas at
`a = 0.20, 0.30, 0.45, 0.65`. Each barrier uses passage times
`TΔ₀ = 1, 4, 12` based on its own zero-detuning tunnel gap and the same
nine hold-phase guides. This yields 108 finite-time full-grid and localized
2×2 return probabilities, absolute errors, fringe ranges, final population
outside the returned low pair, and the barrier's third-level separation.
The `a=0.30` row must replay the earlier saved map exactly.

Every cell checks conditional norm and driven energy–work balance, then
repeats propagation with a halved step, a 481-point grid, and a wider
Dirichlet box. The strong-barrier slow passages use additional internal
steps, up to eight times the reference count at `a=0.65` for a `±3`
detuning span, because the longer sweep exposed a larger time-discretization
error at the original setting. Each barrier–rate pair saves all 21 potential and density
frames for the `π` hold. The Lab displays a 4×3 atlas with nine hold-error
swatches per tile and a selectable return fringe. Math3D plays the selected
`π`-hold path; reopen verifies map and barrier hashes and recomputes the
atlas. Error colors describe this bounded calculation only, not a measured
device or an asymptotic Landau–Zener fit.

## Shaped forward and return passages

At the reference barrier `a=0.30`, a third source-bound study compares
linear, cosine-eased, and cubic smoothstep detuning passages. Both shaped
profiles start and end at zero ramp slope; all three retain the same
detuning endpoints, total passage time, and nine hold-phase guides at the
three established rates. This gives 81 finite-time full-grid and localized
2×2 return points. The linear row must replay the earlier saved map.

The propagator evaluates the declared detuning profile at each internal
step boundary, uses their average in its Cayley step, and accumulates drive
work from the actual detuning increment. Every point checks norm,
energy–work balance, halved timestep,
and 241-versus-481-point grid convergence. For each shape and rate, all 21
`π`-hold potential and density frames are saved. The Lab overlays three
return fringes and shows the selected detuning schedule; Math3D plays its
verified density and potential. Reopen checks the map and barrier hashes
and recomputes the numerical result. These are control-profile comparisons
in a finite 1D calculation, without a measured-device claim.

## Bounded discrete pulse search

The saved shaped-crossing grid can launch a deterministic, source-bound
search over its 81 declared shape–rate–hold schedules. The fixed score is
`P(x<0) − 0.25 × final population outside the returned low pair`; ties
choose shorter total duration, then the original candidate order. The
entire ranked candidate table and winning control are saved. This is a
finite enumeration, with no claim of an optimum outside the declared grid.

The winner's complex full-grid state is propagated again under its exact
schedule. Its 21 saved density, left probability, norm, energy, and work samples
must replay the shaped source endpoint (and its full path when the winner
has a `π` hold). The winner also checks halved timestep and a 481-point
grid, including the final outside-low-pair value. The Lab plots all 81
candidates in return-versus-leakage space, lists the leading schedules,
and scrubs the winning density. Math3D plays its verified potential and
density. Reopen checks shaped, map, and barrier source hashes and recomputes
the selected result. This remains open-loop finite 1D control, without a
calibrated or measured-device claim.

## Bounded sensitivity of the selected pulse

The saved pulse search can launch a nine-cell sensitivity grid with barrier
offsets `Δa = −0.03, 0, +0.03` and detuning offsets
`Δδ = −0.15, 0, +0.15`. Each cell reuses the winning shape, passage time,
and hold time. The physical detuning path is shifted by its declared
offset and the barrier stiffness is changed by `Δa`. The calculation
reports two preparation conventions: the original nominal ground state
held fixed, and a ground state prepared anew for the perturbed starting
Hamiltonian. This separates initial-state sensitivity from pulse-response
sensitivity without claiming either is a device noise distribution.

Every cell saves final left probability and population outside its own
perturbed low pair for both preparations, the fixed-state left-probability
track, and 21 re-prepared potential and density frames. Both paths check
norm and driven energy–work balance; the re-prepared path also checks
halved timestep and a 481-point grid. The center must replay the source
winner. The Lab heatmap selects a cell, compares both time tracks, and
shows its density; Math3D plays the selected verified cell. Reopen checks
the pulse, shaped, map, and barrier hashes and recomputes all values.
This remains a finite 1D sensitivity calculation, without a calibrated
uncertainty distribution or measured-device claim.

An independent SciPy tridiagonal eigensolve and banded time propagator
replay all nine cells for both initial-state conventions at twice the saved
substep resolution. It checks all recorded left probabilities, the
re-prepared spatial densities, final low-pair leakage, and normalization.

For a selected offset cell, **Compare both preparation densities in Math3D**
replays the nominal preparation from the verified source chain, checks its
21 left-probability samples against the saved track, and opens both densities
on separate rows with the same scale. The existing playback still shows the
tilting potential with the re-prepared density.

## Coherent return fidelity

A separate saved study replays all 81 shaped rate–hold controls and the nine
offset cells. It compares half-line return probability with the global-phase
invariant overlap `F = |<initial state|final state>|²`. For nominal candidates,
the target is the saved negative-detuning ground state at the returned
Hamiltonian. In an offset cell, the fixed-preparation target remains that
nominal state; the re-prepared target is the ground state of that cell's
perturbed starting Hamiltonian. The two targets are explicitly different.

The study saves 81 fidelity and probability pairs and both fidelity values
for each offset. Every fresh propagation checks norm, energy–work balance,
and the saved parent probabilities and leakage. Its own result and all parent
hashes are checked on reopen. The Lab scatter plot shows that a large
`P(x<0)` does not by itself establish coherent return to the initial state.
This remains a finite 1D calculation, not measured fidelity.

## Phase-resolved return pathways

The coherent-fidelity run can launch a separate three-path projection:
the earlier pulse-search winner, the highest-fidelity control, and a
distinct control with a large `|P(x<0)−F|` gap. Each saves 21 full-grid
density frames and coefficients in the lowest two eigenstates of the
*returned* Hamiltonian. The half-line projector yields a diagonal
low-pair term and a signed interference term. Their sum is checked against
the half-line probability of the reconstructed low-pair wavefunction.
The remaining full-grid difference includes higher-mode cross terms and
is not itself a population.

Ground and excited weights, outside-low-pair weight, and a sign-invariant
interference-product phase accompany each frame. The phase is undefined
when either participating weight is negligible. Reopen checks every
ancestor hash and recomputes the paths. Norm, energy–work, source replay,
projector identity, and eigenvector-sign invariance gate the saved result.

## Asymmetric forward and return passages

The saved phase study launches a bounded `3 × 3 × 9` control map. It keeps
the pulse-search winner's declared detuning shape, while the forward and
return passage durations independently use `TΔ₀ = 1, 4, 12`. The nine
existing hold times remain fixed. For every cell, the full 241-point
wavefunction and the localized 2×2 model follow the same finite schedule.
The result saves final `P(x<0)`, return-to-start fidelity, low-pair leakage,
and norm and energy–work diagnostics. All symmetric cells must reproduce
the corresponding shaped-crossing source result.

Three `π`-hold paths—fast/slow, middle/middle, slow/fast—also save 21
potential and density frames and check halved timestep and 481-point-grid
changes in both `P(x<0)` and fidelity. The Lab compares the nine hold
fringes for a selected rate pair and scrubs these detailed paths. Math3D
opens the selected verified path with a common density scale, potential,
and full-grid versus 2×2 probability tracks. Reopen checks all ancestor
hashes. This remains a finite 1D calculation, not calibrated pulse control.

## Hold detuning with connector ramps

The asymmetric-return run opens a bounded `3 × 3 × 9` hold-detuning study.
It uses the selected passage shape, the three saved symmetric passage rates,
and hold detunings `0.75`, `1`, and `1.25` times the positive passage endpoint.
At each detuning, nine flat-hold durations span the same `0` to `2π` guide
using that detuning's spatial low-pair gap. Two explicit linear connectors
move between the passage endpoint and the hold. Each connector takes one
quarter of the passage duration; at the center detuning its duration is zero
and the result must replay the earlier shaped run.

Every endpoint saves coherent return fidelity, physical and localized 2×2
left probabilities, returned-low-pair leakage, hold-phase advance, total
duration, norm error, and energy–work residual. Three rate-4, π-hold paths
save 25 density and potential frames with grid and timestep refinement.
The Lab scrubs those paths and sends one verified scene to Math3D. Reopen
checks the asymmetric, pulse, shaped, map, and barrier source hashes.
This is a finite 1D calculation; no calibrated control is claimed.

## Source-bound control tradeoff atlas

The saved hold-detuning study can build an atlas of 243 previously verified
nominal controls: 81 shaped, 81 asymmetric, and 81 hold-detuning schedules.
It compares coherent return fidelity and physical `P(x<0)` to returned-low-pair
leakage and total duration. Nondominance means no other saved control is
at least as good in all four declared directions and better in one; exact
ties favor the earlier index. This is a finite candidate comparison, not
an optimal-control claim. A six-pulse shortlist uses only nominal values:
high fidelity by family, shortest qualifying high-fidelity duration, high
left probability, and low leakage, with a deterministic fallback.

Every atlas point retains its source control indices and hash chain. A
selected point replays its full-grid schedule, checks fidelity, `P(x<0)`,
leakage, and duration against the saved endpoint, and opens a verified
potential/density scene in Math3D. The Lab plots duration against fidelity
with family color, `P(x<0)` marker size, leakage opacity, and nondominated
outlines. The result remains a finite 1D calculation.

## Six-pulse offset challenge

The atlas's six nominally selected controls are evaluated on the earlier
`3 × 3` barrier–detuning offsets. Every cell runs both a fixed nominal
ground-state start and a ground state re-prepared for the perturbed
Hamiltonian. Passage times, flat-hold times, and connector times stay fixed;
the detuning schedule shifts with the detuning offset. Each candidate saves
all 18 fidelity, `P(x<0)`, and low-pair-leakage outcomes, with the worst and
unweighted nine-cell mean fidelity reported separately for each preparation.

For each candidate, the worst re-prepared cell saves a 21- or 25-frame
spatial density path. It checks halved timestep and 481-point-grid changes
in `P(x<0)` and target fidelity before Math3D playback. All 108 paths check
norm and energy–work balance, and the zero-offset cell must replay its atlas
source. Reopen checks the atlas and ancestor source hashes. These nine cells
are a finite parameter set, not a noise distribution or calibrated device.

## Timing sensitivity and constrained finalist comparison

Three controls selected from the six-pulse shortlist are replayed on a
declared `3 × 3` passage-time and hold-time grid, with factors 0.9, 1, and
1.1. All 27 endpoints save target fidelity, `P(x<0)`, returned-low-pair
leakage, duration, norm and energy–work diagnostics, plus halved-timestep
and 481-point-grid differences. The nominal center must replay its saved
atlas and shortlist values. Three center paths retain density playback.
The factors are a finite timing set, not a jitter distribution.

The constrained selection freezes a rule before held-out evaluation:
worst re-prepared fidelity at least 0.8, worst leakage at most 0.3, and
nominal duration at most 120. Among qualifiers, the largest worst-cell
fidelity wins, with shorter duration and lower atlas index as tie breaks.
If no control qualifies, the saved result says so. The selected control
and the previous pulse-search winner are then evaluated at four midpoint
barrier–detuning offsets not used for selection. Both nominally fixed and
re-prepared starts are recorded, together with representative densities,
target fidelity and overlap phase. A fresh run rechecks source hashes and
recomputes the result on reopen.

The Lab aligns those two representative paths by *protocol progress* and
uses one density scale. Their physical times remain distinct. Its Math3D
scene plays 11 common progress samples with fidelity and phase tracks; the
exported read-only `.qscene` bundle links the result and ancestor hashes.
SciPy independently propagates the saved finalist schedules on the Lab's
`[-3,+3]` detuning span and checks
endpoints, representative density and phase, grid, box, and timestep
refinement. This remains a finite 1D calculation, not an optimal-control
or measured-device claim.

## Source-linked finalist hold fringes

Saved-run verification now shares a checked ancestor within one top-level
run, get, or list operation. A later operation reads every file again, so
source mutation remains detectable. This reduces repeated traversal of the
deep Chapter 51 source graph without trusting a persistent process cache.

The selected control, if one qualifies, and the previous pulse winner each
run at nine fixed hold-duration factors `0.80, 0.85, …, 1.20`. Five declared
potential cells comprise the nominal point and four previously held-out
barrier–detuning midpoints. This saves 90 full-grid endpoints when both
finalists exist, or 45 for the honest no-qualifier case. Each endpoint
records coherent return fidelity, physical `P(x<0)`, low-pair leakage,
duration, complex low-pair coefficients, and norm and energy–work errors.
The factor-one endpoints must replay the earlier atlas and held-out runs.
Three density paths per finalist check halved timestep and 481-point-grid
changes before they are retained for later playback.

A separate saved feature run extracts `max(F)−min(F)`, the earliest sampled
maximum, and the contiguous half-height width around that maximum. A width
is **censored** when the nine-point range does not bracket both crossings;
it is never presented as a measured fringe width. The low-pair
interference phase is the argument of `conj(c₀)c₁⟨ϕ₀|Π_L|ϕ₁⟩`, invariant
under independent eigenvector sign flips. It is undefined when that
product's magnitude is at most `10⁻⁸`, and is unwrapped only within
consecutive defined samples. The Lab plots both saved curves and these
features for a selected offset. These are finite control samples, not a
jitter distribution or calibrated device.

The Lab can now scrub the three representative saved paths per finalist:
nominal center, each finalist's worst held-out center, and nominal 1.20×
hold. It plots their densities on one scale. The verified Math3D scene
plays 11 common **protocol-progress** samples for a chosen path, with
potential, density, return-fidelity, and left-probability tracks. The two
controls can have different physical times or even different worst cells;
the scene names each offset and does not equate those times. Scene export
and handoff recheck the fringe result and all source hashes before launch.

An independent SciPy solver replays all 90 saved endpoints and six density
paths for the qualifying case. It checks norm and return probabilities,
then refines timestep, grid, and box for the representative paths. A
separate saved transient-level study replays those six paths and projects
every recorded state onto the **instantaneous** lowest two eigenmodes.
It records `P₀(t)`, `P₁(t)`, `P≥₂(t)`, and the maximum `P≥₂` among recorded
frames. This maximum is not a bound between samples. The final projection
must agree with the saved fringe endpoint, while every frame must replay
its density, norm, and energy–work record. The Lab plots these populations
beside the density scrubber, so transient higher-level occupation is not
confused with final leakage.

Checks:

```text
npm run typecheck
npm test
npm run verify:spatial-double-well-scipy
npm run verify:spatial-well-barriers-scipy
npm run verify:spatial-well-dynamics-scipy
npm run verify:spatial-well-sweep-scipy
npm run verify:spatial-well-interference-scipy
npm run verify:spatial-well-interference-map-scipy
npm run verify:spatial-well-multilevel-scipy
npm run verify:spatial-well-moving-basis-scipy
npx tsx --test tests/spatial-well-pathways.test.ts
npx tsx --test tests/spatial-well-validity-atlas.test.ts
npx tsx --test tests/spatial-well-shaped-crossings.test.ts
npx tsx --test tests/spatial-well-pulse-search.test.ts
npx tsx --test tests/spatial-well-pulse-robustness.test.ts
npx tsx --test tests/spatial-well-return-fidelity.test.ts
npx tsx --test tests/spatial-well-return-phase.test.ts
npx tsx --test tests/spatial-well-asymmetric-return.test.ts
npx tsx --test tests/spatial-well-hold-detuning.test.ts
npx tsx --test tests/spatial-well-control-atlas.test.ts
npx tsx --test tests/spatial-well-shortlist-robustness.test.ts
npx tsx --test tests/spatial-well-timing-sensitivity.test.ts
npx tsx --test tests/spatial-well-robust-selection.test.ts
npx tsx --test tests/spatial-well-robust-comparison.test.ts
npx tsx --test tests/bounded-study-verification-graph.test.ts
npx tsx --test tests/spatial-well-finalist-fringes.test.ts
npx tsx --test tests/spatial-well-fringe-features.test.ts
npx tsx --test tests/spatial-well-fringe-playback.test.ts
npx tsx --test tests/spatial-well-transient-levels.test.ts
npm run verify:spatial-well-pulse-search-scipy
npm run verify:spatial-well-pulse-robustness-scipy
npm run verify:spatial-well-finalists-scipy
npm run verify:spatial-well-finalist-fringes-scipy
npm run test:spatial-double-well-desktop
```
