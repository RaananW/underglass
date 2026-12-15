/**
 * `@underglass/ui/reference`: the Strata rendering model (`docs/ui-library/rendering-model.md`) as plain TypeScript,
 * with no GPU and no DOM: the scene format and its validation, and the reference shading of the Relief, Objects,
 * Scene and Instrument levels that core's materials are checked against. Tools and tests use it; an application
 * that only presents Strata components does not need it.
 * Advanced: this entry may change in a minor release (`docs/api.md`, *Versioning and stability*).
 */
export { sceneFaces, sceneObjects, bevelProfiles, isSceneObject, scenePrimitiveBudget, sceneSettings, validateScene } from "../tokens/scene.ts";
export type { BevelProfile, SceneEntry, SceneFace, SceneIssue, SceneMaterial, SceneObject, SceneObjectKind, ScenePrimitive, SceneSettings, SceneState, StrataReliefScene, StrataScene } from "../tokens/scene.ts";
export { cameraOf, domeHit, domeObjects, environmentTerm, objectDistance, objectDrawable, reliefEquivalent, resolveObject, sideNormal, solidObjects, studio } from "../tokens/objects.ts";
export type { DomeHit, ResolvedObject } from "../tokens/objects.ts";
export { bevelSlopeMax, drawnArea, guardRamp, lightVector, profileAngle, renderScene, roundedBoxDistance, shadePoint, shadingTerms } from "../tokens/shade.ts";
export type { CapturedColour, Rgb01, Rgba, ShadingTerms } from "../tokens/shade.ts";
export { backdropColour, environmentColumns, environmentRows, environmentSample, particleAt, particleOrder, shadeStage, stageParticleBudget, validateEnvironmentMap, validateStageScene } from "../tokens/stage.ts";
export type { EnvironmentMap, StageIssue, StageParticle, StageScene } from "../tokens/stage.ts";
export {
  BOUNDS_TOLERANCE, CAMERA_FLOOR, CONTAINMENT_MARGIN, DIELECTRIC_F0, ENVIRONMENT_SAMPLES, INSTRUMENT_EMITTERS, PART_CONTRAST, PART_EXPOSURE, PREFILTER_MIPS,
  encodePart, environmentTurn, reflectanceTable, specularEnvironment, studioIrradiance, INSTRUMENT_MATERIALS, INSTRUMENT_MATERIALS_CEILING, INSTRUMENT_OBJECTS, INSTRUMENT_OBJECT_PARTS,
  INSTRUMENT_PARTS_PER_LAYER, INSTRUMENT_PROFILES, INSTRUMENT_PROTECTED, INSTRUMENT_SCENE_PARTS, InstrumentSceneError, REFERENCE_STAGE, STUDIO_DEFAULTS,
  bindingVertex, boxDistance, boxForTravel, cameraDistance, capColour, captureTexture, drift, emitterTerm, enc, faceEmitters, faceFactor, glassSample,
  instrumentFaceScene, lin, mapShadowed, multiply, objectContained, partCaster, partColour, partHit, partKinds, partMatrix, partShadow, partTerms,
  posedVertices, poseAt, poseMatrix, profileBounds, profileHeight, profileMesh, project, protectedDistance, rotate, shadeFace, shadeInstrument, shadePart,
  steppedDown, studioHdr, studioRadiance, studioRotation, transform, travelFootprint, travelSteps, validateInstrumentScene,
} from "../tokens/instrument.ts";
export type {
  Box, FaceFactor, GlassSample, InstrumentCaster, InstrumentEmitter, InstrumentObject, InstrumentPart, InstrumentPoint, InstrumentPose, InstrumentProfile,
  InstrumentRecipe, InstrumentScene, Matrix, ObjectContainment, PartHit, PartKind, PartMesh, PartShadingOptions, PartTerms, StudioTokens, TravelVertex, Vec2, Vec3,
} from "../tokens/instrument.ts";
