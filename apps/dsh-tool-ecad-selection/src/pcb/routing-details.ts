import { isRecord } from '../selection.ts';

type Position = Readonly<{ x: number; y: number }>;

type NetDetails = Readonly<{ net?: string; netCode?: number }>;

export type PcbTrackDetails = NetDetails &
  Readonly<{
    layer?: string;
    width?: number;
    start?: Position;
    mid?: Position;
    end?: Position;
  }>;

export type PcbViaDetails = NetDetails &
  Readonly<{
    type?: 'through-hole' | 'blind' | 'micro';
    layers?: readonly string[];
    position?: Position;
    diameter?: number;
    drill?: number;
  }>;

export type PcbRoutingDetails =
  | Readonly<{ kind: 'pcb-track'; trackDetails: PcbTrackDetails }>
  | Readonly<{ kind: 'pcb-via'; viaDetails: PcbViaDetails }>;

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

function position(value: unknown): value is Position {
  return isRecord(value) && coordinate(value.x) && coordinate(value.y);
}

function wirePosition(value: unknown): value is Position {
  return position(value) && Object.keys(value).every((key) => key === 'x' || key === 'y');
}

function copyPosition(value: unknown): Position | undefined {
  if (!position(value)) {
    return undefined;
  }
  return { x: value.x, y: value.y };
}

function viaType(value: unknown): value is NonNullable<PcbViaDetails['type']> {
  return value === 'through-hole' || value === 'blind' || value === 'micro';
}

function layerNames(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) && value.length <= 64 && value.every((layer: unknown) => label(layer, 64))
  );
}

export function requestedPcbRoutingKind(include: unknown): PcbRoutingDetails['kind'] | undefined {
  if (include === 'tracks') {
    return 'pcb-track';
  }
  if (include === 'vias') {
    return 'pcb-via';
  }
  return undefined;
}

export function readPcbRoutingDetails(
  kind: string,
  data: unknown,
  netName: unknown,
): PcbRoutingDetails | undefined {
  if ((kind !== 'pcb-track' && kind !== 'pcb-via') || !isRecord(data)) {
    return undefined;
  }

  const sourceNet = data.net;
  const name = label(netName, 1024) ? netName : isRecord(sourceNet) ? sourceNet.name : sourceNet;
  const code = isRecord(sourceNet) ? sourceNet.number : sourceNet;
  const network: NetDetails = {
    ...(label(name, 1024) ? { net: name } : {}),
    ...(netCode(code) ? { netCode: code } : {}),
  };

  if (kind === 'pcb-track') {
    const { layer, width } = data;
    const start = copyPosition(data.start);
    const mid = copyPosition(data.mid);
    const end = copyPosition(data.end);
    return {
      kind,
      trackDetails: {
        ...network,
        ...(label(layer, 64) ? { layer } : {}),
        ...(dimension(width) ? { width } : {}),
        ...(start === undefined ? {} : { start }),
        ...(mid === undefined ? {} : { mid }),
        ...(end === undefined ? {} : { end }),
      },
    };
  }

  const { type, layers, at, size, drill } = data;
  const location = isRecord(at) ? copyPosition(at.position) : undefined;
  const viaKind = type === undefined ? 'through-hole' : type;
  return {
    kind,
    viaDetails: {
      ...network,
      ...(viaType(viaKind) ? { type: viaKind } : {}),
      ...(layerNames(layers) ? { layers } : {}),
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
