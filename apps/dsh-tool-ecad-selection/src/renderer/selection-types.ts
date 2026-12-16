import type { boardProto } from '@huaqiu/kicad-sexpr-parser';

export interface RoutingPoint {
  readonly x: number;
  readonly y: number;
}

export interface EntityRef<Kind extends string = string> {
  readonly id: string;
  readonly kind: Kind;
}

export interface SelectionItem<Kind extends string, Data> extends EntityRef<Kind> {
  readonly data: Data;
}

export interface SchematicPin {
  readonly electricalType?: string;
  readonly name?: string;
  readonly number: string;
}

export interface SchematicSymbolData {
  readonly footprint?: string;
  readonly libraryId?: string;
  readonly pins: readonly SchematicPin[];
  readonly value?: string;
}

export interface SchematicPreviewSymbolItem extends SelectionItem<
  'schematic-symbol',
  SchematicSymbolData
> {
  readonly reference: string;
}

export type PcbFootprintData = boardProto.I_Footprint;
export type PcbPadData = boardProto.I_Pad;
export type PcbTrackData = boardProto.I_LineSegment | boardProto.I_ArcSegment;
export type PcbViaData = boardProto.I_Via;

export interface PcbFootprintItem extends SelectionItem<'pcb-footprint', PcbFootprintData> {
  readonly reference: string;
  readonly value: string;
}

export type PcbPadItem = SelectionItem<'pcb-pad', PcbPadData> &
  Readonly<{ footprintId: string; reference: string }>;

export type PcbTrackItem = SelectionItem<'pcb-track', PcbTrackData> &
  Readonly<{ netName?: string }>;

export type PcbViaItem = SelectionItem<'pcb-via', PcbViaData> & Readonly<{ netName?: string }>;

export type PcbSelectionItem = PcbFootprintItem | PcbPadItem | PcbTrackItem | PcbViaItem;

export type RendererSelectionOperation<Item extends EntityRef> =
  | { readonly mode: 'replace' | 'add'; readonly items: readonly Item[] }
  | { readonly mode: 'remove'; readonly items: readonly EntityRef<Item['kind']>[] };

export type ViewerSelectionSource = Readonly<{
  kind: 'pcb' | 'schematic' | '3d';
  filePath?: string;
  sheetPath?: string;
}>;
