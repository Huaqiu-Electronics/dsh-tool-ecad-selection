import type {
  EntityRef,
  PreviewSelectionReader,
  SelectedItem,
  SelectionOperation,
  SelectionSnapshot,
  ViewerSelectionController,
  ViewerSelectionRegistration,
} from '../selection.ts';
import { isRecord, selectionKey, viewerSelectionEvent } from '../selection.ts';
import { mountPcbSelectionFilter } from './pcb/selection-filter.ts';

interface MountedViewer {
  controller?: ViewerSelectionController;
  readonly registration: ViewerSelectionRegistration;
  readonly tab: HTMLElement | null;
}

function isViewerRegistration(value: unknown): value is ViewerSelectionRegistration {
  return (
    isRecord(value) &&
    typeof value.instanceId === 'object' &&
    value.instanceId !== null &&
    isRecord(value.source) &&
    (value.source.kind === 'pcb' || value.source.kind === 'schematic') &&
    (value.source.sheetPath === undefined || typeof value.source.sheetPath === 'string') &&
    (value.source.filePath === undefined || typeof value.source.filePath === 'string') &&
    value.canvas instanceof HTMLCanvasElement &&
    value.signal instanceof AbortSignal &&
    typeof value.connect === 'function'
  );
}

function getEditorTab(canvas: HTMLCanvasElement): HTMLElement | null {
  const host = canvas.closest('[data-dockkit-content]')?.parentElement;
  return host?.hasAttribute('data-dockkit-host') ? host : null;
}

export class ViewerSelectionManager implements PreviewSelectionReader {
  private readonly lifetime = new AbortController();
  private readonly listeners = new Set<(snapshot: SelectionSnapshot | undefined) => void>();
  private readonly viewers = new Map<MountedViewer, () => void>();
  private active: MountedViewer | undefined;
  private current: SelectionSnapshot | undefined;

  constructor(private readonly document: Document) {
    document.addEventListener(viewerSelectionEvent, this.register, {
      signal: this.lifetime.signal,
    });
  }

  getCurrent = (): SelectionSnapshot | undefined => {
    return this.current;
  };

  subscribeCurrent = (
    listener: (snapshot: SelectionSnapshot | undefined) => void,
  ): (() => void) => {
    this.listeners.add(listener);
    listener(this.current);
    return () => {
      this.listeners.delete(listener);
    };
  };

  remove = (snapshot: SelectionSnapshot, item: EntityRef): void => {
    if (this.current === snapshot && this.active !== undefined) {
      this.commit(this.active, { mode: 'remove', items: [item] });
    }
  };

  dispose(): void {
    this.lifetime.abort();
    this.clear();
    for (const terminate of this.viewers.values()) {
      terminate();
    }
    this.viewers.clear();
    this.listeners.clear();
  }

  private register = (event: Event): void => {
    if (!(event instanceof CustomEvent) || !isViewerRegistration(event.detail)) {
      return;
    }
    const registration = event.detail;
    if (registration.signal.aborted || registration.canvas.ownerDocument !== this.document) {
      return;
    }
    const viewer: MountedViewer = { registration, tab: getEditorTab(registration.canvas) };

    registration.connect({
      onMount: (controller) => {
        if (this.lifetime.signal.aborted || registration.signal.aborted || viewer.controller) {
          return;
        }
        viewer.controller = controller;
        this.track(viewer);
      },
      onDragStart: () => {
        this.activate(viewer, true);
      },
      onCommit: (operation) => {
        this.commit(viewer, operation);
      },
    });
  };

  private track(viewer: MountedViewer): void {
    const observer = new MutationObserver((records) => {
      if (
        this.active === viewer &&
        (viewer.tab?.hidden || records.some((record) => record.oldValue !== null))
      ) {
        this.clear();
      }
    });
    if (viewer.tab) {
      observer.observe(viewer.tab, {
        attributes: true,
        attributeFilter: ['hidden'],
        attributeOldValue: true,
      });
    }
    const observerLifetime = new AbortController();
    viewer.registration.signal.addEventListener(
      'abort',
      () => {
        if (this.active === viewer) {
          this.clear();
        }
        this.viewers.get(viewer)?.();
        this.viewers.delete(viewer);
      },
      { once: true, signal: observerLifetime.signal },
    );
    const disposeFilter = this.mountFilter(viewer);
    this.viewers.set(viewer, () => {
      disposeFilter?.();
      observer.disconnect();
      observerLifetime.abort();
    });
  }

  private mountFilter(viewer: MountedViewer): (() => void) | undefined {
    const { controller, registration } = viewer;
    if (
      registration.source.kind !== 'pcb' ||
      typeof controller?.setClickSelectionKinds !== 'function' ||
      typeof controller.setBoxSelectionKinds !== 'function'
    ) {
      return undefined;
    }

    return mountPcbSelectionFilter(registration.canvas, (kinds) => {
      const enabled = [...kinds];
      controller.setClickSelectionKinds?.(enabled);
      controller.setBoxSelectionKinds?.(enabled);
      if (this.active === viewer && this.current) {
        const allowed = new Set<string>(enabled);
        const removed = this.current.items.filter((item) => !allowed.has(item.kind));
        if (removed.length > 0) {
          this.commit(viewer, { mode: 'remove', items: removed });
        }
      }
    });
  }

  private activate(viewer: MountedViewer, clearImmediately: boolean): boolean {
    if (!this.viewers.has(viewer) || viewer.registration.signal.aborted || viewer.tab?.hidden) {
      return false;
    }
    if (this.active !== viewer) {
      this.active?.controller?.applySelection([]);
      this.active = viewer;
      if (clearImmediately && this.current !== undefined) {
        this.publish(undefined);
      }
    }
    return true;
  }

  private commit(viewer: MountedViewer, operation: SelectionOperation): void {
    const previous =
      this.active === viewer && operation.mode !== 'replace' ? (this.current?.items ?? []) : [];
    if (!this.activate(viewer, false)) {
      return;
    }
    const selected = new Map(previous.map((item) => [selectionKey(item), item]));
    if (operation.mode === 'remove') {
      for (const item of operation.items) {
        selected.delete(selectionKey(item));
      }
    } else {
      for (const item of operation.items) {
        selected.set(selectionKey(item), item);
      }
    }
    const items: readonly SelectedItem[] = Array.from(selected.values());
    viewer.controller?.applySelection(items);
    this.publish(items.length > 0 ? { source: viewer.registration.source, items } : undefined);
  }

  private clear(): void {
    this.active?.controller?.applySelection([]);
    this.active = undefined;
    if (this.current !== undefined) {
      this.publish(undefined);
    }
  }

  private publish(snapshot: SelectionSnapshot | undefined): void {
    this.current = snapshot;
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
