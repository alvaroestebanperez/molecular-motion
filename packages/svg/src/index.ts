export { annotationLines, buildSvgScene, chainReach, defaultColor, HELIX, NUCLEIC_ORIGIN_PALETTE, PAIRING, pairingGeometry, pairingLoopGeometry } from './scene';
export type { PairingGeometry, PairingLoopGeometry, SceneActor, SceneAnnotation, SceneCompartmentConflict, SceneFocusBox, SceneFootprint, SceneConnection, SceneLesion, SceneNucleicAcid, SceneOptions, ScenePairing, ScenePairingLoop, ScenePairingSegment, SceneSite, SceneStrandSpan, SvgScene } from './scene';
// What a renderer other than SVG needs to draw a scene: the same geometry, before it becomes markup.
export {
  actorChainGeometry, actorParticles, actorRepeatedMarker, areaLabels, calloutText, freeStrandEnds, helixPhase, helixY, JOIN, joinGeometry,
  MOLECULE_ACTOR_SCALE, moleculeTopology, strandIndex, strandMissingAt, strandRelaxation,
} from './scene';
export type { JoinGeometry, SceneAreaLabel, SceneJoin, SceneMembrane, SceneRegion, SceneTag } from './scene';
export { coordinateMapOf } from './coordinate-map';
export type { CoordinateMap } from './coordinate-map';
export { describeScene, LESION_LABELS, membraneSceneCss, mix, molecularMotionCss, nucleicLayerMarkup, renderSvg, THEME_TOKENS } from './render';
export { geometryFrame, interpolateGeometry } from './frame';
export { layoutReservation, mechanismReservation } from './layout-reservation';
export type { LayoutReservation, ReservationOptions } from './layout-reservation';
export type { FramePairing, FramePairingSegment, GeometryFrame } from './frame';
export type { RenderOptions } from './render';
export { exportCss, exportPng, exportSvg } from './export';
export type { ExportOptions, PngOptions } from './export';
export {
  ACTION_ARROW_STROKE,
  ACTION_VISUAL_STYLES,
  actionArrowGeometry,
  autoArrowCurvature,
  renderActionArrow,
  contactOffset,
  contactOutline,
  firstContact,
  nascentStrandGeometry,
  primitiveCss,
  PROTEIN_MORPHOLOGIES,
  proteinAnchors,
  proteinGeometry,
  proteinProfileGeometry,
  renderProteinArchitectureSurface,
  proteinMorphology,
  proteinOutlineWidth,
  proteinSurfacePoint,
  renderActionVisual,
  renderCompartmentPrimitive,
  renderInteractionPrimitive,
  renderLesionPrimitive,
  membraneGeometry,
  renderMembranePrimitive,
  renderModificationPrimitive,
  renderNucleicAcidPrimitive,
  renderProteinPrimitive,
  renderProteinSurface,
  renderSmallMoleculePrimitive,
  smallMoleculeAtoms,
  smallMoleculeGeometry,
  renderTransmembranePrimitive,
  renderUnitChainPrimitive,
  shapesOverlap,
  transmembraneGeometry,
  UBIQUITIN_RADIUS,
  ubiquitinGeometry,
} from './primitives';
export type {
  ActionArrowEnd,
  ActionArrowGeometry,
  ActionArrowMark,
  ActionArrowOptions,
  ActionArrowVariant,
  ActionVisualKind,
  CompartmentOptions,
  CompartmentVisualKind,
  ContactShape,
  ContactSide,
  DnaVisualState,
  FirstContact,
  InteractionKind,
  InteractionOptions,
  MembraneGeometry,
  MembraneLeaflet,
  MembraneLipid,
  MembraneOptions,
  MembranePoint,
  MembraneShape,
  NascentStrandGeometry,
  ModificationVisualKind,
  NucleicAcidOptions,
  ProteinAnchors,
  ProteinMorphology,
  ProteinPoint,
  ProteinPrimitiveOptions,
  ProteinSphere,
  ProteinVisualState,
  MoleculeElement,
  MoleculeMark,
  MoleculeRingSystem,
  MoleculeSubstituent,
  MoleculeUnit,
  SmallMoleculeGeometry,
  SmallMoleculeOptions,
  SmallMoleculeTopology,
  TransmembraneDomain,
  TransmembraneGeometry,
  TransmembraneOptions,
  TransmembraneSpan,
  UnitChainOptions,
  VisualLesion,
} from './primitives';
export {
  MOLECULAR_VOCABULARY, SMALL_MOLECULE_TOPOLOGIES, VOCABULARY_CATEGORY_LABELS, VOCABULARY_SVG_CSS,
  nucleicAcid, proteinSurface, renderVocabularyGlyph, smallMolecule,
} from './vocabulary';
export type { VocabularyCategory, VocabularyItem, VocabularyRenderOptions, VocabularyVisual } from './vocabulary';

export { MODIFICATION_VISUAL_PROFILES, resolveModificationVisualProfile } from './modification-profiles';
export { repeatedMarkerGeometry, renderRepeatedMarker } from './repeated-marker';
export type { ModificationVisualProfile, ModificationVisualProfiles, RepeatedMarker } from './repeated-marker';

export { PROTEIN_ARCHITECTURES, PROTEIN_FOLDS, PROTEIN_DISORDERS, DEFAULT_PROTEIN_VISUAL_PROFILE, proteinProfileIssue, resolveProteinVisualProfile } from './protein-visual-profiles';
export type { ProteinArchitecture, ProteinFold, ProteinDisorder, ProteinVisualProfile } from './protein-visual-profiles';
export { renderProteinAssembly, proteinVisualParticles, renderProteinVisualSurface } from './protein-assembly';
export type { ProteinAssemblyOptions, ProteinAssemblyMember, ProteinActorVisual, ProteinActorVisuals } from './protein-assembly';
export { PROTEIN_PROFILE_CATALOG, COMPOSED_COMPLEX_TEST, COMPOSED_COMPLEX_VISUAL } from './vocabulary';
