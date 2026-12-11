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

const selectionDetails = ['objects', 'pads', 'tracks', 'vias', 'symbol-details', 'pins'] as const;
const selectionQueryKeys = new Set([
  'include',
  'references',
  'net',
  'offset',
  'limit',
  'pinOffset',
  'pinLimit',
]);

export type SelectionQuery = Readonly<{
  include?: (typeof selectionDetails)[number];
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
  const { references, net, offset, limit, pinOffset, pinLimit } = value;
  const include = selectionDetails.find((detail) => detail === value.include);
  if (
    (value.include !== undefined && include === undefined) ||
    Object.keys(value).some((key) => !selectionQueryKeys.has(key))
  ) {
    return undefined;
  }
  if (
    references !== undefined &&
    (!Array.isArray(references) ||
      references.length > maxSelectionLimit ||
      !references.every((reference: unknown) => text(reference, 128)))
  ) {
    return undefined;
  }
  if (net !== undefined && !text(net, 1024)) {
    return undefined;
  }
  if (
    (offset !== undefined && !count(offset)) ||
    (limit !== undefined && (!count(limit) || limit < 1 || limit > maxSelectionLimit))
  ) {
    return undefined;
  }
  if (
    ((pinOffset !== undefined || pinLimit !== undefined) && include !== 'pins') ||
    (pinOffset !== undefined && !count(pinOffset)) ||
    (pinLimit !== undefined && (!count(pinLimit) || pinLimit < 1 || pinLimit > maxPinLimit))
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

function parseSelectionSource(value: unknown): ToolSelectionSource | undefined {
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

function isSelectionPad(value: unknown): value is NonNullable<ToolSelectionItem['pads']>[number] {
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

function isSchematicPin(value: unknown): value is SchematicPin {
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

function isSchematicSymbolFields(value: unknown): value is SchematicSymbolFields {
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

function isSelectionItem(value: unknown): value is ToolSelectionItem {
  if (!record(value)) {
    return false;
  }
  const {
    kind,
    id,
    reference,
    pads,
    trackDetails,
    viaDetails,
    symbolDetails,
    pins,
    nextPinOffset,
  } = value;
  if (
    !text(kind, 64) ||
    !text(id, 256) ||
    (reference !== undefined && !text(reference, 128)) ||
    !Object.keys(value).every((key) => toolItemKeys.has(key))
  ) {
    return false;
  }
  if (
    (pads !== undefined && (!Array.isArray(pads) || !pads.every(isSelectionPad))) ||
    (trackDetails !== undefined && (kind !== 'pcb-track' || !isTrackDetails(trackDetails))) ||
    (viaDetails !== undefined && (kind !== 'pcb-via' || !isViaDetails(viaDetails)))
  ) {
    return false;
  }
  if (
    symbolDetails !== undefined &&
    (kind !== 'schematic-symbol' || !isSchematicSymbolFields(symbolDetails))
  ) {
    return false;
  }
  if (pins === undefined) {
    return nextPinOffset === undefined;
  }
  return (
    kind === 'schematic-symbol' &&
    Array.isArray(pins) &&
    pins.length <= maxPinLimit &&
    pins.every(isSchematicPin) &&
    (nextPinOffset === undefined || count(nextPinOffset))
  );
}

function parseSelectionResult(value: unknown): ToolSelection | undefined {
  if (!record(value)) {
    return undefined;
  }
  const { status, items, nextOffset } = value;
  if (status === 'empty' || status === 'unavailable') {
    return { status };
  }
  const drawing = parseSelectionSource(value.source);
  if (
    (status !== 'ok' && status !== 'path_unavailable') ||
    drawing === undefined ||
    !Array.isArray(items) ||
    items.length > maxSelectionLimit ||
    !items.every(isSelectionItem) ||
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
  switch (action) {
    case 'poll':
    case 'close': {
      return { action, clientId };
    }
    case 'changed': {
      if (!record(value.summary)) {
        return undefined;
      }
      const { sequence, count: total, source } = value.summary;
      const drawing = parseSelectionSource(source);
      if (!count(sequence) || !count(total) || (source !== undefined && drawing === undefined)) {
        return undefined;
      }
      return {
        action,
        clientId,
        summary: { sequence, count: total, ...(drawing === undefined ? {} : { source: drawing }) },
      };
    }
    case 'result': {
      if (!text(value.requestId, 128)) {
        return undefined;
      }
      const result = parseSelectionResult(value.result);
      if (result === undefined) {
        return undefined;
      }
      return { action, clientId, requestId: value.requestId, result };
    }
    default: {
      return undefined;
    }
  }
}
