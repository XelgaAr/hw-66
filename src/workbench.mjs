import { readFile } from 'node:fs/promises';

export async function workbenchPage(staticPreview = false) {
  const source = new URL('../scripts/recorded-operations.json', import.meta.url);
  return {
    title: 'Практикум MongoDB', section: 'workbench', staticPreview,
    steps: JSON.parse(await readFile(source, 'utf8'))
  };
}
