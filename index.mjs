import { connect } from './src/db.mjs'
import { serve } from './src/listen.mjs'

try {
  const { db, client } = await connect()
  await serve(db, {}, () => client.close())
} catch (error) {
  console.error(process.env.MONGODB_URI ? 'Не удалось запустить сервер. Проверьте доступ к MongoDB, порт и параметры авторизации.' : error.message)
  process.exitCode = 1
}
