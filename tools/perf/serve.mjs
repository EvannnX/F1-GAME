// Static server for local performance checks. Mirrors production: gzip for text, raw bytes for binaries.
import http from 'node:http'
import { createReadStream, promises as fs } from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const root = path.resolve(process.argv[2] ?? 'pages-build212')
const port = Number(process.argv[3] ?? 8812)
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json',
  '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4',
}
const GZIPPED = new Set(['.html', '.js', '.json', '.css', '.svg'])

http.createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const file = path.join(root, pathname.endsWith('/') ? `${pathname}index.html` : pathname)
    if (!file.startsWith(root)) return res.writeHead(403).end()
    const { size } = await fs.stat(file)
    const ext = path.extname(file)
    const headers = { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': 'no-cache' }
    if (GZIPPED.has(ext)) {
      res.writeHead(200, { ...headers, 'content-encoding': 'gzip' })
      return createReadStream(file).pipe(zlib.createGzip({ level: 6 })).pipe(res)
    }
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '')
    if (range) {
      const start = Number(range[1])
      const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
      res.writeHead(206, { ...headers, 'accept-ranges': 'bytes', 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${size}` })
      return createReadStream(file, { start, end }).pipe(res)
    }
    res.writeHead(200, { ...headers, 'accept-ranges': 'bytes', 'content-length': size })
    createReadStream(file).pipe(res)
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' ? 404 : 500).end()
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port} -> ${root}`))
