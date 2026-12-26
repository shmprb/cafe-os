// A night-time storefront. Keep the artwork decorative and free of user data.
export function CoffeeHouse() {
  return <svg viewBox="0 0 640 800" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stopColor="#0e2335"/><stop offset=".55" stopColor="#205366"/><stop offset="1" stopColor="#84b6a4"/>
      </linearGradient>
      <linearGradient id="glass" x2=".2" y2="1">
        <stop stopColor="#ea9564"/><stop offset=".65" stopColor="#ffdc91"/><stop offset="1" stopColor="#ffb15d"/>
      </linearGradient>
      <linearGradient id="street" x2="0" y2="1">
        <stop stopColor="#183e48"/><stop offset="1" stopColor="#0a1b2b"/>
      </linearGradient>
      <radialGradient id="halo"><stop stopColor="#fcd386" stopOpacity=".55"/><stop offset="1" stopColor="#fcd386" stopOpacity="0"/></radialGradient>
      <pattern id="lights" width="36" height="50" patternUnits="userSpaceOnUse">
        <path fill="#81baaf" d="M5 4h9v15H5z" opacity=".37"/><path fill="#ffd693" d="M24 28h7v12h-7z" opacity=".36"/>
      </pattern>
      <g id="tree">
        <path fill="#103944" d="M0 0Q-90-5-55-91Q-20-233 11-188Q45-170 59-70Q76 0 0 0"/>
        <path fill="#0d2937" d="M0 0Q-75-5-56-78Q-27-44-30-134Q-1-115-8-72Q26-77 35-120Q72-18 0 0"/>
        <path d="M0 58v-182m0 78 29-40M0-27l-31-45" fill="none" stroke="#091f2b" strokeWidth="6" strokeLinecap="round"/>
      </g>
      <g id="lamp"><path stroke="#31383b" strokeWidth="3" d="M0 0v42"/><circle cy="56" r="49" fill="url(#halo)"/><circle cy="55" r="8" fill="#fff7cc"/><path d="M-20 53Q0 17 20 53Z" fill="#18444a"/></g>
      <g id="plant"><path fill="#17615a" d="M0 0Q-51-38-35-53Q-20-53-7-26Q-14-95 2-84Q13-86 7-36Q44-91 38-60Q36-44 11-17Q56-40 41-18L10 0Z"/><path fill="#0b3841" d="M0 0Q-47-7-45-21Q-28-28-3-9Q-12-57 0-51Q15-47 7-5Q42-37 38-12L8 0Z"/><path fill="#ac6049" d="M-23 0H23L17 46H-17Z"/><path fill="#d78b58" d="M-25 0H25V8H-25Z"/></g>
    </defs>
    <path fill="url(#sky)" d="M0 0h640v800H0z"/>
    {Array.from({length:78},(_,i)=><circle key={i} cx={(i*181)%640} cy={85+(i*i*23)%326} r={i%5===0?1.7:.85} fill="#fff5cf" opacity={.3+i%7/11}/>)}
    <circle cx="451" cy="202" r="124" fill="url(#halo)" opacity=".4"/>
    <path fill="#fff2c7" d="M478 230a40 40 0 1 1-24-64a37 37 0 0 0 24 64"/>
    <path fill="#589293" opacity=".42" d="M-50 278H219q-8-10-44-10q-21-30-74-13q-43-43-104 2ZM353 314h344v-24q-62-55-103-9q-52-9-72 18q-120-1-169 15"/>
    <g fill="#153847">
      {[[0,367,112],[90,424,55],[153,318,94],[259,373,94],[360,348,52],[437,370,98],[530,292,68],[604,337,52]].map(([x,y,w])=>
        <g key={x}><path d={`M${x} ${y}h${w}v350h-${w}z`}/><rect x={x+6} y={y+10} width={w-12} height={304} fill="url(#lights)"/><path d={`M${x+14} ${y}v-18h26v18`}/></g>)}
    </g>
    <use href="#tree" transform="translate(41 602) scale(1.48)"/><use href="#tree" transform="translate(608 601) scale(1.18)"/>
    <path fill="url(#street)" d="M0 639H640V800H0z"/>
    <path fill="#3e6465" d="M0 636h640v25H0z"/><path fill="#0d2836" d="M0 656h640v9H0z"/>
    <path opacity=".42" fill="#e9ae6e" d="M144 667h333l-59 10 41 6H163l80-9Zm56 22h197l43 5H201Zm33 14h108l-18 6H217Zm-51 16h97l-78 4Z"/>
    <path fill="#092535" d="M106 396H549V645H106z"/><path fill="#1c5e5d" d="M103 388H550V468H103z"/>
    <path fill="#287b71" d="M95 380H556V392H95z"/><path stroke="#83c8aa" d="M100 381H553"/>
    <path fill="#0f4148" d="M95 392H557V401H95z"/>
    <g transform="translate(324 420)" stroke="#ffdf9a" fill="none" strokeWidth="3" strokeLinecap="round">
      <path d="M-18-1H15V5Q15 17 0 17H-3Q-18 17-18 5ZM15 1Q31-2 21 9L14 10M-21 21H20M-7-6c-6-7 5-6 0-13M3-6c-6-7 5-6 0-13"/>
      <path d="M-115 6H-41M41 6H115" opacity=".6" strokeWidth="1"/>
    </g>
    <path fill="#276760" d="M117 468H534V636H117z"/>
    <path fill="url(#glass)" d="M132 469H292V600H132zM309 469H387V631H309zM404 469H520V600H404z"/>
    <path fill="#ad5e46" d="M132 569h160v31H132zm272 0h116v31H404z"/>
    {[168,250,460].map(x=><use key={x} href="#lamp" x={x} y="469"/>)}
    <path fill="#17383a" d="M133 564h159v6H133zm271 0h116v6H404zm-257-23h43v22h-43zm7-6h29v8h-29zm60 18h15v10h-15zm9-8h16v7h-16zm19 8h15v10h-15zm207 3h10v8h-10zm14-4h10v12h-10zm15-5h16v17h-16z"/>
    <path fill="#143c42" d="M207 480h8v123h-8zm-79 120h166v10H128zm274 0h121v10H402zm-93 4h78v27h-78zm0-97h78v6h-78z"/>
    <path stroke="#16454b" strokeWidth="4" strokeLinecap="round" d="M372 549v21"/>
    {Array.from({length:14},(_,i)=>{
      const x=100+i*32, bottom=79+i*35;
      const cream=i%2===0;
      return <g key={i}><path fill={cream?"#ffedb9":"#309383"} d={`M${x} 451h32L${bottom+35} 486h-35Z`}/><path fill={cream?"#efc98d":"#207568"} d={`M${bottom} 486h35v5a17.5 15 0 0 1-35 0Z`}/></g>
    })}
    <use href="#plant" x="124" y="599"/><use href="#plant" transform="translate(521 604) scale(.9)"/>
    <path fill="#0e2937" d="M197 588h72l-8 60h-73z"/><path fill="#e1a667" d="M202 592h62l-7 52h-64z"/><path fill="#173a42" d="M205 596h55l-6 44h-57z"/>
    <path d="M216 609h32m-36 9h25m-26 7h29" stroke="#efd4a1" strokeWidth="2"/>
    <path fill="#0b1d2b" d="M0 716q15-64 64-27q38-2 48 33q59 0 96 78H0ZM640 653q-44-12-70 46q-42-28-67 38q-65 0-91 63h228Z"/>
  </svg>;
}
