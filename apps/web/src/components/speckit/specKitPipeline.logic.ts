import type { ProjectEntry } from "@t3tools/contracts/project";

export type SpecKitStageId =
  | "constitution"
  | "specify"
  | "plan"
  | "tasks"
  | "implement"
  | "converge";

export type SpecKitStageStatus = "done" | "in_progress" | "next" | "pending";

export interface SpecKitStageDefinition {
  readonly id: SpecKitStageId;
  readonly command: string;
  readonly artifactFile: string | null;
  readonly isProjectScoped: boolean;
}

export const SPECKIT_STAGES: ReadonlyArray<SpecKitStageDefinition> = [
  {
    id: "constitution",
    command: "/speckit-constitution",
    artifactFile: ".specify/memory/constitution.md",
    isProjectScoped: true,
  },
  {
    id: "specify",
    command: "/speckit-specify",
    artifactFile: "spec.md",
    isProjectScoped: false,
  },
  {
    id: "plan",
    command: "/speckit-plan",
    artifactFile: "plan.md",
    isProjectScoped: false,
  },
  {
    id: "tasks",
    command: "/speckit-tasks",
    artifactFile: "tasks.md",
    isProjectScoped: false,
  },
  {
    id: "implement",
    command: "/speckit-implement",
    artifactFile: "tasks.md",
    isProjectScoped: false,
  },
  {
    id: "converge",
    command: "/speckit-converge",
    artifactFile: null,
    isProjectScoped: false,
  },
] as const;

export interface SpecKitQuickCommand {
  readonly id: string;
  readonly command: string;
  readonly group: "gate" | "extension";
}

export const SPECKIT_QUICK_COMMANDS: ReadonlyArray<SpecKitQuickCommand> = [
  { id: "clarify", command: "/speckit-clarify", group: "gate" },
  { id: "analyze", command: "/speckit-analyze", group: "gate" },
  { id: "checklist", command: "/speckit-checklist", group: "gate" },
  { id: "bug-assess", command: "/speckit-bug-assess", group: "extension" },
  { id: "assess-intake", command: "/speckit-assess-intake", group: "extension" },
] as const;

export interface SpecKitTaskItem {
  readonly lineNumber: number;
  readonly text: string;
  readonly checked: boolean;
}

export interface SpecKitTaskSummary {
  readonly total: number;
  readonly completed: number;
  readonly items: ReadonlyArray<SpecKitTaskItem>;
}

export interface SpecKitFeatureFolder {
  readonly name: string;
  readonly path: string;
}

export interface SpecKitStageState {
  readonly definition: SpecKitStageDefinition;
  readonly status: SpecKitStageStatus;
  readonly artifactPath: string | null;
  readonly artifactExists: boolean;
}

export interface SpecKitPipelineSnapshot {
  readonly initialized: boolean;
  readonly hasConstitution: boolean;
  readonly features: ReadonlyArray<SpecKitFeatureFolder>;
  readonly activeFeature: SpecKitFeatureFolder | null;
  readonly stages: ReadonlyArray<SpecKitStageState>;
  readonly taskSummary: SpecKitTaskSummary;
  readonly hasBugsDir: boolean;
  readonly hasAssessmentsDir: boolean;
}

const CHECKBOX_LINE_RE = /^\s*[-*+]\s+\[([ xX])\]\s+(.+?)\s*$/;
const FEATURE_PREFIX_RE = /^(\d+)-(.+)$/;

export interface ParsedSpecKitFeatureName {
  readonly number: string | null;
  readonly slug: string;
}

export function parseSpecKitFeatureName(name: string): ParsedSpecKitFeatureName {
  const match = FEATURE_PREFIX_RE.exec(name);
  if (!match) {
    return { number: null, slug: name };
  }
  return {
    number: match[1] ?? null,
    slug: match[2] ?? name,
  };
}

export function filterSpecKitFeatures(
  features: ReadonlyArray<SpecKitFeatureFolder>,
  query: string,
): ReadonlyArray<SpecKitFeatureFolder> {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return features;
  return features.filter((feature) => {
    const haystack = `${feature.name} ${feature.name.replaceAll("-", " ")}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

export function hasDirectoryEntry(
  entries: ReadonlyArray<Pick<ProjectEntry, "path" | "kind">>,
  name: string,
): boolean {
  const normalized = name.replace(/^\/+|\/+$/g, "");
  return entries.some(
    (entry) =>
      entry.kind === "directory" &&
      (entry.path === normalized || entry.path.endsWith(`/${normalized}`)),
  );
}

export function hasFileEntry(
  entries: ReadonlyArray<Pick<ProjectEntry, "path" | "kind">>,
  name: string,
): boolean {
  const normalized = name.replace(/^\/+|\/+$/g, "");
  return entries.some(
    (entry) =>
      entry.kind === "file" && (entry.path === normalized || entry.path.endsWith(`/${normalized}`)),
  );
}

export function extractSpecKitFeatures(
  specsEntries: ReadonlyArray<Pick<ProjectEntry, "path" | "kind">>,
): ReadonlyArray<SpecKitFeatureFolder> {
  const folders: SpecKitFeatureFolder[] = [];
  for (const entry of specsEntries) {
    if (entry.kind !== "directory") continue;
    const trimmed = entry.path.replace(/\/+$/, "");
    const slashIndex = trimmed.lastIndexOf("/");
    const name = slashIndex >= 0 ? trimmed.slice(slashIndex + 1) : trimmed;
    if (!name || name.startsWith(".")) continue;
    folders.push({ name, path: trimmed });
  }
  return folders.toSorted((left, right) => {
    const leftMatch = FEATURE_PREFIX_RE.exec(left.name);
    const rightMatch = FEATURE_PREFIX_RE.exec(right.name);
    if (leftMatch && rightMatch) {
      const diff = Number(rightMatch[1]) - Number(leftMatch[1]);
      if (diff !== 0) return diff;
    }
    return right.name.localeCompare(left.name);
  });
}

export function parseSpecKitTasks(markdown: string | null | undefined): SpecKitTaskSummary {
  if (!markdown) {
    return { total: 0, completed: 0, items: [] };
  }
  const items: SpecKitTaskItem[] = [];
  let completed = 0;
  const lines = markdown.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const match = CHECKBOX_LINE_RE.exec(lines[index] ?? "");
    if (!match) continue;
    const checked = match[1]?.toLowerCase() === "x";
    const text = match[2] ?? "";
    if (checked) completed += 1;
    items.push({ lineNumber: index + 1, text, checked });
  }
  return { total: items.length, completed, items };
}

export function buildSpecKitPipelineSnapshot(input: {
  readonly rootEntries: ReadonlyArray<Pick<ProjectEntry, "path" | "kind">>;
  readonly specifyEntries: ReadonlyArray<Pick<ProjectEntry, "path" | "kind">>;
  readonly memoryEntries: ReadonlyArray<Pick<ProjectEntry, "path" | "kind">>;
  readonly specsEntries: ReadonlyArray<Pick<ProjectEntry, "path" | "kind">>;
  readonly activeFeaturePath: string | null;
  readonly activeFeatureEntries: ReadonlyArray<Pick<ProjectEntry, "path" | "kind">>;
  readonly tasksMarkdown: string | null;
}): SpecKitPipelineSnapshot {
  const initialized = hasDirectoryEntry(input.rootEntries, ".specify");
  const hasConstitution = hasFileEntry(input.memoryEntries, "constitution.md");
  const hasBugsDir = hasDirectoryEntry(input.specifyEntries, "bugs");
  const hasAssessmentsDir = hasDirectoryEntry(input.specifyEntries, "assessments");
  const features = extractSpecKitFeatures(input.specsEntries);
  const activeFeature =
    (input.activeFeaturePath
      ? features.find((feature) => feature.path === input.activeFeaturePath)
      : undefined) ??
    features[0] ??
    null;

  const hasSpec = activeFeature !== null && hasFileEntry(input.activeFeatureEntries, "spec.md");
  const hasPlan = activeFeature !== null && hasFileEntry(input.activeFeatureEntries, "plan.md");
  const hasTasks = activeFeature !== null && hasFileEntry(input.activeFeatureEntries, "tasks.md");
  const taskSummary = parseSpecKitTasks(hasTasks ? input.tasksMarkdown : null);

  const implementDone =
    hasTasks && taskSummary.total > 0 && taskSummary.completed === taskSummary.total;
  const implementInProgress =
    hasTasks && taskSummary.completed > 0 && taskSummary.completed < taskSummary.total;

  const rawCompletion: Record<SpecKitStageId, "done" | "in_progress" | "open"> = {
    constitution: hasConstitution ? "done" : "open",
    specify: hasSpec ? "done" : "open",
    plan: hasPlan ? "done" : "open",
    tasks: hasTasks ? "done" : "open",
    implement: implementDone ? "done" : implementInProgress ? "in_progress" : "open",
    converge: "open",
  };

  let assignedNext = false;
  const stages: SpecKitStageState[] = SPECKIT_STAGES.map((definition) => {
    const artifactPath =
      definition.artifactFile === null
        ? null
        : definition.isProjectScoped
          ? definition.artifactFile
          : activeFeature !== null
            ? `${activeFeature.path}/${definition.artifactFile}`
            : null;
    const artifactExists =
      definition.id === "constitution"
        ? hasConstitution
        : definition.id === "specify"
          ? hasSpec
          : definition.id === "plan"
            ? hasPlan
            : definition.id === "tasks" || definition.id === "implement"
              ? hasTasks
              : false;

    const raw = rawCompletion[definition.id];
    let status: SpecKitStageStatus;
    if (raw === "done") {
      status = "done";
    } else if (raw === "in_progress") {
      status = "in_progress";
      assignedNext = true;
    } else if (!assignedNext) {
      status = "next";
      assignedNext = true;
    } else {
      status = "pending";
    }

    return {
      definition,
      status,
      artifactPath,
      artifactExists,
    };
  });

  return {
    initialized,
    hasConstitution,
    features,
    activeFeature,
    stages,
    taskSummary,
    hasBugsDir,
    hasAssessmentsDir,
  };
}

export function buildSpecKitStagePrompt(
  stageId: SpecKitStageId,
  activeFeature: SpecKitFeatureFolder | null,
): string {
  const stage = SPECKIT_STAGES.find((entry) => entry.id === stageId);
  if (!stage) return "";
  if (activeFeature && !stage.isProjectScoped && stageId !== "specify") {
    return `${stage.command} ${activeFeature.path}`;
  }
  return `${stage.command} `;
}
