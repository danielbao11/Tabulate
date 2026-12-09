import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, InputError } from '../calculate.js';

const people = ['Alex','Blair','Casey'].map((name,i) => ({name,id:'p'+i}));
const line = (id, cents, shares, taxable=true) => ({id,name:id,cents,shares,taxable});
function bill(items, changes = {}) {
  return {title:'Dinner',people,payerId:'p0',items,...changes};
}

test('the $78 reference receipt explains the $19.50 and $58.50 shares', () => {
  const result = calculate(bill([
    line('Alex-meal',1000,{p0:1}), line('Blair-meal',4000,{p1:1}),line('appetizer',1000,{p0:1,p1:1})
  ], {people:people.slice(0,2),taxMode:'percent',taxRate:10,tipMode:'percent',tipRate:20,receiptCents:7800}));
  assert.equal(result.balanced,true);
  assert.equal(result.totalCents,7800);
  assert.deepEqual(result.people.map(p => [p.totalCents,p.deltaCents]),[[1950,-1950],[5850,1950]]);
  assert.deepEqual(result.transfers,[{from:'p1',to:'p0',cents:5850}]);
});

test('remainder cent goes to the first tied person, regardless of share-map insertion order',() => {
  const result = calculate(bill([line('fries',1000,{p2:1,p1:1,p0:1})]));
  assert.deepEqual(result.people.map(p=>p.totalCents),[334,333,333]);
  assert.deepEqual(result.people.map(p=>p.items[0].roundedUp),[true,false,false]);
});

test('weights, taxable lines and after-tax tip determine the actual charge basis',() => {
  const result = calculate(bill([line('pizza',1600,{p0:2,p1:1,p2:1}),line('bread',400,{p1:1},false)],
    {taxMode:'percent',taxRate:10,tipMode:'percent',tipRate:20,tipBase:'afterTax'}));
  assert.equal(result.taxCents,160);
  assert.equal(result.tipCents,432);
  assert.deepEqual(result.people.map(p=>p.taxCents),[80,40,40]);
  assert.deepEqual(result.people.map(p=>p.tipCents),[176,168,88]);
  assert.deepEqual(result.people.map(p=>p.totalCents),[1056,1008,528]);
});

test('percentage charges round half a cent up once across the receipt',() => {
  const result = calculate(bill([line('small',10,{p0:1})],{taxMode:'percent',taxRate:5,tipMode:'percent',tipRate:5}));
  assert.equal(result.taxCents,1);
  assert.equal(result.tipCents,1);
});

test('a missing share holds its fraction of fees and blocks transfers, even for a free item', () => {
  const data = bill([line('one',1000,{p0:1}),line('two',1000,{})],{taxCents:100,tipCents:300});
  const r = calculate(data);
  assert.equal(r.people[0].totalCents,1200);
  assert.equal(r.unassignedCents,1200);
  assert.equal(r.balanced,false);
  assert.deepEqual(r.transfers,[]);
  data.items[1].cents=0;
  assert.equal(calculate(data).balanced,false);
});

test('printed mismatch or tax with no eligible item blocks final settlement',() => {
  const data = bill([line('one',100,{p0:1},false)],{taxCents:5,receiptCents:110});
  const r = calculate(data);
  assert.equal(r.receiptDifferenceCents,-5);
  assert.equal(r.unassignedCents,5);
  assert.equal(r.issues.length,2);
  assert.deepEqual(r.transfers,[]);
  assert.equal(calculate({...data,taxCents:0,receiptCents:100}).balanced,true);
});

test('malformed IDs, weights, rates and money are rejected while empty drafts remain editable',() => {
  for (const item of [line('x',-1,{}),line('x',3.14,{}),line('x',12,{p0:-1}),line('x',1,{stranger:1})]) {
    assert.throws(()=>calculate(bill([item])),InputError);
  }
  assert.throws(()=>calculate(bill([],{tipRate:1.001})),InputError);
  assert.throws(()=>calculate(bill([],{people:[people[0],people[0]]})),InputError);
  assert.equal(calculate({title:'',people:[],items:[]}).balanced,false);
});

test('money conservation across 500 reproducible receipts, including large totals',() => {
  let seed=123456;
  const rand = max => {seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed%max;};
  for(let n=0;n<500;n++) {
    const items=Array.from({length:1+rand(40)},(_,i)=>{
      const shares = Object.fromEntries(people.map(p=>[p.id,rand(999)+1]));
      return line('i'+i,rand(9999999)+1,shares,i===0||rand(2)===1);
    });
    const r=calculate(bill(items,{taxMode:'percent',taxRate:rand(10001)/100,tipMode:'percent',tipRate:rand(10001)/100,tipBase:'afterTax'}));
    assert.equal(r.balanced,true);
    assert.equal(r.people.reduce((s,p)=>s+p.totalCents,0),r.totalCents);
    assert.equal(r.people.reduce((s,p)=>s+p.deltaCents,0),0);
    assert.equal(r.transfers.reduce((s,t)=>s+t.cents,0),r.totalCents-r.people[0].totalCents);
    for (const p of r.people) assert.equal(p.items.reduce((s,i)=>s+i.cents,0)+p.taxCents+p.tipCents,p.totalCents);
  }
});
