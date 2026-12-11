import type { PcbRoutingDetails } from '../pcb/routing-details.ts';
import { readPcbRoutingDetails, requestedPcbRoutingKind } from '../pcb/routing-details.ts';
import type { SelectionQuery, ToolSelection, ToolSelectionItem } from '../protocol.ts';
import {
  defaultPinLimit,
  defaultSelectionLimit,
  maxSelectionMessageBytes,
  readSchematicPins,
  readSchematicSymbolFields,
} from '../protocol.ts';
import type { PreviewSelectionReader, SelectedItem } from '../selection.ts';
import { isRecord } from '../selection.ts';

const pinPageByteLimit = 8_192;
const responseEnvelopeBytes = 512;

function matchingPads(item: SelectedItem, net: string | undefined) {
  if (!isRecord(item.data) || !Array.isArray(item.data.pads)) {
    return [];
  }

  return item.data.pads.flatMap((pad: unknown) => {
    if (!isRecord(pad) || typeof pad.number !== 'string') {
      return [];
    }
    const rawNet = isRecord(pad.net) ? pad.net.name : pad.net;
    const name = typeof rawNet === 'string' ? rawNet : undefined;
    if (net !== undefined && name !== net) {
      return [];
    }
    return [{ number: pad.number, ...(name === undefined ? {} : { net: name }) }];
  });
}

const encoder = new TextEncoder();

function jsonBytes(value: unknown): number {
  return encoder.encode(JSON.stringify(value)).length;
}

function readPinPage(
  data: unknown,
  query: SelectionQuery,
): Pick<ToolSelectionItem, 'pins' | 'nextPinOffset'> {
  const allPins = readSchematicPins(data);
  const offset = query.pinOffset ?? 0;
  const limit = query.pinLimit ?? defaultPinLimit;
  const pins: typeof allPins = [];
  let bytes = 0;
  for (const pin of allPins.slice(offset, offset + limit)) {
    // Cap one symbol's pin data so a large symbol cannot exceed the bridge size on its own.
    bytes += jsonBytes(pin) + 1;
    if (bytes > pinPageByteLimit) {
      break;
    }
    pins.push(pin);
  }
  const next = offset + pins.length;
  return { pins, ...(next < allPins.length ? { nextPinOffset: next } : {}) };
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
    ...(item.reference === undefined ? {} : { reference: item.reference }),
  };

  if (routing?.kind === 'pcb-track') {
    return { ...identity, trackDetails: routing.trackDetails };
  }
  if (routing?.kind === 'pcb-via') {
    return { ...identity, viaDetails: routing.viaDetails };
  }
  if (query.include === 'pads') {
    return { ...identity, pads };
  }
  if (item.kind === 'schematic-symbol') {
    if (query.include === 'pins') {
      return { ...identity, ...readPinPage(item.data, query) };
    }
    if (query.include === 'symbol-details') {
      const symbolDetails = readSchematicSymbolFields(item.data);
      if (symbolDetails !== undefined) {
        return { ...identity, symbolDetails };
      }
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
    if (references && (item.reference === undefined || !references.has(item.reference))) {
      continue;
    }
    if (requestedRoutingKind !== undefined && item.kind !== requestedRoutingKind) {
      continue;
    }

    const routing = requestedRoutingKind
      ? readPcbRoutingDetails(item.kind, item.data, item.netName)
      : undefined;
    const pads = readPads ? matchingPads(item, net) : [];
    if (net !== undefined) {
      const routingNet =
        routing?.kind === 'pcb-track' ? routing.trackDetails.net : routing?.viaDetails.net;
      const matchesNet = requestedRoutingKind === undefined ? pads.length > 0 : routingNet === net;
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
