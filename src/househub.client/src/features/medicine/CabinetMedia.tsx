import { useEffect, useRef, useState } from 'react'
import { ImageOff, PackageOpen } from 'lucide-react'
import type { CabinetApi } from './cabinetApi'

interface MediaProps {
  source: string | File
  api: CabinetApi
  description: string
  thumbnail?: boolean
}

export function CabinetMedia({ source, api, description, thumbnail = false }: MediaProps) {
  const box = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(!thumbnail || !window.IntersectionObserver)
  const [media, setMedia] = useState<{ url: string; pdf: boolean; source: MediaProps['source'] } | null>(null)
  const [failed, setFailed] = useState(false)

  // A phone only needs to download nearby labels. Release large photos when scrolled away.
  useEffect(() => {
    if (!thumbnail || !window.IntersectionObserver || !box.current) return
    const observer = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)), { rootMargin: '350px' })
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [thumbnail])

  useEffect(() => {
    setFailed(false)
    setMedia(null)
    if (!visible) return
    const controller = new AbortController()
    let url: string | undefined
    const read = async () => {
      try {
        const file = typeof source === 'string' ? await api.media(source, controller.signal) : source
        if (controller.signal.aborted) return
        url = URL.createObjectURL(file)
        setMedia({ source, url, pdf: file.type === 'application/pdf' })
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
    }
    void read()
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [api, source, visible])

  return (
    <span ref={box} className="cab-media">
      {failed ? <span className="cab-failed"><ImageOff aria-hidden="true" size={22} />
        <span className={thumbnail ? 'sr-only' : undefined}>Could not load {description.toLowerCase()}.</span></span>
        : media?.source === source
          ? media.pdf ? <iframe src={media.url} title={description} />
            : <img alt={description} src={media.url} onError={() => setFailed(true)} />
          : <span className="sr-only">Loading {description.toLowerCase()}</span>}
    </span>
  )
}

export function PackPhoto({ source, api, large = false }: {
  source: string | null; api: CabinetApi; large?: boolean
}) {
  return (
    <span className={'cab-photo' + (large ? ' cab-photo--large' : '')}>
      {source ? <CabinetMedia source={source} api={api} description="Pack photo" thumbnail={!large} />
        : <><PackageOpen aria-hidden="true" size={large ? 34 : 26} strokeWidth={1.6} />
          <span className={!large ? 'sr-only' : undefined}>No photo</span></>}
    </span>
  )
}
