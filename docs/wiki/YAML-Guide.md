# Write a mechanism in YAML

A mechanism has actors and an ordered list of steps. Give each actor a stable ID. A label controls what the reader sees, while an ID lets the actions refer to the same actor across frames.

## Draw a binding event

Open the [playground](https://molecular-motion.alvaroesteban.dev/app/#/playground). Save any work you want to keep, then replace the editor contents with this entire document.

```yaml
schemaVersion: 7
mechanism:
  id: protein-binding
  name: A protein binds DNA
actors:
  - id: dna
    type: dna
    nucleic: { length: 60 }
    sites:
      - { id: docking, at: 30 }
  - id: reader
    type: protein
    label: Reader
steps:
  - id: free
    title: The protein is free
    actions:
      - { type: show, actor: reader }
  - id: bound
    title: The protein binds DNA
    actions:
      - { type: bind, actor: reader, target: dna.docking }
```

Select the second step. The protein should sit at the site in the middle of the DNA. Navigate back and forward to compare the two states.

## Try three edits

| Edit | Expected result |
| --- | --- |
| Change `label: Reader` to `label: Sensor` | The displayed name changes. The action still refers to `reader`. |
| Change `at: 30` to `at: 15` | The binding site shifts toward the start of the DNA. |
| Rename the site to `landing` | The old target stops resolving. Update it to `dna.landing` to restore the preview. |

## Add a third frame

Append these lines under `steps`, aligning the dash before `id` with the previous two step entries.

```yaml
  - id: released
    title: The protein leaves the site
    actions:
      - { type: unbind, actor: reader }
```

The player now has three steps. Save the complete text as `binding.yaml` to reuse it in the [developer guide](Developer-Guide.md).

## Make the figure easier to review

Use short step titles. Add a `summary` to explain why the change matters. For a real mechanism, add [references](../language.md#references) and identify the assumptions in the description. The binding example above is a drawing exercise.

[All document fields](../language.md) · [Action signatures](../actions.md) · [Troubleshooting](FAQ.md)
