export interface PlaygroundTemplate {
  id: string;
  title: string;
  archetype: string;
  description: string;
  source: string;
}

export const PLAYGROUND_TEMPLATES: readonly PlaygroundTemplate[] = [
  {
    id: 'protein-dna-binding',
    title: 'Protein–DNA binding',
    archetype: 'DNA binding',
    description: 'A transcription factor binds a DNA promoter, becomes activated, and recruits a coactivator in 3 steps.',
    source: `schemaVersion: 8

mechanism:
  id: protein-dna-binding
  name: Protein–DNA binding
  description: >
    A transcription factor engages a promoter site on double-stranded DNA, undergoes
    activating phosphorylation, and recruits a coactivator to initiate regulation.

compartments: [nucleus]

actors:
  - id: dna
    type: dna
    label: DNA
    compartment: nucleus
    nucleic: { length: 40 }
    sites:
      - id: promoter
        span: [12, 22]
        label: Promoter

  - id: factor
    type: protein
    label: Transcription factor
    color: "#5aa9a0"
    compartment: nucleus
    initial: { activity: inactive }
    footprint: { length: 10, form: duplex }

  - id: coactivator
    type: protein
    label: Coactivator
    color: "#8b78d0"
    compartment: nucleus
    initial: { visible: false }

steps:
  - id: bind-promoter
    title: Promoter binding
    summary: The transcription factor docks on the DNA promoter
    actions:
      - type: occupy
        actor: factor
        target: dna.promoter

  - id: activate-factor
    title: Factor activation
    summary: Phosphorylation switches the bound factor to its active state
    actions:
      - type: phosphorylate
        actor: factor
      - type: activate
        actor: factor

  - id: recruit-coactivator
    title: Coactivator recruitment
    summary: The active factor recruits a coactivator complex to the promoter
    actions:
      - type: recruit
        actor: coactivator
        target: factor
`,
  },
  {
    id: 'membrane-nucleus-signalling',
    title: 'Membrane → nucleus signalling',
    archetype: 'Cell signalling',
    description: 'An extracellular ligand activates a membrane receptor, phosphorylating a cytoplasmic effector that translocates to the nucleus.',
    source: `schemaVersion: 8

mechanism:
  id: membrane-nucleus-signalling
  name: Membrane to nucleus signalling
  description: >
    An extracellular ligand binds a transmembrane receptor, triggering activation of a
    cytoplasmic effector that translocates into the nucleus to engage a target gene.

compartments: [extracellular, membrane, cytoplasm, nucleus]

actors:
  - id: ligand
    type: molecule
    label: Ligand
    color: "#e0a03c"
    compartment: extracellular

  - id: receptor
    type: protein
    label: Receptor
    color: "#5aa9a0"
    compartment: membrane
    initial: { activity: inactive }
    interfaces:
      - id: extracellular

  - id: effector
    type: protein
    label: Signal effector
    color: "#8b78d0"
    compartment: cytoplasm
    initial: { activity: inactive }

  - id: target-gene
    type: dna
    label: Target gene
    compartment: nucleus
    nucleic: { length: 40 }
    sites:
      - id: enhancer
        at: 20
        label: Enhancer

steps:
  - id: ligand-binding
    title: Ligand binding
    summary: Extracellular ligand engages the receptor and activates its kinase domain
    actions:
      - type: bind
        actor: ligand
        target: receptor
        targetInterface: extracellular
      - type: activate
        actor: receptor
        by: ligand

  - id: effector-activation
    title: Effector phosphorylation
    summary: The active receptor phosphorylates and activates the cytoplasmic effector
    actions:
      - type: phosphorylate
        actor: effector
        by: receptor
      - type: activate
        actor: effector
        by: receptor

  - id: nuclear-import
    title: Nuclear translocation
    summary: The activated effector moves from the cytoplasm into the nucleus
    actions:
      - type: translocate
        actor: effector
        to: nucleus

  - id: gene-binding
    title: Target gene engagement
    summary: The nuclear effector binds the enhancer of its target gene
    actions:
      - type: bind
        actor: effector
        target: target-gene.enhancer
`,
  },
  {
    id: 'dna-break-repair',
    title: 'DNA break & repair',
    archetype: 'DNA repair',
    description: 'A single-strand DNA break recruits a damage sensor and DNA ligase, which seals the backbone.',
    source: `schemaVersion: 8

mechanism:
  id: dna-break-repair
  name: DNA break and repair
  description: >
    A single-strand break interrupts the DNA backbone, triggering recruitment of a damage
    sensor and DNA ligase to seal the break and restore strand continuity.

compartments: [nucleus]

actors:
  - id: dna
    type: dna
    label: DNA
    compartment: nucleus
    nucleic: { length: 48 }
    sites:
      - id: break-site
        at: 24
        strand: top
        label: Break site

  - id: sensor
    type: protein
    label: Damage sensor
    color: "#e0a03c"
    compartment: nucleus
    initial: { visible: false }

  - id: ligase
    type: protein
    label: DNA ligase
    color: "#5aa9a0"
    compartment: nucleus
    initial: { visible: false }

steps:
  - id: strand-break
    title: DNA backbone break
    summary: A single-strand break opens in the top DNA strand
    actions:
      - type: cleave
        target: dna.break-site
        lesion: single-strand-break

  - id: repair-recruitment
    title: Repair factor recruitment
    summary: The damage sensor recognises the break and recruits DNA ligase
    focus:
      target: dna.break-site
      actors: [sensor, ligase]
    annotations:
      - id: ssb-callout
        target: dna.break-site
        text: Exposed 3′-OH / 5′-P break ends
        emphasis: alert
    actions:
      - type: recruit
        actor: sensor
        target: dna.break-site
      - type: recruit
        actor: ligase
        target: sensor

  - id: ligation
    title: Backbone ligation
    summary: DNA ligase seals the break and repair factors dissociate
    actions:
      - type: ligate
        target: dna.break-site
        by: ligase
      - type: unbind
        actor: ligase
      - type: unbind
        actor: sensor
      - type: hide
        actor: ligase
      - type: hide
        actor: sensor
`,
  },
  {
    id: 'transcription-rna-pairing',
    title: 'Transcription / RNA pairing',
    archetype: 'Transcription',
    description: 'DNA unwinds into a bubble, a nascent RNA pairs via an alignment, extends along the template, and releases.',
    source: `schemaVersion: 8

mechanism:
  id: transcription-rna-pairing
  name: Transcription and RNA pairing
  description: >
    RNA polymerase unwinds a transcription bubble on DNA. A short nascent RNA pairs with
    the template strand through a declared alignment, extends 5′→3′, and then releases as
    the duplex re-anneals.

compartments: [nucleus]

actors:
  - id: dna
    type: dna
    label: Template DNA
    compartment: nucleus
    nucleic: { length: 48 }
    sites:
      - id: bubble
        span: [10, 34]
        label: Transcription bubble

  - id: rna
    type: rna
    label: Nascent RNA
    compartment: nucleus
    nucleic: { length: 24 }
    sites:
      - id: three-prime
        at: 4
        label: "3′ end"
    initial:
      visible: false
      nucleic:
        missing: [{ strand: top, from: 4, to: 24 }]
        nascent: [{ strand: top, from: 0, to: 4 }]

  - id: pol
    type: protein
    label: RNA polymerase
    color: "#5aa9a0"
    compartment: nucleus

alignments:
  - id: rna-dna
    a: { acid: rna, span: [0, 24] }
    b: { acid: dna, span: [10, 34] }

steps:
  - id: unwind-bubble
    title: Bubble opening
    summary: RNA polymerase separates the two DNA strands across the transcription bubble
    actions:
      - type: unwind
        target: dna.bubble
        by: pol

  - id: pair-rna
    title: Nascent RNA pairing
    summary: The first four nucleotides of the nascent RNA pair with the template strand
    actions:
      - type: show
        actor: rna
      - type: pair
        target: rna
        span: [0, 4]
        with: dna
        alignment: rna-dna

  - id: extend-rna
    title: RNA elongation
    summary: RNA polymerase extends the 3′ end along the aligned DNA template
    actions:
      - type: extend
        target: rna.three-prime
        length: 20
        by: pol

  - id: release-rna
    title: Transcript release
    summary: The finished RNA unpairs and the DNA bubble re-anneals
    actions:
      - type: unpair
        target: rna
      - type: anneal
        target: dna.bubble
`,
  },
];
