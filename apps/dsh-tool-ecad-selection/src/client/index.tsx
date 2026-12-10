import type { Context } from '@deepseek-ai/cordis';

import { SelectionDock } from './dock.tsx';
import type { DraftServices } from './draft.ts';
import { appendSelectionDraft } from './draft.ts';
import { SelectionClient } from './selection-client.ts';

type DockSlot = {
  inject: (name: string, register: () => () => void) => () => void;
  register: (
    options: {
      name: string;
      id: string;
      order: number;
      inject: (sessionId: string) => { sessionId: string };
    },
    component: (props: { sessionId: string }) => React.ReactNode,
  ) => () => void;
};
type ClientContext = Context &
  DraftServices & {
    slots?: DockSlot;
    logger?: { warn: (message: string) => void };
  };

export const inject = ['slots', 'sessions', 'conversation'];

export function apply(ctx: ClientContext): void {
  const client = new SelectionClient((error) => {
    ctx.logger?.warn(error instanceof Error ? error.message : 'Could not read the PCB selection');
  });
  ctx.provide('ecadPreviewSelection', client.service);
  ctx.provide('ecadPreviewSelectionBinding', {
    registerPreview: (input) => client.registerPreview(input),
    appendSelectionDraft: (sessionId, prompt, snapshot) =>
      appendSelectionDraft(ctx, sessionId, prompt, snapshot),
  });
  ctx.effect(() => {
    const refresh = client.refreshWhenVisible;
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
      client.dispose();
    };
  });
  const { slots } = ctx;
  if (slots) {
    ctx.effect(() =>
      slots.inject('conversation.input.dock', () =>
        slots.register(
          {
            name: 'conversation.input.dock',
            id: 'ecad-preview-selection',
            order: 6,
            inject: (sessionId) => ({ sessionId }),
          },
          ({ sessionId }) => (
            <SelectionDock
              key={sessionId}
              reader={client.service}
              remove={client.service.remove}
              sessionId={sessionId}
              focusComposer={() => {
                const scope = ctx.sessions?.scope(sessionId);
                if (scope) {
                  ctx.conversation?.input.for(scope).focus?.();
                }
              }}
            />
          ),
        ),
      ),
    );
  }
}
