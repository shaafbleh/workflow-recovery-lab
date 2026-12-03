import {fresh,submit,step,restore,check} from './engine.mjs';
const $=id=>document.getElementById(id), KEY='vorthryss.workflow-lab.v1';
let state=fresh(), busy=false, storageOK=true;
try{const theme=localStorage.getItem('theme');if(['light','dark'].includes(theme))document.documentElement.dataset.theme=theme;}catch{}
try{const saved=localStorage.getItem(KEY);if(saved)state=restore(saved);}catch{storageOK=false;}
const message=s=>{$('message').textContent=s;};
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));storageOK=true;}catch{storageOK=false;}}
function themeLabel(){$('theme').textContent=document.documentElement.dataset.theme==='light'?'Dark theme':'Light theme';}
$('theme').onclick=()=>{const theme=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=theme;try{localStorage.setItem('theme',theme);}catch{}themeLabel();};themeLabel();
const cell=(tr,value,cls)=>{const td=document.createElement('td');if(cls){const span=document.createElement('span');span.className=cls;span.textContent=value;td.append(span);}else td.textContent=value;tr.append(td);};
function render(){
  const last=state.jobs.at(-1);$('duplicate').disabled=busy||!last;$('duplicate').textContent=last?`Resend ${last.id}`:'Resend last event';
  $('jobs').textContent=state.jobs.length;$('effects').textContent=state.effects.length;$('duplicates').textContent=state.duplicates;
  $('tick').textContent=`Logical tick ${state.clock}`;$('rows').replaceChildren();
  for(const j of state.jobs){const tr=document.createElement('tr');cell(tr,j.id);cell(tr,j.status.replaceAll('_',' '),`status ${j.status}`);cell(tr,j.attempts);cell(tr,state.effects.find(e=>e.key===j.id)?.record||'—');$('rows').append(tr);}
  if(!state.jobs.length){const tr=document.createElement('tr');cell(tr,'Waiting for an event.');$('rows').append(tr);}
  $('checks').replaceChildren();
  if(!state.jobs.length){const li=document.createElement('li');li.className='waiting';li.textContent='Waiting for an event. No execution evidence yet.';$('checks').append(li);}
  else for(const c of check(state)){const li=document.createElement('li');li.textContent=`${c.pass?'✓':'✗'} ${c.name}`;li.className=c.pass?'':'bad';$('checks').append(li);}
  $('log').replaceChildren();for(const e of state.events){const li=document.createElement('li');for(const [value,cls] of [[String(e.tick).padStart(2,'0'),''],[e.id,''],[e.kind,'kind'],[e.detail,'detail']]){const span=document.createElement('span');span.textContent=value;span.className=cls;li.append(span);}$('log').append(li);}
  if(!state.events.length){const li=document.createElement('li');li.className='empty';li.textContent='No events yet.';$('log').append(li);}
  $('log').scrollTop=$('log').scrollHeight;
}
function change(fn,text){try{state=fn();save();render();message(storageOK?text:`${text} Browser storage is unavailable; this session runs in memory.`);}catch(e){message(e.message);}}
function send(){const id=$('event').value.trim();const exists=state.jobs.some(j=>j.id===id);change(()=>submit(state,id,$('scenario').value),exists?'Duplicate ignored. The existing job and its original scenario are unchanged.':'Event received. Inspect the stored job, then run the next step.');}
$('submit').onclick=send;
$('duplicate').onclick=()=>{const last=state.jobs.at(-1);if(last)change(()=>submit(state,last.id,last.mode),'Most recent event resent. Duplicate ignored; no new job created.');};
$('step').onclick=()=>{
  if(state.jobs.some(j=>j.status==='running')){message('The worker was interrupted. Restore it to continue.');return;}
  if(!state.jobs.some(j=>['queued','retry'].includes(j.status))){message('No queued or retrying job remains. Send a new event to continue.');return;}
  change(()=>step(state),'Step executed. Inspect its result in the execution trail.');
};
$('restore').onclick=()=>{
  if(!state.jobs.some(j=>j.status==='running')){message('No interrupted job needs recovery. Existing work is unchanged.');return;}
  change(()=>restore(JSON.stringify(state)),'Interrupted job recovered. Run the next step to retrieve the existing connector result.');
};
$('reset').onclick=()=>{ $('event').value='lead-001';$('scenario').value='none';change(()=>fresh(),'Demonstration reset.');};
$('download').onclick=()=>{const content={demo:'Vorthryss browser-local workflow lab',scope:'Simulated connector; single worker; logical time',state,checks:check(state)};const url=URL.createObjectURL(new Blob([JSON.stringify(content,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='workflow-trace.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const wait=()=>new Promise(r=>setTimeout(r,700));
$('tour').onclick=async()=>{
  if(busy)return;busy=true;document.querySelectorAll('.control button,.control input,.control select').forEach(b=>b.disabled=true);
  try{
    const stages=[
      [()=>fresh(),'Starting a fresh synthetic scenario.'],
      [()=>submit(state,'lead-101','timeout'),'A new lead arrives. The connector will time out once.'],
      [()=>submit(state,'lead-101','timeout'),'The same event arrives again. One job remains.'],
      [()=>step(state),'Temporary failure: the job is retained and its retry is scheduled.'],
      [()=>step(state),'Retry succeeds: one CRM record is created.'],
      [()=>submit(state,'lead-102','restart'),'Second lead: interrupt after the CRM record is written.'],
      [()=>step(state),'CRM write succeeded; acknowledgement was interrupted.'],
      [()=>restore(JSON.stringify(state)),'Worker restored from the saved state.'],
      [()=>step(state),'Existing CRM record reused. The retry causes no duplicate effect.'],
      [()=>submit(state,'lead-103','permanent'),'Third lead: a permanent validation error.'],
      [()=>step(state),'Needs review. Repeating unchanged bad input would not fix it.']
    ];
    for(const [fn,text] of stages){change(fn,text);await wait();}
    message('Complete: 3 unique jobs, 2 CRM records, 1 duplicate ignored, 1 job awaiting corrected input. Inspect or download the trail.'+(storageOK?'':' Browser storage is unavailable; download the trace to retain it.'));
  }finally{busy=false;document.querySelectorAll('.control button,.control input,.control select').forEach(b=>b.disabled=false);render();}
};
render();
if(state.jobs.length)message('Saved demonstration restored. Continue from the stored state or reset.');
if(!storageOK)message('Saved state is unavailable. This demonstration can run in memory; use Download trace to retain the result.');
