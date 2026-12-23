import { createMarketService } from './service.ts'
import { initialTask, platformIds } from './types.ts'

// The same runner can be invoked without launching Vite or the developer console.
const service = createMarketService()
try {
  const args = process.argv.slice(2)
  const analysis = args.includes('--deepseek') ? 'deepseek' : 'collect'
  const id = service.start({
    ...initialTask,
    analysis,
    sources: analysis === 'collect' ? platformIds : initialTask.sources,
    query:
      args
        .filter((a) => a !== '--deepseek')
        .join(' ')
        .trim() || initialTask.query,
  })
  const stop = () => {
    if (service.get(id)?.state === 'running') service.stop(id)
  }
  process.once('SIGINT', stop)
  await service.idle()
  process.off('SIGINT', stop)
  const report = service.get(id)!
  console.log(JSON.stringify(report, null, 2))
  if (report.state === 'failed' || report.state === 'stopped') process.exitCode = 1
} catch (err) {
  console.error((err as Error).message)
  process.exitCode = 1
} finally {
  await service.close()
}
