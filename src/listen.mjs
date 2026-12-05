import { once } from 'node:events'
import { createApp } from './server.mjs'

export async function serve(db, options, closeDatabase) {
  let app
  try {
    app = createApp(db, options)
    const server = app.listen(Number(process.env.PORT ?? 3000))
    await once(server, 'listening')
    console.log('Журнал: http://localhost:' + server.address().port + '/articles')
    let closing = false
    const stop = () => {
      if (closing) return
      closing = true
      server.close(async () => {
        app.auth.close()
        await closeDatabase()
      })
    }
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  } catch (error) {
    app?.auth?.close()
    await closeDatabase()
    throw error
  }
}
