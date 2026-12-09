export function passwordRecoveryUrl(origin: string): string {
  return new URL('/reset-password', origin).href
}

export function isPasswordRecoveryPage(url: URL): boolean {
  return url.pathname === '/reset-password'
}

export function hasRecoveryToken(url: URL): boolean {
  const fragment = new URLSearchParams(url.hash.slice(1))
  return fragment.get('type') === 'recovery' && !!fragment.get('access_token') && !!fragment.get('refresh_token')
}
