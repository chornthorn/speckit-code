import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ProcessRunner from "../processRunner.ts";
import * as SpecKitCliRunner from "./SpecKitCliRunner.ts";

function makeProcessOutput(partial: {
  readonly stdout?: string;
  readonly stderr?: string;
  readonly code?: number | null;
}): ProcessRunner.ProcessRunOutput {
  return {
    stdout: partial.stdout ?? "",
    stderr: partial.stderr ?? "",
    code:
      partial.code === undefined
        ? ChildProcessSpawner.ExitCode(0)
        : partial.code === null
          ? null
          : ChildProcessSpawner.ExitCode(partial.code),
    timedOut: false,
    stdoutTruncated: false,
    stderrTruncated: false,
    stdoutInvalidUtf8: false,
    stderrInvalidUtf8: false,
  };
}

describe("SpecKitCliRunner", () => {
  it("builds safe argv arrays for init and extension-add", () => {
    expect(
      SpecKitCliRunner.buildSpecifyArgs({
        cwd: "/tmp/repo",
        action: "init",
        integration: "claude",
      }),
    ).toEqual(["init", ".", "--integration", "claude"]);

    expect(
      SpecKitCliRunner.buildSpecifyArgs({
        cwd: "/tmp/repo",
        action: "extension-add",
        extension: "bug",
      }),
    ).toEqual(["extension", "add", "bug"]);
  });

  it.effect("reports specify and uvx availability from status", () => {
    const mockRunner = Layer.succeed(
      ProcessRunner.ProcessRunner,
      ProcessRunner.ProcessRunner.of({
        run: (input) =>
          Effect.succeed(
            input.command === "specify"
              ? makeProcessOutput({ stdout: "specify-cli 1.5.1\n", code: 0 })
              : makeProcessOutput({ stdout: "uvx 0.7.0\n", code: 0 }),
          ),
      }),
    );

    const layer = SpecKitCliRunner.layer.pipe(
      Layer.provide(Layer.mergeAll(NodeServices.layer, mockRunner)),
    );

    return Effect.gen(function* () {
      const service = yield* SpecKitCliRunner.SpecKitCliRunner;
      const result = yield* service.status({ cwd: process.cwd() });
      expect(result.specifyAvailable).toBe(true);
      expect(result.specifyVersion).toBe("specify-cli 1.5.1");
      expect(result.uvxAvailable).toBe(true);
    }).pipe(Effect.provide(layer));
  });

  it.effect("falls back to uvx when specify is unavailable", () => {
    const recorded: Array<{ command: string; args: ReadonlyArray<string> }> = [];
    const mockRunner = Layer.succeed(
      ProcessRunner.ProcessRunner,
      ProcessRunner.ProcessRunner.of({
        run: (input) => {
          if (input.args[0] === "--version") {
            return Effect.succeed(
              input.command === "uvx"
                ? makeProcessOutput({ stdout: "uvx 0.7.0", code: 0 })
                : makeProcessOutput({ code: 127 }),
            );
          }
          recorded.push({ command: input.command, args: input.args });
          return Effect.succeed(makeProcessOutput({ stdout: "Initialized .specify", code: 0 }));
        },
      }),
    );

    const layer = SpecKitCliRunner.layer.pipe(
      Layer.provide(Layer.mergeAll(NodeServices.layer, mockRunner)),
    );

    return Effect.gen(function* () {
      const service = yield* SpecKitCliRunner.SpecKitCliRunner;
      const result = yield* service.run({
        cwd: process.cwd(),
        action: "init",
        integration: "copilot",
      });
      expect(result.ok).toBe(true);
      expect(recorded).toEqual([
        {
          command: "uvx",
          args: [
            "--from",
            "git+https://github.com/github/spec-kit.git",
            "specify",
            "init",
            ".",
            "--integration",
            "copilot",
          ],
        },
      ]);
    }).pipe(Effect.provide(layer));
  });
});
