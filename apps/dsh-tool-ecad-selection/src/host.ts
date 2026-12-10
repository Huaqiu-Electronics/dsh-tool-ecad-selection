import { createHash } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';

import type { Context } from '@deepseek-ai/cordis';

import type {
  PreviewSelectionService,
  SelectionOperation,
  SelectionScope,
  SelectionSnapshot,
} from './selection.ts';
import { isPcbSelectionItem, isPcbSelectionRef, isRecord, selectionPath } from './selection.ts';
import type { SelectionStore } from './store.ts';

type Session = { id: string; header: { cwd?: string } };
type Route = {
  path: string;
  methods: readonly ['POST'];
  requestBody: 'buffered';
  fetch: (request: Request) => Promise<Response>;
};
export type HostContext = Context & {
  sessions: { get: (id: string) => Session | undefined };
  connection: { fetch: { register: (route: Route) => () => void | Promise<void> } };
  on: (
    event: 'session/disposed',
    listener: (session: Session) => void,
    options: { global: true },
  ) => unknown;
  logger?: { warn: (message: string) => void };
};

const MAX_BYTES = 16 * 1024 * 1024;

class SelectionRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function textField(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !value.includes('\0');
}

function operationFrom(value: unknown): SelectionOperation {
  if (
    !isRecord(value) ||
    (value.mode !== 'replace' && value.mode !== 'add' && value.mode !== 'remove') ||
    !Array.isArray(value.items)
  ) {
    throw new SelectionRequestError(400, 'Invalid selection operation');
  }
  const items: unknown[] = value.items;
  if (value.mode === 'remove' && items.every(isPcbSelectionRef)) {
    return { mode: value.mode, items };
  }
  if (value.mode !== 'remove' && items.every(isPcbSelectionItem)) {
    return { mode: value.mode, items };
  }
  throw new SelectionRequestError(400, 'Incomplete PCB selection data');
}

async function boardIdentity(session: Session, resource: string): Promise<string> {
  if (!session.header.cwd) {
    throw new SelectionRequestError(403, 'The session has no working directory');
  }
  const root = await realpath(session.header.cwd);
  const board = await realpath(path.resolve(root, resource));
  const fromRoot = path.relative(root, board);
  if (path.isAbsolute(fromRoot) || fromRoot === '..' || fromRoot.startsWith(`..${path.sep}`)) {
    throw new SelectionRequestError(403, 'The PCB is outside the session working directory');
  }
  if (path.extname(board).toLowerCase() !== '.kicad_pcb' || !(await stat(board)).isFile()) {
    throw new SelectionRequestError(400, 'Select a valid KiCad PCB file');
  }
  return createHash('sha256').update(board).digest('hex');
}

function ok(data: unknown): Response {
  return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
}

function liveSession(ctx: HostContext, id: unknown): Session {
  const session = textField(id) ? ctx.sessions.get(id) : undefined;
  if (!session) {
    throw new SelectionRequestError(404, 'The session is closed or unavailable');
  }
  return session;
}

function commitSelection(
  store: SelectionStore,
  scope: SelectionScope,
  operation: SelectionOperation,
): SelectionSnapshot {
  const snapshot = store.commit(scope, operation);
  if (!snapshot) {
    throw new SelectionRequestError(404, 'The PCB selection is unavailable for this board');
  }
  return snapshot;
}

function removeSelection(
  ctx: HostContext,
  store: SelectionStore,
  scope: unknown,
  items: unknown,
): SelectionSnapshot {
  if (!isRecord(scope) || !textField(scope.sessionId) || !textField(scope.boardId)) {
    throw new SelectionRequestError(400, 'Invalid PCB selection scope');
  }
  if (!Array.isArray(items) || !items.every(isPcbSelectionRef)) {
    throw new SelectionRequestError(400, 'Invalid PCB selection references');
  }
  liveSession(ctx, scope.sessionId);
  return commitSelection(
    store,
    { sessionId: scope.sessionId, boardId: scope.boardId },
    { mode: 'remove', items },
  );
}

export function createHostSelectionService(
  ctx: HostContext,
  store: SelectionStore,
): PreviewSelectionService {
  return {
    ...store.reader,
    remove: async (scope, items) => removeSelection(ctx, store, scope, items),
  };
}

async function handle(
  ctx: HostContext,
  store: SelectionStore,
  request: Request,
): Promise<Response> {
  try {
    const body = await request.arrayBuffer();
    if (body.byteLength > MAX_BYTES) {
      throw new SelectionRequestError(413, 'Selection data is too large. Select fewer footprints.');
    }
    const message: unknown = JSON.parse(new TextDecoder().decode(body));
    if (!isRecord(message)) {
      throw new SelectionRequestError(400, 'Invalid selection request');
    }
    if (message.action === 'register') {
      const session = liveSession(ctx, message.sessionId);
      if (!textField(message.resource)) {
        throw new SelectionRequestError(400, 'Missing PCB file path');
      }
      const boardId = await boardIdentity(session, message.resource);
      if (liveSession(ctx, session.id) !== session) {
        throw new SelectionRequestError(404, 'The session is closed');
      }
      return ok(store.register({ sessionId: session.id, boardId }));
    }
    if (message.action === 'observe') {
      const { id } = liveSession(ctx, message.sessionId);
      const boardId = typeof message.boardId === 'string' ? message.boardId : undefined;
      const knownBoardId =
        typeof message.knownBoardId === 'string' ? message.knownBoardId : undefined;
      const epoch = typeof message.epoch === 'string' ? message.epoch : undefined;
      const revision = typeof message.revision === 'number' ? message.revision : undefined;
      return ok(store.observe(id, boardId, knownBoardId, epoch, revision));
    }
    if (message.action === 'remove') {
      return ok(removeSelection(ctx, store, message.scope, message.items));
    }
    const preview =
      typeof message.previewId === 'string' ? store.preview(message.previewId) : undefined;
    if (!preview) {
      throw new SelectionRequestError(404, 'The PCB preview is closed or unavailable');
    }
    liveSession(ctx, preview.scope.sessionId);
    switch (message.action) {
      case 'activate': {
        store.activate(preview);
        return ok(null);
      }
      case 'close': {
        store.close(preview);
        return ok(null);
      }
      case 'commit': {
        return ok(commitSelection(store, preview.scope, operationFrom(message.operation)));
      }
      default: {
        throw new SelectionRequestError(400, 'Invalid selection operation');
      }
    }
  } catch (error) {
    if (error instanceof SelectionRequestError) {
      return Response.json({ message: error.message }, { status: error.status });
    }
    if (error instanceof SyntaxError) {
      return Response.json({ message: 'Invalid selection JSON' }, { status: 400 });
    }
    if (
      isRecord(error) &&
      (error.code === 'ENOENT' || error.code === 'EACCES' || error.code === 'EPERM')
    ) {
      return Response.json({ message: 'Cannot access the PCB file' }, { status: 404 });
    }
    ctx.logger?.warn('ECAD selection request failed');
    return Response.json({ message: 'PCB selection is temporarily unavailable' }, { status: 500 });
  }
}

export function registerHost(ctx: HostContext, store: SelectionStore): () => void | Promise<void> {
  return ctx.connection.fetch.register({
    path: selectionPath,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: (request) => handle(ctx, store, request),
  });
}
