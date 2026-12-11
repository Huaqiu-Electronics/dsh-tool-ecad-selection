import type { SelectionMessage } from '../protocol.ts';
import {
  parseReadSelectionRequest,
  selectionBootstrapKey,
  selectionPath,
  selectionTokenHeader,
} from '../protocol.ts';
import type { PreviewSelectionReader } from '../selection.ts';
import { readSelection } from './read-preview-selection.ts';

type OutgoingMessage<Message extends SelectionMessage = SelectionMessage> =
  Message extends SelectionMessage ? Omit<Message, 'clientId'> : never;

function retryDelay(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 600);
  });
}

class SelectionHostConnection {
  private readonly lifetime = new AbortController();
  private readonly clientId: string;
  private readonly headers: Record<string, string>;
  private readonly unsubscribe: () => void;
  private sequence = 0;

  constructor(
    private readonly reader: PreviewSelectionReader,
    private readonly browser: Window,
    token: string,
  ) {
    this.clientId = browser.crypto.randomUUID();
    this.headers = {
      'content-type': 'application/json',
      [selectionTokenHeader]: token,
    };
    this.unsubscribe = reader.subscribeCurrent(this.announce);
    browser.addEventListener('pagehide', this.dispose, { once: true });
    this.receive().catch((error: unknown) => {
      console.warn('ECAD selection polling stopped unexpectedly', error);
    });
  }

  dispose = (): void => {
    if (this.lifetime.signal.aborted) {
      return;
    }
    this.unsubscribe();
    this.browser.removeEventListener('pagehide', this.dispose);
    this.lifetime.abort();
    this.send({ action: 'close' }, true).catch((error: unknown) => {
      console.info('ECAD selection close notification failed', error);
    });
  };

  private send(message: OutgoingMessage, keepalive = false): Promise<Response> {
    return this.browser.fetch(selectionPath, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify({ ...message, clientId: this.clientId }),
      credentials: 'same-origin',
      ...(keepalive ? { keepalive } : { signal: this.lifetime.signal }),
    });
  }

  private announce = (snapshot: ReturnType<PreviewSelectionReader['getCurrent']>): void => {
    const summary = {
      sequence: ++this.sequence,
      ...(snapshot === undefined ? {} : { source: snapshot.source }),
      count: snapshot?.items.length ?? 0,
    };
    this.send({ action: 'changed', summary }).catch((error: unknown) => {
      if (!this.lifetime.signal.aborted) {
        console.warn('ECAD selection change notification failed', error);
      }
    });
  };

  private async receive(): Promise<void> {
    while (!this.lifetime.signal.aborted) {
      try {
        const response = await this.send({ action: 'poll' });
        if (response.status === 401 || response.status === 403) {
          this.dispose();
          return;
        }
        if (response.status === 204) {
          continue;
        }
        if (!response.ok) {
          await retryDelay();
          continue;
        }
        const input: unknown = await response.json();
        const request = parseReadSelectionRequest(input);
        if (request === undefined) {
          continue;
        }

        const result = readSelection(this.reader, request.query);
        await this.send({ action: 'result', requestId: request.requestId, result });
      } catch {
        await retryDelay();
      }
    }
  }
}

export function connectSelectionHost(reader: PreviewSelectionReader, browser: Window): () => void {
  const token: unknown = Reflect.get(browser, selectionBootstrapKey);
  if (typeof token !== 'string' || token.length === 0) {
    return () => {};
  }
  return new SelectionHostConnection(reader, browser, token).dispose;
}
