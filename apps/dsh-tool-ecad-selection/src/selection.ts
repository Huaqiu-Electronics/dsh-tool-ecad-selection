export const selectionPath = '/api/ecad-preview-selection';

export type EntityRef<Kind extends string = string> = Readonly<{ kind: Kind; id: string }>;
export type SelectionItem<Kind extends string, Data> = EntityRef<Kind> & Readonly<{ data: Data }>;
export type PcbFootprintItem = SelectionItem<'pcb-footprint', Readonly<Record<string, unknown>>> &
  Readonly<{ reference: string; value: string }>;
export type SelectionScope = Readonly<{ sessionId: string; boardId: string }>;
export type SelectionSnapshot<Item extends EntityRef = PcbFootprintItem> = Readonly<{
  scope: SelectionScope;
  selectionRevision: number;
  items: readonly Item[];
}>;
export type SelectionOperation =
  | Readonly<{ mode: 'replace' | 'add'; items: readonly PcbFootprintItem[] }>
  | Readonly<{ mode: 'remove'; items: readonly EntityRef<'pcb-footprint'>[] }>;
export type PreviewSelectionReader = {
  getCurrent: (sessionId: string) => SelectionSnapshot | undefined;
  getSnapshot: (scope: SelectionScope) => SelectionSnapshot | undefined;
  subscribeCurrent: (
    sessionId: string,
    listener: (snapshot: SelectionSnapshot | undefined) => void,
  ) => () => void;
};
export type RegisteredPreview = {
  scope: SelectionScope;
  activate: () => Promise<void>;
  commit: (operation: SelectionOperation) => Promise<SelectionSnapshot>;
  subscribe: (listener: (snapshot: SelectionSnapshot) => void) => () => void;
  close: () => void;
};
export type PreviewSelectionBinding = {
  registerPreview: (input: { sessionId: string; resource: string }) => Promise<RegisteredPreview>;
  appendSelectionDraft: (
    sessionId: string,
    prompt: string,
    snapshot: SelectionSnapshot,
  ) => Promise<void>;
};

export type SelectionRequest =
  | { action: 'register'; sessionId: string; resource: string }
  | {
      action: 'observe';
      sessionId: string;
      boardId?: string;
      knownBoardId?: string;
      epoch?: string;
      revision?: number;
    }
  | { action: 'activate' | 'close'; previewId: string }
  | { action: 'commit'; previewId: string; operation: SelectionOperation };

export type ObservedSelection =
  | { epoch: string; unchanged: true }
  | { epoch: string; snapshot: SelectionSnapshot | null };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isFootprintRef(value: unknown): value is EntityRef<'pcb-footprint'> {
  return (
    isRecord(value) &&
    value.kind === 'pcb-footprint' &&
    typeof value.id === 'string' &&
    value.id.length > 0
  );
}

export function isPcbFootprintItem(value: unknown): value is PcbFootprintItem {
  return (
    isRecord(value) &&
    typeof value.reference === 'string' &&
    typeof value.value === 'string' &&
    isRecord(value.data) &&
    isFootprintRef(value)
  );
}

export function freezeData<T>(data: T): T {
  if (typeof data === 'object' && data !== null && !Object.isFrozen(data)) {
    for (const child of Object.values(data)) {
      freezeData(child);
    }
    Object.freeze(data);
  }
  return data;
}
