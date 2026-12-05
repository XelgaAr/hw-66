import { MongoClient, ServerApiVersion } from 'mongodb'

export async function connect(uri = process.env.MONGODB_URI, name = process.env.MONGODB_DB ?? 'zenit') {
  if (!uri) throw new Error('Укажите MONGODB_URI в .env или используйте npm run demo')
  const client = new MongoClient(uri, {
    serverApi: { version: ServerApiVersion.v1 }, serverSelectionTimeoutMS: 10000
  })
  try {
    await client.connect()
    const db = client.db(name)
    await db.command({ ping: 1 })
    return { client, db }
  } catch (error) {
    await client.close()
    throw error
  }
}
