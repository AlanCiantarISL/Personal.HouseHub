import { useState } from 'react'
import { Apple, Bird, BottleWine, Cookie, Croissant, CupSoda, Droplets, Fish, Milk, Package, Snowflake, Sprout, Wheat } from 'lucide-react'
import type { InventoryItem } from '../../lib/inventory-prototype'

export function MarketBag() {
  return (
    <svg className="grocer-art" aria-hidden="true" viewBox="0 0 240 158" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="124" cy="141" rx="98" ry="7" fill="#DD895D" opacity=".34" />
      <circle cx="124" cy="82" r="63" fill="#FFD4B1" />
      <path d="M58 67Q64 39 48 30Q54 59 58 67M57 63Q45 33 25 46Q39 62 57 63M47 64Q32 57 22 70Q44 77 47 64" fill="#448958" />
      <path d="M143 79C128 30 180 2 170 76" stroke="#985D35" strokeWidth="8" />
      <g transform="rotate(-24 77 61)">
        <rect x="64" y="5" width="27" height="103" rx="14" fill="#CD772E" />
        <path d="M72 99Q59 7 76 5Q91 4 91 23L91 92Z" fill="#F4B54F" />
        <path d="M69 30L84 21M69 48L85 39M69 65L85 56" stroke="#FFE5AC" strokeWidth="5" />
      </g>
      <g transform="rotate(10 125 55)">
        <path d="M110 33L117 22H135L142 33V88H110Z" fill="#FFF9E8" />
        <path d="M110 33L117 22H135L142 33Z" fill="#82BBC0" />
        <path d="M132 33L135 22L142 33V88H132Z" fill="#498990" />
        <path d="M117 21H135" stroke="#276165" strokeWidth="5" />
        <path d="M121 39Q108 54 121 55Q134 54 121 39Z" fill="#458889" />
      </g>
      <path d="M148 74Q138 53 130 44Q136 36 149 46Q136 13 158 18Q170 20 165 44Q187 8 198 30Q203 43 176 54Q214 43 198 63L162 86Z" fill="#237764" />
      <path d="M155 76L185 34M156 73L154 36M161 67L188 58" stroke="#96C586" strokeWidth="2.5" />
      <circle cx="105" cy="62" r="19" fill="#DE5B3D" />
      <path d="M103 50L93 44L103 45L108 35L107 45L116 45L107 49L111 54Z" fill="#245A45" />
      <path d="M59 66Q123 63 178 66L167 138Q153 143 84 139L71 128Z" fill="#D75D41" />
      <path d="M64 63L86 67L93 140L71 131Z" fill="#AE4835" />
      <path d="M87 64L179 64L168 136Q165 142 154 141H94Z" fill="#F7B75E" />
      <path d="M105 69L109 137M132 69L133 138M160 69L155 137M91 87L172 87M93 111L168 111" stroke="#FFE4A9" strokeWidth="8" />
      <path d="M87 67H178" stroke="#F0A045" strokeWidth="7" />
      <path d="M111 73C106 18 153 20 154 73" stroke="#92462A" strokeWidth="6" />
      <path d="M111 73C106 18 153 20 154 73" stroke="#C7623F" strokeWidth="3" />
      <circle cx="131" cy="104" r="18" fill="#FFFAE7" />
      <path d="M131 115Q129 99 118 100Q119 112 131 111M131 111Q130 94 144 95Q143 108 131 109" fill="#277360" />
      <path d="M188 140Q164 135 180 116Q199 100 210 119Q218 141 188 140" fill="#E8752F" />
      <path d="M192 116Q195 96 213 102Q207 115 192 116" fill="#29604D" />
      <path d="M189 115L186 107M184 126L185 126M191 128L192 128" stroke="#AB4921" strokeWidth="2.4" />
      <path d="M33 95v13M27 101h12M210 78v10M205 83h10" stroke="#FFFCDF" strokeWidth="4" />
    </svg>
  )
}

export function PantryShelf() {
  return (
    <svg className="grocer-art" viewBox="0 0 240 158" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="121" cy="85" r="68" fill="#C5E6D1" />
      <ellipse cx="124" cy="138" rx="103" ry="7" fill="#75AB89" opacity=".38" />
      <path d="M20 130H225L210 140H35Z" fill="#B07049" />
      <path d="M24 128H221" stroke="#DB9768" strokeWidth="9" />
      <g>
        <path d="M53 28V55Q36 61 36 79V122Q36 128 46 128H76Q83 128 83 121V80Q83 62 67 55V28Z" fill="#215F54" />
        <path d="M52 68Q46 73 46 81V116" stroke="#439373" strokeWidth="5" />
        <rect x="49" y="22" width="22" height="12" rx="3" fill="#B76838" />
        <rect x="41" y="77" width="38" height="35" rx="2" fill="#FFF8DD" />
        <path d="M56 104L66 82M59 98Q43 93 51 85Q59 88 59 98M61 94Q69 84 72 91Q72 98 61 94" fill="#598351" stroke="#598351" strokeWidth="1.5" />
        <ellipse cx="65" cy="100" rx="4" ry="5" fill="#214C45" />
      </g>
      <g>
        <rect x="93" y="35" width="53" height="88" rx="10" fill="#F9F9DF" />
        <path d="M100 67Q114 63 125 66T139 64V114Q139 118 132 118H106Q100 118 100 111Z" fill="#F3C968" />
        <path d="M109 73L115 65M118 83L122 74M132 75L134 71M112 108L115 103M131 110L133 105" stroke="#D39A3B" strokeWidth="4" />
        <rect x="92" y="28" width="55" height="14" rx="5" fill="#C6824A" />
        <path d="M93 39H146" stroke="#955136" strokeWidth="4" />
        <path d="M102 51L102 83" stroke="white" strokeWidth="4" />
        <rect x="106" y="77" width="29" height="24" rx="4" fill="#E58A66" />
        <path d="M112 86H129M114 92H127" stroke="#FFF7DB" strokeWidth="3" />
      </g>
      <path d="M183 79Q168 48 189 24M185 69L166 49M183 61L206 41" stroke="#2B6D55" strokeWidth="3" />
      <path d="M184 46Q179 22 201 16Q203 35 184 46M181 59Q157 58 155 32Q174 35 181 59M188 59Q196 31 221 38Q212 59 188 59M180 64Q162 63 153 68Q164 83 180 64" fill="#337F59" />
      <path d="M190 68Q207 47 220 65Q203 78 190 68" fill="#77A957" />
      <path d="M154 75H208L201 118Q201 125 194 125H169Q163 125 162 118Z" fill="#CB6445" />
      <path d="M160 89H205M166 104H201" stroke="#F3A174" strokeWidth="6" />
      <path d="M154 77H207" stroke="#E88056" strokeWidth="11" />
      <path d="M110 127Q98 111 125 103Q149 95 158 112Q162 132 132 132Q117 132 110 127Z" fill="#F3BD37" />
      <path d="M128 105Q124 88 109 96Q114 105 128 105" fill="#398362" />
      <path d="M114 117Q116 111 123 111" stroke="#FFE5A1" strokeWidth="4" />
      <path d="M79 12V24M73 18H85M21 57V67M16 62H26" stroke="#FFFDED" strokeWidth="4" />
    </svg>
  )
}

const symbols = [
  [/fish|seafood/i, Fish, 'blue'],
  [/chicken|poultry/i, Bird, 'yellow'],
  [/fridge|dairy|milk|yoghurt|cheese/i, Milk, 'blue'],
  [/freezer|frozen/i, Snowflake, 'blue'],
  [/fruit|vege|apple|banana|tomato/i, Apple, 'peach'],
  [/bakery|bread|croissant/i, Croissant, 'yellow'],
  [/drinks|juice|water/i, CupSoda, 'blue'],
  [/snacks|chocolate|biscuits/i, Cookie, 'peach'],
  [/oil|wine/i, BottleWine, 'sage'],
  [/pantry|pasta|rice/i, Wheat, 'yellow'],
  [/household|soap|toiletries/i, Droplets, 'lilac'],
  [/produce|garden/i, Sprout, 'sage'],
] as const

// An easy visual cue for a child helping with the list. A real pack photo always wins.
const packPictures = [
  { match: /yog(?:h)?urt/i, colour: 'blue', drawing: <>
    <path d="M10 19h44l-5 34H15Z" fill="#fffffa" />
    <path d="M11 25q17 8 41 0l-2 17q-20 8-37 0Z" fill="#6398b3" />
    <path d="M8 16h48" stroke="#3b728d" strokeWidth="6" />
    <circle cx="30" cy="38" r="6" fill="#ffeed2" /><path d="M30 33q-1-7 8-6q-1 6-8 6" fill="#297457" />
  </> },
  { match: /banana/i, colour: 'yellow', drawing: <>
    <path d="M43 13C40 35 23 43 7 37C10 55 34 56 46 40Q56 24 48 13Z" fill="#e99a2e" />
    <path d="M41 12C41 29 24 38 8 34C17 51 41 44 48 25L47 12Z" fill="#ffcf44" />
    <path d="M43 17Q39 38 17 38" stroke="#ffe98b" strokeWidth="3" />
    <path d="M44 14l-2-6m-35 28 1 4" stroke="#87512c" strokeWidth="4" />
  </> },
  { match: /tomato/i, colour: 'peach', drawing: <>
    <circle cx="24" cy="34" r="17" fill="#d7543e" /><circle cx="43" cy="38" r="14" fill="#ed7452" />
    <path d="M24 21Q20 9 10 14L18 20 11 26 23 23 32 29 29 21 38 19 29 17Q31 10 38 7Q28 4 24 21M39 30 32 26 39 25 43 17 46 24 55 23 48 29 47 35 42 30" fill="#367456" />
    <path d="M13 34q0-3 3-5m19 10q0-2 2-4" stroke="#ffb797" strokeWidth="3" />
  </> },
  { match: /\b(rice|risotto|oats)\b/i, colour: 'yellow', drawing: <>
    <path d="M16 8h32l-2 9Q56 34 50 55H14Q8 34 18 17Z" fill="#d59a55" />
    <path d="M16 14h32" stroke="#96592b" strokeWidth="4" />
    <path d="M12 32q22 5 40 0v15q-18 5-40 0Z" fill="#ffefcb" />
    <circle cx="32" cy="39" r="8" fill="#4a8961" />
    <path d="M22 22l3 2m4 3 2-3m5 1 4 2m-9 10 2 4" stroke="#fff9ed" strokeWidth="3" />
  </> },
  { match: /pasta|penne|spaghetti|macaroni|fusilli/i, colour: 'blue', drawing: <>
    <rect x="15" y="6" width="34" height="52" rx="4" fill="#36788c"/>
    <path d="M17 29h30v17H17Z" fill="#ffefc6" />
    <path d="M21 34l7 6m5 3 3-8m3-2 4 6" stroke="#e9a23c" strokeWidth="5" />
    <ellipse cx="32" cy="19" rx="13" ry="7" fill="#d6583d" />
    <path d="M25 19h14m-16 32h18" stroke="#fff0d9" strokeWidth="3"/>
  </> },
  { match: /dishwash|detergent|soap|cleaner|laundry/i, colour: 'lilac', drawing: <>
    <path d="M19 11h29v45H15V20Z" fill="#8a80be" />
    <path d="M15 20h33v26H15Z" fill="#fffbf2" />
    <circle cx="30" cy="34" r="8" fill="#589d96" /><circle cx="40" cy="26" r="4" fill="#8bccc2"/>
    <path d="M16 11h32" stroke="#685b9e" strokeWidth="6" />
    <path d="M51 5v10m-5-5h10M10 40v10m-5-5h10" stroke="#df982d" strokeWidth="3"/>
  </> },
]

export function ProductMark({ item }: { item?: Partial<InventoryItem> }) {
  const [failed, setFailed] = useState('')
  const photo = item?.photoUrl?.trim()
  const [, Icon, colour] = symbols.find(([match]) => match.test(item?.category ?? '') || match.test(item?.name ?? '')) ?? [null, Package, 'sage']
  const picture = packPictures.find(({ match }) => match.test(item?.name ?? ''))
  return <span aria-hidden="true" className={'product-mark product-mark--' + (picture?.colour ?? colour)}>
    {photo && failed !== photo
      ? <img src={photo} alt="" loading="lazy" onError={() => setFailed(photo)} />
      : picture
        ? <svg viewBox="0 0 64 64" width="80%" fill="none" strokeLinecap="round" strokeLinejoin="round">{picture.drawing}</svg>
        : <Icon size={24} strokeWidth={1.8} />}
  </span>
}
