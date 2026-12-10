import type { SelectionSnapshot } from '../selection.ts';

type SessionDraft = {
  focus?: () => void;
  addAttachments: (ids: readonly string[]) => boolean;
  removeAttachment: (id: string) => boolean;
  insertText?: (text: string, span: { start: number; end: number; draftRev: number }) => boolean;
  state?: {
    getSnapshot: () => {
      draft: string;
      draftRev: number;
      occurrences?: readonly { length: number }[];
    };
  };
};

export type DraftServices = {
  sessions?: { scope: (id: string) => unknown };
  conversation?: {
    input: {
      for: (scope: unknown) => SessionDraft;
    };
    createDrafts: (
      sessionId: string,
      files: readonly File[],
      uploadImages: boolean,
    ) => readonly { id: string }[];
    releaseDraftAttachment: (id: string) => void;
  };
};

export function appendSelectionDraft(
  services: DraftServices,
  sessionId: string,
  prompt: string,
  snapshot: SelectionSnapshot,
): Promise<void> {
  return Promise.resolve().then(() => {
    if (snapshot.scope.sessionId !== sessionId || snapshot.items.length === 0) {
      throw new Error('There is no PCB selection to attach in this session');
    }
    const { sessions, conversation } = services;
    const input = conversation?.input;
    if (
      !sessions ||
      !input ||
      typeof input.for !== 'function' ||
      typeof conversation?.createDrafts !== 'function' ||
      typeof conversation.releaseDraftAttachment !== 'function'
    ) {
      throw new Error('This DSH version does not support attaching the full PCB selection');
    }
    const scope = sessions.scope(sessionId);
    if (!scope) {
      throw new Error('The session is closed or unavailable');
    }
    const draft = input.for(scope);
    if (typeof draft.insertText !== 'function' || !draft.state) {
      throw new Error('This DSH version does not support appending the PCB selection summary');
    }
    const file = new File([JSON.stringify(snapshot)], 'pcb-selection.json', {
      type: 'application/json',
    });
    const [attachment] = conversation.createDrafts(sessionId, [file], false);
    if (!attachment) {
      throw new Error('Could not create the PCB selection attachment');
    }
    try {
      if (!draft.addAttachments([attachment.id])) {
        throw new Error('The draft is busy. Could not attach the PCB selection.');
      }
      const { draft: text, draftRev, occurrences = [] } = draft.state.getSnapshot();
      // The editor counts each existing reference chip as one position.
      const offset = Math.max(
        0,
        text.length - occurrences.reduce((sum, item) => sum + Math.max(0, item.length - 1), 0),
      );
      const addition = offset === 0 ? prompt : `\n\n${prompt}`;
      if (!draft.insertText(addition, { start: offset, end: offset, draftRev })) {
        throw new Error('Could not append the PCB selection summary to the draft');
      }
    } catch (error) {
      draft.removeAttachment(attachment.id);
      conversation.releaseDraftAttachment(attachment.id);
      throw error;
    }
  });
}
