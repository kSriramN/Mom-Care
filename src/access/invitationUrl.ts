const inviteKey = 'sevasetu-invitation'

export function inviteLink(origin: string, token: string): string {
  const url = new URL('/', origin)
  url.hash = new URLSearchParams({ invite: token }).toString()
  return url.href
}

export function captureInvitation(): string | null {
  const url = new URL(window.location.href)
  if (url.pathname !== '/') return null
  const fragment = new URLSearchParams(url.hash.slice(1))
  const token = fragment.get('invite')
  if (token && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token)) {
    sessionStorage.setItem(inviteKey, token)
  }
  if (fragment.has('invite') || fragment.get('type') === 'signup') {
    url.hash = ''
    window.history.replaceState(null, '', url)
  }
  return sessionStorage.getItem(inviteKey)
}

export function clearInvitation() {
  sessionStorage.removeItem(inviteKey)
}
