import type { CSSProperties, ReactElement } from 'react';
import { useState } from 'react';

import type { PcbFootprintData, PcbPadData } from '../../renderer/selection-types.ts';

const divider = '1px solid var(--dsw-alias-border-l2, GrayText)';
const secondary = 'var(--dsw-alias-label-secondary, inherit)';
const cell: CSSProperties = {
  padding: '5px 6px',
  borderBlockEnd: divider,
  textAlign: 'start',
  verticalAlign: 'top',
};

const builtInProperties = new Set(['reference', 'value', 'footprint']);

function nonBlank(value: string | undefined): string | undefined {
  return value?.trim() || undefined;
}

function measure(value: number | undefined, unit: string): string | undefined {
  if (value !== undefined) {
    return `${value}${unit}`;
  }
}

function dimension(size: PcbPadData['size'] | undefined): string | undefined {
  if (size !== undefined) {
    return `${size.x} × ${size.y} mm`;
  }
}

export function FootprintDetails({
  data,
  value,
}: {
  data: PcbFootprintData | undefined;
  value: string | undefined;
}): ReactElement | null {
  const [expanded, setExpanded] = useState(false);
  if (data === undefined) {
    return null;
  }

  return (
    <details
      style={{ borderBlockEnd: divider, marginBlock: '4px 12px' }}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary style={{ cursor: 'pointer' }}>封装详情</summary>
      {expanded ? <FootprintFields data={data} value={value} /> : null}
    </details>
  );
}

function FootprintFields({
  data,
  value,
}: {
  data: PcbFootprintData;
  value: string | undefined;
}): ReactElement {
  const { at, layer, pads, properties, properties_kicad_8: modernProperties, models } = data;
  const position = at?.position;
  const x = measure(position?.x, ' mm');
  const y = measure(position?.y, ' mm');
  const fields: [string, string | undefined][] = [
    ['Value', nonBlank(value)],
    ['Footprint', nonBlank(data.library_link)],
    ['Layer', nonBlank(layer)],
    ['Position', x && y ? `X ${x} / Y ${y}` : undefined],
    ['Rotation', measure(at?.rotation, '°')],
    ['Schematic sheet', nonBlank(data.sheetname) ?? nonBlank(data.sheetfile)],
    ['Description', nonBlank(data.descr)],
    [
      '3D models',
      models
        ?.map((model) => nonBlank(model.filename))
        .filter(Boolean)
        .join(', '),
    ],
  ];
  const extra = new Map<string, string>();
  for (const [name, value] of Object.entries(properties ?? {})) {
    const label = nonBlank(name);
    const display = nonBlank(value);
    if (label && display) {
      extra.set(label, display);
    }
  }
  for (const property of modernProperties ?? []) {
    const name = nonBlank(property.name);
    const value = nonBlank(property.value);
    if (name && value) {
      extra.set(name, value);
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
  const padRows = pads ?? [];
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
              const net = nonBlank(typeof pad.net === 'object' ? pad.net.name : pad.net);
              const size = dimension(pad.size);
              const identity = nonBlank(pad.tstamp) ?? [number, pin, net, size].join('|');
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
