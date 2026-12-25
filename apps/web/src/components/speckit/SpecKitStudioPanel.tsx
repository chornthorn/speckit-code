import { AuthFilesystemWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { setMarkdownTaskChecked } from "@t3tools/shared/markdownTaskEdits";
import { msg, T, useGT, useMessages, Var } from "gt-react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Compass,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  MessageSquare,
  PanelLeft,
  Play,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { FileMarkdownPreview } from "~/components/files/FileMarkdownPreview";
import { changeFileSaveSession, useFileSaveSession } from "~/components/files/fileSaveSessions";
import {
  getOptimisticProjectFileQueryData,
  setProjectFileQueryData,
  useProjectEntriesQuery,
  useProjectFileQuery,
} from "~/components/files/projectFilesQueryState";
import { useDirectoryEntries } from "~/components/files/useDirectoryEntries";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { PanelTabCloseButton } from "~/components/ui/panel-tab-close-button";
import { ScrollArea } from "~/components/ui/scroll-area";
import { Spinner } from "~/components/ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useEnvironmentScope } from "~/state/session";
import { SpecFeatureSelector } from "./SpecFeatureSelector";
import {
  buildSpecKitExplorerTree,
  buildSpecKitPipelineSnapshot,
  buildSpecKitStagePrompt,
  filterSpecKitTreeNodes,
  hasDirectoryEntry,
  isSpecKitMarkdownPath,
  parseSpecKitTasks,
  resolveDefaultSpecTabs,
  resolveSpecKitCommandForPath,
  resolveSpecKitStageForPath,
  SPECKIT_QUICK_COMMANDS,
  specKitBasename,
  type SpecKitFeatureFolder,
  type SpecKitPipelineSnapshot,
  type SpecKitStageId,
  type SpecKitStageStatus,
  type SpecKitTreeNode,
} from "./specKitPipeline.logic";
import {
  selectSpecKitActiveFeature,
  SPECKIT_CONVERGE_TAB_ID,
  useSpecKitStudioStore,
} from "./specKitStudioStore";

type StudioViewMode = "preview" | "split" | "source";

const STAGE_TITLES: Record<SpecKitStageId, string> = {
  constitution: msg("Constitution"),
  specify: msg("Specify"),
  plan: msg("Plan"),
  tasks: msg("Tasks"),
  implement: msg("Implement"),
  converge: msg("Converge"),
};

const QUICK_GATE_LABELS: Record<string, string> = {
  clarify: msg("Clarify"),
  analyze: msg("Analyze"),
  checklist: msg("Checklist"),
};

function stageSegmentClassName(status: SpecKitStageStatus): string {
  switch (status) {
    case "done":
      return "bg-primary";
    case "in_progress":
      return "bg-info";
    case "next":
      return "bg-warning/70";
    case "pending":
      return "bg-muted";
  }
}

function stageDotClassName(status: SpecKitStageStatus): string {
  switch (status) {
    case "done":
      return "bg-success";
    case "in_progress":
      return "bg-info";
    case "next":
      return "bg-warning";
    case "pending":
      return "bg-muted-foreground/40";
  }
}

function ExplorerTreeBranch({
  nodes,
  depth,
  expandedDirs,
  forceExpand,
  activeTabId,
  openTabs,
  stageStatusById,
  onToggleDir,
  onOpenFile,
}: {
  readonly nodes: ReadonlyArray<SpecKitTreeNode>;
  readonly depth: number;
  readonly expandedDirs: ReadonlySet<string>;
  readonly forceExpand: boolean;
  readonly activeTabId: string | null;
  readonly openTabs: ReadonlyArray<string>;
  readonly stageStatusById: ReadonlyMap<SpecKitStageId, SpecKitStageStatus>;
  readonly onToggleDir: (dirPath: string) => void;
  readonly onOpenFile: (filePath: string) => void;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      {nodes.map((node) => {
        const paddingLeft = 8 + depth * 14;
        if (node.kind === "directory") {
          const expanded = forceExpand || expandedDirs.has(node.path);
          return (
            <div key={node.path}>
              <button
                type="button"
                onClick={() => onToggleDir(node.path)}
                style={{ paddingLeft }}
                className="flex w-full cursor-pointer items-center gap-1.5 rounded-md py-1 pr-2 text-left font-mono text-xs text-foreground transition-colors hover:bg-accent/60"
              >
                {expanded ? (
                  <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="size-3 shrink-0 text-muted-foreground" />
                )}
                {expanded ? (
                  <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" />
                ) : (
                  <Folder className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                <span dir="ltr" className="truncate font-medium">
                  {node.name}
                </span>
              </button>
              {expanded && node.children.length > 0 ? (
                <ExplorerTreeBranch
                  nodes={node.children}
                  depth={depth + 1}
                  expandedDirs={expandedDirs}
                  forceExpand={forceExpand}
                  activeTabId={activeTabId}
                  openTabs={openTabs}
                  stageStatusById={stageStatusById}
                  onToggleDir={onToggleDir}
                  onOpenFile={onOpenFile}
                />
              ) : null}
            </div>
          );
        }

        const isActive = activeTabId === node.path;
        const isOpen = openTabs.includes(node.path);
        const stageStatus = node.stageId ? stageStatusById.get(node.stageId) : undefined;
        const isMarkdown = isSpecKitMarkdownPath(node.path);

        return (
          <button
            key={node.path}
            type="button"
            onClick={() => onOpenFile(node.path)}
            style={{ paddingLeft: paddingLeft + 14 }}
            className={cn(
              "flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-md border py-1 pr-2 text-left font-mono text-xs transition-colors",
              isActive
                ? "border-border/75 bg-card font-medium text-foreground shadow-2xs"
                : "border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground",
            )}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {isMarkdown ? (
                <FileText className="size-3.5 shrink-0 text-muted-foreground" />
              ) : (
                <FileCode2 className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              <span dir="ltr" className={cn("truncate", isOpen && "text-foreground")}>
                {node.name}
              </span>
            </span>
            {stageStatus ? (
              <span
                className={cn("size-1.5 shrink-0 rounded-full", stageDotClassName(stageStatus))}
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function SpecKitDocumentTabView({
  environmentId,
  cwd,
  relativePath,
  threadRef,
  workspaceRevision,
  viewMode,
  onSavingChange,
}: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly relativePath: string;
  readonly threadRef: ScopedThreadRef;
  readonly workspaceRevision: string | null;
  readonly viewMode: StudioViewMode;
  readonly onSavingChange: (saving: boolean) => void;
}) {
  const gt = useGT();
  const canWriteFiles = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const fileQuery = useProjectFileQuery(environmentId, cwd, relativePath, true);
  const saveTarget = { environmentId, cwd, relativePath };
  useFileSaveSession(saveTarget, (_path, pending) => {
    onSavingChange(pending);
  });

  if (fileQuery.isPending && !fileQuery.data) {
    return (
      <div className="flex h-48 items-center justify-center gap-2 text-muted-foreground text-xs">
        <Spinner className="size-4" />
        <T>Loading file...</T>
      </div>
    );
  }

  if (fileQuery.error || !fileQuery.data) {
    return (
      <div className="rounded-xl border border-border/75 bg-card p-6 text-center text-muted-foreground text-xs">
        {fileQuery.error ?? gt`Unable to read this file.`}
      </div>
    );
  }

  const contents = fileQuery.data.contents;
  const readOnly =
    !canWriteFiles || fileQuery.data.truncated === true || fileQuery.data.readOnly === true;
  const isMarkdown = isSpecKitMarkdownPath(relativePath);

  const applyEdit = (nextContents: string) => {
    if (readOnly || nextContents === contents) return;
    setProjectFileQueryData(environmentId, cwd, relativePath, nextContents, contents);
    changeFileSaveSession(saveTarget, nextContents);
  };

  const handleTaskListChange = readOnly
    ? undefined
    : ({ markerOffset, checked }: { readonly markerOffset: number; readonly checked: boolean }) => {
        const currentContents =
          getOptimisticProjectFileQueryData(environmentId, cwd, relativePath)?.contents ?? contents;
        const nextContents = setMarkdownTaskChecked(currentContents, markerOffset, checked);
        if (nextContents === currentContents) return;
        setProjectFileQueryData(environmentId, cwd, relativePath, nextContents, currentContents);
        changeFileSaveSession(saveTarget, nextContents);
      };

  if (!isMarkdown) {
    return (
      <div className="overflow-hidden rounded-xl border border-border/75 bg-card shadow-xs">
        <div className="flex items-center justify-between border-b border-border/75 bg-muted/40 px-3.5 py-2 font-mono text-2xs text-muted-foreground">
          <span dir="ltr" className="truncate">
            {relativePath}
          </span>
        </div>
        <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-foreground">
          {contents}
        </pre>
      </div>
    );
  }

  const isTasksFile = relativePath.endsWith("/tasks.md");
  const taskSummary = isTasksFile ? parseSpecKitTasks(contents) : null;
  const taskPercent =
    taskSummary && taskSummary.total > 0
      ? Math.round((taskSummary.completed / taskSummary.total) * 100)
      : 0;

  const previewSurface = (
    <div className="min-w-0 rounded-xl border border-border/75 bg-card shadow-xs">
      <FileMarkdownPreview
        text={contents}
        cwd={cwd}
        relativePath={relativePath}
        threadRef={threadRef}
        workspaceMutationId={workspaceRevision}
        className="mx-auto max-w-4xl px-5 py-5"
        onTaskListChange={handleTaskListChange}
      />
    </div>
  );

  const sourceSurface = (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/75 bg-card shadow-xs">
      <div className="flex items-center justify-between border-b border-border/75 bg-muted/35 px-3 py-1.5 text-2xs text-muted-foreground">
        <span dir="ltr" className="truncate font-mono">
          {relativePath}
        </span>
        <span>{readOnly ? <T>Read-only</T> : <T>Auto-saves to workspace</T>}</span>
      </div>
      <textarea
        aria-label={gt`Edit Markdown source`}
        dir="ltr"
        readOnly={readOnly}
        value={contents}
        onChange={(event) => applyEdit(event.target.value)}
        className="min-h-[420px] w-full flex-1 resize-y bg-background p-4 font-mono text-xs leading-relaxed text-foreground outline-none"
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      {taskSummary && taskSummary.total > 0 ? (
        <div className="flex flex-col gap-2 rounded-xl border border-border/75 bg-card px-4 py-3 shadow-xs">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-foreground">
              <T>Task checklist progress</T>
            </span>
            <span className="font-mono text-2xs text-muted-foreground tabular-nums">
              <T>
                <Var>{taskSummary.completed}</Var>/<Var>{taskSummary.total}</Var> tasks (
                <Var>{taskPercent}</Var>%)
              </T>
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-200"
              style={{ width: `${taskPercent}%` }}
            />
          </div>
        </div>
      ) : null}

      {viewMode === "preview" ? (
        previewSurface
      ) : viewMode === "source" ? (
        sourceSurface
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {sourceSurface}
          {previewSurface}
        </div>
      )}
    </div>
  );
}

function SpecKitConvergeTabView({
  snapshot,
  onRunConverge,
}: {
  readonly snapshot: SpecKitPipelineSnapshot;
  readonly onRunConverge: () => void;
}) {
  const completedStages = snapshot.stages.filter((stage) => stage.status === "done").length;
  const activeFeature = snapshot.activeFeature;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border/75 bg-card p-4 shadow-xs">
          <div className="text-2xs text-muted-foreground">
            <T>Stages complete</T>
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-foreground tabular-nums">
            {completedStages}/{snapshot.stages.length}
          </div>
        </div>
        <div className="rounded-xl border border-border/75 bg-card p-4 shadow-xs">
          <div className="text-2xs text-muted-foreground">
            <T>Checklist tasks</T>
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-foreground tabular-nums">
            {snapshot.taskSummary.completed}/{snapshot.taskSummary.total}
          </div>
        </div>
        <div className="rounded-xl border border-border/75 bg-card p-4 shadow-xs">
          <div className="text-2xs text-muted-foreground">
            <T>Active spec</T>
          </div>
          <div dir="ltr" className="mt-1 truncate font-mono text-xs font-medium text-foreground">
            {activeFeature ? activeFeature.name : "-"}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border/75 bg-card p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-muted-foreground" />
          <span className="font-medium text-foreground text-sm">
            <T>Verify specification convergence</T>
          </span>
        </div>
        <p className="text-muted-foreground text-xs leading-relaxed">
          <T>
            Run <code>/speckit-converge</code> in the docked agent thread to audit your
            implementation against the specification, technical plan, and task checklist.
          </T>
        </p>
        <div>
          <Button size="sm" variant="default" onClick={onRunConverge}>
            <Play className="size-3.5" />
            <span>
              {activeFeature ? `/speckit-converge ${activeFeature.path}` : "/speckit-converge"}
            </span>
          </Button>
        </div>
      </div>
    </div>
  );
}

export interface SpecKitStudioPanelProps {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly projectName: string | null;
  readonly workspaceRoot: string | undefined;
  readonly workspaceRevision: string | null;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly onExitStudio: () => void;
}

export default function SpecKitStudioPanel(props: SpecKitStudioPanelProps) {
  const {
    environmentId,
    threadRef,
    projectName,
    workspaceRoot,
    workspaceRevision,
    composerDraftTarget,
    onExitStudio,
  } = props;
  const gt = useGT();
  const messages = useMessages();
  const cwd = workspaceRoot ?? "";
  const hasWorkspace = cwd.length > 0;

  const explorerOpen = useSpecKitStudioStore((state) => state.explorerOpen);
  const chatDockOpen = useSpecKitStudioStore((state) => state.chatDockOpen);
  const toggleExplorer = useSpecKitStudioStore((state) => state.toggleExplorer);
  const toggleChatDock = useSpecKitStudioStore((state) => state.toggleChatDock);
  const setChatDockOpen = useSpecKitStudioStore((state) => state.setChatDockOpen);
  const storedFeaturePath = useSpecKitStudioStore((state) =>
    selectSpecKitActiveFeature(state.activeFeatureByThreadKey, threadRef),
  );
  const setActiveFeature = useSpecKitStudioStore((state) => state.setActiveFeature);
  const openTabsBySpecKey = useSpecKitStudioStore((state) => state.openTabsBySpecKey);
  const activeTabBySpecKey = useSpecKitStudioStore((state) => state.activeTabBySpecKey);
  const openSpecTab = useSpecKitStudioStore((state) => state.openSpecTab);
  const closeSpecTab = useSpecKitStudioStore((state) => state.closeSpecTab);
  const setActiveSpecTab = useSpecKitStudioStore((state) => state.setActiveSpecTab);
  const seedSpecTabs = useSpecKitStudioStore((state) => state.seedSpecTabs);

  const [viewMode, setViewMode] = useState<StudioViewMode>("preview");
  const [fileFilter, setFileFilter] = useState("");
  const [expandedDirs, setExpandedDirs] = useState<ReadonlySet<string>>(() => new Set());
  const [savingActiveFile, setSavingActiveFile] = useState(false);

  const {
    entries: explorerEntries,
    load: loadDirectory,
    refresh: refreshExplorer,
  } = useDirectoryEntries(environmentId, cwd);

  const rootQuery = useProjectEntriesQuery(environmentId, cwd, undefined, workspaceRevision);
  const rootEntries = hasWorkspace ? (rootQuery.data?.entries ?? []) : [];
  const hasSpecifyDir = hasDirectoryEntry(rootEntries, ".specify");
  const hasSpecsDir = hasDirectoryEntry(rootEntries, "specs");

  const specifyQuery = useProjectEntriesQuery(
    environmentId,
    cwd,
    hasSpecifyDir ? ".specify" : undefined,
    workspaceRevision,
  );
  const specifyEntries = hasSpecifyDir ? (specifyQuery.data?.entries ?? []) : [];
  const hasMemoryDir = hasDirectoryEntry(specifyEntries, "memory");

  const memoryQuery = useProjectEntriesQuery(
    environmentId,
    cwd,
    hasMemoryDir ? ".specify/memory" : undefined,
    workspaceRevision,
  );
  const memoryEntries = hasMemoryDir ? (memoryQuery.data?.entries ?? []) : [];

  const specsQuery = useProjectEntriesQuery(
    environmentId,
    cwd,
    hasSpecsDir ? "specs" : undefined,
    workspaceRevision,
  );
  const specsEntries = hasSpecsDir ? (specsQuery.data?.entries ?? []) : [];

  const prelimSnapshot = buildSpecKitPipelineSnapshot({
    rootEntries,
    specifyEntries,
    memoryEntries,
    specsEntries,
    activeFeaturePath: storedFeaturePath,
    activeFeatureEntries: [],
    tasksMarkdown: null,
  });

  const activeFeaturePath = prelimSnapshot.activeFeature?.path ?? null;
  const featureQuery = useProjectEntriesQuery(
    environmentId,
    cwd,
    activeFeaturePath ?? undefined,
    workspaceRevision,
  );
  const activeFeatureEntries = activeFeaturePath ? (featureQuery.data?.entries ?? []) : [];

  const tasksPath =
    activeFeaturePath && activeFeatureEntries.some((entry) => entry.path.endsWith("/tasks.md"))
      ? `${activeFeaturePath}/tasks.md`
      : null;
  const tasksFileQuery = useProjectFileQuery(environmentId, cwd, tasksPath, tasksPath !== null);

  const snapshot = buildSpecKitPipelineSnapshot({
    rootEntries,
    specifyEntries,
    memoryEntries,
    specsEntries,
    activeFeaturePath,
    activeFeatureEntries,
    tasksMarkdown:
      tasksFileQuery.data?.exists === false ? null : (tasksFileQuery.data?.contents ?? null),
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads workspace directory listings for the active spec and .specify folders
  useEffect(() => {
    if (!hasWorkspace) return;
    if (hasSpecsDir) void loadDirectory("specs");
    if (activeFeaturePath) void loadDirectory(activeFeaturePath);
    if (hasSpecifyDir) void loadDirectory(".specify");
    if (hasMemoryDir) void loadDirectory(".specify/memory");
  }, [hasWorkspace, hasSpecsDir, activeFeaturePath, hasSpecifyDir, hasMemoryDir, loadDirectory]);

  const specKey = `${environmentId}:${cwd}:${activeFeaturePath ?? "root"}`;
  const defaultTabs = resolveDefaultSpecTabs(
    activeFeatureEntries,
    activeFeaturePath,
    snapshot.hasConstitution,
  );
  const hasStoredTabs = openTabsBySpecKey[specKey] !== undefined;
  const openTabs = hasStoredTabs ? (openTabsBySpecKey[specKey] ?? []) : defaultTabs;
  const activeTabId = hasStoredTabs
    ? (activeTabBySpecKey[specKey] ?? openTabs[0] ?? null)
    : (defaultTabs[0] ?? null);

  const ensureSeededBeforeMutation = () => {
    if (!hasStoredTabs && defaultTabs.length > 0) {
      seedSpecTabs(specKey, defaultTabs);
    }
  };

  const handleOpenTab = (tabId: string) => {
    ensureSeededBeforeMutation();
    openSpecTab(specKey, tabId);
  };

  const handleCloseTab = (tabId: string) => {
    ensureSeededBeforeMutation();
    closeSpecTab(specKey, tabId);
  };

  const handleSelectTab = (tabId: string) => {
    ensureSeededBeforeMutation();
    setActiveSpecTab(specKey, tabId);
  };

  const effectiveExpandedDirs = new Set(expandedDirs);
  if (activeFeaturePath && expandedDirs.size === 0) {
    effectiveExpandedDirs.add(activeFeaturePath);
    if (hasSpecifyDir) effectiveExpandedDirs.add(".specify");
    if (hasMemoryDir) effectiveExpandedDirs.add(".specify/memory");
  }

  const handleToggleDir = (dirPath: string) => {
    const next = new Set(effectiveExpandedDirs);
    if (next.has(dirPath)) {
      next.delete(dirPath);
    } else {
      next.add(dirPath);
      void loadDirectory(dirPath);
    }
    setExpandedDirs(next);
  };

  const rawTree = buildSpecKitExplorerTree({
    entries: explorerEntries,
    activeFeature: snapshot.activeFeature,
    hasSpecifyDir,
  });
  const filteredTree = filterSpecKitTreeNodes(rawTree, fileFilter);

  const stageStatusById = new Map<SpecKitStageId, SpecKitStageStatus>(
    snapshot.stages.map((stage) => [stage.definition.id, stage.status]),
  );
  const completedStages = snapshot.stages.filter((stage) => stage.status === "done").length;
  const nextStage =
    snapshot.stages.find((stage) => stage.status === "in_progress" || stage.status === "next") ??
    snapshot.stages[snapshot.stages.length - 1];

  const insertPromptToComposer = (prompt: string) => {
    if (!chatDockOpen) setChatDockOpen(true);
    useComposerDraftStore.getState().setPrompt(composerDraftTarget, prompt);
  };

  const refreshWorkspace = () => {
    refreshExplorer();
    rootQuery.refresh();
    if (hasSpecifyDir) specifyQuery.refresh();
    if (hasMemoryDir) memoryQuery.refresh();
    if (hasSpecsDir) specsQuery.refresh();
    if (activeFeaturePath) featureQuery.refresh();
    if (tasksPath) tasksFileQuery.refresh();
  };

  const isConvergeTab = activeTabId === SPECKIT_CONVERGE_TAB_ID;
  const activeTabIsMarkdown =
    activeTabId !== null && !isConvergeTab && isSpecKitMarkdownPath(activeTabId);
  const activeTabStageId =
    activeTabId === null
      ? null
      : isConvergeTab
        ? "converge"
        : resolveSpecKitStageForPath(activeTabId, activeFeaturePath);
  const activeTabStageStatus = activeTabStageId ? stageStatusById.get(activeTabStageId) : undefined;
  const activeTabCommand =
    activeTabId === null
      ? null
      : isConvergeTab
        ? buildSpecKitStagePrompt("converge", snapshot.activeFeature)
        : resolveSpecKitCommandForPath(activeTabId, snapshot.activeFeature);

  const gateCommands = SPECKIT_QUICK_COMMANDS.filter((entry) => entry.group === "gate");

  const openStageTab = (stageId: SpecKitStageId, activeFeature: SpecKitFeatureFolder | null) => {
    if (stageId === "converge") {
      handleOpenTab(SPECKIT_CONVERGE_TAB_ID);
      return;
    }
    if (stageId === "constitution") {
      handleOpenTab(".specify/memory/constitution.md");
      return;
    }
    if (!activeFeature) return;
    const file = stageId === "specify" ? "spec.md" : stageId === "plan" ? "plan.md" : "tasks.md";
    handleOpenTab(`${activeFeature.path}/${file}`);
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground">
      {/* Studio Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/75 bg-card px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Button size="xs" variant="outline" onClick={onExitStudio}>
            <ArrowLeft className="size-3.5" />
            <T>Exit Studio</T>
          </Button>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-xs"
                  variant={explorerOpen ? "secondary" : "ghost"}
                  aria-label={gt`Toggle spec file explorer`}
                  onClick={toggleExplorer}
                >
                  <PanelLeft className="size-3.5" />
                </Button>
              }
            />
            <TooltipPopup side="bottom">
              <T>Toggle spec file explorer</T>
            </TooltipPopup>
          </Tooltip>

          <div className="flex min-w-0 items-center gap-1.5 rounded-md border border-border/75 bg-background px-2 py-0.5 text-xs">
            <Compass className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate font-medium text-foreground">
              {projectName ?? <T>Spec Kit Studio</T>}
            </span>
            {workspaceRoot ? (
              <>
                <span className="hidden text-muted-foreground xl:inline">/</span>
                <span
                  dir="ltr"
                  className="hidden max-w-52 truncate font-mono text-2xs text-muted-foreground xl:inline"
                >
                  {workspaceRoot}
                </span>
              </>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={gt`Refresh Spec Kit workspace`}
                  onClick={refreshWorkspace}
                >
                  <RefreshCw className="size-3.5" />
                </Button>
              }
            />
            <TooltipPopup side="bottom">
              <T>Refresh Spec Kit workspace</T>
            </TooltipPopup>
          </Tooltip>

          <Button
            size="xs"
            variant={chatDockOpen ? "secondary" : "outline"}
            onClick={toggleChatDock}
          >
            <MessageSquare className="size-3.5" />
            <T>Agent Chat</T>
          </Button>

          {nextStage ? (
            <Button
              size="xs"
              variant="default"
              onClick={() =>
                insertPromptToComposer(
                  buildSpecKitStagePrompt(nextStage.definition.id, snapshot.activeFeature),
                )
              }
            >
              <Play className="size-3" />
              <span className="font-mono">{nextStage.definition.command}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Studio Body: Left Spec File Explorer + Center Native Tabbed Workspace */}
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {explorerOpen ? (
          <aside className="flex w-64 shrink-0 flex-col border-r border-border/75 bg-sidebar xl:w-72">
            {/* Active Spec Selector + Compact 6-Stage Progress */}
            <div className="flex flex-col gap-2 border-b border-border/75 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="font-medium text-2xs text-muted-foreground uppercase tracking-wider">
                    <T>Active spec</T>
                  </span>
                  {snapshot.features.length > 0 ? (
                    <Badge size="sm" variant="secondary">
                      <span className="tabular-nums">{snapshot.features.length}</span>
                    </Badge>
                  ) : null}
                </div>
                <span className="font-mono text-2xs text-muted-foreground tabular-nums">
                  <T>
                    <Var>{completedStages}</Var>/<Var>{snapshot.stages.length}</Var> stages
                  </T>
                </span>
              </div>

              {snapshot.features.length > 0 ? (
                <SpecFeatureSelector
                  features={snapshot.features}
                  activeFeature={snapshot.activeFeature}
                  onSelect={(featurePath) => setActiveFeature(threadRef, featurePath)}
                />
              ) : (
                <p className="text-muted-foreground text-xs">
                  <T>
                    No feature folders under <code>specs/</code> yet.
                  </T>
                </p>
              )}

              <div className="flex items-center gap-1 pt-0.5">
                {snapshot.stages.map((stage) => {
                  const label = messages(STAGE_TITLES[stage.definition.id]);
                  return (
                    <Tooltip key={stage.definition.id}>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label={label}
                            onClick={() =>
                              openStageTab(stage.definition.id, snapshot.activeFeature)
                            }
                            className={cn(
                              "h-1.5 flex-1 cursor-pointer rounded-full transition-opacity hover:opacity-80",
                              stageSegmentClassName(stage.status),
                            )}
                          />
                        }
                      />
                      <TooltipPopup side="bottom">{label}</TooltipPopup>
                    </Tooltip>
                  );
                })}
              </div>
            </div>

            {/* Explorer Filter */}
            <div className="px-3 pt-2.5 pb-1.5">
              <Input
                size="compact"
                font="mono"
                aria-label={gt`Filter spec files`}
                placeholder={gt`Filter spec files...`}
                value={fileFilter}
                onChange={(event) => setFileFilter(event.target.value)}
              />
            </div>

            {/* Collapsible File Tree */}
            <ScrollArea className="min-h-0 flex-1">
              <div className="px-2 py-1.5">
                {filteredTree.length > 0 ? (
                  <ExplorerTreeBranch
                    nodes={filteredTree}
                    depth={0}
                    expandedDirs={effectiveExpandedDirs}
                    forceExpand={fileFilter.trim().length > 0}
                    activeTabId={activeTabId}
                    openTabs={openTabs}
                    stageStatusById={stageStatusById}
                    onToggleDir={handleToggleDir}
                    onOpenFile={handleOpenTab}
                  />
                ) : (
                  <p className="px-2 py-4 text-center text-muted-foreground text-xs">
                    <T>No matching spec files.</T>
                  </p>
                )}
              </div>
            </ScrollArea>

            {/* Footer Quality Gates + Converge Shortcut */}
            <div className="flex flex-col gap-2 border-t border-border/75 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-2xs text-muted-foreground uppercase tracking-wider">
                  <T>Quality gates</T>
                </span>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => handleOpenTab(SPECKIT_CONVERGE_TAB_ID)}
                >
                  <ShieldCheck className="size-3" />
                  <T>Converge</T>
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {gateCommands.map((entry) => {
                  const label = QUICK_GATE_LABELS[entry.id];
                  return (
                    <Button
                      key={entry.id}
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        insertPromptToComposer(
                          snapshot.activeFeature
                            ? `${entry.command} ${snapshot.activeFeature.path}`
                            : `${entry.command} `,
                        )
                      }
                    >
                      <span>{label ? messages(label) : entry.command}</span>
                    </Button>
                  );
                })}
              </div>
            </div>
          </aside>
        ) : null}

        {/* Center Native T3 Code Tabbed Workspace */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
          {/* Tab Strip */}
          <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border/75 bg-card px-2">
            <ScrollArea radius="none" hideScrollbars scrollFade className="h-full min-w-0 flex-1">
              <div className="flex h-full w-max min-w-full items-center gap-1" role="tablist">
                {openTabs.map((tabId) => {
                  const isActive = tabId === activeTabId;
                  const isConverge = tabId === SPECKIT_CONVERGE_TAB_ID;
                  const label = isConverge
                    ? messages(STAGE_TITLES.converge)
                    : specKitBasename(tabId);
                  const stageId = isConverge
                    ? "converge"
                    : resolveSpecKitStageForPath(tabId, activeFeaturePath);
                  const stageStatus = stageId ? stageStatusById.get(stageId) : undefined;

                  return (
                    <div
                      key={tabId}
                      role="tab"
                      aria-selected={isActive}
                      tabIndex={0}
                      onClick={() => handleSelectTab(tabId)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          handleSelectTab(tabId);
                        }
                      }}
                      className={cn(
                        "group/tab relative isolate flex h-6 max-w-44 shrink-0 cursor-pointer items-center gap-1 rounded-md pr-2 pl-1.5 text-xs leading-none transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
                        isActive
                          ? "bg-accent font-medium text-foreground"
                          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                      )}
                    >
                      <PanelTabCloseButton
                        label={gt`Close ${{ tab: label }}`}
                        onClick={() => handleCloseTab(tabId)}
                      >
                        {stageStatus ? (
                          <span
                            className={cn("size-2 rounded-full", stageDotClassName(stageStatus))}
                          />
                        ) : isConverge ? (
                          <ShieldCheck className="size-3" />
                        ) : (
                          <FileText className="size-3" />
                        )}
                      </PanelTabCloseButton>
                      <span dir="ltr" className="truncate font-mono">
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>

            <div className="flex shrink-0 items-center gap-1.5">
              {activeTabIsMarkdown ? (
                <div className="inline-flex items-center gap-0.5 rounded-md border border-border/75 bg-background p-0.5">
                  <Button
                    size="xs"
                    variant={viewMode === "preview" ? "secondary" : "ghost"}
                    onClick={() => setViewMode("preview")}
                  >
                    <T>Preview</T>
                  </Button>
                  <Button
                    size="xs"
                    variant={viewMode === "split" ? "secondary" : "ghost"}
                    onClick={() => setViewMode("split")}
                  >
                    <T>Split</T>
                  </Button>
                  <Button
                    size="xs"
                    variant={viewMode === "source" ? "secondary" : "ghost"}
                    onClick={() => setViewMode("source")}
                  >
                    <T>Source</T>
                  </Button>
                </div>
              ) : null}

              {activeTabCommand ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => insertPromptToComposer(activeTabCommand)}
                >
                  <Play className="size-3" />
                  <span className="font-mono">{activeTabCommand.split(" ")[0]}</span>
                </Button>
              ) : null}
            </div>
          </div>

          {/* Breadcrumb Bar */}
          {activeTabId ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-background px-4 py-1.5 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                {activeTabStageStatus ? (
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      stageDotClassName(activeTabStageStatus),
                    )}
                  />
                ) : null}
                <span dir="ltr" className="truncate font-mono text-2xs text-muted-foreground">
                  {isConvergeTab ? (snapshot.activeFeature?.path ?? ".specify") : activeTabId}
                </span>
                {savingActiveFile ? (
                  <Badge size="sm" variant="secondary">
                    <T>Saving...</T>
                  </Badge>
                ) : null}
              </div>
              <Button
                size="xs"
                variant="ghost"
                onClick={() =>
                  insertPromptToComposer(
                    isConvergeTab
                      ? buildSpecKitStagePrompt("converge", snapshot.activeFeature)
                      : `Review ${activeTabId}: `,
                  )
                }
              >
                <MessageSquare className="size-3" />
                <T>Ask agent about this file</T>
              </Button>
            </div>
          ) : null}

          {/* Tab Content Canvas */}
          <ScrollArea className="min-h-0 flex-1">
            <div className="mx-auto max-w-5xl p-4 sm:p-5">
              {!activeTabId ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border/75 bg-card p-8 text-center">
                  <Compass className="size-6 text-muted-foreground" />
                  <p className="text-muted-foreground text-xs">
                    <T>Select any spec file from the explorer on the left to open it in a tab.</T>
                  </p>
                </div>
              ) : isConvergeTab ? (
                <SpecKitConvergeTabView
                  snapshot={snapshot}
                  onRunConverge={() =>
                    insertPromptToComposer(
                      buildSpecKitStagePrompt("converge", snapshot.activeFeature),
                    )
                  }
                />
              ) : (
                <SpecKitDocumentTabView
                  key={`${environmentId}:${cwd}:${activeTabId}`}
                  environmentId={environmentId}
                  cwd={cwd}
                  relativePath={activeTabId}
                  threadRef={threadRef}
                  workspaceRevision={workspaceRevision}
                  viewMode={viewMode}
                  onSavingChange={setSavingActiveFile}
                />
              )}
            </div>
          </ScrollArea>
        </section>
      </div>
    </div>
  );
}
