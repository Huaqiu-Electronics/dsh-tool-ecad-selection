import type { HostContext } from './host.ts';
import { registerHost } from './host.ts';
import { SelectionStore } from './store.ts';

export type {
  EntityRef,
  PcbFootprintItem,
  PreviewSelectionBinding,
  PreviewSelectionReader,
  RegisteredPreview,
  SelectionItem,
  SelectionOperation,
  SelectionScope,
  SelectionSnapshot,
} from './selection.ts';

export const name = 'ecad-selection';
export const inject = ['sessions', 'connection'];

declare module '@deepseek-ai/cordis' {
  interface Context {
    ecadPreviewSelection: import('./selection.ts').PreviewSelectionReader;
    ecadPreviewSelectionBinding: import('./selection.ts').PreviewSelectionBinding;
  }
}

export function apply(ctx: HostContext): void {
  const store = new SelectionStore(() => ctx.logger?.warn('ECAD selection subscriber failed'));
  ctx.provide('ecadPreviewSelection', store.reader);
  ctx.effect(() => registerHost(ctx, store));
  ctx.on('session/disposed', (session) => store.release(session.id), { global: true });
}
