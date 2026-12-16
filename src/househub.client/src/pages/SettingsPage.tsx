import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BellRing,
  CalendarCheck2,
  CalendarDays,
  Check,
  Database,
  HardDrive,
  HousePlug,
  Link2,
  LockKeyhole,
  MonitorSmartphone,
  Save,
  Server,
  Sparkles,
  Unplug,
  UserRound,
  UserRoundCog,
  UsersRound,
  Wifi,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../api/client'
import type {
  GoogleCalendarSource,
  GoogleCalendarStatus,
  HomeAssistantQuickControlsSnapshot,
  HouseholdSettings,
  StatusBarSnapshot,
} from '../api/types'
import { Button } from '../components/ui/Button'
import { Card, CardHeader } from '../components/ui/Card'
import { useToast } from '../components/feedback/ToastProvider'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import { InventoryCategorySettingsCard } from '../features/settings/InventoryCategorySettingsCard'
import { ShopSettingsCard } from '../features/settings/ShopSettingsCard'
import type { EnergyLiveSnapshot } from '../features/energy/energy-types'
import { getHomeAssistantHealth } from '../features/home-assistant/home-assistant-health'
import type { KidsQuestState } from '../lib/kids-store'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import '../styles/settings.css'

const calendarAvatarChoices = [
  { label: 'Alan', url: '/demo/family/alan.png' },
  { label: 'Chloe', url: '/demo/family/chloe.png' },
  { label: 'Jamie', url: '/demo/family/jamie.png' },
  { label: 'Yanica', url: '/demo/family/yanica.png' },
] as const

export function SettingsPage() {
  const settings = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiRequest<HouseholdSettings>('/api/settings'),
  })

  return (
    <div className="page settings-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">Configuration</p>
          <h1>Settings<span className="heading-dot">.</span></h1>
          <p>Connect specialist systems and shape how House Hub behaves for the family.</p>
        </div>
      </header>

      <SettingsOverview />
      {settings.data ? <SettingsForm key={settings.data.updatedAtUtc} initial={settings.data} /> : <div className="skeleton skeleton--card" />}
      <InventoryCategorySettingsCard />
      <ShopSettingsCard />
      <IntegrationSettings />
      <NotificationSettings />
    </div>
  )
}

const familyProfiles = [
  { name: 'Yanica', role: 'Family manager', avatarUrl: '/demo/family/yanica.png', colour: '#a958d1' },
  { name: 'Alan', role: 'Parent', avatarUrl: '/demo/family/alan.png', colour: '#de5b50' },
  { name: 'Jamie', role: 'Child · Star Quest', avatarUrl: '/demo/family/jamie.png', colour: '#6c77e8' },
  { name: 'Chloe', role: 'Child · Star Quest', avatarUrl: '/demo/family/chloe.png', colour: '#e55d8f' },
] as const

function SettingsOverview() {
  const googleCalendar = useQuery({
    queryKey: ['integrations', 'google-calendar'],
    queryFn: () => apiRequest<GoogleCalendarStatus>('/api/integrations/google-calendar/status'),
  })
  const kids = useSharedHouseholdState<KidsQuestState>('kids', {
    version: 1,
    selectedKidId: '',
    kids: [],
  })

  const profiles = useMemo(() => familyProfiles.map((profile) => {
    const calendar = googleCalendar.data?.calendars.find((source) => source.enabled && namesMatch(source.familyMemberName, profile.name))
    return {
      ...profile,
      name: calendar?.familyMemberName?.trim() || profile.name,
      avatarUrl: calendar?.avatarUrl ?? profile.avatarUrl,
      colour: calendar?.colour ?? profile.colour,
      hasCalendar: Boolean(calendar),
    }
  }), [googleCalendar.data?.calendars])

  return (
    <div className="settings-overview-grid">
      <Card className="settings-overview-card settings-family-card">
        <CardHeader eyebrow="Household" title="The family" action={<span className="settings-count-badge"><UsersRound size={15} /> {profiles.length} profiles</span>} />
        <div className="settings-family-list">
          {profiles.map((profile) => (
            <div className="settings-family-member" style={{ '--profile-colour': profile.colour } as CSSProperties} key={profile.name}>
              <span className="settings-family-avatar"><img src={profile.avatarUrl} alt="" /></span>
              <span><strong>{profile.name}</strong><small>{profile.role}</small></span>
              <span className={profile.hasCalendar ? 'settings-family-source settings-family-source--linked' : 'settings-family-source'}>
                {profile.hasCalendar ? <><Check size={12} /> Calendar</> : 'Profile only'}
              </span>
            </div>
          ))}
        </div>
        <div className="settings-reward-summary">
          <header><span><Sparkles size={15} /> Star Quest rewards</span><Link to="/kids">Open Kids</Link></header>
          <div>
            {kids.value.kids.map((kid) => {
              const progress = Math.min(100, Math.round((kid.stars / kid.rewardCost) * 100))
              return (
                <article key={kid.id} style={{ '--reward-colour': kid.colour } as CSSProperties}>
                  <span><strong>{kid.name}</strong><small>{kid.rewardName}</small></span>
                  <span className="settings-reward-stars">{kid.stars}/{kid.rewardCost} ⭐</span>
                  <span className="settings-reward-track"><span style={{ width: `${progress}%` }} /></span>
                </article>
              )
            })}
            {!kids.loading && kids.value.kids.length === 0 && (
              <p className="settings-overview-note">No Star Quest profiles have been added yet.</p>
            )}
          </div>
        </div>
        <p className="settings-overview-note">Names, pictures and colours reflect the current House Hub profiles and enabled calendar mappings. Star Quest rewards are shared through the House Hub server.</p>
      </Card>
      <DeviceStatusCard />
    </div>
  )
}

interface HealthResponse { status: string; timestamp: string }

function DeviceStatusCard() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => apiRequest<HealthResponse>('/api/health'),
    refetchInterval: 30_000,
    retry: 0,
  })
  const [online, setOnline] = useState(() => navigator.onLine)
  const [storageUsed, setStorageUsed] = useState<number | null>(null)

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine)
    window.addEventListener('online', updateOnline)
    window.addEventListener('offline', updateOnline)
    void navigator.storage?.estimate?.().then((estimate) => setStorageUsed(estimate.usage ?? null)).catch(() => undefined)
    return () => {
      window.removeEventListener('online', updateOnline)
      window.removeEventListener('offline', updateOnline)
    }
  }, [])

  const isStandalone = window.matchMedia('(display-mode: standalone)').matches
    || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  const isIpad = /iPad/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const deviceLabel = isIpad ? 'iPad home display' : navigator.maxTouchPoints > 0 ? 'Touch display' : 'This browser'

  return (
    <Card className="settings-overview-card settings-device-card">
      <CardHeader
        eyebrow="Appliance"
        title="This device"
        action={<span className={`device-health ${health.isSuccess ? 'device-health--ready' : ''}`}><span />{health.isLoading ? 'Checking' : health.isSuccess ? 'Ready' : 'Server offline'}</span>}
      />
      <div className="device-identity">
        <span><MonitorSmartphone size={27} /></span>
        <div><strong>{deviceLabel}</strong><small>{isStandalone ? 'Running from the Home Screen' : 'Running in a browser tab'}</small></div>
      </div>
      <div className="device-status-list">
        <DeviceStatusRow icon={Server} label="House Hub server" value={health.isSuccess ? 'Responding' : health.isLoading ? 'Checking…' : 'Not responding'} tone={health.isSuccess ? 'good' : 'warn'} />
        <DeviceStatusRow icon={Wifi} label="Network" value={online ? 'Device online' : 'Device offline'} tone={online ? 'good' : 'warn'} />
        <DeviceStatusRow icon={HardDrive} label="Server address" value={window.location.host} />
        <DeviceStatusRow icon={MonitorSmartphone} label="App window" value={`${window.innerWidth} × ${window.innerHeight}`} />
        <DeviceStatusRow icon={Database} label="PWA cache" value={storageUsed === null ? 'Available' : formatBytes(storageUsed)} />
      </div>
      <p className="settings-overview-note">Household records—including Inventory, Chores, Kids, Recipes, Expenses, Upkeep, Warranty, Vehicle, Notes and Pet care—are saved on the House Hub server, shared by every device and included with the household database backup.</p>
    </Card>
  )
}

function DeviceStatusRow({ icon: Icon, label, value, tone }: { icon: typeof Server; label: string; value: string; tone?: 'good' | 'warn' }) {
  return <div className="device-status-row"><Icon size={16} /><span><small>{label}</small><strong className={tone ? `is-${tone}` : ''}>{value}</strong></span></div>
}

function SettingsForm({ initial }: { initial: HouseholdSettings }) {
  const [form, setForm] = useState(initial)
  const parentMode = useParentMode()
  const { showToast } = useToast()
  const queryClient = useQueryClient()

  const save = useMutation({
    mutationFn: () => apiRequest<HouseholdSettings>('/api/settings', {
      method: 'PUT',
      parentModeToken: parentMode.token,
      body: JSON.stringify(form),
    }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['settings'], updated)
      showToast('Household settings saved.', 'success')
    },
    onError: () => showToast('Settings could not be saved. Check Parent Mode and try again.', 'error'),
  })

  const update = <K extends keyof HouseholdSettings>(key: K, value: HouseholdSettings[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  return (
    <Card className="settings-card">
      <CardHeader
        eyebrow="Household"
        title="Your Hub"
        action={parentMode.active
          ? <span className="protected-badge protected-badge--open"><UserRoundCog size={15} /> Parent Mode active</span>
          : <button className="protected-badge" onClick={parentMode.openUnlock}><LockKeyhole size={15} /> Unlock to edit</button>}
      />
      <div className="settings-form-grid">
        <label className="field"><span>Home title</span><input value={form.homeTitle} disabled={!parentMode.active} onChange={(event) => update('homeTitle', event.target.value)} /></label>
        <label className="field"><span>Locale</span><select value={form.locale} disabled={!parentMode.active} onChange={(event) => update('locale', event.target.value)}><option value="en-GB">English (UK)</option><option value="en-MT">English (Malta)</option><option value="en-US">English (US)</option></select></label>
        <label className="field"><span>Time zone</span><input value={form.timeZone} disabled={!parentMode.active} onChange={(event) => update('timeZone', event.target.value)} /></label>
        <label className="field"><span>Parent session (server setting)</span><input value={`${initial.parentSessionMinutes} minutes`} readOnly /></label>
        <label className="field settings-toggle-field"><span>Chores page</span><span className="settings-toggle-field__control"><input className="settings-toggle-field__input" type="checkbox" checked={form.showChores} disabled={!parentMode.active} onChange={(event) => update('showChores', event.target.checked)} /><span className="settings-toggle-field__switch" /><small>{form.showChores ? 'Shown in navigation' : 'Hidden completely'}</small></span></label>
      </div>
      <div className="settings-card__footer">
        <p>Normal household viewing never requires a login. Parent Mode protects changes, not access.</p>
        <Button icon={<Save size={17} />} busy={save.isPending} disabled={!parentMode.active} onClick={() => save.mutate()}>Save settings</Button>
      </div>
    </Card>
  )
}

function IntegrationSettings() {
  const { showToast } = useToast()
  const parentMode = useParentMode()
  const queryClient = useQueryClient()
  const googleCalendar = useQuery({
    queryKey: ['integrations', 'google-calendar'],
    queryFn: () => apiRequest<GoogleCalendarStatus>('/api/integrations/google-calendar/status'),
  })
  const statusBar = useQuery({
    queryKey: ['status-bar'],
    queryFn: () => apiRequest<StatusBarSnapshot>('/api/status-bar'),
    staleTime: 30_000,
    retry: 1,
  })
  const energy = useQuery({
    queryKey: ['energy', 'live'],
    queryFn: () => apiRequest<EnergyLiveSnapshot>('/api/energy/live'),
    staleTime: 30_000,
    retry: 1,
  })
  const quickControls = useQuery({
    queryKey: ['home-assistant', 'quick-controls'],
    queryFn: () => apiRequest<HomeAssistantQuickControlsSnapshot>('/api/integrations/home-assistant/quick-controls'),
    staleTime: 30_000,
    retry: 1,
  })
  const connect = useMutation({
    mutationFn: () => apiRequest<{ authorizationUrl: string }>('/api/integrations/google-calendar/authorize', {
      method: 'POST',
      parentModeToken: parentMode.token,
    }),
    onSuccess: ({ authorizationUrl }) => window.location.assign(authorizationUrl),
    onError: () => showToast('Google Calendar is not ready to connect. Check Parent Mode and the OAuth settings.', 'error'),
  })
  const disconnect = useMutation({
    mutationFn: () => apiRequest<void>('/api/integrations/google-calendar', {
      method: 'DELETE',
      parentModeToken: parentMode.token,
    }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['integrations', 'google-calendar'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      showToast('Google Calendar disconnected.', 'info')
    },
    onError: () => showToast('Google Calendar could not be disconnected. Unlock Parent Mode and try again.', 'error'),
  })
  useEffect(() => {
    const parameters = new URLSearchParams(window.location.search)
    const googleResult = parameters.get('google')
    if (!googleResult) return
    if (googleResult === 'connected') {
      showToast('Google Calendar connected. Choose which calendars belong on Home.', 'success')
      void queryClient.invalidateQueries({ queryKey: ['integrations', 'google-calendar'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    } else {
      showToast(parameters.get('message') ?? 'Google Calendar could not be connected.', 'error')
    }
    window.history.replaceState({}, '', '/settings')
  }, [queryClient, showToast])

  const beginGoogleConnection = () => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode, then choose Connect Google again.', 'info')
      return
    }
    connect.mutate()
  }

  const homeAssistantHealth = getHomeAssistantHealth([
    ...(statusBar.data
      ? [
          { label: 'weather', state: statusBar.data.weather.state, live: statusBar.data.weather.isLiveData },
          { label: 'home battery', state: statusBar.data.homeBattery.state },
          { label: 'solar generation', state: statusBar.data.solar.state },
          { label: 'appliance status', state: statusBar.data.appliance.state },
          { label: 'device batteries', state: statusBar.data.devices.state },
        ]
      : []),
    ...(energy.data ? [{ label: 'household energy', state: energy.data.state }] : []),
    ...(quickControls.data ? [{ label: 'quick controls', state: quickControls.data.state }] : []),
  ], {
    loading: statusBar.isLoading || energy.isLoading || quickControls.isLoading,
    error: statusBar.isError || energy.isError || quickControls.isError,
  })
  return (
    <Card className="settings-card">
      <CardHeader eyebrow="Sources of truth" title="Integrations" />
      <div className="integration-settings-list">
        <button className="integration-setting" onClick={beginGoogleConnection} disabled={connect.isPending}>
          <span><CalendarDays size={21} /></span>
          <span>
            <strong>Google Calendar</strong>
            <small>{googleCalendar.data?.connected
              ? `Connected${googleCalendar.data.accountLabel ? ` as ${googleCalendar.data.accountLabel}` : ''} · click to reconnect`
              : googleCalendar.data?.message ?? 'Source of truth for family events'}</small>
          </span>
          <span className={`integration-status ${googleCalendar.data?.connected ? 'integration-status--connected' : ''}`}>
            {googleCalendar.isLoading
              ? 'Checking'
              : googleCalendar.data?.connected
                ? 'Connected'
                : googleCalendar.data?.credentialsConfigured
                  ? 'Ready'
                  : 'Needs setup'}
          </span>
          {googleCalendar.data?.connected ? <CalendarCheck2 size={18} /> : <Link2 size={18} />}
        </button>
        <div className="integration-setting integration-setting--static">
          <span><HousePlug size={21} /></span>
          <span><strong>Home Assistant · House systems</strong><small>{homeAssistantHealth.detail}</small></span>
          <span className={`integration-status ${homeAssistantHealth.tone === 'connected' ? 'integration-status--connected' : homeAssistantHealth.tone === 'configured' ? 'integration-status--configured' : ''}`}>{homeAssistantHealth.status}</span>
          <HousePlug size={18} />
        </div>
      </div>
      <p className="settings-note">Google Calendar owns family events. Home Assistant supplies live weather, energy, device status and selected controls. House Hub manages shopping, inventory and shared expenses on the household server.</p>
      {googleCalendar.data?.connected && (
        <GoogleCalendarMapping
          key={`${googleCalendar.data.lastSuccessfulSyncAtUtc}-${googleCalendar.data.calendars.length}`}
          status={googleCalendar.data}
          onDisconnect={() => {
            if (!parentMode.active) {
              parentMode.openUnlock()
              return
            }
            if (window.confirm('Disconnect Google Calendar and remove its saved calendar mappings?')) disconnect.mutate()
          }}
        />
      )}
    </Card>
  )
}

function GoogleCalendarMapping({ status, onDisconnect }: { status: GoogleCalendarStatus; onDisconnect: () => void }) {
  const [calendars, setCalendars] = useState(status.calendars)
  const parentMode = useParentMode()
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const save = useMutation({
    mutationFn: () => apiRequest<GoogleCalendarStatus>('/api/integrations/google-calendar/calendars', {
      method: 'PUT',
      parentModeToken: parentMode.token,
      body: JSON.stringify({ calendars }),
    }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['integrations', 'google-calendar'], updated)
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      showToast('Google calendar choices saved.', 'success')
    },
    onError: () => showToast('Calendar choices could not be saved. Check every family label and colour.', 'error'),
  })

  const update = (id: number, changes: Partial<GoogleCalendarSource>) => {
    setCalendars((current) => current.map((calendar) => calendar.id === id ? { ...calendar, ...changes } : calendar))
  }

  return (
    <section className="google-calendar-settings">
      <header>
        <div>
          <span className="eyebrow">Dashboard mapping</span>
          <h3>Choose the family calendars</h3>
          <p>Google may name a primary calendar after its email address. Give each enabled calendar the short name, profile picture and colour House Hub should show.</p>
        </div>
        <button className="disconnect-integration" onClick={onDisconnect}><Unplug size={15} /> Disconnect</button>
      </header>
      <div className="google-calendar-list">
        {calendars.map((calendar) => (
          <div className={`google-calendar-row ${calendar.enabled ? 'google-calendar-row--enabled' : ''}`} key={calendar.id}>
            <label className="calendar-toggle">
              <input
                type="checkbox"
                checked={calendar.enabled}
                disabled={!parentMode.active}
                onChange={(event) => update(calendar.id, { enabled: event.target.checked })}
              />
              <span />
            </label>
            <span className="google-calendar-name">
              <strong>{calendar.displayName}</strong>
              <small>{calendar.isPrimary ? 'Primary calendar' : calendar.accessRole}</small>
            </span>
            <label className="calendar-family-field">
              <span>Dashboard name</span>
              <input
                value={calendar.familyMemberName}
                disabled={!parentMode.active}
                maxLength={80}
                placeholder="e.g. Alan"
                onChange={(event) => update(calendar.id, { familyMemberName: event.target.value })}
              />
            </label>
            <fieldset className="calendar-avatar-field">
              <legend>Profile picture</legend>
              <button
                type="button"
                className={!calendar.avatarUrl ? 'calendar-avatar-choice calendar-avatar-choice--active' : 'calendar-avatar-choice'}
                disabled={!parentMode.active}
                aria-label="Use initials"
                aria-pressed={!calendar.avatarUrl}
                onClick={() => update(calendar.id, { avatarUrl: null })}
              >
                <UserRound size={17} />
              </button>
              {calendarAvatarChoices.map((choice) => (
                <button
                  type="button"
                  className={calendar.avatarUrl === choice.url ? 'calendar-avatar-choice calendar-avatar-choice--active' : 'calendar-avatar-choice'}
                  disabled={!parentMode.active}
                  aria-label={`Use ${choice.label}'s profile picture`}
                  aria-pressed={calendar.avatarUrl === choice.url}
                  key={choice.url}
                  onClick={() => update(calendar.id, { avatarUrl: choice.url })}
                >
                  <img src={choice.url} alt="" />
                </button>
              ))}
            </fieldset>
            <label className="calendar-colour-field" title="Dashboard colour">
              <span>Colour</span>
              <input
                type="color"
                value={calendar.colour}
                disabled={!parentMode.active}
                onChange={(event) => update(calendar.id, { colour: event.target.value })}
              />
            </label>
          </div>
        ))}
      </div>
      <footer>
        <p>{status.lastSuccessfulSyncAtUtc ? 'Google Calendar is connected and ready to refresh Home.' : 'Waiting for the first successful refresh.'}</p>
        <Button icon={<Save size={16} />} disabled={!parentMode.active} busy={save.isPending} onClick={() => save.mutate()}>Save calendar choices</Button>
      </footer>
    </section>
  )
}

function NotificationSettings() {
  return (
    <Card className="settings-card settings-card--framework">
      <CardHeader eyebrow="Earn the right to interrupt" title="Notifications" action={<BellRing size={22} />} />
      <div className="notification-preview">
        <div><strong>Calendar & preparation</strong><small>Planned · no notifications are currently delivered</small></div>
        <div><strong>Medicines</strong><small>Planned · expiry alerts currently stay inside House Hub</small></div>
        <div><strong>Urgent home alerts</strong><small>Planned · requires verified Home Assistant entities</small></div>
      </div>
      <p className="settings-note">These controls will appear only after a real delivery mechanism exists. House Hub does not currently send push notifications.</p>
    </Card>
  )
}

function namesMatch(left: string, right: string) {
  return left.trim().localeCompare(right.trim(), undefined, { sensitivity: 'base' }) === 0
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B used`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB used`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB used`
}
