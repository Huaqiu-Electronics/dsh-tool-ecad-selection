import type {
  EntityRef,
  PcbSelectionItem,
  PcbTrackItem,
  PcbViaItem,
  RendererSelectionOperation,
  SchematicPreviewSymbolItem,
  ViewerSelectionSource,
} from './renderer/selection-types.ts';

export type {
  EntityRef,
  PcbFootprintItem,
  PcbPadItem,
  PcbSelectionItem,
  PcbTrackItem,
  PcbViaItem,
} from './renderer/selection-types.ts';

export type DrawingSource = ViewerSelectionSource;

export type RoutingSelectedItem = PcbTrackItem | PcbViaItem;

export type SelectedItem = PcbSelectionItem | SchematicPreviewSymbolItem;

export type SelectedItemRef = EntityRef<SelectedItem['kind']>;

export type SelectionSnapshot = Readonly<{
  source: DrawingSource;
  items: readonly SelectedItem[];
}>;

export type SelectionOperation = RendererSelectionOperation<SelectedItem>;

export interface PreviewSelectionReader {
  getCurrent: () => SelectionSnapshot | undefined;
  subscribeCurrent: (listener: (snapshot: SelectionSnapshot | undefined) => void) => () => void;
}

export const viewerSelectionEvent = 'ecad-viewer:selection-v1';

export type PcbSelectionKind = Extract<
  SelectedItem['kind'],
  'pcb-footprint' | 'pcb-track' | 'pcb-via'
>;
export const pcbSelectionKinds: readonly PcbSelectionKind[] = [
  'pcb-footprint',
  'pcb-track',
  'pcb-via',
];

export interface ViewerSelectionController {
  applySelection: (items: readonly SelectedItemRef[]) => void;
  restoreSelection?: (items: readonly SelectedItemRef[]) => void;
  setBoxSelectionKinds?: (kinds: readonly PcbSelectionKind[]) => void;
  setClickSelectionKinds?: (kinds: readonly PcbSelectionKind[]) => void;
}

export interface ViewerSelectionRegistration {
  readonly canvas: HTMLCanvasElement;
  connect: (handlers: {
    onCommit: (operation: SelectionOperation) => void;
    onDragStart?: () => void;
    onMount: (controller: ViewerSelectionController) => void;
  }) => void;
  readonly instanceId: object;
  readonly revealSheet?: (sheetPath: string) => boolean;
  readonly rootFilePath?: string;
  readonly signal: AbortSignal;
  readonly source: DrawingSource;
}

export function selectionKey(item: EntityRef): string {
  return item.kind + ':' + item.id;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
