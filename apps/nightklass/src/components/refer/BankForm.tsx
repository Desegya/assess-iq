'use client'

import { useEffect, useState } from 'react'
import { useApi } from '@/hooks/use-api'

export interface SavedBank { bankCode: string; bankName: string; accountName: string; ending: string }

/** The bank tells us the account's name, so a wrong digit is seen before any money moves. */
export function BankForm({ onSaved, onCancel }: { onSaved: (bank: SavedBank) => void; onCancel?: () => void }) {
  const api = useApi()
  const [banks, setBanks] = useState<{ code: string; name: string }[]>([])
  const [bankCode, setBankCode] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.get<{ code: string; name: string }[]>('/referrals/banks').then(setBanks).catch(() => setError('Could not load the list of banks. Refresh the page to try again.'))
  }, [api])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      onSaved(await api.put<SavedBank>('/referrals/bank-account', { bankCode, accountNumber }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check that account. Please try again.')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="space-y-4" aria-label="Bank account">
      <p className="text-sm font-medium text-slate-900">Where should we send your money?</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          Bank
          <select required className="input-base mt-1" value={bankCode} onChange={(e) => setBankCode(e.target.value)}>
            <option value="">Choose your bank</option>
            {banks.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          Account number
          <input required inputMode="numeric" autoComplete="off" pattern="\d{10}" title="10 digits" maxLength={10} className="input-base mt-1" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ''))} />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button className="btn-secondary" disabled={busy || accountNumber.length !== 10 || !bankCode}>{busy ? 'Checking with your bank…' : 'Save account'}</button>
        {onCancel && <button type="button" className="min-h-11 px-3 text-sm text-slate-600" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  )
}
