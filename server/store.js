import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import lockfile from 'proper-lockfile';
import { InputError } from './calculate.js';

const defaultFile = fileURLToPath(new URL('./data/bills.json', import.meta.url));
const newestFirst = (a, b) => b.updatedAt.localeCompare(a.updatedAt);

function newBill(bill) {
  const stamp = new Date().toISOString();
  return {...bill, id: randomUUID(), createdAt: stamp, updatedAt: stamp, version: 1};
}

function assertVersion(actual, expected) {
  if (expected != null && expected !== actual) {
    throw new InputError('This bill changed in another window. Reopen the saved bill before editing it again.', 409);
  }
}

export function fileStore(file = defaultFile) {
  // The queue orders writes in this server. The file lock also orders writes
  // from a second launcher using the same receipt book.
  let pending = Promise.resolve();
  async function read() {
    try { return JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  }
  function mutate(fn) {
    const next = pending.then(async () => {
      await mkdir(path.dirname(file), {recursive:true});
      const release = await lockfile.lock(file, {
        realpath:false,
        retries:{retries:18,minTimeout:20,maxTimeout:1000,randomize:true}
      });
      try {
        const bills = await read();
        const result = fn(bills);
        const temp = file + '.' + randomUUID() + '.tmp';
        try {
          await writeFile(temp, JSON.stringify(bills), {mode:0o600,flush:true});
          await rename(temp, file);
        } finally { await rm(temp, {force:true}); }
        return result;
      } finally { await release(); }
    });
    pending = next.catch(() => {});
    return next;
  }
  return {
    kind:'local file',
    async list() { await pending; return (await read()).sort(newestFirst); },
    async get(id) { await pending; return (await read()).find(b => b.id === id); },
    create(bill) { return mutate(bills => { const doc = newBill(bill); bills.push(doc); return doc; }); },
    update(id, bill, expected) {
      return mutate(bills => {
        const index = bills.findIndex(b => b.id === id);
        if (index < 0) throw new InputError('Saved bill could not be found.', 404);
        const prior = bills[index];
        assertVersion(prior.version, expected);
        return bills[index] = {...bill,id,createdAt:prior.createdAt,updatedAt:new Date().toISOString(),version:prior.version+1};
      });
    },
    remove(id) {
      return mutate(bills => {
        const index = bills.findIndex(b => b.id === id);
        if (index < 0) throw new InputError('Saved bill could not be found.', 404);
        bills.splice(index, 1);
      });
    },
    async close() { await pending; }
  };
}

export async function mongoStore(uri) {
  const {default: mongoose} = await import('mongoose');
  const db = await mongoose.createConnection(uri, {serverSelectionTimeoutMS:5000}).asPromise();
  const person = new mongoose.Schema({id:String, name:String},{_id:false});
  const item = new mongoose.Schema({
    id:String, name:String, cents:Number, taxable:Boolean, shares:{type:Map,of:Number}
  },{_id:false});
  const schema = new mongoose.Schema({
    id:{type:String, unique:true,required:true}, title:String, people:[person],items:[item],
    payerId:String,taxCents:Number,taxMode:String,taxRate:Number,tipCents:Number,tipMode:String,
    tipRate:Number,tipBase:String,receiptCents:Number,createdAt:String,updatedAt:String,version:Number
  },{versionKey:false, minimize:false});
  const Bill = db.model('Bill', schema);
  await Bill.init();
  return {
    kind:'MongoDB',
    list: () => Bill.find({}, '-_id').sort({updatedAt:-1}).lean(),
    get: id => Bill.findOne({id}, '-_id').lean(),
    async create(bill) { const doc = newBill(bill); await Bill.create(doc); return doc; },
    async update(id,bill,expected) {
      const query = expected == null ? {id} : {id,version:expected};
      const doc = await Bill.findOneAndUpdate(query, {
        $set:{...bill,updatedAt:new Date().toISOString()}, $inc:{version:1}
      },{new:true,projection:{_id:0}}).lean();
      if (doc) return doc;
      const prior = await Bill.findOne({id},'version').lean();
      if (!prior) throw new InputError('Saved bill could not be found.',404);
      assertVersion(prior.version,expected);
    },
    async remove(id) {
      const result = await Bill.deleteOne({id});
      if (!result.deletedCount) throw new InputError('Saved bill could not be found.',404);
    },
    close: () => db.close()
  };
}
