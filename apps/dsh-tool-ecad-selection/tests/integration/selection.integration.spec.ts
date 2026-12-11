import { createServer } from 'node:http';
import path from 'node:path';

import { expect, it, vi } from 'vitest';

import { readSelection } from '../../src/client/read-preview-selection.ts';
import type { HostContext, ToolDefinition } from '../../src/host.ts';
import type { HostSelectionService } from '../../src/index.ts';
import { apply } from '../../src/index.ts';
import type { ReadSelectionRequest, SelectionQuery, SelectionSummary } from '../../src/protocol.ts';
import {
  parseReadSelectionRequest,
  selectionPath,
  selectionTokenHeader,
} from '../../src/protocol.ts';
import type { SelectionSnapshot } from '../../src/selection.ts';
import { isRecord } from '../../src/selection.ts';
import { SelectionBridge } from '../../src/store.ts';
import {
  arcTrackData,
  footprintItem,
  lineTrackData,
  padData,
  viaItem,
} from '../fixtures/pcb-selection.ts';

type Route = Parameters<HostContext['webServer']['register']>[0];
type BootstrapListener = Parameters<HostContext['on']>[1];

async function readRequest(response: Response): Promise<ReadSelectionRequest> {
  const input: unknown = await response.json();
  const request = parseReadSelectionRequest(input);
  if (request === undefined) {
    throw new Error('Expected a browser selection read');
  }
  return request;
}

async function openBridge() {
  const registered: {
    route?: Route;
    tool?: ToolDefinition;
    service?: HostSelectionService;
    inject?: BootstrapListener;
  } = {};
  const disposers: VoidFunction[] = [];
  const context: HostContext = {
    webServer: {
      register(next: Route) {
        registered.route = next;
        return () => {
          delete registered.route;
        };
      },
    },
    tools: {
      register(next: ToolDefinition) {
        registered.tool = next;
        return () => {
          delete registered.tool;
        };
      },
    },
    on(_event: string, listen: BootstrapListener) {
      registered.inject = listen;
    },
    provide(_name: string, value: HostSelectionService) {
      registered.service = value;
    },
    effect(register: () => VoidFunction) {
      disposers.push(register());
    },
  };
  apply(context);
  const { route, tool, service, inject } = registered;
  if (route === undefined || tool === undefined || service === undefined || inject === undefined) {
    throw new Error('Selection bridge did not register');
  }
  const owner: Parameters<BootstrapListener>[0] = [];
  const guest: Parameters<BootstrapListener>[0] = [];
  inject(owner, { principal: { kind: 'owner' } });
  inject(guest, { principal: { kind: 'guest' } });

  const token = owner[0]?.value;
  if (token === undefined) {
    throw new Error('Owner did not receive a selection capability');
  }
  expect(guest).toEqual([]);
  const server = createServer((request, response) => {
    route.handler(request, response).catch((error: unknown) => {
      response.destroy(error instanceof Error ? error : new Error('Selection route failed'));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('Expected a TCP server address');
  }
  const url = 'http://127.0.0.1:' + String(address.port) + selectionPath;
  const post = (message: unknown, capability = token, signal?: AbortSignal) => {
    return fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [selectionTokenHeader]: capability },
      body: JSON.stringify(message),
      ...(signal === undefined ? {} : { signal }),
    });
  };
  return {
    post,
    tool,
    service,
    async close() {
      disposers.reverse().forEach((dispose) => dispose());
      const closed = new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      server.closeAllConnections();
      await closed;
    },
  };
}

const object = { kind: 'pcb-footprint', id: 'a2b0-1', reference: 'U1' };
const filePath = path.resolve('boards', 'main.kicad_pcb');

it('asks the live viewer for path and object IDs; a prior summary cannot serve a tool read', async () => {
  const host = await openBridge();
  const clientId = 'window-1';
  const controller = new AbortController();
  const summaries: (SelectionSummary | undefined)[] = [];
  const unsubscribe = host.service.subscribeCurrent((summary) => summaries.push(summary));
  try {
    expect((await host.post({ action: 'poll', clientId }, 'wrong-secret')).status).toBe(403);
    expect(
      (await host.post({ action: 'changed', clientId, summary: { sequence: 2, count: 3 } })).status,
    ).toBe(204);
    expect(
      (await host.post({ action: 'changed', clientId, summary: { sequence: 1, count: 1 } })).status,
    ).toBe(204);
    expect(summaries.at(-1)).toEqual({ sequence: 2, count: 3 });

    const query = { include: 'pads', references: ['U1'], net: 'GND' };
    const read = host.tool.execute(query, { signal: controller.signal });
    const poll = await host.post({ action: 'poll', clientId });
    expect(poll.status).toBe(200);
    const request = await readRequest(poll);
    expect(request.query).toEqual(query);
    const live = {
      status: 'ok',
      source: { kind: 'pcb', filePath },
      items: [{ ...object, pads: [{ number: '1', net: 'GND' }] }],
    };
    const result = { action: 'result', clientId, requestId: request.requestId, result: live };
    expect((await host.post({ ...result, clientId: 'other' })).status).toBe(409);
    expect((await host.post(result)).status).toBe(204);
    await expect(read).resolves.toEqual(live);
    expect((await host.post(result)).status).toBe(409);

    const emptyRead = host.service.getCurrent();
    const afterClear = await host.post({ action: 'poll', clientId });
    const next = await readRequest(afterClear);
    expect(
      (
        await host.post({
          action: 'result',
          clientId,
          requestId: next.requestId,
          result: { status: 'empty' },
        })
      ).status,
    ).toBe(204);
    await expect(emptyRead).resolves.toEqual({ status: 'empty' });
    await expect(
      host.tool.execute({ include: 'whole_board' }, { signal: controller.signal }),
    ).resolves.toEqual({
      status: 'invalid_query',
    });
  } finally {
    unsubscribe();
    await host.close();
  }
});

it('rejects ambiguous viewer reads and reopens the remaining viewer after page close', async () => {
  const host = await openBridge();
  const first = 'window-1';
  const second = 'window-2';
  try {
    expect(
      (await host.post({ action: 'changed', clientId: first, summary: { sequence: 1, count: 0 } }))
        .status,
    ).toBe(204);
    const outstanding = host.service.getCurrent();
    expect(
      (await host.post({ action: 'changed', clientId: second, summary: { sequence: 1, count: 0 } }))
        .status,
    ).toBe(204);
    await expect(outstanding).resolves.toEqual({ status: 'unavailable' });
    await expect(host.service.getCurrent()).resolves.toEqual({ status: 'unavailable' });

    expect((await host.post({ action: 'close', clientId: second })).status).toBe(204);
    expect(
      (
        await host.post({
          action: 'changed',
          clientId: second,
          summary: { sequence: 2, count: 1 },
        })
      ).status,
    ).toBe(409);
    expect((await host.post({ action: 'poll', clientId: second })).status).toBe(204);
    const selection = host.service.getCurrent();
    const poll = await host.post({ action: 'poll', clientId: first });
    const { requestId } = await readRequest(poll);
    expect(
      (
        await host.post({
          action: 'result',
          clientId: first,
          requestId,
          result: {
            status: 'ok',
            source: { kind: 'pcb', filePath: 'main.kicad_pcb' },
            items: [object],
          },
        })
      ).status,
    ).toBe(204);
    await expect(selection).resolves.toEqual({
      status: 'path_unavailable',
      source: { kind: 'pcb' },
      items: [object],
    });

    const lifetime = new AbortController();
    const cancelled = host.service.getCurrent({}, lifetime.signal);
    lifetime.abort();
    await expect(cancelled).resolves.toEqual({ status: 'unavailable' });
  } finally {
    await host.close();
  }
});

it('bounds reads without a polling page and expires a disconnected view', async () => {
  vi.useFakeTimers();
  const bridge = new SelectionBridge(() => {});
  const summaries: (SelectionSummary | undefined)[] = [];
  try {
    const unsubscribe = bridge.subscribeCurrent((summary) => summaries.push(summary));
    const controller = new AbortController();
    const poll = bridge.poll('window-1', controller.signal);
    controller.abort();
    await expect(poll).resolves.toBeUndefined();
    expect(bridge.changed('window-1', { sequence: 1, count: 1 })).toBe(true);
    expect(summaries.at(-1)?.count).toBe(1);

    const read = bridge.getCurrent({});
    await vi.advanceTimersByTimeAsync(4_000);
    await expect(read).resolves.toEqual({ status: 'unavailable' });

    await vi.advanceTimersByTimeAsync(26_000);
    expect(summaries.at(-1)).toBeUndefined();
    await expect(bridge.getCurrent({})).resolves.toEqual({ status: 'unavailable' });
    unsubscribe();
  } finally {
    bridge.dispose();
    vi.useRealTimers();
  }
});

async function readFromPreview(
  host: Awaited<ReturnType<typeof openBridge>>,
  snapshot: SelectionSnapshot,
  query: SelectionQuery,
): Promise<unknown> {
  const clientId = 'preview-window';
  const { signal } = new AbortController();
  expect(
    (
      await host.post({
        action: 'changed',
        clientId,
        summary: { sequence: 1, count: snapshot.items.length },
      })
    ).status,
  ).toBe(204);
  const read = host.tool.execute(query, { signal });
  const poll = await host.post({ action: 'poll', clientId });
  const request = await readRequest(poll);
  const receivedQuery = request.query;
  expect(receivedQuery).toEqual(query);
  const result = readSelection(
    {
      getCurrent: () => snapshot,
      subscribeCurrent: () => () => {},
    },
    receivedQuery,
  );
  expect(
    (
      await host.post({
        action: 'result',
        clientId,
        requestId: request.requestId,
        result,
      })
    ).status,
  ).toBe(204);
  return read;
}

it('reads only the requested PCB routing details over the selection bridge', async () => {
  const host = await openBridge();
  const source = { kind: 'pcb', filePath: path.resolve('routing.kicad_pcb') } as const;
  const track = { kind: 'pcb-track', id: 'track-1' } as const;
  const arc = { kind: 'pcb-track', id: 'arc-1' } as const;
  const via = { kind: 'pcb-via', id: 'via-1' } as const;
  const footprint = {
    kind: 'pcb-footprint',
    id: 'footprint-1',
    reference: 'U1',
  } as const;
  const start = { x: 100, y: 25 };
  const end = { x: 110, y: 25 };
  const mid = { x: 105, y: 30 };
  const snapshot: SelectionSnapshot = {
    source,
    items: [
      footprintItem('footprint-1', 'U1', 'MCU', { pads: [padData('1', 'GND')] }),
      {
        ...track,
        netName: 'GND',
        data: lineTrackData({
          start,
          end,
          width: 0.25,
          layer: 'F.Cu',
          net: 3,
          tstamp: 'track-1',
        }),
      },
      {
        ...arc,
        netName: 'VCC',
        data: arcTrackData({
          start,
          mid,
          end,
          width: 0.2,
          layer: 'F.Cu',
          net: 5,
          tstamp: 'arc-1',
        }),
      },
      viaItem(
        'via-1',
        {
          type: 'through-hole',
          net: 3,
          layers: ['F.Cu', 'B.Cu'],
          at: { position: end },
          size: 0.6,
          drill: 0.3,
          tstamp: 'via-1',
        },
        'GND',
      ),
    ],
  };
  try {
    await expect(readFromPreview(host, snapshot, {})).resolves.toEqual({
      status: 'ok',
      source,
      items: [footprint, track, arc, via],
    });
    await expect(
      readFromPreview(host, snapshot, { include: 'tracks', net: 'GND' }),
    ).resolves.toEqual({
      status: 'ok',
      source,
      items: [
        {
          ...track,
          trackDetails: { net: 'GND', netCode: 3, layer: 'F.Cu', width: 0.25, start, end },
        },
      ],
    });
    await expect(
      readFromPreview(host, snapshot, { include: 'tracks', offset: 1, limit: 1 }),
    ).resolves.toEqual({
      status: 'ok',
      source,
      items: [
        {
          ...arc,
          trackDetails: { net: 'VCC', netCode: 5, layer: 'F.Cu', width: 0.2, start, mid, end },
        },
      ],
    });
    await expect(readFromPreview(host, snapshot, { include: 'vias', net: 'GND' })).resolves.toEqual(
      {
        status: 'ok',
        source,
        items: [
          {
            ...via,
            viaDetails: {
              net: 'GND',
              netCode: 3,
              type: 'through-hole',
              layers: ['F.Cu', 'B.Cu'],
              position: end,
              diameter: 0.6,
              drill: 0.3,
            },
          },
        ],
      },
    );
    await expect(readFromPreview(host, snapshot, { include: 'vias', net: 'VCC' })).resolves.toEqual(
      {
        status: 'ok',
        source,
        items: [],
      },
    );
  } finally {
    await host.close();
  }
});

it('reads only the requested schematic fields over the selection bridge', async () => {
  const host = await openBridge();
  const source = {
    kind: 'schematic',
    filePath: path.resolve('boards', 'ampli_ht.kicad_sch'),
    sheetPath: '/root/vertical',
  } as const;
  const symbol = { kind: 'schematic-symbol', id: 'native-symbol-id', reference: 'U1' } as const;
  const symbolDetails = {
    value: 'TL072',
    libraryId: 'Amplifier_Operational:TL072',
    footprint: 'Package_DIP:DIP-8',
  };
  const pins = [
    { number: '1', name: 'OUT', electricalType: 'output' },
    { number: '2', name: 'IN-', electricalType: 'input' },
  ];
  const snapshot: SelectionSnapshot = {
    source,
    items: [
      { ...symbol, data: { ...symbolDetails, pins } },
      { kind: 'schematic-symbol', id: 'other-id', reference: 'U2', data: { pins: [] } },
    ],
  };
  try {
    await expect(readFromPreview(host, snapshot, { references: ['U1'] })).resolves.toEqual({
      status: 'ok',
      source,
      items: [symbol],
    });
    await expect(
      readFromPreview(host, snapshot, {
        include: 'symbol-details',
        references: ['U1'],
      }),
    ).resolves.toEqual({
      status: 'ok',
      source,
      items: [{ ...symbol, symbolDetails }],
    });
    await expect(
      readFromPreview(host, snapshot, {
        include: 'pins',
        references: ['U1'],
        pinLimit: 1,
      }),
    ).resolves.toEqual({
      status: 'ok',
      source,
      items: [{ ...symbol, pins: [pins[0]], nextPinOffset: 1 }],
    });
    await expect(
      readFromPreview(host, snapshot, {
        include: 'pins',
        references: ['U1'],
        pinOffset: 1,
        pinLimit: 1,
      }),
    ).resolves.toEqual({
      status: 'ok',
      source,
      items: [{ ...symbol, pins: [pins[1]] }],
    });
  } finally {
    await host.close();
  }
});

it('pages large Unicode schematic pin results through the real HTTP size limit', async () => {
  const host = await openBridge();
  const pins = Array.from({ length: 100 }, (_, index) => ({
    number: String(index + 1),
    name: '测试'.repeat(150),
  }));
  const snapshot: SelectionSnapshot = {
    source: { kind: 'schematic', filePath: path.resolve('large.kicad_sch') } as const,
    items: Array.from({ length: 20 }, (_, index) => ({
      kind: 'schematic-symbol',
      id: 'symbol-' + String(index + 1),
      reference: 'U' + String(index + 1),
      data: { pins },
    })),
  };
  try {
    const result = await readFromPreview(host, snapshot, { include: 'pins', pinLimit: 100 });
    expect(result).toMatchObject({
      status: 'ok',
      nextOffset: expect.any(Number),
      items: expect.arrayContaining([
        expect.objectContaining({
          reference: 'U1',
          nextPinOffset: expect.any(Number),
        }),
      ]),
    });
    if (!isRecord(result) || typeof result.nextOffset !== 'number') {
      throw new Error('Expected another page of schematic symbols');
    }
    expect(result.nextOffset).toBeGreaterThan(0);
    expect(result.nextOffset).toBeLessThan(snapshot.items.length);
    await expect(
      readFromPreview(host, snapshot, {
        include: 'pins',
        limit: 1,
        offset: result.nextOffset,
      }),
    ).resolves.toMatchObject({
      status: 'ok',
      items: [expect.objectContaining({ id: snapshot.items[result.nextOffset]?.id })],
    });
  } finally {
    await host.close();
  }
});

it('preserves the active schematic sheet instance and native symbol UUID in a tool read', async () => {
  const host = await openBridge();
  const clientId = 'preview-window';
  const { signal } = new AbortController();
  const filePath = path.resolve('boards', 'ampli_ht.kicad_sch');
  try {
    expect(
      (await host.post({ action: 'changed', clientId, summary: { sequence: 1, count: 1 } })).status,
    ).toBe(204);
    for (const instance of ['vertical', 'horizontal']) {
      const read = host.tool.execute({}, { signal });
      const poll = await host.post({ action: 'poll', clientId });
      const { requestId } = await readRequest(poll);
      const result = {
        status: 'ok',
        source: { kind: 'schematic', filePath, sheetPath: '/root/' + instance },
        items: [{ kind: 'schematic-symbol', id: 'native-symbol-id' }],
      };
      expect((await host.post({ action: 'result', clientId, requestId, result })).status).toBe(204);
      await expect(read).resolves.toEqual(result);
    }
  } finally {
    await host.close();
  }
});
