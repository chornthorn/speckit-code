import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type {
  SpecKitExtensionName,
  SpecKitIntegration,
  SpecKitRunInput,
  SpecKitStatusResult,
} from "@t3tools/contracts/speckit";
import * as Cause from "effect/Cause";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { msg, T, useGT, useMessages, Var } from "gt-react";
import {
  ArrowRightCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Circle,
  CircleDot,
  Compass,
  Download,
  FileText,
  FolderGit2,
  Play,
  RefreshCw,
  Terminal,
} from "lucide-react";
import { useState } from "react";
import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import {
  useProjectEntriesQuery,
  useProjectFileQuery,
} from "~/components/files/projectFilesQueryState";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "~/components/ui/combobox";
import { ScrollArea } from "~/components/ui/scroll-area";
import { Spinner } from "~/components/ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import type { FileTabMode } from "~/rightPanelStore";
import { projectEnvironment, specKitStatusQuery } from "~/state/projects";
import { useAtomCommand } from "~/state/use-atom-command";
import {
  buildSpecKitPipelineSnapshot,
  buildSpecKitStagePrompt,
  filterSpecKitFeatures,
  hasDirectoryEntry,
  parseSpecKitFeatureName,
  SPECKIT_QUICK_COMMANDS,
  type SpecKitFeatureFolder,
  type SpecKitStageId,
  type SpecKitStageState,
  type SpecKitStageStatus,
} from "./specKitPipeline.logic";

const EMPTY_SPECKIT_STATUS_ATOM = Atom.make(AsyncResult.initial<SpecKitStatusResult, never>(false));

const SPECKIT_INTEGRATIONS: ReadonlyArray<SpecKitIntegration> = [
  "claude",
  "copilot",
  "codex",
  "cursor",
  "gemini",
  "opencode",
  "grok",
  "antigravity",
];

const STAGE_COPY: Record<
  SpecKitStageId,
  {
    readonly title: string;
    readonly subtitle: string;
  }
> = {
  constitution: {
    title: msg("Constitution"),
    subtitle: msg("Project principles, quality rules, and architectural guardrails"),
  },
  specify: {
    title: msg("Specify"),
    subtitle: msg("Define user behavior, requirements, and acceptance criteria"),
  },
  plan: {
    title: msg("Plan"),
    subtitle: msg("Design technical architecture, stack choices, and data models"),
  },
  tasks: {
    title: msg("Tasks"),
    subtitle: msg("Break the plan into an ordered, dependency-aware checklist"),
  },
  implement: {
    title: msg("Implement"),
    subtitle: msg("Execute tasks against the specification and plan"),
  },
  converge: {
    title: msg("Converge"),
    subtitle: msg("Verify alignment between the built code and the specification"),
  },
};

const QUICK_COMMAND_LABELS: Record<string, string> = {
  clarify: msg("Clarify"),
  analyze: msg("Analyze"),
  checklist: msg("Checklist"),
  "bug-assess": msg("Assess bug"),
  "assess-intake": msg("Assess idea"),
};

function StageStatusIcon({ status }: { readonly status: SpecKitStageStatus }) {
  switch (status) {
    case "done":
      return <CheckCircle2 className="size-4 shrink-0 text-success-foreground" />;
    case "in_progress":
      return <CircleDot className="size-4 shrink-0 text-info-foreground" />;
    case "next":
      return <ArrowRightCircle className="size-4 shrink-0 text-warning-foreground" />;
    case "pending":
      return <Circle className="size-4 shrink-0 text-muted-foreground" />;
  }
}

function StageStatusBadge({ status }: { readonly status: SpecKitStageStatus }) {
  switch (status) {
    case "done":
      return (
        <Badge size="sm" variant="success">
          <T>Done</T>
        </Badge>
      );
    case "in_progress":
      return (
        <Badge size="sm" variant="info">
          <T>In progress</T>
        </Badge>
      );
    case "next":
      return (
        <Badge size="sm" variant="warning">
          <T>Next</T>
        </Badge>
      );
    case "pending":
      return (
        <Badge size="sm" variant="secondary">
          <T>Pending</T>
        </Badge>
      );
  }
}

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

function SpecFeatureSelector({
  features,
  activeFeature,
  onSelect,
}: {
  readonly features: ReadonlyArray<SpecKitFeatureFolder>;
  readonly activeFeature: SpecKitFeatureFolder | null;
  readonly onSelect: (featurePath: string) => void;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const filteredFeatures = filterSpecKitFeatures(features, query);
  const activeIndex = activeFeature
    ? features.findIndex((feature) => feature.path === activeFeature.path)
    : -1;
  const parsedActive = activeFeature ? parseSpecKitFeatureName(activeFeature.name) : null;
  const hasNewer = activeIndex > 0;
  const hasOlder = activeIndex >= 0 && activeIndex < features.length - 1;

  return (
    <div className="flex items-center gap-1.5">
      <div className="min-w-0 flex-1">
        <Combobox
          items={features}
          filteredItems={filteredFeatures}
          autoHighlight
          itemToStringLabel={(feature) => feature.name}
          isItemEqualToValue={(left, right) => left.path === right.path}
          value={activeFeature}
          onOpenChange={(open) => {
            if (!open) setQuery("");
          }}
          onValueChange={(feature) => {
            if (feature && feature.path !== activeFeature?.path) {
              onSelect(feature.path);
            }
          }}
        >
          <ComboboxTrigger
            render={<Button variant="outline" size="sm" />}
            aria-label={gt`Select active spec`}
            className="w-full justify-between"
          >
            <span className="flex min-w-0 flex-1 items-center gap-2 text-left">
              {parsedActive?.number ? (
                <Badge size="sm" variant="secondary">
                  <span className="font-mono tabular-nums">{parsedActive.number}</span>
                </Badge>
              ) : null}
              <span dir="ltr" className="truncate font-mono text-xs text-foreground">
                {parsedActive?.slug ?? ""}
              </span>
            </span>
            <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
          </ComboboxTrigger>
          <ComboboxPopup align="start" className="w-(--anchor-width) min-w-64 overflow-hidden">
            <ComboboxSearchInput
              dir="ltr"
              placeholder={gt`Search specs...`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <ComboboxEmpty>
              <T>No matching specs.</T>
            </ComboboxEmpty>
            <ComboboxList scrollAreaClassName="max-h-64">
              {(feature: SpecKitFeatureFolder) => {
                const parsed = parseSpecKitFeatureName(feature.name);
                const isSelected = activeFeature?.path === feature.path;
                return (
                  <ComboboxItem key={feature.path} value={feature} hideIndicator>
                    {parsed.number ? (
                      <span className="w-8 shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
                        {parsed.number}
                      </span>
                    ) : null}
                    <span dir="ltr" className="min-w-0 flex-1 truncate font-mono text-xs">
                      {parsed.slug}
                    </span>
                    {isSelected ? (
                      <Check className="ml-auto size-3.5 shrink-0 text-foreground" />
                    ) : null}
                  </ComboboxItem>
                );
              }}
            </ComboboxList>
          </ComboboxPopup>
        </Combobox>
      </div>
      {features.length > 1 ? (
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            size="icon-xs"
            variant="ghost"
            disabled={!hasNewer}
            aria-label={gt`Newer spec`}
            onClick={() => {
              const target = features[activeIndex - 1];
              if (target) onSelect(target.path);
            }}
          >
            <ChevronLeft className="size-3.5" />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            disabled={!hasOlder}
            aria-label={gt`Older spec`}
            onClick={() => {
              const target = features[activeIndex + 1];
              if (target) onSelect(target.path);
            }}
          >
            <ChevronRight className="size-3.5" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

interface CliRunFeedback {
  readonly ok: boolean;
  readonly command: string;
  readonly output: string;
}

export interface SpecKitPipelinePanelProps {
  readonly environmentId: EnvironmentId;
  readonly projectName: string | null;
  readonly workspaceRoot: string | undefined;
  readonly workspaceRevision: string | null;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly onOpenFile: (relativePath: string, tabMode?: FileTabMode) => void;
}

export default function SpecKitPipelinePanel(props: SpecKitPipelinePanelProps) {
  const { environmentId, projectName, workspaceRoot, workspaceRevision, composerDraftTarget } =
    props;
  const gt = useGT();
  const messages = useMessages();
  const [selectedFeaturePath, setSelectedFeaturePath] = useState<string | null>(null);
  const [selectedStageId, setSelectedStageId] = useState<SpecKitStageId | null>(null);
  const [selectedIntegration, setSelectedIntegration] = useState<SpecKitIntegration>("claude");
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [cliFeedback, setCliFeedback] = useState<CliRunFeedback | null>(null);

  const cwd = workspaceRoot ?? "";
  const hasWorkspace = cwd.length > 0;

  const statusAtom = hasWorkspace
    ? specKitStatusQuery({ environmentId, input: { cwd } })
    : EMPTY_SPECKIT_STATUS_ATOM;
  const statusResult = useAtomValue(statusAtom);
  const refreshStatus = useAtomRefresh(statusAtom);
  const cliStatus = AsyncResult.getOrElse(statusResult, () => null);

  const runSpecKitCli = useAtomCommand(projectEnvironment.specKitRun, {
    reportFailure: false,
  });
  const canRunSpecKit = useAtomValue(projectEnvironment.specKitRun.permissionAtom(environmentId));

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
    activeFeaturePath: selectedFeaturePath,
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

  const defaultSelectedStage =
    snapshot.stages.find((stage) => stage.status === "in_progress" || stage.status === "next") ??
    snapshot.stages[0];
  const activeStage: SpecKitStageState | undefined =
    (selectedStageId
      ? snapshot.stages.find((stage) => stage.definition.id === selectedStageId)
      : undefined) ?? defaultSelectedStage;

  const previewArtifactPath =
    activeStage?.artifactExists && activeStage.artifactPath ? activeStage.artifactPath : null;
  const artifactFileQuery = useProjectFileQuery(
    environmentId,
    cwd,
    previewArtifactPath,
    previewArtifactPath !== null,
  );

  const insertCommand = (prompt: string) => {
    useComposerDraftStore.getState().setPrompt(composerDraftTarget, prompt);
  };

  const refreshAll = () => {
    refreshStatus();
    rootQuery.refresh();
    if (hasSpecifyDir) specifyQuery.refresh();
    if (hasMemoryDir) memoryQuery.refresh();
    if (hasSpecsDir) specsQuery.refresh();
    if (activeFeaturePath) featureQuery.refresh();
    if (tasksPath) tasksFileQuery.refresh();
    if (previewArtifactPath) artifactFileQuery.refresh();
  };

  const executeCliAction = async (label: string, input: SpecKitRunInput) => {
    if (!hasWorkspace || !canRunSpecKit || runningAction !== null) return;
    setRunningAction(label);
    setCliFeedback(null);
    const result = await runSpecKitCli({ environmentId, input });
    setRunningAction(null);
    if (result._tag === "Success") {
      const value = result.value;
      const combined = [value.stdout.trim(), value.stderr.trim()].filter(Boolean).join("\n");
      setCliFeedback({
        ok: value.ok,
        command: value.command,
        output:
          combined || (value.ok ? gt`Completed successfully.` : gt`Command exited with error.`),
      });
      refreshAll();
    } else {
      const message =
        thrownErrorMessage(Cause.squash(result.cause), messages) ?? gt`Failed to run Specify CLI.`;
      setCliFeedback({
        ok: false,
        command:
          input.action === "init"
            ? `specify init . --integration ${input.integration}`
            : `specify extension add ${input.extension}`,
        output: message,
      });
    }
  };

  const runExtensionInstall = (extension: SpecKitExtensionName) => {
    void executeCliAction(`ext:${extension}`, {
      cwd,
      action: "extension-add",
      extension,
    });
  };

  if (!hasWorkspace) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground text-sm">
        <Compass className="size-6 opacity-60" />
        <p>
          <T>Open a project thread to use the Spec Kit pipeline.</T>
        </p>
      </div>
    );
  }

  const cliReady = cliStatus ? cliStatus.specifyAvailable || cliStatus.uvxAvailable : false;
  const completedStages = snapshot.stages.filter((stage) => stage.status === "done").length;
  const taskProgressPercent =
    snapshot.taskSummary.total > 0
      ? Math.round((snapshot.taskSummary.completed / snapshot.taskSummary.total) * 100)
      : 0;
  const previewContent =
    artifactFileQuery.data && artifactFileQuery.data.exists !== false
      ? artifactFileQuery.data.contents
      : null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex items-center justify-between gap-2 border-b border-border/75 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Compass className="size-4 shrink-0 text-foreground" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate font-medium text-foreground text-xs">
                <T>Spec Kit Pipeline</T>
              </span>
              {snapshot.initialized ? (
                <Badge size="sm" variant="success">
                  <T>Initialized</T>
                </Badge>
              ) : (
                <Badge size="sm" variant="outline">
                  <T>Not initialized</T>
                </Badge>
              )}
              {cliStatus ? (
                cliStatus.specifyAvailable ? (
                  <Badge size="sm" variant="secondary">
                    {cliStatus.specifyVersion ?? "specify"}
                  </Badge>
                ) : cliStatus.uvxAvailable ? (
                  <Badge size="sm" variant="secondary">
                    <T>uvx ready</T>
                  </Badge>
                ) : (
                  <Badge size="sm" variant="warning">
                    <T>CLI missing</T>
                  </Badge>
                )
              ) : null}
            </div>
            {projectName ? (
              <p className="truncate text-2xs text-muted-foreground">{projectName}</p>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={gt`Refresh Spec Kit workspace`}
            onClick={refreshAll}
          >
            <RefreshCw className="size-3.5" />
          </Button>
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-3 p-3">
          {cliFeedback ? (
            <div className="flex flex-col gap-2 rounded-2xl border border-border/75 bg-card p-3.5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Badge size="sm" variant={cliFeedback.ok ? "success" : "error"}>
                    {cliFeedback.ok ? <T>Success</T> : <T>Failed</T>}
                  </Badge>
                  <span className="truncate font-mono text-2xs text-muted-foreground">
                    {cliFeedback.command}
                  </span>
                </div>
                <Button size="xs" variant="ghost" onClick={() => setCliFeedback(null)}>
                  <T>Dismiss</T>
                </Button>
              </div>
              <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-lg border border-border/75 bg-muted/40 p-2 font-mono text-2xs text-foreground">
                {cliFeedback.output.slice(0, 1200)}
              </pre>
            </div>
          ) : null}

          {!snapshot.initialized ? (
            <div className="flex flex-col gap-3 rounded-2xl border border-border/75 bg-card p-3.5 shadow-xs">
              <div className="flex flex-col gap-1">
                <span className="font-medium text-foreground text-xs">
                  <T>Initialize Spec Kit in this repository</T>
                </span>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  <T>
                    No <code>.specify/</code> folder was detected yet. Pick an agent integration and
                    initialize Spec Kit directly, or ask the agent to set it up.
                  </T>
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SPECKIT_INTEGRATIONS.map((integration) => (
                  <Button
                    key={integration}
                    size="xs"
                    variant={selectedIntegration === integration ? "secondary" : "outline"}
                    onClick={() => setSelectedIntegration(integration)}
                  >
                    <span className="font-mono">{integration}</span>
                  </Button>
                ))}
              </div>
              <pre className="overflow-x-auto rounded-lg border border-border/75 bg-muted/40 px-2.5 py-2 font-mono text-2xs text-foreground">
                {`specify init . --integration ${selectedIntegration}`}
              </pre>
              <div className="flex flex-wrap items-center gap-2">
                {canRunSpecKit ? (
                  <Button
                    size="xs"
                    variant="default"
                    disabled={runningAction !== null || !cliReady}
                    onClick={() =>
                      void executeCliAction("init", {
                        cwd,
                        action: "init",
                        integration: selectedIntegration,
                      })
                    }
                  >
                    {runningAction === "init" ? (
                      <Spinner className="size-3" />
                    ) : (
                      <Terminal className="size-3" />
                    )}
                    <T>Run specify init</T>
                  </Button>
                ) : null}
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    insertCommand(
                      `Initialize GitHub Spec Kit in this repository using \`specify init . --integration ${selectedIntegration}\` and then create a project constitution.`,
                    )
                  }
                >
                  <Play className="size-3" />
                  <T>Ask agent to initialize</T>
                </Button>
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-2.5 rounded-2xl border border-border/75 bg-card p-3.5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <FolderGit2 className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="font-medium text-foreground text-xs">
                  <T>Active spec</T>
                </span>
                {snapshot.features.length > 0 ? (
                  <Badge size="sm" variant="secondary">
                    <span className="tabular-nums">{snapshot.features.length}</span>
                  </Badge>
                ) : null}
              </div>
              <span className="text-2xs text-muted-foreground tabular-nums">
                <T>
                  <Var>{completedStages}</Var>/<Var>{snapshot.stages.length}</Var> stages
                </T>
              </span>
            </div>

            {snapshot.features.length > 0 ? (
              <SpecFeatureSelector
                features={snapshot.features}
                activeFeature={snapshot.activeFeature}
                onSelect={setSelectedFeaturePath}
              />
            ) : (
              <p className="text-muted-foreground text-xs">
                <T>
                  No feature folders under <code>specs/</code> yet. Run{" "}
                  <code>/speckit-specify</code> to create your first specification.
                </T>
              </p>
            )}

            <div className="flex items-center gap-1">
              {snapshot.stages.map((stage) => {
                const label = messages(STAGE_COPY[stage.definition.id].title);
                return (
                  <Tooltip key={stage.definition.id}>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          aria-label={label}
                          onClick={() => setSelectedStageId(stage.definition.id)}
                          className={cn(
                            "h-1.5 flex-1 cursor-pointer rounded-full transition-opacity hover:opacity-85",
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

          <div className="flex flex-col gap-1 rounded-2xl border border-border/75 bg-card p-2 shadow-xs">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="font-medium text-2xs text-muted-foreground uppercase tracking-wider">
                <T>SDD Pipeline</T>
              </span>
              {snapshot.taskSummary.total > 0 ? (
                <span className="text-2xs text-muted-foreground tabular-nums">
                  <T>
                    <Var>{snapshot.taskSummary.completed}</Var>/
                    <Var>{snapshot.taskSummary.total}</Var> tasks
                  </T>
                </span>
              ) : null}
            </div>

            <div className="flex flex-col gap-0.5">
              {snapshot.stages.map((stage, index) => {
                const copy = STAGE_COPY[stage.definition.id];
                const isSelected = activeStage?.definition.id === stage.definition.id;
                const isImplement = stage.definition.id === "implement";
                return (
                  <div
                    key={stage.definition.id}
                    className={cn(
                      "flex flex-col gap-2 rounded-xl px-2.5 py-2 transition-colors",
                      isSelected
                        ? "bg-accent/60 ring-1 ring-inset ring-border/75"
                        : "hover:bg-accent/40",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedStageId(stage.definition.id)}
                      className="flex w-full cursor-pointer items-start justify-between gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <div className="mt-0.5">
                          <StageStatusIcon status={stage.status} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-3xs text-muted-foreground">
                              {String(index + 1).padStart(2, "0")}
                            </span>
                            <span className="font-medium text-foreground text-xs">
                              {messages(copy.title)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-2xs text-muted-foreground leading-snug">
                            {messages(copy.subtitle)}
                          </p>
                        </div>
                      </div>
                      <StageStatusBadge status={stage.status} />
                    </button>

                    {isImplement && snapshot.taskSummary.total > 0 ? (
                      <div className="flex flex-col gap-1 pl-6">
                        <div className="flex items-center justify-between text-2xs text-muted-foreground tabular-nums">
                          <span>
                            <T>Task checklist progress</T>
                          </span>
                          <span>
                            <T>
                              <Var>{snapshot.taskSummary.completed}</Var>/
                              <Var>{snapshot.taskSummary.total}</Var> tasks
                            </T>
                          </span>
                        </div>
                        <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-info transition-[width] duration-200"
                            style={{ width: `${taskProgressPercent}%` }}
                          />
                        </div>
                      </div>
                    ) : null}

                    {isSelected ? (
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2 pl-6">
                        <Button
                          size="xs"
                          variant={
                            stage.status === "next" || stage.status === "in_progress"
                              ? "default"
                              : "outline"
                          }
                          onClick={() =>
                            insertCommand(
                              buildSpecKitStagePrompt(stage.definition.id, snapshot.activeFeature),
                            )
                          }
                        >
                          <Play className="size-3" />
                          <span>{stage.definition.command}</span>
                        </Button>

                        {stage.artifactExists && stage.artifactPath ? (
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => props.onOpenFile(stage.artifactPath!)}
                          >
                            <FileText className="size-3" />
                            <T>Open file</T>
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          {activeStage && previewArtifactPath ? (
            <div className="flex flex-col gap-2 rounded-2xl border border-border/75 bg-card p-3.5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate font-mono text-2xs text-foreground">
                    {previewArtifactPath}
                  </span>
                </div>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => props.onOpenFile(previewArtifactPath)}
                >
                  <T>Edit</T>
                </Button>
              </div>

              {activeStage.definition.id === "tasks" ||
              activeStage.definition.id === "implement" ? (
                snapshot.taskSummary.items.length > 0 ? (
                  <ul className="flex max-h-48 flex-col gap-1.5 overflow-y-auto text-xs">
                    {snapshot.taskSummary.items.slice(0, 20).map((item) => (
                      <li
                        key={item.lineNumber}
                        className="flex items-start gap-1.5 text-foreground"
                      >
                        {item.checked ? (
                          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success-foreground" />
                        ) : (
                          <Circle className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                        )}
                        <span className={cn(item.checked && "text-muted-foreground line-through")}>
                          {item.text}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null
              ) : previewContent ? (
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-border/75 bg-muted/40 p-2.5 font-mono text-2xs text-foreground">
                  {previewContent.slice(0, 1600)}
                  {previewContent.length > 1600 ? "\n…" : ""}
                </pre>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col gap-2.5 rounded-2xl border border-border/75 bg-card p-3.5 shadow-xs">
            <span className="font-medium text-2xs text-muted-foreground uppercase tracking-wider">
              <T>Quality gates & extensions</T>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SPECKIT_QUICK_COMMANDS.map((entry) => {
                const label = QUICK_COMMAND_LABELS[entry.id];
                return (
                  <Button
                    key={entry.id}
                    size="xs"
                    variant="outline"
                    onClick={() => insertCommand(`${entry.command} `)}
                  >
                    <span>{label ? messages(label) : entry.command}</span>
                  </Button>
                );
              })}
            </div>
            {snapshot.initialized &&
            canRunSpecKit &&
            (!snapshot.hasBugsDir || !snapshot.hasAssessmentsDir) ? (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2">
                {!snapshot.hasBugsDir ? (
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={runningAction !== null || !cliReady}
                    onClick={() => runExtensionInstall("bug")}
                  >
                    {runningAction === "ext:bug" ? (
                      <Spinner className="size-3" />
                    ) : (
                      <Download className="size-3" />
                    )}
                    <T>Install bug extension</T>
                  </Button>
                ) : null}
                {!snapshot.hasAssessmentsDir ? (
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={runningAction !== null || !cliReady}
                    onClick={() => runExtensionInstall("assess")}
                  >
                    {runningAction === "ext:assess" ? (
                      <Spinner className="size-3" />
                    ) : (
                      <Download className="size-3" />
                    )}
                    <T>Install assess extension</T>
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}
