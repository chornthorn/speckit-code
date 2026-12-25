import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { Suspense } from "react";
import { useGT } from "gt-react";
import type { DraftId } from "~/composerDraftStore";
import { type ThreadWorkspace, useThreadWorkspaceRevision } from "~/hooks/useWorkspaceRevision";
import { lazyPanel } from "~/lib/lazyPanel";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { useSpecKitStudioStore } from "./specKitStudioStore";

const SpecKitStudioPanel = lazyPanel(() => import("./SpecKitStudioPanel"));

function startStudioSplitResize(containerElement: HTMLElement, ownerWindow: Window) {
  const bodyStyle = containerElement.ownerDocument.body.style;
  const previousCursor = bodyStyle.cursor;
  bodyStyle.cursor = "col-resize";

  const onMove = (moveEvent: PointerEvent) => {
    const rect = containerElement.getBoundingClientRect();
    const nextWidth = rect.right - moveEvent.clientX;
    useSpecKitStudioStore.getState().setChatDockWidth(nextWidth);
  };
  const onUp = () => {
    bodyStyle.cursor = previousCursor;
    ownerWindow.removeEventListener("pointermove", onMove);
    ownerWindow.removeEventListener("pointerup", onUp);
    ownerWindow.removeEventListener("pointercancel", onUp);
  };

  ownerWindow.addEventListener("pointermove", onMove);
  ownerWindow.addEventListener("pointerup", onUp);
  ownerWindow.addEventListener("pointercancel", onUp);
}

function SpecKitStudioSplitHandle({
  containerElement,
}: {
  readonly containerElement: HTMLElement | null;
}) {
  const gt = useGT();
  const ownerWindow = useOwnerWindow();

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !containerElement) return;
    event.preventDefault();
    startStudioSplitResize(containerElement, ownerWindow);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={gt`Resize Spec Kit Studio and chat panel`}
      onPointerDown={handlePointerDown}
      className="flex w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-border/40 transition-colors hover:bg-primary/40"
    >
      <div className="h-8 w-0.5 rounded-full bg-muted-foreground/40" />
    </div>
  );
}

export function SpecKitStudioHost({
  containerElement,
  chatDockOpen,
  environmentId,
  threadRef,
  projectName,
  workspaceRoot,
  workspace,
  composerDraftTarget,
}: {
  readonly containerElement: HTMLElement | null;
  readonly chatDockOpen: boolean;
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly projectName: string | null;
  readonly workspaceRoot: string | undefined;
  readonly workspace: ThreadWorkspace;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
}) {
  const workspaceRevision = useThreadWorkspaceRevision(workspace);

  return (
    <>
      {chatDockOpen ? <SpecKitStudioSplitHandle containerElement={containerElement} /> : null}
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <Suspense fallback={null}>
          <SpecKitStudioPanel
            environmentId={environmentId}
            threadRef={threadRef}
            projectName={projectName}
            workspaceRoot={workspaceRoot}
            workspaceRevision={workspaceRevision}
            composerDraftTarget={composerDraftTarget}
            onExitStudio={() => useSpecKitStudioStore.getState().closeStudio(threadRef)}
          />
        </Suspense>
      </div>
    </>
  );
}
