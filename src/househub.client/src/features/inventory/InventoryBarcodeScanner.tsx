import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Barcode,
  Camera,
  Check,
  CircleAlert,
  Keyboard,
  LoaderCircle,
  PackageCheck,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { Dialog } from '../../components/overlays/Dialog'
import { Button } from '../../components/ui/Button'
import type { InventoryItem } from '../../lib/inventory-prototype'
import { BarcodeCameraView, type BarcodeCameraState } from './BarcodeCameraView'
import {
  createBarcodeProductReview,
  createInventoryItemFromBarcodeReview,
  findInventoryItemByBarcode,
  getBarcodeValidationMessage,
  normalizeBarcode,
  type BarcodeLookupResponse,
  type BarcodeProduct,
  type BarcodeProductReview,
} from './barcode-lookup'

type ScannerStage = 'camera' | 'manual' | 'lookingUp' | 'result' | 'lookupError'

interface InventoryBarcodeScannerProps {
  blocked: boolean
  unconfirmed: boolean
  open: boolean
  items: InventoryItem[]
  categories: string[]
  onClose: () => void
  onLookup: (barcode: string) => Promise<BarcodeLookupResponse>
  onRefresh: () => Promise<void>
  onSave: (item: InventoryItem) => void
  onIncrement: (item: InventoryItem) => void
  onEdit: (item: InventoryItem) => void
  onManualEntry: (barcode: string) => void
  onExistingFound: (item: InventoryItem) => void
}

export function InventoryBarcodeScanner({
  blocked,
  unconfirmed,
  open,
  items,
  categories,
  onClose,
  onLookup,
  onRefresh,
  onSave,
  onIncrement,
  onEdit,
  onManualEntry,
  onExistingFound,
}: InventoryBarcodeScannerProps) {
  const requestIdRef = useRef(0)
  const beginLookupRef = useRef<(barcode: string) => void>(() => undefined)
  const revealedExistingIdRef = useRef<string | null>(null)
  const [stage, setStage] = useState<ScannerStage>('camera')
  const [cameraState, setCameraState] = useState<BarcodeCameraState>('starting')
  const [manualBarcode, setManualBarcode] = useState('')
  const [activeBarcode, setActiveBarcode] = useState('')
  const [lookupResult, setLookupResult] = useState<BarcodeLookupResponse | null>(null)
  const [lookupError, setLookupError] = useState('')
  const [review, setReview] = useState<BarcodeProductReview | null>(null)
  const [cameraAttempt, setCameraAttempt] = useState(0)
  const [refreshingExisting, setRefreshingExisting] = useState(false)
  const [existingRefreshError, setExistingRefreshError] = useState('')

  const existingItem = useMemo(() => {
    if (lookupResult?.status !== 'existing') return undefined
    return items.find((item) => item.id === lookupResult.existingItemId)
      ?? findInventoryItemByBarcode(items, lookupResult.barcode)
  }, [items, lookupResult])

  const beginLookup = async (rawBarcode: string) => {
    const barcode = normalizeBarcode(rawBarcode)
    if (!barcode) return

    // Leaving the camera stage unmounts BarcodeCameraView, which releases the lens itself.
    setActiveBarcode(barcode)
    setManualBarcode(barcode)
    setLookupError('')
    setLookupResult(null)
    setReview(null)
    setRefreshingExisting(false)
    setExistingRefreshError('')
    revealedExistingIdRef.current = null
    setStage('lookingUp')
    const requestId = ++requestIdRef.current

    try {
      const response = await onLookup(barcode)
      if (requestId !== requestIdRef.current) return
      setLookupResult(response)
      setReview(response.status === 'found' && response.product
        ? createBarcodeProductReview(response, categories)
        : null)
      setStage('result')

      if (response.status === 'existing') {
        const item = items.find((candidate) => candidate.id === response.existingItemId)
          ?? findInventoryItemByBarcode(items, response.barcode)
        if (item) {
          revealedExistingIdRef.current = item.id
          onExistingFound(item)
        } else {
          setRefreshingExisting(true)
          try {
            await onRefresh()
          } catch {
            if (requestId === requestIdRef.current) {
              setExistingRefreshError('This device could not refresh the shared record yet. No stock changes were made.')
            }
          } finally {
            if (requestId === requestIdRef.current) setRefreshingExisting(false)
          }
        }
      }
    } catch (error) {
      if (requestId !== requestIdRef.current) return
      setLookupError(error instanceof Error ? error.message : 'House Hub could not look up that barcode.')
      setStage('lookupError')
    }
  }
  beginLookupRef.current = (barcode) => void beginLookup(barcode)

  useEffect(() => {
    if (!existingItem || lookupResult?.status !== 'existing') return
    if (revealedExistingIdRef.current === existingItem.id) return
    revealedExistingIdRef.current = existingItem.id
    onExistingFound(existingItem)
  }, [existingItem, lookupResult?.status, onExistingFound])

  useEffect(() => {
    if (!open) {
      requestIdRef.current += 1
      return
    }

    setStage('camera')
    setCameraState('starting')
    setManualBarcode('')
    setActiveBarcode('')
    setLookupResult(null)
    setLookupError('')
    setReview(null)
    setRefreshingExisting(false)
    setExistingRefreshError('')

    return () => {
      requestIdRef.current += 1
    }
  }, [open])

  const scanAnother = () => {
    setLookupResult(null)
    setReview(null)
    setLookupError('')
    setRefreshingExisting(false)
    setActiveBarcode('')
    setManualBarcode('')
    setCameraAttempt((attempt) => attempt + 1)
    setStage('camera')
  }

  const close = () => {
    requestIdRef.current += 1
    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Scan inventory"
      description="Check what’s already at home or add a new product."
      className="inventory-scanner-dialog"
      keyboardAware
    >
      {unconfirmed && <p role="alert">Couldn’t confirm the save. Close this window and refresh before trying again.</p>}
      <fieldset disabled={blocked} className="inventory-scanner">
        {stage === 'camera' && (
          <>
            <BarcodeCameraView
              active={open}
              attempt={cameraAttempt}
              onDetected={(barcode) => beginLookupRef.current(barcode)}
              onStateChange={(state) => setCameraState(state)}
            />
            <div className="inventory-scanner__tips">
              <span><Camera size={18} /></span>
              <p><strong>For a quick scan</strong><small>Fill the frame, keep the product still, and avoid glare.</small></p>
            </div>
            <div className="inventory-scanner__actions">
              {cameraState === 'error' && (
                <Button variant="secondary" icon={<RefreshCw size={17} />} onClick={scanAnother}>Try camera again</Button>
              )}
              <Button variant="secondary" icon={<Keyboard size={17} />} onClick={() => setStage('manual')}>Enter barcode instead</Button>
            </div>
          </>
        )}

        {stage === 'manual' && (
          <ManualBarcodeForm
            value={manualBarcode}
            onChange={setManualBarcode}
            onSubmit={() => void beginLookup(manualBarcode)}
            onCamera={scanAnother}
          />
        )}

        {stage === 'lookingUp' && (
          <div className="inventory-scanner__waiting" role="status" aria-live="polite">
            <span><LoaderCircle className="button__spinner" size={31} /></span>
            <p className="eyebrow">Barcode {activeBarcode}</p>
            <strong>Looking for product details…</strong>
            <small>House Hub checks your inventory first, then its product sources.</small>
          </div>
        )}

        {stage === 'lookupError' && (
          <ScannerError
            barcode={activeBarcode}
            message={lookupError}
            onRetry={() => void beginLookup(activeBarcode)}
            onManual={() => onManualEntry(activeBarcode)}
            onScanAnother={scanAnother}
          />
        )}

        {stage === 'result' && lookupResult?.status === 'existing' && (
          <ExistingProductResult
            barcode={lookupResult.barcode}
            item={existingItem}
            product={lookupResult.product}
            refreshing={refreshingExisting}
            refreshError={existingRefreshError}
            onIncrement={() => existingItem && onIncrement(existingItem)}
            onEdit={() => existingItem && onEdit(existingItem)}
            onRefresh={async () => {
              setRefreshingExisting(true)
              setExistingRefreshError('')
              try {
                await onRefresh()
              } catch {
                setExistingRefreshError('This device could not refresh the shared record yet. No stock changes were made.')
              } finally {
                setRefreshingExisting(false)
              }
            }}
            onScanAnother={scanAnother}
          />
        )}

        {stage === 'result' && lookupResult?.status === 'found' && review && (
          <ProductReviewForm
            value={review}
            categories={categories}
            warnings={lookupResult.warnings ?? []}
            onChange={setReview}
            onSave={() => {
              const item = createInventoryItemFromBarcodeReview(
                review,
                crypto.randomUUID(),
              )
              onSave(item)
            }}
            onScanAnother={scanAnother}
          />
        )}

        {stage === 'result' && lookupResult?.status === 'notFound' && (
          <NotFoundResult
            barcode={lookupResult.barcode}
            warnings={lookupResult.warnings ?? []}
            onManual={() => onManualEntry(lookupResult.barcode)}
            onScanAnother={scanAnother}
          />
        )}
      </fieldset>
    </Dialog>
  )
}

function ManualBarcodeForm({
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
      <p>This works exactly like a camera scan and keeps the barcode on the item.</p>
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
          aria-describedby="manual-barcode-help"
        />
        {visibleValidation
          ? <small className="field-error" id="manual-barcode-help" role="alert">{visibleValidation}</small>
          : <small className="form-hint" id="manual-barcode-help">Use an 8, 12, 13, or 14 digit EAN, UPC, or GTIN.</small>}
      </label>
      <div className="inventory-scanner__actions inventory-scanner__actions--sticky">
        <Button type="button" variant="ghost" icon={<Camera size={17} />} onClick={onCamera}>Use camera</Button>
        <Button type="submit" icon={<Barcode size={17} />} disabled={Boolean(validationMessage)}>Look up product</Button>
      </div>
    </form>
  )
}

function ExistingProductResult({
  barcode,
  item,
  product,
  refreshing,
  refreshError,
  onIncrement,
  onEdit,
  onRefresh,
  onScanAnother,
}: {
  barcode: string
  item?: InventoryItem
  product?: BarcodeProduct | null
  refreshing: boolean
  refreshError: string
  onIncrement: () => void
  onEdit: () => void
  onRefresh: () => Promise<void>
  onScanAnother: () => void
}) {
  if (!item) {
    return (
      <div className="inventory-scanner__existing">
        <span className="inventory-scanner__result-mark inventory-scanner__result-mark--success"><PackageCheck size={30} /></span>
        <p className="eyebrow">Already in Inventory</p>
        <h3>{product?.name || 'Existing product found'}</h3>
        <p role="status" aria-live="polite">
          {refreshing
            ? 'Refreshing the shared inventory before any stock changes are allowed…'
            : 'The server found this item, but this device has not received the record yet. Refresh it before editing stock.'}
        </p>
        <div className="inventory-scanner__existing-card inventory-scanner__existing-card--pending">
          <div className="inventory-scanner__product-image">
            {product?.photoUrl ? <img src={product.photoUrl} alt="" /> : <Barcode size={34} />}
          </div>
          <div>
            <small>{[product?.brand, product?.packageSize].filter(Boolean).join(' · ') || 'Shared household inventory'}</small>
            <strong>{product?.name || 'Existing item'}</strong>
            <span><Barcode size={13} /> {barcode}</span>
          </div>
        </div>
        {refreshError && <small className="inventory-scanner__result-note" role="alert">{refreshError}</small>}
        <div className="inventory-scanner__actions">
          <Button variant="ghost" onClick={onScanAnother}>Scan another</Button>
          <Button variant="secondary" icon={<RefreshCw size={17} />} busy={refreshing} onClick={() => void onRefresh()}>
            {refreshing ? 'Refreshing…' : 'Refresh inventory'}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="inventory-scanner__existing">
      <span className="inventory-scanner__result-mark inventory-scanner__result-mark--success"><PackageCheck size={30} /></span>
      <p className="eyebrow">Already in Inventory</p>
      <h3>{item.name}</h3>
      <p>Change your stock or edit the details.</p>
      <div className="inventory-scanner__existing-card">
        <div className="inventory-scanner__product-image">
          {item.photoUrl ? <img src={item.photoUrl} alt="" /> : <PackageCheck size={30}/>}
        </div>
        <div>
          <small>{[item.brand, item.packageSize].filter(Boolean).join(' · ') || item.category}</small>
          <strong role="status">{item.quantity} {item.unit} at home</strong>
          <span><Barcode size={13} /> {barcode}</span>
        </div>
      </div>
      <div className="inventory-scanner__actions inventory-scanner__actions--wrap">
        <Button variant="secondary" icon={<RefreshCw size={17} />} onClick={onScanAnother}>Scan another</Button>
        <Button variant="secondary" onClick={onEdit}>Edit item</Button>
        <Button icon={<Plus size={18} />} onClick={onIncrement}>Add 1 to stock</Button>
      </div>
    </div>
  )
}

function ProductReviewForm({
  value,
  categories,
  warnings,
  onChange,
  onSave,
  onScanAnother,
}: {
  value: BarcodeProductReview
  categories: string[]
  warnings: string[]
  onChange: (value: BarcodeProductReview) => void
  onSave: () => void
  onScanAnother: () => void
}) {
  const [imageFailed, setImageFailed] = useState(false)
  const categoryOptions = useMemo(
    () => [...new Set([value.category, ...categories].filter(Boolean))],
    [categories, value.category],
  )
  const barcodeValidation = getBarcodeValidationMessage(value.barcode, true)
  const update = <K extends keyof BarcodeProductReview>(field: K, next: BarcodeProductReview[K]) => {
    onChange({ ...value, [field]: next })
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (value.name.trim() && !barcodeValidation) onSave()
  }

  useEffect(() => setImageFailed(false), [value.photoUrl])

  return (
    <form className="inventory-product-review" onSubmit={submit}>
      <div className="inventory-product-review__hero">
        <div className="inventory-product-review__image">
          {value.photoUrl && !imageFailed
            ? <img src={value.photoUrl} alt={`Suggested product image for ${value.name || 'scanned item'}`} onError={() => setImageFailed(true)} />
            : <Barcode size={38} />}
        </div>
        <div>
          <p className="eyebrow"><Sparkles size={13} /> Product found</p>
          <h3>{value.name || 'Review this product'}</h3>
          <span>{[value.brand, value.packageSize].filter(Boolean).join(' · ') || `Found via ${value.provider}`}</span>
        </div>
      </div>

      <p className="inventory-product-review__intro">Check the suggested details before saving. Nothing is added until you press “Add to Inventory”.</p>
      {warnings.length > 0 && (
        <div className="inventory-product-review__warnings">
          <CircleAlert size={17} />
          <span>{warnings.join(' ')}</span>
        </div>
      )}

      <div className="inventory-product-review__fields">
        <label className="field inventory-product-review__wide">
          <span>Name</span>
          <input value={value.name} onChange={(event) => update('name', event.target.value)} />
        </label>
        <label className="field">
          <span>Brand <small>Optional</small></span>
          <input value={value.brand} onChange={(event) => update('brand', event.target.value)} placeholder="e.g. Kellogg's" />
        </label>
        <label className="field">
          <span>Pack size <small>Optional</small></span>
          <input value={value.packageSize} onChange={(event) => update('packageSize', event.target.value)} placeholder="e.g. 500 g" />
        </label>
        <label className="field">
          <span>Category</span>
          <select value={value.category} onChange={(event) => update('category', event.target.value)}>
            {categoryOptions.map((category) => <option key={category}>{category}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Barcode</span>
          <input
            value={value.barcode}
            onChange={(event) => update('barcode', event.target.value)}
            inputMode="numeric"
            aria-invalid={Boolean(barcodeValidation)}
          />
          {barcodeValidation && <small className="field-error" role="alert">{barcodeValidation}</small>}
        </label>
        <label className="field">
          <span>Quantity</span>
          <input type="number" min="0" value={value.quantity} onChange={(event) => update('quantity', Number(event.target.value))} />
        </label>
        <label className="field">
          <span>Warn at</span>
          <input type="number" min="0" value={value.lowAt} onChange={(event) => update('lowAt', Number(event.target.value))} />
        </label>
        <label className="field">
          <span>Unit</span>
          <input value={value.unit} onChange={(event) => update('unit', event.target.value)} placeholder="items, packs…" />
        </label>
        <label className="field">
          <span>PAMA Aisle <small>Optional</small></span>
          <input type="number" min="0" step="1" inputMode="numeric" value={value.pamaAisle} onChange={(event) => update('pamaAisle', event.target.value)} />
        </label>
        <label className="field inventory-product-review__wide">
          <span>Product image URL <small>Optional</small></span>
          <input value={value.photoUrl} onChange={(event) => update('photoUrl', event.target.value)} inputMode="url" />
        </label>
      </div>

      <div className="inventory-product-review__source">
        <Check size={15} />
        <span>
          Product information from{' '}
          {value.sourceUrl
            ? <a href={value.sourceUrl} target="_blank" rel="noreferrer">{value.provider}</a>
            : <strong>{value.provider}</strong>}
          {value.attribution ? ` · ${value.attribution}` : ''}
        </span>
      </div>
      <div className="inventory-scanner__actions inventory-scanner__actions--sticky">
        <Button type="button" variant="ghost" icon={<RefreshCw size={17} />} onClick={onScanAnother}>Scan another</Button>
        <Button type="submit" icon={<Plus size={18} />} disabled={!value.name.trim() || Boolean(barcodeValidation)}>Add to Inventory</Button>
      </div>
    </form>
  )
}

function NotFoundResult({
  barcode,
  warnings,
  onManual,
  onScanAnother,
}: {
  barcode: string
  warnings: string[]
  onManual: () => void
  onScanAnother: () => void
}) {
  return (
    <div className="inventory-scanner__result">
      <span className="inventory-scanner__result-mark"><Barcode size={29} /></span>
      <p className="eyebrow">Barcode {barcode}</p>
      <h3>No public product match</h3>
      <p>That is common for local products. Add it normally and House Hub will remember this barcode from now on.</p>
      {warnings.length > 0 && <small className="inventory-scanner__result-note">{warnings.join(' ')}</small>}
      <div className="inventory-scanner__actions">
        <Button variant="secondary" icon={<RefreshCw size={17} />} onClick={onScanAnother}>Scan another</Button>
        <Button icon={<Plus size={18} />} onClick={onManual}>Enter product details</Button>
      </div>
    </div>
  )
}

function ScannerError({
  barcode,
  message,
  onRetry,
  onManual,
  onScanAnother,
}: {
  barcode: string
  message: string
  onRetry: () => void
  onManual: () => void
  onScanAnother: () => void
}) {
  return (
    <div className="inventory-scanner__result inventory-scanner__result--error" role="alert">
      <span className="inventory-scanner__result-mark"><CircleAlert size={29} /></span>
      <p className="eyebrow">{barcode ? `Barcode ${barcode}` : 'Product lookup'}</p>
      <h3>We could not finish the lookup</h3>
      <p>{message}</p>
      <div className="inventory-scanner__actions inventory-scanner__actions--wrap">
        <Button variant="ghost" onClick={onScanAnother}>Cancel and rescan</Button>
        <Button variant="secondary" icon={<Keyboard size={17} />} onClick={onManual}>Enter details</Button>
        <Button icon={<RefreshCw size={17} />} onClick={onRetry}>Try again</Button>
      </div>
    </div>
  )
}

