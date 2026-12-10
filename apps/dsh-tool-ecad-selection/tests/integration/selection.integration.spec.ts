import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { Context } from '@deepseek-ai/cordis';
import { expect, it, vi } from 'vitest';

import { appendSelectionDraft } from '../../src/client/draft.ts';
import * as clientEntry from '../../src/client/index.tsx';
import { SelectionClient } from '../../src/client/selection-client.ts';
import type { HostContext } from '../../src/host.ts';
import { createHostSelectionService, registerHost } from '../../src/host.ts';
import type { PcbFootprintItem, PcbSelectionItem, SelectionSnapshot } from '../../src/selection.ts';
import { SelectionStore } from '../../src/store.ts';

const footprint: PcbFootprintItem = {
  kind: 'pcb-footprint',
  id: 'fp-u1',
  reference: 'U1',
  value: 'MCU',
  data: { pads: [{ number: '1', net: { name: 'GND' } }] },
};

const boardObjects: PcbSelectionItem[] = [
  footprint,
  { kind: 'pcb-track', id: footprint.id, data: { layer: 'In1.Cu', width: 0.25 } },
  {
    kind: 'pcb-pad',
    id: 'pad-1',
    footprintId: footprint.id,
    reference: 'U1',
    data: { number: '1' },
  },
  { kind: 'pcb-via', id: 'via-1', data: { layers: ['F.Cu', 'B.Cu'], size: 0.6, drill: 0.3 } },
];

it('activates the browser selection service and composer dock in a Cordis plugin context', async () => {
  const ctx = new Context();
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('window', new EventTarget());
  const register = vi.fn(() => () => {});
  const shell = await ctx.plugin((scope) => {
    scope.provide('slots', {
      inject: (_name: string, registerSlot: () => () => void) => registerSlot(),
      register,
    });
    scope.provide('sessions', {});
    scope.provide('conversation', {});
  });
  const plugin = await ctx.plugin(clientEntry);
  try {
    expect(ctx.get('ecadPreviewSelectionBinding')?.registerPreview).toBeTypeOf('function');
    expect(ctx.get('ecadPreviewSelection')?.remove).toBeTypeOf('function');
    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'conversation.input.dock', id: 'ecad-preview-selection' }),
      expect.any(Function),
    );
  } finally {
    await plugin.dispose();
    await shell.dispose();
    vi.unstubAllGlobals();
  }
});

it('shares changes from preview and standalone publishers without crossing boards or sessions', async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'ecad-selection-'));
  const first = new SelectionClient(vi.fn());
  const second = new SelectionClient(vi.fn());
  const publisher = new SelectionClient(vi.fn());
  const store = new SelectionStore(vi.fn());
  const sessions = new Map(['s1', 's2'].map((id) => [id, { id, header: { cwd } }]));
  let handle: ((request: Request) => Promise<Response>) | undefined;
  const context = {
    sessions,
    connection: {
      fetch: {
        register(route: { fetch: (request: Request) => Promise<Response> }) {
          handle = route.fetch;
          return () => {
            handle = undefined;
          };
        },
      },
    },
  } as unknown as HostContext;
  const hostPublisher = createHostSelectionService(context, store);
  registerHost(context, store);
  let loseRemoveResponse = false;
  let removeRequests = 0;
  vi.stubGlobal('fetch', async (path: string, options: RequestInit) => {
    if (!handle) {
      throw new Error('Host route is missing');
    }
    const request = new Request(new URL(path, 'http://localhost'), options);
    const command = (await request.clone().json()) as { action: string };
    const response = await handle(request);
    if (command.action === 'remove') {
      removeRequests += 1;
      if (loseRemoveResponse) {
        throw new Error('Connection lost after sending removal');
      }
    }
    return response;
  });
  try {
    const board = path.join(cwd, 'pcb.kicad_pcb');
    await writeFile(board, '(kicad_pcb)');
    await writeFile(path.join(cwd, 'other.kicad_pcb'), '(kicad_pcb)');
    const a = await first.registerPreview({ sessionId: 's1', resource: board });
    const b = await second.registerPreview({ sessionId: 's1', resource: 'pcb.kicad_pcb' });
    const otherBoard = await second.registerPreview({
      sessionId: 's1',
      resource: 'other.kicad_pcb',
    });
    const otherSession = await second.registerPreview({ sessionId: 's2', resource: board });
    expect(a.scope).toEqual(b.scope);
    await a.activate();
    const firstChanges = vi.fn();
    const changes = vi.fn();
    a.subscribe(firstChanges);
    b.subscribe(changes);
    publisher.service.subscribeCurrent('s1', vi.fn());
    const updated = await a.commit({ mode: 'replace', items: boardObjects });
    await vi.waitFor(() => expect(changes).toHaveBeenLastCalledWith(updated), { timeout: 1800 });
    expect(store.reader.getCurrent('s1')?.items).toEqual(boardObjects);
    expect(first.reader.getCurrent('s1')?.items).toEqual(boardObjects);
    await otherSession.activate();
    expect(store.reader.getCurrent('s2')?.items).toEqual([]);
    await otherBoard.activate();
    expect(store.reader.getCurrent('s1')?.items).toEqual([]);
    const footprintRef = { kind: footprint.kind, id: footprint.id };
    const anotherFootprint = { ...footprint, id: 'fp-u2', reference: 'U2' };

    await Promise.all([
      publisher.service.remove(updated.scope, [footprintRef]),
      a.commit({ mode: 'add', items: [anotherFootprint] }),
    ]);
    const remaining = [...boardObjects.slice(1), anotherFootprint];
    const snapshot = expect.objectContaining({ scope: a.scope, items: remaining });
    await vi.waitFor(
      () => {
        expect(firstChanges).toHaveBeenLastCalledWith(snapshot);
        expect(changes).toHaveBeenLastCalledWith(snapshot);
      },
      { timeout: 1800 },
    );
    expect(store.reader.getCurrent('s1')?.scope).toEqual(otherBoard.scope);
    expect(publisher.service.getCurrent('s1')?.scope).toEqual(otherBoard.scope);
    expect(store.reader.getCurrent('s2')?.items).toEqual([]);

    const revision = hostPublisher.getSnapshot(a.scope)?.selectionRevision;
    const repeat = await publisher.service.remove(a.scope, [footprintRef]);
    expect(repeat.selectionRevision).toBe(revision);
    await expect(
      publisher.service.remove({ ...a.scope, boardId: 'missing' }, [footprintRef]),
    ).rejects.toMatchObject({ status: 404 });

    await b.activate();
    a.close();
    expect(store.reader.getCurrent('s1')?.items).toEqual(remaining);
    const trackRef = { kind: 'pcb-track' as const, id: footprint.id };
    const requestsBeforeFailure = removeRequests;
    loseRemoveResponse = true;
    await expect(publisher.service.remove(b.scope, [trackRef])).rejects.toThrow(
      'Connection lost after sending removal',
    );
    expect(removeRequests).toBe(requestsBeforeFailure + 1);
    expect(publisher.service.getCurrent('s1')?.items).toEqual(remaining.slice(1));
    loseRemoveResponse = false;

    await expect(hostPublisher.remove(b.scope, [anotherFootprint])).resolves.toMatchObject({
      items: boardObjects.slice(2),
    });
    await vi.waitFor(
      () =>
        expect(changes).toHaveBeenLastCalledWith(
          expect.objectContaining({ items: boardObjects.slice(2) }),
        ),
      { timeout: 1800 },
    );

    sessions.delete('s1');
    store.release('s1');
    await expect(b.commit({ mode: 'add', items: [footprint] })).rejects.toThrow();
    await expect(hostPublisher.remove(b.scope, [footprintRef])).rejects.toMatchObject({
      status: 404,
    });
    expect(store.reader.getSnapshot(a.scope)).toBeUndefined();
  } finally {
    first.dispose();
    second.dispose();
    publisher.dispose();
    vi.unstubAllGlobals();
    await rm(cwd, { recursive: true });
  }
});

it('passes a fixed selection file to the draft and releases a rejected attachment', async () => {
  const snapshot: SelectionSnapshot = {
    scope: { sessionId: 's1', boardId: 'board' },
    selectionRevision: 1,
    items: [footprint],
  };
  const createDrafts = vi.fn<(sessionId: string, files: readonly File[]) => { id: string }[]>(
    () => [{ id: 'attachment' }],
  );
  const insertText = vi.fn(() => true);
  const removeAttachment = vi.fn(() => true);
  const releaseDraftAttachment = vi.fn();
  const services = {
    sessions: { scope: () => ({}) },
    conversation: {
      createDrafts,
      releaseDraftAttachment,
      input: {
        for: () => ({
          addAttachments: () => true,
          removeAttachment,
          insertText,
          state: {
            getSnapshot: () => ({
              draft: 'Existing @board',
              draftRev: 2,
              occurrences: [{ length: 6 }],
            }),
          },
        }),
      },
    },
  };
  await appendSelectionDraft(services, 's1', 'Check U1', snapshot);
  const file = createDrafts.mock.calls[0]?.[1][0];
  expect(JSON.parse((await file?.text()) ?? '')).toEqual(snapshot);
  expect(insertText).toHaveBeenCalledWith('\n\nCheck U1', { start: 10, end: 10, draftRev: 2 });
  expect(releaseDraftAttachment).not.toHaveBeenCalled();
  insertText.mockReturnValue(false);
  await expect(appendSelectionDraft(services, 's1', 'Check U1', snapshot)).rejects.toThrow();
  expect(removeAttachment).toHaveBeenCalledWith('attachment');
  expect(releaseDraftAttachment).toHaveBeenCalledWith('attachment');
});
