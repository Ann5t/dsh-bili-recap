// Shared by the library and the offline file. Both functions are serialized without imports.
export function readingPosition(state, starts, legacyStarts) {
  if (!state || !starts.length) return state
  const old = state.starts ?? legacyStarts
  if (!Array.isArray(old) || !old.length) return state
  if (old.length === starts.length && old.every((at, i) => at === starts[i])) return state
  const expanded = new Set(old.filter((_, i) => state.open?.[i]))
  const open = starts.map((at) => expanded.has(at))
  if (state.anchor === 'raw') return { ...state, open }
  const at = old[state.anchor]
  if (!Number.isFinite(at)) return { ...state, open, scroll: 0, anchor: undefined }
  // Chapters can be arranged by topic. Choose the last start in time at or before the saved instant.
  let anchor = 0
  for (const [i, time] of starts.entries()) {
    if (starts[anchor] > at ? time < starts[anchor] : time <= at && time > starts[anchor]) anchor = i
  }
  if (state.open?.[state.anchor]) open[anchor] = true
  return { ...state, anchor, open, offset: 48, scroll: 0 }
}

export function initReader(key, starts, legacyStarts, resolvePosition) {
  const w = globalThis
  const { document: doc, parent } = w
  const embedded = parent !== w
  const one = (q) => doc.querySelector(q)
  const all = (q) => [...doc.querySelectorAll(q)]
  const more = one('#more'),
    raw = one('#raw')
  const rows = all('details[data-index]'),
    sections = all('section[data-index]')
  const toggle = one('#expand'),
    pick = one('#pick'),
    zoom = one('dialog'),
    menu = one('#jump')
  let previous,
    timer,
    restoring = false,
    canInsert = true,
    seq = 0
  const pending = new Map()
  function label() {
    if (toggle)
      toggle.textContent = rows.every((row) => row.hidden || row.open) ? '收起全部讲解' : '展开全部讲解'
  }
  if (toggle)
    toggle.onclick = () => {
      const open = !rows.every((row) => row.hidden || row.open)
      rows.forEach((row) => {
        if (!row.hidden) row.open = open
      })
      label()
    }
  w.onbeforeprint = () => {
    if (previous) return
    clearTimeout(timer)
    previous = [more, ...rows].filter(Boolean).map((el) => [el, el.open])
    previous.forEach(([el]) => (el.open = true))
  }
  w.onafterprint = () => {
    previous?.forEach(([el, open]) => (el.open = open))
    previous = null
  }
  function quote(button, text) {
    if (button.disabled) return
    const token = ++seq
    if (button === pick) {
      pick.hidden = true
      w.getSelection()?.removeAllRanges()
      parent.postMessage({ key, quote: text, token }, '*')
      return
    }
    button.disabled = true
    const original = button.textContent
    const reset = () => {
      pending.delete(token)
      button.disabled = false
      button.textContent = original
    }
    pending.set(token, button)
    parent.postMessage({ key, quote: text, token }, '*')
    setTimeout(reset, 2500)
    pick.hidden = true
  }
  function linkText(node) {
    const link = node.closest('section[data-index]')?.querySelector('h2 a')
    return link ? link.textContent + ' · ' : ''
  }
  function source(node) {
    const link = node.closest('section[data-index]')?.querySelector('h2 a')
    return link ? '\n' + link.href : ''
  }
  all('article img,#raw img').forEach((img) => {
    img.tabIndex = 0
    img.setAttribute('role', 'button')
    img.setAttribute('aria-label', '放大画面 ' + img.alt)
    img.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        img.click()
      }
    }
    img.onclick = () => {
      zoom.firstChild.src = img.src
      zoom.firstChild.alt = img.alt
      zoom.showModal()
    }
    if (!embedded) return
    const button = doc.createElement('button')
    button.textContent = '引用画面'
    button.className = 'quote frame-quote'
    const stamp = img.alt.match(/^(?:(\d+):)?(\d+):(\d+)(?:\s|$)/)
    if (stamp) button.title = stamp[0].trim() + ' · ' + img.alt.slice(stamp[0].length)
    const url = new URL(one('#source').href)
    if (stamp)
      url.searchParams.set(
        't',
        String(Number(stamp[1] || 0) * 3600 + Number(stamp[2]) * 60 + Number(stamp[3])),
      )
    button.onclick = () =>
      quote(
        button,
        (stamp ? stamp[0].trim() + ' · 画面 · ' + img.alt.slice(stamp[0].length) : '画面 · ' + img.alt) +
          (stamp ? '\n' + url.href : source(img)),
      )
    const caption = img.closest('figure')?.querySelector('figcaption')
    if (caption) caption.append(button)
    else img.after(button)
  })
  const scale = one('#scale')
  zoom.onclick = (e) => {
    if (e.target === scale) {
      const large = zoom.classList.toggle('large')
      scale.textContent = large ? '适应窗口' : '放大'
      if (!large) zoom.scrollTo(0, 0)
    } else zoom.close()
  }
  zoom.onclose = () => {
    zoom.classList.remove('large')
    scale.textContent = '放大'
  }
  if (embedded) {
    doc.body.className = 'embedded'
    all('.chapter-quote').forEach(
      (button) =>
        (button.onclick = () => {
          const section = button.closest('section')
          const title = section.querySelector('h2 span').textContent
          const excerpt = section.querySelector('.brief')?.textContent.trim()
          quote(button, linkText(button) + title + '\n摘录 · ' + (excerpt || title) + source(button))
        }),
    )
    let range
    function placePick() {
      const bounds = range.getBoundingClientRect()
      if (bounds.bottom <= 0 || bounds.top >= w.innerHeight) {
        pick.hidden = true
        return
      }
      const height = pick.offsetHeight
      const y = bounds.top > height + 8 ? bounds.top - height - 6 : bounds.bottom + 6
      pick.style.left = Math.max(4, Math.min(w.innerWidth - pick.offsetWidth - 6, bounds.left)) + 'px'
      pick.style.top = Math.max(4, Math.min(w.innerHeight - height - 4, y)) + 'px'
    }
    // Native text selections can originate from a keyboard, a mouse or touch.
    // Preserve the selected range when Tab moves focus to the floating action.
    pick.onmousedown = (e) => e.preventDefault()
    doc.onselectionchange = () => {
      if (doc.activeElement === pick && !pick.hidden) return
      const selection = w.getSelection()
      const value = selection?.toString().trim()
      const node = selection?.anchorNode?.parentElement
      pick.hidden = !value || !node || !selection.rangeCount || !!node.closest('button,select,dialog')
      if (pick.hidden) return
      range = selection.getRangeAt(0).cloneRange()
      pick.textContent = canInsert ? '引用选文' : '复制选文'
      placePick()
      pick.onclick = () =>
        quote(
          pick,
          linkText(node) + value + source(node) + '\n' + (node.closest('#raw') ? '原始材料' : '总结选文'),
        )
    }
    doc.onkeydown = (e) => {
      if (pick.hidden) return
      if (e.key === 'Escape') {
        e.preventDefault()
        pick.hidden = true
        w.getSelection()?.removeAllRanges()
      } else if (e.key === 'Tab' && !e.shiftKey && doc.activeElement !== pick) {
        e.preventDefault()
        pick.focus({ preventScroll: true })
      }
    }
    const reposition = () => {
      if (range && !pick.hidden) placePick()
    }
    w.addEventListener('scroll', reposition)
    w.addEventListener('resize', reposition)
  }
  // Near the end, the browser can stop short of aligning the requested chapter.
  // Keep its intended offset through delayed scroll and toggle events until the page moves.
  let destination
  function persist() {
    if (previous || restoring) return
    timer = undefined
    const anchor =
      destination?.anchor ??
      [...sections, raw].findLast((el) => el?.getClientRects().length && el.getBoundingClientRect().top <= 66)
    const state = {
      more: more?.open,
      raw: raw?.open,
      scroll: w.scrollY,
      open: rows.map((r) => r.open),
      starts,
    }
    if (embedded && doc.body.classList.contains('from-chat')) state.intro = one('#overview')?.open
    if (anchor) {
      state.anchor = anchor === raw ? 'raw' : sections.indexOf(anchor)
      state.offset = destination?.offset ?? anchor.getBoundingClientRect().top
    }
    if (embedded) parent.postMessage({ key, state }, '*')
    else
      try {
        w.localStorage.setItem(key, JSON.stringify(state))
      } catch {}
  }
  function save() {
    clearTimeout(timer)
    if (previous || restoring) return
    if (destination?.scroll !== w.scrollY) destination = undefined
    timer = setTimeout(persist, 150)
  }
  function commit() {
    clearTimeout(timer)
    persist()
  }
  let positionRequest = 0
  function position(callback, saveNow = false) {
    const task = ++positionRequest
    restoring = true
    w.requestAnimationFrame(() => {
      if (task !== positionRequest) return
      const target = callback()
      destination = target && { ...target, scroll: w.scrollY }
      restoring = false
      if (saveNow) commit()
    })
  }
  function restore(saved) {
    const state = resolvePosition(saved, starts, legacyStarts)
    if (more) more.open = state?.more ?? !!state?.open?.some(Boolean)
    if (raw) raw.open = !!state?.raw
    rows.forEach((r, i) => (r.open = !!state?.open?.[i]))
    label()
    position(() => {
      const anchor =
        state?.anchor === 'raw' ? raw : Number.isInteger(state?.anchor) ? sections[state.anchor] : null
      if (anchor?.getClientRects().length && Number.isFinite(state.offset)) {
        w.scrollTo(0, w.scrollY + anchor.getBoundingClientRect().top - state.offset)
        return { anchor, offset: state.offset }
      }
      w.scrollTo(0, state?.scroll || 0)
    })
  }
  function jump(index) {
    const section = sections[index]
    if (!section && index !== 'top') return
    position(() => {
      if (section) {
        section.focus({ preventScroll: true })
        section.scrollIntoView({ block: 'start' })
        section.setAttribute('data-current', '')
        setTimeout(() => section.removeAttribute('data-current'), 1600)
        return { anchor: section, offset: 48 }
      }
      w.scrollTo(0, 0)
    }, true)
  }
  if (menu) {
    const caption = one('#jump-label')
    const hint = one('nav small')
    const name = caption.textContent
    function resetMenu() {
      menu.value = ''
      caption.textContent = name
      hint.hidden = true
    }
    menu.onchange = () => {
      const value = menu.value
      resetMenu()
      if (value) jump(value)
    }
    // Closed selects commit each arrow press on Windows. Preview until Enter
    // so moving through several options does not pull focus out of the menu.
    menu.onkeydown = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
      if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
        e.preventDefault()
        const last = menu.options.length - 1
        let i = menu.selectedIndex
        if (e.key === 'Home') i = 1
        if (e.key === 'End') i = last
        if (e.key === 'ArrowDown') i = i < 1 ? 2 : Math.min(last, i + 1)
        if (e.key === 'ArrowUp') i = i < 1 ? last : Math.max(1, i - 1)
        menu.selectedIndex = i
        caption.textContent = menu.options[i].textContent
        hint.hidden = false
      } else if (menu.value && ['Enter', ' ', 'Escape'].includes(e.key)) {
        e.preventDefault()
        if (e.key === 'Escape') resetMenu()
        else menu.onchange()
      }
    }
    menu.onblur = resetMenu
  }
  if (!embedded)
    try {
      const saved = JSON.parse(w.localStorage.getItem(key))
      if (saved && w.history) w.history.scrollRestoration = 'manual'
      restore(saved)
    } catch {}
  w.addEventListener('message', (e) => {
    if (!embedded || e.source !== parent || e.data?.key !== key) return
    const { state, chapter, done, feedback, insert, fromChat, scheme } = e.data
    if (scheme === 'light' || scheme === 'dark') doc.documentElement.dataset.scheme = scheme
    if (state) {
      const overview = one('#overview')
      if (fromChat && overview) {
        doc.body.classList.add('from-chat')
        overview.open = state.intro === true
        overview.ontoggle = commit
      }
      canInsert = insert !== false
      if (!canInsert) all('.quote').forEach((b) => (b.textContent = b.textContent.replace('引用', '复制')))
      restore(state)
    }
    if (Number.isInteger(chapter)) jump(chapter)
    if (pending.has(done)) pending.get(done).textContent = feedback
  })
  if (more) more.ontoggle = commit
  if (raw) raw.ontoggle = commit
  w.addEventListener('pagehide', () => {
    if (timer !== undefined) persist()
  })
  w.addEventListener('scroll', save)
  rows.forEach(
    (r) =>
      (r.ontoggle = () => {
        label()
        commit()
      }),
  )
}
