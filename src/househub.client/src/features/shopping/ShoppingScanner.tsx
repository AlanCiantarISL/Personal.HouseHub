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
  Undo2,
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
import type { InventoryItem, InventoryPrototypeState, ShoppingItem } from '../../lib/inventory-prototype'
import type { ScanPurchase } from '../../lib/scan-purchase'
import { isHiddenInStore } from '../../lib/shops'
import { ProductMark } from '../inventory/GroceryArt'
import { QuickAddItemSheet, type QuickAddDraft } from './QuickAddItemSheet'

type ScanStage = 'camera' | 'manual' | 'lookingUp' | 'review' | 'saving' | 'added' | 'undone' | 'quickAdd' | 'error' | 'changed'

interface Review {
  item: InventoryItem
  wanted?: ShoppingItem
}

interface ScanOutcome {
  receiptId: string
  title: string
  detail: string
}

interface ShoppingScannerProps {
  open: boolean
  storeName: string
  storeId: string
  state: InventoryPrototypeState
  categories: string[]
  onClose: () => void
  onLookup: (barcode: string) => Promise<BarcodeLookupResponse>
  onRecord: (scan: ScanPurchase) => Promise<InventoryPrototypeState>
  onUndo: (receiptId: string) => Promise<boolean>
}

/** Keep the camera off between a detection and the explicit next scan. */
export function ShoppingScanner({
  open,
  storeName,
  storeId,
  state,
  categories,
  onClose,
  onLookup,
  onRecord,
  onUndo,
}: ShoppingScannerProps) {
  const requestIdRef = useRef(0)
  const stateRef = useRef(state)
  const busyRef = useRef(false)
  const [review, setReview] = useState<Review | null>(null)
  const [stage, setStage] = useState<ScanStage>('camera')
  const [attempt, setAttempt] = useState(0)
  const [manualBarcode, setManualBarcode] = useState('')
  const [expiresOn, setExpiresOn] = useState('')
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
    setReview(null)
    setStage('camera')
    setAttempt((current) => current + 1)
    setManualBarcode('')
    setActiveBarcode('')
    setOutcome(null)
    setErrorMessage('')
    setQuickAdd(null)
  }, [open])

  const scanAgain = () => {
    requestIdRef.current += 1
    setReview(null)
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
    setExpiresOn('')
    setActiveBarcode(barcode)
    setManualBarcode(barcode)
    setErrorMessage('')

    setStage('lookingUp')
    const requestId = ++requestIdRef.current

    try {
      const response = await onLookup(barcode)
      if (requestId !== requestIdRef.current) return

      if (response.status === 'existing') {
        const { items, shopping } = stateRef.current
        const item = items.find((candidate) => candidate.id === response.existingItemId)
        if (!item || isHiddenInStore(item, storeId)) {
          setErrorMessage(item
            ? 'This product is marked as sold at another shop. Check its store settings in Inventory.'
            : 'Someone else updated this product. Return to the list and check the latest stock.')
          setStage('changed')
          return
        }
        setReview({ item, wanted: shopping.find((line) => !line.checked && line.sourceItemId === item.id) })
        setStage('review')
        return
      }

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

  const save = async (choice: Review, quantity: number, draft?: QuickAddDraft) => {
    if (busyRef.current || !Number.isSafeInteger(quantity) || quantity <= 0) return
    busyRef.current = true
    const receiptId = crypto.randomUUID()
    const requestId = ++requestIdRef.current
    setStage('saving')
    try {
      const updated = await onRecord({
        ...choice, quantity, storeId, receiptId, boughtAt: new Date().toISOString(),
        creating: Boolean(draft), expiresOn: draft?.expiresOn ?? expiresOn,
      })
      if (requestId !== requestIdRef.current) return
      const receipt = updated.shopping.find((line) => line.id === receiptId && line.bought)
      const product = updated.items.find((item) => item.id === choice.item.id)
      if (!receipt || !product) {
        setErrorMessage('The list or barcode changed. Check the latest stock before scanning again.')
        setStage('changed')
        return
      }
      const left = updated.shopping.find((line) => !line.checked && line.sourceItemId === product.id)
      setOutcome({
        receiptId,
        title: product.name,
        detail: '+' + quantity + ' saved · ' + product.quantity + ' at home'
          + (left ? ' · ' + left.quantity + ' left to buy' : ''),
      })
      navigator.vibrate?.(35)
      setStage('added')
    } catch {
      if (requestId !== requestIdRef.current) return
      setErrorMessage('Could not confirm the save. Check the basket before scanning again.')
      setStage('changed')
    } finally {
      busyRef.current = false
    }
  }

  const undo = async () => {
    if (!outcome || busyRef.current) return
    busyRef.current = true
    const requestId = ++requestIdRef.current
    setStage('saving')
    try {
      const reversed = await onUndo(outcome.receiptId)
      if (requestId !== requestIdRef.current) return
      if (!reversed) {
        setErrorMessage('That receipt has already changed. Check the basket and stock.')
        setStage('changed')
      } else {
        setStage('undone')
      }
    } catch {
      if (requestId !== requestIdRef.current) return
      setErrorMessage('Could not confirm the undo. Check the basket before trying again.')
      setStage('changed')
    } finally {
      busyRef.current = false
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Scan in ${storeName}`}
      description={stage === 'camera' ? 'Check the product first. Stock changes only when you confirm.' : undefined}
      className="inventory-scanner-dialog"
      keyboardAware
    >
      <div className="inventory-scanner">
        {stage === 'camera' && (
          <>
            <BarcodeCameraView
              active={open}
              attempt={attempt}
              readyHint="Hold one barcode in the frame"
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
            <strong>Finding this product…</strong>
            <small>House Hub checks your inventory first, then its product sources.</small>
          </div>
        )}

        {stage === 'review' && review && (
          <section className="scan-review">
            <ProductMark item={review.item} />
            <p className="eyebrow">{review.wanted ? review.wanted.quantity + ' on your list' : 'Not on your list'}</p>
            <h3>{review.item.name}</h3>
            <p>{[review.item.brand, review.item.packageSize].filter(Boolean).join(' · ')}</p>
            <p>{review.item.quantity} at home · {activeBarcode}</p>
            <label className="field">
              <span>Expiry <small>(optional)</small></span>
              <input type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} />
              {review.item.expiresOn && <small className="grocer-note">
                {expiresOn && expiresOn !== review.item.expiresOn ? 'Replaces' : 'Keeps'} the saved date for this product: {review.item.expiresOn}.
              </small>}
            </label>
            <div className="inventory-scanner__actions">
              <Button variant="ghost" onClick={scanAgain}>Rescan</Button>
              {review.wanted && review.wanted.quantity > 1 && (
                <Button variant="secondary" onClick={() => void save(review, review.wanted!.quantity)}>
                  Add all {review.wanted.quantity}
                </Button>
              )}
              <Button icon={<PackagePlus size={18} />} onClick={() => void save(review, 1)}>Add 1</Button>
            </div>
          </section>
        )}

        {stage === 'saving' && <p className="scan-review" role="status">Saving to your household…</p>}

        {stage === 'changed' && (
          <div className="scan-review" role="alert">
            <CircleAlert size={27} />
            <p>{errorMessage}</p>
            <Button onClick={onClose}>Back to list</Button>
          </div>
        )}

        {(stage === 'added' || stage === 'undone') && outcome && (
          <div className="scan-success" role="status" aria-live="polite">
            <span className="scan-success__mark"><CheckCheck size={34} /></span>
            <h3>{outcome.title}</h3>
            <p>{stage === 'added' ? outcome.detail : 'Purchase undone.'}</p>
            <div className="inventory-scanner__actions">
              {stage === 'added' && <Button variant="ghost" icon={<Undo2 size={16} />} onClick={() => void undo()}>Undo</Button>}
              <Button variant="secondary" onClick={onClose}>Done</Button>
              <Button icon={<RefreshCw size={17} />} onClick={scanAgain}>Scan next</Button>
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
            onSave={() => save({ item: createInventoryItemFromQuickAdd(quickAdd) }, quickAdd.quantity, quickAdd)}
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
      <p className="eyebrow">Barcode</p>
      <h3>Type the number below the barcode</h3>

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

/** Turns the condensed in-shop form into a full inventory record. */
function createInventoryItemFromQuickAdd(draft: QuickAddDraft): InventoryItem {
  return {
    id: crypto.randomUUID(),
    name: draft.name.trim(),
    category: draft.category.trim() || 'Uncategorized',
    quantity: Math.max(1, draft.quantity),
    lowAt: 1,
    unit: 'item',
    emoji: '📦',
    ...(draft.barcode ? { barcode: draft.barcode } : {}),
    ...(draft.brand.trim() ? { brand: draft.brand.trim() } : {}),
    ...(draft.photoUrl.trim() ? { photoUrl: draft.photoUrl.trim() } : {}),
    ...(draft.expiresOn ? { expiresOn: draft.expiresOn } : {}),
    ...(draft.provider
      ? { productLookup: { provider: draft.provider, importedAt: new Date().toISOString() } }
      : {}),
  }
}
