import { ObjectId } from 'mongodb'

export const contributors = [
  { _id: 1, name: 'София Левина', email: 'sofia@example.org', role: 'Автор рубрики о Луне', bio: 'Сравнивает лунные карты с тем, что можно увидеть в бинокль. Пишет о рельефе, свете и истории лунных наблюдений.' },
  { _id: 2, name: 'Марк Орлов', email: 'mark@example.org', role: 'Обозреватель космических миссий', bio: 'Работает с открытыми архивами межпланетных станций. Больше всего его интересует, что можно узнать о планете по одному кадру.' },
  { _id: 3, name: 'Анна Котова', email: 'anna@example.org', role: 'Автор рубрики о Марсе', bio: 'Изучает следы ветра на спутниковых фотографиях. Пишет о сходстве земных и марсианских ландшафтов.' }
]

export const observations = [
  {
    _id: new ObjectId('660000000000000000000001'), title: 'Два цвета Луны', authorId: 1, topic: 'Луна', date: '2026-04-18',
    summary: 'Светлые материки и тёмные моря видны даже без телескопа. Откуда взялся этот рисунок?',
    content: 'На диске полной Луны хорошо заметны тёмные области. Первые наблюдатели называли их морями, и это название закрепилось на картах. В телескоп видно, что их поверхность гораздо ровнее окружающих светлых областей.\n\nТёмные равнины сложены базальтом. В далёком прошлом лава заполняла низины и остывала, сглаживая рельеф. Светлые материки сложены другими породами; на их поверхности сохранилось множество ударных кратеров.\n\nСравните полную Луну с первой четвертью. Во время полнолуния особенно хорошо различаются оттенки пород. Вдоль границы дня и ночи при боковом освещении легче разглядеть валы кратеров и тени от гор.',
    image: 'moon', alt: 'Полный лунный диск с тёмными морями и светлыми материками',
    credit: 'NASA / GSFC / Arizona State University', source: 'https://science.nasa.gov/resource/lunar-near-side/'
  },
  {
    _id: new ObjectId('660000000000000000000002'), title: 'Кольца с ребра', authorId: 2, topic: 'Сатурн', date: '2026-04-12',
    summary: 'На снимке «Кассини» кольца Сатурна превращаются в тонкую полосу над облаками.',
    content: 'Яркая линия почти разрезает кадр пополам. Это кольца Сатурна, снятые станцией «Кассини» с точки чуть выше их освещённой плоскости. Из-за ракурса широкая система колец кажется тонкой.\n\nФоном служат облака самой планеты. По одному такому изображению трудно судить о размерах колец: для этого важны положение камеры и угол съёмки. Если сравнить его с видами сверху, знакомые промежутки между кольцами снова становятся различимыми.',
    image: 'rings', alt: 'Светлая полоса колец на фоне облаков Сатурна',
    credit: 'NASA / JPL / Space Science Institute', source: 'https://science.nasa.gov/resource/bright-slice/'
  },
  {
    _id: new ObjectId('660000000000000000000003'), title: 'Ветер оставляет след', authorId: 3, topic: 'Марс', date: '2026-04-04',
    summary: 'Северные дюны Марса сохраняют в песке рисунок местных ветров.',
    content: 'У северной полярной шапки Марса раскинулось поле дюн Олимпия. На снимке станции Mars Odyssey песчаные гряды местами образуют почти прямоугольный узор.\n\nТакую форму создают два преобладающих направления ветра. Песок накапливается на гребне и осыпается по более крутому склону. Сопоставляя ориентацию соседних гряд, можно обсуждать историю ветра даже там, где никогда не стояла метеостанция.',
    image: 'dunes', alt: 'Вид сверху на песчаные гряды марсианского поля Олимпия',
    credit: 'NASA / JPL-Caltech / Arizona State University', source: 'https://science.nasa.gov/photojournal/pj-olympia-undae-34/'
  }
]
export const articleId = value => /^[a-f0-9]{24}$/i.test(value) ? new ObjectId(value) :
  /^[1-3]$/.test(value) ? observations[Number(value) - 1]._id : null

const viewRow = ({ _id, ...fields }) => ({ ...fields, id: _id instanceof ObjectId ? _id.toHexString() : _id })
const listFields = { title: 1, summary: 1, authorId: 1, topic: 1, date: 1, image: 1, alt: 1 }

export function mongoCatalog(db) {
  const users = db.collection('users')
  const articles = db.collection('articles')
  return {
    async users() { return (await users.find().sort({ _id: 1 }).toArray()).map(viewRow) },
    async user(id) {
      const row = await users.findOne({ _id: id })
      return row && viewRow(row)
    },
    async articles(authorId) {
      const rows = await articles.find(authorId === undefined ? {} : { authorId }, { projection: listFields })
        .sort({ date: -1, _id: 1 }).toArray()
      return rows.map(viewRow)
    },
    async article(id) {
      const row = await articles.findOne({ _id: id })
      return row && viewRow(row)
    }
  }
}

export const seedCatalog = {
  users: () => contributors.map(viewRow),
  user: id => contributors.filter(row => row._id === id).map(viewRow)[0],
  articles: authorId => observations.filter(row => authorId === undefined || row.authorId === authorId).map(viewRow),
  article: id => observations.filter(row => row._id.equals(id)).map(viewRow)[0]
}

export async function seed(db) {
  for (const [collection, rows] of [['users', contributors], ['articles', observations]]) {
    const result = await db.collection(collection).bulkWrite(rows.map(({ _id, ...fields }) => ({
      updateOne: { filter: { _id }, update: { $setOnInsert: fields }, upsert: true }
    })))
    console.log(collection + ': добавлено ' + result.upsertedCount)
  }
}
