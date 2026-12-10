import type { HostContext } from './host.ts';
import { createHostSelectionService, registerHost } from './host.ts';
import { SelectionStore } from './store.ts';

export type {
  EntityRef,
  PcbFootprintItem,
  PcbPadItem,
  PcbSelectionItem,
  PcbSelectionRef,
  PcbTrackItem,
  PcbViaItem,
  PreviewSelectionBinding,
  PreviewSelectionReader,
  PreviewSelectionService,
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
    ecadPreviewSelection: import('./selection.ts').PreviewSelectionService;
    ecadPreviewSelectionBinding: import('./selection.ts').PreviewSelectionBinding;
  }
}

export function apply(ctx: HostContext): void {
  const store = new SelectionStore(() => ctx.logger?.warn('ECAD selection subscriber failed'));
  ctx.provide('ecadPreviewSelection', createHostSelectionService(ctx, store));
  ctx.effect(() => registerHost(ctx, store));
  ctx.on('session/disposed', (session) => store.release(session.id), { global: true });
}
