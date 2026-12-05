import { Router, json } from 'express'
import { article, filterBy, id, invalid, object, readOptions } from './api-validation.mjs'

export function articleApi(db, requireAuth) {
  const api = Router()
  const articles = db.collection('articles')
  const users = db.collection('users')
  const transaction = operation => db.client.withSession(session => session.withTransaction(() => operation(session)))
  const validateAuthors = async (documents, session) => {
    const ids = [...new Set(documents.map(doc => doc.authorId).filter(value => value !== undefined))]
    if (ids.length && await users.countDocuments({ _id: { $in: ids } }, { session }) !== ids.length)
      throw invalid('Укажите ID существующего автора')
  }
  const sendOne = (res, result) => {
    if (!(result.matchedCount ?? result.deletedCount))
      return res.status(404).json({ error: 'Статья не найдена' })
    return res.json(result.deletedCount === undefined
      ? { matchedCount: result.matchedCount, modifiedCount: result.modifiedCount } : { deletedCount: result.deletedCount })
  }
  const body = [
    (req, res, next) => req.is('application/json') ? next() : res.status(415).json({ error: 'Нужен Content-Type application/json' }),
    json({ limit: '3mb' })
  ]
  api.get('/', async (req, res) => {
    const { filter, projection, skip, limit } = readOptions(req.query)
    const data = await articles.find(filter, { projection }).sort({ _id: 1 }).skip(skip).limit(limit).toArray()
    res.json({ data, limit, skip })
  })
  api.get('/:id', async (req, res) => {
    const result = await articles.findOne({ _id: id(req.params.id) })
    return result ? res.json(result) : res.status(404).json({ error: 'Статья не найдена' })
  })
  api.use(requireAuth)
  api.post('/', body, async (req, res) => {
    const document = article(req.body)
    await validateAuthors([document])
    const { insertedId } = await articles.insertOne(document)
    res.status(201).location('/api/articles/' + insertedId).json({ insertedId })
  })
  api.post('/bulk', body, async (req, res) => {
    if (!Array.isArray(req.body) || !req.body.length || req.body.length > 100)
      throw invalid('Передайте массив из 1–100 статей')
    const documents = req.body.map(value => article(value))
    const result = await transaction(async session => {
      await validateAuthors(documents, session)
      return articles.insertMany(documents, { session })
    })
    res.status(201).json({ insertedCount: result.insertedCount, insertedIds: Object.values(result.insertedIds) })
  })
  api.patch('/bulk', body, async (req, res) => {
    object(req.body, ['filter', 'changes'])
    const filter = filterBy(req.body.filter)
    const changes = article(req.body.changes, true)
    const { matchedCount, modifiedCount } = await transaction(async session => {
      await validateAuthors([changes], session)
      return articles.updateMany(filter, { $set: changes }, { session })
    })
    res.json({ matchedCount, modifiedCount })
  })
  api.delete('/bulk', body, async (req, res) => {
    object(req.body, ['filter'])
    const filter = filterBy(req.body.filter)
    const { deletedCount } = await transaction(session => articles.deleteMany(filter, { session }))
    res.json({ deletedCount })
  })
  api.patch('/:id', body, async (req, res) => {
    const filter = { _id: id(req.params.id) }
    const changes = article(req.body, true)
    await validateAuthors([changes])
    sendOne(res, await articles.updateOne(filter, { $set: changes }))
  })
  api.put('/:id', body, async (req, res) => {
    const filter = { _id: id(req.params.id) }
    const document = article(req.body)
    await validateAuthors([document])
    sendOne(res, await articles.replaceOne(filter, document))
  })
  api.delete('/:id', async (req, res) => sendOne(res, await articles.deleteOne({ _id: id(req.params.id) })))
  api.use((error, req, res, next) => {
    if (error.code === 11000 && !res.headersSent)
      return res.status(409).json({ error: 'Значение уникального поля уже занято' })
    next(error)
  })
  return api
}
