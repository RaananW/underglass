/**
 * `@underglass/ui/conformance`: the generators of the rendering model's conformance suites, the cases, tolerances
 * and expectations they are built from. The generated suites ship as `@underglass/ui/conformance/*.json`; these are
 * for regenerating them or for checking another renderer against the reference (`@underglass/ui/reference`).
 * Advanced: this entry may change in a minor release (`docs/api.md`, *Versioning and stability*).
 */
export { buildConformance, buildObjectsConformance, buildSceneConformance, capturedFrom, conformanceCases, conformanceTolerance, objectsCases, sceneCases } from "../tokens/conformance.ts";
export type { CapturePaint, ConformanceCase, ConformanceSample, ConformanceSuite } from "../tokens/conformance.ts";
export { applyVariant, buildInstrumentConformance, instrumentCases, instrumentExpectations, instrumentScales, instrumentTolerance } from "../tokens/instrument-conformance.ts";
export type { ExactSample, InstrumentCase, InstrumentCheck, InstrumentSuite, InstrumentVariant, RatioSample, SampledSeed, ScaledColour } from "../tokens/instrument-conformance.ts";
