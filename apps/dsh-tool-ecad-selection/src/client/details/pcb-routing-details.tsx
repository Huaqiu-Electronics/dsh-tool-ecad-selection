import type { ReactElement } from 'react';
import { useState } from 'react';

import { readPcbRoutingDetails } from '../../pcb/routing-details.ts';
import type { RoutingSelectedItem } from '../../selection.ts';

const viaTypes = { 'through-hole': '通孔', 'blind': '盲孔或埋孔', 'micro': '微孔' };

function millimetres(value: number | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return String(value) + ' mm';
}

function coordinates(value: { x: number; y: number } | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return 'X ' + String(value.x) + ', Y ' + String(value.y) + ' mm';
}

function network(details: { net?: string; netCode?: number }): string | undefined {
  if (details.net !== undefined) {
    return details.net;
  }
  if (details.netCode === 0) {
    return '无网络';
  }
  if (details.netCode !== undefined) {
    return '网络编号 ' + String(details.netCode);
  }
  return undefined;
}

export function PcbRoutingDetails({
  item,
  compact = false,
}: {
  item: RoutingSelectedItem;
  compact?: boolean;
}): ReactElement {
  const [expanded, setExpanded] = useState(false);
  if (!compact) {
    return <RoutingFields item={item} />;
  }

  return (
    <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary style={{ cursor: 'pointer' }}>
        {item.kind === 'pcb-track' ? '走线详情' : '过孔详情'}
      </summary>
      {expanded ? <RoutingFields item={item} /> : null}
    </details>
  );
}

function RoutingFields({ item }: { item: RoutingSelectedItem }): ReactElement | null {
  const details = readPcbRoutingDetails(item);
  const { kind, data } = details;
  const rows =
    kind === 'pcb-track'
      ? [
          { label: '板层', value: data.layer },
          { label: '线宽', value: millimetres(data.width) },
          { label: '起点', value: coordinates(data.start) },
          { label: '中点', value: coordinates(data.mid) },
          { label: '终点', value: coordinates(data.end) },
        ]
      : [
          { label: '类型', value: data.type === undefined ? undefined : viaTypes[data.type] },
          { label: '板层', value: data.layers?.join('、') },
          { label: '位置', value: coordinates(data.position) },
          { label: '外径', value: millimetres(data.diameter) },
          { label: '孔径', value: millimetres(data.drill) },
        ];
  const fields = [{ label: '网络', value: network(data) }, ...rows].filter(({ value }) => value);
  if (fields.length === 0) {
    return null;
  }

  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'max-content minmax(0, 1fr)',
        gap: '2px 12px',
        marginBlock: '4px 12px',
        fontSize: '0.9em',
      }}
    >
      {fields.map(({ label, value }) => (
        <div key={label} style={{ display: 'contents' }}>
          <dt style={{ color: 'var(--dsw-alias-label-secondary, inherit)' }}>{label}</dt>
          <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
