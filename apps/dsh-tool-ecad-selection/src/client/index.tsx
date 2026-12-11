import type { Context } from '@deepseek-ai/cordis';

import { SelectionDock } from './dock.tsx';
import { connectSelectionHost } from './selection-client.ts';
import { ViewerSelectionManager } from './viewer-manager.ts';

type DockSlots = {
  inject: (name: string, register: () => () => void) => () => void;
  register: (
    options: { name: string; id: string; order: number },
    component: () => React.ReactNode,
  ) => () => void;
};

export const inject = ['slots'];

export function apply(ctx: Context & { slots?: DockSlots }): void {
  const manager = new ViewerSelectionManager(document);
  ctx.provide('ecadPreviewSelection', manager);
  ctx.effect(() => {
    const disconnect = connectSelectionHost(manager, window);
    return () => {
      disconnect();
      manager.dispose();
    };
  });

  const { slots } = ctx;
  if (slots !== undefined) {
    ctx.effect(() =>
      slots.inject('conversation.input.dock', () =>
        slots.register(
          { name: 'conversation.input.dock', id: 'ecad-preview-selection', order: 6 },
          () => <SelectionDock reader={manager} remove={manager.remove} />,
        ),
      ),
    );
  }
}
