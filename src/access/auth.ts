export interface Account {
  id: string
  email: string
}

export interface Auth {
  observe(onAccount: (account: Account | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  register(email: string, password: string): Promise<void>
  requestPasswordReset(email: string): Promise<void>
  signOut(): Promise<void>
}

export interface PasswordRecovery {
  ready(): Promise<boolean>
  updatePassword(password: string): Promise<void>
}
