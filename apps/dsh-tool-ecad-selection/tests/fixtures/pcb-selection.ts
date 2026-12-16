import type { boardProto } from '@huaqiu/kicad-sexpr-parser';

import type {
  PcbFootprintItem,
  PcbTrackData,
  PcbViaItem,
} from '../../src/renderer/selection-types.ts';

export function padData(
  number: string,
  netName: string,
  size: boardProto.I_Pad['size'] = { x: 0.7, y: 0.7 },
): boardProto.I_Pad {
  return {
    number,
    type: 'smd',
    shape: 'rect',
    locked: false,
    at: { position: { x: 0, y: 0 }, rotation: 0 },
    size,
    rect_delta: { x: 0, y: 0 },
    layers: ['F.Cu', 'F.Paste', 'F.Mask'],
    roundrect_rratio: 0,
    chamfer_ratio: 0,
    pinfunction: '',
    pintype: '',
    solder_mask_margin: 0,
    solder_paste_margin: 0,
    solder_paste_margin_ratio: 0,
    clearance: 0,
    thermal_width: 0,
    thermal_gap: 0,
    thermal_bridge_angle: 0,
    zone_connect: 0,
    net: { number: 1, name: netName },
    primitives: [],
    tstamp: `pad-${number}`,
  };
}

export function footprintItem(
  id: string,
  reference: string,
  value = '',
  overrides: Partial<boardProto.I_Footprint> = {},
): PcbFootprintItem {
  return {
    kind: 'pcb-footprint',
    id,
    reference,
    value,
    data: {
      library_link: '',
      version: 1,
      generator: 'test',
      locked: false,
      placed: true,
      layer: 'F.Cu',
      tedit: '',
      tstamp: `footprint-${id}`,
      at: { position: { x: 0, y: 0 }, rotation: 0 },
      descr: '',
      tags: '',
      sheetname: '',
      sheetfile: '',
      path: '',
      autoplace_cost90: 0,
      autoplace_cost180: 0,
      solder_mask_margin: 0,
      solder_paste_margin: 0,
      solder_paste_ratio: 0,
      clearance: 0,
      zone_connect: 0,
      thermal_width: 0,
      thermal_gap: 0,
      attr: {
        through_hole: false,
        smd: true,
        virtual: false,
        board_only: false,
        exclude_from_pos_files: false,
        exclude_from_bom: false,
        allow_solder_mask_bridges: false,
        allow_missing_courtyard: false,
      },
      properties: {},
      drawings: [],
      fp_texts: [],
      zones: [],
      models: [],
      pads: [],
      properties_kicad_8: [],
      ...overrides,
    },
  };
}

export function lineTrackData(
  data: Pick<boardProto.I_LineSegment, 'end' | 'layer' | 'net' | 'start' | 'width' | 'tstamp'>,
): PcbTrackData {
  return { ...data, locked: false };
}

export function arcTrackData(
  data: Pick<
    boardProto.I_ArcSegment,
    'end' | 'layer' | 'mid' | 'net' | 'start' | 'width' | 'tstamp'
  >,
): PcbTrackData {
  return { ...data, locked: false };
}

export function viaItem(
  id: string,
  data: Pick<boardProto.I_Via, 'at' | 'drill' | 'layers' | 'net' | 'size' | 'tstamp' | 'type'>,
  netName?: string,
): PcbViaItem {
  return {
    kind: 'pcb-via',
    id,
    ...(netName === undefined ? {} : { netName }),
    data: {
      ...data,
      remove_unused_layers: false,
      keep_end_layers: false,
      locked: false,
      free: false,
    },
  };
}
