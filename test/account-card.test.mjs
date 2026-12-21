import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { runInNewContext } from 'node:vm'

const bundle = await readFile(new URL('../client.js', import.meta.url), 'utf8')
const saved = { configured: true, writable: true }
const empty = { configured: false, writable: true }

// Drive the shipped slot components. Each mount owns its hooks and effect cleanups.
function client(items = [], localStorage) {
  const slots = {}
  const requests = []
  const mounted = new Set()
  let cells, index
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children: children.flat(Infinity) }),
    useRef: (current) => (cells[index++] ??= { current }),
    useState(initial) {
      const cell = (cells[index++] ??= { value: initial })
      return [cell.value, (v) => (cell.value = typeof v === 'function' ? v(cell.value) : v)]
    },
    useEffect(effect, deps) {
      const i = index++
      const prev = cells[i]
      if (prev && deps.every((value, j) => Object.is(value, prev.deps[j]))) return
      prev?.cleanup?.()
      cells[i] = { deps, cleanup: effect() }
    },
    useLayoutEffect() {},
  }
  function load({ factory }) {
    factory(() => react).apply({
      effect() {},
      inject() {},
      locale: { bind: () => () => '' },
      slots: {
        inject: (_, register) => register(),
        register: ({ name }, component) => (slots[name] = component),
      },
    })
  }
  function fetch(url, init) {
    const path = url.replace('/api/bili-recap/', '')
    if (path === 'history') return Response.json({ items })
    const { promise, resolve } = Promise.withResolvers()
    requests.push({ path, init, resolve })
    return promise
  }
  runInNewContext(bundle, {
    window: { __ModuleLoader__: { load }, confirm: () => true },
    document: new globalThis.EventTarget(),
    localStorage,
    fetch,
  })
  const flatten = (node) => [node, ...(node?.children ?? []).flatMap(flatten)]
  function mount({ type, props }) {
    const hooks = []
    let nodes
    function render() {
      cells = hooks
      index = 0
      nodes = flatten(type(props))
    }
    mounted.add(render)
    render()
    return {
      render,
      find: (predicate) => nodes.find(predicate),
      click(label) {
        render()
        const button = nodes.find((n) => n?.type === 'button' && n.children.includes(label))
        assert.ok(button && !button.props.disabled, label)
        button.props.onClick()
        render()
      },
      status: () => nodes.find((n) => n?.props?.role === 'status' && n.type === 'span')?.children[0],
      unmount() {
        mounted.delete(render)
        for (const hook of hooks) hook.cleanup?.()
      },
    }
  }
  const settings = slots['plugins.bundle.config']
  const history = mount(slots.main({}).children.find((n) => typeof n.type === 'function'))
  const account = () => history.find((n) => n?.type === settings)
  assert.equal(account(), undefined)
  return {
    history,
    requests,
    async reply(path, cookie, status = 200) {
      const i = requests.findIndex((r) => r.path === path)
      assert.notEqual(i, -1, path)
      const [request] = requests.splice(i, 1)
      request.resolve(Response.json({ cookie }, { status }))
      await setImmediate()
      for (const render of mounted) render()
    },
    settings: () => mount({ type: settings, props: {} }),
    open() {
      history.click('B站账号')
      return mount(account())
    },
    close(card) {
      history.click('B站账号')
      assert.equal(account(), undefined)
      card.unmount()
    },
  }
}

test('the library labels the chapter containing a pre-upgrade bookmark after rechaptering', async () => {
  const id = 'demo-p1__123-90000'
  const chapters = [8.85, 31.35, 46.55, 59.31, 63.68, 71.15].map((at, i) => ({ at, title: '乐段' + i }))
  const video = { id, readable: true, chapters, legacyStarts: [2.6, 34.15, 50, 68, 71.15] }
  const { history } = client([video], {
    getItem: (key) => (key === 'bili:' + id ? JSON.stringify({ anchor: 3 }) : null),
  })
  await setImmediate()
  history.render()
  const label = history.find((n) => n?.props?.className === 'br-hit')
  assert.equal(label.children.find((n) => n?.type === 'time').children[0], '01:03')
  assert.ok(label.children.includes('乐段4'))
})

test('the library checks sign-in only on opening the account or requesting another check', async () => {
  const ui = client()
  assert.equal(ui.requests.length, 0)
  const card = ui.open()
  await ui.reply('state', saved)
  for (const [login, label] of [
    ['expired', '登录已失效'],
    ['unknown', '暂时无法核验'],
    [null, '暂时无法核验'],
    ['valid', '已登录'],
  ]) {
    assert.equal(card.status(), '正在核验')
    assert.equal(ui.requests[0].init.method, 'POST')
    assert.equal(ui.requests[0].init.body, '{}')
    await ui.reply('cookie/check', { ...saved, login }, login ? 200 : 503)
    assert.equal(card.status(), label)
    assert.equal(ui.requests.length, 0)
    if (login !== 'valid') card.click('重新核验')
  }
  ui.close(card)
  assert.equal(ui.requests.length, 0)
})

function save(card) {
  card.find((n) => n?.props?.type === 'password').props.onChange({ target: { value: 'private-fixture' } })
  card.click('保存 Cookie')
}

test('a check started before a replacement cannot mark the new login expired', async () => {
  const ui = client()
  const card = ui.open()
  await ui.reply('state', saved)
  card.click('更换 Cookie')
  save(card)
  await ui.reply('cookie', saved)
  await ui.reply('cookie/check', { ...saved, login: 'expired' })
  assert.equal(card.status(), '正在核验')
  await ui.reply('cookie/check', { ...saved, login: 'valid' })
  assert.equal(card.status(), '已登录')
})

test('reopening before a save finishes picks up the new login even after a late state response', async () => {
  const ui = client()
  const first = ui.open()
  await ui.reply('state', empty)
  first.click('配置 B 站账号')
  save(first)
  ui.close(first)
  const next = ui.open()
  await ui.reply('cookie', saved)
  await ui.reply('state', empty)
  assert.equal(next.status(), '正在核验')
  await ui.reply('cookie/check', { ...saved, login: 'valid' })
  assert.equal(next.status(), '已登录')
  assert.equal(
    next.find((n) => n?.props?.value === 'private-fixture'),
    undefined,
  )
})

test('a delayed clear updates settings and a reopened library card, invalidating older checks', async () => {
  const ui = client()
  const settings = ui.settings()
  const card = ui.open()
  await ui.reply('state', saved)
  await ui.reply('state', saved)
  assert.ok(ui.requests.length)
  card.click('清除 Cookie')
  ui.close(card)
  const next = ui.open()
  await ui.reply('state', saved)
  await ui.reply('cookie/clear', empty)
  assert.equal(next.status(), '未配置')
  for (const request of [...ui.requests]) await ui.reply(request.path, { ...saved, login: 'valid' })
  assert.equal(ui.requests.length, 0)
  assert.equal(settings.status(), '未配置')
  assert.equal(next.status(), '未配置')
})

test('a failed save unlocks both views and a retry checks the saved account only once', async () => {
  const ui = client()
  const settings = ui.settings()
  const card = ui.open()
  await ui.reply('state', empty)
  await ui.reply('state', empty)
  settings.click('配置 B 站账号')
  save(settings)
  card.render()
  const setup = () => card.find((n) => n?.type === 'button' && n.children.includes('配置 B 站账号'))
  assert.equal(setup().props.disabled, true)
  await ui.reply('cookie', undefined, 503)
  assert.equal(setup().props.disabled, false)
  settings.click('保存 Cookie')
  await ui.reply('cookie', saved)
  assert.equal(ui.requests.length, 1)
  await ui.reply('cookie/check', { ...saved, login: 'valid' })
  assert.equal(settings.status(), '已登录')
  assert.equal(card.status(), '已登录')
})
