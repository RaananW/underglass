# Current verification and compatibility matrix

**New installed-browser qualification (2026-10-12):** exact CDP
Chrome157.0.8100.0 / `@799dbe91dfe8604f0327d070ecd6d2792a7d3d63` passed fresh
showcase and finite native/ordinary-DOM source-and-packed-package task pilots
on React18/19 at DPR1/2. [Results and exact scope](private-release.md#newly-installed-canary-qualification-2026-10-12)
include current owning pixels, original native interaction, rollback/reentry,
disposal and a short GPU-motion capture-reuse window. This new automated result
does not reinterpret prior8099 independent acceptance or qualify the full
browser suite, manual accessibility/IME, physical displays or performance budgets.

## Experimental build-time CSS compiler (2026-10-12)

Initial implementer snapshot (superseded for current compiler numerics by the
conformance proof below):
`evidence/compiler/run-1d1014ff-d40f-4dab-b65a-024f5663f284`
passes packed-component Vite and webpack production builds, including default
minification, local/package Sass partials, configured PostCSS and CSS Modules.
Both native fixtures use the exact 8100 browser/revision above on React19.3.0.
They verify original input/Save interaction, current glyph/motion pixels,
capture reuse, exclusive animation ownership, later-authored declarations,
rollback/reentry, reduced motion and zero owned resources on disposal.
Injected invalid WGSL and synthetic absent-WebGPU cases are labelled refusal
tests, not physical device-loss evidence. Each bundler's generated GPU/native
sampler comparison covers 24,068 cases with maximum absolute error
0.0000171661376953125.

The same fresh physical execution tree passes 49 existing units and 54 selected
animation/recovery/runtime browser cases. The frame assertion uses the runtime's
returned bounded interval, excluding its setup projection draw; recovery uses
the isolated development URL rather than the retained server. Earlier failed
runs remain failed evidence, not relabelled passes.

Separate frozen-input release run
`evidence/phase14/run-16cf8fd2-d760-4c3a-9bf2-5ba5b1d75452` passes all 30 commands
across actual React18.3.1/19.3.0: units, types, public consumers, all ten built
pages and source/packed native task lanes at DPR1/2. Both new library archives
are 54,496 bytes/28 members, SHA256
`8b84a05612bff3db51f1faf8f54b12d8c3d56b4f3a35d02d3a3357b43ff0309a`.
The added build-only outputs intentionally differ from the historical
25-member package; runtime root exports remain unchanged. This matrix does not
qualify a React18 compiled-component fixture.

WICG readback remains proposal revision
`5fb3df86d84de598c7f0fcfc5ee53de1df067e7d`, committed 2026-10-09.
The current explainer retains `content=drawable`, pre-transform snapshots and
separate native geometry synchronization. The Chromium hotlist's HTTP readback
exposes only its client shell; no new issue status or landed revision was
verified in this readback.

This is implemented experimental scope, **not independent technical acceptance**,
a full browser-suite rerun, universal CSS/preprocessor equivalence, a speedup,
manual accessibility/hardware qualification or publication.
[Compiler contract and reproduction](../../packages/css-compiler/README.md).

### Expanded CSS conformance proof

Final implementer run
`evidence/compiler/run-3d847357-8d71-4f15-9e1c-9b0c66992978` passes 124 compiler
tests: four original groups plus 48 accepted and 72 refused named stylesheet
cases. Each accepted case is compared against an actual ordinary CSSAnimation,
not just another generated sampler. Both minified production bundler fixtures
pass 3,080 browser matrix/opacity comparisons and 297,974 actual GPU/native
sampler samples each; maximum absolute GPU/native error is
0.00003814697265625. These are time samples of 48 synthetic stylesheets, not
297,974 distinct components or a broad third-party integration certification.

The corpus includes shorthand/longhand ordering, selectors/Modules, complete
multi-frame motion, timing/directions/iterations, segment easing and invalid or
unsupported constructs. It exposed invalid CSS number acceptance, long-delay
precision loss and sharp-endpoint GPU reciprocal/cubic precision differences.
The parser rejects invalid syntax; generated normalization removes delays and
whole cycles in double precision and uploads bounded phase; mirrored cubic
evaluation avoids endpoint cancellation. Sampling still executes in generated
WGSL, not authored-CSS parsing or runtime shader generation.

Native CSS tolerances remain 0.02 CSS pixels for translation and 0.0005 for
matrix coefficients/opacity. The tested browser snaps a 0.001ms start seek to
zero progress in the sharp cubic case; final reports retain requested time,
actual currentTime, computed progress, transform and opacity as clock
diagnostics. Independent interpolation assertions use 0.01ms boundary
neighborhoods, not a claim of one-microsecond CSS equivalence. GPU/native
sampler comparisons retain +/-0.001ms samples. Earlier mismatches remain failed
evidence; thresholds were not widened.

Both real React19 package/local Sass/PostCSS/Modules fixtures retain original
input/Save, exclusive ownership, 22,765 changed motion pixels and 2,492 changed
glyph pixels, capture reuse, reduced motion, restoration/reentry and zero owned
resources on disposal. The same final tree passes 49 runtime units and 54
selected existing browser regressions, plus public types and production builds.

Fresh frozen-input release run
`evidence/phase14/run-d13063d9-a887-4920-b483-7dabd6ce246a` passes all 30 commands
across physical React18.3.1/19.3.0 source/public-consumer/packed native task lanes
at DPR1/2, with `inputsUnchanged` and `sourceUnchanged` true. Both current
archives are 54,524 bytes/28 members, SHA256
`97e1b159429d17cca9641f9d2b15c664a103112cb7c76c6db47485bfed2ac8cb`.
The earlier 54,496-byte archive qualifies only its initial source snapshot.
The compiled-component fixture itself remains React19. Actual browser and
upstream access limits remain those stated above. Independent technical
acceptance, persistence and broader/manual/performance gates remain separate.

## Experimental worker compositor

**Final implementer proof (2026-10-12):** fresh physical React19 run
`evidence/worker/run-e6ad7500-4027-4336-9057-cc24eff7a715` passes functional,
fault/lifecycle and all 18 isolated benchmark cells. React18 functional run
`evidence/worker/run-0d130f15-70ee-450c-a20e-d35f5caa5969` passes the same
bounded functional/fault gates, without benchmark cells. Actual runtime peers
were read before application assertions: React/ReactDOM19.3.0 and React18.3.1 /
ReactDOM18.3.1-next-f1338f8080-20240426. Both reports retain 38 unchanged scoped
source/input hashes and closed owned browser/server helpers.

CDP identifies Chrome157.0.8100.0 /
`@799dbe91dfe8604f0327d070ecd6d2792a7d3d63`, launched with explicit
`CanvasDrawElement,ElementCanvasTransform`, experimental-web-platform and
automation flags. The host is macOS kernel25.6.0 / arm64 / Apple M2 Pro.
The final benchmark ran after the other owned validation helpers closed;
external machine activity was not controlled.

Both worker runs and the two physical release lanes built the same
66,830-byte / 33-member child archive, SHA256
`65119c3b19f46ee87e1a50f93cc1c9939199346fe6598db99ed236ad46193205`.
The literal capacity8 worker program is 22,572 bytes, SHA256
`4d1e72b4331844aec1211cb2aa9cc58a78e8e74710360aad785d78065d3fc2ae`.
It is generated before bundling, not synthesized by the worker runtime.
These package identities supersede earlier implementer snapshots only for the
current worker source; historical accepted package identities remain unchanged.

### Functional and regression scope

The worker retains GPU through supported React content/decorative updates,
reduced motion, forced colors and live CDP-emulated DPR changes. It verifies
owning input glyph changes of 961 / 3,141 pixels at DPR1/2, decorative motion
changes of 84,700 / 338,800 pixels and a 42,038-pixel ripple delta. Original
trusted input/Save, current native hits, value/focus/selection rollback and
reentry remain intact. Live DPR1 -> 2 and 2 -> 1 at an unchanged viewport produce
2,543 / 8,589 changed glyph pixels with current native interaction and GPU mode.
This is emulation, not physical-display qualification.

In the settled DPR1 animation window, worker draw submissions advance 7 -> 31
while captures remain 103 -> 103 and actual App renders 11 -> 11. Production
Profiler callbacks are not used as render evidence. Screenshots retain the
original caret rather than causing native invalidation through caret hiding.
All accounted main/worker resources reach zero after healthy disposal.
Source-boundary refusals, admission cancellation, concurrent disposal, synthetic
visibility/device loss and delayed stop/retry also pass. Genuine worker crashes,
never-returning GPU fences and hardware hangs remain unqualified; stop timeout
reports retained cleanup-pending resources, not successful restoration.

Current release run
`evidence/phase14/run-fa1bd7e6-df0b-43d0-b3f0-db56385ebe4c` passes all 22
build-only commands on physical React18/19: source units/types, all ten
production pages, library/declarations/actual pack, strict Bundler/NodeNext
public consumers, safe root import and production consumers. Inputs and source
remain unchanged; the runtime root still has 13 exports. This lane does not
claim native browser coverage.

Current compiler run
`evidence/compiler/run-88193d70-3a68-4b59-93ef-b2f785857575` passes 124 compiler
cases and actual minified Vite/webpack installed-package/local
Sass/PostCSS/Modules fixtures. Each bundler passes 48 accepted stylesheet
cases, 297,974 GPU/native samples (maximum error0.00003814697265625) and 3,080
browser CSS comparisons, with 2,492 glyph and 22,765 motion pixels.
The 54 selected existing animation/recovery/runtime browser regressions passed
in `evidence/compiler/run-120444fd-1f06-4544-a21f-73a37b4b69e7`; their main
runtime/compiler inputs remain unchanged by the final worker timing correction.
This is not a full browser-suite, React18 compiled-component or webpack-worker
qualification.

### Matched benchmark

The same eight-layer App with seven decorative opacity animations runs in
CSS/WAAPI CSPA DOM fallback, existing main-thread CSPA and worker CSPA.
The CSS baseline includes CSPA's DOM bookkeeping; it is not an independently
unadopted application. Three rotated repetitions use 500ms warmup and a
2-second measurement window. Contention adds a React update every80ms plus
45ms synchronous main-thread work.

Pooled median / p95 in milliseconds, rounded to one decimal:

| Route | Main-thread load | Main rAF | Worker rAF | JS draw-submission work |
| --- | --- | --- | --- | --- |
| CSS DOM fallback | No | 16.7 / 16.7 | N/A | N/A |
| Main CSPA | No | 16.7 / 16.7 | N/A | 0.2 / 0.3 |
| Worker CSPA | No | 16.7 / 16.7 | 16.7 / 16.7 | 0.1 / 0.2 |
| CSS DOM fallback | Yes | 16.7 / 33.4 | N/A | N/A |
| Main CSPA | Yes | 16.7 / 33.4 | N/A | 0.2 / 0.3 |
| Worker CSPA | Yes | 16.7 / 33.3 | 16.7 / 16.8 | 0.1 / 0.2 |

Worker intervals now measure actual rAF callbacks and retain gaps across
snapshot publication; they do not mix publication draws into rAF samples or
reset timing on each capture. Each worker cell verifies that its summed interval
span covers the measured duration within a 250ms boundary allowance; actual
span differences are below14ms. Earlier worker measurements, including
`run-0bde9bc6-7ecd-47db-a01e-5d25fa7e8af6`, omitted publication-crossing gaps
and are superseded for cadence conclusions, not relabelled current proof.

Idle captures/uploads are zero in every route. Contended main CSPA records
192 captures/192 uploads in each repetition; worker CSPA records 200 captures
and 192 uploads in each. CSS records neither. Before/after statistics are not
an atomic capture/upload transaction, so this difference is not evidence of
lost images or fewer captures. Dirty native paint currently captures all layers.
App render deltas are CSS24/24/25, main25/25/25 and worker25/25/25; timed windows
are not identical fixed-update-count experiments. Worker texture accounting is
540,800 bytes at benchmark DPR1, not browser/driver/RSS memory.

The supported conclusion is **worker scheduling continuity under this synthetic
main-thread load**. rAF is not physical presentation; CSS compositor animation
cadence was not measured. Draw counters include publication submissions, not
unique displayed frames. Coarse JS submission timings are not GPU execution or
strictly equivalent engine work. No input-to-photon latency, complex-CSS speedup,
general performance superiority or production budget is established.

The WICG proposal was rechecked at
`5fb3df86d84de598c7f0fcfc5ee53de1df067e7d`, committed
2026-10-09T22:49:17Z. The Chromium hotlist still exposes its client shell;
no new landed fix or current issue status was verified. Browser functional
proof, not proposal/issue labels, supports this bounded experiment.
[Setup, source boundaries and lifecycle](../worker.md).
The owner authorized commit/push after documentation on 2026-10-12. Persistence
does not confer independent acceptance. Manual accessibility/IME, physical
displays/loss, WebGL2, production budgets, hosting/license/publication and
historical integrity exceptions remain separate or open. Named raw runs above
are ignored local evidence, not committed or published downloads; the scripts
and this bounded summary provide the repository's reproduction contract.

**Current accepted checkpoints (2026-10-11):** bounded structural/native editing/
viewport/admission repair at `cfa9df73`, external axis-aligned scroll/native
content-origin correction at `ab598c00`, and selected Phase13 task workspace/
diagnostics at `12f13661`. These qualify the measured current Canary157 route,
not historical154, physical display, arbitrary CSS or release readiness.
The [open-issues register](../open-issues.md) records remaining gates and exceptions.
Historical phase results below retain their original source/browser scope.
Current Phase13 no-flags/default DOM cases leave GPU disabled; they do not prove
native methods absent on157. Intentional clip-dropping admission refusal is a
separate functional negative gate.

[Phase14 private engineering](private-release.md) is started, not independently
release-qualified. Its finite source/fresh-package production pilot and
build-only CI definition do not revise accepted Phase13 results, execute a
hosted browser gate or close the register's manual/performance/publication limits.

Phase13 native workflow/300-frame proof and the fresh diagnostic delta review
are distinct. The delta review independently checked actual React18.3.1/19.3.0
runtime preassertions, rendered categories, original state/focus/selection,
zero-GPU refusal, explicit visible reentry and disposal; it did not rerun every
unchanged workflow. Exactly one generated adoption-v1 optimizer metadata file
was damaged during an earlier retry; original bytes are unavailable and the
old seal is not wholly intact. Fresh isolated proof retained this exception.
See [INT-002](../open-issues.md#int-002---one-phase13-generated-metadata-corruption).

**Evidence storage:** historical raw paths named below refer to the verified
external local archive, not files in this checkout. Only compact verdicts
remain tracked; [archive access, hashes and reproduction](archive-catalog.md).

This includes the bounded Phase 6 compatibility/production measurements,
TODO pilot, accepted Phase 4/5 and preserved Phase 2/3 regressions,
not release or comprehensive manual/device certification.
Accepted Phase6/7/8 tests used installed Google Chrome154.0.8037.98 with explicit
`CanvasDrawElement,ElementCanvasTransform` and experimental-web-platform flags,
clean profiles and headless automation. Exact CDP build and sanitized full
launch arguments are recorded in the independent-layer reports.
The separate parent-owned report below is bounded **headful** automation.
Dependencies are pinned in `package.json`/lockfile; the original registry
verification is retained in `evidence/package-versions.json`.

## Phase9 hardening (accepted-with-limits on actual installed155)

[Independent acceptance](../../evidence/phase9-independent/acceptance-v1.json)
reran React18:21 units/types/build/94 browsers and React19:21 units/types/build/
140 browsers, with zero failures/skips/flaky results. It independently audited
90/40 baseline and90/40 final measurements,20 exact300-GPU-frame effect windows,
four natural-clock300-RAF windows,80 retired lifetimes across both majors,
native/routing/HMR/loss/healthy-retention and final-source raster proof.
This acceptance is bounded, not release readiness or arbitrary compatibility.

**Browser-version gate blocked:** the final raw CDP audit reports installed
Chrome155.0.8059.40 for both genuine Phase8-baseline comparisons and Phase9
runs, including the raster proof. The configured executable path was unchanged;
this writer did not install, download or switch browsers. Observed155 passes
below do not certify the authorized154.0.8037.98 gate. Further browser runs
are stopped after independent acceptance. The coordinator permitted
independent bounded155 checks after the user was unavailable; this is autonomous
continuation, **not explicit user155 approval or154 certification**. No
environment downgrade/profile change was performed. The transition reason/date
is unknown. Baseline/new/final gates record CDP revision
`@cfaadc5a132d78e1828635aa8405a499f3e14864`.

`tests/hardening.test.mjs` adds sixteen serial DPR1/2 cases: keyed membership/
order/position/resize continuity, actual CDP DPR replacement with normal
controller stale-bitmap refusal, pending capture/admission generation races,
rapid replacements/budget refusal, cancellation after a queued public screenshot
with bounded hidden-frame draining, native hover/selection/font/style/rapid
edits and unknown-attribution conservative captures, TODO native task/form
behavior and effects/Dialog/media/layout recovery. CDP DPR can omit native
resolution/resize events; the fixture explicitly invokes ordinary drawing
after that emulation and does not claim a physical-display event.

Final serial implementer gates pass **21 units, types/build and94 shared browser
cases on React18.3.1**, and **21 units, types/build and140 browser cases on
React19.3.0**. Actual mounted production/development versions and identical
shared-source hashes are in the [React18 matrix (archived raw)](archive-catalog.md)
and [React19 matrix (archived raw)](archive-catalog.md).
The first React18 final attempt and focused failures remain preserved: an
admission-cancellation cleanup regression was corrected with bounded hidden
public-frame draining, not resource destruction or relaxed assertions.
Separate independent technical acceptance passed within the actual155 limits above.
Actual known-color/native geometry,
300-frame normal-invalidation intervals followed by changed output, StrictMode/
HMR, twenty retired lifetimes, compile/atomic ownership refusal and healthy
fence/readback tests are preserved, not weakened. The
[baseline-identical DPR2 raster comparison (archived raw)](archive-catalog.md)
was repeated against FINAL source in the
[independent raster proof (archived raw)](archive-catalog.md):
zero differing pixels atDPR1;23249pixels/68851bytes atDPR2, with corresponding
baseline/final PNGs byte-identical. It does not establish text pixel equivalence.
[Adoption](adoption.md) lists exact
unperformed human/device gates. All2469 accepted Git evidence files were
genuinely byte-backed-up before runners; new output uses fresh Phase9 roots.
The [corrected implementation report (archived raw)](archive-catalog.md)
links raw matched measurements and records protected hashes.
The [first report (archived raw)](archive-catalog.md) remains
immutable and predates discovery of the browser-version mismatch; its
unqualified completion label is not an acceptance verdict.

## Phase7 original components and declarative presence

Independently accepted within its bounded scope, with the permanent five-fixture
provenance exception in [measurements](measurements.md); see
[integration.md](integration.md) for exact API/library rationale, reproduction,
pixel/native/lifecycle proof and limitations. Final serial implementer matrices
pass React19's15 units/type/build/114 browser cases and React18's matching
types/build/68 shared cases, including15 integration cases. Actual mounted
versions, resolved Dialog1.2.0/MIT/React18/19 peers and identical shared sources
are recorded under `evidence/phase7/react{18,19}/matrix.json`.

`evidence/phase7/integration/` holds primary actual enter/exit PNGs, native
form/selection/focus/overlay and changed-output reports, atomic enrollment/ref
replacement and20 retired lifetimes, nonidentity affine pointer/keyboard hits,
interruption/cancel/reduced-motion/recovery, group timing/refusal, later CSS/
attribute preservation and parent unmount, genuine diagnostic loss, real HMR
and no-flags native DOM. React18 copies these under
`evidence/phase7/react18/reports/phase7/integration/`.
All four300-frame transition intervals have zero additional committed React
updates/captures/copies/readbacks/uploads and unchanged admission counters;
later content edits still change actual output. Normal invalidation is enabled.
Healthy fence/readback retention regressions pass without unsafe destruction.

This is the listed Radix Dialog pilot, not arbitrary library/CSS compatibility.
Historical Phase6 evidence below is preserved, not overwritten by the new
matrix. No speedup or manual screen-reader/OS IME/physical-device/background-tab
closure is claimed; planned hardening remains [roadmap](roadmap.md) work.

## Phase8 bounded effects

Independently accepted with explicit limits; see the
[Phase8 acceptance summary](../../evidence/phase8-acceptance-summary.json).
Final independent React19 passed21 units/types/build/124 browsers; retained
source-identical React18 passed matching types/build/78 shared browsers.
Direct decoded/native/policy/300-real-RAF proof and bounded smoke passed.
Earlier P8-A1/A2 findings remain immutable. The
[effect contract](../effects.md) describes bounds/order/media/static fallback and
trusted authoring. Ten effect cases extend the matching shared suite to78
browser cases and the full primary suite to124, with21 current units (18 in the
recorded implementation gate plus three subsequent P8-A1 routing units). Selected
Historical Phase8 output is `evidence/phase8/`; default reruns use `evidence/regression/current/`,
never the accepted historical paths below.

Decoded PNGs prove all four preset/custom identities, distinct time, full
dissolve transparency, clipped bounds, both supported sampling/color orders
and exact equality in the essential native-control region. Each build records
five300-frame neutral/effect intervals and one natural RAF motion/effect
interval with no additional commits/captures/copies/readbacks/uploads/
compilation/admission work. Actual content edits remain visible. Compiler
failure is genuine WGSL rejection; missing capability, first-pipeline error
scope, delayed healthy fence and visibility are explicitly synthetic fixtures.
Configured-device destruction is actual loss delivery, not physical reset.
Twenty retired StrictMode lifetimes and actual HMR end with zero ledgers.

Matching-major metadata and reports are linked in [effects](../effects.md).
All955 versioned baseline evidence bytes are protected against new writers,
including the five already-regenerated Phase6 files; that is preservation of
the accepted Git bytes, **not** restoration of their lost original provenance.

## Phase 6 comparison and compatibility

See [measurements.md](measurements.md) for definitions, environment, raw data,
reproduction, unfavorable overhead and all seven original milestone links.
The final primary run passes 15 units, TypeScript/production build and all 99
serial browser cases, including five focused measurement-fixture cases.
The isolated matching React18.3.1/DOM/type fixture passes build/types and the
same53 runtime/animation/TODO browser cases, without source substitutions.
Both majors execute actual production and development StrictMode.

The coordinator independently repeated both matrices and the measurement
smoke, and checked the full comparison's raw counters, samples, statistics
and retired lifetimes. See [independent acceptance](measurements.md#independent-acceptance).
Manual screen-reader, OS IME and physical-device gates remain unverified.

| Requirement | Evidence |
| --- | --- |
| Actual React18/19 versions and behavior | `evidence/phase6/react{18,19}/matrix.json`, React18 `build.log`/`behavior.log`/copied reports, React19 `full.log` |
| Matched production comparison/scaling | `evidence/phase6/performance.json`: 90 settled +90 separate input windows,2/4/8 surfaces,DPR1/2, five variants, three repetitions; full samples/RAF intervals, separate startup/admission |
| Native input to actual changed pixels | Same raw report: 40 original-checkbox trials, screenshot uncertainty intervals; all first-poll lower bounds0, not precise display latency |
| Every measurement retirement | All90 fixture and four TODO latency lifetimes persist zero ledgers; TODO timer/listeners zero |
| Automated headful native/accessible structure | `evidence/phase6-parent-headful.json`: original named textbox/checkbox AX nodes, keyboard Enter/Space, preserved root/input/focus/selection/title after disable, reentry,46,988 art-pixel changes and zero cleanup |
| Compact TODO diagnostics | Existing no-flags case asserts visible input at900x750, status under100px, initially collapsed details with accessible full ledger and visible refusal reason; public probe API unchanged |

No timing interval uses deterministic advance, overlapping browser writers or
suppressed content invalidation. The comparison demonstrates no speedup;
root-wide capture/readback, synchronous CPU work, startup and estimated pixel
storage remain explicit costs. Genuine screen-reader/OS IME/physical-device
checks are unperformed manual gates, not passed synthetic tests.

## TODO application pilot evidence

See [the integration report](todo-pilot.md) for scope, findings and reproduction.
`tests/todo.test.mjs` has seven installed-Chrome browser cases; two reducer
units accompany them. `evidence/todo/` contains ordinary no-flags workflow,
production/StrictMode native workflow/continuity, real-action decorative PNGs
and counters, synthetic capture failure plus real resize/reentry, six-task
capacity and actual Vite HMR retirement reports. The action-induced effect is
held diagnostically for 300 real RAF frames; ordinary 900ms completion is
asserted separately. Every final/retired ledger, app timer and shell listener
must be zero. `evidence/todo-full-regression.log` records the full pilot run;
`evidence/phase45-full-regression.log` retains the prior 13-unit/87-browser gate.

## Phase 4/5 ownership/effect evidence

The new focused suite is `tests/animation.test.mjs`; reports/screenshots below
are under `evidence/animation/`. Existing installed Chrome/flags and pinned
packages are unchanged. The suite directly samples native WAAPI in that
browser before GPU transfer; it does not claim the separate 1,248-sample
reference matrix or unsupported timing/fill modes.

| Requirement | Evidence and bounded claim |
| --- | --- |
| Original CSS and explicit WAAPI ownership | `source-{css,typed}.json` and deterministic PNGs: actual original effect identity, paused detached target/time, neutral captured presentation and red alpha-blended GPU pixels at 100/600/1100/1600ms |
| Native behavior and continuity | Real pointer counter/label, controlled edits and Enter form; same original root/input and hook state after release; exact declarations including important origin restored |
| Easing/phase parity | `native-easing-oracle.json`: 126 direct native/GPU samples, seven easings including valid overshoot, normal/alternate, before-delay/start/iteration/end boundaries, finite two-iteration fill-both; matrices within 0.001 coefficient units, opacity within 0.00005 and GPU RGB within two channels |
| Per-keyframe interpolation | `per-keyframe-easing.json`: six additional actual native/GPU positions across three frames, global ease-in-out plus individual standard/overshooting cubic easing |
| Atomic refusal | `atomic-rejections.json`: unsupported property/percentage/steps/singular path/additive/important opacity/origin/individual transform/overlap; source styles/time/state unchanged; raw CSS variable and precedence rejection, including stylesheet-important overrides identical to the initial phase and conservative imported/scoped-sheet refusal |
| Live exclusive ownership | `owned-conflicts.json`, `changed-css-rule.json`, `owned-visibility-mutation.json`: controller/ripple conflicts preserve state; changed source rules/effect timing restore DOM rather than partially translate |
| Later application writes | `later-declarations-{css,typed}.json`: 75 release/disable/failure subcases preserve values/priorities/removals on both animation-owned controls and GPU-only decoration, unrelated color and actual React-authored opacity; changed priority and live individual translate/rotate/scale diagnose usable same-root DOM; real click/edit/Enter form and final zero ledgers for every subcase |
| Admission-time React update | `later-react-admission-failure.json`: real React opacity update during real native draw rejects admission, preserves the authored value and usable original controls, final zero ledgers |
| Public numeric motion | `numeric-motion.json` and GPU/DOM PNGs: numeric descriptor produces actual alpha-blended pixels and native clicks, same-phase source restoration; invalid descriptor has no source/style/resource side effects, default native timing works, pre-admission repeated recovery preserves later opacity, stale disposal cannot cancel replacement, managed source counts 1 until disposal then 0 |
| Decorative pixels | `ripple-motion-{css,typed}-{false,true}.json` and PNGs: amplitude-zero equals original DOM art pixels, distinct deterministic times change >3000 art pixels; essential-region pixels and both layer matrices remain identical |
| 300 settled frames | Four independent intervals (CSS/typed, production/development StrictMode); exactly 300 added GPU frames, +5000ms source/+5s effect, zero additional actual React commits/captures/copies/native readbacks/uploads, unchanged probe counters |
| Invalidation remains active | Native counter update after measured interval increases content capture work while unchanged decorative upload/texture is retained |
| Repeated transactions | `ownership-cycles-{css,typed}.json`: twenty releases per example, same source/effect/time/exact declarations, each retired GPU ledger zero, owners/effects/replacement references/clock zero; one source association remains |
| Admission failure | `owned-admission-refusal.json`: real no-op capture refuses GPU; original source/declarations/root/input restored, real click/edit/Enter form and zero final resources |
| Actual device loss | `playback-loss.json`: diagnostic explicit public configured-device destruction delivers loss, restores playing source at logical phase and usable DOM; not physical-reset evidence |
| Healthy retained queue | `owned-pending-cleanup.json`: synthetic indefinitely pending healthy fence retains GPU engine, restores source and zero owners/effects before waiting, usable native click, blocked ownership/reentry/disposal; actual destruction later permits cleanup/reentry |
| Policy clock behavior | Play/pause/seek, emulated reduced motion and synthetic `document.hidden` pause; no hidden elapsed catch-up; no physical-background-tab claim |
| Effect-only reduced motion | `effect-only-reduced-motion.json`: no timeline owner, a media change still submits a frame immediately, and decorative pixels exactly equal original DOM identity |
| Cleanup | All focused final disposals assert every core/runtime count and demo listener is zero; previous twenty independent StrictMode lifetime/HMR regressions remain separate |
| Paired development HMR | `paired-hmr.json`: real timestamp-only Vite replacement restores/retires old ownership before mounting the next root; both old ledgers and final resources/listeners zero; HMR resets state |

Frame timing/paint notifications are separately recorded, with bounded samples
and cumulative counts. Admission probe work is not content work; deterministic
screenshots/native oracle reads are verification, outside measured steady-state
intervals. Resource ledgers are not heap or physical-driver profiling.
The refraction has no conventional-DOM equivalent in these demos; essential
React/native behavior is paired, while DOM shows original undistorted decoration.
No performance improvement is inferred.

Final full-run Phase 4/5 settled intervals:

| Example / build | GPU frames | Actual commits | Captures / copies / native readbacks | Uploads |
| --- | --- | --- | --- | --- |
| CSS / production profiling | 18 -> 318 | 1 -> 1 | 22 -> 22 each | 2 -> 2 |
| CSS / development StrictMode | 18 -> 318 | 1 -> 1 | 22 -> 22 each | 2 -> 2 |
| Typed / production profiling | 18 -> 318 | 1 -> 1 | 22 -> 22 each | 2 -> 2 |
| Typed / development StrictMode | 18 -> 318 | 1 -> 1 | 22 -> 22 each | 2 -> 2 |

All four cases observed 10,980 changed decorative pixels from identity to
time zero, and 17,888 between times zero and 0.7 seconds. Essential-region
pixels/geometry stayed unchanged. Each final disposal has zero core/runtime
resources and demo listeners. These totals describe this run, not fixed paint
requirements; the assertions require the full interval's zero-work deltas.

## Preserved Phase 2/3 runtime evidence

| Requirement | Observed result and evidence |
| --- | --- |
| Shared typed runtime | Two/three dynamic enrolled textures, one engine, generated shader bindings; `independent-*.json`, `registry-dirty-races.json` |
| Functional positive admission | Exact known native/GPU marker colors, applied nonidentity native matrix and two interior hits/one exterior miss, before output reveal; `independent-*.json` |
| Nonworking native/GPU methods | Eight no-op/wrong-result capture/upload/geometry/clear fixtures refuse GPU, restore usable original DOM/native edits/form, clean resources and pass restored reentry; `admission-{capture-noop,capture-wrong,gpu-upload-noop,geometry-noop,geometry-wrong,geometry-forged,content-geometry-noop,clear-noop}.json` and PNGs |
| Transparent content | Independent marker passes while actual application capture pixels are all transparent; `admission-transparent.json` |
| Admission readback timing | Synthetic healthy delivery hold retains engine/texture/effect/staging/request until delivered and fenced; `admission-readback-timeout.json`; actual public device destruction during readback recovers without revealing unverified output and settles cleanup; `admission-device-loss.json` |
| Independent motion | Primary translates/scales/rotates while stationary matrix and rendered green marker stay unchanged |
| Actual commits | Public production profiling renderer and subtree Profiler callbacks; positive nested update before measured interval; genuine development root StrictMode |
| Settled 300 frames | Zero additional commits/captures/copies/readbacks/uploads in both builds; before/after and legitimate initial one-frame warm-up recorded |
| Selective content updates | Broad native root paint remains enabled; unchanged stationary pixels retain texture/upload; unaffected captures may still occur |
| Bounded telemetry | Last 256 timing/event samples plus cumulative timing/count aggregates; one retained pixel buffer per live layer |
| Geometry/pixels | Translation, scale, rotation at DPR 1 and 2; native affine/AABB agreement <=1 CSS px and red/white samples 1 CSS px either side of layer edge; `geometry-{1,2}.json` and PNGs |
| Native hit precision | Actual interior button clicks and misses 2 CSS px beyond button edge; Chrome subpixel hit rounding within the one-pixel band is not claimed exact |
| Resize/DPR | Same root, DOM recovery, explicit fresh admission, subsequent native hits; `geometry-*.json`, `opacity-dpr.json` |
| Opacity | Actual shader RGBA pixels against white; stationary pixels unchanged; `opacity.png`, `opacity-dpr.json` |
| Native semantics | Pointer, labels, controlled edits, selection, Tab/Shift+Tab, Enter form submission, Space activation, uncontrolled state and DOM order; `native-semantics.json` |
| Overlay boundary | Native modal/dialog and automatic popover opened/edited/closed through real pointer/keyboard; one fixed external portal target, no duplicate controls |
| Scroll/clipping | Real DOM wheel scrolling; explicit refusal of root/child clipping, nested enrollment, budgets, oversized scaled source and zero size; `conservative-policies.json` |
| Dirty race | Mutation injected after a real snapshot acquisition; later capture observes changed content; explicitly synthetic timing in `registry-dirty-races.json` |
| Extreme finite transforms | Safely normalized huge rotation; rejected overflowing determinant/inverse/origin arithmetic; pure units and unchanged complete prior layer state in `registry-dirty-races.json` |
| Media/visibility | Emulated reduced motion and forced colors; synthetic hidden-state/held-paint fixture aborts paint waits, retains dirty work and pauses/resumes frame-counted motion |
| Actual loss | Public configured device is diagnostically destroyed during motion; real `"destroyed"` loss delivers usable original DOM and fresh reentry; `environment-loss-cycles.json` |
| Healthy retention | Indefinitely pending queue is synthetic; usable native DOM and refusal of unsafe dispose/reentry, released on subsequent actual loss; `typed-pending-cleanup.json` |
| Late initialization | Public adapter result delayed past deadline; serialized disposal unmounts, abandoned engine later released; `typed-late-admission.json` |
| Twenty StrictMode cycles | All twenty retired controller states individually have zero core/runtime resources and demo listeners; replacements separately retain one engine/two layers/stable listeners; final lifetime zero; `environment-loss-cycles.json` |
| Real development HMR | Timestamp-only source touch/restoration drives Vite module replacement; old adapter fully disposed before next mount; `development-hmr.json` |

All paths in this table are under `evidence/runtime/`. Ledgers demonstrate
owned-resource accounting, not a heap profile or physical driver-allocation
measurement. HMR starts a new root lifetime and resets state; runtime recovery
does not remount.

Accepted Phase 2/3 full-run settled intervals (incidental totals can vary with browser
paint; assertions check the deltas):

| Build | GPU frames | Actual React commits | Captures | Pixel copies | Pixel readbacks | Uploads |
| --- | --- | --- | --- | --- | --- | --- |
| Production profiling | 11 -> 311 | 2 -> 2 | 16 -> 16 | 16 -> 16 | 16 -> 16 | 5 -> 5 |
| Development StrictMode | 11 -> 311 | 2 -> 2 | 16 -> 16 | 16 -> 16 | 16 -> 16 | 5 -> 5 |

The preceding initial motion warm-up legitimately added two captures/copies/
readbacks and one subsequent refresh frame before the settled interval began.
Frame sample storage ends at 256 while cumulative frame timing counts reach
311. Both independent cases finish with every core/runtime resource count zero.
The independent functional probe counters in both builds are one capture,
copy, native pixel readback and upload; two GPU frames, one public GPU readback
and one successful geometry check. They remain unchanged across the settled
interval. Native and GPU samples both equal `[207,37,83,255]` and
`[31,179,113,255]`; native hits are `[true,true,false]`. Probe elements/readbacks
and temporary resources are already released before content admission.
These are admission costs, not steady-state content work.

CDP may alter DPR without emitting native resolution events. Those tests also
perform a normal controller operation, proving the stale-dimension guard before
drawing. This is not physical screen migration. Visibility tests intentionally
override `document.hidden` and hold a public paint request; actual
background-tab throttling is unverified.

The public SDK readback has no supported cancellation API. Confirmed device
loss permits GPU release, not a false request completion; a never-settling
readback can remain explicitly owned and block reentry/final disposal. The
actual readback-loss fixture proves the delivery timing it exercises settles,
not every possible pre-service loss timing. Probe hit checks outside the
viewport are explicitly skipped; occluded in-viewport probes refuse admission.

## Preserved historical regressions

`surface.test.mjs` retains twenty-five checks for actual pixels/controls,
300-frame profiling intervals, initial failure, aborted paints, null
configuration, admission/late loss, queued disposal, stale generation and
healthy pending/rejected/delayed fences. Actual loss is covered in production
and development StrictMode, idle and active motion. Native/backend/recovery
probe tests preserve the earlier API and Option 2/3 comparisons.

The historical fixed-subtree fallback and direct cross-owner ElementImage draw
remain failed paths. Neither is used by the typed runtime. The public
owning-canvas -> staging pixels -> dynamic texture bridge was copy-based and is
historical, not the current implementation. The current bounded WebGPU route
uses owning native-paint `GPUQueue.drawElementImageToTexture` uploads to public
dynamic `Texture2D` resources without an owning 2D/staging bridge. Neither this
API change nor the historical measurements establish zero-copy operation or
performance improvement.

## Not established / deliberately deferred

- Other browser builds/devices, everyday-profile flags, broader headful behavior,
  physical GPU reset/driver/browser crashes.
- Actual OS IME and screen-reader/accessibility review. The bounded synthetic
  compositionstart/update/end listener tests preserve eligible original
  INPUT/TEXTAREA GPU capture refresh and existing motion ownership; they are
  untrusted synthetic events, not OS IME/candidate-window completeness evidence.
- Arbitrary framework/hydrated roots, arbitrary portal targets,
  iframe continuity, broad ancestor CSS/stacking/clipping behavior.
- General transformed GPU scrolling/scissoring and universal high-DPR native
  text/capture quality. Recorded bounded same-engine resize/DPR/membership,
  complete-frame publication and original Layer/Replace-ref source tests pass;
  physical seamless presentation and universal layout/device qualification remain
  open. The current bounded viewport implementation measures actual native
  wheel/key/programmatic scroll, original hits and explicit GPU visual clipping
  for adapter-root/enrolled `NativeScroll` at DPR1/2, plus scrolled ref/DPR
  successors. Before GPU exposure admission requires functional native hit
  clipping and matching clipped GPU pixels, not method names alone. An offscreen
  probe refuses admission as explicitly unproven until visible and explicitly
  enabled again; applied matrices cannot substitute for a skipped hit witness.
  Occluded interior witnesses also refuse admission. The accepted bounded
  root/enrolled viewport checkpoint is distinct from the external extension,
  independently accepted at `ab598c00` within its bounded axis-aligned scope.
  Its finite source tests cover the exact
  formerly failing offscreen-to-visible locator workflow, document axes/native
  keyboard/wheel/focus scrolling, one/two-level bordered axis-aligned external
  viewports, live GPU pixels/native clip hits, same-engine internal/ref/DPR/add
  successors while externally scrolled and capture-independent settled motion.
  External projection does not duplicate inherited whole-owner clipping or add
  window offsets. Native border-box registration and GPU bitmap content origin
  are separately measured. Actual Chrome157 replaced-canvas `overflow:auto`
  clips with zero scroll offsets; the failed nonzero-owner attempts and their
  blocked trial freeze remain immutable. `ContentsProperties` ancestry alone
  did not establish that the canvas itself scrolls. Broader transformed chains,
  RTL/writing-mode/zoom and mixed visible/clip axes remain framework boundaries,
  not demonstrated missing Chrome157 functionality
  or unrestricted GPU-first acceptance.
- General CSS/WAAPI translation, arbitrary selectors/cascade/dependencies,
  unbounded effects, animation libraries, motion/layout toolkit, library
  packaging, licensing, publishing or release support.
- Reverse/alternate-reverse, fill modes other than both, negative delay,
  fractional iterations, additive composition and steps/springs.
- Broad browser/device/manual certification, GPU execution timestamps,
  dedicated-host/energy profiling or precise physical presentation latency.

## Reproduce

```sh
npm run test:unit
npm run build
npm run test:browser -- runtime.test.mjs --reporter=list
npm run test:browser -- surface.test.mjs --reporter=list
npm run test:browser -- animation.test.mjs --reporter=list
npm test
npm ci --prefix fixtures/react18 --ignore-scripts
npm run test:react18
npm run test:react19
npm run measure
```

The sanitizing runner preserves failure status and removes private
workspace/profile paths. Retain a responsive existing 5173 dev server; the
runner only stops servers it starts. `evidence/phase45-full-regression.log`
contains the Phase 4/5 full run; `evidence/full-regression.log` preserves the
accepted Phase 2/3 gate, not a substitute for inspecting individual artifacts.
That earlier corrected full run passed seven unit tests, TypeScript/production build
and all sixty-four serial browser cases: twenty-three current runtime,
twenty-five historical surface and sixteen native/backend/recovery cases.
The corrected Phase 4/5 expanded suite had thirteen units and eighty-seven browser
cases, including twenty-three focused Phase 4/5 tests.
The pilot subsequently passed15 units/94 browsers; Phase6's current full
result is [React19 full.log (archived raw)](archive-catalog.md),15 units/99 browsers.


## Architecture register (moved from architecture.md)

These are the sections that `architecture.md` held before it was split (issue #278), moved here unchanged apart
from heading levels and relative links. They are the qualification register of the runtime: what each accepted
phase established, the upstream reviews, and what the tests prove. [Architecture](../architecture.md) is the document
to read to learn how the framework works. Phase names in this section are the engineering history's: the
[roadmap](roadmap.md) lists them.

**Evidence storage:** historical raw paths named below refer to the verified
external local archive, not files in this checkout. Only compact verdicts
remain tracked; [archive access, hashes and reproduction](archive-catalog.md).

This describes the supported **bounded Phase 2/3 runtime plus Phase 4/5
ownership/module/decorative additions, the bounded Phase 6 matrix and implemented
Phase7 integration and Phase8 effects independently accepted with explicit limits**, not arbitrary
React application compatibility. The library packages are 0.x and published on npm
([releasing](../releasing.md)). Historical alternatives and evidence are in [feasibility.md](feasibility.md);
contributor commands are in [CONTRIBUTING.md](../../CONTRIBUTING.md).

### Repository boundaries

The root npm workspace is private tooling (never published), not a second library package.
`packages/core` (`@underglass/core`) owns the framework-neutral runtime: the
shared engine, renderer, mount boundary, enrollment, motion, effects, typed
style compiler, build generators and the worker protocol/thread. It imports no
UI framework. `packages/react` (`@underglass/react`) is the React adapter:
it owns the React bindings and the worker compositor's React controller,
depends on `@underglass/core` (never bundles it, so every adapter on a page
shares one core and one engine) and re-exports its public root, build and
worker-thread entries unchanged. `packages/vue` (`@underglass/vue`) is the Vue 3
adapter over the same core, with the same dependency rule. No library package may
depend on playground or tests. Every adapter must pass the shared framework
contract in `tests/helpers/framework-contract.mjs`.
`packages/css-compiler` (`@underglass/css-compiler`) owns the
build-only JSON analyzer and Vite/webpack integration, not another UI runtime.
`packages/ui` (`@underglass/ui`) is Strata, the design language: tokens, CSS and components over the same core.
`examples/playground` owns the engineering HTML entries, app/demo/historical-probe source
and its private manifest/configuration. Source development resolves the public
package specifier to workspace source; installed consumer gates instead resolve
the physically extracted current child-package archive without that alias.
Unit/browser/shared-helper tests are grouped by runner responsibility, not
removed. Independent React18 remains an exact separate manifest/lock fixture.
Root commands preserve ergonomic entrypoints and canonical page URLs.
Old accepted packages and path-based seals remain dated old-layout authorities.

`examples/showcase` is a separate private React SPA gallery consuming the built
public package and the maintained task component. Its surrounding chrome uses
CSS; enrolled live surfaces retain typed layout and original native controls.
Its isolated Pages output is not a release package or raw evidence browser.
See [showcase preparation](../showcase.md); no hosting is implied.

### GPU-first contract

Underglass is a GPU-first framework. Supported React layer, ref and content
updates must remain GPU-presented with fresh pixels, current original native
interaction geometry and no blank application frames. DOM fallback is reserved
for GPU errors or factual lack of required GPU/capture/geometry feature support,
not missing framework implementation. Explicit disable/disposal is caller-owned
lifecycle. Structure/layout/DPR updates, visibility pauses and reduced motion
must not themselves revoke GPU. Every implemented transition, component
add/remove/change and undo/redo flow must use continuous GPU presentation.
Components should layer GPU support and a small typed declarative CSS/JS
fallback over their standard native React implementation, sharing originals
and state. Complex GPU visual apps with HTML semantics/native input are the
target, not current certification or automatic third-party adaptation.

React owns the original descendants, controls and state; the adapter owns only
the stable external root-container boundary. Preserve one shared renderer and
public browser/engine APIs. The typed path requires no handwritten CSS; it
compiles browser styles rather than implementing a custom CSS/layout engine.
Cloned controls, stale screenshot covers, wrong native hits and cosmetic status
debouncing cannot satisfy the presentation contract.

**Current bounded correction, independently accepted:** Runtime **Layer** and integration
**Replace ref** previously exposed readmission blank frames. The persisted
`cfa9df73` core replaces that mechanism with same-owner membership/geometry and
complete-frame successors. Missing/new/extent-grown slots retain the last
complete output until prepared fresh native-paint uploads. Fresh independent
acceptance qualified that exact source; `ab598c00` added bounded external scroll
and native content-origin correction. The selected task workspace and diagnostic
repair were accepted at `12f13661`. Neither decoded automated frames nor
queue completion prove physical-display continuity, text fidelity, accessibility
or performance budgets. Historical verdicts remain immutable and scoped to
their original sources. See the [current register](../open-issues.md).

#### Presentation policy updates (2026-10-13, implementer-verified)

The policy revokes GPU for CSS/WAAPI animations only on an enrolled boundary
element that animates GPU-owned presentation properties (transform, opacity,
translate, rotate, scale, transform-origin, or `transition-property: all`).
Descendant animations/transitions (hover, spinners, focus rings) repaint native
content that the paint event captures, so GPU stays active (Canary 157.0.8102.0:
a spinning descendant kept GPU active with about 62 fresh uploads/s).
A native `input` event queues a capture of its layer (a control's value is not a DOM mutation), except from an element that
carries `data-underglass-gpu-value`: its presenter draws the value itself with the native paint hidden, so the event is
counted (`metrics.inputCapturesSkipped`) and queues nothing, while any DOM the handlers write is still captured by the
mutation observer; a remaining native repaint rides the paint event ([api](../api.md#input-events-and-captures)).
Structural style/DOM-derived checks are cached and re-evaluated after
mutations, resize, scroll, animation/transition events, input/focus,
membership, ownership, effects and phase changes; ownership checks and
transform-dependent geometry still run every frame. React commits coalesce
reconciliation into one microtask (`CanvasRuntime.requestReconcile()`), and what
a commit or a controller call writes is drawn once, with the frame
([api](../api.md#when-writes-are-drawn)). Paint events upload only layers in `changedElements`
or stale ones (new slot, extent/grid change, invalidated, after a hidden-document
pause). Declarative transitions pause while hidden and resume with the same
progress; React transform/layout updates during a transition or ownership
become the resting/base transform instead of throwing. Details and the
upstream check (WICG proposal `5fb3df86d84de598c7f0fcfc5ee53de1df067e7d`,
2026-10-09; Chromium hotlist 6783002 inaccessible without sign-in; Canary
157.0.8102.0 on Windows 11) are in [api.md](../api.md#changes-2026-10-13). These are
implementer checks, not independent acceptance.

The runtime's mutation observer turns a mutation record into a capture of the layers containing or contained by its target,
except a record that changes nothing: an attribute or text write whose old value equals the node's current value when the batch
is delivered (`setAttribute(name, sameValue)`, `data = sameData`) is ignored and counted (`metrics.mutationsIgnored`). A batch is
ignored only if every one of its records is: A to A is ignored, while A to B, A to B to A and A to B to C are captured, because
the DOM passed through B and the observer cannot prove the painted state equals the last capture. A record with no old value
(the attribute was added) and every child-list record (re-appending a node reorders it) always capture. The paint event's
`changedElements` path is separate and unaffected ([api](../api.md#same-value-mutations-are-ignored)).

A `<canvas>` inside an enrolled layer is captured by HTML-in-Canvas only when it is itself `content="drawable"` (Canary 158.0.8112.0, issue
#184). Core sets the mark on every such canvas while GPU presents (`CanvasRuntime.markCanvases`, called from `presentation()` and the
mutation observer), keeps the author's own value and restores it when GPU ends, so the canvas is ordinary captured content: no refusal, no
fallback. The mark is remembered per canvas and restored when GPU ends, a layer is released or the canvas leaves every layer; an author write mid-GPU replaces the remembered value. An `OffscreenCanvas`-transferred canvas needs nothing more from Chromium main #1748781 (Canary 160.0.8172.0), where each of its commits raises a `paint` event like any other redraw; on older builds its commits raise none and its pixels stay stale until the author calls `invalidate`. See
[api.md](../api.md#canvas-inside-a-layer); the measurements, proposal SHA and tracker access limits are in
[upstream/canvas-in-drawable.md](../upstream/canvas-in-drawable.md).

#### Capability versus implementation matrix

**Upstream review (2026-10-11):** the current
[WICG explainer](https://github.com/WICG/html-in-canvas/blob/5fb3df86d84de598c7f0fcfc5ee53de1df067e7d/README.md)
was checked at main commit `5fb3df86d84de598c7f0fcfc5ee53de1df067e7d`
(2026-10-09). It requires canvas `content="drawable"` AND descendant
`drawable`; these are distinct opt-ins. It also specifies direct WebGPU
`GPUQueue.drawElementImageToTexture`, not only 2D capture/staging. Drawing in
`paint` belongs to the current rendering update; DOM changes belong to the next.
Offscreen geometry batching prevents task interleaving, not a proven shared
GPU/native presentation transaction. Current core rejects silent legacy
`layoutSubtree` qualification and uses public `DynamicTexture2D.texture` with
direct owning-paint upload, not Lite's older inert HTML-texture helper.
Earlier anonymous browser review of the
[Chromium hotlist](https://issues.chromium.org/hotlists/6783002) reports
[content drawable](https://issues.chromium.org/issues/561849343),
[legacy layoutsubtree removal](https://issues.chromium.org/issues/568010578),
[ElementCanvasTransform default enablement](https://issues.chromium.org/issues/565840013)
and [legacy transform getter removal](https://issues.chromium.org/issues/571496925)
as Fixed. Writer-only later fetches exposed application shells and could not
verify individual current issue status. The independent accepted external-scroll
closeout separately rechecked the same WICG commit and an accessible anonymous
hotlist slice (first50 entries/36 links), not the total or full tracker.
The explainer still lists that getter, so neither source alone
establishes the shipped API. Landed revisions/release availability were not
verified in this assessment. Actual secure-localhost Chrome155 inspection
found no reflected `content` property, legacy `layoutSubtree` present and both
direct-GPU upload names present; property inspection is not functional
qualification. Historical bounded source qualification targeted actual Canary157.0.8098.0; its reflected
content and transform getter are functionally tested despite tracker divergence.
Default native grids are read inside owning paint because new originals do not
yet have a cached paint record. WebGL2 direct capture remains explicitly
unqualified. Future changes must repeat current proposal/tracker review and
distinguish it from actual browser functional qualification.

The current local validation target is pinned installed
Canary157.0.8100.0 and its exact revision in the [private release runner contract](private-release.md).
It receives fresh native/source/public-package and ordinary-DOM checks; it does
not reinterpret8098/8099 acceptance or establish physical/universal qualification.

| Area | Current bounded evidence | Remaining boundary |
| --- | --- | --- |
| Initial native capture, public texture upload, shared GPU composition and affine native hits | Independently qualified actual Canary157 current-API route and bounded React18/19 specimens | The capture/geometry APIs ship in Chrome and Edge 157 and later only; other engines lack them |
| Content invalidation and numeric GPU motion | Bounded complete publication/current native-hit and settled motion proof accepted | Not every content/layout or a physical-display transaction; genuine live native paints still occur |
| Layer/ref/membership/layout/DPR updates | Same renderer/root, synchronous current geometry, prepared textures and complete-frame publication accepted at `cfa9df73` | Decoded source frames are not physical refresh proof; arbitrary layouts remain unqualified |
| Visibility/reduced motion | Current scheduling/cancellation policies | Pause/resume and reduced motion must preserve GPU ownership rather than treat the preference as missing capability |
| Editing, scroll/clipping, overlays and effects | Original editor/root/enrolled viewport and external axis-aligned scroll proof accepted; native portals and inert effects | Other CSS/coordinate subsets remain framework qualification boundaries, not invented missing browser features |
| Component CSS/JS fallback | Same original DOM/state, typed browser styles and public GPU augmentation used by accepted Phase13 task workspace | No general component toolkit, automatic app adapter or essential shader parity promise |
| Complex apps and undo/redo | Selected finite task workspace accepted at `12f13661`; broader framework target | Arbitrary apps/undo-redo flows are not certified; future flows need independent proof |

### Opt-in build-time CSS adapter

**Implemented subset:** `packages/css-compiler` consumes an
explicit versioned JSON configuration and produces literal compositor WGSL,
bindings and matching native-geometry samplers through production Vite and
bounded webpack adapters. This is separate from the current
runtime `compiler.ts` typed-style helper and explicit CSS animation adapter.
It is not automatic conversion of arbitrary components or a replacement layout
engine. See the [configuration, enrollment and exact integration limits](../../packages/css-compiler/README.md).
Installed npm-package SCSS/CSS Modules, Sass partials, configured PostCSS and
local stylesheet selection have executable fixtures. The new compiler has not
received independent acceptance; older acceptance records do not qualify it.

Inputs may be local components or installed npm packages. Package components
and their stylesheet entrypoints must resolve through the application's bundler,
honoring package exports, resolution conditions and the installed dependency
graph. No hardcoded `node_modules` paths, dependency-file mutation or assumption
that packages publish their original React/SCSS sources is permitted. Public
compiled CSS is a valid input; a component without statically available styles
needs a supported extraction adapter or an explicit unsupported diagnostic.

Styles may originate as CSS, SCSS/Sass, Less or other build-supported formats.
The compiler consumes normalized CSS after the application's configured
preprocessor and relevant PostCSS transforms, before information-losing
minification. It reuses that pipeline rather than implementing another Sass
compiler. CSS Modules mappings and the import graph must connect configured
selectors to emitted selectors without guessing hashed class names. Source maps
must be retained through preprocessing and generation; when original package
sources or maps are unavailable, diagnostics identify the available published
input rather than inventing original source locations. Supporting a format is
conditional on a verified bundler integration, not a blanket preprocessor claim.

All statically supported analysis, animation/easing lowering, shader-source
generation and binding generation belong to the build. The compiled route must
not require runtime CSS parsing or shader-source synthesis. Where interactive
transforms require CPU-side native geometry, matching numeric helpers should be
generated from the same animation representation. Runtime still supplies time,
state, dimensions and uniforms, manages admission/lifecycle, and creates
device-specific GPU pipelines; browser/driver shader compilation cannot be
eliminated by a JavaScript bundler.

Unsupported behavior in selected targets must produce source-linked build
errors, not silent approximation or automatic DOM success. Unselected CSS stays
unchanged. Static CSS and the original React controls remain authoritative;
only GPU-owned translated animation is suppressed and restored on disable or
disposal. Build-time generation must retain the shared compositor and native-hit
geometry guarantees. No performance improvement is implied without matched
ordinary-CSS and compiled-GPU measurements.

### Module boundaries

The separate [worker backend](../worker.md) transfers owning native
snapshots and the associated OffscreenCanvas to a public Lite compositor.
React, DOM/layout and capture remain on the main thread. Essential/control
geometry is fixed; asynchronous worker presentation is not an atomic native-hit
transaction. Only inert decoration animates. Source-boundary diagnostics are
not browser capability claims, and the default runtime remains unchanged.
WGSL/bindings are build-generated; runtime pipelines still compile on the device.
Publication stops and worker fences/disposal acknowledgement precede original
DOM restoration. Stop timeout retains explicitly pending resources rather than
destroying an unknown healthy queue. See the guide for exact API, limits,
functional proof and benchmark interpretation.

| Module | Responsibility |
| --- | --- |
| `packages/react/src/index.ts`, `react.tsx` | Intentional typed API, explicit root bootstrap, context, enrollment and fixed native overlay portal |
| `packages/core/src/enrollment.ts` | Original-element ref enrollment options and typed pre-mutation refusal codes |
| `packages/core/src/runtime.ts` | Stable registry, per-layer controller motion, layout/environment policies and observer ownership |
| `packages/core/src/affine.ts`, `compiler.ts` | Canonical invertible transforms and narrow authoring-to-browser-style compilation |
| `packages/core/src/composition.ts` | Per-layer pass shader (bounding-box vertex stage, inverse sampling, straight-alpha blend) and the worker's layer-count shader |
| `packages/core/src/mount-boundary.ts` | Destination validation, one mount callback, stable-container moves and final unmount |
| `packages/core/src/device-lifecycle.ts` | Public configured-device loss observation and bounded idle synchronization |
| `packages/core/src/renderer.ts` | Native capture, public texture/effect composition, independent dirty scheduling, serialized recovery and resource accounting |
| `packages/core/src/admission.ts` | Independent known-color probe DOM, pixel checks, applied geometry and native interior/clipped-exterior hit validation |
| `packages/core/src/motion.ts`, `timeline.ts`, `animation.ts`, `css-animation.ts` | Public numeric descriptor contracts, shared whole-effect compilation, per-property presentation ownership, separate CSS/WAAPI compatibility and bounded replacement tracking |
| `packages/core/src/module.ts`, `ripple.ts` | Trusted local mounting contract and decorative-only effect validation |
| `packages/core/src/effects.ts` | Whole-chain descriptor/schema validation, trusted application definitions and shared uniform packing |
| `examples/playground/src/apps/effects/color-cycle.ts`, `examples/playground/src/demo/effects-demo.tsx`, `examples/playground/effects.html` | Public-API custom effect outside runtime, native poster composer and external measurement/HMR fixture |
| `examples/playground/src/demo/paired-demo.tsx`, `examples/playground/paired.html` | Shared React behavior in existing-CSS and compiled typed examples; public source/pixel/profiling diagnostic fixture |
| `examples/playground/src/apps/todo/` | Reusable bounded TODO reducer, typed native-control UI and one replaceable action-transition timer; public Underglass imports only |
| `examples/playground/src/demo/todo-demo.tsx`, `todo-probe.ts`, `examples/playground/todo.html` | External host/shell, profiling, deterministic/fault test facade and serialized HMR retirement |
| `examples/playground/src/demo/integration-demo.tsx`, `integration.css`, `examples/playground/integration.html` | App-owned CSS, original-element enrollment, public Radix Dialog portal and single-subtree Presence; external shell/profiling/HMR fixture |
| `examples/playground/src/demo/react-root.ts` | Matching public production profiling root/flush versus actual development client root/flush |
| `examples/playground/src/demo/performance-demo.tsx`, `scripts/measure.mjs` | Public-API 2/4/8-layer fixture, finite full-window collector and serial production measurement; not application/runtime policy |
| `fixtures/react18/`, `scripts/react-matrix.mjs` | Explicit independent dependency/type resolution, unchanged shared sources and actual React18/19 production/development behavior |
| `packages/core/src/native.ts` | Structural native capability guards, finite/applied geometry validation and abortable paint wait |
| `examples/playground/src/demo/runtime-demo.tsx` | Sample UI, production profiling, action/diagnostic fixture and HMR lifetime cleanup |
| `examples/playground/src/main.tsx` | Independent ordinary-DOM landing-page baseline |
| `examples/playground/src/probe.ts`, `backend-probe.ts`, `recovery-probe.tsx` | Historical native/backend/remount-versus-stable-container experiments; not production recovery code |
| `tests/browser/runtime.test.mjs`, `tests/browser/surface.test.mjs` | Current runtime and preserved historical acceptance/fault fixtures |

The renderer has no fixed specimen IDs, dimensions or shader slots. Each layer
is drawn as its own blended effect pass, ordered after a transparent clear on the
one engine (the output canvas is premultiplied, so what no layer covers is the page's own background, theme changes
included, with nothing read or tracked); its vertex stage emits one triangle covering the layer's canvas-space
bounding box. Membership changes reuse the passes of unchanged layers, prepare
passes for new ones in the same engine and fence retired resources;
they do not restore DOM or create another root. Playground-level native/lifecycle/renderer files are compatibility
re-exports for historical probes. `window.runtimeProbe`/`surfaceProbe` are
diagnostic facades, not published APIs. No reusable module destroys a device.

The [TODO pilot](todo-pilot.md) keeps two stable enrolled surfaces as task rows
change inside React. Task membership is not renderer enrollment membership:
there are no per-task engines/textures. Controls remain undistorted; only the
inert artwork has an action-driven sampled-pixel effect. The ordinary host is
the initial topology and GPU admission/reentry are deliberate user actions.

The [Phase7 pilot](integration.md) enrolls original direct-root elements using
`useSurfaceRef` without a typed wrapper or CSS normalization. Null/replacement,
effect/ref StrictMode replay and unmount release registration and restore only
still-owned presentation/attributes. Radix Dialog mounts through its public
`Portal.container` in the fixed native overlay host, never through moving
React/library descendants. App styles and native control behavior remain.

Declarative transitions reuse the numeric compiler/timeline but do not create
a second WAAPI source: owned DOM declarations or canonical GPU/native affine
samples are driven by bounded RAF handles. Group descriptors are prepared
before starting at a shared epoch; stagger is a bounded delay offset, not a
new scheduler. Replacement resolves the old handle separately and samples its
current state. `Presence` lets React retain one original exiting subtree inside
a stable boundary, removing it after completion/cancellation; parent unmount
suppresses stale callbacks. Ref-authored CSS remains the settled DOM state.
Membership and relevant resize/DPR now reconcile without healthy DOM recovery.
Factual clipping/content-coverage restrictions remain diagnosed.
Phase9 hardening, [accepted-with-limits on actual155](../../evidence/phase9-independent/acceptance-v1.json)
with exact154 still unverified, historically added a synchronous hidden-output/DOM presentation barrier,
registry revision/order/origin signature and post-await admission generation
checks. Resource retirement is serialized after outstanding native work, then
healthy public queue/readback completion; immediate fallback does not forcibly
destroy those retained resources. That historical barrier is not the current
healthy-update route. Native `paint.changedElements` in that browser reported the root
for native edits; malformed/absent attribution captures all enrolled layers.
React/MutationObserver information is not used to suppress native paint.
See [API](../api.md), [adoption](adoption.md) and [roadmap](roadmap.md).

[Phase8 effects](../effects.md) reuse the same clock, compositor, native capture
and owned-resource lifecycle. The one shared pass supports three unique
operations per layer: bounded sampling (ripple/chromatic) followed by
color/alpha (custom/dissolve). Uniform storage is160bytes per layer versus
the earlier64; no extra textures or intermediate targets are allocated.
The shader performs three channel samples even for neutral composition; this
is additional work, not an optimization claim. Effect shaders never enter the
native capture path, so snapshots retain neutral original content.

Trusted application functions receive color/local coordinates/extent/time/
parameters, not engine/device objects. New definitions compile through public
configured-device diagnostics during prepared admission/successor creation; the actual application
draw also checks a public validation error scope. Compilation
failure recovers to original DOM using the same healthy-fence rules. Parameter
or admitted-chain replacement does not recompile or recapture. Effects that move
pixels never touch live controls: only authored inert, aria-hidden noninteractive
decoration, or content held inert for a transition, may disappear or distort.
Materials (`interaction: "material"`) may sit on live controls because they only
relight pixels in place. Essential native geometry stays affine and unchanged by
effects and materials.

The material kinds are `custom`, `relief` (Rendering Model version 1), `objects`
(version 2, analytic objects in the same pass), `stage` (version 3, decorative) and
`instrument` (version 4, [design note](instrument-phase2.md)). The
`instrument` kind is the only one with a pass of its own: `instrument.ts` validates
the scene and does the geometry (profiles, poses, containment over the travel) with
no GPU, and `instrument-pass.ts` keeps one Babylon Lite scene per instrument layer on
the shared engine, which `renderer.ts` places right after that layer's pass (a
documented, guarded reorder of `getRenderingContexts`) and updates inside its own
`draw()`. The meshes are decoration over the captured layer: they never take hits,
capture and native geometry are unchanged, the layer's face is still its relief pass,
and an object that cannot be drawn as meshes is drawn there at the Relief level, with
GPU on. Scene builds are sequenced with successor compositions so neither spends the
other's compile deadline. Each instrument scene draws its parts into an offscreen
target shared by every instrument layer of the engine, runs its post chain there
(SMAA and an emitter bloom by default; TAA, contact shadows and SSGI as options;
`instrument-post.ts` holds the chain's settings), draws its captured caps after the
chain and lays the result over the face in one composite multiplied by a mask of its
objects' bounds and the layer's clip and by the layer's opacity; captured text never
passes through a stage. A PCF shadow map from the key light shades parts on parts and
never the face. Glass parts are drawn by a WGSL shader of their own (`instrument-glass.ts`) in that same target: it loads the layer's capture and traces the model's 2D.6, with an exact-only twin of each window in the caps target so that text under glass is never filtered. Metals and coats reflect the layer's page through a cube texture that `capture-probe.ts` fills from the capture on the canvas's configured device and Lite binds as a local environment; it is refreshed on a capture upload or a texture replacement, and on a move of the layer at most once per 100 ms with a trailing refresh (the placement is quantised to a quarter texel), never otherwise, and a probe or glass that cannot be built is left out with a diagnosis, GPU on.

**Custom parts** (`mesh` profiles, [design note](instrument-phase2.md#core-work-item-5-custom-parts)) add three
GPU-free modules: `instrument-mesh.ts` validates a mesh, winds it against its normals and measures its footprint,
`instrument-gltf.ts` reads one named mesh of a glB/glTF (caps checked before any byte is read), and `instrument-assets.ts`
is the per-engine store that fetches and caches files outside any frame, under a byte budget. Containment and casters run
on the mesh's own vertices. A file that arrives replaces its kind's placeholder mesh in place (`resizeMeshGeometry`), so
no scene is rebuilt and no object steps down for a load.

Version 4 scenes of the `relief`, `objects` and `instrument` kinds may carry
**emitters** (lamps, LEDs, the pointer light) and protected text rects
(`emitters.ts`, [design note](instrument-phase2.md#core-work-item-2-emitters-and-the-pointer-light)).
A lit layer's pass gets a face pool: a Babylon Lite frame-graph context with one
effect task, placed by the same guarded reorder right after the layer's pass and
before its mesh scene, that multiplies what is already on the canvas over the
layer's box and outset (a layer's own blend could only darken what lies beneath
it), adding no light to the text of the layers beneath it, which each layer guards
within `interior.max` itself. The relief binding carries the same emitter block for the highlights on
bevels and objects, and instrument scenes light their parts with clustered lights.
A moving light (`handle.setEmitters`) is uniform data only: no capture, no
native geometry change, no rebuild.

### Explicit mount boundary

The caller provides empty, distinct, connected, same-document sibling hosts:
an ordinary DOM host, a compatibility capture canvas and the owning GPU output canvas. The
adapter creates its `app-container` before calling `mount(container)` once.
The callback creates one root with `createRoot(container)` and returns that
root's unmount function. React owns everything **inside** this persistent root;
the adapter owns the container and its destinations outside every React root.
Runtime checks validate topology, not React ownership: outside-root ownership
is an explicit caller obligation, not something inferred from private Fibers.

After mounting, only `destination.moveBefore(container, null)` changes the
container's parent. No JSX-created descendant is imperatively relocated;
there is no second control tree, replacement root/portal target, remount,
implicit focus restoration or append/remove substitute. Missing `moveBefore`
refuses GPU admission but leaves the initial ordinary DOM usable. Invalid
destinations are rejected before the mount callback, preserving existing host
content. The caller must not detach, replace, populate or take over the hosts
while the adapter owns them. Final boundary disposal requires DOM recovery and
unmounts exactly once.

This API shape requires an explicit host/mount adapter. An ordinary JSX-only
wrapper cannot silently assume the same ownership boundary. Framework-owned roots remain unsupported. Hydration keeps the same boundary: the adapter writes the container as HTML (`canvasHostsMarkup`), adopts exactly that element and hydrates inside it ([guide](../guide/server-rendering.md)). `NativeOverlay` is
the narrow proven portal boundary: an empty, fixed, connected outside-root
sibling supplied by the adapter. It never changes portal target or captures/
duplicates portal controls. Native modal/dialog and automatic-popover behavior
is tested only there.

### Pixel and input topology

One shared Lite/WebGPU engine renders the enrolled public dynamic textures through one
registered fullscreen effect renderer:

```text
Original drawable React layer under owning content="drawable" GPU output canvas
  -> synchronous native paint -> GPUQueue.drawElementImageToTexture
  -> public per-layer DynamicTexture2D.texture -> per-layer blended pass (shared engine)
```

There is no owning 2D context, staging canvas, application flat texture or
snapshot cover. The original stable adapter root initially moves under the
same output owner; React descendants never relocate or clone. Public
`updateElementGeometry`/verified getter reconcile connected current originals
before paint, and `clearElementGeometry` clears retired originals even after
React removal. Order changes rebuild hit order. One canonical affine matrix
drives native hits and inverse shader sampling.

Direct upload is not a zero-copy or performance claim. Native paint uploads
all current originals conservatively; no stale React attribution suppresses it.
GPU motion updates uniforms/current geometry without React renders or requested
recapture. Complete cached coverage is required for every submitted composition,
including motion while membership is pending. Native CSS extent, captured pixel
grid and allocated texture dimensions remain distinct. Actual default grids use
DPR without CSS downsampling; resize/growth prepares successors and preserves
last output until complete. Queue fences retain superseded resources; unexpected
errors are reported. Samples remain bounded, counts cumulative.
Complete cached reorder/removal re-presents the existing per-layer passes in the
new order synchronously; passes of removed layers and their bound textures remain
retained until that composition is fenced. Successor validation has a bounded
deadline; healthy retirement waits do not block ordinary GPU motion, and
explicit disable reports pending cleanup instead of awaiting a fence forever.
Optional `onMeasure` emits per-operation phase/layer/byte samples without
runtime retention, including a distinct native-readback/comparison span.
Only the diagnostic fixture collects all events in finite windows; its full
histograms do not infer p95 from truncated runtime history.

The 300-frame interval is measured after focus/caret and initial motion paint
have settled, with normal invalidation enabled. A recorded one-frame motion
warm-up is outside that interval; live editing still causes captures/uploads.

Moving across ancestors changes real CSS/layout. The historical specimen deliberately changes ancestry-dependent colors/padding.
The typed demo uses the same compiled authoring in both destinations. Neither
copies/normalizes arbitrary styles. Per-layer native textures contain each layer's valid
untransformed capture extent independently of the output bitmap.
Admission rejects zero, detached, nested, over-budget or
out-of-frame layers; capture rechecks current sizes before transfer. Captured
pixel budgets and a four-times-budget output-pixel safety limit are explicit,
and output dimensions respect the configured public device limit.

Output bitmap size is the output canvas's `devicePixelContentBoxSize`, which the
runtime's resize observer reports with the resize itself, so the browser presents
the bitmap without scaling. Until it is reported (a canvas still hidden, a DPR
just changed) or where the browser lacks that box, it is the CSS frame size times
DPR, rounded, which at a fractional DPR can be a device pixel off and is
stretched to fit. A change of that box alone reconciles like a resize. Direct native captures use
`getElementImageDefaultSize` and omit a downsampling `size` argument. Allocation
and valid content grid are distinct; resize/DPR reconcile prepared successors
without healthy DOM recovery. Actual grid metadata is obtained inside native
paint and can reflect prior backing during resize, requiring subsequent fresh
paint. Emulated DPR tests do not prove physical display migration/text parity.

Eligible original INPUT/TEXTAREA internal caret scrolling and composition
start/update/end invalidate their enrolled capture for fresh owning native paint
without revoking GPU or existing motion ownership. Bounded descendant, enrolled
and adapter-root viewports (including `NativeScroll`) reconcile actual scroll
positions and matching native/GPU clips, then refresh native pixels and hits.
Same-engine membership/ref/layout/DPR preparation and complete-frame gating
remain active while scrolled. Ordinary document and untransformed external
axis-aligned scroll ancestors move the owner and original root together:
event/resize/style reconciliation refreshes cached local geometry without window
offsets, external texture cropping, membership generations or motion cancellation.
The browser's inherited external clip is not reapplied to individual captures.
Actual owner border/padding offsets apply only to native border-box registration;
GPU composition remains bitmap-content-local. Explicit owner overflow has matching
native/GPU local clipping. Chrome157's replaced canvas cannot itself scroll:
actual offsets remain zero, so no unverified owner-scroll bridge is used.
Unsupported transformed chains, RTL/writing-mode/zoom or mixed visible/clip axes,
nested enrollment and unbounded capture overflow remain framework boundaries,
not demonstrated missing Chrome157 features or unrestricted qualification.
Synthetic composition listeners do not establish actual OS IME completeness.
Forced colors refreshes content in GPU, and GPU is also admitted while forced
colors is already active: the internal admission marker sets
`forced-color-adjust: none`, user content never does, so it is presented in the
forced system colors (#133); reduced motion uses canonical
endpoint/identity behavior. Hidden-state policy pauses scheduling,
aborts paint waits while retaining dirty work and resumes frame-counted motion
without elapsed-time catch-up. Actual background-tab and OS IME behavior are
not established by synthetic policy tests.

### Functional admission, separate from content work

Method presence is only a structural precondition. An admission generation
(`initializing`, mode still `dom`: the ordinary DOM stays presented, see
[Seamless first admission](#seamless-first-admission)) observes its configured device, and
temporarily adds two adapter-owned, noninteractive DIVs directly under the
native canvas, **outside** the persistent React root. No controls are cloned or
React descendants mutated. A 4..16 CSS-pixel marker contains opaque RGBA
`[207,37,83,255]` and `[31,179,113,255]`; the owner must be at least 16 CSS pixels
per axis. Its independent colors avoid mistaking transparent application
content for missing capture support.

The owning native canvas is laid out during this initial probe;
hidden native owners (`display: none`, `visibility: hidden`) cannot provide the current
capture record. It is displayed with `opacity: 0` and `pointer-events: none`, so the
user sees and clicks the ordinary DOM meanwhile. The native hit checks run in one
synchronous task with the canvas receiving pointer events and the ordinary host
letting them through, so the probe is tested as when the canvas is presented. The marker traverses
owning native paint -> direct public dynamic texture -> generated shared
compositor, without a 2D owner or staging. Public Lite
`captureScreenshot(engine.surfaces[0])`, serviced with bounded public
`renderFrame` calls, verifies those colors in actual GPU output at the canonical
transformed positions/DPR. No private engine/device access, second engine, or
steady-state GPU readback is introduced.

Native geometry applies translation, 11-degree rotation and 0.75 scale.
`getElementTransform` must match all six requested affine coefficients within
1e-5. In-viewport `elementFromPoint` checks two transformed interiors and one
clipped exterior without synthesizing control interaction. Occlusion refuses
admission; offscreen witnesses defer admission as explicitly unproven, with
useful original DOM and explicit visible `enable()` reentry. Applied matrices
never substitute for a skipped functional native clip witness. This initial
admission bound does not revoke already-qualified GPU on ordinary visibility
changes. Probe geometry must clear to identity before removing its DOM.
After a confirmed idle/readback completion, temporary texture/composition/
resources are released. Actual content layers are then captured and
their applied geometry checked before declaring `gpu`.
Subsequent geometry updates validate the applied matrix too; draw failures
request same-generation DOM recovery. Enrollment, dimensions/DPR and policy
are rechecked across asynchronous admission, and hidden-state admission is
refused rather than revealing an undrawn surface.

`metrics.admission` separates attempts, passes, probe captures/copies/native
readbacks/uploads, GPU frames/readbacks and successful probe geometry checks
from content counters. Only the last successful pixel/matrix/hit proof is
stored. `probeElements` and `probeReadbacks` make temporary/outstanding resources
explicit; RAF and abort listeners use existing ledgers. Native paint
notifications remain independently recorded, including probe-induced paint.
Tests cover no-op/wrong native capture, public upload no-op, no-op/wrong/forged
geometry, content-only geometry failure and clearing failure, then assert
usable original DOM pixels, pointer/editing/form behavior and positive reentry.

### Animation and decorative ownership

New applications call `createMotion` with numeric keyframes and timing,
without constructing native transform strings or calling `Element.animate`.
The entire copied descriptor is compiled through the existing affine/timeline
validators first. One managed native `Animation`/`KeyframeEffect` then supplies
ordinary-DOM playback and the same ownership bridge; timing defaults are
normalized identically for native and GPU sampling. Explicit handle disposal,
unenrollment and runtime disposal cancel the exact source; stale handles cannot
cancel a replacement. Release leaves it alive for same-phase DOM/reentry.
`nativeMotions` accounts for sources independently of active GPU owners.
CSS/WAAPI adapters remain separate, not automatic animation-library support.

Acquisition validates all timing/keyframes/easing/channel extrema and actual
source presentation before pausing or detaching anything. Source effect/target
references and exact transform/opacity/origin declarations/priorities are
retained. The original `KeyframeEffect.target = null` transfers presentation;
setting `Animation.effect = null` alone is not the supported CSS path. Captures
are neutral, not transformed/opacity-baked, and uniform/native geometry changes
use the same logical timeline sample.

CSS acquisition additionally validates explicit top-level exact-ID/same-sheet
rules against raw literal frames and the applied timing cascade. Variable
dependencies cannot be inferred from resolved frames. The tested drawable
migration can regenerate one matching CSSAnimation and cancel its detached
original association. Exact matching, one retained reference and logical-time
restoration handle that browser behavior; repeated/conflicting regeneration
is refused. Serialized transform spellings are canonicalized for comparison,
without relaxing dependency/property validation. WAAPI source modifications
are checked against original frames/timing/composition/rate/target and expected
current time.

One `DeclarationOwnership` ledger per transferred presentation records
original declarations and the exact last runtime-written value/priority.
Animation ownership and GPU neutralization share that ledger instead of
nesting snapshots. A changed value, removed declaration or changed priority
relinquishes that property; restoration only touches still-owned writes.
Live individual translate/rotate/scale and origin dependencies are also
diagnosed before continuing GPU output. Unrelated styles remain untouched.
Per-enrolled-layer relinquishment survives repeated recovery callbacks, even
before admission, so the typed DOM compiler cannot overwrite a later React
or direct application write. Explicit controller/React transform changes
clear this preservation record; unregister/disposal remove it. The bounded
map's size is exposed as `presentationOverrides`, not hidden GPU allocation.
Identical value-and-priority rewrites cannot be observed as a new owner.

DOM recovery cancels the clock, clears native geometry, moves the persistent
root back, restores still-owned source declarations/effect/phase and discards ripple
ownership **before** waiting for safe GPU retirement. A healthy timed-out
fence therefore retains GPU resources, not animation ownership or unusable
DOM. Explicit fresh admission remains blocked until cleanup/readback safety
permits it. Unregistered owned layers retain restoration references until that
DOM transition rather than resurrecting source presentation in a live GPU tree.

One RAF clock advances independent logical owners and decorative time; neither
requires React reconciliation or capture/upload. Normal dirty invalidation
remains enabled. Visibility resets the elapsed clock instead of catching up;
reduced motion pauses sources/effects. The deterministic real-RAF driver forces
paused logical advancement for pixel tests. It is not a steady-state readback.
The source/counter/lifecycle facade belongs only to the demo.

The radial ripple changes decorative texture sampling only, with bounded
amplitude and an edge envelope; alpha, DOM order and essential controls'
matrices/hits are unchanged. Identity uses amplitude zero. Decorative enrollment
is explicit and inert/aria-hidden with no interactive/editable descendants.
These constraints are checked again at runtime. There is no second engine,
extra effect texture/capture, raw GL or private device access.

**Tilted layers** (`tiltX`, `tiltY`, `perspective`) use one projective matrix for GPU sampling (the shader maps
canvas to layer through the inverse homography of the layer's plane), native hit geometry (a 3D `canvasTransform`,
verified to all 16 coefficients) and ordinary DOM (`matrix3d`).

- **Admission:** admission proves the browser hit-tests through the projection. Two witnesses on the probe, tilted
  50° and viewed from its own size, are a point only the projection covers and a point only a flat stand-in covers.
  Without that proof, tilt is refused on the GPU.
- **Corners:** every corner of a tilted layer must stay in front of the viewer.
- **Clipping:** a tilted layer has no rectangular clip, because Chromium hit-tests a projected `canvasClip` by its
  bounding box (crbug.com/573454036, WICG html-in-canvas#186). A tilted layer inside a clipping viewport, or with
  clipped overflow, is a diagnosed policy violation. Its uncut border box is exact.

Transition effects (`interaction: "inert"`) apply the same bounded operations to a
non-decorative layer for the length of a transition. Hit-geometry safety holds
because no control can take input meanwhile: the runtime sets `inert` on the
boundary's element children (and children added during the effect) and restores
exactly those flags when the handle ends, by any route. The boundary must not be
interactive itself and stays hit-testable, so input over displaced pixels lands on
it rather than falling through to a covered control. Application code that makes
locked content interactive ends the handle; it does not revoke GPU.

Materials (`setMaterial`, `interaction: "material"`) are a second, persistent slot per
layer, applied before the effect chain in the same pass. They never move pixels, so
any enrolled layer may carry one with its content fully interactive. The shader
reduces a material to one brightness factor per point: the material's luma ratio on
a neutral mid-grey input, clamped to `interior.max` (at most 0.1). The captured
colour never reaches the factor, so text and the face around it change together and
contrast holds whatever the material code does (Strata Rendering Model, section
2.9). The slot grows the per-layer uniform block from 44 to 52 floats; compiled
program sets carry version 3 so a set built before the slot fails with a rebuild
message. A material persists across DOM and GPU presentation and never revokes GPU.

The module adapter accepts only already-imported trusted local code with a
mount/enroll/unmount contract. The adapter still owns only the stable external
container/destinations; React still owns original descendants. The module must
clean partial initialization it creates. Existing CSS is preserved except the
specific reversible presentation contribution; arbitrary application loading,
cascade normalization and animation-library compatibility are not implied.

### Public GPU contracts and loss mechanism

Composition uses public Lite `createEngine`, `setEngineSize`,
`createDynamicTexture`, `updateDynamicTexture`, effect binding/renderer APIs and
`renderFrame`; admission additionally uses public `captureScreenshot`.
Cleanup uses public unregister/dispose/release APIs.
`waitForGpuIdle` synchronizes previously submitted work; it is not a
steady-state readback or proof of all driver/internal allocation releases.

Installed Lite 1.33.0's `index.d.ts` exposes scene/sprite/text recovery enablers
and `forceWebGpuDeviceLossForTesting`. Its public contract requires a recovery
strategy for every registered context kind. The shipped
`dist/index.js.map` includes:

- `src/engine/device-lost-recovery.ts`: generic strategy registration is
  explicitly internal (`_enableDeviceLostRecovery`), and unsupported context
  kinds cannot recover through an unrelated strategy.
- `src/engine/device-lost-recovery-testing.ts`: the force-loss helper refuses
  engines without recovery registration.
- `src/engine/engine.ts`: public `waitForGpuIdle` delegates to submitted-work
  completion; the effect renderer's context kind is `"effect-renderer"`.

There is no public effect-only strategy enabler in this release. That limits
automatic **engine** restoration, not ordinary-DOM recovery. The adapter uses
the standard browser contract instead:

```ts
const context = outputCanvas.getContext("webgpu");
if (typeof GPUCanvasContext === "undefined" || !(context instanceof GPUCanvasContext)
  || typeof context.getConfiguration !== "function") throw new Error("Loss observation unavailable");
const configuration = context.getConfiguration();
if (!configuration) throw new Error("WebGPU output is not configured");
const lost = configuration.device.lost;
```

No private engine/device access or raw GL-state mutation is used. Each observer
has an explicit release flag and captures its admitted engine identity.
Both immediate delivery and queued recovery check that identity. Intentional
disposal or delayed old-generation promises cannot recover a replacement.

### Serialized lifecycle and safe cleanup

`enable`, `disable`, automatic recovery and `dispose` share a serialized
promise chain. Operation failures reach callers without poisoning subsequent
queued operations. Drawing/capture have separate scheduling and generation
checks; loss cancels pending refresh, aborts native paint waits (removing their
timer and listeners), and interrupts active GPU-only motion. Queued capture
failure recovery is generation-checked too, so it cannot undo final disposal.
Queued policy recovery binds the generation/mode when requested; a stale
ordinary-DOM event cannot tear down a subsequently admitted replacement.

| Transition | Behavior |
| --- | --- |
| Initial admission failure | Keep/recover the same usable DOM root with a visible reason; fence any created engine before healthy destruction |
| Successful admission | Observe device; with the ordinary DOM presented and the canvas invisible, prove/release the temporary native/GPU probe and prepare the composition; then, in one task under a held DOM frame, move the container once beneath the owning canvas and reveal it; capture and publish complete application content in the next paint; release the held frame once the first GPU frame is presented ([Seamless first admission](#seamless-first-admission)) |
| Explicit disable or capture failure | Cancel refresh, clear owned geometry/bitmap, move to DOM, hide obsolete surfaces, synchronize, then destroy |
| Confirmed device loss | Same DOM transition; actual loss authorizes destruction even if the healthy idle fence rejects or cannot complete |
| Healthy teardown idle timeout/rejection | Keep DOM usable and **retain** GPU resources, observer and native capture textures; report pending cleanup |
| Healthy successor pending preparation/capture/fence | Keep the last complete GPU output and retained textures; current original geometry remains registered, and complete cached commits may reuse validated pipeline capacity |
| Retained cleanup completion | Serialized release only after a confirmed fence or confirmed loss; then permit fresh admission |
| Explicit reentry | Create a fresh engine, observer, textures and geometry; preserve the existing root/control objects |
| Final disposal | Refuse while cleanup is pending; otherwise recover, unmount, remove owned canvases/listeners and release ledgers |

Healthy teardown preserves the observed Chrome crash-avoidance order:
**cancel -> clear geometry -> move root -> hide surfaces -> confirmed GPU idle
-> unregister/dispose/release GPU resources**. Immediate unfenced destruction
previously crashed this browser after focused/transformed native rendering.
Timeout is **not** treated as loss.

The idle wait returns a bounded outcome after 1500 ms while retaining an
eventual safe-completion promise. A rejected healthy fence waits for actual loss
rather than pretending the queue is idle. Pending cleanup blocks admission and
final unmount; repeated disable is harmless and leaves working DOM. If an
unexpected synchronization exception occurs, resources are retained and
diagnostics are explicit; a loss observer, if available, can authorize later
cleanup. With neither a fence completion nor observable loss, cleanup can stay
pending indefinitely. No unsafe force-to-zero action is exposed.

The functional probe's public SDK screenshot request is pending work for the
healthy idle fence. A readback delivery timeout retains its GPU dependencies;
later request completion plus confirmed idle permits release. Confirmed loss
authorizes GPU release but does **not** falsely cancel/decrement an outstanding
SDK readback. Its own completion settles its ledger exactly once; reentry and
final disposal remain blocked until then. The tested Lite release exposes no
screenshot cancellation API. Loss before its lazily serviced screenshot hook
can leave that request pending indefinitely, even after GPU resources have
been safely released. This limitation is explicit, not a claimed zero ledger.
The healthy held-delivery fixture and destruction-during-readback fixture
exercise separate outcomes; the latter settles in the observed browser run.

Engine creation (`requestAdapter` then `requestDevice`, the only awaits in Lite's
`createEngine`) has **no hard deadline**. A slow initialization is neither a GPU
error nor a lack of browser support, so the contract forbids falling back to DOM
for it. After 5000 ms the surface only diagnoses it: `state().reason` becomes
"WebGPU initialization slow (over 5000 ms); ordinary DOM stays presented and
admission continues.", `metrics.admission.slowInits` counts it, status is
published and a `console.warn` is logged. The page is ordinary DOM throughout
(the output canvas is not revealed until the engine exists), so it stays visible,
interactive and crawlable. When the engine arrives it is adopted and admission
continues. `enable()` resolves when admission finishes. A rejected request is a
GPU error and falls back with a diagnosis as before. Only a caller can end a wait
that never answers: explicit `disable()`/`dispose()` (or a policy recovery)
settles every wait of the admission (the settle before the request, the request
itself and the visibility wait) at once instead of waiting on the GPU, recovers to
DOM and disposes the late engine if it ever arrives. A tab hidden while the request
was pending does not revoke GPU: when the engine lands, ordinary DOM stays presented
(`reason`: "WebGPU engine ready; ordinary DOM stays presented until the document is
visible, then admission continues."), the wait is cancellable, and admission
continues when the document is visible again, re-measuring size and policy then (an
`enable()` requested while already hidden keeps its earlier behaviour: admission
refuses a hidden surface). A second `enable()` issued while one
is running queues behind it and sees its result. After a cancellation, new
admission is refused ("Previous engine admission has not settled: an abandoned
engine request is still outstanding; enable() is accepted again once it settles")
while the abandoned request is outstanding. A never-answering GPU therefore leaves the page
on DOM with the slow reason and `enable()` pending until `disable()`/`dispose()`;
this is a deliberate choice, not a bounded fallback.
`metrics.admission.engineMs` is the last engine-creation time and
`admittingMs` the time from showing the invisible canvas (start of the probe) to the first
complete GPU frame; `swapMs` the part of it from moving the root into the canvas to
that frame (the window held under the DOM frame), and `cover` how the swap was
held (`view-transition`, or `none`). Native paint waits are bounded at 1500 ms. These limits do not guarantee timely
browser/driver recovery from a physical crash.

### Seamless first admission

From `enable()` to `gpu`, every frame the compositor presents shows the content: the
ordinary DOM, then (briefly) the browser's own snapshot of that DOM frame, then a complete
GPU frame of the same content. Never black, white or empty (issue #202; before, the output
was one black and two to four white frames, 60-85 ms warm, up to about 0.9 s on heavy
Instrument pages).

**Sequence.**

1. The engine exists. The output canvas is displayed but invisible (`opacity: 0`, the
   caller's inline value restored later) and inert (`pointer-events: none`); the root is
   still in the ordinary host, which is presented. Functional admission (probe, readback,
   geometry and clip checks) runs now, in mode `dom` with `initializing`. Layout, DPR or
   membership changes keep the DOM correct as in any DOM period.
2. The successor composition is prepared without native geometry, drawing or paint requests
   (textures sized from the current layout, shaders, pipelines). If the layers, their
   sizes or the output size moved meanwhile, it is prepared again (at most four times).
3. One task (the swap) moves the root into the canvas, applies the GPU presentation,
   hides the ordinary host, applies the native hit geometry, reveals the canvas and requests a paint. It runs inside the update
   callback of a same-document view transition, so the DOM frame that was presented stays on
   screen (the transition's pseudo-elements are paused at their start, the live document
   renders underneath).
4. The next frame's `paint` event uploads the root's fresh pixels and draws the first
   complete frame; the browser presents it one frame later. After one more frame the
   transition is skipped, which shows the live document, whose canvas already holds the
   first GPU frame. Mode becomes `gpu`.

A failure before step 3 leaves the DOM exactly as it was (the root never moved); a failure
after it recovers as any admission failure does (same root, same state, `disable`-style
fences), with the held frame released in the same task.

**Why the hold, and what it is.** The root's pixels exist only once it is a canvas descendant, and the
tested build presents a WebGPU draw made in the paint event one frame after it (a 2D draw is
documented to appear in the same frame; WebGPU does not). Without a hold the swap frame is
blank. The hold keeps the **last presented DOM frame** (the browser's snapshot of it) on screen
across the swap. It is **bounded**: about three frames normally, never an admission; it ends as soon as the
first GPU frame has been presented (after the GPU finished the draw, `queue.onSubmittedWorkDone()`, and one more
frame); every failure, cancellation (`disable`, `dispose`, policy, device loss) and recovery ends it at once;
and a hard bound of 500 ms (`HOLD_MAX_MS`) ends it whatever happens. No pixel is invented or drawn, no control
cloned. It does not cover updates with older pixels for longer than those frames: a DOM update made inside the hold
appears when it ends, as ordinary one-frame presentation latency; the first GPU frame is captured at the swap.

Facts of the platform the hold has, all tested: while a view transition runs the browser's hit testing returns the
document root, so a *pointer* event inside the hold is not delivered to a control (a keypress goes to the focused
control and is kept). Hence the swap never starts between a pointer press and its release (it waits, bounded at 1 s),
which cannot split a click; a click or tap that lands wholly inside the hold (about 50 ms) is the one input that is
lost. The hold style is a constructed stylesheet (no `style-src` allowance needed). The cover is skipped (the swap then
runs directly, and its first frame can be blank) when the browser has no `document.startViewTransition`, cannot report a
running transition (`document.activeViewTransition`), the document is not visible, or the application's own view
transition is running (never interrupted); `metrics.admission.cover` is `none` then. A missing cover never revokes GPU.

**Upstream check and proofs** (2026-10-21). WICG html-in-canvas default-branch HEAD
`5fb3df86d84de598c7f0fcfc5ee53de1df067e7d` (2026-10-09, "Update webGL.html"); the Chromium
hotlist 6783002 is not readable from a script shell (tracker access limit); tested Chrome
Canary 158.0.8114.0, Windows 11, headless and headed. The proposal says drawing commands
made in the `paint` event appear in the current rendering update and DOM changes made in it
in the next; neither was assumed. Functional pixel probes on the installed build (raw WebGPU
page, CDP screencast, `drawElementImageToTexture` into a texture read back, frames classified by
pixel):

| Behaviour | Result |
| --- | --- |
| Canvas `display: none` / `visibility: hidden` | `paint` fires, but no paint record: `getElementImageDefaultSize` throws "No cached paint record", capture reads transparent |
| Canvas `opacity: 0` (also with the ordinary host visible) | `paint` fires, capture exact (`[255,0,0,255]`, size 100x50) |
| Canvas children outside `drawElementImage` | not painted (a displayed canvas with the root inside and no draw is blank) |
| WebGPU draw in the `paint` event | presented one frame later: warm buffer green, paint draws blue gives green then blue; a draw in `requestAnimationFrame` is presented in the same frame |
| DOM write in the `paint` event | takes effect one frame later (reveal in paint: one blank frame) |
| Swap (move, reveal, hide) with the draw in paint, no cover | a stale or blank frame precedes the GPU frame (also for a canvas never presented: blank only) |
| The same swap under a held view transition (paused pseudo-elements, skipped after three frames) | old DOM frame, old DOM frame, GPU frame: no blank frame, also for a cold canvas, headless and headed |
| A view transition whose update callback awaits a paint or frame | rendering is suppressed during the callback and it stalls for 4 s: the callback must return at once |

Screencast frames of the surface page, DPR 1 and 2 (headless and headed) and of the heavy
Instrument page (`instrument-post-core.html`, 250 controls): before, 4-5 blank frames; after, none
(`tests/browser/seamless-admission.test.mjs`). The after-swap frames of the heavy page
keep the pre-existing progressive build of the instrument post chain (a few reference pixels
still settling for about 0.5 s), unchanged by this work.

**Limits.** The swap relies on the successor being complete when the first paint arrives. If the
native capture grid of a layer turns out larger than its prepared texture (a fractional grid,
or a layout that differs between the ordinary host and the canvas), the first paint only
reconciles and the frame after it draws; the bounded hold covers that too (up to its 500 ms bound), and without a
hold a blank frame is possible. A tab hidden while the functional probe runs still ends the probe with a
diagnosed fallback to DOM (a hidden tab between the probe and the swap waits for visibility); the heavy-page post
chain keeps its progressive build after admission (a few flat reference pixels still settle for about 0.5 s, the same
as before this change). Physical-display continuity is not claimed: screencast frames are compositor frames, not
scan-out; the recordings do not cover browsers without view transitions, a `style-src`/CSP variant, or other GPUs.

### Evidence boundaries

Actual loss fixtures obtain the configured public device, call `destroy()` and
await its real `lost` promise. This proves genuine WebGPU loss delivery induced
by explicit destruction (`reason: "destroyed"`), **not** physical GPU-reset,
driver-crash or browser-process-crash recovery. Tests cover idle and active
motion in production-profiling and actual development StrictMode, admission
delivery, fresh reentry and repeated loss/cleanup. Rendered DOM pixels, real
pointer/keyboard input, hook state, control/container identity, values, focus
and selection are asserted.

Healthy pending/rejected/delayed fence and delayed old-generation delivery
tests are explicitly synthetic timing/failure fixtures. Subsequent device
destruction in the pending/rejected cases still delivers actual loss.
No mocks are substituted for the four main actual-loss tests.

Resource ledgers count owned roots, canvases, pending/active engines, textures,
effects/renderers, retained native capture textures, listeners, native paint waits, scheduled refresh,
loss observers, probe DOM/readbacks and pending cleanup. Motion RAF waits and demo startup RAF are
also cancelled/accounted on recovery/disposal. Retention is visible, not a leak-free
claim. Final successful cleanup reaches zero; this is not a heap or driver
memory measurement. The demo's production commit measurement uses the public
`react-dom/profiling` renderer and subtree `Profiler.onRender`, not effect
counts or ordinary production Profiler callbacks.
The injected root and `flushSync` must be a matching public renderer pair;
React18's standard and profiling entries have independent batching state.
Actual development uses the ordinary client pair, with real StrictMode.
The bounded [React18/19 matrix and measured costs](measurements.md) retain
normal invalidation and main dependency pins.

Twenty StrictMode mount/GPU/unmount cycles persist **every retired controller
state**, asserting zero old core/runtime resources and demo action listeners
after each disposal. Each replacement separately has one engine/two layers,
stable environment/observer counts and four installed demo action listeners.
The final lifetime also reaches zero. This is not inferred from constant new
instance counts, nor a browser heap or driver-memory measurement.
The demo HMR handler waits for old disposal before creating a new adapter/root
lifetime; it deliberately resets demo state, unlike state-preserving runtime
fallback. A retained healthy cleanup prevents replacement rather than forcing
unsafe teardown.

See the [verification matrix](verification.md) for precise evidence and fixture
boundaries. Bounded headful TODO/native keyboard/pixels and original control
AX-tree evidence are recorded separately in the parent-owned Phase 6 report;
they do not establish screen-reader or OS IME behavior.
Untested: physical resets, OS IME,
screen readers, arbitrary portal targets, iframe continuity, framework/hydrated
roots, arbitrary CSS/layout and wider browser/device coverage.
General CSS/WAAPI translation and unrestricted decorative shader APIs remain
unsupported beyond the bounded contracts above. License choice and publication
are separate decisions; nothing here promises a release.
