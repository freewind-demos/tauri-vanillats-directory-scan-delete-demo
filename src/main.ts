import './style.css'

type Row = { name: string; isDirectory: boolean }

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

const app = document.querySelector<HTMLDivElement>('#app')!

app.innerHTML = `
  <h1>目录浏览与删除</h1>
  <p class="hint">
    点击「选择目录」授权本页访问某个文件夹（桌面或 Tauri 应用使用系统对话框；纯浏览器使用 File System Access API）。
    列表展示<strong>当前目录</strong>下的子文件夹与文件；点文件夹进入；文件右侧「删除」会先弹出确认。
  </p>
  <p class="hint" id="modeLine"></p>
  <div class="toolbar">
    <button type="button" class="primary" id="btnPick">选择目录</button>
    <button type="button" id="btnUp">返回上一级</button>
    <button type="button" id="btnRefresh">刷新</button>
  </div>
  <div class="status" id="status">尚未选择目录。</div>
  <ul class="list" id="list"></ul>
`

const modeLine = app.querySelector<HTMLParagraphElement>('#modeLine')!
const statusEl = app.querySelector<HTMLDivElement>('#status')!
const listEl = app.querySelector<HTMLUListElement>('#list')!
const btnPick = app.querySelector<HTMLButtonElement>('#btnPick')!
const btnUp = app.querySelector<HTMLButtonElement>('#btnUp')!
const btnRefresh = app.querySelector<HTMLButtonElement>('#btnRefresh')!

modeLine.textContent = isTauri()
  ? '当前运行环境：Tauri 壳（桌面 / Android APK 均走系统能力与插件）。'
  : '当前运行环境：网页（File System Access API）。手机请用 Chrome 132+（或同类 Chromium）；选目录时会请求可写权限以便删除文件。'

/** Tauri：路径栈；浏览器：目录句柄栈 */
const tauriPathStack: string[] = []
const browserDirStack: FileSystemDirectoryHandle[] = []

function currentTauriPath(): string | null {
  return tauriPathStack.length ? tauriPathStack[tauriPathStack.length - 1]! : null
}

function currentBrowserDir(): FileSystemDirectoryHandle | null {
  return browserDirStack.length ? browserDirStack[browserDirStack.length - 1]! : null
}

function hasSelection(): boolean {
  return isTauri() ? tauriPathStack.length > 0 : browserDirStack.length > 0
}

function sortRows(rows: Row[]): Row[] {
  return [...rows].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  })
}

async function pickDirectory(): Promise<void> {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const sel = await open({ directory: true, multiple: false })
    if (sel === null) return
    const p = Array.isArray(sel) ? sel[0] : sel
    if (!p) return
    tauriPathStack.length = 0
    tauriPathStack.push(p)
    browserDirStack.length = 0
    await refresh()
    return
  }

  const pick = window.showDirectoryPicker
  if (typeof pick !== 'function') {
    statusEl.textContent =
      '当前浏览器不支持 showDirectoryPicker。手机请用 Chrome 132 及以上；PC 可用 Chrome / Edge；或安装本项目的 Tauri Android APK。'
    return
  }

  /** readwrite：与 Android Chrome 上目录删除一致，需要可写授权。 */
  const root = await pick.call(window, { mode: 'readwrite' })
  browserDirStack.length = 0
  browserDirStack.push(root)
  tauriPathStack.length = 0
  await refresh()
}

async function listTauriRows(path: string): Promise<Row[]> {
  const { readDir } = await import('@tauri-apps/plugin-fs')
  const entries = await readDir(path)
  return entries.map((e) => ({
    name: e.name,
    isDirectory: e.isDirectory,
  }))
}

async function listBrowserRows(dir: FileSystemDirectoryHandle): Promise<Row[]> {
  const rows: Row[] = []
  for await (const [name, handle] of dir.entries()) {
    rows.push({
      name,
      isDirectory: handle.kind === 'directory',
    })
  }
  return rows
}

async function refresh(): Promise<void> {
  listEl.innerHTML = ''

  if (isTauri()) {
    const { join } = await import('@tauri-apps/api/path')
    const { remove } = await import('@tauri-apps/plugin-fs')

    const cur = currentTauriPath()
    if (!cur) {
      statusEl.textContent = '尚未选择目录。'
      btnUp.disabled = true
      return
    }
    btnUp.disabled = tauriPathStack.length <= 1
    const rows = sortRows(await listTauriRows(cur))
    statusEl.textContent =
      `当前路径（Tauri）：\n${cur}\n层级深度：${tauriPathStack.length}\n本层条目：${rows.length}`
    renderRows(rows, {
      onOpenDir: async (name) => {
        tauriPathStack.push(await join(cur, name))
        await refresh()
      },
      onDeleteFile: async (name) => {
        const ok = window.confirm(`确定删除文件「${name}」？此操作通常不可撤销。`)
        if (!ok) return
        await remove(await join(cur, name))
        await refresh()
      },
    })
    return
  }

  const curDir = currentBrowserDir()
  if (!curDir) {
    statusEl.textContent = '尚未选择目录。'
    btnUp.disabled = true
    return
  }
  btnUp.disabled = browserDirStack.length <= 1
  const rows = sortRows(await listBrowserRows(curDir))
  statusEl.textContent =
    `当前目录（浏览器 API）：\n名称「${curDir.name}」\n层级深度：${browserDirStack.length}\n本层条目：${rows.length}`
  renderRows(rows, {
    onOpenDir: async (name) => {
      const next = await curDir.getDirectoryHandle(name)
      browserDirStack.push(next)
      await refresh()
    },
    onDeleteFile: async (name) => {
      const ok = window.confirm(`确定删除文件「${name}」？此操作通常不可撤销。`)
      if (!ok) return
      await curDir.removeEntry(name)
      await refresh()
    },
  })
}

function renderRows(
  rows: Row[],
  actions: {
    onOpenDir: (name: string) => Promise<void>
    onDeleteFile: (name: string) => Promise<void>
  },
): void {
  for (const row of rows) {
    const li = document.createElement('li')
    li.className = `row ${row.isDirectory ? 'dir' : 'file'}`

    const nameSpan = document.createElement('span')
    nameSpan.className = 'name'
    nameSpan.textContent = row.isDirectory ? `📁 ${row.name}` : row.name

    li.appendChild(nameSpan)

    if (row.isDirectory) {
      li.addEventListener('click', () => {
        void actions.onOpenDir(row.name)
      })
    } else {
      const del = document.createElement('button')
      del.type = 'button'
      del.className = 'danger'
      del.textContent = '删除'
      del.addEventListener('click', (ev) => {
        ev.stopPropagation()
        void actions.onDeleteFile(row.name)
      })
      li.appendChild(del)
    }
    listEl.appendChild(li)
  }
}

function goUp(): void {
  if (!hasSelection()) return
  if (isTauri()) {
    if (tauriPathStack.length <= 1) return
    tauriPathStack.pop()
  } else {
    if (browserDirStack.length <= 1) return
    browserDirStack.pop()
  }
  void refresh()
}

btnPick.addEventListener('click', () => {
  void pickDirectory()
})
btnUp.addEventListener('click', () => {
  goUp()
})
btnRefresh.addEventListener('click', () => {
  void refresh()
})

btnUp.disabled = true
