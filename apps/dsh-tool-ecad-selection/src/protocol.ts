import type { PcbTrackDetails, PcbViaDetails } from './pcb/routing-details.ts';
import { isTrackDetails, isViaDetails } from './pcb/routing-details.ts';
import type {
  SchematicPin,
  SchematicSymbolData,
  ViewerSelectionSource,
} from './renderer/selection-types.ts';
import { isRecord } from './selection.ts';

export type { SchematicPin } from './renderer/selection-types.ts';

export const selectionPath = '/api/ecad-preview-selection';
export const selectionBootstrapKey = '__DSH_ECAD_SELECTION_TOKEN__';
export const selectionTokenHeader = 'x-dsh-ecad-selection-token';
export const defaultSelectionLimit = 40;
export const maxSelectionLimit = 100;
export const defaultPinLimit = 25;
export const maxPinLimit = 100;
export const maxSelectionMessageBytes = 65_536;

type SelectionDetail = 'objects' | 'pads' | 'tracks' | 'vias' | 'symbol-details' | 'pins';
const selectionDetails: readonly SelectionDetail[] = [
  'objects',
  'pads',
  'tracks',
  'vias',
  'symbol-details',
  'pins',
];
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
  include?: SelectionDetail;
  references?: readonly string[];
  net?: string;
  offset?: number;
  limit?: number;
  pinOffset?: number;
  pinLimit?: number;
}>;

export type ToolSelectionSource = ViewerSelectionSource;

export type SchematicSymbolFields = Omit<SchematicSymbolData, 'pins'>;
export type SchematicSymbolDetails = SchematicSymbolData;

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

export function parseSelectionQuery(value: unknown): SelectionQuery | undefined {
  if (!isRecord(value)) {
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

export function parseReadSelectionRequest(value: unknown): ReadSelectionRequest | undefined {
  if (!isRecord(value) || typeof value.requestId !== 'string') {
    return undefined;
  }
  const query = parseSelectionQuery(value.query);
  if (query === undefined) {
    return undefined;
  }
  return { requestId: value.requestId, query };
}

function parseSelectionSource(value: unknown): ToolSelectionSource | undefined {
  if (!isRecord(value)) {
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
  if (!isRecord(value)) {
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
  if (!isRecord(value)) {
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
    isRecord(value) &&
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
  if (!isRecord(value)) {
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
  if (!isRecord(value)) {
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
  if (!isRecord(value) || !text(value.clientId, 128)) {
    return undefined;
  }
  const { action, clientId } = value;
  switch (action) {
    case 'poll':
    case 'close': {
      return { action, clientId };
    }
    case 'changed': {
      if (!isRecord(value.summary)) {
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
