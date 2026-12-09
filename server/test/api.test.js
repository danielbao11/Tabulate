import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { once } from 'node:events';
import { createApp } from '../index.js';
import { fileStore, mongoStore } from '../store.js';

const sample={title:'Dinner',people:[{id:'a',name:'Ada'}],items:[{id:'s',name:'Soup',cents:998,shares:{a:1},taxable:true}],payerId:'a'};

async function apiFixture(t, store) {
  const server=createApp(store).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));await store.close();});
  return async (method, route, body) => {
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+route,
      {method,headers:{'Content-Type':'application/json'},body:body==null?undefined:JSON.stringify(body)});
    return {status:response.status,body:response.status===204?null:await response.json()};
  };
}

async function checkLifecycle(http) {
  const create=await http('POST','bills',sample);
  assert.equal(create.status,201);
  const bill=create.body;
  try {
    assert.deepEqual((await http('GET','bills/'+bill.id)).body,bill);
    const list=await http('GET','bills');
    assert.ok(list.body.some(doc=>doc.id===bill.id));
    assert.equal((await http('PUT','bills/'+bill.id,{...bill,version:'1'})).status,400);
    const edit=await http('PUT','bills/'+bill.id,{...bill,title:'Brunch'});
    assert.equal(edit.body.title,'Brunch');
    assert.equal(edit.body.version,bill.version+1);
    assert.equal((await http('PUT','bills/'+bill.id,bill)).status,409);
    const calc=await http('POST','calculate',edit.body);
    assert.equal(calc.status,200);
    assert.equal(calc.body.balanced,true);
  } finally {assert.equal((await http('DELETE','bills/'+bill.id)).status,204);}
  assert.equal((await http('GET','bills/'+bill.id)).status,404);
}

test('HTTP API saves, reads, updates, detects stale edits, calculates and deletes',async t=>{
  const folder=await mkdtemp(path.join(os.tmpdir(),'tabulate-test-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const file=path.join(folder,'bills.json');
  const http=await apiFixture(t,fileStore(file));
  await checkLifecycle(http);
  const bad=await http('POST','bills',{...sample,people:42});
  assert.equal(bad.status,400);
  assert.ok(bad.body.error);
  const saves=await Promise.all(Array.from({length:12},(_,i)=>http('POST','bills',{...sample,title:'Receipt '+i})));
  assert.ok(saves.every(s=>s.status===201));
  const persisted=await fileStore(file).list();
  assert.equal(persisted.length,12);
});

test('two launchers keep both saves and reject a concurrent stale edit', async t => {
  const folder=await mkdtemp(path.join(os.tmpdir(),'tabulate-shared-book-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const file=path.join(folder,'bills.json');
  const first=await apiFixture(t,fileStore(file));
  const second=await apiFixture(t,fileStore(file));
  const saved=await Promise.all([first('POST','bills',sample),second('POST','bills',sample)]);
  assert.deepEqual(saved.map(r=>r.status),[201,201]);
  const list=await second('GET','bills');
  assert.deepEqual(list.body.map(b=>b.id).sort(),saved.map(r=>r.body.id).sort());
  const bill=saved[0].body;
  const edits=await Promise.all([first('PUT','bills/'+bill.id,{...bill,title:'One'}),
    second('PUT','bills/'+bill.id,{...bill,title:'Two'})]);
  assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);
  assert.equal((await first('GET','bills/'+bill.id)).body.version,2);
});

test('a receipt at the supported group and item limits can reach the calculation API', async t => {
  const folder=await mkdtemp(path.join(os.tmpdir(),'tabulate-large-receipt-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const http=await apiFixture(t,fileStore(path.join(folder,'bills.json')));
  const people=Array.from({length:50},(_,i)=>({id:'p'.repeat(97)+String(i).padStart(3,'0'),name:'Guest '+i}));
  const shares=Object.fromEntries(people.map(p=>[p.id,999]));
  const items=Array.from({length:200},(_,i)=>({id:'line'+i,name:'Item '+i,cents:123,shares}));
  const result=await http('POST','calculate',{title:'Banquet',payerId:people[0].id,people,items});
  assert.equal(result.status,200);
  assert.equal(result.body.balanced,true);
  assert.equal(result.body.totalCents,24600);
});

test('MongoDB adapter supports the full saved-bill API',{skip:!process.env.TABULATE_TEST_MONGO},async t=>{
  const store=await mongoStore(process.env.TABULATE_TEST_MONGO);
  await checkLifecycle(await apiFixture(t,store));
});
