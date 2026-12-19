import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import pkg from '../package.json' with { type: 'json' }
import { releaseInfo, verifyPublished } from './npm-release.mjs'

const { filename, tag } = releaseInfo(pkg)
const local = await readFile(new URL('../dist/' + filename, import.meta.url))
await verifyPublished(pkg, local, fetch, async (reason, attempt) => {
  if (reason === 'download timeout') console.log('npm download timed out. Retrying once in 15 seconds…')
  else if (attempt === 0)
    console.log(`npm reports ${reason}. Retrying up to 20 times at 15 second intervals…`)
  await delay(15000)
})
console.log(`${pkg.name}@${pkg.version} (${tag}) · npm metadata and download match ${filename}`)
