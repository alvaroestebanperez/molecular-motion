import { useEffect, useId, useRef, useState } from 'react';
import { PLAYGROUND_TEMPLATES, type PlaygroundTemplate } from './playground-templates';

interface TemplateMenuProps {
  onSelect(template: PlaygroundTemplate): void;
}

/**
 * Lightweight header button + accessible modal dialog for starting a mechanism
 * from one of the biological archetype templates.
 */
export function TemplateMenu({ onSelect }: TemplateMenuProps) {
  const [open, setOpen] = useState(false);

  return <>
    <button
      type="button"
      className="playground__secondary-btn template-btn"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => setOpen(true)}
    >
      New from template
    </button>
    {open && <TemplateDialog
      onClose={() => setOpen(false)}
      onSelect={template => {
        onSelect(template);
        setOpen(false);
      }}
    />}
  </>;
}

function TemplateDialog({
  onClose,
  onSelect,
}: {
  onClose(): void;
  onSelect(template: PlaygroundTemplate): void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
  }, []);

  return <dialog
    ref={dialogRef}
    className="share-dialog template-dialog"
    aria-labelledby={titleId}
    onClose={onClose}
  >
    <div className="share-dialog__heading">
      <h2 id={titleId}>Start from a biological template</h2>
      <button type="button" aria-label="Close" onClick={() => dialogRef.current?.close()}>×</button>
    </div>
    <p>Choose a compact, ready-to-edit archetype to replace the current YAML in the editor.</p>
    <ul className="template-list">
      {PLAYGROUND_TEMPLATES.map(template => <li key={template.id}>
        <button
          type="button"
          className="template-card"
          onClick={() => onSelect(template)}
        >
          <span className="template-card__head">
            <strong>{template.title}</strong>
            <span className="template-card__tag">{template.archetype}</span>
          </span>
          <span className="template-card__desc">{template.description}</span>
        </button>
      </li>)}
    </ul>
  </dialog>;
}
