// A single-worker, browser-local reliability demonstration. The connector is simulated.
// No live CRM, distributed database, or external delivery is implied.
export const fresh = () => ({version: 1, clock: 0, jobs: [], effects: [], events: [], duplicates: 0});
const clone = s => JSON.parse(JSON.stringify(s));
const note = (s, id, kind, detail) => s.events.push({tick: s.clock, id, kind, detail});
const MODES = new Set(['none', 'timeout', 'restart', 'permanent']);

export function submit(input, eventId, mode = 'none') {
  if (typeof eventId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(eventId)) throw new Error('Use a 1–64 character event ID: letters, numbers, underscores or hyphens.');
  if (!MODES.has(mode)) throw new Error('Unknown demonstration scenario.');
  const s = clone(input);
  if (s.jobs.some(j => j.id === eventId)) {
    s.duplicates++;
    note(s, eventId, 'duplicate', 'Existing event retained; no second job created.');
    return s;
  }
  s.jobs.push({id: eventId, mode, status: 'queued', attempts: 0, due: s.clock});
  note(s, eventId, 'accepted', 'Event stored with a stable idempotency key.');
  return s;
}

export function step(input) {
  const s = clone(input);
  // A simulated interruption leaves a running record. Restoration must recover it.
  if (s.jobs.some(j => j.status === 'running')) return s;
  const ready = s.jobs.filter(j => ['queued', 'retry'].includes(j.status));
  if (!ready.length) return s;
  const j = ready.sort((a,b) => a.due - b.due)[0];
  s.clock = Math.max(s.clock + 1, j.due);
  j.status = 'running';
  j.attempts++;
  note(s, j.id, 'attempt', `Connector attempt ${j.attempts}.`);
  if (j.mode === 'permanent') {
    j.status = 'needs_review';
    note(s, j.id, 'rejected', 'Missing required CRM field. Retrying unchanged input would not help.');
    return s;
  }
  if (j.mode === 'timeout' && j.attempts === 1) {
    j.status = 'retry';
    j.due = s.clock + 2;
    note(s, j.id, 'retry_scheduled', `Temporary timeout; eligible at logical tick ${j.due}.`);
    return s;
  }
  const existing = s.effects.find(e => e.key === j.id);
  if (!existing) {
    s.effects.push({key: j.id, record: `CRM-${String(s.effects.length + 1).padStart(3, '0')}`});
    note(s, j.id, 'effect_created', 'Mock CRM record created with the same idempotency key.');
  } else {
    note(s, j.id, 'effect_reused', 'Mock CRM returned the existing record; no second effect.');
  }
  if (j.mode === 'restart' && j.attempts === 1) {
    note(s, j.id, 'interrupted', 'Interrupted after the connector effect, before the job acknowledgement. Restore to continue.');
    return s;
  }
  j.status = 'succeeded';
  note(s, j.id, 'verified', 'Stored connector result checked; job completed.');
  return s;
}

export function restore(serialized) {
  const s = JSON.parse(serialized);
  if (s?.version !== 1 || !Array.isArray(s.jobs) || !Array.isArray(s.effects) || !Array.isArray(s.events)) throw new Error('Unsupported snapshot.');
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const text = v => typeof v === 'string';
  const statuses = new Set(['queued','retry','running','succeeded','needs_review']);
  if (!count(s.clock) || !count(s.duplicates) ||
      !s.jobs.every(j => j && text(j.id) && /^[A-Za-z0-9_-]{1,64}$/.test(j.id) && MODES.has(j.mode) && statuses.has(j.status) && count(j.attempts) && count(j.due)) ||
      !s.effects.every(e => e && text(e.key) && text(e.record)) ||
      !s.events.every(e => e && count(e.tick) && text(e.id) && text(e.kind) && text(e.detail))) throw new Error('Damaged snapshot.');
  for (const j of s.jobs) {
    if (j.status === 'running') {
      j.status = 'retry';
      j.due = s.clock + 1;
      note(s, j.id, 'recovered', 'Unacknowledged job recovered from the saved snapshot.');
    }
  }
  return s;
}

export function check(s) {
  const ids = s.jobs.map(j => j.id), keys = s.effects.map(e => e.key);
  return [
    {name: 'One job per event ID', pass: new Set(ids).size === ids.length},
    {name: 'No repeated connector effect', pass: new Set(keys).size === keys.length},
    {name: 'Every success has a checked effect', pass: s.jobs.filter(j => j.status === 'succeeded').every(j => keys.includes(j.id))},
    {name: 'Every effect belongs to a job', pass: keys.every(k => ids.includes(k))},
    {name: 'Permanent errors stop retrying', pass: s.jobs.filter(j => j.mode === 'permanent' && j.attempts > 0).every(j => j.status === 'needs_review' && j.attempts === 1)}
  ];
}
