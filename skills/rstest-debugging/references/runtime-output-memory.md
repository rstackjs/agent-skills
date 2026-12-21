# Runtime, Output, and memory experiments

Use this reference after trace evidence implicates assets, console output, worker/process lifecycle, isolation, or memory.

## Assets

Imported images/fonts can be emitted for every built test entry even when tests only need module resolution. Compare `output.emitAssets: false` only when no test reads emitted files or asserts emitted URLs/content. Treat successful compilation alone as insufficient proof; run all asset-related tests and snapshots.

## Console output

Large successful-test output can dominate reporter I/O and cross-process messaging. Measure output lines/bytes and list the highest-volume files. When the installed version supports it, compare:

```ts
export default defineConfig({
  silent: 'passed-only',
});
```

The primary benefit may be usability rather than stable speed. Confirm failed tests still replay their captured logs. Do not globally mock `console` or application loggers when tests assert logging or failures need context.

## Pools and workers

Compare `forks` and `threads` only after build/dependency strategy is stable. Keep worker count fixed or use the same default, alternate several full-scope runs, and compare build separately from tests/runtime.

Threads avoid per-process startup and can reduce console transport cost, but each worker still has a V8 isolate and environment. Native modules, process-global assumptions, and test isolation can behave differently. Keep an explicit pool only with measured benefit and full-suite stability.

On Rstest v0.12.0+, if many files spend time starting workers or compiling the same dependencies, try adding `--pool.type vmForks --bail 1` or `--pool.type vmThreads --bail 1` to the passing test command. Both reuse workers and give each file a fresh VM context.

If the trial fails or becomes flaky, remove the trial flags and rerun the same scope with the original pool. If it passes, drop the trial's `--bail 1` for timing runs. Keep the VM pool only if the full suite stays green and the speedup repeats within the project's memory budget.

Change `maxWorkers` only when CPU/memory contention is reproducible. A lower worker count can reduce peaks while increasing wall time; report the tradeoff.

## Isolation

Treat `isolate: false` as a semantic change, not a normal optimization. Run the full scope repeatedly and look for order-dependent mocks, singleton state, environments, timers, globals, and module caches. Do not keep it if any random or cross-file failure appears.

## Memory

Measure the previous runner before migration when memory comparison matters. Aggregate controller/worker RSS can double-count shared pages. Prefer:

- Linux cgroup peak memory for CI/process-tree physical usage.
- macOS `footprint` for shared-page-aware physical usage.
- Heap profiles for allocation sources, not total native/Rspack memory.

If the previous runner lacks the same measurement, report only Rstest's absolute observation. Do not claim improvement or regression.

### Diagnose a killed run

Use an existing trace first. On a build that includes [Rstest's experimental memory diagnostics](https://github.com/web-infra-dev/rstest/pull/2118), prefix the original CLI command with `DEBUG=rstest:memory`, keeping the coverage, workers, and container limit unchanged. Preserve the printed `.rstest/trace-rss-*.jsonl` file and the command exit status as CI artifacts on failed runs. On older builds, use the platform measurements above.

From the skill root, run the [offline summary](../scripts/summarize-memory.mjs) with the absolute path to one trace. It streams the file and tolerates an incomplete final line.

```sh
node scripts/summarize-memory.mjs /path/to/trace-rss.jsonl
```

- Compare the observed host RSS peak before the first task record with the whole run. In [#2103](https://github.com/web-infra-dev/rstest/issues/2103#issuecomment-6983173374), the run without coverage reached 7,731 MiB before the first task and peaked at 7,959 MiB. Investigate compilation first. If instrumentation was enabled, compare one run with coverage off.
- Builds and tasks can overlap. A prewarmed worker, a queued file, or an assigned slot can precede execution. Use `worker:task:start` and the unfinished tasks to identify files in flight. A SIGKILL retry can repeat a file with a lower concurrency ceiling. For threads, RSS covers the whole process. Compare isolate `heapUsed` and never sum shared RSS.
- If memory rises after pool shutdown, check unfinished coverage steps such as `coverage:generate-reports`. Pool-close RSS measures the host. Use cgroup samples for container usage, including forked workers.

Report the work in progress separately from suspected allocation sources. A missing `stop` means tracing ended early. Confirm OOM with kernel logs or an increase in the cgroup’s `oom_kill` counter after exit. The final sample can predate the kill.

## Experiment discipline

Keep behavior and manifest fixed. Change one field, repeat the representative file and full scope, then remove any option without a repeatable benefit. Do not keep benchmark-only reporters, traces, profiles, caches, local runner links, or debug hooks.
