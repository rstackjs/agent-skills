import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const [, , file] = process.argv;
if (!file || process.argv.length !== 3) {
  console.error('Usage: node scripts/summarize-memory.mjs <trace-rss.jsonl>');
  process.exit(1);
}

const host = { peaks: {} };
const compilation = { started: 0, finished: 0 };
const workers = { taskStarts: 0, maxActive: 0, sigkillRetries: 0 };
const pool = {};
const cgroup = {};
const coverage = Object.create(null);
const builds = new Set();
const tasks = new Map();
const steps = new Map();
let lastEvent;
let truncated = false;

const context = () => ({
  compiling: builds.size,
  activeTasks: tasks.size,
  taskStarts: workers.taskStarts,
  coverage: [...steps.keys()],
});

const input = createReadStream(file);
const lines = createInterface({ input, crlfDelay: Infinity });
for await (const line of lines) {
  if (!line.trim()) continue;
  if (truncated) throw new Error('Invalid JSON before the last line');
  let row;
  try {
    row = JSON.parse(line);
  } catch {
    // SIGKILL can interrupt the final write.
    truncated = true;
    continue;
  }
  const { event, project, pid, threadId, taskId, testPath, rss, name } = row;
  if (!event || (lastEvent ? event === 'start' : event !== 'start')) {
    throw new Error('Expected one trace beginning with a start event');
  }
  lastEvent = event;
  const worker = pid + '/' + threadId;
  if (event === 'compile:start') {
    host.firstCompileRss ??= rss;
    builds.add(project);
    compilation.started++;
  } else if (event === 'compile:end') {
    builds.delete(project);
    compilation.finished++;
  } else if (event === 'worker:task:start') {
    if (!workers.taskStarts) host.preTaskPeakRss = host.peaks.rss;
    tasks.set(worker, { pid, threadId, taskId, project, testPath });
    workers.taskStarts++;
    workers.maxActive = Math.max(workers.maxActive, tasks.size);
  } else if (
    event === 'worker:exit' ||
    (event === 'worker:task:end' && tasks.get(worker)?.taskId === taskId)
  ) {
    tasks.delete(worker);
  } else if (event === 'worker:retry') {
    const { attempt, ceiling } = row;
    workers.sigkillRetries++;
    workers.lastRetry = { project, testPath, attempt, ceiling };
  }

  // Threads share host RSS, but their heaps and buffers belong to separate isolates.
  if (row.role === 'worker' && row.rssScope !== 'shared-process') {
    if (rss > (workers.peakFork?.rss ?? 0)) workers.peakFork = { pid, rss };
    continue;
  }
  if (row.cat === 'coverage' && event === 'span:start') steps.set(name, rss);
  if (rss > (host.peaks.rss ?? 0)) {
    host.peaks.rss = rss;
    host.peakRssContext = context();
  }
  if (row.role !== 'host') continue;
  for (const key of ['heapUsed', 'external', 'arrayBuffers']) {
    if (Number.isFinite(row[key]))
      host.peaks[key] = Math.max(host.peaks[key] ?? 0, row[key]);
  }

  const { queued, prewarmed, assigned, idle, stopping, ceiling } = row;
  if (queued !== undefined) {
    pool.maxQueued = Math.max(pool.maxQueued ?? 0, queued);
    pool.last = { queued, prewarmed, assigned, idle, stopping, ceiling };
  }
  if (event === 'pool:close:start' || event === 'pool:close:end') {
    const key = event === 'pool:close:start' ? 'closeStart' : 'closeEnd';
    pool[key] = { rss, cgroupCurrent: row.cgroup?.current };
  }

  // memory.peak can predate this run. Compare only sampled memory.current.
  if (row.cgroup) {
    const { current, max } = row.cgroup;
    if (current > (cgroup.highestSample?.current ?? -1)) {
      cgroup.highestSample = { current, max, ...context() };
    }
    for (const key of ['oom', 'oom_kill']) {
      const value = row.cgroup[key];
      if (!Number.isFinite(value)) continue;
      const counter = cgroup[key];
      if (!counter) cgroup[key] = { first: value };
      else {
        if (value < (counter.last ?? counter.first)) counter.reset = true;
        counter.last = value;
        counter.delta = counter.reset ? undefined : value - counter.first;
      }
    }
  }

  // Keep one matched pair per step, even across batches and watch cycles.
  if (row.cat === 'coverage' && event === 'span:end') {
    const start = steps.get(name);
    steps.delete(name);
    if (!Number.isFinite(start) || !Number.isFinite(rss)) continue;
    const step = (coverage[name] ??= { calls: 0 });
    step.calls++;
    const delta = rss - start;
    if (step.calls === 1 || delta > step.delta)
      Object.assign(step, { start, end: rss, delta });
  }
}

if (!host.peaks.rss) throw new Error('No host RSS samples in ' + file);
const summary = {
  memoryUnit: 'bytes',
  lastEvent,
  stopped: lastEvent === 'stop',
  truncated,
  host,
  compilation,
  workers,
  pool,
  cgroup,
  coverage,
  unfinished: {
    compilations: [...builds],
    tasks: [...tasks.values()],
    coverage: [...steps.keys()],
  },
};
console.log(JSON.stringify(summary));
