import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
const source = await readFile('ui/client.js', 'utf8')
const reader = await readFile('ui/reader.tsx', 'utf8')
if (source.split('/* reader */').length !== 2) throw Error('Expected one reader insertion point')
await build({
  stdin: {
    contents:
      "import {recapForTurn} from './ui/recap-turn.js'\n" + source.replace('/* reader */', () => reader),
    loader: 'tsx',
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  legalComments: 'none',
  outfile: 'client.js',
})
