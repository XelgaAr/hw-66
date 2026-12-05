import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { createDemoDatabase } from './demo-db.mjs';
import { createApp } from '../src/server.mjs';
import { runScenario } from '../src/public/workbench/scenario.mjs';

const database = await createDemoDatabase();
let app, server;
try {
  app = createApp(database.db, { databasePath: ':memory:' });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const registration = await fetch(base + '/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Читатель', email: 'reader@example.org', password: 'Mongo-reading-demo-2026' })
  });
  if (registration.status !== 201)
    throw new Error('Не удалось открыть учебную сессию: HTTP ' + registration.status);
  const cookie = registration.headers.getSetCookie()[0].split(';')[0];
  const steps = await runScenario((path, options) => fetch(base + path, {
    ...options, headers: { ...options.headers, Cookie: cookie }
  }));
  const json = JSON.stringify(steps, null, 2).replaceAll('\n', '\r\n');
  await writeFile(new URL('./recorded-operations.json', import.meta.url), json + '\r\n');
  console.log('Сохранено операций MongoDB: ' + steps.length);
} finally {
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  app?.auth.close();
  await database.close();
}
