import express from 'express'
import { join } from 'node:path'
import { MongoError } from 'mongodb'
import { articleApi } from './api.mjs'
import { workbenchPage } from './workbench.mjs'
import { setupAuth, requireAuth } from './auth/index.mjs'
import { setupRoutes } from './routes/router.mjs'

const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
export function createApp(db, options = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.set('view engine', 'ejs')
  app.set('views', join(import.meta.dirname, 'views'))
  Object.assign(app.locals, {
    root: '/', currentUser: null, staticSite: options.auth === false,
    dateLabel: iso => Number.isNaN(Date.parse(iso)) ? '' : dateFormat.format(new Date(iso)),
    initials: name => name.split(/\s+/u).slice(0, 2).map(part => [...part][0]).join('')
  })
  app.use('/assets', express.static(join(import.meta.dirname, 'public')))
  app.use(['/register', '/login', '/logout'], express.json({ limit: '16kb' }), express.urlencoded({ extended: false, limit: '16kb' }))
  if (options.auth !== false) app.auth = setupAuth(app, options)
  if (db) {
    app.get('/workbench', async (req, res) => res.render('workbench.ejs', await workbenchPage()))
    app.use('/api/articles', articleApi(db, requireAuth))
    setupRoutes(app, db)
  }
  app.use((req, res, next) => next(Object.assign(new Error('Страница не найдена'), { status: 404 })))
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    const status = error.status ?? (error instanceof MongoError ? 503 : 500)
    const title = status === 503 ? 'База данных временно недоступна' :
      status >= 500 ? 'Ошибка сервера' : error.type === 'entity.parse.failed' ? 'Некорректный JSON' : error.message
    res.status(status)
    if (req.originalUrl.startsWith('/api/') || req.is('application/json') || req.get('accept')?.includes('application/json'))
      return res.json({ error: title })
    res.render('error.ejs', { title, status, section: '' })
  })
  return app
}
