import type { ToolDefinition } from '../host.ts';
import type { HostSelectionService } from '../index.ts';
import { parseSelectionQuery } from '../protocol.ts';

const string = { type: 'string' };
const number = { type: 'number' };
const netCode = { type: 'integer' };
const position = {
  type: 'object',
  required: ['x', 'y'],
  additionalProperties: false,
  properties: { x: number, y: number },
};
const trackDetails = {
  type: 'object',
  additionalProperties: false,
  properties: {
    net: string,
    netCode,
    layer: string,
    width: number,
    start: position,
    mid: position,
    end: position,
  },
};
const viaDetails = {
  type: 'object',
  additionalProperties: false,
  properties: {
    net: string,
    netCode,
    type: { type: 'string', enum: ['through-hole', 'blind', 'micro'] },
    layers: { type: 'array', items: string },
    position,
    diameter: number,
    drill: number,
  },
};
const pad = {
  type: 'object',
  required: ['number'],
  additionalProperties: false,
  properties: { number: string, net: string },
};
const symbolDetails = {
  type: 'object',
  additionalProperties: false,
  properties: { value: string, libraryId: string, footprint: string },
};
const pin = {
  type: 'object',
  required: ['number'],
  additionalProperties: false,
  properties: { number: string, name: string, electricalType: string },
};
const item = {
  type: 'object',
  required: ['kind', 'id'],
  additionalProperties: false,
  properties: {
    kind: string,
    id: string,
    reference: string,
    pads: { type: 'array', items: pad },
    trackDetails,
    viaDetails,
    symbolDetails,
    pins: { type: 'array', items: pin },
    nextPinOffset: { type: 'integer' },
  },
};

export function readSelectionTool(getCurrent: HostSelectionService['getCurrent']): ToolDefinition {
  return {
    name: 'ecad_selection_read',
    description:
      'Read the live selection from the active ECAD preview when the user refers to selected objects. Returns the absolute drawing path, object IDs, the schematic sheet path when present, and requested details such as PCB tracks, vias and pads or schematic symbols. It does not read or modify drawing files.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        include: {
          type: 'string',
          enum: ['objects', 'pads', 'tracks', 'vias', 'symbol-details', 'pins'],
          description:
            'Defaults to object IDs and references. Request tracks or vias to return only the corresponding selected objects with net and geometry in millimetres. Request pads for PCB pad numbers and nets, symbol-details for schematic values, library IDs and footprints, or pins for schematic pin details.',
        },
        references: {
          type: 'array',
          items: string,
          description:
            'Restrict the result to selected components with these reference designators.',
        },
        net: { type: 'string', description: 'Restrict pads, tracks, or vias to this net name.' },
        offset: {
          type: 'integer',
          description: 'Zero-based object offset. Use nextOffset to continue.',
        },
        limit: { type: 'integer', description: 'Page size from 1 to 100. Defaults to 40.' },
        pinOffset: {
          type: 'integer',
          minimum: 0,
          description:
            'Zero-based pin offset for include=pins. To continue a symbol, filter by its reference and use its nextPinOffset.',
        },
        pinLimit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Maximum pins per symbol for include=pins. Defaults to 25.',
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        required: ['status'],
        additionalProperties: false,
        properties: {
          status: {
            type: 'string',
            enum: ['ok', 'empty', 'unavailable', 'path_unavailable', 'invalid_query'],
          },
          source: {
            type: 'object',
            required: ['kind'],
            additionalProperties: false,
            properties: {
              kind: { type: 'string', enum: ['pcb', 'schematic', '3d'] },
              filePath: string,
              sheetPath: string,
            },
          },
          items: { type: 'array', items: item },
          nextOffset: { type: 'integer' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    timeoutMs: 5_000,
    async execute(args, exec) {
      const query = parseSelectionQuery(args);
      if (query === undefined) {
        return { status: 'invalid_query' };
      }
      return getCurrent(query, exec.signal);
    },
  };
}
