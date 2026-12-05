import { connect } from '../src/db.mjs'
import { seed } from '../src/models/catalog.mjs'

const { client, db } = await connect()
try { await seed(db) } finally { await client.close() }
