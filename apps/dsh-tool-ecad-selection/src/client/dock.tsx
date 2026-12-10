import type { ReactElement } from 'react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import type {
  PcbSelectionItem,
  PreviewSelectionReader,
  PreviewSelectionService,
  SelectionSnapshot,
} from '../selection.ts';
import { isRecord, selectionKey } from '../selection.ts';
import { FootprintDetails } from './footprint-details.tsx';

type PanelState = 'closed' | 'preview' | 'pinned';
type RemovalFocus = { boardId: string; key: string; index: number; button: HTMLButtonElement };

function itemLabel(item: PcbSelectionItem): string {
  switch (item.kind) {
    case 'pcb-footprint': {
      return item.reference || 'Footprint';
    }
    case 'pcb-pad': {
      return `${item.reference || 'Footprint'} pad ${String(item.data.number || 'unnumbered')}`;
    }
    case 'pcb-track': {
      return `Track · ${String(item.data.layer)}`;
    }
    case 'pcb-via': {
      return 'Via';
    }
  }
}

function coordinates(value: unknown): string | undefined {
  if (isRecord(value) && typeof value.x === 'number' && typeof value.y === 'number') {
    return `X ${value.x} mm / Y ${value.y} mm`;
  }
}

function itemDetails(item: Exclude<PcbSelectionItem, { kind: 'pcb-footprint' }>) {
  const { data } = item;
  const at = isRecord(data.at) ? coordinates(data.at.position) : undefined;
  const layers = Array.isArray(data.layers) ? data.layers.join(', ') : undefined;
  const padSize =
    isRecord(data.size) && typeof data.size.x === 'number' && typeof data.size.y === 'number'
      ? `${data.size.x} × ${data.size.y} mm`
      : undefined;
  const dimensions =
    item.kind === 'pcb-via'
      ? [
          ['Diameter', `${String(data.size)} mm`],
          ['Drill', `${String(data.drill)} mm`],
        ]
      : [];
  return [
    ['Layers', layers],
    ['Net', isRecord(data.net) ? data.net.name : data.net],
    [item.kind === 'pcb-pad' ? 'Position in footprint' : 'Position', at],
    ['Start', coordinates(data.start)],
    ['End', coordinates(data.end)],
    ['Size', padSize],
    ['Width', typeof data.width === 'number' ? `${data.width} mm` : undefined],
    ...dimensions,
  ];
}

function showPreview(current: PanelState): PanelState {
  return current === 'closed' ? 'preview' : current;
}

function hidePreview(current: PanelState): PanelState {
  return current === 'preview' ? 'closed' : current;
}

function SelectionRow({
  item,
  onRemove,
}: {
  item: PcbSelectionItem;
  onRemove: ((button: HTMLButtonElement) => Promise<void>) | undefined;
}): ReactElement {
  const [status, setStatus] = useState<'idle' | 'pending' | 'failed'>('idle');
  const label = itemLabel(item);

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8 }}>
        {item.kind === 'pcb-footprint' ? (
          <FootprintDetails item={item} />
        ) : (
          <details style={{ paddingBlock: 8 }}>
            <summary>{label}</summary>
            <dl>
              {itemDetails(item).map(([name, value]) =>
                typeof value === 'string' || typeof value === 'number' ? (
                  <div key={String(name)}>
                    <dt>{String(name)}</dt>
                    <dd>{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          </details>
        )}
        {onRemove ? (
          <button
            aria-disabled={status === 'pending'}
            aria-label={`Remove ${label} from selection`}
            data-selection-remove=""
            title={`Remove ${label} from selection`}
            type="button"
            style={{
              alignSelf: 'start',
              minWidth: 28,
              minHeight: 28,
              marginBlockStart: 4,
              border: 0,
              background: 'transparent',
              color: 'inherit',
              cursor: status === 'pending' ? 'wait' : 'pointer',
              fontSize: '1rem',
            }}
            onClick={(event) => {
              if (status === 'pending') {
                return;
              }
              setStatus('pending');
              void onRemove(event.currentTarget).then(
                () => setStatus('idle'),
                () => setStatus('failed'),
              );
            }}
          >
            ×
          </button>
        ) : null}
      </div>
      {status === 'failed' ? <p role="status">Could not remove {label}. Try again.</p> : null}
    </div>
  );
}

export function SelectionDock({
  focusComposer,
  sessionId,
  reader,
  remove,
}: {
  focusComposer?: () => void;
  sessionId: string;
  reader: PreviewSelectionReader;
  remove?: PreviewSelectionService['remove'];
}): ReactElement | null {
  const [observed, setObserved] = useState<SelectionSnapshot>();
  const [panel, setPanel] = useState<PanelState>('closed');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const removalFocusRef = useRef<RemovalFocus>();
  const id = useId();
  useEffect(
    () =>
      reader.subscribeCurrent(sessionId, (next) => {
        setObserved(next);
        if (!next?.items.length) {
          setPanel('closed');
        }
      }),
    [reader, sessionId],
  );
  const snapshot = observed?.scope.sessionId === sessionId ? observed : undefined;

  useLayoutEffect(() => {
    const request = removalFocusRef.current;
    if (!request) {
      return;
    }
    if (!snapshot || snapshot.scope.boardId !== request.boardId) {
      removalFocusRef.current = undefined;
      return;
    }
    if (snapshot.items.some((item) => selectionKey(item) === request.key)) {
      return;
    }
    removalFocusRef.current = undefined;
    const { activeElement, body } = request.button.ownerDocument;
    if (activeElement !== body && activeElement !== request.button) {
      return;
    }
    if (snapshot.items.length === 0) {
      focusComposer?.();
      return;
    }
    const buttons =
      detailsRef.current?.querySelectorAll<HTMLButtonElement>('[data-selection-remove]');
    const next = buttons?.[Math.min(request.index, buttons.length - 1)];
    (next ?? triggerRef.current)?.focus();
  }, [focusComposer, snapshot]);

  if (!snapshot?.items.length) {
    return null;
  }
  const { items, scope } = snapshot;

  const open = panel !== 'closed';
  const unit = items.every((item) => item.kind === 'pcb-footprint') ? 'footprint' : 'object';

  return (
    <div style={{ paddingInline: 'var(--dsh-composer-side-clearance, 0px)' }}>
      <div
        style={{
          position: 'relative',
          inlineSize: '100%',
          maxInlineSize: 'var(--dsh-composer-card-max-width, 100%)',
          marginInline: 'auto',
        }}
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
          ref={triggerRef}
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
          {items.length} PCB {unit}
          {items.length === 1 ? '' : 's'} selected · {items.slice(0, 4).map(itemLabel).join(', ')}
          {items.length > 4 ? ` +${items.length - 4}` : ''}
        </button>
        {open ? (
          <div
            aria-label="PCB selection details"
            id={id}
            ref={detailsRef}
            role="region"
            style={{
              position: 'absolute',
              insetInlineStart: 0,
              bottom: '100%',
              zIndex: 20,
              boxSizing: 'border-box',
              inlineSize: 'min(28rem, 100%)',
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
            {items.map((item, index) => (
              <SelectionRow
                item={item}
                key={JSON.stringify([scope.boardId, selectionKey(item)])}
                onRemove={
                  remove &&
                  (async (button) => {
                    const request = {
                      boardId: scope.boardId,
                      key: selectionKey(item),
                      index,
                      button,
                    };
                    if (button.ownerDocument.activeElement === button) {
                      removalFocusRef.current = request;
                    }
                    try {
                      await remove(scope, [{ kind: item.kind, id: item.id }]);
                    } catch (error) {
                      if (removalFocusRef.current === request) {
                        removalFocusRef.current = undefined;
                      }
                      throw error;
                    }
                  })
                }
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
