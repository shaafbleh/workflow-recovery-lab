import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh, submit, step, restore, check} from './engine.mjs';

test('reject damaged saved fields before they can break the browser renderer', () => {
  for (const damaged of [
    {...fresh(), jobs:[{}]}, {...fresh(), clock:'yesterday'},
    {...fresh(), effects:[null]}, {...fresh(), events:[{}]}, {...fresh(), duplicates:-1}
  ]) assert.throws(()=>restore(JSON.stringify(damaged)), /snapshot/i);
});

test('successful job creates one checked connector effect', () => {
  const s = step(submit(fresh(), 'lead-1'));
  assert.equal(s.jobs[0].status, 'succeeded'); assert.equal(s.effects[0].key, 'lead-1');
});
test('duplicates before execution create only one job', () => {
  let s = fresh(); for(let i=0;i<100;i++) s=submit(s,'same-id');
  s=step(s); assert.equal(s.jobs.length,1); assert.equal(s.duplicates,99); assert.equal(s.effects.length,1);
});
test('duplicate after completion never repeats a connector effect', () => {
  let s=step(submit(fresh(),'lead-1')); s=step(submit(s,'lead-1'));
  assert.equal(s.jobs[0].attempts,1); assert.equal(s.effects.length,1);
});
test('temporary timeout schedules a retry then recovers', () => {
  let s=step(submit(fresh(),'lead-1','timeout'));
  assert.equal(s.jobs[0].status,'retry'); assert.equal(s.effects.length,0); assert.equal(s.jobs[0].due,3);
  s=step(s); assert.equal(s.clock,3); assert.equal(s.jobs[0].status,'succeeded'); assert.equal(s.jobs[0].attempts,2);
});
test('ready independent work runs before a later retry', () => {
  let s=submit(submit(fresh(),'slow','timeout'),'ready'); s=step(s); s=step(s);
  assert.equal(s.jobs[1].status,'succeeded'); assert.equal(s.jobs[0].status,'retry');
});
test('restart after side effect reuses that effect', () => {
  let s=step(submit(fresh(),'lead-1','restart'));
  assert.equal(s.jobs[0].status,'running'); assert.equal(s.effects.length,1);
  s=restore(JSON.stringify(s)); s=step(s);
  assert.equal(s.effects.length,1); assert.equal(s.jobs[0].status,'succeeded');
  assert.ok(s.events.some(e=>e.kind==='effect_reused'));
});
test('interrupted worker stays stopped until restoration', () => {
  const s=step(submit(fresh(),'lead-1','restart')); assert.deepEqual(step(s),s);
});
test('permanent errors never consume endless retries', () => {
  let s=submit(fresh(),'bad','permanent'); for(let i=0;i<20;i++) s=step(s);
  assert.equal(s.jobs[0].status,'needs_review'); assert.equal(s.jobs[0].attempts,1); assert.equal(s.effects.length,0);
});
test('snapshots retain queued work and duplicate identity', () => {
  let s=restore(JSON.stringify(submit(fresh(),'persist'))); s=submit(s,'persist'); s=step(s);
  assert.equal(s.jobs.length,1); assert.equal(s.duplicates,1); assert.equal(s.jobs[0].status,'succeeded');
});
test('engine does not mutate its input', () => {
  const before=submit(fresh(),'lead'); const copy=JSON.stringify(before); step(before);
  assert.equal(JSON.stringify(before),copy);
});
test('reject malformed IDs, modes and snapshot versions', () => {
  for(const id of ['', '<script>', 'a'.repeat(65), null]) assert.throws(()=>submit(fresh(),id));
  assert.throws(()=>submit(fresh(),'id','invented')); assert.throws(()=>restore('{"version":2}'));
});
test('verifier catches duplicated effects and unbacked success', () => {
  const s=step(submit(fresh(),'one')); s.effects.push({...s.effects[0]});
  assert.equal(check(s).find(c=>c.name==='No repeated connector effect').pass,false);
  s.effects=[]; assert.equal(check(s).find(c=>c.name==='Every success has a checked effect').pass,false);
});
test('mixed 200-event workload preserves all invariants', () => {
  let s=fresh(); const modes=['none','timeout','restart','permanent'];
  for(let i=0;i<200;i++){s=submit(s,`event-${i}`,modes[i%4]);s=submit(s,`event-${i}`);}
  for(let i=0;i<500;i++){s=step(s);if(s.jobs.some(j=>j.status==='running'))s=restore(JSON.stringify(s));}
  assert.equal(s.jobs.filter(j=>j.status==='succeeded').length,150);
  assert.equal(s.jobs.filter(j=>j.status==='needs_review').length,50);
  assert.equal(s.effects.length,150); assert.equal(s.duplicates,200); assert.ok(check(s).every(c=>c.pass));
});
