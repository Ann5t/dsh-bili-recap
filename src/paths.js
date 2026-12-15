import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/** Resolve DSH's home directory using the same rule as the host. */
export function dshHome(env = process.env) {
  const value = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  return resolve(value || join(homedir(), '.dsh'))
}

/** Plugin-owned durable/cache locations. */
export function pluginPaths(env = process.env) {
  const home = dshHome(env)
  return {
    home,
    data: join(home, 'data', 'dsh-bili-recap'),
    cache: join(home, 'cache', 'dsh-bili-recap'),
  }
}
