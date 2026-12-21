import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const [, , file] = process.argv;
if (!file || process.argv.length !== 3) {
  console.error('Usage: node scripts/summarize-memory.mjs <trace-rss.jsonl>');
  process.exit(1);
}

const mib = (bytes) => (bytes / 2 ** 20).toFixed(1) + ' MiB';
const tasks = new Map();
const coverage = new Map();
const coverageChanges = new Map();
const hostPeaks = new Map();
const oomCounters = new Map();
const builds = new Set();
let started = 0;
let finished = 0;
let attempts = 0;
let retries = 0;
let maxActive = 0;
let maxQueued = 0;
let firstCompile;
let beforeTask;
let peak;
let forkPeak;
let container;
let beforeClose;
let afterClose;
let lastPool;
let lastEvent;
let lineNumber = 0;
let truncated = false;

function context() {
  return [
    builds.size + ' compiling',
    tasks.size + ' active tasks',
    ...coverage.keys(),
  ].join(', ');
}

// Keep only the current work and high-water marks, even for long watch runs.
for await (const line of createInterface({
  input: createReadStream(file),
  crlfDelay: Infinity,
})) {
  lineNumber++;
  if (!line.trim()) continue;
  if (truncated) throw new Error('Invalid JSON before line ' + lineNumber);
  let row;
  try {
    row = JSON.parse(line);
  } catch {
    // A killed process can leave a partial final line.
    truncated = true;
    continue;
  }
  const { event, project, pid, threadId, taskId, rss, cgroup } = row;
  if ((!lastEvent && event !== 'start') || (lastEvent && event === 'start')) {
    throw new Error(
      'Expected one Rstest memory trace starting with a start event',
    );
  }
  lastEvent = event;
  const worker = pid + '/' + threadId;
  if (event === 'compile:start') {
    firstCompile ??= rss;
    builds.add(project);
    started++;
  } else if (event === 'compile:end') {
    builds.delete(project);
    finished++;
  } else if (event === 'worker:task:start') {
    tasks.set(worker, row);
    maxActive = Math.max(maxActive, tasks.size);
    attempts++;
  } else if (
    event === 'worker:exit' ||
    (event === 'worker:task:end' && tasks.get(worker)?.taskId === taskId)
  ) {
    tasks.delete(worker);
  } else if (event === 'worker:retry') {
    retries++;
    console.log(
      'SIGKILL retry',
      row.attempt,
      'ceiling',
      row.ceiling,
      JSON.stringify(row.testPath),
    );
  } else if (event === 'pool:close:start') beforeClose = row;
  else if (event === 'pool:close:end') afterClose = row;
  if (row.role === 'worker' && row.rssScope !== 'shared-process') {
    if (rss > (forkPeak?.rss ?? 0)) forkPeak = row;
    continue;
  }
  // Thread RSS is process-wide, but heap and buffer measurements are per isolate.
  if (row.role === 'host') {
    for (const key of ['heapUsed', 'external', 'arrayBuffers']) {
      if (Number.isFinite(row[key])) {
        hostPeaks.set(key, Math.max(hostPeaks.get(key) ?? 0, row[key]));
      }
    }
    for (const key of ['oom', 'oom_kill']) {
      const value = cgroup?.[key];
      if (!Number.isFinite(value)) continue;
      const counter = oomCounters.get(key);
      if (!counter) {
        oomCounters.set(key, { first: value });
      } else {
        if (value < (counter.last ?? counter.first)) counter.reset = true;
        counter.last = value;
      }
    }
  }
  if (row.cat === 'coverage' && event === 'span:start') {
    coverage.set(row.name, rss);
  }
  if (row.queued !== undefined) {
    lastPool = row;
    maxQueued = Math.max(maxQueued, row.queued);
  }
  if (rss > (peak?.rss ?? 0)) peak = { rss, context: context() };
  if (!attempts) beforeTask = peak;
  // memory.peak can predate the run. Compare observed memory.current samples.
  if (cgroup?.current > (container?.current ?? -1)) {
    container = { ...cgroup, context: context(), attempts };
  }
  // Include the closing sample in the step's peak context. Pair each batch
  // separately so repeated steps and watch cycles cannot skew the delta.
  if (row.cat === 'coverage' && event === 'span:end') {
    const start = coverage.get(row.name);
    coverage.delete(row.name);
    if (!Number.isFinite(start) || !Number.isFinite(rss)) continue;
    const change = coverageChanges.get(row.name);
    const delta = rss - start;
    const largest =
      !change || delta > change.delta ? { start, end: rss, delta } : change;
    coverageChanges.set(row.name, {
      ...largest,
      count: (change?.count ?? 0) + 1,
    });
  }
}

if (!peak) throw new Error('No host RSS samples in ' + file);
if (truncated) console.warn('Ignored an incomplete final line');
const print = (label, ...values) => console.log(label.padEnd(32), ...values);
print('Last event', lastEvent, lastEvent === 'stop' ? '' : '(no stop)');
print('Compilation', finished + '/' + started, 'finished');
print('Worker task starts', attempts, '· SIGKILL retries recorded', retries);
print('Max active tasks', maxActive);
if (firstCompile != null)
  print('Host RSS at first compile start', mib(firstCompile));
if (attempts && beforeTask)
  print('Peak host RSS before first task', mib(beforeTask.rss));
print('Peak observed host RSS', mib(peak.rss), '·', peak.context);
for (const [key, value] of hostPeaks) print('Peak host ' + key, mib(value));
if (forkPeak)
  print(
    'Largest individual fork RSS',
    mib(forkPeak.rss),
    '· PID',
    forkPeak.pid,
  );
if (container) {
  const limit = Number.isFinite(container.max)
    ? mib(container.max)
    : (container.max ?? 'unknown');
  print(
    'Highest sampled cgroup usage',
    mib(container.current),
    '· limit',
    limit,
  );
  print(
    'At that sample',
    container.context,
    '· task starts so far',
    container.attempts,
  );
}
for (const [key, { first, last, reset }] of oomCounters) {
  const label = 'Sampled cgroup ' + key;
  if (last === undefined) print(label, first, '(only sample)');
  else
    print(
      label,
      first,
      '→',
      last,
      reset ? '(counter reset)' : `(+${last - first})`,
    );
}
if (lastEvent !== 'stop' && oomCounters.size) {
  console.log(
    'The trace may end before a kill. Check memory.events after exit.',
  );
}
if (beforeClose) {
  print(
    'Host RSS at pool close',
    mib(beforeClose.rss),
    '→',
    afterClose ? mib(afterClose.rss) : 'unfinished',
  );
  if (
    beforeClose.cgroup?.current != null &&
    afterClose?.cgroup?.current != null
  ) {
    print(
      'Cgroup usage at pool close',
      mib(beforeClose.cgroup.current),
      '→',
      mib(afterClose.cgroup.current),
    );
  }
}
for (const [name, { start, end, delta, count }] of coverageChanges) {
  print(
    'Coverage step · host RSS',
    name,
    mib(start),
    '→',
    mib(end),
    `(${delta > 0 ? '+' : ''}${mib(delta)})` +
      (count > 1 ? ` · max delta across ${count} calls` : ''),
  );
}
if (lastPool) {
  const { queued, prewarmed, assigned, idle, stopping, ceiling } = lastPool;
  print('Max observed queue length', maxQueued);
  print(
    'Last pool snapshot',
    JSON.stringify({ queued, prewarmed, assigned, idle, stopping, ceiling }),
  );
}
if (builds.size) print('Unfinished compilations', JSON.stringify([...builds]));
for (const [worker, task] of tasks) {
  print(
    'Unfinished task',
    worker,
    JSON.stringify([task.project, task.testPath]),
  );
}
if (coverage.size)
  print('Unfinished coverage', JSON.stringify([...coverage.keys()]));
