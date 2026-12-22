import { createServer } from 'node:http'
import { handleRequest, origin } from './lib/handler.js'

createServer(handleRequest).listen(Number(origin.port || 80), '127.0.0.1', () => {
  console.log('Ruang Drive berjalan di ' + origin.origin)
})
