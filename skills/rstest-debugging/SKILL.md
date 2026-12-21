---
name: rstest-debugging
description: Diagnose Rstest startup, build, runtime, logging, memory, or performance problems using traces and comparable measurements.
---

# Rstest debugging

Diagnose the measured lifecycle stage before changing configuration. Keep behavior and the test manifest fixed, change one variable at a time, and remove experiments that do not produce a repeatable benefit.

If a run is killed under memory pressure or you already have a `trace-rss-*.jsonl` file, start with [Diagnose a killed run](references/runtime-output-memory.md#diagnose-a-killed-run).

## Workflow

1. Establish comparable single-file and full-scope baselines with `references/performance-measurement.md`.
2. Run `rstest --trace` when supported and classify the cost as host build/startup, runtime load/setup/collect, test bodies/hooks, or CLI/report/teardown overhead. If assertions finish but the process hangs, try `rstest run <file> --detectAsyncLeaks` (v0.10.0+) and use the reported creation stack to locate missing cleanup. Remove the diagnostic flag before timing.
3. Use `DEBUG=rstest` for resolved config and build output. For Rstest 0.11.7+ experimental per-test bundle coverage, follow `references/performance-measurement.md`. To identify which imports pull large modules into a test asset, follow [Trace a large test asset to its imports](references/trace-large-test-assets.md). Use Rsdoctor only after evidence points to the compiler. Use verbose reporting or a profiler only after narrowing to runtime files/cases.
4. If dependency loading or compilation is implicated, read `references/dependency-bundling.md`. Compare the environment default, `bundleDependencies: false`, and `bundleDependencies: true`; neither bundling nor externalization is universally faster.
5. If a fully mocked heavy module still reaches the build graph, read `references/mocked-module-build-graph.md` before testing an exact external.
6. If worker startup or repeated per-file dependency compilation dominates, use the pool comparison in `references/runtime-output-memory.md` to evaluate `vmForks` or `vmThreads`. Use the same reference for assets, console output, isolation, or memory.
7. Rerun the representative file and full scope. Keep a change only when behavior, discovery, snapshots, and coverage remain valid and the benefit survives repeated measurement. Remove traces, profiles, and `.rstest` debug artifacts created by the diagnosis before handing off.

## Guardrails

- Use the project's installed Rstest for final claims. Label local checkout or unreleased diagnostic results separately.
- Keep Node version, test files, coverage, cache state, environment, workers, and command shape fixed while comparing.
- Do not add worker durations that overlap or subtract runner/build/tests values without verifying their lifecycle boundaries.
- Do not treat aggregate process-tree RSS as physical memory; it can double-count shared pages.
- Do not disable isolation, reduce coverage, silence failures, or change production/test semantics for a benchmark win.
- Do not stack speculative aliases, externals, compiler hooks, pool settings, or caches. Preserve only the measured minimum.

## Handoff from migration

When invoked from `migrate-to-rstest`, first confirm that the previous runner and Rstest execute the same files in each corresponding project. If the migration intentionally adds tests, report same-scope performance separately from final expanded-scope performance.
