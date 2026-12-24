import { createRoot } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

import { SelectionDock } from '../../src/client/dock.tsx';
import { readSelection } from '../../src/client/read-preview-selection.ts';
import { ViewerSelectionManager } from '../../src/client/viewer-manager.ts';
import type {
  PcbSelectionItem,
  PcbSelectionKind,
  SelectedItem,
  ViewerSelectionRegistration,
} from '../../src/selection.ts';
import { viewerSelectionEvent } from '../../src/selection.ts';
import { footprintItem, lineTrackData, padData, viaItem } from '../fixtures/pcb-selection.ts';

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function mountViewer(
  parent: HTMLElement,
  filePath: string,
  kind: 'pcb' | 'schematic' = 'pcb',
  options: {
    sheetPath?: string;
    rootFilePath?: string;
    revealSheet?: (path: string) => boolean;
  } = {},
) {
  const tab = document.createElement('div');
  tab.setAttribute('data-dockkit-host', '');
  const content = document.createElement('section');
  content.setAttribute('data-dockkit-content', '');
  const canvas = document.createElement('canvas');
  content.append(canvas);
  tab.append(content);
  parent.append(tab);
  const lifetime = new AbortController();
  const applySelection = vi.fn();
  const restoreSelection = vi.fn();
  let clickKinds: readonly PcbSelectionKind[] = ['pcb-footprint'];
  let boxKinds: readonly PcbSelectionKind[] = ['pcb-footprint'];
  let handlers: Parameters<ViewerSelectionRegistration['connect']>[0] | undefined;
  const detail: ViewerSelectionRegistration = {
    instanceId: {},
    source: { kind, filePath, ...(options.sheetPath && { sheetPath: options.sheetPath }) },
    ...(options.rootFilePath && { rootFilePath: options.rootFilePath }),
    ...(options.revealSheet && { revealSheet: options.revealSheet }),
    canvas,
    signal: lifetime.signal,
    connect(next) {
      handlers = next;
      next.onMount({
        applySelection,
        restoreSelection,
        setClickSelectionKinds(kinds) {
          clickKinds = kinds;
        },
        setBoxSelectionKinds(kinds) {
          boxKinds = kinds;
        },
      });
    },
  };
  document.dispatchEvent(new CustomEvent(viewerSelectionEvent, { detail }));
  if (handlers === undefined) {
    throw new Error('Viewer did not register');
  }
  return {
    applySelection,
    restoreSelection,
    dispose: () => lifetime.abort(),
    handlers,
    select(gesture: 'click' | 'box', candidates: readonly PcbSelectionItem[]) {
      const kinds = new Set<string>(gesture === 'click' ? clickKinds : boxKinds);
      handlers?.onCommit({
        items: candidates.filter((item) => kinds.has(item.kind)),
        mode: 'replace',
      });
    },
    tab,
  };
}

test('clears selection on editor tab hide and preserves it on conversation hide', async () => {
  const manager = new ViewerSelectionManager(document);
  const firstWrapper = document.body.appendChild(document.createElement('div'));
  const secondWrapper = document.body.appendChild(document.createElement('div'));
  const a = mountViewer(firstWrapper, 'C:/boards/a.kicad_pcb');
  const b = mountViewer(secondWrapper, 'C:/boards/b.kicad_pcb');
  cleanup = () => {
    manager.dispose();
    firstWrapper.remove();
    secondWrapper.remove();
  };

  const items = [footprintItem('a-u1', 'U1')];
  a.handlers.onCommit({ mode: 'replace', items });
  firstWrapper.hidden = true;
  await Promise.resolve();
  expect(manager.getCurrent()?.items).toEqual(items);
  firstWrapper.hidden = false;

  a.tab.hidden = true;
  await vi.waitFor(() => {
    expect(manager.getCurrent()).toBeUndefined();
  });
  expect(a.applySelection).toHaveBeenLastCalledWith([]);
  a.tab.hidden = false;
  await Promise.resolve();
  a.handlers.onCommit({ mode: 'replace', items });

  const beforeDrag = manager.getCurrent();
  b.handlers.onDragStart?.();
  expect(manager.getCurrent()).toBe(beforeDrag);
  expect(readSelection(manager, {})).toMatchObject({ items: [{ id: 'a-u1' }] });
  b.handlers.onCommit({
    mode: 'add',
    items: [footprintItem('b-u1', 'U1')],
  });
  expect(readSelection(manager, {})).toMatchObject({
    source: { filePath: 'C:/boards/b.kicad_pcb' },
    items: [{ id: 'b-u1' }],
  });
  b.dispose();
  expect(readSelection(manager, {})).toEqual({ status: 'empty' });
});

function conversationPair() {
  const manager = new ViewerSelectionManager(document);
  function wrapper(name: string) {
    const outer = document.body.appendChild(document.createElement('div'));
    outer.dataset.sidebarRightSession = name;
    const panel = outer.appendChild(document.createElement('div'));
    panel.dataset.sidebarRightSession = name;
    panel.dataset.sidebarRightPanel = 'push';
    return { outer, panel };
  }
  const a = wrapper('a');
  const b = wrapper('b');
  b.outer.hidden = true;
  cleanup = () => {
    manager.dispose();
    a.outer.remove();
    b.outer.remove();
  };
  return { manager, a, b };
}

test.each(['mounted', 'late'])(
  'restores the latest PCB selection in a %s conversation viewer',
  async (timing) => {
    const { manager, a, b } = conversationPair();
    const path = 'C:/boards/a.kicad_pcb';
    const first = mountViewer(a.panel, path);
    const existing = timing === 'mounted' ? mountViewer(b.panel, path) : undefined;
    const initial = [footprintItem('a-u1', 'U1')];
    const latest = [footprintItem('a-u2', 'U2')];
    first.select('box', initial);
    a.outer.hidden = true;
    b.outer.hidden = false;
    await Promise.resolve();
    const second = existing ?? mountViewer(b.panel, path);
    await vi.waitFor(() => expect(second.restoreSelection).toHaveBeenCalledWith(initial));
    first.select('click', latest);
    expect(manager.getCurrent()?.items).toEqual(initial);
    second.select('click', latest);
    a.outer.hidden = false;
    await Promise.resolve();
    b.outer.hidden = true;
    await vi.waitFor(() => expect(first.restoreSelection).toHaveBeenCalledWith(latest));
    second.dispose();
    expect(readSelection(manager, {})).toMatchObject({ items: [{ id: 'a-u2' }] });
    first.tab.hidden = true;
    await vi.waitFor(() => expect(manager.getCurrent()).toBeUndefined());
    expect(first.applySelection).toHaveBeenLastCalledWith([]);
  },
);

test('does not restore a PCB with the same filename from another project', async () => {
  const { manager, a, b } = conversationPair();
  const first = mountViewer(a.panel, 'C:/one/a.kicad_pcb');
  const second = mountViewer(b.panel, 'C:/two/a.kicad_pcb');
  first.select('box', [footprintItem('a-u1', 'U1')]);
  a.outer.hidden = true;
  b.outer.hidden = false;
  await vi.waitFor(() => expect(manager.getCurrent()).toBeUndefined());
  expect(second.restoreSelection).not.toHaveBeenCalled();
});

test('opens the original sheet instance before restoring its symbols', async () => {
  const { manager, a, b } = conversationPair();
  const rootFilePath = 'C:/boards/a.kicad_sch';
  const child = 'C:/boards/power.kicad_sch';
  const sheetPath = '/root/second';
  const first = mountViewer(a.panel, child, 'schematic', { rootFilePath, sheetPath });
  const revealSheet = vi.fn(() => true);
  const other = mountViewer(b.panel, child, 'schematic', {
    rootFilePath,
    sheetPath: '/root/first',
    revealSheet,
  });
  const symbol: SelectedItem = {
    kind: 'schematic-symbol',
    id: 'r1',
    reference: 'R201',
    data: { value: '1k', libraryId: 'Device:R', footprint: '', pins: [] },
  };
  first.handlers.onCommit({ mode: 'replace', items: [symbol] });
  a.outer.hidden = true;
  b.outer.hidden = false;
  await vi.waitFor(() => expect(revealSheet).toHaveBeenCalledWith(sheetPath));
  expect(other.restoreSelection).not.toHaveBeenCalled();
  other.dispose();
  const current = mountViewer(b.panel, child, 'schematic', { rootFilePath, sheetPath });
  await vi.waitFor(() => expect(current.restoreSelection).toHaveBeenCalledWith([symbol]));
  expect(manager.getCurrent()?.source.sheetPath).toBe(sheetPath);
});

test('preserves typed PCB data and ignores invalid Viewer registrations', () => {
  const manager = new ViewerSelectionManager(document);
  const wrapper = document.body.appendChild(document.createElement('div'));
  const filePath = 'C:/boards/board.kicad_pcb';
  const viewer = mountViewer(wrapper, filePath);
  cleanup = () => {
    manager.dispose();
    wrapper.remove();
  };

  document.dispatchEvent(
    new CustomEvent(viewerSelectionEvent, {
      detail: {
        instanceId: 1,
        source: { kind: 'pcb' },
        canvas: document.createElement('canvas'),
        signal: new AbortController().signal,
        connect() {},
      },
    }),
  );
  const item = {
    kind: 'pcb-track',
    id: 'track1',
    netName: 'GND',
    data: lineTrackData({
      start: { x: 1, y: 2 },
      end: { x: 3, y: 4 },
      width: 0.25,
      layer: 'F.Cu',
      net: 1,
      tstamp: 'track-stamp',
    }),
  } satisfies PcbSelectionItem;
  viewer.handlers.onCommit({ mode: 'replace', items: [item] });
  const selection = manager.getCurrent();
  expect(selection?.items).toEqual([item]);
  expect(selection?.items[0]).toBe(item);

  viewer.handlers.onCommit({ mode: 'replace', items: [] });
  expect(manager.getCurrent()).toBeUndefined();
});

test('aligns the card, keeps details open, and projects only requested pad data', async () => {
  const manager = new ViewerSelectionManager(document);
  const container = document.body.appendChild(document.createElement('div'));
  const card = container.appendChild(document.createElement('div'));
  card.style.marginBlockStart = '240px';
  card.style.setProperty('--dsh-composer-side-clearance', '16px');
  card.style.setProperty('--dsh-composer-card-max-width', '712px');
  const viewer = mountViewer(container, 'C:/boards/board.kicad_pcb');
  const root = createRoot(card);
  cleanup = () => {
    root.unmount();
    manager.dispose();
    container.remove();
  };
  root.render(
    <>
      <SelectionDock reader={manager} remove={manager.remove} />
      <div style={{ paddingInline: 'var(--dsh-composer-side-clearance)' }}>
        <div
          data-testid="composer-card"
          style={{
            maxWidth: 'var(--dsh-composer-card-max-width)',
            marginInline: 'auto',
            minHeight: 24,
          }}
        />
      </div>
    </>,
  );
  viewer.handlers.onCommit({
    mode: 'replace',
    items: [
      footprintItem('r1', 'R1', '10k', {
        library_link: 'Resistor_SMD:R_0603_1608Metric',
        layer: 'F.Cu',
        pads: [padData('1', 'GND', { x: 0.9, y: 0.95 }), padData('2', 'VCC')],
      }),
      footprintItem('r2', 'R2'),
    ],
  });
  const trigger = page.getByRole('button', { name: /2 PCB footprints selected/ });
  await expect.element(trigger).toBeVisible();
  const composer = page.getByTestId('composer-card').element();
  for (const width of [960, 360]) {
    await page.viewport(width, 640);
    expect(trigger.element().parentElement?.getBoundingClientRect().left).toBeCloseTo(
      composer.getBoundingClientRect().left,
    );
  }
  await trigger.click();
  const panel = page.getByRole('region', { name: 'PCB selection details' });
  await expect.element(panel).toHaveTextContent('board.kicad_pcb');
  await expect.element(panel).toHaveTextContent('R2');
  await panel
    .getByRole('listitem')
    .filter({ hasText: 'R1' })
    .getByText('封装详情', { exact: true })
    .click();
  await expect.element(panel.getByText('10k', { exact: true })).toBeVisible();
  await expect.element(panel.getByText('Resistor_SMD:R_0603_1608Metric')).toBeVisible();
  await expect.element(panel.getByText('F.Cu', { exact: true })).toBeVisible();
  const pads = panel.getByRole('table', { name: 'Pads (2)' });
  await expect.element(pads.getByRole('cell', { name: 'GND' })).toBeVisible();
  await expect.element(pads.getByRole('cell', { name: '0.9 × 0.95 mm' })).toBeVisible();
  expect(readSelection(manager, { include: 'pads', references: ['R1'], net: 'GND' })).toEqual({
    status: 'ok',
    source: { kind: 'pcb', filePath: 'C:/boards/board.kicad_pcb' },
    items: [
      { id: 'r1', kind: 'pcb-footprint', reference: 'R1', pads: [{ number: '1', net: 'GND' }] },
    ],
  });
  await panel.getByRole('button', { name: 'Remove R2 from selection' }).click();
  await expect.element(panel).toBeVisible();
  expect(manager.getCurrent()?.items.map((item) => item.id)).toEqual(['r1']);
  await page.getByRole('button', { name: '清空全部选区' }).click();
  expect(viewer.applySelection).toHaveBeenLastCalledWith([]);
  expect(manager.getCurrent()).toBeUndefined();
});

test('groups symbol units only in the card and removes all selected units in one update', async () => {
  const manager = new ViewerSelectionManager(document);
  const container = document.body.appendChild(document.createElement('div'));
  const card = container.appendChild(document.createElement('div'));
  card.style.marginBlockStart = '320px';
  const viewer = mountViewer(container, 'C:/boards/board.kicad_sch', 'schematic');
  const root = createRoot(card);
  cleanup = () => {
    root.unmount();
    manager.dispose();
    container.remove();
  };
  root.render(<SelectionDock reader={manager} remove={manager.remove} />);
  const symbol = (id: string, reference: string, number: string): SelectedItem => ({
    kind: 'schematic-symbol',
    id,
    reference,
    data: { value: 'RV1126B', pins: [{ number }, { number: '9' }] },
  });
  const items = [
    symbol('a', 'U1', '1'),
    symbol('b', 'U1', '2'),
    symbol('c', 'U?', '3'),
    symbol('d', 'U?', '4'),
  ];
  viewer.handlers.onCommit({ mode: 'replace', items });
  const trigger = page.getByRole('button', { name: '3 Schematic symbols selected · U1, U?, U?' });
  const clear = page.getByRole('button', { name: '清空全部选区' });
  await expect.element(clear).toBeVisible();
  expect(clear.element().getBoundingClientRect().left).toBeGreaterThanOrEqual(
    trigger.element().getBoundingClientRect().right,
  );
  await trigger.click();
  const panel = page.getByRole('region', { name: 'Schematic selection details' });
  await expect.element(panel.getByText('引脚（3）')).toBeVisible();
  expect(manager.getCurrent()?.items).toEqual(items);
  await panel.getByRole('button', { name: 'Remove U1 from selection' }).click();
  expect(viewer.applySelection).toHaveBeenCalledTimes(2);
  expect(viewer.applySelection).toHaveBeenLastCalledWith(items.slice(2));
  await clear.click();
  expect(viewer.applySelection).toHaveBeenLastCalledWith([]);
  await expect.element(clear).not.toBeInTheDocument();
});

test('shows schematic properties and opens the selected symbol pin list', async () => {
  const manager = new ViewerSelectionManager(document);
  const container = document.body.appendChild(document.createElement('div'));
  const card = container.appendChild(document.createElement('div'));
  card.style.marginBlockStart = '420px';
  const viewer = mountViewer(container, 'C:/boards/board.kicad_sch', 'schematic');
  const root = createRoot(card);
  cleanup = () => {
    root.unmount();
    manager.dispose();
    container.remove();
  };
  root.render(<SelectionDock reader={manager} />);
  viewer.handlers.onCommit({
    mode: 'replace',
    items: [
      {
        kind: 'schematic-symbol',
        id: 'u1',
        reference: 'U1',
        data: {
          value: 'LM358',
          libraryId: 'Amplifier_Operational:LM358',
          footprint: 'Package_SO:SOIC-8_3.9x4.9mm_P1.27mm',
          pins: [{ number: '1', name: '~', electricalType: 'output' }],
        },
      },
    ],
  });

  await page.getByRole('button', { name: /1 Schematic symbol selected/ }).click();
  const panel = page.getByRole('region', { name: 'Schematic selection details' });
  await expect.element(panel.getByText('LM358', { exact: true })).toBeVisible();
  await expect.element(panel.getByText('Amplifier_Operational:LM358')).toBeVisible();
  await expect.element(panel.getByText('Package_SO:SOIC-8_3.9x4.9mm_P1.27mm')).toBeVisible();
  await expect.element(panel.getByRole('cell', { name: 'output' })).toBeVisible();
  await expect.element(panel.getByRole('cell', { name: '1', exact: true })).toBeVisible();
});

test('filters PCB clicks and boxes by type and removes disabled items from the selection', async () => {
  const manager = new ViewerSelectionManager(document);
  const container = document.body.appendChild(document.createElement('div'));
  container.style.cssText = 'position:relative;min-height:550px';
  const card = container.appendChild(document.createElement('div'));
  card.style.marginBlockStart = '420px';
  const viewer = mountViewer(container, 'C:/boards/board.kicad_pcb');
  const root = createRoot(card);
  cleanup = () => {
    root.unmount();
    manager.dispose();
    container.remove();
  };
  root.render(<SelectionDock reader={manager} />);
  const candidates = [
    footprintItem('r1', 'R1'),
    {
      kind: 'pcb-track',
      id: 'track1',
      netName: 'GND',
      data: lineTrackData({
        start: { x: 1, y: 2 },
        end: { x: 3, y: 4 },
        width: 0.25,
        layer: 'F.Cu',
        net: 1,
        tstamp: 'track1',
      }),
    },
    viaItem(
      'via1',
      {
        type: 'through-hole',
        at: { position: { x: 3, y: 4 } },
        drill: 0.4,
        size: 0.8,
        layers: ['F.Cu', 'B.Cu'],
        net: 1,
        tstamp: 'via-stamp',
      },
      'GND',
    ),
  ] satisfies PcbSelectionItem[];

  viewer.select('box', candidates);
  await expect
    .element(page.getByRole('button', { name: /1 PCB footprint selected/ }))
    .toBeVisible();
  await page.getByText('选择过滤器', { exact: true }).click();
  await page.getByRole('checkbox', { name: '走线', exact: true }).click();
  await page.getByRole('checkbox', { name: '封装', exact: true }).click();
  expect(manager.getCurrent()).toBeUndefined();
  viewer.select('click', candidates);
  expect(manager.getCurrent()?.items.map((item) => item.id)).toEqual(['track1']);
  await page.getByRole('checkbox', { name: '过孔', exact: true }).click();
  viewer.select('box', candidates);
  expect(manager.getCurrent()?.items.map((item) => item.id)).toEqual(['track1', 'via1']);
  await page.getByRole('checkbox', { name: '走线', exact: true }).click();
  expect(manager.getCurrent()?.items.map((item) => item.id)).toEqual(['via1']);
  viewer.select('click', candidates);
  expect(manager.getCurrent()?.items.map((item) => item.id)).toEqual(['via1']);
  await page.getByRole('button', { name: /1 PCB object selected.*过孔/ }).click();
  const details = page.getByRole('region', { name: 'PCB selection details' });
  await expect.element(details.getByText('通孔', { exact: true })).toBeVisible();
  await expect.element(details.getByText('孔径', { exact: true })).toBeVisible();
  await expect.element(details.getByText('0.4 mm', { exact: true })).toBeVisible();

  viewer.dispose();
  await expect.element(page.getByText('选择过滤器', { exact: true })).not.toBeInTheDocument();
});

test('does not attach a PCB filter when the viewer finishes mounting after plugin disposal', async () => {
  const manager = new ViewerSelectionManager(document);
  const container = document.body.appendChild(document.createElement('div'));
  const canvas = container.appendChild(document.createElement('canvas'));
  const lifetime = new AbortController();
  cleanup = () => {
    lifetime.abort();
    container.remove();
  };
  const registration: ViewerSelectionRegistration = {
    canvas,
    connect({ onMount }) {
      queueMicrotask(() => {
        onMount({
          applySelection: vi.fn(),
          setBoxSelectionKinds: vi.fn(),
          setClickSelectionKinds: vi.fn(),
        });
      });
    },
    instanceId: {},
    signal: lifetime.signal,
    source: { kind: 'pcb', filePath: 'C:/boards/slow.kicad_pcb' },
  };
  document.dispatchEvent(new CustomEvent(viewerSelectionEvent, { detail: registration }));
  manager.dispose();
  await Promise.resolve();

  await expect.element(page.getByText('选择过滤器', { exact: true })).not.toBeInTheDocument();
});
