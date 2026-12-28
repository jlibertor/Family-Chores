// The Submarine and its divers (tank event V7, second edition). Pure SVG —
// the tick loop in AquariumView drives hull extension, hatch lids, diver
// position / reveal / pose classes and the flashes; CSS owns the walk cycle,
// the lid swing, the arm raise and the flash bursts.
import { useId } from 'react'

// A cheerful yellow sub seen side-on, bow to the left, drawn a little taller
// than its box so the clipped bottom reads as "buried in the sand".
// viewBox 300×150: the deck line is y=58 (0.39 of the height — see
// submarineDeckY), the fore hatch at x=102 (0.34) and the aft hatch at x=210
// (0.70), matching submarineForeHatchX / submarineAftHatchX.
export function SubmarineArt() {
  const id = `sub-${useId().replace(/:/g, '')}`
  const hullId = `${id}-hull`
  const towerId = `${id}-tower`
  const brassId = `${id}-brass`
  const glassId = `${id}-glass`

  return (
    <svg className="submarine-svg" viewBox="0 0 300 150" aria-hidden="true">
      <defs>
        <linearGradient id={hullId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe36b" />
          <stop offset="0.35" stopColor="#f7c625" />
          <stop offset="0.75" stopColor="#d99a08" />
          <stop offset="1" stopColor="#9a6a05" />
        </linearGradient>
        <linearGradient id={towerId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#c98f0a" />
          <stop offset="0.4" stopColor="#ffd94a" />
          <stop offset="1" stopColor="#b57f06" />
        </linearGradient>
        <linearGradient id={brassId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3cf74" />
          <stop offset="0.55" stopColor="#b8801f" />
          <stop offset="1" stopColor="#6d3f0a" />
        </linearGradient>
        <radialGradient id={glassId} cx="0.38" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#bfefff" />
          <stop offset="0.4" stopColor="#2b7fb0" />
          <stop offset="1" stopColor="#062a44" />
        </radialGradient>
      </defs>

      {/* Conning tower with its little periscope — a nod to the old event. */}
      <rect x="146" y="-4" width="8" height="22" rx="3" fill={`url(#${brassId})`} />
      <rect x="143" y="-8" width="16" height="9" rx="4" fill={`url(#${brassId})`} />
      <circle cx="146" cy="-3.5" r="2.4" fill="#062a44" />
      <path d="M 122 64 L 122 24 Q 122 12 134 12 L 166 12 Q 178 12 178 24 L 178 64 Z" fill={`url(#${towerId})`} />
      <rect x="122" y="12" width="56" height="7" rx="3.5" fill="#fff0a8" opacity="0.45" />
      <circle cx="150" cy="38" r="9" fill="#5b3407" />
      <circle cx="150" cy="38" r="7" fill={`url(#${glassId})`} />
      <circle cx="147.5" cy="35.5" r="2" fill="#ffffff" opacity="0.85" />
      <rect x="126" y="50" width="48" height="4" rx="2" fill="#8a5a00" opacity="0.6" />

      {/* Hull: rounded, wider than tall, running past the bottom of the box. */}
      <path d="M 8 110 C 8 74 26 60 60 58 L 240 58 C 274 60 292 74 292 110 L 292 190 L 8 190 Z" fill={`url(#${hullId})`} />
      <path d="M 60 58 L 240 58" stroke="#8a5a00" strokeWidth="3" strokeLinecap="round" />
      <path d="M 40 66 Q 150 60 260 66" stroke="#fff3b0" strokeWidth="2" opacity="0.45" fill="none" />
      {/* Stern fin and rudder. */}
      <path d="M 288 92 L 300 84 L 300 128 L 288 126 Z" fill="#c98f0a" />
      <path d="M 268 60 L 282 46 L 286 60 Z" fill="#c98f0a" />
      {/* Orange waterline band. */}
      <path d="M 10 100 L 290 100" stroke="#ff7a1a" strokeWidth="6" strokeLinecap="round" opacity="0.9" />
      {/* Portholes. */}
      {[52, 92, 250].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="82" r="9.5" fill="#5b3407" />
          <circle cx={cx} cy="82" r="7.5" fill={`url(#${glassId})`} />
          <circle cx={cx - 2.5} cy="79.5" r="2" fill="#ffffff" opacity="0.8" />
        </g>
      ))}
      {/* Rivets along the deck. */}
      {[70, 118, 134, 166, 182, 230].map((cx) => (
        <circle key={cx} cx={cx} cy="63" r="1.6" fill="#5b3407" opacity="0.65" />
      ))}

      {/* Hatches: a dark hole in the deck with a brass lid hinged on the
          outboard edge. The lids swing on .fore-open / .aft-open. */}
      <g className="submarine-hatch submarine-hatch-fore">
        <ellipse cx="102" cy="58" rx="16" ry="5.5" fill="#8a5a00" />
        <ellipse cx="102" cy="58" rx="12.5" ry="3.8" fill="#1b1f2a" />
        <g className="submarine-hatch-lid submarine-hatch-lid-fore">
          <ellipse cx="102" cy="57" rx="14" ry="4.8" fill={`url(#${brassId})`} />
          <ellipse cx="102" cy="55.5" rx="5" ry="1.8" fill="#6d3f0a" />
          <circle cx="102" cy="55.5" r="1.4" fill="#f3cf74" />
        </g>
      </g>
      <g className="submarine-hatch submarine-hatch-aft">
        <ellipse cx="210" cy="58" rx="16" ry="5.5" fill="#8a5a00" />
        <ellipse cx="210" cy="58" rx="12.5" ry="3.8" fill="#1b1f2a" />
        <g className="submarine-hatch-lid submarine-hatch-lid-aft">
          <ellipse cx="210" cy="57" rx="14" ry="4.8" fill={`url(#${brassId})`} />
          <ellipse cx="210" cy="55.5" rx="5" ry="1.8" fill="#6d3f0a" />
          <circle cx="210" cy="55.5" r="1.4" fill="#f3cf74" />
        </g>
      </g>
    </svg>
  )
}

// A diver in an old-fashioned deep-dive suit — round brass helmet with a
// porthole, canvas suit, weight belt, boots — holding a boxy camera. Drawn
// facing right (the node is flipped with scaleX for left); a second, front
// view is shown while the diver faces the glass. viewBox 62×100, feet at the
// bottom.
export function DiverArt() {
  const id = `diver-${useId().replace(/:/g, '')}`
  const brassId = `${id}-brass`
  const suitId = `${id}-suit`
  const glassId = `${id}-glass`

  return (
    <svg className="diver-svg" viewBox="0 0 62 100" aria-hidden="true">
      <defs>
        <linearGradient id={brassId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe08a" />
          <stop offset="0.5" stopColor="#d9a441" />
          <stop offset="1" stopColor="#7c4a0d" />
        </linearGradient>
        <linearGradient id={suitId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9db3c9" />
          <stop offset="1" stopColor="#546a85" />
        </linearGradient>
        <radialGradient id={glassId} cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#c8f1ff" />
          <stop offset="0.45" stopColor="#2b7fb0" />
          <stop offset="1" stopColor="#062a44" />
        </radialGradient>
      </defs>

      {/* Side view */}
      <g className="diver-side">
        {/* Air tank on the back. */}
        <rect x="6" y="40" width="10" height="28" rx="4" fill="#5b6b7d" />
        <rect x="8" y="37" width="6" height="5" rx="2" fill="#8a5a00" />
        {/* Back leg. */}
        <g className="diver-leg diver-leg-back">
          <rect x="21" y="66" width="11" height="28" rx="5" fill="#6f8399" />
          <rect x="18" y="89" width="16" height="9" rx="3" fill="#3b2a1a" />
        </g>
        {/* Body */}
        <g className="diver-body">
          <rect x="15" y="34" width="32" height="38" rx="10" fill={`url(#${suitId})`} />
          <rect x="20" y="36" width="22" height="9" rx="4" fill={`url(#${brassId})`} />
          <rect x="15" y="62" width="32" height="6" rx="2" fill="#3b2a1a" />
          <rect x="27" y="61" width="8" height="8" rx="2" fill={`url(#${brassId})`} />
          {/* Arms + camera, raised to shoot, hanging while walking. */}
          <g className="diver-arms">
            <rect x="27" y="40" width="24" height="9" rx="4.5" fill="#6f8399" />
            <circle cx="50" cy="45" r="4.5" fill="#7e93aa" />
            <g className="diver-camera">
              <rect x="44" y="38" width="15" height="12" rx="2.5" fill="#2b2f3a" />
              <rect x="48" y="33" width="7" height="6" rx="1.5" fill="#d7dde6" />
              <circle cx="59" cy="44" r="4.2" fill="#0f1218" />
              <circle cx="59" cy="44" r="2.4" fill="#1f5c86" />
              <circle cx="58" cy="43" r="0.9" fill="#ffffff" opacity="0.8" />
            </g>
            <g className="diver-flash">
              <circle cx="63" cy="43" r="9" fill="#ffffff" />
              <path d="M 63 30 L 65 40 L 75 43 L 65 46 L 63 56 L 61 46 L 51 43 L 61 40 Z" fill="#fff8c4" />
            </g>
          </g>
          {/* Helmet */}
          <rect x="20" y="31" width="22" height="5" rx="2" fill="#6d3f0a" />
          <circle cx="31" cy="20" r="15" fill={`url(#${brassId})`} />
          <circle cx="26" cy="18" r="4" fill="#3b2506" />
          <circle cx="26" cy="18" r="2.8" fill={`url(#${glassId})`} />
          <circle cx="39" cy="21" r="7.5" fill="#3b2506" />
          <circle cx="39" cy="21" r="5.8" fill={`url(#${glassId})`} />
          <circle cx="37" cy="19" r="1.8" fill="#ffffff" opacity="0.85" />
          {[[31, 6], [42, 10], [45, 20], [42, 30], [20, 10], [17, 20], [20, 30]].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.1" fill="#6d3f0a" opacity="0.8" />
          ))}
        </g>
        {/* Front leg. */}
        <g className="diver-leg diver-leg-front">
          <rect x="31" y="66" width="11" height="28" rx="5" fill="#7e93aa" />
          <rect x="29" y="89" width="16" height="9" rx="3" fill="#4a3522" />
        </g>
      </g>

      {/* Front view: facing the glass, camera at chest height, lens at you. */}
      <g className="diver-front">
        <rect x="19" y="66" width="10" height="28" rx="5" fill="#6f8399" />
        <rect x="33" y="66" width="10" height="28" rx="5" fill="#6f8399" />
        <rect x="16" y="89" width="14" height="9" rx="3" fill="#3b2a1a" />
        <rect x="32" y="89" width="14" height="9" rx="3" fill="#3b2a1a" />
        <rect x="13" y="34" width="36" height="38" rx="10" fill={`url(#${suitId})`} />
        <rect x="13" y="62" width="36" height="6" rx="2" fill="#3b2a1a" />
        <rect x="8" y="38" width="10" height="20" rx="5" fill="#6f8399" />
        <rect x="44" y="38" width="10" height="20" rx="5" fill="#6f8399" />
        <circle cx="19" cy="56" r="4.5" fill="#7e93aa" />
        <circle cx="43" cy="56" r="4.5" fill="#7e93aa" />
        <rect x="21" y="45" width="20" height="14" rx="3" fill="#2b2f3a" />
        <rect x="25" y="40" width="8" height="6" rx="1.5" fill="#d7dde6" />
        <circle cx="31" cy="52" r="5.2" fill="#0f1218" />
        <circle cx="31" cy="52" r="3.2" fill="#1f5c86" />
        <circle cx="29.6" cy="50.6" r="1.1" fill="#ffffff" opacity="0.85" />
        <rect x="20" y="31" width="22" height="5" rx="2" fill="#6d3f0a" />
        <circle cx="31" cy="20" r="15" fill={`url(#${brassId})`} />
        <circle cx="31" cy="21" r="8.5" fill="#3b2506" />
        <circle cx="31" cy="21" r="6.8" fill={`url(#${glassId})`} />
        <circle cx="28.5" cy="18.5" r="2" fill="#ffffff" opacity="0.85" />
        {[[31, 6], [42, 10], [45, 20], [42, 30], [20, 10], [17, 20], [20, 30]].map(([cx, cy]) => (
          <circle key={`f-${cx}-${cy}`} cx={cx} cy={cy} r="1.1" fill="#6d3f0a" opacity="0.8" />
        ))}
        <g className="diver-flash diver-flash-front">
          <circle cx="31" cy="52" r="14" fill="#ffffff" />
          <path d="M 31 32 L 34 47 L 50 52 L 34 57 L 31 72 L 28 57 L 12 52 L 28 47 Z" fill="#fff8c4" />
        </g>
      </g>
    </svg>
  )
}
