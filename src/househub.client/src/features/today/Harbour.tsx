/** A small picture of home, drawn locally so the wall display never needs an image service. */
export function Harbour() {
  return <svg className="today-harbour" viewBox="0 0 680 230" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="hh-water" x1="0" x2="0.22" y1="0" y2="1">
        <stop stopColor="#8acaca" /><stop offset="1" stopColor="#53aaa6" />
      </linearGradient>
      <linearGradient id="hh-gold" x1="0" x2=".28" y1="0" y2="1">
        <stop stopColor="#ffc165" /><stop offset="1" stopColor="#ff9662" />
      </linearGradient>
      <g id="hh-window"><path fill="#fff1cd" d="M0 0h12v24H0z"/><path fill="#2c6e71" d="M2 3h8v18H2z"/><path stroke="#bce0c7" d="M6 4v16M3 11h6"/></g>
      <g id="hh-bird" fill="none" stroke="#367476" strokeWidth="2.8" strokeLinecap="round">
        <path d="M0 0q8 0 12 7 3-9 13-11" />
      </g>
      <g id="hh-leaf"><path d="M0 0Q-16-8-18-29-1-24 0 0" /></g>
    </defs>

    <circle cx="337" cy="88" r="63" fill="#fffae5" opacity=".34" />
    <circle cx="337" cy="88" r="48" fill="url(#hh-gold)" />
    <g fill="#fffef3" opacity=".82">
      <path d="M159 82q3-11 20-9c2-20 29-20 35-6q15-1 19 9 18-3 23 6Z" />
      <path d="M378 95q6-10 18-8 9-17 23-5 15-6 22 4 24-2 29 9Z" />
      <path d="M264 113q10-8 22-7 12-10 25-2 12-2 21 9Z" opacity=".72" />
    </g>
    <use href="#hh-bird" transform="translate(234 44) rotate(-8)" />
    <use href="#hh-bird" transform="translate(269 51) scale(.6)" />
    <use href="#hh-bird" transform="translate(414 30) scale(.75)" />

    <path d="M0 166q83-34 134-28t93 4q44-13 76-5l46 3 35-17q57-14 129 7l-4 44H0Z" fill="#aed4bc" />
    <path d="M0 159q124-14 174-10l55 7q33-11 60-7 52 6 76-3 20-12 75-24l8 40H0Z" fill="#75b9ad"/>
    <path d="M0 157H680V230H0Z" fill="url(#hh-water)" />
    <path d="M17 164q69-6 133 0t139-1M59 188h47m81-14h20m-78 3h28m30 30h74m44 11h41m-61-32h17m-11 8h39m22-27h39m-21 7h30m-285 39h28m5-9h27" stroke="#e2f2d7" strokeWidth="2.5" strokeLinecap="round" fill="none" opacity=".76"/>
    <path d="M300 159h77l-10 4h-58zm18 9 43-1-5 3-39 1zm-6 7h42v2h-40z" fill="#ffe7a4" />
    <g transform="translate(253 124)">
      <path d="M0 43 48 43 39 51 9 51Z" fill="#b94d38" />
      <path d="M28 0v41" stroke="#476362" strokeWidth="1.8" />
      <path d="M24 4 3 39l21-1Z" fill="#fffdf0" />
      <path d="m31 14 13 24-13 2Z" fill="#ffebae" />
      <path d="M14 54h26" stroke="#357e79" strokeWidth="2" strokeLinecap="round" />
    </g>
    <path fill="#e1ae76" d="M357 159v-15h20v-11h13v-11h29v11h16v31l-50 3Z"/>
    <path d="M369 144h23v18h-23zm23-21h13v41h-13z" fill="#ffdda1"/>
    <path fill="#cf8a61" d="M416 115h45v60h-45z" />
    <path fill="#f3c38e" d="M402 113h33v56h-33z"/>
    <path d="M421 115V77m-6 6h12" stroke="#956044" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M406 113V99q13-19 26 0v14Z" fill="#da7552" />
    <path d="M418 90q-10 11-7 23h6q-2-12 1-23" fill="#fda469"/>
    <path d="M399 114h39M398 136h39" stroke="#ffe2aa" strokeWidth="4" />
    <path d="M413 130v-5q5-9 10 0v5Z" fill="#806951" />
    <g fill="#eea165">
      <path d="M435 167V88h73v85Z"/>
      <path d="M458 57h18v17h-18Z"/>
    </g>
    <path d="M467 51V40m-5 5h10" stroke="#a56c48" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M458 61q0-11 9-11t9 11Z" fill="#c35545" />
    <path d="M430 112q0-32 37-45 38 13 38 45Z" fill="#d46845" />
    <path d="M467 67q-26 16-26 45h-11q0-33 37-45M467 67q-9 17-8 45h14q-1-29-6-45" fill="#f79958"/>
    <path d="M467 67q19 15 20 45h18q0-30-38-45" fill="#b95642"/>
    <path d="M427 111h82v9h-82Z" fill="#ffe1a0" />
    <path d="M433 120h68v53h-68Z" fill="#f4c283" />
    <path d="M476 119h25v54h-25Z" fill="#de9765" />
    {[439, 452, 465, 484].map((x) => <path key={x} transform={'translate(' + x + ' 126)'} d="M0 16V4a4 4 0 0 1 8 0v12Z" fill="#936448" />)}
    <path d="M431 145h71v7h-71Z" fill="#ffe2a5" />

    <path d="M357 175l53-5 27 3 26-9 29 4 55-16 108 2 25 76H490l-2-18-34-4-7-10-28-3-15-9-24-1Z" fill="#d08d62"/>
    <path d="M380 171h55l13-10 38 5 31-20h81v54l-195-18Z" fill="#f9c57e"/>
    <path d="M379 174h55l13-10 39 6 33-22" stroke="#ffe3a3" strokeWidth="6" fill="none"/>
    <path d="M496 180V97h76v97Z" fill="#ffda94" />
    <path d="M547 96h30v98h-30Z" fill="#e59963"/>
    <path d="M491 95h83v7h-83Z" fill="#fff0bd"/>
    <path d="M495 88h38v9h-38Z" fill="#efb275"/>
    <path d="M507 177v-20q11-17 22 0v22Z" fill="#b65c42"/>
    <use href="#hh-window" transform="translate(501,112)" /><use href="#hh-window" transform="translate(527,112)" />
    <path d="M554 202V63h100v141Z" fill="#ffe7b5" />
    <path d="M625 63h48v141h-48Z" fill="#eeb074" />
    <path d="M550 56h79v10h-79Z" fill="#fff1ca" />
    <path d="M629 56h48v10h-48Z" fill="#d99766" />
    <path d="M562 49h17v9h-17zm33 0h17v9h-17z" fill="#f5c284" />
    <path d="M554 69h72m-72 74h72m-72 31h72" stroke="#f1ca94" strokeWidth="3" />
    <path d="M574 191v-25q15-23 30 0v25Z" fill="#24796c"/>
    <path d="M577 190v-21h23v21Z" fill="#3c9885" />
    <circle cx="583" cy="178" r="2" fill="#ffd780"/>
    <g transform="translate(562 84)">
      <path d="M0 4h54v45H0Z" fill="#257769" />
      <path d="M-5 0h64v7H-5zm1 48h62v6H-4Z" fill="#185955" />
      {[3,16,29,42].map(x => <g key={x} transform={'translate(' + x + ' 9)'}>
        <path d="M0 0h9v23H0Z" fill="#ffe5ae"/>
        <path d="M4.5 0v24M0 11h9" stroke="#43877e" strokeWidth="1.8"/>
        <path d="M0 27h9v10H0Z" fill="#57ab93"/>
      </g>)}
    </g>
    <path d="M636 83h20v36h-20Zm0 58h20v36h-20Z" fill="#a86747" />
    <path d="M380 177q54 0 81 10l77-8 64 6 78-15v60H478l18-13-48-15-53-16Z" fill="#ffd799"/>
    <path d="M392 184q146 10 288 1" stroke="#e8aa73" strokeWidth="6" fill="none" />
    <path d="M480 206q13-12 46-9t52 8l102-17v42H448Z" fill="#f4bd79"/>
    <path d="M440 230q11-22 31-13 13-17 30-10 16-23 35 0 17-6 32 23Z" fill="#438b72" />
    <path d="M465 230q-5-23-23-33 21-1 29 17-4-34 13-44 10 24-5 46 19-24 30-19-3 19-20 33Z" fill="#196c5e"/>
    <path d="M638 230q-38-12-47-51 26 0 43 23-22-47-10-72 24 11 22 61 6-48 34-65v104Z" fill="#2a8172"/>
    <path d="M611 230q-38-3-50-27 21-6 39 9-19-19-16-36 24 7 29 35 10-25 34-29-2 32-19 48Z" fill="#135b54" />
    <path d="M680 95q-33 3-25 37-16 16-4 32-7 23 29 25Z" fill="#5b9e70" />
    <g fill="#fa8a56">
      {[615,632,646,665,676].map((x, i) => <circle key={x} cx={x} cy={[167,158,174,151,159][i]} r="6.5" />)}
    </g>
    <g transform="translate(322 191) rotate(-6)">
      <path d="M-11 15q47 12 85-1l-16 18H9Z" fill="#275f6d" />
      <path d="M-12 10q45 13 87 0l-6 10q-29 10-70 2Z" fill="#df6849" />
      <path d="M-12 10q44 12 87 0" stroke="#ffcb5e" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M32 14V-2l16-7" stroke="#41615d" strokeWidth="3.5" fill="none"/>
      <path d="M20 2h30l6 12H16Z" fill="#fff1c1"/><path d="M30 4h14l4 7H30Z" fill="#529fa4" />
      <circle cx="59" cy="17" r="2.5" fill="#fff" />
      <path d="M11 35h46" stroke="#307e7b" strokeWidth="3" strokeLinecap="round" />
    </g>
  </svg>
}
