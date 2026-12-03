import type { ReactElement } from 'react';
import { useEffect, useId, useState } from 'react';

import type { PreviewSelectionReader, SelectionSnapshot } from '../selection.ts';
import { FootprintDetails } from './footprint-details.tsx';

type PanelState = 'closed' | 'preview' | 'pinned';

function showPreview(current: PanelState): PanelState {
  return current === 'closed' ? 'preview' : current;
}

function hidePreview(current: PanelState): PanelState {
  return current === 'preview' ? 'closed' : current;
}

export function SelectionDock({
  sessionId,
  reader,
}: {
  sessionId: string;
  reader: PreviewSelectionReader;
}): ReactElement | null {
  const [observed, setObserved] = useState<SelectionSnapshot>();
  const [panel, setPanel] = useState<PanelState>('closed');
  const id = useId();
  useEffect(() => reader.subscribeCurrent(sessionId, setObserved), [reader, sessionId]);
  const items = observed?.scope.sessionId === sessionId ? observed.items : [];
  if (items.length === 0) {
    return null;
  }

  const open = panel !== 'closed';

  return (
    <div
      style={{ position: 'relative', display: 'inline-block', maxWidth: '100%' }}
      onMouseEnter={() => setPanel(showPreview)}
      onMouseLeave={() => setPanel(hidePreview)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setPanel(hidePreview);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.currentTarget.querySelector('button')?.focus();
          setPanel('closed');
          event.stopPropagation();
        }
      }}
    >
      <button
        aria-controls={id}
        aria-expanded={open}
        type="button"
        style={{
          background: 'transparent',
          color: 'inherit',
          border: '1px solid currentColor',
          borderRadius: 8,
          padding: '4px 8px',
          textAlign: 'left',
          cursor: 'pointer',
        }}
        onClick={() => setPanel((current) => (current === 'pinned' ? 'closed' : 'pinned'))}
        onFocus={() => setPanel(showPreview)}
      >
        {items.length} PCB {items.length === 1 ? 'footprint' : 'footprints'} selected ·{' '}
        {items
          .slice(0, 4)
          .map((item) => item.reference)
          .join(', ')}
        {items.length > 4 ? ` +${items.length - 4}` : ''}
      </button>
      {open ? (
        <div
          aria-label="PCB selection details"
          id={id}
          role="region"
          style={{
            position: 'absolute',
            insetInlineStart: 0,
            bottom: '100%',
            zIndex: 20,
            width: 'min(28rem, 80vw)',
            maxHeight: 'min(25rem, 40dvh)',
            overflow: 'auto',
            overscrollBehavior: 'contain',
            padding: '4px 12px',
            border: '1px solid var(--dsw-alias-border-l2, currentColor)',
            borderRadius: 8,
            color: 'var(--dsw-alias-label-primary, CanvasText)',
            backgroundColor: 'var(--dsw-alias-bg-layer-1, Canvas)',
            fontSize: '0.875rem',
            lineHeight: 1.45,
          }}
          onFocusCapture={() => setPanel('pinned')}
          onPointerDownCapture={() => setPanel('pinned')}
        >
          {items.map((item) => (
            <FootprintDetails item={item} key={item.id} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
