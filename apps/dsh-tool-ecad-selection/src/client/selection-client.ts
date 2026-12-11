import { readPcbRoutingDetails, requestedPcbRoutingKind } from '../pcb/routing-details.ts';
import type { SelectionQuery, ToolSelection, ToolSelectionItem } from '../protocol.ts';
import {
  defaultPinLimit,
  defaultSelectionLimit,
  maxSelectionMessageBytes,
  parseSelectionQuery,
  readSchematicPins,
  readSchematicSymbolFields,
  selectionBootstrapKey,
  selectionPath,
  selectionTokenHeader,
} from '../protocol.ts';
import type { PreviewSelectionReader, SelectedItem } from '../selection.ts';
import { isRecord } from '../selection.ts';

function matchingPads(item: SelectedItem, net: string | undefined) {
  if (!isRecord(item.data) || !Array.isArray(item.data.pads)) {
    return [];
  }

  return item.data.pads.flatMap((pad: unknown) => {
    if (!isRecord(pad) || typeof pad.number !== 'string') {
      return [];
    }
    const rawNet = isRecord(pad.net) ? pad.net.name : pad.net;
    const name = typeof rawNet === 'string' ? rawNet : undefined;
    if (net !== undefined && name !== net) {
      return [];
    }
    return [{ number: pad.number, ...(name === undefined ? {} : { net: name }) }];
  });
}

const encoder = new TextEncoder();

function jsonBytes(value: unknown): number {
  return encoder.encode(JSON.stringify(value)).length;
}

function readPinPage(
  data: unknown,
  query: SelectionQuery,
): Pick<ToolSelectionItem, 'pins' | 'nextPinOffset'> {
  const allPins = readSchematicPins(data);
  const offset = query.pinOffset ?? 0;
  const limit = query.pinLimit ?? defaultPinLimit;
  const pins: typeof allPins = [];
  let bytes = 0;
  for (const pin of allPins.slice(offset, offset + limit)) {
    // Cap one symbol's pin data so a large symbol cannot exceed the bridge size on its own.
    bytes += jsonBytes(pin) + 1;
    if (bytes > 8_192) {
      break;
    }
    pins.push(pin);
  }
  const next = offset + pins.length;
  return { pins, ...(next < allPins.length ? { nextPinOffset: next } : {}) };
}

export function readSelection(
  reader: PreviewSelectionReader,
  query: SelectionQuery,
): ToolSelection {
  const snapshot = reader.getCurrent();
  if (snapshot === undefined) {
    return { status: 'empty' };
  }

  const references = query.references === undefined ? undefined : new Set(query.references);
  const offset = query.offset ?? 0;
  const limit = query.limit ?? defaultSelectionLimit;
  const items: ToolSelectionItem[] = [];
  const routingKind = requestedPcbRoutingKind(query.include);
  const includeDetails =
    routingKind !== undefined || query.include === 'symbol-details' || query.include === 'pins';
  // Leave space for the message envelope, selection status, and pagination fields.
  let remainingBytes = includeDetails
    ? maxSelectionMessageBytes - 512 - jsonBytes(snapshot.source)
    : 0;
  let matched = 0;
  let nextOffset: number | undefined;

  for (const item of snapshot.items) {
    if (references && (item.reference === undefined || !references.has(item.reference))) {
      continue;
    }
    if (routingKind !== undefined && item.kind !== routingKind) {
      continue;
    }
    const routingDetails =
      routingKind === undefined
        ? undefined
        : readPcbRoutingDetails(item.kind, item.data, item.netName);
    const pads =
      query.include === 'pads' || (query.net !== undefined && routingKind === undefined)
        ? matchingPads(item, query.net)
        : [];
    const routingNet =
      routingDetails?.kind === 'pcb-track'
        ? routingDetails.trackDetails.net
        : routingDetails?.viaDetails.net;
    if (
      query.net !== undefined &&
      (routingKind === undefined ? pads.length === 0 : routingNet !== query.net)
    ) {
      continue;
    }
    const index = matched++;
    if (index < offset) {
      continue;
    }
    if (items.length >= limit) {
      nextOffset = index;
      break;
    }

    const symbolDetails =
      query.include === 'symbol-details' && item.kind === 'schematic-symbol'
        ? readSchematicSymbolFields(item.data)
        : undefined;
    const result: ToolSelectionItem = {
      id: item.id,
      kind: item.kind,
      ...(item.reference === undefined ? {} : { reference: item.reference }),
      ...(query.include === 'pads' ? { pads } : {}),
      ...(routingDetails?.kind === 'pcb-track'
        ? { trackDetails: routingDetails.trackDetails }
        : {}),
      ...(routingDetails?.kind === 'pcb-via' ? { viaDetails: routingDetails.viaDetails } : {}),
      ...(symbolDetails === undefined ? {} : { symbolDetails }),
      ...(query.include === 'pins' && item.kind === 'schematic-symbol'
        ? readPinPage(item.data, query)
        : {}),
    };
    if (includeDetails) {
      remainingBytes -= jsonBytes(result) + 1;
      if (remainingBytes < 0 && items.length > 0) {
        nextOffset = index;
        break;
      }
    }
    items.push(result);
  }

  return {
    status: snapshot.source.filePath ? 'ok' : 'path_unavailable',
    source: snapshot.source,
    items,
    ...(nextOffset === undefined ? {} : { nextOffset }),
  };
}

function retryDelay(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 600);
  });
}

class SelectionHostConnection {
  private readonly lifetime = new AbortController();
  private readonly clientId: string;
  private readonly headers: Record<string, string>;
  private readonly unsubscribe: () => void;
  private sequence = 0;

  constructor(
    private readonly reader: PreviewSelectionReader,
    private readonly browser: Window,
    token: string,
  ) {
    this.clientId = browser.crypto.randomUUID();
    this.headers = {
      'content-type': 'application/json',
      [selectionTokenHeader]: token,
    };
    this.unsubscribe = reader.subscribeCurrent(this.announce);
    browser.addEventListener('pagehide', this.dispose, { once: true });
    void this.receive();
  }

  dispose = (): void => {
    if (this.lifetime.signal.aborted) {
      return;
    }
    this.unsubscribe();
    this.browser.removeEventListener('pagehide', this.dispose);
    this.lifetime.abort();
    void this.send({ action: 'close' }, true).catch(() => undefined);
  };

  private send(message: Record<string, unknown>, keepalive = false): Promise<Response> {
    return this.browser.fetch(selectionPath, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify({ ...message, clientId: this.clientId }),
      credentials: 'same-origin',
      ...(keepalive ? { keepalive } : { signal: this.lifetime.signal }),
    });
  }

  private announce = (snapshot: ReturnType<PreviewSelectionReader['getCurrent']>): void => {
    const summary = {
      sequence: ++this.sequence,
      source: snapshot?.source,
      count: snapshot?.items.length ?? 0,
    };
    void this.send({ action: 'changed', summary }).catch(() => undefined);
  };

  private async receive(): Promise<void> {
    while (!this.lifetime.signal.aborted) {
      try {
        const response = await this.send({ action: 'poll' });
        if (response.status === 401 || response.status === 403) {
          this.dispose();
          return;
        }
        if (response.status === 204) {
          continue;
        }
        if (!response.ok) {
          await retryDelay();
          continue;
        }
        const message: unknown = await response.json();
        const query = isRecord(message) ? parseSelectionQuery(message.query) : undefined;
        if (isRecord(message) && typeof message.requestId === 'string' && query !== undefined) {
          const result = readSelection(this.reader, query);
          await this.send({ action: 'result', requestId: message.requestId, result });
        }
      } catch {
        await retryDelay();
      }
    }
  }
}

export function connectSelectionHost(reader: PreviewSelectionReader, browser: Window): () => void {
  const token: unknown = Reflect.get(browser, selectionBootstrapKey);
  if (typeof token !== 'string' || token.length === 0) {
    return () => {};
  }
  return new SelectionHostConnection(reader, browser, token).dispose;
}
