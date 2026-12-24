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
  readonly panel: HTMLElement | null;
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
    (value.rootFilePath === undefined || typeof value.rootFilePath === 'string') &&
    (value.revealSheet === undefined || typeof value.revealSheet === 'function') &&
    value.canvas instanceof HTMLCanvasElement &&
    value.signal instanceof AbortSignal &&
    typeof value.connect === 'function'
  );
}

function sameFile(a?: string, b?: string): boolean {
  return !!a && a.replaceAll('\\', '/') === b?.replaceAll('\\', '/');
}

function sameDrawing(a: MountedViewer, b: MountedViewer): boolean {
  const left = a.registration;
  const right = b.registration;
  return sameFile(
    left.rootFilePath ?? left.source.filePath,
    right.rootFilePath ?? right.source.filePath,
  );
}

function sameSelectionSource(viewer: MountedViewer, snapshot: SelectionSnapshot): boolean {
  const source = viewer.registration.source;
  const sameFilePath =
    sameFile(source.filePath, snapshot.source.filePath) ||
    (!source.filePath && !snapshot.source.filePath);
  return (
    source.kind === snapshot.source.kind &&
    source.sheetPath === snapshot.source.sheetPath &&
    sameFilePath
  );
}

function removeSelectionItems(
  items: readonly SelectedItem[],
  removedItems: readonly SelectedItemRef[],
): readonly SelectedItem[] {
  const remaining = new Map(items.map((item) => [selectionKey(item), item]));
  for (const item of removedItems) {
    remaining.delete(selectionKey(item));
  }
  return Array.from(remaining.values());
}

function applySelectionOperation(
  previous: readonly SelectedItem[],
  operation: SelectionOperation,
): readonly SelectedItem[] {
  const selected = new Map(previous.map((item) => [selectionKey(item), item]));

  if (operation.mode === 'remove') {
    for (const item of operation.items) {
      selected.delete(selectionKey(item));
    }
    return Array.from(selected.values());
  }

  for (const item of operation.items) {
    selected.set(selectionKey(item), item);
  }
  return Array.from(selected.values());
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

  remove = (snapshot: SelectionSnapshot, items: readonly SelectedItemRef[]): void => {
    if (this.currentSelection !== snapshot) {
      return;
    }

    const nextItems = removeSelectionItems(snapshot.items, items);
    this.applySelectionToViewer(snapshot, nextItems);
    this.publishSelection(snapshot.source, nextItems);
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
    const viewer: MountedViewer = {
      registration,
      tab: getEditorTab(registration.canvas),
      panel: registration.canvas.closest(
        '[data-sidebar-right-session]:not([data-sidebar-right-panel])',
      ),
    };

    registration.connect({
      onMount: (controller) => {
        if (this.lifetime.signal.aborted || registration.signal.aborted || viewer.controller) {
          return;
        }
        viewer.controller = controller;
        this.watchViewerLifetime(viewer);
      },
      // A drag can still be cancelled. Only a committed selection changes the active viewer.
      onCommit: (operation) => {
        this.commit(viewer, operation);
      },
    });
  };

  private watchViewerLifetime(viewer: MountedViewer): void {
    const observer = new MutationObserver((records) => {
      const tabHidden = records.some(
        (record) => record.target === viewer.tab && record.oldValue === null,
      );
      if (this.activeViewer === viewer && tabHidden) {
        this.clearSelection();
        return;
      }
      if (
        viewer.registration.source.kind === this.currentSelection?.source.kind &&
        records.some((record) => record.target === viewer.panel)
      ) {
        // The outgoing panel may hide after the next one has already appeared.
        for (const candidate of this.viewerCleanups.keys()) {
          if (candidate.registration.source.kind === this.currentSelection?.source.kind) {
            this.restoreVisibleDrawing(candidate);
          }
        }
      }
    });
    for (const container of [viewer.tab, viewer.panel]) {
      if (container) {
        observer.observe(container, { attributeFilter: ['hidden'], attributeOldValue: true });
      }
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
    this.restoreVisibleDrawing(viewer);
  }

  private partner(viewer: MountedViewer): MountedViewer | undefined {
    if (!viewer.tab) {
      return undefined;
    }
    for (const candidate of this.viewerCleanups.keys()) {
      if (
        candidate.tab === viewer.tab &&
        candidate.registration.source.kind !== viewer.registration.source.kind
      ) {
        return candidate;
      }
    }
    return undefined;
  }

  private restoreVisibleDrawing(viewer: MountedViewer): void {
    const previous = this.activeViewer;
    const snapshot = this.currentSelection;
    if (
      !snapshot ||
      !previous?.panel?.hidden ||
      !viewer.panel ||
      viewer.panel.hidden ||
      viewer.tab?.hidden
    ) {
      return;
    }

    // The two previews can finish loading in either order.
    const target =
      viewer.registration.source.kind === snapshot.source.kind ? viewer : this.partner(viewer);
    if (!target?.controller) {
      return;
    }
    const previousPartner = this.partner(previous);
    const partner = this.partner(target);
    if (
      previousPartner &&
      !partner &&
      !target.registration.canvas.closest('[data-review="false"]')
    ) {
      return;
    }
    if (
      !sameDrawing(previous, target) ||
      (previousPartner && partner && !sameDrawing(previousPartner, partner))
    ) {
      this.clearSelection();
      return;
    }
    const { source, revealSheet } = target.registration;
    if (snapshot.source.sheetPath !== source.sheetPath) {
      const path = snapshot.source.sheetPath;
      if (!path || !revealSheet?.(path)) {
        this.clearSelection();
      }
      return;
    }
    if (!sameFile(source.filePath, snapshot.source.filePath)) {
      this.clearSelection();
      return;
    }
    if (this.activateViewer(target)) {
      if (target.controller.restoreSelection) {
        target.controller.restoreSelection(snapshot.items);
      } else {
        target.controller.applySelection(snapshot.items);
      }
    }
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

  private activateViewer(viewer: MountedViewer): boolean {
    if (
      !this.viewerCleanups.has(viewer) ||
      viewer.registration.signal.aborted ||
      viewer.tab?.hidden ||
      viewer.panel?.hidden
    ) {
      return false;
    }
    if (this.activeViewer !== viewer) {
      this.activeViewer?.controller?.applySelection([]);
      this.activeViewer = viewer;
    }
    return true;
  }

  private commit(viewer: MountedViewer, operation: SelectionOperation): void {
    const previous =
      this.activeViewer === viewer && operation.mode !== 'replace'
        ? (this.currentSelection?.items ?? [])
        : [];
    if (!this.activateViewer(viewer)) {
      return;
    }
    const items = applySelectionOperation(previous, operation);
    viewer.controller?.applySelection(items);
    this.publishSelection(viewer.registration.source, items);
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

  private applySelectionToViewer(
    snapshot: SelectionSnapshot,
    items: readonly SelectedItem[],
  ): void {
    const viewer = this.activeViewer;
    if (viewer && sameSelectionSource(viewer, snapshot)) {
      viewer.controller?.applySelection(items);
    }
  }

  private publishSelection(
    source: SelectionSnapshot['source'],
    items: readonly SelectedItem[],
  ): void {
    this.publish(items.length > 0 ? { source, items } : undefined);
  }
}
