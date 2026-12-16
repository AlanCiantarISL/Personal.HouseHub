export type WeatherIconKind = 'sunny' | 'partly' | 'cloudy' | 'rainy'

export function WeatherArtwork({ kind, className = '' }: { kind: WeatherIconKind; className?: string }) {
  if (kind === 'sunny') {
    return (
      <svg className={`weather-artwork ${className}`.trim()} viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <g stroke="#f4a72c" strokeWidth="3" strokeLinecap="round"><path d="M24 6V2M24 46v-4M42 24h4M2 24h4M37 11l3-3M8 40l3-3M37 37l3 3M8 8l3 3" /></g>
        <circle cx="24" cy="24" r="10" fill="#ffce4d" stroke="#f4a72c" strokeWidth="2.5" />
      </svg>
    )
  }

  if (kind === 'partly') {
    return (
      <svg className={`weather-artwork ${className}`.trim()} viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <g stroke="#f4a72c" strokeWidth="3" strokeLinecap="round"><path d="M18 6.5v-3M8.5 10 6.4 7.9M28 10l2.1-2.1M6.5 20h-3" /></g>
        <circle cx="18" cy="17" r="7.5" fill="#ffce4d" stroke="#f4a72c" strokeWidth="2.5" />
        <path d="M14.5 39c-4.7 0-8.5-3.6-8.5-8s3.8-8 8.5-8c.6 0 1.2.06 1.8.18C17.7 19.6 21.5 17 26 17c6 0 10.8 4.5 11.4 10.2 3.6.5 6.6 3.4 6.6 7 0 3.9-3.4 7-7.6 7Z" fill="#eef1f4" stroke="#4a4f57" strokeWidth="2.5" />
      </svg>
    )
  }

  const cloud = 'M13 38c-5 0-9-3.8-9-8.5S8 21 13 21c.6 0 1.3.06 1.9.18C16.4 15.6 20.6 12.5 25.5 12.5c6.4 0 11.6 4.8 12.2 10.9C41.7 24 45 27.2 45 31c0 4.1-3.6 7-8 7Z'
  return (
    <svg className={`weather-artwork ${className}`.trim()} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d={kind === 'rainy' ? 'M13 32c-5 0-9-3.8-9-8.5S8 15 13 15c.6 0 1.3.06 1.9.18C16.4 9.6 20.6 6.5 25.5 6.5c6.4 0 11.6 4.8 12.2 10.9C41.7 18 45 21.2 45 25c0 4.1-3.6 7-8 7Z' : cloud} fill="#dfe3e8" stroke="#4a4f57" strokeWidth="2.5" />
      {kind === 'rainy' && <g stroke="#5aa9e6" strokeWidth="3" strokeLinecap="round"><path d="M16 39l-2 4M25 39l-2 4M34 39l-2 4" /></g>}
    </svg>
  )
}

export function getWeatherIconKind(condition: string | null): WeatherIconKind {
  const normalised = condition?.toLowerCase() ?? ''
  if (normalised.match(/rain|shower|drizzle|storm/)) return 'rainy'
  if (normalised.match(/part|sun.*cloud|cloud.*sun/)) return 'partly'
  if (normalised.match(/cloud|overcast|fog|mist/)) return 'cloudy'
  if (normalised.match(/sun|clear/)) return 'sunny'
  return 'partly'
}
