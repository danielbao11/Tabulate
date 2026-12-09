import express from 'express';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { calculate, normalizeBill, InputError } from './calculate.js';
import { fileStore, mongoStore } from './store.js';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));

export function createApp(store) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (req,res,next) => {
    res.set('Cache-Control','no-store');
    next();
  });
  // A 200-item receipt shared by 50 people can contain 10,000 valid IDs.
  app.use(express.json({limit:'2mb'}));
  app.get('/api/health', (_, res) => res.json({status:'ok', storage:store.kind}));
  app.post('/api/calculate', (req,res) => res.json(calculate(req.body)));
  app.get('/api/bills', async (_,res) => res.json(await store.list()));
  app.post('/api/bills', async (req,res) => {
    const doc = await store.create(normalizeBill(req.body));
    res.location('/api/bills/' + doc.id).status(201).json(doc);
  });
  app.get('/api/bills/:id', async (req,res) => {
    const doc = await store.get(req.params.id);
    if (!doc) throw new InputError('Saved bill could not be found.',404);
    res.json(doc);
  });
  app.put('/api/bills/:id', async (req,res) => {
    const bill = normalizeBill(req.body);
    const {version} = req.body;
    if (version != null && (!Number.isSafeInteger(version) || version < 1)) {
      throw new InputError('Receipt version must be a positive whole number.');
    }
    res.json(await store.update(req.params.id,bill,version));
  });
  app.delete('/api/bills/:id', async (req,res) => {
    await store.remove(req.params.id);
    res.status(204).end();
  });
  app.use('/api', (_, res) => res.status(404).json({error:'This API endpoint does not exist.'}));
  app.use(express.static(publicDir));
  app.use((err,req,res,next) => {
    const status = err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status === 500) console.error('Failed to handle request:',err.message);
    let message = err instanceof InputError ? err.message : 'Could not access bill data. Please try again.';
    if (err.type === 'entity.parse.failed') message = 'The request must contain valid JSON.';
    if (err.type === 'entity.too.large') message = 'This bill is too large to save.';
    res.status(status).json({error:message});
  });
  return app;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const store = process.env.MONGODB_URI
    ? await mongoStore(process.env.MONGODB_URI)
    : fileStore(process.env.TABULATE_DATA_FILE);
  const server = createApp(store).listen(port,host,() => {
    console.log('Tabulate is ready at http://' + host + ':' + server.address().port + ' (' + store.kind + ' storage).');
  });
  for (const signal of ['SIGTERM','SIGINT']) {
    process.once(signal,() => server.close(async () => { await store.close(); }));
  }
}
