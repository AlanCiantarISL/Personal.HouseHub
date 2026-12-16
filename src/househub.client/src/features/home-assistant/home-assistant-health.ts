import type { IntegrationState } from '../../api/types'

export interface HomeAssistantHealthSource {
  label: string
  state: IntegrationState
  live?: boolean
}

export interface HomeAssistantHealth {
  status: 'Checking' | 'Connected' | 'Configured' | 'Needs setup' | 'Unavailable'
  detail: string
  tone: 'connected' | 'configured' | 'neutral'
}

export function getHomeAssistantHealth(
  sources: HomeAssistantHealthSource[],
  queries: { loading: boolean; error: boolean },
): HomeAssistantHealth {
  const connected = sources.filter((source) => source.state === 'Connected' && source.live !== false)
  if (connected.length > 0) {
    return {
      status: 'Connected',
      detail: `Live ${formatList(connected.map((source) => source.label))} from Home Assistant.`,
      tone: 'connected',
    }
  }

  if (queries.loading) {
    return {
      status: 'Checking',
      detail: 'Checking the live Home Assistant household services.',
      tone: 'neutral',
    }
  }

  if (sources.some((source) => source.state === 'Unavailable')) {
    return {
      status: 'Configured',
      detail: 'Home Assistant is configured, but its live household readings are currently unavailable.',
      tone: 'configured',
    }
  }

  if (queries.error) {
    return {
      status: 'Unavailable',
      detail: 'House Hub could not check its Home Assistant integration endpoints.',
      tone: 'configured',
    }
  }

  return {
    status: 'Needs setup',
    detail: 'No live Home Assistant household service is configured yet.',
    tone: 'neutral',
  }
}

function formatList(labels: string[]) {
  const unique = [...new Set(labels)]
  if (unique.length <= 1) return unique[0] ?? 'household data'
  if (unique.length === 2) return `${unique[0]} and ${unique[1]}`
  return `${unique.slice(0, -1).join(', ')} and ${unique.at(-1)}`
}
