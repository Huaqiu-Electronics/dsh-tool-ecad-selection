import type { CSSProperties, ReactElement } from 'react';
import { useState } from 'react';

import type { PcbFootprintItem } from '../selection.ts';
import { isRecord } from '../selection.ts';

const divider = '1px solid var(--dsw-alias-border-l2, GrayText)';
const secondary = 'var(--dsw-alias-label-secondary, inherit)';
const cell: CSSProperties = {
  padding: '5px 6px',
  borderBlockEnd: divider,
  textAlign: 'start',
  verticalAlign: 'top',
};

const builtInProperties = new Set(['reference', 'value', 'footprint']);

function nonBlank(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim() !== '') {
    return value.trim();
  }
}

function measure(value: unknown, unit: string): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `${value}${unit}`;
  }
}

function dimension(size: unknown): string | undefined {
  if (isRecord(size) && typeof size.x === 'number' && typeof size.y === 'number') {
    return `${size.x} × ${size.y} mm`;
  }
}

export function FootprintDetails({ item }: { item: PcbFootprintItem }): ReactElement {
  const [expanded, setExpanded] = useState(false);
  return (
    <details
      style={{ borderBlockEnd: divider }}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary style={{ padding: '8px 0', cursor: 'pointer', overflowWrap: 'anywhere' }}>
        <strong>{nonBlank(item.reference) ?? 'No reference'}</strong>
        {nonBlank(item.value) ? (
          <span style={{ marginInlineStart: 8, color: secondary }}>{item.value}</span>
        ) : null}
      </summary>
      {expanded ? <FootprintData data={item.data} /> : null}
    </details>
  );
}

function FootprintData({ data }: { data: PcbFootprintItem['data'] }): ReactElement {
  const { at, layer, pads, properties, properties_kicad_8: modernProperties, models } = data;
  const position = isRecord(at) && isRecord(at.position) ? at.position : undefined;
  const x = measure(position?.x, ' mm');
  const y = measure(position?.y, ' mm');
  const fields: [string, string | undefined][] = [
    ['Footprint', nonBlank(data.library_link)],
    ['Layer', nonBlank(layer)],
    ['Position', x && y ? `X ${x} / Y ${y}` : undefined],
    ['Rotation', isRecord(at) ? measure(at.rotation, '°') : undefined],
    ['Schematic sheet', nonBlank(data.sheetname) ?? nonBlank(data.sheetfile)],
    ['Description', nonBlank(data.descr)],
    [
      '3D models',
      Array.isArray(models)
        ? models
            .flatMap((model: unknown) => {
              const filename = isRecord(model) ? nonBlank(model.filename) : undefined;
              return filename ? [filename] : [];
            })
            .join(', ')
        : undefined,
    ],
  ];
  const extra = new Map<string, string>();
  if (isRecord(properties)) {
    for (const [name, value] of Object.entries(properties)) {
      const label = nonBlank(name);
      const display = nonBlank(value);
      if (label && display) {
        extra.set(label, display);
      }
    }
  }
  if (Array.isArray(modernProperties)) {
    for (const property of modernProperties.filter(isRecord)) {
      const name = nonBlank(property.name);
      const value = nonBlank(property.value);
      if (name && value) {
        extra.set(name, value);
      }
    }
  }
  const rows = fields.flatMap(([name, value]) =>
    value ? [{ key: `field:${name}`, name, value }] : [],
  );
  for (const [name, value] of extra) {
    if (!builtInProperties.has(name.toLowerCase())) {
      rows.push({ key: `property:${name}`, name, value });
    }
  }
  const padRows = Array.isArray(pads) ? pads.filter(isRecord) : [];
  const padKeyCounts = new Map<string, number>();
  return (
    <div style={{ paddingBlockEnd: 10, overflowWrap: 'anywhere' }}>
      {rows.length > 0 ? (
        <dl style={{ margin: '0 0 8px' }}>
          {rows.map(({ key, name, value }) => (
            <div
              key={key}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 6em) minmax(0, 1fr)',
                gap: 8,
                paddingBlock: 3,
              }}
            >
              <dt style={{ color: secondary }}>{name}</dt>
              <dd style={{ margin: 0, fontVariantNumeric: 'tabular-nums' }}>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {padRows.length > 0 ? (
        <table
          style={{
            width: '100%',
            tableLayout: 'fixed',
            borderCollapse: 'collapse',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <caption style={{ paddingBlock: '6px 4px', fontWeight: 600, textAlign: 'start' }}>
            Pads ({padRows.length})
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ ...cell, width: '20%' }}>
                Number
              </th>
              <th scope="col" style={{ ...cell, width: '43%' }}>
                Net
              </th>
              <th scope="col" style={cell}>
                Size
              </th>
            </tr>
          </thead>
          <tbody>
            {padRows.map((pad) => {
              const number = nonBlank(pad.number);
              const pin = nonBlank(pad.pinfunction);
              const net = isRecord(pad.net) ? nonBlank(pad.net.name) : undefined;
              const size = dimension(pad.size);
              const identity =
                nonBlank(pad.uuid) ?? nonBlank(pad.tstamp) ?? [number, pin, net, size].join('|');
              const occurrence = (padKeyCounts.get(identity) ?? 0) + 1;
              padKeyCounts.set(identity, occurrence);
              return (
                <tr key={`${identity}:${occurrence}`}>
                  <th scope="row" style={cell}>
                    {number ?? 'Unnumbered'}
                    {pin ? (
                      <div style={{ color: secondary, fontWeight: 'normal' }}>{pin}</div>
                    ) : null}
                  </th>
                  <td style={cell}>{net ?? 'Unassigned'}</td>
                  <td style={cell}>{size ?? '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      {rows.length === 0 && padRows.length === 0 ? (
        <div style={{ color: secondary }}>No footprint details available.</div>
      ) : null}
    </div>
  );
}
