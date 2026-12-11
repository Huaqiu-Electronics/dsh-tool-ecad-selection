import type { ReactElement } from 'react';

import type { SchematicSymbolDetails } from '../../protocol.ts';

export function SchematicDetails({
  data,
  showPins,
}: {
  data: SchematicSymbolDetails | undefined;
  showPins: boolean;
}): ReactElement | null {
  if (data === undefined) {
    return null;
  }
  const fields = [
    { label: '器件值', value: data.value },
    { label: '符号库', value: data.libraryId },
    { label: '封装', value: data.footprint },
  ].filter(({ value }) => value);

  return (
    <div style={{ marginBlock: '4px 12px', fontSize: '0.9em' }}>
      {fields.length > 0 ? (
        <dl
          style={{
            display: 'grid',
            gridTemplateColumns: 'max-content minmax(0, 1fr)',
            gap: '2px 12px',
            marginBlock: '4px',
          }}
        >
          {fields.map(({ label, value }) => (
            <div key={label} style={{ display: 'contents' }}>
              <dt style={{ color: 'var(--dsw-alias-label-secondary, inherit)' }}>{label}</dt>
              <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {data.pins.length > 0 ? (
        <details open={showPins} style={{ marginBlockStart: 4 }}>
          <summary style={{ cursor: 'pointer' }}>引脚（{data.pins.length}）</summary>
          <table
            style={{
              inlineSize: '100%',
              tableLayout: 'fixed',
              marginBlockStart: 4,
              textAlign: 'start',
            }}
          >
            <thead>
              <tr>
                <th scope="col" style={{ inlineSize: '22%', textAlign: 'start' }}>
                  编号
                </th>
                <th scope="col" style={{ textAlign: 'start' }}>
                  名称
                </th>
                <th scope="col" style={{ textAlign: 'start' }}>
                  电气类型
                </th>
              </tr>
            </thead>
            <tbody style={{ overflowWrap: 'anywhere' }}>
              {data.pins.map((pin) => (
                <tr key={pin.number}>
                  <td>{pin.number}</td>
                  <td>{pin.name || '—'}</td>
                  <td>{pin.electricalType || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ) : null}
    </div>
  );
}
