import type { SelectionQuery } from '../protocol.ts';
import type { PcbViaData, RoutingPoint } from '../renderer/selection-types.ts';
import type { RoutingSelectedItem } from '../selection.ts';
import { isRecord } from '../selection.ts';

type NetDetails = Readonly<{ net?: string; netCode?: number }>;

type TrackGeometry = Readonly<{
  layer?: string;
  width?: number;
  start?: RoutingPoint;
  mid?: RoutingPoint;
  end?: RoutingPoint;
}>;

type ViaType = Exclude<PcbViaData['type'], undefined>;

export type PcbTrackDetails = NetDetails & TrackGeometry;

export type PcbViaDetails = NetDetails &
  Readonly<{
    type?: ViaType;
    layers?: readonly string[];
    position?: RoutingPoint;
    diameter?: number;
    drill?: number;
  }>;

export type PcbRoutingDetails =
  | Readonly<{ kind: 'pcb-track'; data: PcbTrackDetails }>
  | Readonly<{ kind: 'pcb-via'; data: PcbViaDetails }>;

function label(value: unknown, maxLength: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= maxLength &&
    !value.includes('\0')
  );
}

function coordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function dimension(value: unknown): value is number {
  return coordinate(value) && value >= 0;
}

function netCode(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function position(value: unknown): value is RoutingPoint {
  return isRecord(value) && coordinate(value.x) && coordinate(value.y);
}

function wirePosition(value: unknown): value is RoutingPoint {
  return position(value) && Object.keys(value).every((key) => key === 'x' || key === 'y');
}

function readPosition(value: RoutingPoint | undefined): RoutingPoint | undefined {
  if (value !== undefined && coordinate(value.x) && coordinate(value.y)) {
    return { x: value.x, y: value.y };
  }
}

function viaType(value: unknown): value is ViaType {
  return value === 'through-hole' || value === 'blind' || value === 'micro';
}

function layerNames(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) && value.length <= 64 && value.every((layer: unknown) => label(layer, 64))
  );
}

export function requestedPcbRoutingKind(
  include: SelectionQuery['include'],
): PcbRoutingDetails['kind'] | undefined {
  if (include === 'tracks') {
    return 'pcb-track';
  }
  if (include === 'vias') {
    return 'pcb-via';
  }
  return undefined;
}

function projectNetwork(sourceNet: number | undefined, netName: string | undefined): NetDetails {
  return {
    ...(label(netName, 1024) ? { net: netName } : {}),
    ...(netCode(sourceNet) ? { netCode: sourceNet } : {}),
  };
}

export function readPcbRoutingDetails(item: RoutingSelectedItem): PcbRoutingDetails {
  const { kind, data, netName } = item;
  const network = projectNetwork(data.net, netName);
  if (kind === 'pcb-track') {
    const { layer, width, start, end } = data;
    const startPosition = readPosition(start);
    const middlePosition = 'mid' in data ? readPosition(data.mid) : undefined;
    const endPosition = readPosition(end);
    return {
      kind,
      data: {
        ...network,
        ...(label(layer, 64) ? { layer } : {}),
        ...(width === undefined ? {} : { width }),
        ...(startPosition === undefined ? {} : { start: startPosition }),
        ...(middlePosition === undefined ? {} : { mid: middlePosition }),
        ...(endPosition === undefined ? {} : { end: endPosition }),
      },
    };
  }

  const { type = 'through-hole', layers, at, size, drill } = data;
  const location = readPosition(at?.position);
  return {
    kind,
    data: {
      ...network,
      type,
      ...(layers !== undefined && layers.length <= 64 && layers.every((layer) => label(layer, 64))
        ? { layers }
        : {}),
      ...(location === undefined ? {} : { position: location }),
      ...(dimension(size) ? { diameter: size } : {}),
      ...(dimension(drill) ? { drill } : {}),
    },
  };
}

function isNetField(key: string, value: unknown): boolean {
  return (key === 'net' && label(value, 1024)) || (key === 'netCode' && netCode(value));
}

export function isTrackDetails(value: unknown): value is PcbTrackDetails {
  return (
    isRecord(value) &&
    Object.entries(value).every(
      ([key, entry]) =>
        isNetField(key, entry) ||
        (key === 'layer' && label(entry, 64)) ||
        (key === 'width' && dimension(entry)) ||
        (['start', 'mid', 'end'].includes(key) && wirePosition(entry)),
    )
  );
}

export function isViaDetails(value: unknown): value is PcbViaDetails {
  return (
    isRecord(value) &&
    Object.entries(value).every(
      ([key, entry]) =>
        isNetField(key, entry) ||
        (key === 'type' && viaType(entry)) ||
        (key === 'layers' && layerNames(entry)) ||
        (key === 'position' && wirePosition(entry)) ||
        (['diameter', 'drill'].includes(key) && dimension(entry)),
    )
  );
}
