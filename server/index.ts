import { createApp } from './http.ts'
const port=Number(process.env.JHB_HARNESS_PORT||4183)
const service=await createApp({dev:process.argv.includes('--dev')})
const server=service.app.listen(port,'127.0.0.1',()=>{
  console.log('美号网 · Harness · AI 数字员工工作台  http://127.0.0.1:'+port)
})
server.on('error',err=>{console.error(err.message);service.close();process.exitCode=1})
function shutdown(){server.close(()=>{service.close()});server.closeIdleConnections()}
process.once('SIGINT',shutdown)
process.once('SIGTERM',shutdown)

