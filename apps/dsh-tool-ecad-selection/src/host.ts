import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import type { HostSelectionService } from './index.ts';
import type { ReadSelectionRequest, ToolSelection } from './protocol.ts';
import {
  maxSelectionMessageBytes,
  parseSelectionMessage,
  selectionBootstrapKey,
  selectionPath,
  selectionTokenHeader,
} from './protocol.ts';
import type { SelectionBridge } from './store.ts';

type WebRoute = {
  kind: 'exact';
  path: string;
  handler: (request: IncomingMessage, response: ServerResponse) => Promise<void>;
};

type IndexInjection = { kind: 'global'; name: string; value: string };

type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | Readonly<{ [key: string]: JsonValue }>;
type ToolSchema = Readonly<{ [key: string]: JsonValue }>;
type ToolOutput = ToolSelection | Readonly<{ status: 'invalid_query' }>;

export type ToolDefinition = Readonly<{
  name: string;
  description: string;
  parameters: ToolSchema;
  output: {
    schema: ToolSchema;
    render: (args: unknown, value: ToolOutput) => { type: 'text'; text: string }[];
  };
  timeoutMs: number;
  execute: (args: unknown, exec: { signal: AbortSignal }) => Promise<ToolOutput>;
}>;

export type HostContext = {
  provide: (name: 'ecadPreviewSelection', service: HostSelectionService) => void;
  effect: (register: () => () => void) => void;
  webServer: { register: (route: WebRoute) => () => void };
  tools: { register: (definition: ToolDefinition) => () => void };
  on: (
    event: 'webserver/index-inject',
    listener: (table: IndexInjection[], peer: { principal: { kind: string } }) => void,
  ) => void;
  logger?: { warn: (message: string) => void };
};

function respond(response: ServerResponse, status: number, body?: ReadSelectionRequest): void {
  if (response.destroyed) {
    return;
  }
  response.setHeader('Cache-Control', 'no-store');
  if (body === undefined) {
    response.writeHead(status).end();
    return;
  }
  response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

async function boundedBody(request: IncomingMessage): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    if (!Buffer.isBuffer(chunk)) {
      return undefined;
    }
    length += chunk.byteLength;
    if (length > maxSelectionMessageBytes) {
      return undefined;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

async function handle(
  request: IncomingMessage,
  response: ServerResponse,
  bridge: SelectionBridge,
  token: Buffer,
): Promise<void> {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    respond(response, 405);
    return;
  }
  const provided = request.headers[selectionTokenHeader];
  if (
    typeof provided !== 'string' ||
    Buffer.byteLength(provided) !== token.byteLength ||
    !timingSafeEqual(Buffer.from(provided), token)
  ) {
    respond(response, 403);
    return;
  }
  if (request.headers['content-type']?.split(';', 1)[0] !== 'application/json') {
    respond(response, 415);
    return;
  }
  try {
    const body = await boundedBody(request);
    if (body === undefined) {
      request.resume();
      respond(response, 413);
      return;
    }
    const raw: unknown = JSON.parse(body.toString('utf8'));
    const message = parseSelectionMessage(raw);
    if (message === undefined) {
      respond(response, 400);
      return;
    }
    switch (message.action) {
      case 'poll': {
        const abort = new AbortController();
        response.once('close', () => abort.abort());
        const selectionRequest = await bridge.poll(message.clientId, abort.signal);
        if (selectionRequest === undefined) {
          respond(response, 204);
        } else {
          respond(response, 200, selectionRequest);
        }
        return;
      }
      case 'close': {
        bridge.close(message.clientId);
        respond(response, 204);
        return;
      }
      case 'changed': {
        respond(response, bridge.changed(message.clientId, message.summary) ? 204 : 409);
        return;
      }
      case 'result': {
        respond(
          response,
          bridge.result(message.clientId, message.requestId, message.result) ? 204 : 409,
        );
        return;
      }
    }
  } catch {
    respond(response, 400);
  }
}

export function registerHost(ctx: HostContext, bridge: SelectionBridge): void {
  const capability = randomBytes(32).toString('hex');
  const token = Buffer.from(capability);
  ctx.on('webserver/index-inject', (table, peer) => {
    if (peer.principal.kind === 'owner') {
      table.push({ kind: 'global', name: selectionBootstrapKey, value: capability });
    }
  });
  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: selectionPath,
      handler: (request, response) => handle(request, response, bridge, token),
    }),
  );
}
