import type { PcbRoutingDetails } from '../pcb/routing-details.ts';
import { readPcbRoutingDetails, requestedPcbRoutingKind } from '../pcb/routing-details.ts';
import type {
  SchematicPin,
  SchematicSymbolFields,
  SelectionQuery,
  ToolSelection,
  ToolSelectionItem,
  ToolSelectionSource,
} from '../protocol.ts';
import { defaultPinLimit, defaultSelectionLimit, maxSelectionMessageBytes } from '../protocol.ts';
import type { SchematicSymbolData } from '../renderer/selection-types.ts';
import type { PreviewSelectionReader, SelectedItem } from '../selection.ts';

const pinPageByteLimit = 8_192;
const responseEnvelopeBytes = 512;

function matchingPads(item: SelectedItem, net: string | undefined) {
  if (item.kind !== 'pcb-footprint') {
    return [];
  }

  return (item.data.pads ?? []).flatMap((pad) => {
    if (pad.number === undefined) {
      return [];
    }
    const padNet = pad.net?.name;
    if (net !== undefined && padNet !== net) {
      return [];
    }
    return [{ number: pad.number, ...(padNet === undefined ? {} : { net: padNet }) }];
  });
}

const encoder = new TextEncoder();

function jsonBytes(value: ToolSelectionItem | ToolSelectionSource | SchematicPin): number {
  return encoder.encode(JSON.stringify(value)).length;
}

function readPinPage(
  allPins: readonly SchematicPin[],
  query: SelectionQuery,
): Pick<ToolSelectionItem, 'pins' | 'nextPinOffset'> {
  const offset = query.pinOffset ?? 0;
  const limit = query.pinLimit ?? defaultPinLimit;
  const pins: SchematicPin[] = [];
  const validPins = allPins.flatMap((sourcePin) => {
    if (!text(sourcePin.number, 128)) {
      return [];
    }
    return [
      {
        number: sourcePin.number,
        ...(text(sourcePin.name, 1024) ? { name: sourcePin.name } : {}),
        ...(text(sourcePin.electricalType, 64) ? { electricalType: sourcePin.electricalType } : {}),
      },
    ];
  });
  let bytes = 0;
  for (const pin of validPins.slice(offset, offset + limit)) {
    // Cap one symbol's pin data so a large symbol cannot exceed the bridge size on its own.
    bytes += jsonBytes(pin) + 1;
    if (bytes > pinPageByteLimit) {
      break;
    }
    pins.push(pin);
  }
  const next = offset + pins.length;
  return { pins, ...(next < validPins.length ? { nextPinOffset: next } : {}) };
}

function text(value: string | undefined, maxLength: number): value is string {
  return (
    value !== undefined && value.length > 0 && value.length <= maxLength && !value.includes('\0')
  );
}

function readSchematicSymbolDetails(data: SchematicSymbolData): SchematicSymbolFields {
  return {
    ...(text(data.value, 1024) ? { value: data.value } : {}),
    ...(text(data.libraryId, 1024) ? { libraryId: data.libraryId } : {}),
    ...(text(data.footprint, 1024) ? { footprint: data.footprint } : {}),
  };
}

function readToolItem(
  item: SelectedItem,
  query: SelectionQuery,
  pads: ReturnType<typeof matchingPads>,
  routing: PcbRoutingDetails | undefined,
): ToolSelectionItem {
  const identity = {
    id: item.id,
    kind: item.kind,
    ...('reference' in item ? { reference: item.reference } : {}),
  };

  if (routing?.kind === 'pcb-track') {
    return { ...identity, trackDetails: routing.data };
  }
  if (routing?.kind === 'pcb-via') {
    return { ...identity, viaDetails: routing.data };
  }
  if (query.include === 'pads') {
    return { ...identity, pads };
  }
  if (item.kind === 'schematic-symbol') {
    if (query.include === 'pins') {
      return { ...identity, ...readPinPage(item.data.pins, query) };
    }
    if (query.include === 'symbol-details') {
      return {
        ...identity,
        symbolDetails: readSchematicSymbolDetails(item.data),
      };
    }
  }
  return identity;
}

export function readSelection(
  reader: PreviewSelectionReader,
  query: SelectionQuery,
): ToolSelection {
  const snapshot = reader.getCurrent();
  if (snapshot === undefined) {
    return { status: 'empty' };
  }

  const { include, net } = query;
  const references = query.references === undefined ? undefined : new Set(query.references);
  const offset = query.offset ?? 0;
  const limit = query.limit ?? defaultSelectionLimit;
  const requestedRoutingKind = requestedPcbRoutingKind(include);
  const readPads = include === 'pads' || (net !== undefined && requestedRoutingKind === undefined);
  const limitByBytes =
    requestedRoutingKind !== undefined || include === 'symbol-details' || include === 'pins';
  let remainingBytes = limitByBytes
    ? maxSelectionMessageBytes - responseEnvelopeBytes - jsonBytes(snapshot.source)
    : 0;
  const items: ToolSelectionItem[] = [];
  let matchingItemCount = 0;
  let nextOffset: number | undefined;

  for (const item of snapshot.items) {
    if (references && (!('reference' in item) || !references.has(item.reference))) {
      continue;
    }
    let routing: PcbRoutingDetails | undefined;
    if (requestedRoutingKind !== undefined) {
      if (item.kind !== requestedRoutingKind) {
        continue;
      }
      routing = readPcbRoutingDetails(item);
    }

    const pads = readPads ? matchingPads(item, net) : [];
    if (net !== undefined) {
      const matchesNet =
        requestedRoutingKind === undefined ? pads.length > 0 : routing?.data.net === net;
      if (!matchesNet) {
        continue;
      }
    }

    const matchingIndex = matchingItemCount;
    matchingItemCount += 1;
    if (matchingIndex < offset) {
      continue;
    }
    if (items.length >= limit) {
      nextOffset = matchingIndex;
      break;
    }

    const result = readToolItem(item, query, pads, routing);
    if (limitByBytes) {
      remainingBytes -= jsonBytes(result) + 1;
      if (remainingBytes < 0 && items.length > 0) {
        nextOffset = matchingIndex;
        break;
      }
    }
    items.push(result);
  }

  return {
    status: snapshot.source.filePath ? 'ok' : 'path_unavailable',
    source: snapshot.source,
    items,
    ...(nextOffset === undefined ? {} : { nextOffset }),
  };
}
