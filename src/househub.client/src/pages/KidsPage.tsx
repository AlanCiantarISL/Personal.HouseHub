import { useEffect, useMemo, useState, type CSSProperties, type SVGProps } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  BedDouble,
  BookOpen,
  Check,
  Gift,
  Heart,
  LockKeyhole,
  Pencil,
  PawPrint,
  Plus,
  RotateCcw,
  Shirt,
  Sparkles,
  Star,
  ToyBrick,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react'
import { useToast } from '../components/feedback/ToastProvider'
import { Drawer } from '../components/overlays/Drawer'
import { Button } from '../components/ui/Button'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import {
  addKidMission,
  createEmptyKidsState,
  redeemKidReward,
  refreshKidsState,
  resetKidMissions,
  updateKidReward,
  updateKidMission,
  updateMissionStatus,
  type KidMission,
  type KidProfile,
  type KidsQuestState,
  type MissionIcon,
} from '../lib/kids-store'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import '../styles/kids.css'

const missionIcons = {
  tooth: ToothbrushIcon,
  shirt: Shirt,
  toys: ToyBrick,
  heart: Heart,
  book: BookOpen,
  bed: BedDouble,
  food: UtensilsCrossed,
} as const

function ToothbrushIcon({ size = 24, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg {...props} width={size} height={size} viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">
      <path d="M96 88H276C290 88 300 78 300 64C350 64 392 104 392 152C392 196 356 232 312 232H96C70 232 48 210 48 184V136C48 110 70 88 96 88Z" />
      <rect x="72" y="256" width="32" height="128" rx="16" />
      <rect x="136" y="256" width="32" height="128" rx="16" />
      <rect x="200" y="256" width="32" height="128" rx="16" />
      <rect x="264" y="256" width="32" height="128" rx="16" />
      <rect x="328" y="256" width="32" height="128" rx="16" />
      <rect x="48" y="368" width="416" height="48" rx="24" />
    </svg>
  )
}

const missionColours = ['#4fa9dc', '#ef7d66', '#f0aa3c', '#e35d89', '#5baa70', '#7b78c8']

export function KidsPage() {
  const kidsStore = useSharedHouseholdState<KidsQuestState>('kids', createEmptyKidsState)
  const state = useMemo(() => refreshKidsState(kidsStore.value), [kidsStore.value])
  const setState = kidsStore.setValue
  const [manageOpen, setManageOpen] = useState(false)
  const [celebration, setCelebration] = useState<string | null>(null)
  const parentMode = useParentMode()
  const { showToast } = useToast()

  useEffect(() => {
    if (!kidsStore.loading && state !== kidsStore.value) setState(state)
  }, [kidsStore.loading, kidsStore.value, setState, state])

  const selectedKid = state.kids.find((kid) => kid.id === state.selectedKidId) ?? state.kids[0]
  if (!selectedKid) return <div className="page"><p>House Hub could not load the children’s profiles.</p></div>

  const updateState = (next: KidsQuestState) => setState(next)

  const selectKid = (kidId: string) => setState((current) => ({ ...current, selectedKidId: kidId }))

  const markDone = (mission: KidMission) => {
    if (mission.status !== 'todo') return
    updateState(updateMissionStatus(state, selectedKid.id, mission.id, 'pending'))
    showToast('Sent to a grown-up for approval.', 'success')
  }

  const approve = (mission: KidMission) => {
    if (!parentMode.active) {
      showToast('A grown-up needs to unlock Parent Mode first.', 'info')
      parentMode.openUnlock()
      return
    }
    updateState(updateMissionStatus(state, selectedKid.id, mission.id, 'approved'))
    setCelebration(mission.id)
    window.setTimeout(() => setCelebration(null), 1400)
    showToast(`${selectedKid.name} earned ${mission.stars} stars!`, 'success')
  }

  const openManage = () => {
    if (!parentMode.active) {
      showToast('Unlock Parent Mode for grown-up controls.', 'info')
      parentMode.openUnlock()
      return
    }
    setManageOpen(true)
  }

  const claimReward = () => {
    if (selectedKid.stars < selectedKid.rewardCost) return
    if (!parentMode.active) {
      showToast('A grown-up needs to approve the reward.', 'info')
      parentMode.openUnlock()
      return
    }
    updateState(redeemKidReward(state, selectedKid.id))
    showToast(`${selectedKid.rewardName} claimed!`, 'success')
  }

  return (
    <div
      className={`page kids-quest-page ${selectedKid.id === 'jamie' ? 'kids-quest-page--jamie' : ''}`}
      style={{ '--kid-colour': selectedKid.colour, '--kid-soft': selectedKid.softColour } as CSSProperties}
    >
      <header className="kids-quest-header">
        <div>
          <p className="kids-quest-kicker"><Sparkles size={16} /> Star Quest</p>
          <h1>{selectedKid.name}&apos;s adventure</h1>
          <p>Finish today&apos;s little missions, then ask a grown-up for your stars.</p>
        </div>
        {selectedKid.id === 'jamie' && (
          <div className="kids-theme-badge" aria-label="Paw Patrol and Peppa Pig themed adventure">
            <PawPrint size={18} />
            <span>Paw Patrol<br /><strong>&amp; Peppa Pig</strong></span>
            <span className="kids-theme-badge__heart">♥</span>
          </div>
        )}
        <button type="button" className="kids-grown-up-button" onClick={openManage}>
          <LockKeyhole size={17} /> Grown-up controls
        </button>
      </header>

      <div className="kids-quest-layout">
        <aside className="kids-quest-sidebar">
          <div className="kid-selector" aria-label="Choose a child">
            {state.kids.map((kid) => (
              <button
                type="button"
                className={kid.id === selectedKid.id ? 'is-selected' : ''}
                style={{ '--selector-colour': kid.colour } as CSSProperties}
                onClick={() => selectKid(kid.id)}
                key={kid.id}
              >
                <span>{kid.avatarUrl ? <img src={kid.avatarUrl} alt="" /> : kid.name.charAt(0)}</span>
                <strong>{kid.name}</strong>
              </button>
            ))}
          </div>

          <section className="kid-progress-card">
            <div className="kid-profile-row">
              <span className="kid-profile-avatar">{selectedKid.avatarUrl ? <img src={selectedKid.avatarUrl} alt="" /> : selectedKid.name.charAt(0)}</span>
              <div><small>{selectedKid.ageLabel}</small><strong>{selectedKid.name}</strong></div>
            </div>
            <div className="kid-star-total"><Star fill="currentColor" size={27} /><strong>{selectedKid.stars}</strong><span>stars to spend</span></div>
            <RewardProgress kid={selectedKid} onClaim={claimReward} />
          </section>

          <section className="kid-today-summary">
            <Sparkles size={20} />
            <div><strong>{selectedKid.missions.filter((mission) => mission.status === 'approved').length} done today</strong><span>{selectedKid.missions.filter((mission) => mission.status === 'pending').length} waiting for a grown-up</span></div>
          </section>
        </aside>

        <section className="kids-missions-panel" aria-label="Missions">
          <div className="kids-missions-heading">
            <div><span>Today&apos;s missions</span><strong>Pick one and have a go!</strong></div>
            <span>{selectedKid.missions.length} missions</span>
          </div>
          <div className="kids-mission-grid">
            {selectedKid.missions.length === 0 && (
              <button className="kids-missions-empty" type="button" onClick={openManage}>
                <Sparkles size={34} />
                <strong>No missions yet</strong>
                <span>A grown-up can add a few small, visual wins for today.</span>
              </button>
            )}
            {selectedKid.missions.map((mission, index) => (
              <MissionCard
                mission={mission}
                index={index}
                celebrating={celebration === mission.id}
                onDone={() => markDone(mission)}
                onApprove={() => approve(mission)}
                key={mission.id}
              />
            ))}
          </div>
        </section>
      </div>

      {manageOpen && (
        <GrownUpControls
          kid={selectedKid}
          onClose={() => setManageOpen(false)}
          onChange={(update) => setState((current) => update(current))}
        />
      )}
    </div>
  )
}

function RewardProgress({ kid, onClaim }: { kid: KidProfile; onClaim: () => void }) {
  const progress = Math.min(100, Math.round((kid.stars / kid.rewardCost) * 100))
  const remaining = Math.max(0, kid.rewardCost - kid.stars)
  return (
    <div className="kid-reward-card">
      <span className="kid-reward-label"><Gift size={16} /> Reward goal</span>
      <strong>{kid.rewardName}</strong>
      <div className="kid-reward-track"><motion.span animate={{ width: `${progress}%` }} /></div>
      {remaining > 0
        ? <small>{remaining} more {remaining === 1 ? 'star' : 'stars'} to go</small>
        : <button type="button" onClick={onClaim}>Claim reward! <Sparkles size={15} /></button>}
    </div>
  )
}

function MissionCard({
  mission,
  index,
  celebrating,
  onDone,
  onApprove,
}: {
  mission: KidMission
  index: number
  celebrating: boolean
  onDone: () => void
  onApprove: () => void
}) {
  const Icon = missionIcons[mission.icon]
  return (
    <motion.article
      className={`kids-mission kids-mission--${mission.status}`}
      style={{ '--mission-colour': mission.colour } as CSSProperties}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.035 }}
    >
      <span className="kids-mission__icon"><Icon size={31} /></span>
      <strong>{mission.title}</strong>
      <span className="kids-mission__stars">{Array.from({ length: mission.stars }, (_, star) => <Star fill="currentColor" size={17} key={star} />)}</span>
      {mission.status === 'todo' && <button type="button" onClick={onDone}>I did it!</button>}
      {mission.status === 'pending' && <button type="button" className="kids-mission__approve" onClick={onApprove}><span>Waiting…</span><small>Grown-up: approve</small></button>}
      {mission.status === 'approved' && <span className="kids-mission__done"><Check size={19} /> Done! +{mission.stars}</span>}
      <AnimatePresence>
        {celebrating && (
          <motion.span className="kids-star-burst" initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1.25, rotate: 12 }} exit={{ opacity: 0, scale: 1.8 }}>
            <Star fill="currentColor" size={54} />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.article>
  )
}

function GrownUpControls({
  kid,
  onClose,
  onChange,
}: {
  kid: KidProfile
  onClose: () => void
  onChange: (update: (state: KidsQuestState) => KidsQuestState) => void
}) {
  const [rewardName, setRewardName] = useState(kid.rewardName)
  const [rewardCost, setRewardCost] = useState(String(kid.rewardCost))
  const [missionTitle, setMissionTitle] = useState('')
  const [missionStars, setMissionStars] = useState('2')
  const [missionIcon, setMissionIcon] = useState<MissionIcon>('toys')
  const [editingMissionId, setEditingMissionId] = useState<string | null>(null)
  const { showToast } = useToast()

  const saveReward = () => {
    const cost = Math.max(1, Number(rewardCost) || 1)
    if (!rewardName.trim()) return
    onChange((state) => updateKidReward(state, kid.id, rewardName, cost))
    showToast('Reward goal updated.', 'success')
  }

  const addMission = () => {
    if (!missionTitle.trim()) return
    const stars = Math.min(5, Math.max(1, Number(missionStars) || 1))
    if (editingMissionId) {
      onChange((state) => updateKidMission(state, kid.id, editingMissionId, {
        title: missionTitle.trim(), stars, icon: missionIcon,
      }))
      setEditingMissionId(null)
      setMissionTitle('')
      showToast('Mission updated.', 'success')
      return
    }
    onChange((state) => addKidMission(state, kid.id, {
      title: missionTitle.trim(), stars, icon: missionIcon,
      colour: missionColours[kid.missions.length % missionColours.length] ?? '#6c5ce7',
    }))
    setMissionTitle('')
    showToast('Mission added.', 'success')
  }

  const editMission = (mission: KidMission) => {
    setEditingMissionId(mission.id)
    setMissionTitle(mission.title)
    setMissionStars(String(mission.stars))
    setMissionIcon(mission.icon)
  }

  const cancelEdit = () => {
    setEditingMissionId(null)
    setMissionTitle('')
    setMissionStars('2')
    setMissionIcon('toys')
  }

  const removeMission = (missionId: string) => {
    onChange((state) => ({
      ...state,
      kids: state.kids.map((item) => item.id === kid.id
        ? { ...item, missions: item.missions.filter((mission) => mission.id !== missionId) }
        : item),
    }))
  }

  return (
    <Drawer open onClose={onClose} title={`${kid.name}'s Star Quest`} eyebrow="Grown-up controls">
      <div className="kids-manage">
        <section>
          <h3>Reward goal</h3>
          <label className="field"><span>Reward</span><input value={rewardName} onChange={(event) => setRewardName(event.target.value)} /></label>
          <label className="field"><span>Stars needed</span><input inputMode="numeric" value={rewardCost} onChange={(event) => setRewardCost(event.target.value.replace(/\D/g, ''))} /></label>
          <Button variant="secondary" onClick={saveReward}>Save reward</Button>
        </section>
        <section>
          <h3>{editingMissionId ? 'Edit mission' : 'Add a mission'}</h3>
          <label className="field"><span>Mission</span><input value={missionTitle} onChange={(event) => setMissionTitle(event.target.value)} placeholder="A small job or positive habit" /></label>
          <div className="kids-manage__row">
            <label className="field"><span>Stars</span><select value={missionStars} onChange={(event) => setMissionStars(event.target.value)}>{[1, 2, 3, 4, 5].map((stars) => <option value={stars} key={stars}>{stars}</option>)}</select></label>
          <label className="field"><span>Picture</span><select value={missionIcon} onChange={(event) => setMissionIcon(event.target.value as MissionIcon)}><option value="toys">Toys</option><option value="tooth">Toothbrush</option><option value="food">Food / dinner</option><option value="shirt">Clothes</option><option value="heart">Kindness</option><option value="book">Book</option><option value="bed">Bedtime</option></select></label>
          </div>
          <div className="kids-manage__form-actions">
            <Button icon={editingMissionId ? <Pencil size={16} /> : <Plus size={16} />} onClick={addMission}>{editingMissionId ? 'Save changes' : 'Add mission'}</Button>
            {editingMissionId && <Button variant="secondary" onClick={cancelEdit}>Cancel</Button>}
          </div>
        </section>
        <section>
          <div className="kids-manage__section-heading"><h3>Today&apos;s missions</h3><button type="button" onClick={() => onChange((state) => resetKidMissions(state, kid.id))}><RotateCcw size={14} /> New day</button></div>
          <div className="kids-manage__missions">
            {kid.missions.map((mission) => (
              <div key={mission.id}><span><strong>{mission.title}</strong><small>{mission.stars} stars · {mission.status}</small></span><span className="kids-manage__mission-actions"><button type="button" onClick={() => editMission(mission)} aria-label={`Edit ${mission.title}`}><Pencil size={15} /></button><button type="button" onClick={() => removeMission(mission.id)} aria-label={`Delete ${mission.title}`}><Trash2 size={15} /></button></span></div>
            ))}
          </div>
        </section>
      </div>
    </Drawer>
  )
}
