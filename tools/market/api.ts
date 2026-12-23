import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import { rootPath } from './types.ts'
import { config, info } from './agent.ts'
import { deepSeekKeys, KeyError } from './keys.ts'
import { MarketError, createMarketService } from './service.ts'
import type { MarketService } from './service.ts'

async function readBody(req: IncomingMessage) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? ''))
    throw new MarketError('需要 JSON 格式的参数。', 415)
  const buf: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 9600) throw new MarketError('请求内容过长。', 413)
    buf.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(buf).toString('utf8'))
  } catch {
    throw new MarketError('无法解析请求参数。')
  }
}

// Only mounted in local preview and Vite dev. No business API or workspace imports.
export function marketHandler(resolve: () => MarketService, keys = deepSeekKeys) {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url ?? ''
    if (!path.startsWith(rootPath)) return next()
    const route = path.slice(rootPath.length)
    const { method, headers, socket } = req
    const json = (data: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    try {
      const port = socket.localPort
      const same = ['127.0.0.1:' + port, 'localhost:' + port].includes(headers.host ?? '')
      if (
        !same ||
        !['127.0.0.1', '::ffff:127.0.0.1', '::1'].includes(socket.remoteAddress ?? '') ||
        (headers.origin && headers.origin !== 'http://' + headers.host) ||
        (headers['sec-fetch-site'] && !['same-origin', 'none'].includes(headers['sec-fetch-site'])) ||
        headers['x-jhb-market'] !== 'dev'
      )
        throw new MarketError('仅限本机开发者调试台访问。', 403)
      if (method === 'GET' && route === 'runtime') return json(info(keys.status()))
      if (method === 'POST' && route === 'key') {
        const body = await readBody(req)
        return json(await keys.manage(body, config.model))
      }
      if (method === 'GET' && route === 'runs') return json(resolve().index())
      if (method === 'POST' && route === 'captures')
        return json({ id: resolve().capture(await readBody(req)) }, 201)
      if (method === 'POST' && route === 'runs') {
        const body = await readBody(req)
        if (!body || typeof body !== 'object' || (body.from !== undefined && typeof body.from !== 'string'))
          throw new MarketError('任务参数不正确。')
        if (body.task?.analysis === 'deepseek' && body.confirmModel !== true)
          throw new MarketError('模型和所选联网工具可能产生费用，请单次确认。')
        return json({ id: resolve().start(body.task, body.from) }, 202)
      }
      const match = /^runs\/(MI-[a-f0-9-]{36})(?:\/(stop|shots\/(\d{1,3})))?$/.exec(route)
      if (match) {
        const [, id, action, image] = match
        if (method === 'GET' && !action) {
          const report = resolve().get(id)
          if (report) return json(report)
        }
        if (method === 'GET' && image) {
          const buffer = resolve().shot(id, Number(image))
          if (buffer) {
            res.writeHead(200, { 'Content-Type': 'image/jpeg' })
            res.end(buffer)
            return
          }
        }
        if (method === 'POST' && action === 'stop') {
          resolve().stop(id)
          return json({ id }, 202)
        }
      }
      throw new MarketError('未找到该记录或操作。', 404)
    } catch (err) {
      if (err instanceof MarketError || err instanceof KeyError) json({ error: err.message }, err.status)
      else json({ error: '本地运行服务暂不可用，请检查数据库和服务进程。' }, 500)
    }
  }
}

export function marketPlugin(): Plugin {
  function mount(server: ViteDevServer | PreviewServer) {
    let instance: MarketService | undefined
    server.middlewares.use(marketHandler(() => (instance ??= createMarketService())))
    server.httpServer?.once('close', () => {
      void instance?.close()
    })
  }
  return { name: 'jhb-local-market', apply: 'serve', configureServer: mount, configurePreviewServer: mount }
}
