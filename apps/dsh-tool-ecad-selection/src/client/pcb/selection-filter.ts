import type { PcbSelectionKind } from '../../selection.ts';
import { pcbSelectionKinds } from '../../selection.ts';

const labels: Record<PcbSelectionKind, string> = {
  'pcb-footprint': '封装',
  'pcb-track': '走线',
  'pcb-via': '过孔',
};

const surface =
  'background:var(--dsw-alias-bg-layer-1,Canvas);border:1px solid var(--dsw-alias-border-l2,GrayText);border-radius:8px';

export function mountPcbSelectionFilter(
  canvas: HTMLCanvasElement,
  update: (kinds: ReadonlySet<PcbSelectionKind>) => void,
): (() => void) | undefined {
  const parent = canvas.parentElement;
  if (!parent) {
    return undefined;
  }

  const doc = canvas.ownerDocument;
  const kinds = new Set<PcbSelectionKind>(['pcb-footprint']);
  const filter = doc.createElement('details');
  filter.dataset.pcbSelectionFilter = '';
  filter.style.cssText =
    'position:absolute;inset-block-end:8px;inset-inline-start:8px;z-index:2;font-size:12px;color:var(--dsw-alias-label-primary,CanvasText)';

  const summary = doc.createElement('summary');
  summary.textContent = '选择过滤器';
  summary.style.cssText = surface + ';padding:4px 8px;cursor:pointer';
  filter.append(summary);

  const options = doc.createElement('fieldset');
  options.setAttribute('aria-label', 'PCB 选择类型');
  options.style.cssText =
    surface +
    ';position:absolute;inset-block-end:calc(100% + 4px);inset-inline-start:0;margin:0;min-inline-size:100%;box-sizing:border-box;padding:4px 8px';
  for (const kind of pcbSelectionKinds) {
    const label = doc.createElement('label');
    label.style.cssText =
      'display:flex;align-items:center;gap:6px;min-block-size:26px;white-space:nowrap;cursor:pointer';
    const option = doc.createElement('input');
    option.type = 'checkbox';
    option.checked = kinds.has(kind);
    option.addEventListener('change', () => {
      if (option.checked) {
        kinds.add(kind);
      } else {
        kinds.delete(kind);
      }
      update(kinds);
    });
    label.append(option, labels[kind]);
    options.append(label);
  }
  filter.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && filter.open) {
      event.stopPropagation();
      filter.open = false;
      summary.focus();
    }
  });
  filter.append(options);
  parent.append(filter);
  update(kinds);
  return () => filter.remove();
}
