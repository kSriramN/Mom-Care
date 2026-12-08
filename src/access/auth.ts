export interface Account {
  id: string
  email: string
}

export interface Auth {
  observe(onAccount: (account: Account | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
}
