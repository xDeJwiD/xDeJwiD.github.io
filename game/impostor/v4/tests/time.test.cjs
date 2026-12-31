const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadGame } = require('./dom.cjs');
const C = require('../time-core.js');
const root = path.join(__dirname, '..');
const { html, app } = loadGame('time.html', C);

test('time mode uses normal secret hold, avatars, timer and atomic scoring', t => {
  const a=app();t.after(a.close);
  let now=0;Object.defineProperty(a.w.performance,'now',{value:()=>now});
  a.w.localStorage.setItem('impostorParty_v3','normal-untouched');
  a.start(); a.input('entry-name','Nick 0');a.click('entry-confirm');
  assert.equal(a.el('manage-beach'), null);
  assert.ok(a.el('hero-current').style.backgroundImage.includes('av_daw.png'));
  a.hold(300);assert.equal(a.el('secret-content').hidden,true);a.hold();
  assert.equal(a.el('secret-content').hidden,false);a.click('secret-hide');
  for(let i=1;i<3;i++){a.input('entry-name',`Nick ${i}`);a.click('entry-confirm');a.hold();a.click('secret-hide');}
  assert.equal(a.el('view-lobby').style.display,'');const before=a.saved();
  for(let i=0;i<6;i++){
    a.event('time-pad','pointerdown',{button:0,isPrimary:true});now+=2345;
    a.event('time-pad','pointerdown',{button:0,isPrimary:true});assert.equal(a.el('time-value').textContent,'2,3 s');
    a.event('time-pad','pointerdown',{button:0,isPrimary:true});assert.equal(a.el('time-value').textContent,'START');
  }
  assert.deepEqual(a.saved(),before);
  a.click('btn-new-round');a.click('res-cancel');assert.deepEqual(a.saved(),before);
  a.click('btn-new-round');a.click('res-yes');
  const next=a.saved();assert.equal(next.round.phase,'reveal');assert.notEqual(next.round.id,before.round.id);
  for(const p of next.players)assert.equal(p.points,before.round.impostorIds.includes(p.id)?1:0);
  a.click('res-yes');assert.deepEqual(a.saved(),next);
  assert.equal(a.w.localStorage.getItem('impostorParty_v3'),'normal-untouched');assert.deepEqual(a.errors,[]);
});
test('time settings and normal avatars persist across a reload', t=>{
  const a=app();t.after(a.close);a.start();a.finishEntry();const before=a.saved().round;
  a.click('btn-settings');a.input('timeMin','11.34');a.input('timeMax','11.34');a.click('precision-2');a.click('info-hint');a.click('setup-save');
  assert.deepEqual(a.saved().round,before);
  a.click('btn-new-round');a.click('res-no');assert.equal(a.saved().round.word.word,'11,34 s');assert.equal(a.saved().round.word.hint,'XX,XX s');
  a.hold();const b=app(a.saved());t.after(b.close);b.click('btn-continue');assert.equal(b.el('secret-content').hidden,true);
  assert.ok(b.el('hero-current').style.backgroundImage.includes('/normal/av_daw.png'));
  for(let i=0;i<3;i++){b.hold();b.click('secret-hide');}
  b.event('time-pad','pointerdown',{button:0,isPrimary:true});b.w.dispatchEvent(new b.w.Event('blur'));
  assert.equal(b.el('time-value').textContent,'START');assert.deepEqual(b.errors,[]);
});
test('time core supports all precisions, bounds and role modes with validated saves',()=>{
  for(const precision of [0,1,2])for(const count of ['1','2','many','default'])for(const value of [0,60]){
    const s=C.emptyState();s.players=['A','B','C'].map((name,i)=>({id:String(i),name,orderName:name,points:0}));
    Object.assign(s.settings,{timeMin:value,timeMax:value,timePrecision:precision,impostorCount:count});
    const n=C.createRound(s,{},'r',false,()=>0);assert.equal(Number(n.round.word.word.replace(' s','').replace(',','.')),value);assert.deepEqual(C.validateSave(n,{}),n);
  }
  const s=C.emptyState();s.settings.timeMin=.07;s.settings.timeMax=.07;s.settings.timePrecision=2;assert.ok(C.settingsValid(s.settings,{}));
  s.settings.timePrecision=0;assert.equal(C.settingsValid(s.settings,{}),false);
});
test('live timer applies next round, stops repainting and requires a separate reset',t=>{
  const a=app();t.after(a.close);let now=0;Object.defineProperty(a.w.performance,'now',{value:()=>now});
  assert.equal(a.el('time-live').checked,false);a.start();a.finishEntry();
  a.click('btn-settings');a.click('time-live');a.click('setup-cancel');
  assert.equal(a.saved().settings.timeLive,false);
  a.click('btn-settings');a.click('time-live');a.click('setup-save');
  assert.equal(a.saved().round.timeLive,false);
  a.click('btn-new-round');a.click('res-no');
  for(let i=0;i<3;i++){a.hold();a.click('secret-hide');}
  const press=()=>a.event('time-pad','pointerdown',{button:0,isPrimary:true});
  press();assert.equal(a.el('time-value').textContent,'0,0 s');now=1250;a.advance(32);
  assert.equal(a.el('time-value').textContent,'1,3 s');press();
  now=9000;a.advance(100);assert.equal(a.el('time-value').textContent,'1,3 s');
  press();assert.equal(a.el('time-value').textContent,'START');now=10000;a.advance(32);
  assert.equal(a.el('time-value').textContent,'START');press();assert.equal(a.el('time-value').textContent,'0,0 s');
  a.w.dispatchEvent(new a.w.Event('blur'));now=15000;a.advance(100);assert.equal(a.el('time-value').textContent,'START');
  const b=app(a.saved());t.after(b.close);b.click('btn-continue');b.click('time-pad');assert.equal(b.el('time-value').textContent,'0,0 s');
});
test('time page references exist and normal page opens sibling mode',()=>{
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
  for(const [,file] of html.matchAll(/(?:src|href)="([^"]+)"/g))if(!file.startsWith('http'))assert.ok(fs.existsSync(path.resolve(root,file)),file);
  const js=fs.readFileSync(path.join(root,'time.js'),'utf8');for(const [,id] of js.matchAll(/\bel\('([^']+)'\)/g))assert.ok(ids.includes(id),id);
  assert.ok(fs.readFileSync(path.join(root,'index.html'),'utf8').includes('href="time.html"'));
});

