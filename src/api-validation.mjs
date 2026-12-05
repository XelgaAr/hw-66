import { ObjectId } from 'mongodb'

const textLengths = { title: 180, content: 20000, summary: 500, topic: 100 }
const writable = [...Object.keys(textLengths), 'authorId', 'date']
const readable = ['_id', ...writable, 'image', 'alt', 'credit', 'source']
export const invalid = message => Object.assign(new Error(message), { status: 400 })

export function object(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key)))
    throw invalid('Проверьте тип объекта и допустимые поля')
}

export function id(value) {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value))
    throw invalid('ID статьи должен содержать 24 шестнадцатеричных символа')
  return new ObjectId(value)
}

export function article(value, partial = false) {
  object(value, writable)
  const result = {}
  for (const [key, raw] of Object.entries(value)) {
    if (key === 'authorId') {
      if (!Number.isSafeInteger(raw) || raw <= 0)
        throw invalid('authorId должен быть положительным целым числом')
      result.authorId = raw
    } else if (key === 'date') {
      if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw) ||
        !Number.isFinite(Date.parse(raw)) || new Date(raw).toISOString().slice(0, 10) !== raw)
        throw invalid('date должна быть календарной датой YYYY-MM-DD')
      result.date = raw
    } else {
      if (typeof raw !== 'string' || !raw.trim() || raw.trim().length > textLengths[key])
        throw invalid(`Поле ${key}: непустая строка до ${textLengths[key]} символов`)
      result[key] = raw.trim()
    }
  }
  if (partial ? !Object.keys(result).length : !result.title || !result.content)
    throw invalid(partial ? 'Укажите поля для обновления' : 'Обязательны title и content')
  return result
}

const filters = ['ids', 'topic', 'authorId']
export function filterBy(value) {
  object(value, filters)
  const filter = {}
  if (value.ids !== undefined) {
    if (!Array.isArray(value.ids) || !value.ids.length || value.ids.length > 100)
      throw invalid('В ids должно быть от 1 до 100 идентификаторов')
    filter._id = { $in: value.ids.map(id) }
  }
  if (value.topic !== undefined)
    filter.topic = article({ topic: value.topic }, true).topic
  if (value.authorId !== undefined)
    filter.authorId = article({ authorId: value.authorId }, true).authorId
  return filter
}

export function readOptions(query) {
  object(query, [...filters, 'fields', 'exclude', 'skip', 'limit'])
  if (Object.values(query).some(value => typeof value !== 'string'))
    throw invalid('Каждый параметр запроса указывается один раз')
  const filter = filterBy({
    ids: query.ids?.split(','), topic: query.topic,
    authorId: query.authorId === undefined ? undefined : /^\d+$/.test(query.authorId) ? Number(query.authorId) : NaN
  })
  const limit = query.limit ?? '20'
  const skip = query.skip ?? '0'
  if (!/^\d+$/.test(limit) || +limit < 1 || +limit > 100 || !/^\d+$/.test(skip) || +skip > 100000)
    throw invalid('limit должен быть от 1 до 100, skip — от 0 до 100000')
  if (query.fields !== undefined && query.exclude !== undefined)
    throw invalid('Укажите либо fields, либо exclude')
  const selection = query.fields ?? query.exclude
  let projection
  if (selection !== undefined) {
    const names = selection.split(',')
    if (names.some(name => !readable.includes(name)))
      throw invalid('В проекции указано неизвестное поле')
    const include = query.fields !== undefined
    projection = Object.fromEntries(names.map(name => [name, include ? 1 : 0]))
    if (include && !names.includes('_id'))
      projection._id = 0
  }
  return { filter, projection, limit: +limit, skip: +skip }
}
