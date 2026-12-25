import { describe, expect, it } from "vite-plus/test";
import {
  buildSpecKitExplorerTree,
  buildSpecKitPipelineSnapshot,
  buildSpecKitStagePrompt,
  extractSpecKitFeatures,
  filterSpecKitFeatures,
  filterSpecKitTreeNodes,
  isSpecKitMarkdownPath,
  parseSpecKitFeatureName,
  parseSpecKitTasks,
  resolveDefaultSpecTabs,
} from "./specKitPipeline.logic";

describe("specKitPipeline.logic", () => {
  it("sorts numbered feature directories newest first", () => {
    const features = extractSpecKitFeatures([
      { path: "specs/001-initial-auth", kind: "directory" },
      { path: "specs/010-billing", kind: "directory" },
      { path: "specs/002-search", kind: "directory" },
      { path: "specs/README.md", kind: "file" },
    ]);

    expect(features.map((feature) => feature.name)).toEqual([
      "010-billing",
      "002-search",
      "001-initial-auth",
    ]);
  });

  it("parses numbered feature folder names and filters by multi-token query", () => {
    expect(parseSpecKitFeatureName("024-erd-code-domain-scope")).toEqual({
      number: "024",
      slug: "erd-code-domain-scope",
    });
    expect(parseSpecKitFeatureName("standalone-spec")).toEqual({
      number: null,
      slug: "standalone-spec",
    });

    const features = [
      { name: "024-erd-code-domain-scope", path: "specs/024-erd-code-domain-scope" },
      { name: "014-nestjs-authentication", path: "specs/014-nestjs-authentication" },
      { name: "011-nestjs-authorization", path: "specs/011-nestjs-authorization" },
    ];
    expect(filterSpecKitFeatures(features, "nestjs auth").map((f) => f.name)).toEqual([
      "014-nestjs-authentication",
      "011-nestjs-authorization",
    ]);
    expect(filterSpecKitFeatures(features, "024 scope").map((f) => f.name)).toEqual([
      "024-erd-code-domain-scope",
    ]);
    expect(filterSpecKitFeatures(features, "   ")).toHaveLength(3);
  });

  it("parses markdown task checkboxes and counts progress", () => {
    const summary = parseSpecKitTasks(`
# Tasks
- [x] Create schema
- [X] Wire server endpoint
- [ ] Build visual stepper
* [ ] Add tests
`);

    expect(summary.total).toBe(4);
    expect(summary.completed).toBe(2);
    expect(summary.items[0]).toEqual({
      lineNumber: 3,
      text: "Create schema",
      checked: true,
    });
    expect(summary.items[2]).toEqual({
      lineNumber: 5,
      text: "Build visual stepper",
      checked: false,
    });
  });

  it("computes stage statuses through implementation and convergence", () => {
    const snapshot = buildSpecKitPipelineSnapshot({
      rootEntries: [
        { path: ".specify", kind: "directory" },
        { path: "specs", kind: "directory" },
      ],
      specifyEntries: [
        { path: ".specify/memory", kind: "directory" },
        { path: ".specify/bugs", kind: "directory" },
      ],
      memoryEntries: [{ path: ".specify/memory/constitution.md", kind: "file" }],
      specsEntries: [{ path: "specs/001-photo-organizer", kind: "directory" }],
      activeFeaturePath: "specs/001-photo-organizer",
      activeFeatureEntries: [
        { path: "specs/001-photo-organizer/spec.md", kind: "file" },
        { path: "specs/001-photo-organizer/plan.md", kind: "file" },
        { path: "specs/001-photo-organizer/tasks.md", kind: "file" },
      ],
      tasksMarkdown: "- [x] Step 1\n- [ ] Step 2",
    });

    expect(snapshot.initialized).toBe(true);
    expect(snapshot.hasBugsDir).toBe(true);
    expect(snapshot.hasAssessmentsDir).toBe(false);
    expect(snapshot.stages.map((stage) => [stage.definition.id, stage.status])).toEqual([
      ["constitution", "done"],
      ["specify", "done"],
      ["plan", "done"],
      ["tasks", "done"],
      ["implement", "in_progress"],
      ["converge", "pending"],
    ]);
  });

  it("marks converge as next once all tasks are checked", () => {
    const snapshot = buildSpecKitPipelineSnapshot({
      rootEntries: [{ path: ".specify", kind: "directory" }],
      specifyEntries: [{ path: ".specify/memory", kind: "directory" }],
      memoryEntries: [{ path: ".specify/memory/constitution.md", kind: "file" }],
      specsEntries: [{ path: "specs/001-demo", kind: "directory" }],
      activeFeaturePath: null,
      activeFeatureEntries: [
        { path: "specs/001-demo/spec.md", kind: "file" },
        { path: "specs/001-demo/plan.md", kind: "file" },
        { path: "specs/001-demo/tasks.md", kind: "file" },
      ],
      tasksMarkdown: "- [x] All done",
    });

    expect(snapshot.stages.find((stage) => stage.definition.id === "implement")?.status).toBe(
      "done",
    );
    expect(snapshot.stages.find((stage) => stage.definition.id === "converge")?.status).toBe(
      "next",
    );
  });

  it("builds slash command prompts scoped to the active feature when appropriate", () => {
    const feature = { name: "001-demo", path: "specs/001-demo" };
    expect(buildSpecKitStagePrompt("constitution", feature)).toBe("/speckit-constitution ");
    expect(buildSpecKitStagePrompt("specify", feature)).toBe("/speckit-specify ");
    expect(buildSpecKitStagePrompt("plan", feature)).toBe("/speckit-plan specs/001-demo");
    expect(buildSpecKitStagePrompt("converge", feature)).toBe("/speckit-converge specs/001-demo");
  });

  it("builds and filters a spec-scoped file explorer tree with SDD files ordered first", () => {
    const activeFeature = {
      name: "024-erd-code-domain-scope",
      path: "specs/024-erd-code-domain-scope",
    };
    const tree = buildSpecKitExplorerTree({
      activeFeature,
      hasSpecifyDir: true,
      entries: [
        { path: "specs/024-erd-code-domain-scope/research.md", kind: "file" },
        { path: "specs/024-erd-code-domain-scope/tasks.md", kind: "file" },
        { path: "specs/024-erd-code-domain-scope/spec.md", kind: "file" },
        { path: "specs/024-erd-code-domain-scope/plan.md", kind: "file" },
        { path: "specs/024-erd-code-domain-scope/contracts", kind: "directory" },
        { path: "specs/024-erd-code-domain-scope/contracts/domain.ts", kind: "file" },
        { path: ".specify/memory", kind: "directory" },
        { path: ".specify/memory/constitution.md", kind: "file" },
      ],
    });

    expect(tree.map((node) => node.name)).toEqual(["024-erd-code-domain-scope", ".specify"]);
    expect(tree[0]?.children.map((node) => node.name)).toEqual([
      "spec.md",
      "plan.md",
      "tasks.md",
      "research.md",
      "contracts",
    ]);
    expect(tree[0]?.children[0]?.stageId).toBe("specify");

    const filtered = filterSpecKitTreeNodes(tree, "domain.ts");
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.children.map((node) => node.name)).toEqual(["contracts"]);
    expect(filtered[0]?.children[0]?.children.map((node) => node.name)).toEqual(["domain.ts"]);

    expect(
      resolveDefaultSpecTabs(
        [
          { path: "specs/024-erd-code-domain-scope/plan.md", kind: "file" },
          { path: "specs/024-erd-code-domain-scope/spec.md", kind: "file" },
        ],
        activeFeature.path,
        true,
      ),
    ).toEqual([
      "specs/024-erd-code-domain-scope/spec.md",
      "specs/024-erd-code-domain-scope/plan.md",
    ]);
    expect(isSpecKitMarkdownPath("specs/024-erd-code-domain-scope/spec.md")).toBe(true);
    expect(isSpecKitMarkdownPath("specs/024-erd-code-domain-scope/contracts/domain.ts")).toBe(
      false,
    );
  });
});
