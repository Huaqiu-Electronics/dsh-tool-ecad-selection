export type EntityRef = Readonly<{ kind: string; id: string }>;

export type DrawingSource = Readonly<{
  kind: 'pcb' | 'schematic' | '3d';
  filePath?: string;
  sheetPath?: string;
}>;

export type SelectedItem = EntityRef &
  Readonly<{
    netName?: string;
    reference?: string;
    value?: string;
    data?: unknown;
  }>;

export type SelectionSnapshot = Readonly<{
  source: DrawingSource;
  items: readonly SelectedItem[];
}>;

export type SelectionOperation =
  | Readonly<{ mode: 'replace' | 'add'; items: readonly SelectedItem[] }>
  | Readonly<{ mode: 'remove'; items: readonly EntityRef[] }>;

export interface PreviewSelectionReader {
  getCurrent: () => SelectionSnapshot | undefined;
  subscribeCurrent: (listener: (snapshot: SelectionSnapshot | undefined) => void) => () => void;
}

export const viewerSelectionEvent = 'ecad-viewer:selection-v1';

export const pcbSelectionKinds = ['pcb-footprint', 'pcb-track', 'pcb-via'] as const;
export type PcbSelectionKind = (typeof pcbSelectionKinds)[number];

export interface ViewerSelectionController {
  applySelection: (items: readonly EntityRef[]) => void;
  setBoxSelectionKinds?: (kinds: readonly PcbSelectionKind[]) => void;
  setClickSelectionKinds?: (kinds: readonly PcbSelectionKind[]) => void;
}

export interface ViewerSelectionRegistration {
  readonly canvas: HTMLCanvasElement;
  connect: (handlers: {
    onCommit: (operation: SelectionOperation) => void;
    onDragStart: () => void;
    onMount: (controller: ViewerSelectionController) => void;
  }) => void;
  readonly instanceId: object;
  readonly signal: AbortSignal;
  readonly source: DrawingSource;
}

export function selectionKey(item: EntityRef): string {
  return item.kind + ':' + item.id;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
