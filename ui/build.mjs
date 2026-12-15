import { transform } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
const { code } = await transform(await readFile('ui/reader.tsx', 'utf8'), {
  loader: 'tsx',
  target: 'es2022',
  legalComments: 'none',
})
const source = (await readFile('ui/client.js', 'utf8')).replaceAll('\r\n', '\n').trimEnd() + '\n'
await writeFile(
  'client.js',
  source.replace('/* reader */', () => code.replace(/^/gm, '    ').trimEnd()),
)
