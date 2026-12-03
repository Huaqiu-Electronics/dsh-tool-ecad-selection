import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { Context } from '@deepseek-ai/cordis';
import { expect, it, vi } from 'vitest';

import { appendSelectionDraft } from '../../src/client/draft.ts';
import * as clientEntry from '../../src/client/index.tsx';
import { SelectionClient } from '../../src/client/selection-client.ts';
import type { HostContext } from '../../src/host.ts';
import { registerHost } from '../../src/host.ts';
import type { PcbFootprintItem, SelectionSnapshot } from '../../src/selection.ts';
import { SelectionStore } from '../../src/store.ts';

const footprint: PcbFootprintItem = {
  kind: 'pcb-footprint',
  id: 'fp-u1',
  reference: 'U1',
  value: 'MCU',
  data: { pads: [{ number: '1', net: { name: 'GND' } }] },
};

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

it('shares committed details across preview clients and keeps boards and sessions isolated', async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'ecad-selection-'));
  const first = new SelectionClient(vi.fn());
  const second = new SelectionClient(vi.fn());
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
  registerHost(context, store);
  vi.stubGlobal('fetch', (path: string, options: RequestInit) => {
    if (!handle) {
      throw new Error('Host route is missing');
    }
    return handle(new Request(new URL(path, 'http://localhost'), options));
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
    const changes = vi.fn();
    b.subscribe(changes);
    const updated = await a.commit({ mode: 'replace', items: [footprint] });
    await vi.waitFor(() => expect(changes).toHaveBeenLastCalledWith(updated), { timeout: 1800 });
    expect(store.reader.getCurrent('s1')?.items).toEqual([footprint]);
    expect(first.reader.getCurrent('s1')?.items).toEqual([footprint]);
    await otherSession.activate();
    expect(store.reader.getCurrent('s2')?.items).toEqual([]);
    await otherBoard.activate();
    expect(store.reader.getCurrent('s1')?.items).toEqual([]);
    await b.activate();
    expect(store.reader.getCurrent('s1')?.items).toEqual([footprint]);
    a.close();
    expect(store.reader.getCurrent('s1')?.items).toEqual([footprint]);
    await b.commit({ mode: 'remove', items: [{ kind: 'pcb-footprint', id: 'fp-u1' }] });
    expect(store.reader.getCurrent('s1')?.items).toEqual([]);
    sessions.delete('s1');
    store.release('s1');
    await expect(b.commit({ mode: 'add', items: [footprint] })).rejects.toThrow();
    expect(store.reader.getSnapshot(a.scope)).toBeUndefined();
  } finally {
    first.dispose();
    second.dispose();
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
