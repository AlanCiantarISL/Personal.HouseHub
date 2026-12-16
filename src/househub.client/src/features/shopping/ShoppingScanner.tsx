import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Barcode,
  Camera,
  CheckCheck,
  CircleAlert,
  Keyboard,
  LoaderCircle,
  PackagePlus,
  RefreshCw,
} from 'lucide-react'
import { Dialog } from '../../components/overlays/Dialog'
import { Button } from '../../components/ui/Button'
import { BarcodeCameraView } from '../inventory/BarcodeCameraView'
import {
  getBarcodeValidationMessage,
  mapLookupCategory,
  normalizeBarcode,
  type BarcodeLookupResponse,
} from '../inventory/barcode-lookup'
import type { InventoryItem, InventoryPrototypeState } from '../../lib/inventory-prototype'
import { findWantedLineByBarcode } from '../../lib/shopping-list'
import { QuickAddItemSheet, type QuickAddDraft } from './QuickAddItemSheet'

type ScanStage = 'camera' | 'manual' | 'lookingUp' | 'crossedOff' | 'added' | 'quickAdd' | 'error'

interface ScanOutcome {
  title: string
  detail: string
}

interface ShoppingScannerProps {
  open: boolean
  storeName: string
  state: InventoryPrototypeState
  categories: string[]
  onClose: () => void
  onLookup: (barcode: string) => Promise<BarcodeLookupResponse>
  /** Crosses off an existing line. Returns the name shown in the confirmation. */
  onCrossOff: (lineId: string) => void
  /** Records an inventory item as bought, adding it to the crossed-off section. */
  onBought: (item: InventoryItem) => void
  /** Creates a new inventory item and records it as bought. */
  onCreate: (draft: QuickAddDraft) => Promise<InventoryItem>
}

/**
 * The in-shop scanner. Unlike the Inventory scanner, its first question is "is this already on
 * the list?", because that is what you are doing in a shop: confirming what you picked up.
 */
export function ShoppingScanner({
  open,
  storeName,
  state,
  categories,
  onClose,
  onLookup,
  onCrossOff,
  onBought,
  onCreate,
}: ShoppingScannerProps) {
  const requestIdRef = useRef(0)
  const stateRef = useRef(state)
  const [stage, setStage] = useState<ScanStage>('camera')
  const [attempt, setAttempt] = useState(0)
  const [manualBarcode, setManualBarcode] = useState('')
  const [activeBarcode, setActiveBarcode] = useState('')
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [quickAdd, setQuickAdd] = useState<QuickAddDraft | null>(null)

  stateRef.current = state

  useEffect(() => {
    if (!open) {
      requestIdRef.current += 1
      return
    }
    setStage('camera')
    setAttempt((current) => current + 1)
    setManualBarcode('')
    setActiveBarcode('')
    setOutcome(null)
    setErrorMessage('')
    setQuickAdd(null)
  }, [open])

  const scanAgain = () => {
    setOutcome(null)
    setErrorMessage('')
    setActiveBarcode('')
    setManualBarcode('')
    setQuickAdd(null)
    setAttempt((current) => current + 1)
    setStage('camera')
  }

  const handleBarcode = async (rawBarcode: string) => {
    const barcode = normalizeBarcode(rawBarcode)
    if (!barcode) return
    setActiveBarcode(barcode)
    setManualBarcode(barcode)
    setErrorMessage('')

    // 1. Anything already on the list wins, with no network round trip at all.
    const wanted = findWantedLineByBarcode(stateRef.current, barcode)
    if (wanted) {
      onCrossOff(wanted.item.id)
      setOutcome({ title: wanted.displayName, detail: 'Crossed off the list.' })
      setStage('crossedOff')
      return
    }

    setStage('lookingUp')
    const requestId = ++requestIdRef.current

    try {
      const response = await onLookup(barcode)
      if (requestId !== requestIdRef.current) return

      // 2. Already a known product, so record it as bought without asking anything.
      if (response.status === 'existing') {
        const item = stateRef.current.items.find((candidate) => candidate.id === response.existingItemId)
        if (item) {
          onBought(item)
          setOutcome({ title: item.name, detail: 'Added to the crossed-off list.' })
          setStage('added')
          return
        }
      }

      // 3. New to the household: ask for the little that cannot be guessed.
      setQuickAdd({
        barcode,
        name: response.product?.name?.trim() ?? '',
        brand: response.product?.brand?.trim() ?? '',
        category: mapLookupCategory(
          response.product?.suggestedCategory ?? response.product?.category,
          categories,
        ),
        photoUrl: response.product?.photoUrl?.trim() ?? response.product?.imageUrl?.trim() ?? '',
        quantity: 1,
        expiresOn: '',
        provider: response.product?.provider?.trim() ?? '',
      })
      setStage('quickAdd')
    } catch (error) {
      if (requestId !== requestIdRef.current) return
      setErrorMessage(error instanceof Error ? error.message : 'House Hub could not look up that barcode.')
      setStage('error')
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Scan in ${storeName}`}
      description="Scanning something on the list crosses it off. Anything else can be added on the spot."
      className="inventory-scanner-dialog"
      keyboardAware
    >
      <div className="inventory-scanner">
        {stage === 'camera' && (
          <>
            <BarcodeCameraView
              active={open}
              attempt={attempt}
              readyHint="Scan to cross it off"
              onDetected={(barcode) => void handleBarcode(barcode)}
            />
            <div className="inventory-scanner__actions">
              <Button variant="secondary" icon={<Keyboard size={17} />} onClick={() => setStage('manual')}>
                Enter barcode instead
              </Button>
            </div>
          </>
        )}

        {stage === 'manual' && (
          <ManualEntry
            value={manualBarcode}
            onChange={setManualBarcode}
            onSubmit={() => void handleBarcode(manualBarcode)}
            onCamera={scanAgain}
          />
        )}

        {stage === 'lookingUp' && (
          <div className="inventory-scanner__waiting" role="status" aria-live="polite">
            <span><LoaderCircle className="button__spinner" size={31} /></span>
            <p className="eyebrow">Barcode {activeBarcode}</p>
            <strong>Not on the list — looking it up…</strong>
            <small>House Hub checks your inventory first, then its product sources.</small>
          </div>
        )}

        {(stage === 'crossedOff' || stage === 'added') && outcome && (
          <div className="scan-success" role="status" aria-live="polite">
            <span className="scan-success__mark"><CheckCheck size={34} /></span>
            <h3>{outcome.title}</h3>
            <p>{outcome.detail}</p>
            <div className="inventory-scanner__actions">
              <Button variant="secondary" onClick={onClose}>Done</Button>
              <Button icon={<RefreshCw size={17} />} onClick={scanAgain}>Scan the next one</Button>
            </div>
          </div>
        )}

        {stage === 'quickAdd' && quickAdd && (
          <QuickAddItemSheet
            draft={quickAdd}
            storeName={storeName}
            categories={categories}
            onChange={setQuickAdd}
            onCancel={scanAgain}
            onSave={async () => {
              const created = await onCreate(quickAdd)
              setOutcome({ title: created.name, detail: 'Added to Inventory and crossed off.' })
              setStage('added')
            }}
          />
        )}

        {stage === 'error' && (
          <div className="inventory-scanner__result inventory-scanner__result--error" role="alert">
            <span className="inventory-scanner__result-mark"><CircleAlert size={29} /></span>
            <p className="eyebrow">{activeBarcode ? `Barcode ${activeBarcode}` : 'Product lookup'}</p>
            <h3>We could not finish the lookup</h3>
            <p>{errorMessage}</p>
            <div className="inventory-scanner__actions inventory-scanner__actions--wrap">
              <Button variant="ghost" onClick={scanAgain}>Cancel and rescan</Button>
              <Button
                variant="secondary"
                icon={<PackagePlus size={17} />}
                onClick={() => {
                  setQuickAdd({
                    barcode: activeBarcode,
                    name: '',
                    brand: '',
                    category: categories[0] ?? 'Uncategorized',
                    photoUrl: '',
                    quantity: 1,
                    expiresOn: '',
                    provider: '',
                  })
                  setStage('quickAdd')
                }}
              >
                Add it anyway
              </Button>
              <Button icon={<RefreshCw size={17} />} onClick={() => void handleBarcode(activeBarcode)}>Try again</Button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  )
}

function ManualEntry({
  value,
  onChange,
  onSubmit,
  onCamera,
}: {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  onCamera: () => void
}) {
  const [submitted, setSubmitted] = useState(false)
  const validationMessage = getBarcodeValidationMessage(value, true)
  const visibleValidation = submitted || normalizeBarcode(value) ? validationMessage : null

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (validationMessage) return
    onSubmit()
  }

  return (
    <form className="inventory-scanner__manual" onSubmit={submit}>
      <span className="inventory-scanner__result-mark"><Keyboard size={28} /></span>
      <p className="eyebrow">Manual fallback</p>
      <h3>Type the number below the barcode</h3>
      <p>This works exactly like a camera scan.</p>
      <label className="field">
        <span>Barcode number</span>
        <input
          autoFocus
          value={value}
          onChange={(event) => onChange(event.target.value)}
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="search"
          placeholder="e.g. 5000112546415"
          aria-invalid={Boolean(visibleValidation)}
          aria-describedby="shopping-barcode-help"
        />
        {visibleValidation
          ? <small className="field-error" id="shopping-barcode-help" role="alert">{visibleValidation}</small>
          : <small className="form-hint" id="shopping-barcode-help">Use an 8, 12, 13, or 14 digit EAN, UPC, or GTIN.</small>}
      </label>
      <div className="inventory-scanner__actions inventory-scanner__actions--sticky">
        <Button type="button" variant="ghost" icon={<Camera size={17} />} onClick={onCamera}>Use camera</Button>
        <Button type="submit" icon={<Barcode size={17} />} disabled={Boolean(validationMessage)}>Check the list</Button>
      </div>
    </form>
  )
}
