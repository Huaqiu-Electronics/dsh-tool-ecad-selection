import { randomUUID } from 'node:crypto';

import type {
  ObservedSelection,
  PreviewSelectionReader,
  SelectionOperation,
  SelectionScope,
  SelectionSnapshot,
} from './selection.ts';
import { freezeData, selectionKey } from './selection.ts';

type Preview = { scope: SelectionScope; previewId: string };
type SessionSelections = {
  boards: Map<string, SelectionSnapshot>;
  active: Preview | undefined;
  listeners: Set<(value: SelectionSnapshot | undefined) => void>;
};

export class SelectionStore {
  private readonly epoch = randomUUID();
  private readonly sessions = new Map<string, SessionSelections>();
  private readonly previews = new Map<string, Preview>();

  constructor(private readonly report: (error: unknown) => void) {}

  readonly reader: PreviewSelectionReader = {
    getCurrent: (sessionId) => this.current(sessionId),
    getSnapshot: ({ sessionId, boardId }) => this.sessions.get(sessionId)?.boards.get(boardId),
    subscribeCurrent: (sessionId, listener) => {
      const { listeners } = this.session(sessionId);
      listeners.add(listener);
      this.deliver(listener, this.current(sessionId));
      return () => {
        listeners.delete(listener);
      };
    },
  };

  register(scope: SelectionScope): Preview {
    const session = this.session(scope.sessionId);
    if (!session.boards.has(scope.boardId)) {
      session.boards.set(scope.boardId, freezeData({ scope, selectionRevision: 0, items: [] }));
    }
    const preview = { scope, previewId: randomUUID() };
    this.previews.set(preview.previewId, preview);
    return preview;
  }

  preview(previewId: string): Preview | undefined {
    return this.previews.get(previewId);
  }

  activate(preview: Preview): void {
    const session = this.session(preview.scope.sessionId);
    const previous = session.active;
    session.active = preview;
    if (previous?.scope.boardId !== preview.scope.boardId) {
      this.notify(session);
    }
  }

  close(preview: Preview): void {
    this.previews.delete(preview.previewId);
    const session = this.sessions.get(preview.scope.sessionId);
    if (session?.active === preview) {
      session.active = undefined;
      this.notify(session);
    }
  }

  commit(scope: SelectionScope, operation: SelectionOperation): SelectionSnapshot | undefined {
    const session = this.sessions.get(scope.sessionId);
    const previous = session?.boards.get(scope.boardId);
    if (!session || !previous) {
      return undefined;
    }
    const items = new Map(
      operation.mode === 'replace'
        ? []
        : previous.items.map((item) => [selectionKey(item), item] as const),
    );
    if (operation.mode === 'remove') {
      for (const item of operation.items) {
        items.delete(selectionKey(item));
      }
    } else {
      for (const item of operation.items) {
        items.set(selectionKey(item), item);
      }
    }
    const nextItems = Array.from(items.values());
    if (JSON.stringify(nextItems) === JSON.stringify(previous.items)) {
      return previous;
    }
    const snapshot = freezeData({
      scope: previous.scope,
      selectionRevision: previous.selectionRevision + 1,
      items: nextItems,
    });
    session.boards.set(scope.boardId, snapshot);
    if (session.active?.scope.boardId === scope.boardId) {
      this.notify(session);
    }
    return snapshot;
  }

  observe(
    sessionId: string,
    boardId?: string,
    knownBoardId?: string,
    epoch?: string,
    revision?: number,
  ): ObservedSelection {
    const snapshot =
      boardId === undefined
        ? this.current(sessionId)
        : this.reader.getSnapshot({ sessionId, boardId });
    if (
      epoch === this.epoch &&
      snapshot?.scope.boardId === knownBoardId &&
      snapshot?.selectionRevision === revision
    ) {
      return { epoch: this.epoch, unchanged: true };
    }
    return { epoch: this.epoch, snapshot: snapshot ?? null };
  }

  release(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    this.sessions.delete(sessionId);
    for (const [id, preview] of this.previews) {
      if (preview.scope.sessionId === sessionId) {
        this.previews.delete(id);
      }
    }
    if (session) {
      session.active = undefined;
      this.notify(session);
      session.listeners.clear();
    }
  }

  private session(id: string): SessionSelections {
    let session = this.sessions.get(id);
    if (!session) {
      session = { boards: new Map(), active: undefined, listeners: new Set() };
      this.sessions.set(id, session);
    }
    return session;
  }

  private current(id: string): SelectionSnapshot | undefined {
    const session = this.sessions.get(id);
    return session?.active ? session.boards.get(session.active.scope.boardId) : undefined;
  }

  private notify(session: SessionSelections): void {
    const next = session.active && session.boards.get(session.active.scope.boardId);
    for (const listener of session.listeners) {
      this.deliver(listener, next);
    }
  }

  private deliver(
    listener: (value: SelectionSnapshot | undefined) => void,
    value: SelectionSnapshot | undefined,
  ): void {
    try {
      listener(value);
    } catch (error) {
      this.report(error);
    }
  }
}
