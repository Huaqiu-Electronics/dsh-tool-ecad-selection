import type { HostContext } from './host.ts';
import { registerHost } from './host.ts';
import type { SelectionQuery, SelectionSummary, ToolSelection } from './protocol.ts';
import { SelectionBridge } from './store.ts';
import { readSelectionTool } from './tools/read-selection.ts';

export type {
  SelectionQuery,
  SelectionSummary,
  ToolSelection,
  ToolSelectionItem,
  ToolSelectionSource,
} from './protocol.ts';

export type HostSelectionService = Readonly<{
  getCurrent: (query?: SelectionQuery, signal?: AbortSignal) => Promise<ToolSelection>;
  subscribeCurrent: (listener: (summary: SelectionSummary | undefined) => void) => () => void;
}>;

export const name = 'ecad-selection';
export const inject = ['webServer', 'tools'];

export function apply(ctx: HostContext): void {
  const bridge = new SelectionBridge(() => ctx.logger?.warn('ECAD selection subscriber failed'));
  const service: HostSelectionService = {
    getCurrent: (query = {}, signal) => bridge.getCurrent(query, signal),
    subscribeCurrent: (listener) => bridge.subscribeCurrent(listener),
  };
  ctx.provide('ecadPreviewSelection', service);
  ctx.effect(() => () => bridge.dispose());
  registerHost(ctx, bridge);
  ctx.effect(() => ctx.tools.register(readSelectionTool(service.getCurrent)));
}
