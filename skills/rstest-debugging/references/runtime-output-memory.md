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

Use an existing trace first. To collect an experimental memory trace on **Rstest v1.0.0+**, prefix the original CLI command with `DEBUG=rstest:memory`. Keep coverage, workers and the container limit unchanged. Save the printed `.rstest/trace-rss-*.jsonl` file and the exit status even when CI fails. On older versions, use the platform measurements above.

Run the [offline summary](../scripts/summarize-memory.mjs) from the skill root. It streams one JSONL trace and writes a single JSON object to stdout. Memory values are in bytes.

```sh
node scripts/summarize-memory.mjs /path/to/trace-rss.jsonl
```

Compare `host.preTaskPeakRss` with `host.peaks.rss`. If no task started, the first field is absent. Check `unfinished` for work in progress. For retries, `workers` gives the count and last retry. Read the original `worker:retry` events for the full history.

| Observation                                      | Next check                                                                                                                                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host RSS is near its peak before the first task  | Inspect concurrent builds, the dependency graph and emitted assets. If coverage was enabled, compare one run with it off to check its contribution.                                      |
| Host `external` and `arrayBuffers` grow together | Compare the same run with `--dev.writeToDisk`. Check peak memory, elapsed time and temporary disk usage.                                                                                 |
| Container usage rises with active workers        | Lower `maxWorkers` for one comparison. Check SIGKILL retries, which can already reduce the concurrency ceiling.                                                                          |
| A reused worker's `heapUsed` keeps rising        | Compare task boundaries for the same PID and thread ID in the JSONL. Check retained caches, globals and fixture cleanup across files.                                                    |
| Host RSS rises after pool shutdown               | Compare coverage steps for merging, untested files and report generation. For repeated steps, `coverage` reports the largest signed RSS change for one invocation. Nested steps overlap. |

In [#2103](https://github.com/web-infra-dev/rstest/issues/2103#issuecomment-6983173374), host RSS reached 7,731 MiB before the first test task and peaked at 7,959 MiB. Start with compilation in that case. Builds and tests can overlap. Use `worker:task:start` to identify work in flight because queued tasks and prewarmed workers can precede execution.

Host heap and buffer peaks exclude worker isolates and can occur at different times. `external` already includes `arrayBuffers`. Threads share process RSS, so never sum thread RSS. Use cgroup samples to include forked workers. Sampling can miss short peaks. RSS alone cannot identify allocation sites or prove a leak.

If `stopped` is false, tracing ended early. If `truncated` is true, the script skipped an incomplete final line. Check `cgroup.oom.delta` and `cgroup.oom_kill.delta` when present. An increase in `oom_kill` indicates a kill within that cgroup. Check the kernel log to identify the victim. Check `memory.events` again after exit. Both #2103 traces still showed `oom_kill=0` in their final samples.

## Experiment discipline

Keep behavior and manifest fixed. Change one field, repeat the representative file and full scope, then remove any option without a repeatable benefit. Do not keep benchmark-only reporters, traces, profiles, caches, local runner links, or debug hooks.
