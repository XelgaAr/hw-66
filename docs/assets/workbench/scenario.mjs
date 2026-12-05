const base = '/api/articles';
const single = { title: 'Лунный терминатор', content: 'Краткая запись наблюдения в первую четверть.', topic: 'Наблюдения' };
const pair = [
  { title: 'Юпитер на рассвете', content: 'На диске различимы две полосы.', topic: 'Заметки' },
  { title: 'Сатурн вечером', content: 'Кольца видны с ребра.', topic: 'Заметки' }
];

export const operations = [
  ['insertOne', 'Добавить статью', 'POST', 'Создаём одну запись. Её идентификатор понадобится для обновления, замены и удаления.'],
  ['insertMany', 'Добавить две статьи', 'POST', 'Передаём массив из двух документов и сохраняем оба полученных идентификатора.'],
  ['updateOne', 'Изменить поле', 'PATCH', 'Обновляем описание только у первой статьи. Заголовок и текст сохраняются.'],
  ['updateMany', 'Обновить две статьи', 'PATCH', 'Выбираем обе записи из пакета по их идентификаторам и меняем рубрику.'],
  ['find', 'Прочитать выбранные поля', 'GET', 'Выбираем статьи из пакета. Проекция возвращает только заголовок и рубрику.'],
  ['replaceOne', 'Заменить документ', 'PUT', 'Записываем новый заголовок и текст первой статьи. Прежние необязательные поля удаляются.'],
  ['deleteOne', 'Удалить статью', 'DELETE', 'Удаляем первую статью по идентификатору, полученному при добавлении.'],
  ['deleteMany', 'Удалить две статьи', 'DELETE', 'Удаляем обе записи из пакета. Исходные статьи каталога остаются в базе.']
];

export async function runScenario(send, report) {
  const pending = new Set();
  const steps = [];
  async function request(path, body) {
    const [name, title, method, description] = operations[steps.length];
    const response = await send(path, {
      method, credentials: 'same-origin', headers: { Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) })
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(method + ' ' + path + ' → HTTP ' + response.status + '. ' + (data.error || 'Запрос завершился ошибкой.'));
    const row = { name, title, description, method, path, body, status: response.status, result: data };
    steps.push(row);
    if (report) report(row);
    return data;
  }
  try {
    const { insertedId: id } = await request(base, single);
    pending.add(id);
    const { insertedIds: ids } = await request(base + '/bulk', pair);
    ids.forEach(item => pending.add(item));
    await request(base + '/' + id, { summary: 'Замечены вытянутые тени кратеров.' });
    await request(base + '/bulk', { filter: { ids }, changes: { topic: 'Планеты' } });
    await request(base + '?ids=' + ids.join(',') + '&fields=title,topic');
    await request(base + '/' + id, { title: 'Повторное наблюдение', content: 'Освещение лунного рельефа изменилось.' });
    await request(base + '/' + id);
    pending.delete(id);
    await request(base + '/bulk', { filter: { ids } });
    pending.clear();
    return steps;
  } finally {
    if (pending.size) {
      const ids = Array.from(pending);
      const cleanup = await send(base + '/bulk', {
        method: 'DELETE', credentials: 'same-origin', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ filter: { ids } })
      }).catch(() => null);
      if (!cleanup?.ok)
        throw new Error('Сценарий прерван. Временные записи, для которых требуется проверка: ' + ids.join(', '));
    }
  }
}
