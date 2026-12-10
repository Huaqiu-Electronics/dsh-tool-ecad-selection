import { createRoot } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { SelectionDock } from '../../src/client/dock.tsx';
import type {
  PreviewSelectionReader,
  PreviewSelectionService,
  SelectionSnapshot,
} from '../../src/selection.ts';

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

test('aligns the selected PCB summary with the composer card as its width changes', async () => {
  await page.viewport(960, 640);
  const snapshot: SelectionSnapshot = {
    scope: { sessionId: 'test', boardId: 'board' },
    selectionRevision: 1,
    items: [{ kind: 'pcb-footprint', id: 'r1', reference: 'R1', value: '10k', data: {} }],
  };
  const reader: PreviewSelectionReader = {
    getCurrent: () => snapshot,
    getSnapshot: () => snapshot,
    subscribeCurrent: (_sessionId, listener) => {
      listener(snapshot);
      return () => {};
    },
  };
  const container = document.createElement('div');
  container.style.setProperty('--dsh-composer-side-clearance', '16px');
  container.style.setProperty('--dsh-composer-card-max-width', '712px');
  document.body.append(container);
  const root = createRoot(container);
  cleanup = () => {
    root.unmount();
    container.remove();
  };
  root.render(
    <>
      <SelectionDock reader={reader} sessionId="test" />
      <div style={{ paddingInline: 'var(--dsh-composer-side-clearance)' }}>
        <div
          data-testid="composer-card"
          style={{
            width: '100%',
            maxWidth: 'var(--dsh-composer-card-max-width)',
            marginInline: 'auto',
            minHeight: 24,
          }}
        />
      </div>
    </>,
  );

  const trigger = page.getByRole('button', { name: /1 PCB footprint selected/ });
  await expect.element(trigger).toBeVisible();
  const composer = page.getByTestId('composer-card').element();
  for (const width of [960, 360]) {
    await page.viewport(width, 640);
    expect(trigger.element().getBoundingClientRect().left).toBeCloseTo(
      composer.getBoundingClientRect().left,
    );
  }

  container.style.setProperty('--dsh-composer-card-max-width', 'min(calc(100% - 16px), 952px)');
  expect(trigger.element().getBoundingClientRect().left).toBeCloseTo(
    composer.getBoundingClientRect().left,
  );
});

test('shows PCB fields and a pad table when a selected component is expanded', async () => {
  await page.viewport(360, 640);
  const snapshot: SelectionSnapshot = {
    scope: { sessionId: 'test', boardId: 'board' },
    selectionRevision: 1,
    items: [
      {
        kind: 'pcb-footprint',
        id: 'r1',
        reference: 'R1',
        value: '10k',
        data: {
          library_link: 'Resistor_SMD:R_0603_1608Metric',
          layer: 'B.Cu',
          at: { position: { x: 0, y: 21.75 }, rotation: 0 },
          properties_kicad_8: [
            { name: 'Reference', value: 'R1' },
            { name: 'Manufacturer_Part_Number', value: 'RC0603FR-0710KL' },
            { name: 'MPN', value: 'Catalog-10K' },
          ],
          pads: [
            { number: '1', net: { name: 'GND' }, size: { x: 0.9, y: 0.95 } },
            { number: '2', size: { x: 0.9, y: 0.95 } },
          ],
        },
      },
      {
        kind: 'pcb-via',
        id: 'via-1',
        data: { layers: ['F.Cu', 'B.Cu'], size: 0.6, drill: 0.3 },
      },
    ],
  };
  const reader: PreviewSelectionReader = {
    getCurrent: () => snapshot,
    getSnapshot: () => snapshot,
    subscribeCurrent: (_sessionId, listener) => {
      listener(snapshot);
      return () => {};
    },
  };
  const container = document.createElement('div');
  container.style.marginBlockStart = '50vh';
  const outside = document.createElement('button');
  outside.textContent = 'Conversation input';
  document.body.append(outside);
  document.body.append(container);
  const root = createRoot(container);
  cleanup = () => {
    root.unmount();
    container.remove();
    outside.remove();
  };
  root.render(<SelectionDock reader={reader} sessionId="test" />);

  const trigger = page.getByRole('button', { name: /2 PCB objects selected/ });
  const outsideButton = page.getByRole('button', { name: 'Conversation input' });
  await trigger.hover();
  await expect.element(trigger).toHaveAttribute('aria-expanded', 'true');
  await outsideButton.hover();
  await expect.element(trigger).toHaveAttribute('aria-expanded', 'false');

  await trigger.click();
  const component = page.getByText('R1', { exact: true });
  await component.click();
  await expect.element(page.getByText('B.Cu', { exact: true })).toBeVisible();
  await expect.element(page.getByText('X 0 mm / Y 21.75 mm')).toBeVisible();
  await expect.element(page.getByText('0°', { exact: true })).toBeVisible();
  await expect.element(page.getByText('Manufacturer_Part_Number', { exact: true })).toBeVisible();
  await expect.element(page.getByText('RC0603FR-0710KL')).toBeVisible();
  await expect.element(page.getByText('MPN', { exact: true })).toBeVisible();
  await expect.element(page.getByText('Catalog-10K')).toBeVisible();
  const table = page.getByRole('table', { name: 'Pads (2)' });
  await expect.element(table.getByText('GND')).toBeVisible();
  await expect.element(table.getByText('Unassigned')).toBeVisible();
  await page.getByText('Via', { exact: true }).click();
  await expect.element(page.getByText('F.Cu, B.Cu', { exact: true })).toBeVisible();
  await expect.element(page.getByText('0.3 mm', { exact: true })).toBeVisible();
  await expect.element(page.getByText('library_link')).not.toBeInTheDocument();
  const panel = document.querySelector('[aria-label="PCB selection details"]');
  expect(panel?.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
  expect(panel?.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);

  await outsideButton.click();
  await expect.element(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect.element(table).toBeVisible();
  await trigger.click();
  await expect.element(trigger).toHaveAttribute('aria-expanded', 'false');

  await outsideButton.hover();
  await trigger.hover();
  await component.click();
  await outsideButton.click();
  await expect.element(table).toBeVisible();
  await component.click();
  await userEvent.keyboard('{Escape}');
  await expect.element(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect.element(trigger).toHaveFocus();
});

test('removes one selected object after confirmation and restores keyboard focus', async () => {
  await page.viewport(360, 640);
  let snapshot: SelectionSnapshot = {
    scope: { sessionId: 'test', boardId: 'board' },
    selectionRevision: 1,
    items: [
      { kind: 'pcb-footprint', id: 'r1', reference: 'R1', value: '10k', data: {} },
      { kind: 'pcb-via', id: 'via1', data: {} },
    ],
  };
  const listeners = new Set<(next: SelectionSnapshot) => void>();
  const reader: PreviewSelectionReader = {
    getCurrent: () => snapshot,
    getSnapshot: () => snapshot,
    subscribeCurrent: (_sessionId, listener) => {
      listeners.add(listener);
      listener(snapshot);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const remove = vi.fn<PreviewSelectionService['remove']>(async (scope, refs) => {
    snapshot = {
      scope,
      selectionRevision: snapshot.selectionRevision + 1,
      items: snapshot.items.filter(
        (item) => !refs.some((ref) => ref.kind === item.kind && ref.id === item.id),
      ),
    };
    for (const listener of listeners) {
      listener(snapshot);
    }
    return snapshot;
  });
  remove.mockRejectedValueOnce(new Error('Offline'));

  const container = document.createElement('div');
  container.style.marginBlockStart = '50vh';
  const composer = document.createElement('textarea');
  composer.setAttribute('aria-label', 'Conversation input');
  composer.value = 'Keep this draft';
  document.body.append(container, composer);
  const root = createRoot(container);
  cleanup = () => {
    root.unmount();
    container.remove();
    composer.remove();
  };
  root.render(
    <SelectionDock
      focusComposer={() => composer.focus()}
      reader={reader}
      remove={remove}
      sessionId="test"
    />,
  );

  await page.getByRole('button', { name: /2 PCB objects selected/ }).click();
  const removeFootprint = page.getByRole('button', { name: 'Remove R1 from selection' });
  const removeVia = page.getByRole('button', { name: 'Remove Via from selection' });
  await removeFootprint.click();
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent('Could not remove R1. Try again.');
  await expect.element(removeFootprint).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await expect.element(removeFootprint).not.toBeInTheDocument();
  expect(remove).toHaveBeenLastCalledWith(snapshot.scope, [{ kind: 'pcb-footprint', id: 'r1' }]);
  await expect.element(removeVia).toHaveFocus();

  await userEvent.keyboard('{Enter}');
  await expect.element(removeVia).not.toBeInTheDocument();
  await expect.element(page.getByRole('textbox', { name: 'Conversation input' })).toHaveFocus();
  expect(composer.value).toBe('Keep this draft');
});
