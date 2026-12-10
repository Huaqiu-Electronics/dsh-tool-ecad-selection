import type {
  ObservedSelection,
  PreviewSelectionReader,
  PreviewSelectionService,
  RegisteredPreview,
  SelectionOperation,
  SelectionRequest,
  SelectionScope,
  SelectionSnapshot,
} from '../selection.ts';
import { freezeData, isPcbSelectionItem, isRecord, selectionPath } from '../selection.ts';

type Listener = (value: SelectionSnapshot | undefined) => void;
type Target = {
  scope: { sessionId: string; boardId?: string };
  value: SelectionSnapshot | undefined;
  epoch: string | undefined;
  listeners: Set<Listener>;
  pending: Promise<void> | undefined;
};
type RemotePreview = { scope: SelectionScope; previewId: string };
type PreviewState = {
  remote: RemotePreview;
  closed: boolean;
  chain: Promise<unknown>;
  registration: Extract<SelectionRequest, { action: 'register' }>;
};

function hasScope(value: unknown): value is SelectionScope {
  return (
    isRecord(value) && typeof value.sessionId === 'string' && typeof value.boardId === 'string'
  );
}

function hasPreview(value: unknown): value is RemotePreview {
  return isRecord(value) && typeof value.previewId === 'string' && hasScope(value.scope);
}

function hasSnapshot(value: unknown): value is SelectionSnapshot {
  return (
    isRecord(value) &&
    hasScope(value.scope) &&
    typeof value.selectionRevision === 'number' &&
    Array.isArray(value.items) &&
    value.items.every(isPcbSelectionItem)
  );
}

function hasObservation(value: unknown): value is ObservedSelection {
  return (
    isRecord(value) &&
    typeof value.epoch === 'string' &&
    (value.unchanged === true || value.snapshot === null || hasSnapshot(value.snapshot))
  );
}

function enqueue<T>(preview: PreviewState, task: () => Promise<T>): Promise<T> {
  const next = preview.chain.then(task);
  preview.chain = next.catch(() => undefined);
  return next;
}

class SelectionHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function send<Result>(
  message: SelectionRequest,
  valid: (value: unknown) => value is Result,
): Promise<Result>;
async function send(message: SelectionRequest): Promise<unknown>;
async function send(
  message: SelectionRequest,
  valid?: (value: unknown) => boolean,
): Promise<unknown> {
  const response = await fetch(selectionPath, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(message),
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    const reason =
      isRecord(body) && typeof body.message === 'string'
        ? body.message
        : 'The PCB selection service is unavailable';
    throw new SelectionHttpError(response.status, reason);
  }
  const result: unknown = await response.json();
  if (valid && !valid(result)) {
    throw new Error('The PCB selection service returned invalid data');
  }
  return result;
}

export class SelectionClient {
  private readonly targets = new Map<string, Target>();
  private readonly activePreviews = new Map<string, PreviewState>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private disposed = false;

  constructor(private readonly report: (error: unknown) => void) {}

  readonly service: PreviewSelectionService = {
    getCurrent: (sessionId) => this.targets.get(this.key({ sessionId }))?.value,
    getSnapshot: (scope) => this.targets.get(this.key(scope))?.value,
    subscribeCurrent: (sessionId, listener) => this.subscribe({ sessionId }, listener),
    remove: async (scope, items) => {
      if (this.disposed) {
        throw new Error('The PCB selection service has stopped');
      }
      try {
        return await send({ action: 'remove', scope, items }, hasSnapshot);
      } finally {
        await this.refreshBoardAndCurrent(scope).catch(this.report);
      }
    },
  };

  readonly reader: PreviewSelectionReader = this.service;

  async registerPreview(input: {
    sessionId: string;
    resource: string;
  }): Promise<RegisteredPreview> {
    const registration = { action: 'register' as const, ...input };
    const remote = await send(registration, hasPreview);
    if (this.disposed) {
      await send({ action: 'close', previewId: remote.previewId });
      throw new Error('The PCB selection service has stopped');
    }
    const preview: PreviewState = { remote, registration, closed: false, chain: Promise.resolve() };
    const stopObservingCurrent = this.subscribe({ sessionId: input.sessionId }, () => {});
    return {
      scope: remote.scope,
      activate: () =>
        enqueue(preview, async () => {
          await this.withPreview(preview, (previewId) => send({ action: 'activate', previewId }));
          if (!preview.closed) {
            this.activePreviews.set(input.sessionId, preview);
          }
          await this.refreshCurrent(input.sessionId);
        }),
      commit: (operation: SelectionOperation) =>
        enqueue(preview, async () => {
          try {
            const value = await this.withPreview(preview, (previewId) =>
              send({ action: 'commit', previewId, operation }, hasSnapshot),
            );
            await this.refreshBoardAndCurrent(remote.scope);
            return value;
          } catch (error) {
            await this.refreshBoardAndCurrent(remote.scope).catch(this.report);
            throw error;
          }
        }),
      subscribe: (listener) =>
        this.subscribe(remote.scope, (value) => {
          if (value) {
            listener(value);
          } else {
            listener({ scope: remote.scope, selectionRevision: 0, items: [] });
          }
        }),
      close: () => {
        if (preview.closed) {
          return;
        }
        preview.closed = true;
        stopObservingCurrent();
        if (this.activePreviews.get(input.sessionId) === preview) {
          this.activePreviews.delete(input.sessionId);
        }
        void enqueue(preview, async () => {
          await send({ action: 'close', previewId: preview.remote.previewId });
          await this.refreshCurrent(input.sessionId);
        }).catch(this.report);
      },
    };
  }

  private async withPreview<T>(
    preview: PreviewState,
    action: (id: string) => Promise<T>,
  ): Promise<T> {
    if (preview.closed || this.disposed) {
      throw new Error('The PCB preview is closed');
    }
    try {
      return await action(preview.remote.previewId);
    } catch (error) {
      if (!(error instanceof SelectionHttpError) || error.status !== 404) {
        throw error;
      }
      const replacement = await send(preview.registration, hasPreview);
      if (
        preview.closed ||
        this.disposed ||
        replacement.scope.boardId !== preview.remote.scope.boardId
      ) {
        await send({ action: 'close', previewId: replacement.previewId });
        throw new Error('The PCB preview is closed or the file changed', { cause: error });
      }
      preview.remote = replacement;
      if (this.activePreviews.get(preview.registration.sessionId) === preview) {
        await send({ action: 'activate', previewId: replacement.previewId });
      }
      return action(replacement.previewId);
    }
  }

  refresh(): void {
    for (const target of this.targets.values()) {
      void this.load(target).catch(this.report);
    }
  }

  readonly refreshWhenVisible = (): void => {
    if (document.visibilityState === 'visible') {
      this.refresh();
    }
  };

  dispose(): void {
    this.disposed = true;
    this.targets.clear();
    this.activePreviews.clear();
    clearInterval(this.timer);
  }

  private key({ sessionId, boardId }: Target['scope']): string {
    return JSON.stringify([sessionId, boardId]);
  }

  private subscribe(scope: Target['scope'], listener: Listener): () => void {
    const key = this.key(scope);
    let target = this.targets.get(key);
    if (!target) {
      target = {
        scope,
        value: undefined,
        epoch: undefined,
        listeners: new Set(),
        pending: undefined,
      };
      this.targets.set(key, target);
    }
    const subscribed = target;
    subscribed.listeners.add(listener);
    listener(subscribed.value);
    void this.load(subscribed).catch(this.report);
    this.timer ??= setInterval(() => this.refresh(), 750);
    return () => {
      subscribed.listeners.delete(listener);
      if (subscribed.listeners.size === 0 && this.targets.get(key) === subscribed) {
        this.targets.delete(key);
      }
      if (this.targets.size === 0) {
        clearInterval(this.timer);
        this.timer = undefined;
      }
    };
  }

  private async refreshCurrent(sessionId: string): Promise<void> {
    const target = this.targets.get(this.key({ sessionId }));
    if (target) {
      await this.load(target, true).catch(this.report);
    }
  }

  private async refreshBoardAndCurrent(scope: SelectionScope): Promise<void> {
    const target = this.targets.get(this.key(scope));
    await Promise.all([
      target ? this.load(target, true).catch(this.report) : undefined,
      this.refreshCurrent(scope.sessionId),
    ]);
  }

  private load(target: Target, afterPending = false): Promise<void> {
    if (this.disposed || this.targets.get(this.key(target.scope)) !== target) {
      return Promise.resolve();
    }
    if (target.pending) {
      return afterPending
        ? target.pending.catch(this.report).then(() => this.load(target))
        : target.pending;
    }
    const request: SelectionRequest = { action: 'observe', ...target.scope };
    if (target.epoch !== undefined) {
      request.epoch = target.epoch;
    }
    if (target.value) {
      request.knownBoardId = target.value.scope.boardId;
      request.revision = target.value.selectionRevision;
    }
    const pending = send(request, hasObservation)
      .then((result) => {
        if (this.targets.get(this.key(target.scope)) !== target) {
          return;
        }
        target.epoch = result.epoch;
        if ('unchanged' in result || (!result.snapshot && !target.value)) {
          return;
        }
        target.value = result.snapshot ? freezeData(result.snapshot) : undefined;
        for (const listener of target.listeners) {
          try {
            listener(target.value);
          } catch (error) {
            this.report(error);
          }
        }
      })
      .catch((error: unknown) => {
        if (
          !(error instanceof SelectionHttpError) ||
          error.status !== 404 ||
          this.targets.get(this.key(target.scope)) !== target
        ) {
          throw error;
        }
        if (target.value) {
          target.value = undefined;
          for (const listener of target.listeners) {
            listener(undefined);
          }
        }
      })
      .finally(() => {
        target.pending = undefined;
      });
    target.pending = pending;
    return pending;
  }
}
