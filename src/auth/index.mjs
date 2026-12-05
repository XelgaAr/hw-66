import { join } from 'node:path'
import session from 'express-session'
import { Passport } from 'passport'
import { Strategy as LocalStrategy } from 'passport-local'
import { openAuthStorage } from './storage.mjs'

const wantsJson = req => req.originalUrl.startsWith('/api/') || req.is('application/json') || req.get('accept')?.includes('application/json')
const fault = (status, message) => Object.assign(new Error(message), { status })

export const requireAuth = (req, res, next) => req.isAuthenticated() ? next() :
  wantsJson(req) ? res.status(401).json({ error: 'Войдите, чтобы открыть эту страницу' }) : res.redirect(303, '/login')

export function setupAuth(app, options = {}) {
  const production = process.env.NODE_ENV === 'production'
  const secret = options.secret ?? process.env.SESSION_SECRET
  if (production && (!secret || Buffer.byteLength(secret) < 32))
    throw new Error('Для production задайте SESSION_SECRET длиной от 32 байт')
  const secure = production || (options.secure ?? process.env.COOKIE_SECURE === 'true')
  const cookieName = options.cookieName ?? 'zenit66.sid'
  const ttl = 7 * 24 * 60 * 60 * 1000
  const storage = openAuthStorage(options.databasePath ?? process.env.AUTH_DB ?? join(import.meta.dirname, '../../data/auth.sqlite'), ttl)
  const passport = new Passport()
  if (options.trustProxy ?? process.env.TRUST_PROXY === '1') app.set('trust proxy', 1)
  app.use(session({
    name: cookieName, secret: secret ?? storage.secret, store: storage.store,
    resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, secure, sameSite: 'lax', maxAge: ttl, path: '/' }
  }))
  passport.use(new LocalStrategy({ usernameField: 'email', passwordField: 'password' }, (email, password, done) =>
    storage.verify(email, password).then(user => done(null, user), done)))
  passport.serializeUser((user, done) => done(null, user.id))
  passport.deserializeUser((id, done) => {
    try { done(null, storage.getUser(id) ?? false) } catch (error) { done(error) }
  })
  app.use(passport.initialize(), passport.session())
  app.use((req, res, next) => {
    res.locals.currentUser = req.user ?? null
    next()
  })
  const page = (res, kind, data = {}) => res.render('auth/form.ejs', {
    title: kind === 'register' ? 'Регистрация' : 'Вход', section: 'auth', kind, email: '', name: '', error: '', ...data
  })
  const validate = (req, res, next) => {
    const { email, password, name } = req.body ?? {}
    if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email.trim()) ||
      typeof password !== 'string' || password.length < 12 || password.length > 128 ||
      (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 80)))
      return next(fault(400, 'Укажите email и пароль от 12 до 128 символов. Имя — до 80 символов.'))
    req.body.email = email.trim().toLowerCase()
    next()
  }
  const sameOrigin = (req, res, next) => {
    const origin = req.get('Origin')
    if ((origin && origin !== req.protocol + '://' + req.get('host')) || req.get('Sec-Fetch-Site') === 'cross-site')
      return next(fault(403, 'Отправьте форму со страницы этого сайта'))
    next()
  }
  const login = (req, res, next, user, status) => req.login(user, error => {
    if (error) return next(error)
    return wantsJson(req) ? res.status(status).json({ user }) : res.redirect(303, '/protected')
  })
  app.get(['/login', '/register'], (req, res) => req.isAuthenticated() ?
    res.redirect(303, '/protected') : page(res, req.path.slice(1)))
  app.post('/register', sameOrigin, validate, async (req, res, next) => {
    const { email, password } = req.body
    const user = await storage.register({ email, password, name: req.body.name?.trim() || email.split('@')[0] })
    if (!user) throw fault(409, 'Этот email уже зарегистрирован')
    login(req, res, next, user, 201)
  })
  app.post('/login', sameOrigin, validate, (req, res, next) =>
    passport.authenticate('local', (error, user) => {
      if (error) return next(error)
      if (!user) return next(fault(401, 'Неверный email или пароль'))
      login(req, res, next, user, 200)
    })(req, res, next))
  app.post('/logout', sameOrigin, (req, res, next) => req.logout(error => {
    if (error) return next(error)
    req.session.destroy(error => {
      if (error) return next(error)
      res.clearCookie(cookieName, { httpOnly: true, secure, sameSite: 'lax', path: '/' })
      return wantsJson(req) ? res.sendStatus(204) : res.redirect(303, '/login')
    })
  }))
  app.get('/protected', requireAuth, (req, res) => {
    res.set('Cache-Control', 'no-store')
    return wantsJson(req) ? res.json({ user: req.user }) :
      res.render('auth/protected.ejs', { title: 'Личный кабинет', section: 'auth' })
  })
  app.use((error, req, res, next) => {
    if (!['/register', '/login'].includes(req.path) || wantsJson(req) || !error.status) return next(error)
    page(res.status(error.status), req.path.slice(1), {
      email: typeof req.body?.email === 'string' ? req.body.email : '',
      name: typeof req.body?.name === 'string' ? req.body.name : '', error: error.message
    })
  })
  return storage
}
