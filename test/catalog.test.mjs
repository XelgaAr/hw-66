import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { ObjectId } from 'mongodb'
import { createApp } from '../src/server.mjs'
import { seed, observations } from '../src/models/catalog.mjs'
import { createDemoDatabase } from '../scripts/demo-db.mjs'

describe('Каталог MongoDB и кабинет Passport', { concurrency: false }, () => {
  let mongo, app, server, base, articles
  const get = path => fetch(base + path, { redirect: 'manual' })
  const json = (path, body, cookie = '') => fetch(base + path, {
    method: body ? 'POST' : 'GET', redirect: 'manual',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Cookie: cookie },
    body: body ? JSON.stringify(body) : undefined
  })
  before(async () => {
    mongo = await createDemoDatabase()
    app = createApp(mongo.db, { databasePath: ':memory:' })
    articles = mongo.db.collection('articles')
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    base = 'http://127.0.0.1:' + server.address().port
  })
  after(async () => {
    if (server) await new Promise(done => server.close(done))
    app?.auth.close()
    await mongo?.close()
  })

  it('Показывает пустую коллекцию без подстановки демонстрационных материалов', async () => {
    const response = await get('/articles')
    assert.equal(response.status, 200)
    assert.match(await response.text(), /Публикаций пока нет/)
  })
  it('Заполняет коллекции идемпотентно и сохраняет правки редакции', async () => {
    await seed(mongo.db)
    await articles.updateOne({ _id: observations[0]._id }, { $set: { summary: 'Обновлённое описание' } })
    await seed(mongo.db)
    assert.equal(await articles.countDocuments(), 3)
    assert.equal(await mongo.db.collection('users').countDocuments(), 3)
    assert.equal((await articles.findOne({ _id: observations[0]._id })).summary, 'Обновлённое описание')
  })
  it('Читает актуальный документ из MongoDB на каждом запросе HTML', async () => {
    const doc = { title: 'Первый <свет>', content: 'Текст наблюдения', authorId: 1, topic: 'Наблюдения' }
    const { insertedId } = await articles.insertOne(doc)
    const list = await get('/articles/')
    assert.equal(list.status, 200)
    assert.match(list.headers.get('content-type'), /text\/html/)
    assert.ok((await list.text()).includes('/articles/' + insertedId + '/'))
    const detail = await get('/articles/' + insertedId)
    const html = await detail.text()
    assert.match(html, /Первый &lt;свет&gt;/)
    assert.match(html, /Текст наблюдения/)
    assert.match(html, /София Левина/)
    assert.match(await (await get('/users/1')).text(), /Первый &lt;свет&gt;/)
    await articles.updateOne({ _id: insertedId }, { $set: { title: 'Изменение из базы' } })
    assert.match(await (await get('/articles/' + insertedId)).text(), /Изменение из базы/)
    await articles.deleteOne({ _id: insertedId })
    assert.equal((await get('/articles/' + insertedId)).status, 404)
  })
  it('Сохраняет старые ссылки и возвращает 404 для неизвестных карточек', async () => {
    assert.match(await (await get('/articles/1')).text(), /Два цвета Луны/)
    for (const path of ['/missing', '/users/0', '/articles/xyz', '/articles/' + new ObjectId()])
      assert.equal((await get(path)).status, 404)
  })
  it('Регистрирует читателя, восстанавливает его сессию, выполняет выход и новый вход', async () => {
    assert.equal((await json('/protected')).status, 401)
    const body = { email: ' Test@example.org ', password: 'Observatory-test-2026' }
    const signup = await json('/register', body)
    assert.equal(signup.status, 201)
    const header = signup.headers.get('set-cookie')
    const cookie = header.split(';')[0]
    assert.match(header, /HttpOnly/)
    const cabinet = await json('/protected', null, cookie)
    assert.equal((await cabinet.json()).user.email, 'test@example.org')
    assert.equal((await json('/register', body)).status, 409)
    assert.equal((await json('/logout', {}, cookie)).status, 204)
    assert.equal((await json('/protected', null, cookie)).status, 401)
    assert.equal((await json('/login', { ...body, password: 'Not-the-password' })).status, 401)
    assert.equal((await json('/login', body)).status, 200)
  })
})
