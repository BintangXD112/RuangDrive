import { icon } from './icons.js'

const $ = (selector, root = document) => root.querySelector(selector)
const main = $('#main')
const dialog = $('#dialog')
const popover = $('#popover')
const searchInput = $('#search')
const folderMime = 'application/vnd.google-apps.folder'
const state = {
  view: 'home', email: '', driveReady: false, accounts: [], account: '', trail: [], search: '',
  files: [], cursors: {}, errors: [], loading: true,
  layout: localStorage.getItem('ruang-layout') === 'grid' ? 'grid' : 'list', sort: 'recent'
}
const views = [
  ['home', 'Ringkasan', 'home'], ['all', 'Semua file', 'folder'],
  ['starred', 'Berbintang', 'star'], ['shared', 'Dibagikan', 'users'], ['trash', 'Sampah', 'trash']
]
const colors = ['purple', 'teal', 'amber', 'blue']
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const keyFor = file => file.account + ':' + file.id
const apiUrl = id => '/api/accounts/' + encodeURIComponent(id)
const fileUrl = file => apiUrl(file.account) + '/files/' + encodeURIComponent(file.id)
const accountFor = id => state.accounts.find(account => account.id === id)
const currentFolder = () => state.trail.at(-1)
const tone = id => colors[Math.max(0, state.accounts.findIndex(account => account.id === id)) % colors.length]
const initials = account => (account?.name || account?.email || 'R').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
const button = (text, action, symbol, style = 'secondary', attrs = '') =>
  '<button class="' + style + '" data-action="' + action + '" ' + attrs + '>' + (symbol ? icon(symbol) : '') + esc(text) + '</button>'

const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
const numberFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 })
function size(value) {
  if (value === undefined || value === null || value === '') return '—'
  const bytes = Number(value)
  const unit = bytes >= 1024 ** 3 ? 3 : bytes >= 1024 ** 2 ? 2 : bytes >= 1024 ? 1 : 0
  return numberFormat.format(bytes / 1024 ** unit) + ' ' + ['B', 'KB', 'MB', 'GB'][unit]
}

async function request(url, { method = 'GET', data, file, signal } = {}) {
  const response = await fetch(url, {
    method, signal,
    headers: method === 'GET' ? {} : {
      'X-Ruang-Request': '1', 'Content-Type': file ? file.type || 'application/octet-stream' : 'application/json'
    },
    body: file ?? (data === undefined ? undefined : JSON.stringify(data))
  })
  if (response.headers.get('X-Ruang-Login') === '1') location.replace('/masuk')
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Permintaan gagal.')
  return result
}

let toastTimer
function notify(message, error = false) {
  const toast = $('#toast')
  toast.innerHTML = icon(error ? 'alert' : 'check') + '<span>' + esc(message) + '</span>'
  toast.classList.toggle('error', error)
  toast.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.hidden = true }, error ? 8500 : 4200)
}

function closeMenu({ restore = false } = {}) {
  popover.hidden = true
  const trigger = menuTrigger
  menuTrigger = null
  trigger?.setAttribute('aria-expanded', 'false')
  if (restore) trigger?.focus()
}

function quota(account) {
  const usage = Number(account.storage?.usage)
  const limit = Number(account.storage?.limit)
  const ratio = limit ? Math.max(0, Math.min(100, Math.round(usage / limit * 100))) : 0
  return { usage, limit, ratio }
}

function renderSidebar() {
  $('#workspace-nav').innerHTML = views.map(([view, label, symbol]) =>
    button(label, 'navigate', symbol, 'nav-item', 'data-view="' + view + '"' +
      (state.view === view && !state.search ? ' aria-current="page"' : ''))).join('')
  $('#account-nav').innerHTML = state.accounts.map(account =>
    '<button class="nav-item account-nav" data-action="account" data-account="' + esc(account.id) + '"' +
    (state.view === 'account' && state.account === account.id && !state.search ? ' aria-current="page"' : '') + '>' +
    '<span class="tiny-drive">' + icon('googleDrive') + '</span><span><strong>' + esc(account.name || account.email) + '</strong>' +
    '<small>' + esc(account.email) + '</small></span></button>').join('') ||
    '<p class="sidebar-empty">Belum ada akun terhubung</p>'
  $('.manage-link').toggleAttribute('aria-current', state.view === 'accounts' && !state.search)
  const used = state.accounts.reduce((sum, account) => sum + (Number(account.storage?.usage) || 0), 0)
  $('#sidebar-footer').innerHTML = '<div class="sidebar-storage"><span class="storage-icon">' + icon('cloud') +
    '</span><div><strong>' + (state.accounts.some(account => account.storage?.usage != null) ? size(used) + ' terpakai' : 'Penyimpanan') +
    '</strong><small>' + state.accounts.length + ' akun terhubung</small></div></div>'
  const avatar = $('.main-avatar')
  avatar.textContent = state.email ? initials({ email: state.email }) : 'R'
}

function driveCard(account, management = false) {
  const { usage, limit, ratio } = quota(account)
  return '<article class="drive-card ' + tone(account.id) + '">' +
    '<div class="drive-card-top"><span class="drive-logo">' + icon('googleDrive') + '</span>' +
    '<button class="icon-button drive-arrow" aria-label="Buka Drive ' + esc(account.email) + '" data-action="account" data-account="' +
    esc(account.id) + '">' + icon('arrow') + '</button></div>' +
    '<button class="plain drive-name" data-action="account" data-account="' + esc(account.id) + '">' + esc(account.name || account.email) + '</button>' +
    '<div class="drive-email">' + esc(account.email) + '</div>' +
    '<div class="quota-row"><span>' + (Number.isFinite(usage) ? '<b>' + size(usage) + '</b>' + (limit ? ' / ' + size(limit) : ' terpakai') : 'Kuota belum tersedia') +
    '</span><span>' + (limit ? ratio + '%' : '') + '</span></div>' +
    '<progress value="' + ratio + '" max="100" aria-label="Persentase kuota terpakai"></progress>' +
    (management ? '<div class="account-buttons">' +
      button('Hubungkan ulang', 'connect', 'refresh', 'secondary small', 'data-account="' + esc(account.id) + '"') +
      button('Putuskan', 'disconnect', 'link', 'quiet small', 'data-account="' + esc(account.id) + '"') + '</div>' : '') +
    '</article>'
}

function fileLook(file) {
  const type = file.mimeType || ''
  if (type === folderMime) return ['folder', 'purple']
  if (/(spreadsheet|excel|csv)/.test(type)) return ['sheet', 'teal']
  if (/(presentation|powerpoint)/.test(type)) return ['slide', 'amber']
  if (type.startsWith('image/')) return ['image', 'blue']
  if (type === 'application/pdf') return ['file', 'rose']
  return ['file', 'blue']
}

function fileIcon(file) {
  const [symbol, color] = fileLook(file)
  return '<span class="file-icon ' + color + '">' + icon(symbol) + '</span>'
}

function fileName(file) {
  const action = file.mimeType === folderMime && !file.trashed ? 'folder' : 'open'
  return '<button class="plain file-name" data-action="' + action + '" data-file="' + esc(keyFor(file)) + '">' +
    fileIcon(file) + '<span>' + esc(file.name) + '</span>' + (file.starred ? '<span class="file-star" title="Berbintang">' + icon('star') + '</span>' : '') + '</button>'
}

function fileMenu(file) {
  return '<button class="icon-button file-more" aria-label="Opsi untuk ' + esc(file.name) + '" aria-expanded="false" data-action="file-menu" data-file="' +
    esc(keyFor(file)) + '">' + icon('more') + '</button>'
}

function accountTag(file) {
  const account = accountFor(file.account)
  return '<span class="account-tag ' + tone(file.account) + '"><i></i>' + esc(account?.name || account?.email) + '</span>'
}

function renderFiles(title, showAll = false) {
  const files = [...state.files].sort((a, b) => state.sort === 'name'
    ? a.name.localeCompare(b.name, 'id', { numeric: true })
    : (b.modifiedTime || '').localeCompare(a.modifiedTime || ''))
  const results = showAll ? files.slice(0, 8) : files
  const pagination = !showAll && Object.keys(state.cursors).length
  const content = state.layout === 'grid' ? '<div class="file-grid">' + results.map(file =>
    '<article class="grid-file"><div>' + fileName(file) + fileMenu(file) + '</div>' + accountTag(file) +
    '<small>' + (file.modifiedTime ? dateFormat.format(new Date(file.modifiedTime)) : '—') + '</small></article>').join('') + '</div>'
    : '<div class="table-wrap"><table><thead><tr><th>Nama file</th><th>Akun</th><th>Terakhir diubah</th><th>Ukuran</th><th><span class="sr-only">Opsi</span></th></tr></thead><tbody>' +
    results.map(file => '<tr><td>' + fileName(file) + '</td><td>' + accountTag(file) + '</td><td>' +
      (file.modifiedTime ? dateFormat.format(new Date(file.modifiedTime)) : '—') + '</td><td>' +
      size(file.size) + '</td><td>' + fileMenu(file) + '</td></tr>').join('') + '</tbody></table></div>'
  return '<section class="files-section" aria-labelledby="files-title"><div class="section-head"><h2 id="files-title">' + esc(title) + '</h2>' +
    '<div class="section-tools">' + (showAll ? button('Lihat semua', 'navigate', 'arrow', 'text-button all-files', 'data-view="all"') : '') +
    '<label class="sort-control">' + icon('sort') + '<select id="sort" aria-label="Urutkan file"><option value="recent">Terbaru</option>' +
    '<option value="name"' + (state.sort === 'name' ? ' selected' : '') + '>Nama A–Z</option></select></label>' +
    '<div class="view-control" aria-label="Tampilan file">' +
    button('', 'layout', 'list', 'icon-button', 'data-layout="list" aria-label="Tampilan daftar" aria-pressed="' + (state.layout === 'list') + '"') +
    button('', 'layout', 'grid', 'icon-button', 'data-layout="grid" aria-label="Tampilan kisi" aria-pressed="' + (state.layout === 'grid') + '"') +
    '</div></div></div>' +
    (state.errors.length ? '<div class="inline-alert">' + icon('alert') + '<span>' +
      state.errors.map(error => esc(error)).join('<br>') + '</span>' + button('Coba lagi', 'refresh', '', 'quiet small') + '</div>' : '') +
    (state.loading && !results.length ? '<div class="empty"><span class="spinner"></span> Memuat file…</div>' :
      results.length ? content : '<div class="empty">' + icon(state.search ? 'search' : 'folder') +
      '<strong>' + (state.search ? 'Tidak ada file yang cocok' : 'Belum ada file di sini') + '</strong></div>') +
    (pagination ? '<div class="load-more">' + button(state.loading ? 'Memuat…' : 'Muat lebih banyak', 'more-files', 'down', 'secondary',
      state.loading ? 'disabled' : '') + '</div>' : '') + '</section>'
}

function titleBlock(title, detail, actions = '') {
  return '<div class="page-head"><div><h1>' + esc(title) + '</h1>' + (detail ? '<p>' + esc(detail) + '</p>' : '') +
    '</div><div class="page-actions">' + actions + '</div></div>'
}

function newActions() {
  if (!state.accounts.length) return ''
  return button('Folder baru', 'make-folder', 'folderPlus', 'secondary') + button('Unggah file', 'upload', 'upload', 'primary')
}

function accountCards(management) {
  return '<div class="drive-grid">' + state.accounts.map(account => driveCard(account, management)).join('') +
    '<button class="add-card" data-action="connect"><span class="add-icon">' + icon('plus') + '</span><strong>Tambah akun</strong>' +
    '<small>Hubungkan Google Drive</small></button></div>'
}

function render() {
  main.setAttribute('aria-busy', String(state.loading))
  renderSidebar()
  if (state.search) {
    main.innerHTML = titleBlock('Hasil pencarian', 'Mencari di semua akun terhubung') + renderFiles('“' + state.search + '”')
    return
  }
  if (state.view === 'home') {
    main.innerHTML = titleBlock('Ringkasan', 'Kelola file dari semua akun Google Drive Anda.', newActions()) +
      '<section class="hero" aria-labelledby="hero-title"><div class="hero-copy"><div class="hero-label">' + icon('cloud') +
      '<span>RUANG PENYIMPANAN ANDA</span></div><h2 id="hero-title">Semua Drive,<br>satu ruang.</h2>' +
      '<p>Buka dan kelola file dari akun pribadi, kerja, dan arsip.</p>' +
      button(state.accounts.length ? 'Jelajahi file' : 'Hubungkan akun Google', state.accounts.length ? 'navigate' : 'connect', 'arrow',
        'hero-button', 'data-view="all"') + '</div></section>' +
      '<section aria-labelledby="accounts-title"><div class="section-head"><h2 id="accounts-title">Akun terhubung <span class="count">' +
      state.accounts.length + '</span></h2>' + button('Kelola akun', 'navigate', 'arrow', 'text-button', 'data-view="accounts"') + '</div>' +
      accountCards(false) + '</section>' + renderFiles('File terbaru', true)
    return
  }
  if (state.view === 'accounts') {
    main.innerHTML = titleBlock('Kelola akun', 'Lihat kuota dan kelola koneksi Google Drive Anda.',
      button('Tambah akun', 'connect', 'plus', 'primary')) + accountCards(true)
    return
  }
  const folder = currentFolder()
  const account = accountFor(state.account)
  const inAccount = state.view === 'account'
  const title = folder?.name || (inAccount ? account?.name || account?.email : views.find(([view]) => view === state.view)?.[1]) || 'File'
  const descriptions = {
    all: 'Telusuri Drive Saya dari semua akun yang terhubung.', starred: 'Temukan kembali file dan folder favorit Anda.',
    shared: 'File yang dibagikan kepada akun Anda.', trash: 'Pulihkan file dan folder yang dipindahkan ke sampah.'
  }
  const breadcrumb = inAccount && folder ? '<nav class="breadcrumbs" aria-label="Lokasi folder">' +
    button(account?.name || 'Drive Saya', 'crumb', '', 'plain', 'data-level="0"') +
    state.trail.map((item, index) => icon('chevron') + (index === state.trail.length - 1 ? '<span>' + esc(item.name) + '</span>' :
      button(item.name, 'crumb', '', 'plain', 'data-level="' + (index + 1) + '"'))).join('') + '</nav>' : ''
  main.innerHTML = breadcrumb + titleBlock(title, inAccount ? account?.email : descriptions[state.view],
    ['all', 'account'].includes(state.view) ? newActions() : '') +
    (inAccount && !folder ? button('Drive bersama', 'shared-drives', 'drive', 'secondary shared-drives') : '') +
    renderFiles(folder ? 'Isi folder' : inAccount ? 'Drive Saya' : 'File dan folder')
}

let loadController
function listing() {
  if (state.search) return { q: state.search }
  if (state.view === 'home') return { type: 'files' }
  if (state.view === 'account') {
    return { parent: currentFolder()?.id || 'root', ...(currentFolder()?.driveId && { drive: currentFolder().driveId }) }
  }
  if (state.view === 'all') return { parent: 'root' }
  return { view: state.view }
}

async function loadFiles(append = false) {
  loadController?.abort()
  const controller = new AbortController()
  loadController = controller
  if (!append) {
    state.files = []
    state.cursors = {}
    state.errors = []
  }
  if (state.view === 'accounts' && !state.search) {
    state.loading = false
    render()
    return
  }
  state.loading = true
  render()
  const accounts = append ? state.accounts.filter(account => state.cursors[account.id]) :
    state.view === 'account' && !state.search ? state.accounts.filter(account => account.id === state.account) : state.accounts
  const options = listing()
  const result = await Promise.allSettled(accounts.map(account => {
    const query = new URLSearchParams(options)
    if (append) query.set('cursor', state.cursors[account.id])
    return request(apiUrl(account.id) + '/files?' + query, { signal: controller.signal })
  }))
  if (controller.signal.aborted) return
  const files = new Map(state.files.map(file => [keyFor(file), file]))
  accounts.forEach((account, index) => {
    const response = result[index]
    if (response.status === 'fulfilled') {
      for (const file of response.value.files || []) {
        const item = { ...file, account: account.id }
        files.set(keyFor(item), item)
      }
      if (response.value.nextPageToken) state.cursors[account.id] = response.value.nextPageToken
      else delete state.cursors[account.id]
    } else {
      state.errors.push((account.name || account.email) + ' · ' + response.reason.message)
    }
  })
  state.files = [...files.values()]
  state.loading = false
  render()
}

let searchTimer
function navigate(view, account = '', trail = []) {
  clearTimeout(searchTimer)
  state.view = view
  state.account = account
  state.trail = trail
  state.search = ''
  searchInput.value = ''
  toggleSidebar(false)
  window.scrollTo(0, 0)
  loadFiles()
}

async function refreshAccounts() {
  const updates = await Promise.allSettled(state.accounts.map(account => request(apiUrl(account.id) + '/storage')))
  updates.forEach((result, index) => {
    if (result.status === 'fulfilled') state.accounts[index].storage = result.value
  })
  render()
}

function toggleSidebar(open) {
  document.body.classList.toggle('sidebar-open', open)
  $('.mobile-menu').setAttribute('aria-expanded', String(open))
}

function modal(title, content) {
  closeMenu()
  dialog.innerHTML = '<div class="dialog-head"><h2 id="dialog-title">' + esc(title) + '</h2>' +
    button('', 'close-dialog', 'x', 'icon-button', 'aria-label="Tutup"') + '</div>' + content
  if (!dialog.open) dialog.showModal()
}

function formModal(title, fields, label, submit) {
  modal(title, '<form>' + fields + '<p class="form-error" role="alert" hidden></p><div class="dialog-actions">' +
    button('Batal', 'close-dialog', '', 'secondary', 'type="button"') +
    '<button type="submit" class="primary">' + esc(label) + '</button></div></form>')
  $('form', dialog).addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget
    const error = $('.form-error', form)
    const buttons = [...form.querySelectorAll('button, select, input')]
    const original = buttons.map(control => control.disabled)
    const data = new FormData(form)
    error.hidden = true
    buttons.forEach(control => { control.disabled = true })
    dialog.dataset.busy = 'true'
    try {
      await submit(data, form)
      dialog.close()
    } catch (problem) {
      error.textContent = problem.message
      error.hidden = false
    } finally {
      delete dialog.dataset.busy
      buttons.forEach((control, index) => { control.disabled = original[index] })
    }
  })
  $('input:not([type=hidden]):not([type=file]), select', dialog)?.focus()
}

function inputField(label, name, value = '', type = 'text') {
  return '<label class="field">' + esc(label) + '<input type="' + type + '" name="' + name + '" value="' + esc(value) +
    '" maxlength="256" required></label>'
}

function targetPicker() {
  const folder = !state.search && currentFolder()
  const suggested = state.view === 'account' ? state.account : state.accounts[0]?.id
  return '<label class="field">Akun tujuan<select name="account" required>' + state.accounts.map(account =>
    '<option value="' + esc(account.id) + '"' + (suggested === account.id ? ' selected' : '') + '>' + esc(account.email) + '</option>').join('') +
    '</select></label>' + (folder ? '<label class="field">Lokasi<select name="parent">' +
    '<option value="' + esc(folder.id) + '">' + esc(folder.name) + '</option><option value="root">Drive Saya</option></select></label>' : '')
}

function prepareTarget(form) {
  const select = $('select[name=parent]', form)
  if (!select) return
  const account = $('select[name=account]', form)
  account.addEventListener('change', () => {
    const matches = account.value === state.account
    select.options[0].disabled = !matches
    select.selectedIndex = matches ? 0 : 1
  })
}

async function uploadFile(path, parent, file, update) {
  const { id, chunkSize } = await request(path + '/upload', {
    method: 'POST', data: { name: file.name, mime: file.type, length: file.size, parent }
  })
  const url = path + '/upload/' + encodeURIComponent(id)
  let offset = 0
  let failures = 0
  while (true) {
    const next = Math.min(file.size, offset + chunkSize)
    let result
    try {
      result = await request(url + '?offset=' + offset, { method: 'PUT', file: file.slice(offset, next) })
    } catch (error) {
      if (++failures >= 3) throw error
      await new Promise(resolve => setTimeout(resolve, failures * 650))
      try { result = await request(url) } catch { continue }
    }
    if (result.complete) return result.file
    if (!Number.isSafeInteger(result.offset) || result.offset < 0 || result.offset > file.size) {
      throw new Error('Google mengembalikan posisi unggahan yang tidak valid.')
    }
    if (result.offset <= offset && ++failures >= 3) throw new Error('Unggahan terhenti. Coba unggah file lagi.')
    if (result.offset > offset) failures = 0
    offset = result.offset
    update(file.size ? Math.floor(offset * 100 / file.size) : 0)
  }
}

function openCreate(upload) {
  if (!state.accounts.length) return connect()
  const content = upload
    ? '<label class="field file-picker">' + icon('upload') + '<strong>Pilih file untuk diunggah</strong><input type="file" name="files" multiple required></label>'
    : inputField('Nama folder', 'name')
  formModal(upload ? 'Unggah file' : 'Buat folder baru', targetPicker() + content, upload ? 'Unggah' : 'Buat folder', async (data, form) => {
    const path = apiUrl(data.get('account'))
    const parent = data.get('parent') || 'root'
    if (!upload) {
      await request(path + '/folders', { method: 'POST', data: { name: data.get('name'), parent } })
      notify('Folder berhasil dibuat.')
    } else {
      const input = $('[name=files]', form)
      const failures = []
      const files = data.getAll('files')
      let uploaded = 0
      const submit = $('[type=submit]', form)
      for (const [index, file] of files.entries()) {
        submit.textContent = 'Mengunggah ' + (index + 1) + '/' + files.length + '…'
        try {
          await uploadFile(path, parent, file, percent => {
            submit.textContent = 'Mengunggah ' + (index + 1) + '/' + files.length + ' · ' + percent + '%'
          })
          uploaded++
        } catch (error) {
          failures.push(file.name + ' · ' + error.message)
        }
      }
      submit.textContent = 'Unggah'
      if (uploaded) {
        notify(uploaded + ' file berhasil diunggah.')
        void refreshAccounts()
        void loadFiles()
      }
      if (failures.length) {
        input.value = ''
        throw new Error(failures.join('\n'))
      }
    }
    void loadFiles()
  })
  prepareTarget($('form', dialog))
}

async function connect(account = '') {
  if (!state.driveReady) {
    modal('Hubungkan akun Google', '<p class="dialog-copy">Koneksi Google Drive tersedia setelah pengelola mengatur Google OAuth untuk Ruang Drive.</p>' +
      '<div class="dialog-actions">' + button('Tutup', 'close-dialog', '', 'primary') + '</div>')
    return
  }
  const result = await request('/oauth/start', { method: 'POST', data: { accountId: account } })
  location.assign(result.url)
}

function externalUrl(file) {
  try {
    const url = new URL(file.webViewLink)
    return url.protocol === 'https:' && ['drive.google.com', 'docs.google.com', 'forms.google.com', 'sheets.google.com',
      'slides.google.com', 'drawings.google.com', 'script.google.com', 'sites.google.com'].includes(url.hostname) ? url.href : ''
  } catch { return '' }
}

function openFile(file) {
  const url = externalUrl(file)
  if (url && !file.trashed) {
    window.open(url, '_blank', 'noopener,noreferrer')
    return
  }
  modal(file.name, '<dl class="file-details"><dt>Akun</dt><dd>' + esc(accountFor(file.account)?.email) +
    '</dd><dt>Ukuran</dt><dd>' + size(file.size) + '</dd></dl>' +
    '<div class="dialog-actions">' + (file.capabilities?.canDownload ? '<a class="primary" href="' + esc(fileUrl(file)) +
    '/download">' + icon('download') + 'Unduh</a>' : '') + button('Tutup', 'close-dialog', '', 'secondary') + '</div>')
}

let menuTrigger
function showMenu(trigger, html) {
  if (menuTrigger === trigger && !popover.hidden) return closeMenu({ restore: true })
  closeMenu()
  const box = trigger.getBoundingClientRect()
  menuTrigger = trigger
  trigger.setAttribute('aria-expanded', 'true')
  popover.innerHTML = html
  popover.hidden = false
  popover.style.top = Math.max(8, Math.min(box.bottom + 5, innerHeight - popover.offsetHeight - 8)) + 'px'
  popover.style.left = Math.max(8, Math.min(box.right - popover.offsetWidth, innerWidth - popover.offsetWidth - 8)) + 'px'
  $('button, a', popover)?.focus({ preventScroll: true })
}

function showFileMenu(trigger, file) {
  const attrs = 'data-file="' + esc(keyFor(file)) + '"'
  const item = (label, action, symbol) => button(label, action, symbol, 'menu-item', attrs)
  const caps = file.capabilities || {}
  const url = externalUrl(file)
  showMenu(trigger, file.trashed ? (caps.canUntrash !== false ? item('Pulihkan', 'restore', 'refresh') : item('Lihat detail', 'open', 'file')) :
    item(file.mimeType === folderMime ? 'Buka folder' : url ? 'Buka di Google' : 'Lihat detail', file.mimeType === folderMime ? 'folder' : 'open', 'external') +
    (caps.canDownload && file.mimeType !== folderMime ? '<a class="menu-item" href="' + esc(fileUrl(file)) + '/download">' + icon('download') + 'Unduh</a>' : '') +
    item(file.starred ? 'Hapus bintang' : 'Beri bintang', 'star', 'star') +
    (caps.canRename ? item('Ganti nama', 'rename', 'edit') : '') +
    (caps.canMoveItemWithinDrive ? item('Pindahkan', 'move', 'move') : '') +
    (caps.canShare ? item('Bagikan via email', 'share', 'users') : '') +
    (url ? item('Salin tautan', 'copy', 'link') : '') +
    (caps.canTrash ? item('Pindahkan ke sampah', 'trash', 'trash') : ''))
}

async function updateFile(file, data, message) {
  await request(fileUrl(file), { method: 'PATCH', data })
  notify(message)
  void loadFiles()
}

function moveFile(file) {
  const root = file.driveId || 'root'
  formModal('Pindahkan file', '<p class="dialog-copy">' + esc(file.name) + '</p><label class="field">Folder tujuan' +
    '<select name="parent"><option value="' + esc(root) + '">' + (file.driveId ? 'Root Drive bersama' : 'Drive Saya') +
    '</option></select></label><div class="folder-pagination"></div>', 'Pindahkan', async data => {
    await updateFile(file, { parent: data.get('parent') }, 'File berhasil dipindahkan.')
  })
  const select = $('select', dialog)
  const pagination = $('.folder-pagination', dialog)
  const more = document.createElement('button')
  more.type = 'button'
  more.className = 'quiet small'
  more.textContent = 'Muat folder lainnya'
  let cursor = ''
  async function folders() {
    more.disabled = true
    try {
      const query = new URLSearchParams({ view: 'folders', ...(cursor && { cursor }), ...(file.driveId && { drive: file.driveId }) })
      const result = await request(apiUrl(file.account) + '/files?' + query)
      for (const folder of result.files || []) {
        if (folder.id !== file.id && (folder.driveId || '') === (file.driveId || '')) select.add(new Option(folder.name, folder.id))
      }
      cursor = result.nextPageToken || ''
      pagination.replaceChildren(...(cursor ? [more] : []))
    } catch (error) {
      pagination.textContent = error.message
    } finally {
      more.disabled = false
    }
  }
  more.addEventListener('click', folders)
  void folders()
}

function sharedDrives() {
  const account = state.account
  modal('Drive bersama', '<div class="shared-list">Memuat…</div>')
  const list = $('.shared-list', dialog)
  async function load(cursor) {
    try {
      const result = await request(apiUrl(account) + '/drives?' + new URLSearchParams(cursor ? { cursor } : {}))
      if (!cursor) list.replaceChildren()
      for (const drive of result.drives || []) {
        const entry = document.createElement('button')
        entry.className = 'nav-item'
        entry.innerHTML = icon('drive') + esc(drive.name)
        entry.addEventListener('click', () => {
          dialog.close()
          navigate('account', account, [{ ...drive, driveId: drive.id }])
        })
        list.append(entry)
      }
      if (result.nextPageToken) {
        const next = document.createElement('button')
        next.className = 'secondary'
        next.textContent = 'Muat lebih banyak'
        next.addEventListener('click', () => { next.remove(); void load(result.nextPageToken) })
        list.append(next)
      }
      if (!list.childElementCount) list.textContent = 'Akun ini tidak memiliki Drive bersama.'
    } catch (error) { list.textContent = error.message }
  }
  void load()
}

document.addEventListener('click', async event => {
  const trigger = event.target.closest('[data-action]')
  if (!trigger) {
    if (!popover.contains(event.target) || event.target.closest('a')) closeMenu()
    return
  }
  const { action, account, view, file: key, layout, level } = trigger.dataset
  const file = state.files.find(item => keyFor(item) === key)
  if (!['file-menu', 'new', 'profile'].includes(action)) closeMenu()
  try {
    if (action === 'file-menu' && file) showFileMenu(trigger, file)
    if (action === 'new') showMenu(trigger, button('Unggah file', 'upload', 'upload', 'menu-item') +
      button('Folder baru', 'make-folder', 'folderPlus', 'menu-item'))
    if (action === 'profile') showMenu(trigger, '<p class="profile-email">' + esc(state.email) + '</p>' +
      button('Keluar', 'logout', 'logout', 'menu-item'))
    if (action === 'logout') {
      await request('/api/auth/logout', { method: 'POST', data: {} })
      location.replace('/masuk')
    }
    if (action === 'navigate') navigate(view)
    if (action === 'account') navigate('account', account)
    if (action === 'crumb') navigate('account', state.account, state.trail.slice(0, Number(level)))
    if (action === 'folder' && file) navigate('account', file.account,
      [...(!state.search && state.view === 'account' ? state.trail : []), file])
    if (action === 'sidebar') toggleSidebar(!document.body.classList.contains('sidebar-open'))
    if (action === 'upload' || action === 'make-folder') openCreate(action === 'upload')
    if (action === 'connect') await connect(account)
    if (action === 'close-dialog' && !dialog.dataset.busy) dialog.close()
    if (action === 'open' && file) openFile(file)
    if (action === 'layout') {
      state.layout = layout
      localStorage.setItem('ruang-layout', layout)
      render()
      $('[data-layout="' + layout + '"]')?.focus()
    }
    if (action === 'refresh') {
      void refreshAccounts()
      await loadFiles()
    }
    if (action === 'more-files') await loadFiles(true)
    if (action === 'shared-drives') sharedDrives()
    if (action === 'star' && file) await updateFile(file, { starred: !file.starred }, file.starred ? 'Bintang dihapus.' : 'Ditambahkan ke Berbintang.')
    if (action === 'restore' && file) await updateFile(file, { trashed: false }, 'File dipulihkan.')
    if (action === 'trash' && file) formModal('Pindahkan ke sampah?', '<p class="dialog-copy">' + esc(file.name) +
      ' dapat dipulihkan dari menu Sampah.</p>', 'Pindahkan ke sampah', () => updateFile(file, { trashed: true }, 'Dipindahkan ke sampah.'))
    if (action === 'rename' && file) formModal('Ganti nama', inputField('Nama baru', 'name', file.name), 'Simpan',
      data => updateFile(file, { name: data.get('name') }, 'Nama berhasil diubah.'))
    if (action === 'move' && file) moveFile(file)
    if (action === 'share' && file) formModal('Bagikan via email', '<p class="dialog-copy">Penerima akan mendapat akses sebagai pelihat.</p>' +
      inputField('Alamat email', 'email', '', 'email'), 'Kirim undangan', async data => {
      await request(fileUrl(file) + '/share', { method: 'POST', data: { email: data.get('email') } })
      notify('Undangan berhasil dikirim.')
    })
    if (action === 'copy' && file) {
      await navigator.clipboard.writeText(externalUrl(file))
      notify('Tautan disalin.')
    }
    if (action === 'disconnect') formModal('Putuskan koneksi akun?', '<p class="dialog-copy">' + esc(accountFor(account)?.email) +
      ' akan dihapus dari dasbor ini.</p>', 'Putuskan koneksi', async () => {
      await request(apiUrl(account), { method: 'DELETE' })
      state.accounts = state.accounts.filter(item => item.id !== account)
      render()
      notify('Koneksi akun diputuskan.')
    })
  } catch (error) { notify(error.message, true) }
})

searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    state.search = searchInput.value.trim()
    void loadFiles()
  }, 225)
})
document.addEventListener('change', event => {
  if (event.target.id === 'sort') {
    state.sort = event.target.value
    render()
    $('#sort')?.focus()
  }
})
dialog.addEventListener('cancel', event => {
  if (dialog.dataset.busy) event.preventDefault()
})
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !dialog.open) {
    event.preventDefault()
    searchInput.focus()
  }
  if (event.key === 'Escape' && !popover.hidden) closeMenu({ restore: true })
})
window.addEventListener('resize', () => closeMenu())
window.addEventListener('scroll', () => closeMenu(), { passive: true })
document.querySelectorAll('[data-icon]').forEach(element => element.insertAdjacentHTML('afterbegin', icon(element.dataset.icon)))

async function start() {
  try {
    const session = await request('/api/session')
    state.email = session.email
    state.driveReady = session.driveReady
    state.accounts = session.accounts
    void loadFiles()
    void refreshAccounts()
    const url = new URL(location.href)
    const connection = url.searchParams.get('connection')
    if (connection) {
      history.replaceState(null, '', '/')
      const outcomes = {
        ok: 'Akun Google berhasil terhubung.',
        cancelled: 'Koneksi akun dibatalkan.',
        mismatch: 'Pilih akun Google yang sama saat menghubungkan ulang.',
        permission: 'Izinkan akses Google Drive saat menghubungkan akun.',
        error: 'Gagal menghubungkan akun. Coba lagi dari dasbor.'
      }
      if (outcomes[connection]) notify(outcomes[connection], connection !== 'ok')
    }
  } catch (error) {
    main.setAttribute('aria-busy', 'false')
    main.innerHTML = '<div class="empty">' + icon('alert') + '<strong>' + esc(error.message) + '</strong><a href="/">Muat ulang</a></div>'
  }
}

void start()
