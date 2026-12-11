import type { PcbTrackDetails, PcbViaDetails } from './pcb/routing-details.ts';
import { isTrackDetails, isViaDetails } from './pcb/routing-details.ts';

export const selectionPath = '/api/ecad-preview-selection';
export const selectionBootstrapKey = '__DSH_ECAD_SELECTION_TOKEN__';
export const selectionTokenHeader = 'x-dsh-ecad-selection-token';
export const defaultSelectionLimit = 40;
export const maxSelectionLimit = 100;
export const defaultPinLimit = 25;
export const maxPinLimit = 100;
export const maxSelectionMessageBytes = 65_536;

export type SelectionQuery = Readonly<{
  include?: 'objects' | 'pads' | 'tracks' | 'vias' | 'symbol-details' | 'pins';
  references?: readonly string[];
  net?: string;
  offset?: number;
  limit?: number;
  pinOffset?: number;
  pinLimit?: number;
}>;

export type ToolSelectionSource = Readonly<{
  kind: 'pcb' | 'schematic' | '3d';
  filePath?: string;
  sheetPath?: string;
}>;

export type SchematicPin = Readonly<{
  number: string;
  name?: string;
  electricalType?: string;
}>;

type SchematicSymbolFields = Readonly<{
  value?: string;
  libraryId?: string;
  footprint?: string;
}>;

export type SchematicSymbolDetails = SchematicSymbolFields &
  Readonly<{
    pins: readonly SchematicPin[];
  }>;

export type ToolSelectionItem = Readonly<{
  kind: string;
  id: string;
  reference?: string;
  pads?: readonly Readonly<{ number: string; net?: string }>[];
  trackDetails?: PcbTrackDetails;
  viaDetails?: PcbViaDetails;
  symbolDetails?: SchematicSymbolFields;
  pins?: readonly SchematicPin[];
  nextPinOffset?: number;
}>;

export type ToolSelection =
  | Readonly<{ status: 'empty' | 'unavailable' }>
  | Readonly<{
      status: 'ok' | 'path_unavailable';
      source: ToolSelectionSource;
      items: readonly ToolSelectionItem[];
      nextOffset?: number;
    }>;

export type SelectionSummary = Readonly<{
  sequence: number;
  source?: ToolSelectionSource;
  count: number;
}>;

export type ReadSelectionRequest = Readonly<{ requestId: string; query: SelectionQuery }>;

export type SelectionMessage =
  | { action: 'poll' | 'close'; clientId: string }
  | { action: 'changed'; clientId: string; summary: SelectionSummary }
  | { action: 'result'; clientId: string; requestId: string; result: ToolSelection };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, maxLength: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= maxLength &&
    !value.includes('\0')
  );
}

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function readSchematicSymbolFields(value: unknown): SchematicSymbolFields | undefined {
  if (!record(value)) {
    return undefined;
  }
  return {
    ...(text(value.value, 1024) ? { value: value.value } : {}),
    ...(text(value.libraryId, 1024) ? { libraryId: value.libraryId } : {}),
    ...(text(value.footprint, 1024) ? { footprint: value.footprint } : {}),
  };
}

export function readSchematicPins(value: unknown): SchematicPin[] {
  if (!record(value) || !Array.isArray(value.pins)) {
    return [];
  }
  return value.pins.flatMap((pin: unknown) => {
    if (!record(pin) || !text(pin.number, 128)) {
      return [];
    }
    return [
      {
        number: pin.number,
        ...(text(pin.name, 1024) ? { name: pin.name } : {}),
        ...(text(pin.electricalType, 64) ? { electricalType: pin.electricalType } : {}),
      },
    ];
  });
}

export function readSchematicSymbolDetails(value: unknown): SchematicSymbolDetails | undefined {
  const fields = readSchematicSymbolFields(value);
  if (fields === undefined) {
    return undefined;
  }
  return { ...fields, pins: readSchematicPins(value) };
}

export function parseSelectionQuery(value: unknown): SelectionQuery | undefined {
  if (!record(value)) {
    return undefined;
  }
  const { include, references, net, offset, limit, pinOffset, pinLimit } = value;
  if (
    (include !== undefined &&
      include !== 'objects' &&
      include !== 'pads' &&
      include !== 'tracks' &&
      include !== 'vias' &&
      include !== 'symbol-details' &&
      include !== 'pins') ||
    (references !== undefined &&
      (!Array.isArray(references) ||
        references.length > maxSelectionLimit ||
        !references.every((entry: unknown) => text(entry, 128)))) ||
    (net !== undefined && !text(net, 1024)) ||
    (offset !== undefined && !count(offset)) ||
    (limit !== undefined && (!count(limit) || limit < 1 || limit > maxSelectionLimit)) ||
    ((pinOffset !== undefined || pinLimit !== undefined) && include !== 'pins') ||
    (pinOffset !== undefined && !count(pinOffset)) ||
    (pinLimit !== undefined && (!count(pinLimit) || pinLimit < 1 || pinLimit > maxPinLimit)) ||
    Object.keys(value).some(
      (key) =>
        !['include', 'references', 'net', 'offset', 'limit', 'pinOffset', 'pinLimit'].includes(key),
    )
  ) {
    return undefined;
  }
  return {
    ...(include === undefined ? {} : { include }),
    ...(references === undefined ? {} : { references }),
    ...(net === undefined ? {} : { net }),
    ...(offset === undefined ? {} : { offset }),
    ...(limit === undefined ? {} : { limit }),
    ...(pinOffset === undefined ? {} : { pinOffset }),
    ...(pinLimit === undefined ? {} : { pinLimit }),
  };
}

function source(value: unknown): ToolSelectionSource | undefined {
  if (!record(value)) {
    return undefined;
  }
  const { kind, filePath, sheetPath } = value;
  if (
    (kind !== 'pcb' && kind !== 'schematic' && kind !== '3d') ||
    (filePath !== undefined && !text(filePath, 32767)) ||
    (sheetPath !== undefined && (kind !== 'schematic' || !text(sheetPath, 4096)))
  ) {
    return undefined;
  }
  return {
    kind,
    ...(filePath === undefined ? {} : { filePath }),
    ...(sheetPath === undefined ? {} : { sheetPath }),
  };
}

function pad(value: unknown): value is NonNullable<ToolSelectionItem['pads']>[number] {
  if (!record(value)) {
    return false;
  }
  const { number, net } = value;
  return (
    typeof number === 'string' &&
    number.length <= 128 &&
    (net === undefined || text(net, 1024)) &&
    Object.keys(value).every((key) => key === 'number' || key === 'net')
  );
}

function pin(value: unknown): value is SchematicPin {
  if (!record(value)) {
    return false;
  }
  return (
    text(value.number, 128) &&
    (value.name === undefined || text(value.name, 1024)) &&
    (value.electricalType === undefined || text(value.electricalType, 64)) &&
    Object.keys(value).every((key) => ['number', 'name', 'electricalType'].includes(key))
  );
}

function symbolDetails(value: unknown): value is SchematicSymbolFields {
  return (
    record(value) &&
    Object.entries(value).every(
      ([key, entry]) => ['value', 'libraryId', 'footprint'].includes(key) && text(entry, 1024),
    )
  );
}

const toolItemKeys = new Set([
  'kind',
  'id',
  'reference',
  'pads',
  'trackDetails',
  'viaDetails',
  'symbolDetails',
  'pins',
  'nextPinOffset',
]);

function item(value: unknown): value is ToolSelectionItem {
  if (!record(value)) {
    return false;
  }
  return (
    text(value.kind, 64) &&
    text(value.id, 256) &&
    (value.reference === undefined || text(value.reference, 128)) &&
    (value.pads === undefined || (Array.isArray(value.pads) && value.pads.every(pad))) &&
    (value.trackDetails === undefined ||
      (value.kind === 'pcb-track' && isTrackDetails(value.trackDetails))) &&
    (value.viaDetails === undefined ||
      (value.kind === 'pcb-via' && isViaDetails(value.viaDetails))) &&
    (value.symbolDetails === undefined ||
      (value.kind === 'schematic-symbol' && symbolDetails(value.symbolDetails))) &&
    (value.pins === undefined ||
      (value.kind === 'schematic-symbol' &&
        Array.isArray(value.pins) &&
        value.pins.length <= maxPinLimit &&
        value.pins.every(pin))) &&
    (value.nextPinOffset === undefined ||
      (Array.isArray(value.pins) && count(value.nextPinOffset))) &&
    Object.keys(value).every((key) => toolItemKeys.has(key))
  );
}

function result(value: unknown): ToolSelection | undefined {
  if (!record(value)) {
    return undefined;
  }
  const { status, items, nextOffset } = value;
  if (status === 'empty' || status === 'unavailable') {
    return { status };
  }
  const drawing = source(value.source);
  if (
    (status !== 'ok' && status !== 'path_unavailable') ||
    drawing === undefined ||
    !Array.isArray(items) ||
    items.length > maxSelectionLimit ||
    !items.every(item) ||
    (nextOffset !== undefined && !count(nextOffset))
  ) {
    return undefined;
  }
  return { status, source: drawing, items, ...(nextOffset === undefined ? {} : { nextOffset }) };
}

export function parseSelectionMessage(value: unknown): SelectionMessage | undefined {
  if (!record(value) || !text(value.clientId, 128)) {
    return undefined;
  }
  const { action, clientId } = value;
  if (action === 'poll' || action === 'close') {
    return { action, clientId };
  }
  if (action === 'changed' && record(value.summary)) {
    const { sequence, count: total } = value.summary;
    const drawing = source(value.summary.source);
    if (
      count(sequence) &&
      count(total) &&
      (value.summary.source === undefined || drawing !== undefined)
    ) {
      return {
        action,
        clientId,
        summary: { sequence, count: total, ...(drawing === undefined ? {} : { source: drawing }) },
      };
    }
  }
  if (action === 'result' && text(value.requestId, 128)) {
    const selection = result(value.result);
    if (selection !== undefined) {
      return { action, clientId, requestId: value.requestId, result: selection };
    }
  }
  return undefined;
}
