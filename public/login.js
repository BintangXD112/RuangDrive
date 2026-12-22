const emailForm = document.querySelector('#email-form')
const codeForm = document.querySelector('#code-form')
const email = document.querySelector('#email')
const error = document.querySelector('#auth-error')
const title = document.querySelector('#auth-title')
const detail = document.querySelector('#auth-detail')
const resend = document.querySelector('#send-again')
const edit = document.querySelector('#edit-email')
let challenge
let cooldown

async function send(path, data) {
  const response = await fetch('/api/auth/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ruang-Request': '1' }, body: JSON.stringify(data)
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Permintaan belum berhasil.')
  return result
}

async function perform(button, action) {
  error.hidden = true
  button.disabled = true
  try {
    return await action()
  } catch (failure) {
    error.textContent = failure.message
    error.hidden = false
  } finally {
    button.disabled = false
  }
}

function startCooldown() {
  clearInterval(cooldown)
  const end = Date.now() + 60_000
  const tick = () => {
    const seconds = Math.max(0, Math.ceil((end - Date.now()) / 1000))
    resend.disabled = seconds > 0
    resend.textContent = seconds ? 'Kirim ulang (' + seconds + ' dtk)' : 'Kirim ulang kode'
    if (!seconds) clearInterval(cooldown)
  }
  tick()
  cooldown = setInterval(tick, 1000)
}

async function getCode(button) {
  edit.disabled = true
  const result = await perform(button, () => send('start', { email: email.value }))
  edit.disabled = false
  if (!result) return
  challenge = result.challenge
  emailForm.hidden = true
  codeForm.hidden = false
  title.textContent = 'Periksa email Anda'
  detail.textContent = 'Jika alamat ini dapat digunakan, kode dikirim ke ' + email.value.trim() + '. Kode berlaku selama 10 menit.'
  codeForm.elements.code.value = ''
  codeForm.elements.code.focus()
  startCooldown()
}

emailForm.addEventListener('submit', event => {
  event.preventDefault()
  void getCode(emailForm.querySelector('[type=submit]'))
})
resend.addEventListener('click', () => { void getCode(resend) })
edit.addEventListener('click', () => {
  challenge = undefined
  clearInterval(cooldown)
  codeForm.hidden = true
  emailForm.hidden = false
  error.hidden = true
  title.textContent = 'Masuk atau buat akun'
  detail.textContent = 'Masukkan alamat email yang bisa Anda akses. Kami akan mengirim kode verifikasi untuk melanjutkan.'
  email.focus()
})
codeForm.addEventListener('submit', async event => {
  event.preventDefault()
  const result = await perform(codeForm.querySelector('[type=submit]'),
    () => send('verify', { challenge, email: email.value, code: codeForm.elements.code.value }))
  if (result) location.replace('/')
})
