import type { ReactElement } from 'react';
import { useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import type {
  PreviewSelectionReader,
  SelectedItem,
  SelectedItemRef,
  SelectionSnapshot,
} from '../selection.ts';
import { selectionKey } from '../selection.ts';
import { FootprintDetails } from './details/footprint-details.tsx';
import { groupSelection } from './details/group-selection.ts';
import { PcbRoutingDetails } from './details/pcb-routing-details.tsx';
import { SchematicDetails } from './details/schematic-details.tsx';

type PanelState = 'closed' | 'preview' | 'pinned';
type RemoveItems = (snapshot: SelectionSnapshot, items: readonly SelectedItemRef[]) => void;

function itemLabel(item: SelectedItem): string {
  if (item.kind === 'pcb-track' || item.kind === 'pcb-via') {
    const type = item.kind === 'pcb-track' ? '走线' : '过孔';
    return item.netName ? type + ' · ' + item.netName : type;
  }
  return item.reference || (item.kind === 'pcb-footprint' ? 'Footprint' : item.kind);
}

function showPreview(state: PanelState): PanelState {
  return state === 'closed' ? 'preview' : state;
}

function hidePreview(state: PanelState): PanelState {
  return state === 'preview' ? 'closed' : state;
}

export function SelectionDock({
  reader,
  remove,
}: {
  reader: PreviewSelectionReader;
  remove?: RemoveItems;
}): ReactElement | null {
  const snapshot = useSyncExternalStore(reader.subscribeCurrent, reader.getCurrent);
  if (!snapshot?.items.length) {
    return null;
  }

  return <SelectedItemsCard remove={remove} snapshot={snapshot} />;
}

function SelectedItemsCard({
  snapshot,
  remove,
}: {
  snapshot: SelectionSnapshot;
  remove: RemoveItems | undefined;
}): ReactElement {
  const [panel, setPanel] = useState<PanelState>('closed');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  const { source } = snapshot;
  const items = useMemo(() => groupSelection(snapshot.items), [snapshot.items]);
  const open = panel !== 'closed';
  const drawing = source.kind === 'schematic' ? 'Schematic' : 'PCB';
  const unit =
    source.kind === 'schematic'
      ? 'symbol'
      : items.every(({ item }) => item.kind === 'pcb-footprint')
        ? 'footprint'
        : 'object';
  const fileName = source.filePath?.split(/[\\/]/u).at(-1);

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
            triggerRef.current?.focus();
            setPanel('closed');
            event.stopPropagation();
          }
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            boxSizing: 'border-box',
            maxInlineSize: '100%',
            alignItems: 'stretch',
            verticalAlign: 'middle',
            border: '1px solid currentColor',
            borderRadius: 8,
          }}
        >
          <button
            aria-controls={open ? id : undefined}
            aria-expanded={open}
            ref={triggerRef}
            type="button"
            style={{
              background: 'transparent',
              color: 'inherit',
              border: 0,
              minInlineSize: 0,
              overflowWrap: 'anywhere',
              borderRadius: 8,
              padding: '4px 8px',
              textAlign: 'start',
              cursor: 'pointer',
            }}
            onClick={() => setPanel((state) => (state === 'pinned' ? 'closed' : 'pinned'))}
            onFocus={() => setPanel(showPreview)}
          >
            {items.length} {drawing} {unit}
            {items.length === 1 ? '' : 's'} selected ·{' '}
            {items
              .slice(0, 4)
              .map(({ item }) => itemLabel(item))
              .join(', ')}
            {items.length > 4 ? ' +' + String(items.length - 4) : ''}
          </button>
          {remove ? (
            <button
              aria-label="清空全部选区"
              title="清空全部选区"
              type="button"
              style={{
                display: 'grid',
                placeItems: 'center',
                flex: '0 0 32px',
                minBlockSize: 28,
                padding: 0,
                border: 0,
                borderInlineStart: '1px solid var(--dsw-alias-border-l2, currentColor)',
                borderRadius: '0 7px 7px 0',
                background: 'transparent',
                color: 'inherit',
                cursor: 'pointer',
              }}
              onClick={() => remove(snapshot, snapshot.items)}
            >
              <svg aria-hidden="true" height="16" viewBox="0 0 16 16" width="16">
                <path
                  d="M4 4l8 8M12 4l-8 8"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="1.75"
                />
              </svg>
            </button>
          ) : null}
        </div>
        {open ? (
          <div
            aria-label={drawing + ' selection details'}
            id={id}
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
            }}
            onFocusCapture={() => setPanel('pinned')}
            onPointerDownCapture={() => setPanel('pinned')}
          >
            {fileName ? <p>{fileName}</p> : null}
            <ul style={{ margin: 0, paddingInlineStart: 24 }}>
              {items.map(({ item, members }) => (
                <li key={selectionKey(item)}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      minBlockSize: 32,
                    }}
                  >
                    <span style={{ minInlineSize: 0, overflowWrap: 'anywhere' }}>
                      {itemLabel(item)}
                    </span>
                    {remove ? (
                      <button
                        aria-label={'Remove ' + itemLabel(item) + ' from selection'}
                        title={'Remove ' + itemLabel(item) + ' from selection'}
                        type="button"
                        style={{
                          display: 'grid',
                          placeItems: 'center',
                          flex: '0 0 28px',
                          inlineSize: 28,
                          blockSize: 28,
                          padding: 0,
                          border: 0,
                          background: 'transparent',
                          color: 'inherit',
                          cursor: 'pointer',
                        }}
                        onClick={() => {
                          triggerRef.current?.focus();
                          remove(snapshot, members);
                        }}
                      >
                        <svg aria-hidden="true" height="16" viewBox="0 0 16 16" width="16">
                          <path
                            d="M4 4l8 8M12 4l-8 8"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeWidth="1.75"
                          />
                        </svg>
                      </button>
                    ) : null}
                  </div>
                  {item.kind === 'schematic-symbol' ? (
                    <SchematicDetails data={item.data} showPins={items.length === 1} />
                  ) : null}
                  {item.kind === 'pcb-footprint' ? (
                    <FootprintDetails data={item.data} value={item.value} />
                  ) : null}
                  {item.kind === 'pcb-track' || item.kind === 'pcb-via' ? (
                    <PcbRoutingDetails compact={items.length > 1} item={item} />
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
