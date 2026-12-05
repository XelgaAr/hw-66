import { createDemoDatabase } from './demo-db.mjs'
import { seed } from '../src/models/catalog.mjs'
import { serve } from '../src/listen.mjs'

const { db, close } = await createDemoDatabase()
try { await seed(db) } catch (error) { await close(); throw error }
await serve(db, { databasePath: ':memory:' }, close)
