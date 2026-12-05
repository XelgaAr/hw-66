import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pages } from '../src/controllers/pages.mjs';
import { contributors, observations, seedCatalog } from '../src/models/catalog.mjs';
import { createApp } from '../src/server.mjs';

import { workbenchPage } from '../src/workbench.mjs';

const project = resolve(import.meta.dirname, '..');

export async function buildPages(output = join(project, 'docs')) {
  const app = createApp(null, { auth: false });
  const page = pages(seedCatalog);
  const entries = [
    ['', page.home()], ['articles', page.articles()], ['users', page.users()],
    ['workbench', { view: 'workbench.ejs', ...await workbenchPage(true) }],
    ['access', { view: 'access.ejs', title: 'Вход в журнал', section: 'auth' }],
    ...contributors.map(({ _id }) => ['users/' + _id, page.user(_id)]),
    ...observations.map(({ _id }) => ['articles/' + _id, page.article(_id)])
  ];
  const files = await Promise.all(entries.map(async ([path, input]) => {
    const model = await input;
    const root = path ? '../'.repeat(path.split('/').length) : './';
    const html = await new Promise((done, fail) => app.render(model.view, { ...model, root, staticSite: true },
      (error, result) => error ? fail(error) : done(result)));
    return [join(output, path), html.replace(/\r?\n/g, '\r\n')];
  }));
  await rm(output, { recursive: true, force: true });
  await Promise.all(files.map(async ([folder, html]) => {
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'index.html'), html);
  }));
  await cp(join(project, 'src/public'), join(output, 'assets'), { recursive: true });
  await writeFile(join(output, '.nojekyll'), '');
  return files.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  console.log('Создано страниц: ' + await buildPages() + ' (docs/)');
