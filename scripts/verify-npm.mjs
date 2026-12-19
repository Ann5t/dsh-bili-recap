import { readFile } from 'node:fs/promises'
import pkg from '../package.json' with { type: 'json' }
import { releaseInfo, verifyPublished } from './npm-release.mjs'

const { filename, tag } = releaseInfo(pkg)
const local = await readFile(new URL('../dist/' + filename, import.meta.url))
await verifyPublished(pkg, local)
console.log(`${pkg.name}@${pkg.version} (${tag}) · npm metadata and download match ${filename}`)
