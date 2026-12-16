import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import type { IScannerControls } from '@zxing/browser'
import { CameraOff, LoaderCircle, ScanLine } from 'lucide-react'
import { isSupportedBarcode } from './barcode-lookup'
import './scanner.css'

export type BarcodeCameraState = 'starting' | 'ready' | 'error'

interface BarcodeCameraViewProps {
  /** While false the camera is released, so leaving the view never holds the lens open. */
  active: boolean
  /** Bump to restart the camera after an error or between scans. */
  attempt: number
  onDetected: (barcode: string) => void
  onStateChange?: (state: BarcodeCameraState, message: string) => void
  className?: string
  /** Shown under the frame once the camera is live. */
  readyHint?: string
}

/**
 * The live rear-camera barcode reader shared by Inventory and Shopping. Both screens do very
 * different things with a scan, but the camera lifecycle and zxing wiring are identical, so it
 * lives here once.
 */
export function BarcodeCameraView({
  active,
  attempt,
  onDetected,
  onStateChange,
  className = '',
  readyHint = 'Hold the barcode inside the frame',
}: BarcodeCameraViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const controlsRef = useRef<IScannerControls | null>(null)
  const detectedRef = useRef(false)
  const onDetectedRef = useRef(onDetected)
  const onStateChangeRef = useRef(onStateChange)
  const [state, setState] = useState<BarcodeCameraState>('starting')
  const [message, setMessage] = useState('')

  onDetectedRef.current = onDetected
  onStateChangeRef.current = onStateChange

  useEffect(() => {
    if (!active) {
      stopBarcodeCamera(videoRef.current, controlsRef)
      return
    }

    let cancelled = false
    let localControls: IScannerControls | null = null
    detectedRef.current = false
    report('starting', '')

    const startCamera = async () => {
      if (!window.isSecureContext) {
        report('error', 'Camera scanning needs the secure House Hub address. Open the Tailscale HTTPS link, or enter the barcode below.')
        return
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        report('error', 'This browser cannot use the camera. Enter the barcode below instead.')
        return
      }

      try {
        const { BarcodeFormat, BrowserMultiFormatReader } = await import('@zxing/browser')
        if (cancelled) return
        const reader = new BrowserMultiFormatReader(undefined, {
          delayBetweenScanAttempts: 120,
          delayBetweenScanSuccess: 800,
        })
        reader.possibleFormats = [
          BarcodeFormat.EAN_8,
          BarcodeFormat.EAN_13,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
        ]
        localControls = await reader.decodeFromConstraints(
          {
            audio: false,
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
          },
          videoRef.current ?? undefined,
          (result, _error, controls) => {
            if (!result || detectedRef.current || cancelled) return
            if (!isSupportedBarcode(result.getText())) return
            detectedRef.current = true
            controls.stop()
            navigator.vibrate?.(35)
            onDetectedRef.current(result.getText())
          },
        )

        if (cancelled) {
          localControls.stop()
          return
        }
        controlsRef.current = localControls
        report('ready', '')
      } catch (error) {
        if (cancelled) return
        report('error', cameraErrorMessage(error))
      }
    }

    void startCamera()
    return () => {
      cancelled = true
      localControls?.stop()
      stopBarcodeCamera(videoRef.current, controlsRef)
    }

    function report(next: BarcodeCameraState, nextMessage: string) {
      if (cancelled) return
      setState(next)
      setMessage(nextMessage)
      onStateChangeRef.current?.(next, nextMessage)
    }
  }, [active, attempt])

  return (
    <div className={`inventory-scanner__camera inventory-scanner__camera--${state} ${className}`.trim()}>
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        disablePictureInPicture
        aria-label="Live rear camera barcode scanner"
        onPlaying={() => setState('ready')}
      />
      <div className="inventory-scanner__shade" aria-hidden="true">
        <span className="inventory-scanner__frame"><i /></span>
      </div>
      {state === 'starting' && (
        <div className="inventory-scanner__camera-message" role="status" aria-live="polite">
          <LoaderCircle className="button__spinner" size={28} />
          <strong>Starting rear camera…</strong>
          <small>You may be asked to allow camera access.</small>
        </div>
      )}
      {state === 'error' && (
        <div className="inventory-scanner__camera-message inventory-scanner__camera-message--error" role="alert">
          <CameraOff size={30} />
          <strong>Camera unavailable</strong>
          <small>{message}</small>
        </div>
      )}
      {state === 'ready' && (
        <span className="inventory-scanner__camera-status" role="status" aria-live="polite">
          <ScanLine size={15} /> {readyHint}
        </span>
      )}
    </div>
  )
}

export function stopBarcodeCamera(
  video: HTMLVideoElement | null,
  controlsRef: MutableRefObject<IScannerControls | null>,
) {
  controlsRef.current?.stop()
  controlsRef.current = null
  const stream = video?.srcObject
  if (typeof MediaStream !== 'undefined' && stream instanceof MediaStream) {
    stream.getTracks().forEach((track) => track.stop())
  }
  if (video) video.srcObject = null
}

function cameraErrorMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return 'Camera permission is off. Allow Camera for House Hub in Safari Settings, then try again.'
    }
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
      return 'No usable rear camera was found on this device.'
    }
    if (error.name === 'NotReadableError' || error.name === 'AbortError') {
      return 'The camera is busy in another app. Close it there, then try again.'
    }
  }
  return 'House Hub could not start the camera. You can still type the barcode manually.'
}
