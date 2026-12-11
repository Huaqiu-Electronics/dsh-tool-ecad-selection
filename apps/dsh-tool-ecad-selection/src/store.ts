import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { requestedPcbRoutingKind } from './pcb/routing-details.ts';
import type {
  ReadSelectionRequest,
  SelectionQuery,
  SelectionSummary,
  ToolSelection,
  ToolSelectionItem,
  ToolSelectionSource,
} from './protocol.ts';
import { defaultPinLimit, defaultSelectionLimit } from './protocol.ts';

const pollTimeoutMs = 10_000;
const clientLeaseMs = 25_000;
const readTimeoutMs = 4_000;
const maxPendingReads = 16;

const unavailable: ToolSelection = { status: 'unavailable' };

type Client = {
  expiresAt: number;
  summary?: SelectionSummary;
  poll?: (request?: ReadSelectionRequest) => void;
};

type PendingRead = {
  clientId: string;
  request: ReadSelectionRequest;
  delivered: boolean;
  finish: (result: ToolSelection) => void;
};

type Subscriber = (summary: SelectionSummary | undefined) => void;

function absoluteSource(source: ToolSelectionSource): ToolSelectionSource {
  if (
    source.filePath !== undefined &&
    path.isAbsolute(source.filePath) &&
    (process.platform !== 'win32' || path.parse(source.filePath).root.length > 1)
  ) {
    return source;
  }
  return {
    kind: source.kind,
    ...(source.sheetPath === undefined ? {} : { sheetPath: source.sheetPath }),
  };
}

function matchesSelectionQuery(
  items: readonly ToolSelectionItem[],
  query: SelectionQuery,
): boolean {
  if (items.length > (query.limit ?? defaultSelectionLimit)) {
    return false;
  }

  const routingKind = requestedPcbRoutingKind(query.include);
  for (const item of items) {
    if (routingKind !== undefined) {
      if (item.kind !== routingKind) {
        return false;
      }
      const net = item.trackDetails?.net ?? item.viaDetails?.net;
      if (query.net !== undefined && net !== query.net) {
        return false;
      }
    }

    if (
      (item.trackDetails !== undefined && query.include !== 'tracks') ||
      (item.viaDetails !== undefined && query.include !== 'vias') ||
      (item.pads !== undefined && query.include !== 'pads') ||
      (item.symbolDetails !== undefined && query.include !== 'symbol-details')
    ) {
      return false;
    }

    if (item.pins === undefined) {
      continue;
    }
    const pinCount = item.pins.length;
    if (query.include !== 'pins' || pinCount > (query.pinLimit ?? defaultPinLimit)) {
      return false;
    }
    const nextPinOffset = (query.pinOffset ?? 0) + pinCount;
    if (
      item.nextPinOffset !== undefined &&
      (pinCount === 0 || item.nextPinOffset !== nextPinOffset)
    ) {
      return false;
    }
  }
  return true;
}

class PendingValue<T> {
  private readonly result = Promise.withResolvers<T>();
  private readonly timeout: NodeJS.Timeout;
  readonly promise = this.result.promise;

  constructor(
    private readonly signal: AbortSignal | undefined,
    timeoutMs: number,
    private readonly fallback: T,
    private readonly release: () => void,
  ) {
    this.timeout = setTimeout(this.cancel, timeoutMs).unref();
    signal?.addEventListener('abort', this.cancel, { once: true });
  }

  private readonly cancel = (): void => {
    this.finish(this.fallback);
  };

  readonly finish = (value: T = this.fallback): void => {
    clearTimeout(this.timeout);
    this.signal?.removeEventListener('abort', this.cancel);
    this.release();
    this.result.resolve(value);
  };
}

export class SelectionBridge {
  private readonly clients = new Map<string, Client>();
  private readonly closedClients = new Map<string, number>();
  private readonly reads = new Map<string, PendingRead>();
  private readonly subscribers = new Set<Subscriber>();
  private readonly sweep = setInterval(() => this.expireClients(), pollTimeoutMs).unref();

  constructor(private readonly warn: () => void) {}

  dispose(): void {
    clearInterval(this.sweep);
    for (const id of this.clients.keys()) {
      this.removeClient(id);
    }
    this.closedClients.clear();
    this.subscribers.clear();
  }

  private onlyClient(): [string, Client] | undefined {
    if (this.clients.size === 1) {
      return this.clients.entries().next().value;
    }
    return undefined;
  }

  private notify(listener: Subscriber): void {
    try {
      listener(this.onlyClient()?.[1].summary);
    } catch {
      this.warn();
    }
  }

  private publish(): void {
    for (const listener of this.subscribers) {
      this.notify(listener);
    }
  }

  subscribeCurrent(listener: Subscriber): () => void {
    this.expireClients();
    this.subscribers.add(listener);
    this.notify(listener);
    return () => {
      this.subscribers.delete(listener);
    };
  }

  private expireClients(): void {
    const now = Date.now();
    for (const [id, expiresAt] of this.closedClients) {
      if (expiresAt <= now) {
        this.closedClients.delete(id);
      }
    }
    for (const [id, client] of this.clients) {
      if (client.expiresAt <= now) {
        this.removeClient(id);
      }
    }
  }

  close(id: string): void {
    this.closedClients.set(id, Date.now() + clientLeaseMs);
    this.removeClient(id);
  }

  private removeClient(id: string): void {
    const client = this.clients.get(id);
    if (client === undefined) {
      return;
    }
    this.clients.delete(id);
    client.poll?.();
    for (const read of this.reads.values()) {
      if (read.clientId === id) {
        read.finish(unavailable);
      }
    }
    this.publish();
  }

  private deliver(id: string, client: Client): void {
    const poll = client.poll;
    if (poll === undefined || this.onlyClient()?.[0] !== id) {
      return;
    }
    for (const read of this.reads.values()) {
      if (read.clientId === id && !read.delivered) {
        read.delivered = true;
        poll(read.request);
        return;
      }
    }
  }

  private admitClient(id: string): Client {
    const previous = this.clients.get(id);
    if (previous !== undefined) {
      previous.expiresAt = Date.now() + clientLeaseMs;
      return previous;
    }
    const client: Client = { expiresAt: Date.now() + clientLeaseMs };
    this.clients.set(id, client);
    if (this.clients.size > 1) {
      for (const read of this.reads.values()) {
        read.finish(unavailable);
      }
    }
    this.publish();
    return client;
  }

  async poll(id: string, signal: AbortSignal): Promise<ReadSelectionRequest | undefined> {
    this.expireClients();
    if (signal.aborted || this.closedClients.has(id)) {
      return undefined;
    }
    const client = this.admitClient(id);
    client.poll?.();

    const poll = new PendingValue<ReadSelectionRequest | undefined>(
      signal,
      pollTimeoutMs,
      undefined,
      () => {
        if (client.poll === poll.finish) {
          delete client.poll;
        }
      },
    );
    client.poll = poll.finish;
    this.deliver(id, client);
    return poll.promise;
  }

  changed(id: string, summary: SelectionSummary): boolean {
    this.expireClients();
    if (this.closedClients.has(id)) {
      return false;
    }
    const client = this.admitClient(id);
    if (client.summary === undefined || summary.sequence > client.summary.sequence) {
      const { sequence, count, source } = summary;
      client.summary = {
        sequence,
        count,
        ...(source === undefined ? {} : { source: absoluteSource(source) }),
      };
      if (this.onlyClient()?.[0] === id) {
        this.publish();
      }
    }
    return true;
  }

  async getCurrent(query: SelectionQuery, signal?: AbortSignal): Promise<ToolSelection> {
    this.expireClients();
    const owner = this.onlyClient();
    if (owner === undefined || signal?.aborted || this.reads.size >= maxPendingReads) {
      return unavailable;
    }
    const [clientId, client] = owner;
    const request = { requestId: randomUUID(), query };
    const pending = new PendingValue(signal, readTimeoutMs, unavailable, () => {
      this.reads.delete(request.requestId);
    });
    this.reads.set(request.requestId, {
      clientId,
      request,
      delivered: false,
      finish: pending.finish,
    });
    this.deliver(clientId, client);
    return pending.promise;
  }

  result(id: string, requestId: string, result: ToolSelection): boolean {
    this.expireClients();
    const read = this.reads.get(requestId);
    if (this.onlyClient()?.[0] !== id || read?.clientId !== id || !read.delivered) {
      return false;
    }
    if (!('source' in result)) {
      read.finish(result);
      return true;
    }
    const { source, items, nextOffset } = result;
    if (!matchesSelectionQuery(items, read.request.query)) {
      read.finish(unavailable);
      return false;
    }
    const drawing = absoluteSource(source);
    const status = drawing.filePath === undefined ? 'path_unavailable' : 'ok';
    read.finish({
      status,
      source: drawing,
      items,
      ...(nextOffset === undefined ? {} : { nextOffset }),
    });
    return true;
  }
}
