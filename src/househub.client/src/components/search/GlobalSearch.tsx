import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Box, LoaderCircle, Search, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { apiRequest } from '../../api/client'
import type { SearchResult } from '../../api/types'
import { ModalBase } from '../overlays/ModalBase'

interface GlobalSearchProps {
  open: boolean
  onClose: () => void
}

export function GlobalSearch({ open, onClose }: GlobalSearchProps) {
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  const results = useQuery({
    queryKey: ['global-search', query],
    queryFn: () => apiRequest<SearchResult[]>(`/api/search?q=${encodeURIComponent(query)}`),
    enabled: query.trim().length >= 2,
  })
  const combinedResults = results.data ?? []

  useEffect(() => {
    if (open) {
      setQuery('')
      window.requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  useEffect(() => setSelectedIndex(0), [query, combinedResults.length])

  const chooseResult = (result: SearchResult) => {
    navigate(result.destination)
    onClose()
  }

  return (
    <ModalBase open={open} onClose={onClose} panelClassName="search-dialog" labelledBy="global-search-title" keyboardAware>
      <h2 id="global-search-title" className="sr-only">Search House Hub</h2>
      <div className="search-input-wrap">
        <Search size={23} />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && combinedResults.length > 0) {
              event.preventDefault()
              setSelectedIndex((current) => (current + 1) % combinedResults.length)
            } else if (event.key === 'ArrowUp' && combinedResults.length > 0) {
              event.preventDefault()
              setSelectedIndex((current) => (current - 1 + combinedResults.length) % combinedResults.length)
            } else if (event.key === 'Enter' && combinedResults[selectedIndex]) {
              event.preventDefault()
              chooseResult(combinedResults[selectedIndex])
            }
          }}
          placeholder="Search everything…"
          aria-label="Search everything"
        />
        {results.isFetching && <LoaderCircle className="button__spinner" size={20} />}
        <button className="icon-button" onClick={onClose} aria-label="Close search"><X size={20} /></button>
      </div>

      <div className="search-results">
        {query.trim().length < 2 ? (
          <div className="search-prompt">
            <div className="search-prompt__mark"><Search size={26} /></div>
            <h3>One search, the whole household</h3>
            <p>Find medicines, inventory, recipes, chores, notes, records, and every destination from one place.</p>
          </div>
        ) : results.isError ? (
          <div className="search-prompt">
            <h3>Search is temporarily unavailable</h3>
            <p>House Hub could not reach the shared household records. Close search and try again shortly.</p>
          </div>
        ) : combinedResults.length ? (
          <ul>
            {combinedResults.map((result, index) => (
              <li key={result.id}>
                <button className={selectedIndex === index ? 'is-selected' : ''} onMouseEnter={() => setSelectedIndex(index)} onClick={() => chooseResult(result)}>
                  <span className="search-result__icon"><Box size={19} /></span>
                  <span>
                    <strong>{result.title}</strong>
                    <small>{result.subtitle}</small>
                  </span>
                  <ArrowRight size={18} />
                </button>
              </li>
            ))}
          </ul>
        ) : !results.isFetching ? (
          <div className="search-prompt">
            <h3>No results yet</h3>
            <p>Try a medicine, chore, recipe, household record, or module name.</p>
          </div>
        ) : null}
      </div>
      <footer className="search-footer">
        <span><kbd>↵</kbd> Open</span>
        <span><kbd>Esc</kbd> Close</span>
        <span>Searches House Hub records</span>
      </footer>
    </ModalBase>
  )
}
