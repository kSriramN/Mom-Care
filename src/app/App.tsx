import { AcceptCaregiverInvitation } from '../access/AcceptCaregiverInvitation'
import { clearInvitation } from '../access/invitationUrl'
import { whatsappAppLink } from '../sharing/links'
import { version } from '../../package.json'
import { useEffect, useState } from 'react'
import { FileText, HeartPulse, House, Moon, Settings, Sun, Wallet } from 'lucide-react'
import type { Account, Auth } from '../access/auth'
import { SignIn } from '../access/SignIn'
import { SplitCalculator } from '../finance/SplitCalculator'
import { CalendarDraft } from '../sharing/CalendarDraft'
import { Workspace, type Page } from '../care/Workspace'
import type { CareStore } from '../care/care'

const navigation = [
  { name: 'Home', icon: House },
  { name: 'Records', icon: FileText },
  { name: 'Care', icon: HeartPulse },
  { name: 'Expenses', icon: Wallet },
  { name: 'More', icon: Settings },
] as const
export function App({ auth, care, configurationError, invitation }: { auth?: Auth; care?: CareStore; configurationError: string; invitation?: string | null }) {
  const [token, setToken] = useState(invitation)
  const [patientListVersion, setPatientListVersion] = useState(0)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [page, setPage] = useState<Page>('Home')
  const [account, setAccount] = useState<Account | null | undefined>(undefined)
  const [signOutError, setSignOutError] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [dark, setDark] = useState(() => {
    const saved = localStorage.getItem('sevasetu-theme')
    return saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
  })
  useEffect(() => auth?.observe(setAccount), [auth])
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('sevasetu-theme', dark ? 'dark' : 'light')
  }, [dark])

  function dismissInvitation() {
    clearInvitation()
    setToken(null)
  }

  async function signOut() {
    setSignOutError(false)
    setSigningOut(true)
    try {
      await auth?.signOut()
      setPage('Home')
    } catch {
      setSignOutError(true)
    } finally {
      setSigningOut(false)
    }
  }

  const accountPanel = account ? <section className="card">
    <h2>Caregiver account</h2><p>Signed in as {account.email}</p>
    <button className="primary" onClick={signOut} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}</button>
    {signOutError && <p className="error" role="alert">Sign-out failed. Please try again.</p>}
  </section> : auth && account === undefined
    ? <p role="status">Checking your session…</p>
    : <SignIn auth={auth} configurationError={configurationError} invited={!!token} />

  return <>
    <a className="skip" href="#main">Skip to content</a>
    <header className="topbar">
      <div className="brand"><HeartPulse size={24} aria-hidden="true" /> SevaSetu</div>
      <button className="icon-button" aria-label={dark ? 'Use light mode' : 'Use dark mode'} onClick={() => setDark(!dark)}>
        {dark ? <Sun size={21} /> : <Moon size={21} />}
      </button>
    </header>
    <div className="layout">
      <nav aria-label="Main navigation">
        {navigation.map(({ name, icon: Icon }) => <button key={name}
          aria-current={page === name ? 'page' : undefined} onClick={() => setPage(name)}>
          <span className="nav-icon"><Icon size={21} aria-hidden="true" /></span><span>{name}</span>
        </button>)}
      </nav>
      <main id="main" tabIndex={-1}>
        {!online ? <section className="card"><h1>You’re offline</h1><p role="status">Reconnect to access patient information and resume care tracking.</p></section>
          : account && care ? <>
          <h1>{page === 'Home' ? 'Care dashboard' : page === 'Records' ? 'Health records' : page === 'More' ? 'Patient and account' : page}</h1>
          {token && <AcceptCaregiverInvitation key={account.id} email={account.email} token={token} store={care}
            dismiss={dismissInvitation} accepted={() => {
              dismissInvitation()
              setPatientListVersion(current => current + 1)
              setPage('Home')
            }} />}
          <Workspace key={account.id + ':' + patientListVersion} userId={account.id} store={care} page={page} go={setPage} />
          {page === 'More' && accountPanel}
          {page === 'Expenses' && <SplitCalculator />}
        </> : <>
          {page === 'Home' || page === 'More' || page === 'Records' ? <>
            <section className="hero">
              <div className="hero-copy"><h1>Care dashboard</h1><p>Keep daily care and family coordination in one place.</p></div>
              <HeartPulse className="hero-mark" aria-hidden="true" />
            </section>
            {accountPanel}
          </> : <>
            <h1>{page === 'Expenses' ? 'Expenses' : 'Care tools'}</h1>
            {page === 'Expenses' ? <SplitCalculator /> : <CalendarDraft />}
          </>}
        </>}
        {page === 'More' && online && <section className="card"><h2>Share SevaSetu</h2>
          <a className="secondary" href={whatsappAppLink(window.location.href)} target="_blank" rel="noreferrer">
            Share app link on WhatsApp
          </a>
        </section>}
        {page === 'More' && <footer><small>SevaSetu v{version}</small></footer>}
      </main>
    </div>
  </>
}
