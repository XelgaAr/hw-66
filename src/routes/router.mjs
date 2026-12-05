import { Router } from 'express'
import { pages } from '../controllers/pages.mjs'
import { mongoCatalog, articleId } from '../models/catalog.mjs'

export function setupRoutes(app, db) {
  const router = Router()
  const page = pages(mongoCatalog(db))
  const show = async (res, promise) => {
    const model = await promise
    return res.status(model.status ?? 200).render(model.view, model)
  }
  router.get('/', (req, res) => show(res, page.home()))
  for (const [resource, detail] of [['users', 'user'], ['articles', 'article']]) {
    const param = detail + 'Id'
    const convert = resource === 'articles' ? articleId : value =>
      /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null
    router.get('/' + resource, (req, res) => show(res, page[resource]()))
    router.param(param, (req, res, next, value) => {
      req.recordId = convert(value)
      next()
    })
    router.get('/' + resource + '/:' + param, (req, res) => show(res, page[detail](req.recordId)))
  }
  app.use(router)
}
