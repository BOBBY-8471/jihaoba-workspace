import { build } from 'vite'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipSync, strToU8 } from 'fflate'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
process.env.SINGLE = '1'
const tmp = 'portable/build'
const review = process.argv.includes('--review')
await build({ logLevel: 'warn', mode: review ? 'review' : 'production' })
const file = '吉号吧工作台.html'
let html = await readFile(tmp + '/index.html', 'utf8')
const styles = html.match(/<link rel="stylesheet"[^>]*href="([^"]+)".*?>/)
const script = html.match(/<script type="module"[^>]*src="([^"]+)".*?><\/script>/)
const css = await readFile(path.join(tmp, styles[1]), 'utf8')
const code = await readFile(path.join(tmp, script[1]), 'utf8')
const logo = await readFile('src/logo.svg')
html = html.replace(
  /<link rel="icon"[^>]+>/,
  '<link rel="icon" href="data:image/svg+xml;base64,' + logo.toString('base64') + '">',
)
html = html
  .replace(styles[0], () => '<style>' + css + '</style>')
  .replace(
    script[0],
    () => '<script type="module">' + code.replaceAll(/<\/script/gi, '<\\/script') + '</script>',
  )
const deps = [
  'react',
  'react-dom',
  'react-router',
  'react-router-dom',
  '@remix-run/router',
  'scheduler',
  'lucide-react',
  'zustand',
  'fflate',
  'echarts',
  'zrender',
  'tslib',
  'tailwindcss',
]
let licenses = []
for (const dep of deps) {
  const prefix = 'node_modules/' + dep + '/'
  const fn = (await readdir(prefix)).find((s) => /^license(\.(txt|md))?$/i.test(s))
  if (fn) licenses.push(dep + '\n' + (await readFile(prefix + fn, 'utf8')))
  else console.warn('未找到许可', dep)
}
for (const font of ['Inter', 'NotoSansSC'])
  licenses.push(font + '\n' + (await readFile('public/' + font + '-OFL.txt', 'utf8')))
const notes = licenses.join('\n\n')
await mkdir('交付', { recursive: true })
if (!review) await writeFile('交付/第三方许可.txt', notes)
html = html.replace(
  '</body>',
  () =>
    '<template id="licenses">' +
    notes.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
    '</template></body>',
)
if (review) {
  const name = '交付/吉号吧工作台-平台分发预览.html'
  await writeFile(name, html)
  console.log(name)
  process.exit(0)
}
await writeFile('交付/' + file, html)
const instructions = await readFile('docs/使用说明.txt')
await writeFile('交付/使用说明.txt', instructions)
const files = {
  [file]: strToU8(html),
  '第三方许可.txt': strToU8(notes),
  '使用说明.txt': new Uint8Array(instructions),
}
await writeFile('交付/吉号吧工作台-演示包.zip', zipSync(files, { level: 7 }))
console.log('交付/' + file, Math.ceil(html.length / 1024) + ' KB')

// Use an explicit file list so no local databases, cached uploads or tests can enter the package.
const release = '交付/本机调度版'
const bundle = new Map()
const include = async (name, source = name) => bundle.set(name, new Uint8Array(await readFile(source)))
await include('第三方许可.txt', '交付/第三方许可.txt')
await include('使用说明.txt', '交付/使用说明.txt')
await include('吉号吧工作台.html', '交付/吉号吧工作台.html')
await include('启动本机调度版.cmd', '启动本地工作台.cmd')
await include('停止本机调度版.cmd', '停止本地工作台.cmd')
await include('tools/local.mjs')
const startCode = await readFile('tools/start.mjs', 'utf8')
const dedicated = startCode.replace('process.env.JHB_PORT || 5188', 'process.env.JHB_PORT || 5189')
if (startCode === dedicated) throw Error('请确认调度服务包的默认端口')
bundle.set('tools/start.mjs', strToU8(dedicated))
bundle.set(
  'package.json',
  strToU8(
    JSON.stringify(
      {
        name: 'jihaoba-local',
        private: true,
        version: '2.0.0',
        type: 'module',
        engines: { node: '>=24' },
        scripts: { start: 'node --experimental-strip-types tools/start.mjs' },
      },
      null,
      2,
    ),
  ),
)
for (const file of ['seed', 'planner', 'production', 'model', 'content', 'editorial', 'backup'])
  await include('src/' + file + '.ts')
for (const file of ['index.html', 'Inter-OFL.txt', 'NotoSansSC-OFL.txt']) await include('dist/' + file)
for (const asset of await readdir('dist/assets'))
  if (/^[A-Za-z0-9_-]+\.(js|css|svg|woff2|webp)$/.test(asset)) await include('dist/assets/' + asset)
const output = {}
for (const [name, bytes] of bundle) {
  const local = path.join(release, name)
  await mkdir(path.dirname(local), { recursive: true })
  await writeFile(local, bytes)
  output['吉号吧工作台/' + name] = bytes
}
const serverZip = zipSync(output, { level: 6 })
await writeFile('交付/吉号吧工作台-本机调度版.zip', serverZip)
console.log('交付/吉号吧工作台-本机调度版.zip', Math.ceil(serverZip.length / 1024), 'KB')
