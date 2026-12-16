import { useState } from 'react'
import { Plus, RotateCcw, ScanBarcode } from 'lucide-react'
import type { MedicineItem } from '../../api/types'
import { Dialog } from '../../components/overlays/Dialog'
import { Button } from '../../components/ui/Button'
import { BarcodeCameraView } from '../inventory/BarcodeCameraView'
import { matchesForScan, displayDate } from './cabinet'
import { PackPhoto } from './CabinetMedia'
import type { CabinetApi } from './cabinetApi'

export function CabinetScanner({ items, api, onOpen, onCreate, onClose }: {
  items: MedicineItem[]; api: CabinetApi; onOpen: (id: string) => void; onCreate: (barcode: string) => void; onClose: () => void
}) {
  const [code, setCode] = useState('')
  const [match, setMatch] = useState('')
  const [attempt, setAttempt] = useState(0)
  const matches = matchesForScan(items, match)
  const scan = (barcode: string) => {
    setCode(barcode.trim())
    setMatch(barcode.trim())
  }
  return (
    <Dialog open title="Scan a pack" className="cab-panel" onClose={onClose} keyboardAware>
      {!match ? (
        <form className="cab-stack" onSubmit={event => { event.preventDefault(); scan(code) }}>
          <BarcodeCameraView active attempt={attempt} onDetected={scan} />
          <p>Scan the striped barcode or type the number below. House Hub only checks your own cabinet.</p>
          <label className="cab-field">Barcode number
            <input inputMode="numeric" autoComplete="off" maxLength={128} value={code} onChange={event => setCode(event.target.value)} />
          </label>
          <div className="cab-actions">
            <Button type="button" variant="ghost" icon={<RotateCcw size={17} />} onClick={() => setAttempt(n => n + 1)}>Retry camera</Button>
            <Button type="submit" disabled={!code.trim()} icon={<ScanBarcode size={18} />}>Find pack</Button>
          </div>
        </form>
      ) : (
        <section className="cab-stack">
          <p>{match}</p>
          <h3>{matches.length ? 'Which pack is it?' : 'No matching pack in your cabinet'}</h3>
          {matches.map(item => (
            <button className="cab-match" type="button" key={item.id} onClick={() => onOpen(item.id)}>
              <PackPhoto source={item.photoUrl} api={api} />
              <span><strong>{item.name}</strong>
                {[item.strengthOrForm, item.storageLocation, item.effectiveExpiryDate && displayDate(item.effectiveExpiryDate),
                  item.isHidden ? 'In history' : item.status === 'Finished' ? 'Finished' : null].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
          <Button icon={<Plus size={19} />} onClick={() => onCreate(match)}>Add as a new pack</Button>
          <Button variant="ghost" onClick={() => { setMatch(''); setCode('') }}>Scan again</Button>
        </section>
      )}
    </Dialog>
  )
}
