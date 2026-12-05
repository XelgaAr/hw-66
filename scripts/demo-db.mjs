import { resolve } from 'node:path'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { connect } from '../src/db.mjs'

export async function createDemoDatabase() {
  const instance = await MongoMemoryReplSet.create({
    binary: {
      version: process.env.MONGOMS_VERSION ?? '7.0.48',
      downloadDir: process.env.MONGOMS_DOWNLOAD_DIR ?? resolve(import.meta.dirname, '../.cache/mongodb')
    },
    replSet: { count: 1, storageEngine: 'wiredTiger', args: process.platform === 'win32' ? [] : ['--nounixsocket'] }
  })
  try {
    const { client, db } = await connect(instance.getUri(), 'zenit_demo')
    return { client, db, async close() {
      try { await client.close() } finally { await instance.stop() }
    } }
  } catch (error) {
    await instance.stop()
    throw error
  }
}
