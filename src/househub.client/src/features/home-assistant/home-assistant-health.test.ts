import { describe, expect, it } from 'vitest'
import { getHomeAssistantHealth } from './home-assistant-health'

describe('Home Assistant integration health', () => {
  it('reports connected when any real household subsystem is live', () => {
    const result = getHomeAssistantHealth([
      { label: 'vehicle', state: 'Unavailable' },
      { label: 'household energy', state: 'Connected' },
      { label: 'quick controls', state: 'Connected' },
    ], { loading: false, error: false })

    expect(result.status).toBe('Connected')
    expect(result.detail).toContain('household energy and quick controls')
    expect(result.detail).not.toContain('vehicle')
  })

  it('counts live weather but ignores a connected demo forecast', () => {
    expect(getHomeAssistantHealth([
      { label: 'weather', state: 'Connected', live: true },
    ], { loading: false, error: false }).status).toBe('Connected')

    expect(getHomeAssistantHealth([
      { label: 'weather', state: 'Connected', live: false },
    ], { loading: false, error: false }).status).toBe('Needs setup')
  })

  it('distinguishes configured-but-unavailable from an unconfigured installation', () => {
    expect(getHomeAssistantHealth([
      { label: 'device batteries', state: 'Unavailable' },
    ], { loading: false, error: false }).status).toBe('Configured')

    expect(getHomeAssistantHealth([
      { label: 'device batteries', state: 'NotConfigured' },
    ], { loading: false, error: false }).status).toBe('Needs setup')
  })
})
