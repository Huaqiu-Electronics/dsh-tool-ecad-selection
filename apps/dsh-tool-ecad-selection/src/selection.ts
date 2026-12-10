export const selectionPath = '/api/ecad-preview-selection';

export type EntityRef<Kind extends string = string> = Readonly<{ kind: Kind; id: string }>;
export type SelectionItem<Kind extends string, Data> = EntityRef<Kind> & Readonly<{ data: Data }>;
export type PcbFootprintItem = SelectionItem<'pcb-footprint', Readonly<Record<string, unknown>>> &
  Readonly<{ reference: string; value: string }>;
type PcbObjectData = Readonly<Record<string, unknown>>;
export type PcbTrackItem = SelectionItem<'pcb-track', PcbObjectData>;
export type PcbPadItem = SelectionItem<'pcb-pad', PcbObjectData> &
  Readonly<{ footprintId: string; reference: string }>;
export type PcbViaItem = SelectionItem<'pcb-via', PcbObjectData>;
export type PcbSelectionItem = PcbFootprintItem | PcbTrackItem | PcbPadItem | PcbViaItem;
export type PcbSelectionRef = EntityRef<PcbSelectionItem['kind']>;
export type SelectionScope = Readonly<{ sessionId: string; boardId: string }>;
export type SelectionSnapshot<Item extends EntityRef = PcbSelectionItem> = Readonly<{
  scope: SelectionScope;
  selectionRevision: number;
  items: readonly Item[];
}>;
export type SelectionOperation =
  | Readonly<{ mode: 'replace' | 'add'; items: readonly PcbSelectionItem[] }>
  | Readonly<{ mode: 'remove'; items: readonly PcbSelectionRef[] }>;
export type PreviewSelectionReader = {
  getCurrent: (sessionId: string) => SelectionSnapshot | undefined;
  getSnapshot: (scope: SelectionScope) => SelectionSnapshot | undefined;
  subscribeCurrent: (
    sessionId: string,
    listener: (snapshot: SelectionSnapshot | undefined) => void,
  ) => () => void;
};
export type PreviewSelectionService = PreviewSelectionReader & {
  remove: (scope: SelectionScope, items: readonly PcbSelectionRef[]) => Promise<SelectionSnapshot>;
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
  | { action: 'commit'; previewId: string; operation: SelectionOperation }
  | { action: 'remove'; scope: SelectionScope; items: readonly PcbSelectionRef[] };

export type ObservedSelection =
  | { epoch: string; unchanged: true }
  | { epoch: string; snapshot: SelectionSnapshot | null };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isPcbSelectionRef<T>(value: T): value is T & PcbSelectionRef {
  return (
    isRecord(value) &&
    (value.kind === 'pcb-footprint' ||
      value.kind === 'pcb-track' ||
      value.kind === 'pcb-pad' ||
      value.kind === 'pcb-via') &&
    typeof value.id === 'string' &&
    value.id.length > 0
  );
}

export function isPcbSelectionItem(value: unknown): value is PcbSelectionItem {
  if (!isRecord(value) || !isPcbSelectionRef(value) || !isRecord(value.data)) {
    return false;
  }
  switch (value.kind) {
    case 'pcb-footprint': {
      return typeof value.reference === 'string' && typeof value.value === 'string';
    }
    case 'pcb-pad': {
      return (
        typeof value.footprintId === 'string' &&
        value.footprintId.length > 0 &&
        typeof value.reference === 'string' &&
        typeof value.data.number === 'string'
      );
    }
    case 'pcb-track': {
      return typeof value.data.layer === 'string' && typeof value.data.width === 'number';
    }
    case 'pcb-via': {
      return (
        Array.isArray(value.data.layers) &&
        value.data.layers.every((layer: unknown) => typeof layer === 'string') &&
        typeof value.data.drill === 'number' &&
        typeof value.data.size === 'number'
      );
    }
  }
}

export function selectionKey(item: PcbSelectionRef): string {
  return item.kind + ':' + item.id;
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
