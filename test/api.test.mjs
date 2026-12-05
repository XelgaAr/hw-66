import assert from 'node:assert/strict'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import { createApp } from '../src/server.mjs'
import { createDemoDatabase } from '../scripts/demo-db.mjs'
import { seed } from '../src/models/catalog.mjs'

let fixture, app, server, base, cookie

async function request(path, status, { method = 'GET', body, authenticated = true, raw, type } = {}) {
  const headers = { accept: 'application/json' }
  if (authenticated && cookie) headers.cookie = cookie
  if (body !== undefined || raw !== undefined) headers['content-type'] = type ?? 'application/json'
  const response = await fetch(base + path, { method, headers, body: raw ?? JSON.stringify(body), redirect: 'manual' })
  const text = await response.text()
  assert.equal(response.status, status, method + ' ' + path + ' — ' + text)
  assert.match(response.headers.get('content-type') ?? '', /application\/json/)
  return { response, result: JSON.parse(text) }
}

const url = '/api/articles'
const doc = { title: 'Небо в декабре', content: 'Зимнее наблюдение', topic: 'Полевой журнал' }
const create = async (document = doc) => (await request(url, 201, { method: 'POST', body: document })).result.insertedId

before(async () => {
  fixture = await createDemoDatabase()
  await seed(fixture.db)
  app = createApp(fixture.db, { databasePath: ':memory:', secure: false })
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = 'http://127.0.0.1:' + server.address().port
  const { response } = await request('/register', 201, { method: 'POST', body: {
    name: 'Автор', email: 'author@example.org', password: 'demo-test-secret-2026'
  } })
  cookie = response.headers.getSetCookie()[0].split(';')[0]
})

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve))
  app?.auth.close()
  await fixture?.close()
})

test('Гость читает статьи и получает 401 при попытке изменить каталог', async () => {
  await request(url, 200, { authenticated: false })
  for (const [method, path] of [
    ['POST', url], ['POST', url + '/bulk'], ['PATCH', url + '/bulk'], ['DELETE', url + '/bulk'],
    ['PATCH', url + '/123456789abcdef123456789'], ['PUT', url + '/123456789abcdef123456789'], ['DELETE', url + '/123456789abcdef123456789']
  ])
    await request(path, 401, { method, authenticated: false })
})

test('insertOne отдаёт Location, документ доступен в базе, API и HTML', async () => {
  const { response, result } = await request(url, 201, { method: 'POST', body: { ...doc, authorId: 1 } })
  assert.match(result.insertedId, /^[a-f\d]{24}$/)
  const path = url + '/' + result.insertedId
  assert.equal(response.headers.get('location'), path)
  const item = (await request(path, 200)).result
  assert.deepEqual(item, { _id: result.insertedId, ...doc, authorId: 1 })
  const html = await fetch(base + '/articles/' + result.insertedId + '/')
  assert.equal(html.status, 200)
  assert.match(await html.text(), /Зимнее наблюдение/)
})

test('updateOne сохраняет остальные поля при параллельных PATCH и возвращает 0 при повторе', async () => {
  const path = url + '/' + await create()
  await Promise.all([
    request(path, 200, { method: 'PATCH', body: { title: 'Марс' } }),
    request(path, 200, { method: 'PATCH', body: { summary: 'Обновлено' } })
  ])
  const { result } = await request(path, 200)
  assert.equal(result.title, 'Марс')
  assert.equal(result.summary, 'Обновлено')
  assert.equal(result.content, doc.content)
  assert.deepEqual((await request(path, 200, { method: 'PATCH', body: { summary: 'Обновлено' } })).result,
    { matchedCount: 1, modifiedCount: 0 })
})

test('replaceOne сохраняет ID, удаляет пропущенные поля и не создаёт отсутствующую запись', async () => {
  const id = await create({ ...doc, date: '2026-11-29', authorId: 1 })
  const path = url + '/' + id
  const replacement = { title: 'Новая версия', content: 'Новый текст' }
  assert.deepEqual((await request(path, 200, { method: 'PUT', body: replacement })).result, { matchedCount: 1, modifiedCount: 1 })
  assert.deepEqual((await request(path, 200)).result, { _id: id, ...replacement })
  assert.deepEqual((await request(path, 200, { method: 'DELETE' })).result, { deletedCount: 1 })
  await request(path, 404)
  await request(path, 404, { method: 'PUT', body: replacement })
  await request(path, 404, { method: 'PATCH', body: { summary: 'x' } })
  await request(path, 404, { method: 'DELETE' })
})

test('insertMany, updateMany, find с проекциями, пагинация и deleteMany', async () => {
  const { result } = await request(url + '/bulk', 201, {
    method: 'POST', body: [{ ...doc, title: 'Утро' }, { ...doc, title: 'Вечер' }]
  })
  assert.equal(result.insertedCount, 2)
  assert.equal(new Set(result.insertedIds).size, 2)
  const filter = { ids: result.insertedIds }
  assert.deepEqual((await request(url + '/bulk', 200, {
    method: 'PATCH', body: { filter, changes: { topic: 'Новая тема' } }
  })).result, { matchedCount: 2, modifiedCount: 2 })
  const query = new URLSearchParams({ ids: result.insertedIds.join(','), topic: 'Новая тема', fields: 'title,topic' })
  assert.deepEqual((await request(url + '?' + query, 200)).result, {
    data: [{ title: 'Утро', topic: 'Новая тема' }, { title: 'Вечер', topic: 'Новая тема' }], limit: 20, skip: 0
  })
  query.delete('fields')
  query.set('exclude', 'content,topic')
  query.set('limit', '1')
  query.set('skip', '1')
  assert.deepEqual((await request(url + '?' + query, 200)).result, {
    data: [{ _id: result.insertedIds[1], title: 'Вечер' }], limit: 1, skip: 1
  })
  for (const expected of [2, 0])
    assert.equal((await request(url + '/bulk', 200, { method: 'DELETE', body: { filter } })).result.deletedCount, expected)
})

test('Проверка документов, авторов, query, типов тела и имён полей', async () => {
  for (const body of [{}, { ...doc, date: '2025-02-29' }, { ...doc, authorId: -1 },
    { ...doc, authorId: 2147483647 }, { ...doc, _id: 'abc' }, { ...doc, alt: 'x' }])
    await request(url, 400, { method: 'POST', body })
  await request(url, 415, { method: 'POST', raw: 'text', type: 'text/plain' })
  await request(url, 400, { method: 'POST', raw: '{' })
  for (const query of ['?fields=role', '?fields=title&exclude=summary', '?ids=abc', '?limit=0', '?skip=-1', '?authorId=x', '?topic=a&topic=b'])
    await request(url + query, 400)
  await request(url + '/abc', 400)
  await request(url + '/bulk', 400, { method: 'PATCH', body: { changes: { topic: 'a' } } })
  await request(url + '/bulk', 400, { method: 'DELETE', body: { filter: { ids: [] } } })
  await request(url + '/bulk', 400, { method: 'POST', body: [{ ...doc, topic: 'group-error' }, {}] })
  assert.equal(await fixture.db.collection('articles').countDocuments({ topic: 'group-error' }), 0)
})

test('Ошибка MongoDB на второй статье откатывает первую статью того же пакета', async () => {
  const coll = fixture.db.collection('articles')
  const topic = 'transaction-check'
  await coll.createIndex({ title: 1 }, { unique: true, partialFilterExpression: { topic }, name: 'test_unique_title' })
  try {
    const response = await fetch(base + url + '/bulk', { method: 'POST', headers: {
      'Content-Type': 'application/json', cookie
    }, body: JSON.stringify([{ ...doc, topic }, { ...doc, topic }]) })
    assert.equal(response.status, 409)
    await response.text()
    assert.equal(await coll.countDocuments({ topic }), 0)
  } finally {
    await coll.dropIndex('test_unique_title')
  }
})

test('filter:{} явно обрабатывает всю коллекцию', async () => {
  const count = await fixture.db.collection('articles').countDocuments()
  assert.ok(count > 0)
  const { result } = await request(url + '/bulk', 200, {
    method: 'PATCH', body: { filter: {}, changes: { summary: 'Все статьи' } }
  })
  assert.equal(result.matchedCount, count)
  assert.equal((await request(url + '/bulk', 200, { method: 'DELETE', body: { filter: {} } })).result.deletedCount, count)
  assert.equal(await fixture.db.collection('articles').countDocuments(), 0)
})
