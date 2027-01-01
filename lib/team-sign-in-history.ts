export type SignInPeriod = 'week' | 'month' | 'all'
export type SignInEntry = {
  id: string
  signed_in_at: string | null
  activity_date: string
  sort_at: string
}
export type SignInPage = { entries: SignInEntry[]; hasMore: boolean }

export const SIGN_IN_PAGE_SIZE = 7

export function signInPage(rows: SignInEntry[]): SignInPage {
  return { entries: rows.slice(0, SIGN_IN_PAGE_SIZE), hasMore: rows.length > SIGN_IN_PAGE_SIZE }
}
