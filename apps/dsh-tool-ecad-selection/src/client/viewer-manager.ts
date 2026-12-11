import type {
  PreviewSelectionReader,
  SelectedItem,
  SelectedItemRef,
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
  private readonly viewerCleanups = new Map<MountedViewer, () => void>();
  private activeViewer: MountedViewer | undefined;
  private currentSelection: SelectionSnapshot | undefined;

  constructor(private readonly document: Document) {
    document.addEventListener(viewerSelectionEvent, this.onViewerRegistration, {
      signal: this.lifetime.signal,
    });
  }

  getCurrent = (): SelectionSnapshot | undefined => {
    return this.currentSelection;
  };

  subscribeCurrent = (
    listener: (snapshot: SelectionSnapshot | undefined) => void,
  ): (() => void) => {
    this.listeners.add(listener);
    listener(this.currentSelection);
    return () => {
      this.listeners.delete(listener);
    };
  };

  remove = (snapshot: SelectionSnapshot, item: SelectedItemRef): void => {
    if (this.currentSelection === snapshot && this.activeViewer !== undefined) {
      this.commit(this.activeViewer, { mode: 'remove', items: [item] });
    }
  };

  dispose(): void {
    this.lifetime.abort();
    this.clearSelection();
    for (const cleanup of this.viewerCleanups.values()) {
      cleanup();
    }
    this.viewerCleanups.clear();
    this.listeners.clear();
  }

  private onViewerRegistration = (event: Event): void => {
    if (!(event instanceof CustomEvent)) {
      return;
    }
    const registration: unknown = event.detail;
    if (!isViewerRegistration(registration)) {
      return;
    }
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
        this.watchViewerLifetime(viewer);
      },
      onDragStart: () => {
        this.activateViewer(viewer, 'drag-start');
      },
      onCommit: (operation) => {
        this.commit(viewer, operation);
      },
    });
  };

  private watchViewerLifetime(viewer: MountedViewer): void {
    const observer = new MutationObserver((records) => {
      const wasHidden = records.some((record) => record.oldValue !== null);
      if (this.activeViewer === viewer && (viewer.tab?.hidden || wasHidden)) {
        this.clearSelection();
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
        if (this.activeViewer === viewer) {
          this.clearSelection();
        }
        this.viewerCleanups.get(viewer)?.();
        this.viewerCleanups.delete(viewer);
      },
      { once: true, signal: observerLifetime.signal },
    );
    const disposeFilter = this.mountFilter(viewer);
    this.viewerCleanups.set(viewer, () => {
      disposeFilter?.();
      observer.disconnect();
      observerLifetime.abort();
    });
  }

  private mountFilter(viewer: MountedViewer): (() => void) | undefined {
    const { controller, registration } = viewer;
    if (registration.source.kind !== 'pcb' || controller === undefined) {
      return undefined;
    }
    const { setClickSelectionKinds, setBoxSelectionKinds } = controller;
    if (
      typeof setClickSelectionKinds !== 'function' ||
      typeof setBoxSelectionKinds !== 'function'
    ) {
      return undefined;
    }

    return mountPcbSelectionFilter(registration.canvas, (kinds) => {
      const enabledKinds = [...kinds];
      controller.setClickSelectionKinds?.(enabledKinds);
      controller.setBoxSelectionKinds?.(enabledKinds);

      if (this.activeViewer !== viewer || this.currentSelection === undefined) {
        return;
      }
      const allowed: ReadonlySet<string> = kinds;
      const disabledItems = this.currentSelection.items.filter((item) => !allowed.has(item.kind));
      if (disabledItems.length > 0) {
        this.commit(viewer, { mode: 'remove', items: disabledItems });
      }
    });
  }

  private activateViewer(viewer: MountedViewer, reason: 'drag-start' | 'commit'): boolean {
    if (
      !this.viewerCleanups.has(viewer) ||
      viewer.registration.signal.aborted ||
      viewer.tab?.hidden
    ) {
      return false;
    }
    if (this.activeViewer !== viewer) {
      this.activeViewer?.controller?.applySelection([]);
      this.activeViewer = viewer;
      if (reason === 'drag-start' && this.currentSelection !== undefined) {
        this.publish(undefined);
      }
    }
    return true;
  }

  private commit(viewer: MountedViewer, operation: SelectionOperation): void {
    const previous =
      this.activeViewer === viewer && operation.mode !== 'replace'
        ? (this.currentSelection?.items ?? [])
        : [];
    if (!this.activateViewer(viewer, 'commit')) {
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

  private clearSelection(): void {
    this.activeViewer?.controller?.applySelection([]);
    this.activeViewer = undefined;
    if (this.currentSelection !== undefined) {
      this.publish(undefined);
    }
  }

  private publish(snapshot: SelectionSnapshot | undefined): void {
    this.currentSelection = snapshot;
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
