import { startBackend } from './startBackend'

await startBackend(undefined, Bun.env, 'debug')
