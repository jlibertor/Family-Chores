// Evening Edition MMS art: 16 scenes (4 series x good/bad x 2 variants),
// composed in HTML around the tank's own CreatureArt.tsx creatures.
import { readFileSync } from 'node:fs'

const creatures = JSON.parse(readFileSync(new URL('./creatures.json', import.meta.url), 'utf8'))

const ink = '#173247'

function creature(key, size, style = '', inject = '') {
  let svg = creatures[key]
  if (!svg) throw new Error(`no creature ${key}`)
  svg = svg.replace('<svg ', `<svg width="${size}" height="${size}" `)
  if (inject) svg = svg.replace('</svg>', `${inject}</svg>`)
  return `<div style="position:absolute;width:${size}px;height:${size}px;${style}">${svg}</div>`
}

// Fedora that sits on the lobster's head (lobster viewBox is 0 0 128 128, face at 90,60).
const fedora = `
  <g transform="rotate(-8 84 36)">
    <ellipse cx="84" cy="40" rx="27" ry="6.5" fill="#3d3027" stroke="${ink}" stroke-width="3"/>
    <path d="M66 39 C66 24 72 17 84 18 C96 17 102 24 102 39 Z" fill="#4d3d31" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M67 34 C78 37 90 37 101 34 L101.6 39 C90 42 78 42 66.4 39 Z" fill="#1d1612"/>
    <path d="M76 20 C80 23 88 23 92 20" fill="none" stroke="#2b211b" stroke-width="2" stroke-linecap="round"/>
  </g>`

const page = (body, bg = '#fff') => `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 512px; height: 512px; overflow: hidden; }
  body { position: relative; background: ${bg}; font-family: 'Montserrat', sans-serif; color: ${ink}; }
  .abs { position: absolute; }
</style></head><body>${body}</body></html>`

const star = (size, fill, stroke = '#b7791f') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><path d="M12 1.8l3.1 6.5 7.1.9-5.2 4.9 1.3 7-6.3-3.5-6.3 3.5 1.3-7L1.8 9.2l7.1-.9z" fill="${fill}" stroke="${stroke}" stroke-width="1.3" stroke-linejoin="round"/></svg>`

function confetti(count, seed, box) {
  const colors = ['#f59e0b', '#ef4444', '#3b82f6', '#10b981', '#ec4899', '#8b5cf6']
  let s = seed
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
  let out = ''
  for (let i = 0; i < count; i++) {
    const x = box.x + rnd() * box.w
    const y = box.y + rnd() * box.h
    const r = rnd() * 180
    const c = colors[Math.floor(rnd() * colors.length)]
    out += `<div class="abs" style="left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;width:9px;height:5px;background:${c};transform:rotate(${r.toFixed(0)}deg);border-radius:1px"></div>`
  }
  return out
}

// ---------------------------------------------------------------- Tank Times
function tankTimes({ headline, deck, kicker, caption, photo, extra }) {
  const lines = (n, w) => Array.from({ length: n }, (_, i) => `<div style="height:5px;margin-bottom:6px;background:#8a8472;opacity:.55;width:${i === n - 1 ? w * 0.6 : w}%"></div>`).join('')
  return page(`
    <div class="abs" style="inset:0;background:
      repeating-linear-gradient(0deg, rgba(90,80,50,.035) 0 1px, transparent 1px 3px),
      radial-gradient(ellipse at 30% 20%, #faf5e6, #ece3cb 75%, #dfd4b6);"></div>
    <div class="abs" style="left:22px;right:22px;top:14px;border-top:3px solid #1c1a17;border-bottom:1px solid #1c1a17;height:8px"></div>
    <div class="abs" style="left:0;right:0;top:22px;text-align:center;font-family:'Bitter',serif;font-weight:900;font-size:50px;letter-spacing:-1px;color:#1c1a17">The Tank Times</div>
    <div class="abs" style="left:22px;right:22px;top:88px;border-top:1px solid #1c1a17;border-bottom:3px solid #1c1a17;height:24px;display:flex;justify-content:space-between;align-items:center;font-family:'Bitter',serif;font-size:10.5px;font-weight:700;letter-spacing:1.2px;color:#1c1a17;padding:0 4px">
      <span>EVENING EDITION</span><span>ALL THE NEWS THAT FITS IN A TANK</span><span>PRICE: 1 CHORE</span>
    </div>
    ${extra ? `<div class="abs" style="left:24px;top:124px;background:#b91c1c;color:#fff;font-family:'Bitter',serif;font-weight:900;font-size:13px;letter-spacing:2px;padding:3px 9px">${extra}</div>` : ''}
    <div class="abs" style="left:22px;right:22px;top:${extra ? 148 : 126}px;font-family:'Bitter',serif;font-weight:900;font-size:${headline.length > 14 ? 47 : 58}px;line-height:.98;letter-spacing:-1.5px;color:#1c1a17;text-transform:uppercase;white-space:nowrap">${headline}</div>
    <div class="abs" style="left:22px;right:22px;top:${extra ? 212 : 190}px;font-family:'Lora',serif;font-style:italic;font-weight:600;font-size:${extra ? 19 : 21}px;line-height:1.2;color:#2b2823;border-top:1px solid #1c1a17;padding-top:${extra ? 5 : 8}px">${deck}</div>
    <div class="abs" style="left:22px;top:258px;width:318px;height:206px;border:2px solid #1c1a17;overflow:hidden;background:linear-gradient(180deg,#cfd6d3,#aeb9b6 60%,#8f9c99)">
      <div class="abs" style="inset:0;filter:grayscale(.62) contrast(1.08)">${photo}</div>
      <div class="abs" style="inset:0;background:radial-gradient(circle, rgba(0,0,0,.20) 1px, transparent 1.4px);background-size:5px 5px;mix-blend-mode:multiply;opacity:.55"></div>
    </div>
    <div class="abs" style="left:22px;top:468px;width:318px;font-family:'Lora',serif;font-style:italic;font-size:13px;color:#2b2823">${caption}</div>
    <div class="abs" style="left:354px;top:258px;width:136px">
      <div style="font-family:'Bitter',serif;font-weight:800;font-size:15px;line-height:1.1;color:#1c1a17;margin-bottom:8px">${kicker}</div>
      ${lines(9, 100)}
      <div style="height:8px"></div>
      ${lines(8, 100)}
    </div>
  `, '#ece3cb')
}

const podium = `
  <div class="abs" style="left:96px;top:150px;width:126px;height:70px;background:#5b4636;border:3px solid ${ink};border-radius:4px 4px 0 0"></div>
  <div class="abs" style="left:84px;top:140px;width:150px;height:16px;background:#7a5d47;border:3px solid ${ink};border-radius:4px"></div>
  <div class="abs" style="left:134px;top:166px;width:50px;height:34px;border:2px solid #d9c9a8;border-radius:50%;opacity:.8"></div>
  <div class="abs" style="left:120px;top:112px;width:4px;height:32px;background:${ink};transform:rotate(-14deg)"></div>
  <div class="abs" style="left:108px;top:100px;width:16px;height:20px;background:#333;border:2px solid ${ink};border-radius:8px"></div>
  <div class="abs" style="left:196px;top:112px;width:4px;height:32px;background:${ink};transform:rotate(14deg)"></div>
  <div class="abs" style="left:196px;top:100px;width:16px;height:20px;background:#333;border:2px solid ${ink};border-radius:8px"></div>`

const trophy = `
  <svg class="abs" style="left:214px;top:86px" width="84" height="112" viewBox="0 0 84 112">
    <path d="M18 8 H66 V36 C66 54 54 64 42 64 C30 64 18 54 18 36 Z" fill="#f5c542" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M18 16 H6 C6 34 12 40 20 42 M66 16 H78 C78 34 72 40 64 42" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
    <rect x="37" y="64" width="10" height="20" fill="#f5c542" stroke="${ink}" stroke-width="4"/>
    <rect x="22" y="84" width="40" height="18" rx="3" fill="#8b5e3c" stroke="${ink}" stroke-width="4"/>
    <path d="M30 18 C28 30 30 40 36 48" fill="none" stroke="#fff6c9" stroke-width="5" stroke-linecap="round"/>
  </svg>`

const protestSign = (text) => `
  <div class="abs" style="left:226px;top:96px;width:6px;height:108px;background:#7a5d47;border:2px solid ${ink}"></div>
  <div class="abs" style="left:186px;top:34px;width:92px;height:66px;background:#fffdf5;border:3px solid ${ink};transform:rotate(5deg);display:flex;align-items:center;justify-content:center;text-align:center;font-family:'Montserrat';font-weight:900;font-size:21px;line-height:1;color:#b91c1c">${text}</div>`

// ---------------------------------------------------------------- Postcards
function postcard({ scene, title, sub, stampKey, tilt = -3, titleColor = '#fff', bg = '#2f6f73' }) {
  return page(`
    <div class="abs" style="inset:0;background:
      repeating-linear-gradient(90deg, rgba(0,0,0,.07) 0 2px, transparent 2px 64px),
      linear-gradient(135deg, ${bg}, #1d3f4a)"></div>
    <div class="abs" style="left:28px;top:44px;width:456px;height:424px;background:#fffdf6;border-radius:8px;box-shadow:0 14px 28px rgba(0,0,0,.45);transform:rotate(${tilt}deg);padding:14px">
      <div style="position:relative;width:100%;height:100%;border-radius:4px;overflow:hidden;border:2px solid ${ink}">
        ${scene}
        <div class="abs" style="left:16px;top:12px;font-family:'Gelasio','Lora',serif;font-style:italic;font-weight:700;font-size:25px;color:${titleColor};text-shadow:0 2px 0 rgba(0,0,0,.35)">${sub}</div>
        <div class="abs" style="left:14px;top:40px;right:120px;font-family:'Montserrat';font-weight:900;font-size:${title.length > 9 ? 46 : 58}px;line-height:.92;letter-spacing:-1px;color:${titleColor};-webkit-text-stroke:2.5px ${ink};paint-order:stroke fill;text-shadow:4px 4px 0 rgba(23,50,71,.55)">${title}</div>
        <div class="abs" style="right:12px;top:12px;width:86px;height:100px;background:#fffdf6;border:2px dashed ${ink};padding:5px">
          <div style="position:relative;width:100%;height:100%;background:#bfe6f2;border:2px solid ${ink};overflow:hidden">
            ${creature(stampKey, 66, 'left:2px;top:6px')}
            <div class="abs" style="left:0;right:0;bottom:1px;text-align:center;font-weight:900;font-size:9px">1 CHORE</div>
          </div>
        </div>
        <svg class="abs" style="right:70px;top:66px;opacity:.75" width="120" height="70" viewBox="0 0 120 70">
          <circle cx="34" cy="35" r="27" fill="none" stroke="${ink}" stroke-width="2.5"/>
          <circle cx="34" cy="35" r="19" fill="none" stroke="${ink}" stroke-width="1.5"/>
          <text x="34" y="39" text-anchor="middle" font-family="Montserrat" font-weight="800" font-size="9" fill="${ink}">TANK</text>
          <path d="M62 20 q8 -6 16 0 t16 0 t16 0 M62 32 q8 -6 16 0 t16 0 t16 0 M62 44 q8 -6 16 0 t16 0 t16 0" fill="none" stroke="${ink}" stroke-width="2.5"/>
        </svg>
      </div>
    </div>
  `, '#1d3f4a')
}

const beachScene = `
  <div class="abs" style="inset:0;background:linear-gradient(180deg,#58c1ee 0%,#aee3f7 46%,#2a9fd0 46%,#1f86b8 64%,#f4d58a 64%,#eec26a 100%)"></div>
  <div class="abs" style="right:128px;top:118px;width:74px;height:74px;border-radius:50%;background:#ffd84d;border:3px solid ${ink};box-shadow:0 0 0 12px rgba(255,216,77,.35)"></div>
  <div class="abs" style="left:0;right:0;top:176px;height:8px;background:repeating-linear-gradient(90deg,#fff 0 22px,transparent 22px 44px);opacity:.7"></div>
  <svg class="abs" style="left:250px;top:150px" width="170" height="230" viewBox="0 0 170 230">
    <path d="M85 60 L98 226" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>
    <path d="M6 78 C20 26 70 4 96 8 C140 12 166 50 164 86 C146 70 128 70 112 84 C98 66 76 64 60 80 C44 66 22 66 6 78 Z" fill="#ef4444" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M60 80 C62 46 78 20 96 8 M112 84 C116 50 108 22 96 8" fill="none" stroke="#fff" stroke-width="9"/>
  </svg>
  ${creature('benny-fish:happy', 200, 'left:44px;top:186px')}
  <div class="abs" style="left:30px;top:354px;width:200px;height:16px;border-radius:50%;background:rgba(120,80,20,.25)"></div>
  <svg class="abs" style="left:338px;top:330px" width="60" height="50" viewBox="0 0 60 50"><path d="M8 46 L16 18 H44 L52 46 Z" fill="#f97316" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/><path d="M14 18 C18 2 42 2 46 18" fill="none" stroke="${ink}" stroke-width="4"/></svg>`

const mountainScene = `
  <div class="abs" style="inset:0;background:linear-gradient(180deg,#ffb86b 0%,#ffd9a0 38%,#bfe3c6 38%,#7fc28f 100%)"></div>
  <svg class="abs" style="left:0;top:96px" width="428" height="230" viewBox="0 0 428 230">
    <path d="M-10 230 L110 52 L196 170 L286 30 L440 230 Z" fill="#6b7fa8" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M110 52 L84 92 L100 86 L112 102 L124 84 L138 92 Z M286 30 L256 76 L274 68 L288 88 L302 66 L320 76 Z" fill="#fff" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
  </svg>
  <svg class="abs" style="left:300px;top:250px" width="110" height="130" viewBox="0 0 110 130">
    <path d="M30 20 L8 62 H20 L4 96 H56 L40 62 H52 Z" fill="#2f7d4f" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/><rect x="25" y="96" width="10" height="22" fill="#7a5d47" stroke="${ink}" stroke-width="3"/>
    <path d="M80 44 L62 78 H72 L60 104 H100 L88 78 H98 Z" fill="#3b9460" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/><rect x="75" y="104" width="10" height="18" fill="#7a5d47" stroke="${ink}" stroke-width="3"/>
  </svg>
  ${creature('benny-fish:content', 190, 'left:58px;top:196px')}
  <svg class="abs" style="left:216px;top:196px" width="70" height="76" viewBox="0 0 70 76"><path d="M8 70 L8 6" stroke="${ink}" stroke-width="5" stroke-linecap="round"/><path d="M10 8 L60 20 L10 36 Z" fill="#ef4444" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/></svg>`

const restStopScene = `
  <div class="abs" style="inset:0;background:linear-gradient(180deg,#5d6b86 0%,#9aa3b5 52%,#6f6a64 52%,#57524d 100%)"></div>
  <div class="abs" style="left:0;right:0;top:308px;height:6px;background:repeating-linear-gradient(90deg,#f5d76e 0 34px,transparent 34px 62px)"></div>
  <div class="abs" style="left:272px;top:128px;width:118px;height:206px;background:#c0392b;border:4px solid ${ink};border-radius:8px">
    <div style="margin:10px 10px 0;height:22px;background:#fffdf5;border:3px solid ${ink};text-align:center;font-weight:900;font-size:14px;line-height:17px;letter-spacing:2px">GARY</div>
    <div style="margin:8px 10px 0;height:96px;background:#22313f;border:3px solid ${ink};display:grid;grid-template-columns:repeat(3,1fr);gap:5px;padding:6px">
      ${['#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#eab308', '#a855f7'].map((c) => `<div style="background:${c};border-radius:3px"></div>`).join('')}
    </div>
    <div style="margin:8px 10px 0;font-weight:800;font-size:10px;color:#fff;text-align:center;line-height:1.15">CHORES<br>ONLY</div>
    <div style="margin:6px 28px 0;height:16px;background:#111;border:3px solid ${ink};border-radius:3px"></div>
  </div>
  ${creature('benny-fish:sad', 176, 'left:60px;top:186px')}
  <svg class="abs" style="left:28px;top:300px" width="74" height="62" viewBox="0 0 74 62"><rect x="4" y="16" width="66" height="42" rx="6" fill="#8b5e3c" stroke="${ink}" stroke-width="4"/><path d="M26 16 V8 H48 V16" fill="none" stroke="${ink}" stroke-width="4"/><path d="M4 34 H70" stroke="${ink}" stroke-width="3"/></svg>`

const rainScene = `
  <div class="abs" style="inset:0;background:linear-gradient(180deg,#46536b 0%,#6f7c92 60%,#4d6a52 60%,#3d5a45 100%)"></div>
  <svg class="abs" style="left:10px;top:120px" width="330" height="80" viewBox="0 0 330 80">
    <path d="M20 60 C0 60 0 34 22 34 C24 14 54 10 64 28 C80 12 110 22 106 44 C124 44 124 64 106 64 Z" fill="#aeb7c6" stroke="${ink}" stroke-width="4"/>
    <path d="M180 66 C160 66 160 40 182 40 C184 20 214 16 224 34 C240 18 270 28 266 50 C284 50 284 70 266 70 Z" fill="#8f9aad" stroke="${ink}" stroke-width="4"/>
  </svg>
  <div class="abs" style="inset:150px 0 0 0;background:repeating-linear-gradient(105deg, transparent 0 26px, rgba(210,235,255,.75) 26px 28px, transparent 28px 44px);-webkit-mask-image:repeating-linear-gradient(0deg,#000 0 16px,transparent 16px 30px)"></div>
  ${creature('benny-fish:very_hungry', 184, 'left:110px;top:206px')}
  <svg class="abs" style="left:118px;top:150px" width="190" height="120" viewBox="0 0 190 120">
    <path d="M96 112 C92 86 92 66 98 48" fill="none" stroke="#2f5d33" stroke-width="6" stroke-linecap="round"/>
    <path d="M10 62 C30 14 110 -2 180 30 C150 70 70 86 10 62 Z" fill="#4caf50" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M18 60 C70 54 126 44 176 32" fill="none" stroke="#2f7d32" stroke-width="3"/>
    <ellipse cx="120" cy="50" rx="14" ry="9" fill="#6f7c92" stroke="${ink}" stroke-width="4"/>
  </svg>
  <div class="abs" style="left:262px;top:330px;background:#fffdf5;border:3px solid ${ink};padding:4px 10px;font-weight:900;font-size:17px;transform:rotate(-6deg);color:#b91c1c">SEND CHORES</div>`

// ---------------------------------------------------------------- Reviews
function reviewCard({ who, name, stars, total = 5, quote, verdict, verdictColor, helpful }) {
  const row = Array.from({ length: total }, (_, i) => star(62, i < stars ? '#fbbf24' : '#e5e7eb', i < stars ? '#b7791f' : '#9ca3af')).join('')
  return page(`
    <div class="abs" style="inset:0;background:linear-gradient(160deg,#e9f6fb,#cfe9f3)"></div>
    <div class="abs" style="left:0;right:0;top:0;height:62px;background:#0e7490;display:flex;align-items:center;padding:0 22px;gap:10px">
      <div style="width:30px;height:30px;border-radius:8px;background:#fbbf24;display:flex;align-items:center;justify-content:center">${star(22, '#fff', '#fff')}</div>
      <div style="font-weight:900;font-size:25px;color:#fff;letter-spacing:.3px">Tank Reviews</div>
      <div style="margin-left:auto;font-weight:700;font-size:12px;color:#cffafe">TONIGHT'S REVIEW</div>
    </div>
    <div class="abs" style="left:24px;right:24px;top:84px;bottom:24px;background:#fff;border-radius:22px;border:3px solid ${ink};box-shadow:0 8px 0 rgba(23,50,71,.18)"></div>
    <div class="abs" style="left:44px;top:104px;width:132px;height:132px;border-radius:50%;background:#bfe6f2;border:4px solid ${ink};overflow:hidden">${creature(who, 122, 'left:1px;top:3px')}</div>
    <div class="abs" style="left:194px;top:118px;font-weight:900;font-size:33px;line-height:1">${name}</div>
    <div class="abs" style="left:194px;top:158px;font-weight:600;font-size:14px;color:#557">Local resident &middot; 1 home</div>
    <div class="abs" style="left:194px;top:186px;background:${verdictColor};color:#fff;font-weight:900;font-size:13px;letter-spacing:1px;padding:5px 11px;border-radius:999px">${verdict}</div>
    <div class="abs" style="left:0;right:0;top:256px;display:flex;justify-content:center;gap:10px">${row}</div>
    <div class="abs" style="left:48px;right:48px;top:336px;font-family:'Lora',serif;font-style:italic;font-weight:600;font-size:${quote.length > 30 ? 30 : 34}px;line-height:1.15;text-align:center">&ldquo;${quote}&rdquo;</div>
    <div class="abs" style="left:48px;right:48px;top:434px;border-top:2px solid #d5e3ea;padding-top:11px;text-align:center;font-weight:700;font-size:14px;color:#557">${helpful}</div>
  `, '#cfe9f3')
}

function plaque() {
  const leaf = (flip) => `<svg class="abs" style="${flip ? 'right:54px;transform:scaleX(-1)' : 'left:54px'};top:150px" width="74" height="180" viewBox="0 0 74 180">
    <path d="M62 174 C20 150 6 96 30 10" fill="none" stroke="#7a5a12" stroke-width="5" stroke-linecap="round"/>
    ${[20, 46, 72, 98, 124, 150].map((y, i) => `<ellipse cx="${24 + i * 4}" cy="${y}" rx="17" ry="7.5" transform="rotate(${-50 + i * 9} ${24 + i * 4} ${y})" fill="#e8c14a" stroke="#7a5a12" stroke-width="3"/>`).join('')}
  </svg>`
  return page(`
    <div class="abs" style="inset:0;background:repeating-linear-gradient(92deg,#5a3b22 0 18px,#644226 18px 40px,#523419 40px 58px)"></div>
    <div class="abs" style="left:34px;top:34px;right:34px;bottom:34px;border-radius:18px;background:linear-gradient(145deg,#fbe58a,#e2b93b 45%,#f7df7a 60%,#c9982a);border:5px solid #6b4d0f;box-shadow:0 10px 0 rgba(0,0,0,.35), inset 0 0 0 6px rgba(255,255,255,.28)"></div>
    ${[['48px', '48px'], ['48px', 'auto'], ['auto', '48px'], ['auto', 'auto']].map(([t, l], i) => `<div class="abs" style="top:${i < 2 ? '48px' : 'auto'};bottom:${i < 2 ? 'auto' : '48px'};${i % 2 ? 'right' : 'left'}:48px;width:16px;height:16px;border-radius:50%;background:#8a6a1c;border:3px solid #4d370a"></div>`).join('')}
    <div class="abs" style="left:0;right:0;top:66px;text-align:center;font-family:'Bitter',serif;font-weight:900;font-size:21px;letter-spacing:5px;color:#4d370a">TANK REVIEWS AWARD</div>
    <div class="abs" style="left:0;right:0;top:98px;display:flex;justify-content:center;gap:6px">${Array.from({ length: 5 }, () => star(42, '#fff7c2', '#6b4d0f')).join('')}</div>
    ${leaf(false)}${leaf(true)}
    <div class="abs" style="left:176px;top:150px;width:160px;height:160px;border-radius:50%;background:#fff8d6;border:5px solid #6b4d0f;overflow:hidden">${creature('crab:happy', 150, 'left:0px;top:6px')}</div>
    <div class="abs" style="left:0;right:0;top:324px;text-align:center;font-family:'Bitter',serif;font-weight:900;font-size:52px;line-height:1;letter-spacing:-1px;color:#3d2b07;text-shadow:0 2px 0 rgba(255,255,255,.5)">FIVE-STAR<br>TANK</div>
    <div class="abs" style="left:0;right:0;top:438px;text-align:center;font-family:'Lora',serif;font-style:italic;font-weight:600;font-size:16px;color:#4d370a">Awarded by the residents. Even the crab.</div>
  `, '#523419')
}

// ---------------------------------------------------------------- Detective
const typed = "font-family:'Courier New','Bitter',monospace;font-weight:700;color:#2b2620"

function caseFile({ status, statusColor, lines, photoKey, stamp, stampColor, photoBg = '#c9d3d6' }) {
  return page(`
    <div class="abs" style="inset:0;background:radial-gradient(ellipse at 50% 30%, #3b3530, #1c1815)"></div>
    <div class="abs" style="left:40px;top:22px;width:300px;height:44px;background:#d9b46a;border:3px solid #3a2c12;border-bottom:none;border-radius:10px 10px 0 0;transform:rotate(-2deg);transform-origin:left bottom"></div>
    <div class="abs" style="left:26px;top:56px;width:460px;height:434px;background:linear-gradient(170deg,#e9c77f,#d8ae60);border:3px solid #3a2c12;border-radius:6px;transform:rotate(-2deg);box-shadow:0 12px 26px rgba(0,0,0,.6)">
      <div class="abs" style="left:22px;top:-30px;${typed};font-size:15px;letter-spacing:1px">TANK P.D. &middot; CONFIDENTIAL</div>
      <div class="abs" style="left:22px;top:18px;right:22px;bottom:18px;background:#fbf6e6;border:2px solid #3a2c12;box-shadow:3px 3px 0 rgba(0,0,0,.18)">
        <div class="abs" style="left:18px;top:14px;${typed};font-size:22px;letter-spacing:2px">CASE FILE</div>
        <div class="abs" style="left:18px;top:44px;right:18px;border-top:2px solid #2b2620"></div>
        <div class="abs" style="left:18px;top:56px;width:200px;${typed};font-size:14.5px;line-height:1.55">${lines.join('<br>')}</div>
        <div class="abs" style="left:18px;bottom:16px;${typed};font-size:14px">STATUS: <span style="background:${statusColor};color:#fff;padding:2px 8px">${status}</span></div>
        <div class="abs" style="right:20px;top:60px;width:176px;height:196px;background:#fff;border:2px solid #2b2620;padding:9px 9px 30px;transform:rotate(4deg);box-shadow:3px 4px 0 rgba(0,0,0,.25)">
          <div style="position:relative;width:100%;height:100%;background:${photoBg};overflow:hidden;border:1px solid #2b2620">${creature(photoKey, 168, 'left:-12px;top:-6px', fedora)}</div>
          <div class="abs" style="left:0;right:0;bottom:6px;text-align:center;font-family:'Lora',serif;font-style:italic;font-size:13px;font-weight:600">Det. Lobster</div>
        </div>
        <svg class="abs" style="right:150px;top:44px" width="30" height="60" viewBox="0 0 30 60"><path d="M10 8 V44 C10 54 24 54 24 44 V14 C24 4 14 4 14 14 V40" fill="none" stroke="#6b7280" stroke-width="4" stroke-linecap="round"/></svg>
      </div>
    </div>
    <div class="abs" style="left:44px;top:322px;transform:rotate(-11deg);border:7px solid ${stampColor};border-radius:10px;padding:4px 16px;font-family:'Bitter',serif;font-weight:900;font-size:47px;letter-spacing:2px;color:${stampColor};opacity:.86;background:rgba(251,246,230,.35);white-space:nowrap">${stamp}</div>
  `, '#1c1815')
}

function commendation() {
  return page(`
    <div class="abs" style="inset:0;background:#1f2a44"></div>
    <div class="abs" style="left:22px;top:22px;right:22px;bottom:22px;background:#fbf6e6;border:4px solid #b7892b;outline:2px solid #b7892b;outline-offset:6px"></div>
    <div class="abs" style="left:0;right:0;top:50px;text-align:center;${typed};font-size:16px;letter-spacing:4px">TANK POLICE DEPARTMENT</div>
    <div class="abs" style="left:0;right:0;top:76px;text-align:center;font-family:'Bitter',serif;font-weight:900;font-size:50px;letter-spacing:-1px;color:#1f2a44">HERO OF THE DAY</div>
    <svg class="abs" style="left:290px;top:150px" width="170" height="230" viewBox="0 0 170 230">
      <path d="M52 0 L84 96 L104 96 L72 0 Z" fill="#b91c1c" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M118 0 L86 96 L66 96 L98 0 Z" fill="#1d4ed8" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
      <circle cx="85" cy="150" r="62" fill="#f5c542" stroke="${ink}" stroke-width="5"/>
      <circle cx="85" cy="150" r="48" fill="#fbe58a" stroke="#b7892b" stroke-width="3"/>
      <path d="M85 112 l11 24 26 3 -19 18 5 26 -23 -13 -23 13 5 -26 -19 -18 26 -3z" fill="#f59e0b" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
    </svg>
    ${creature('lobster:happy', 250, 'left:34px;top:144px', fedora)}
    <div class="abs" style="left:0;right:0;top:404px;text-align:center;font-family:'Lora',serif;font-style:italic;font-weight:600;font-size:21px;color:#2b2620">For chores above and beyond.</div>
    <div class="abs" style="left:0;right:0;top:440px;text-align:center;${typed};font-size:14px;letter-spacing:1px">SIGNED: DET. LOBSTER (WITH CLAW)</div>
  `, '#1f2a44')
}

function corkboard() {
  const mug = (x, y, r, label) => `
    <div class="abs" style="left:${x}px;top:${y}px;width:104px;height:122px;background:#fff;border:2px solid #2b2620;padding:7px 7px 24px;transform:rotate(${r}deg);box-shadow:3px 4px 0 rgba(0,0,0,.3)">
      <div style="position:relative;width:100%;height:100%;background:#9aa7ad;overflow:hidden">
        <div class="abs" style="left:27px;top:12px;width:34px;height:34px;border-radius:50%;background:#2b3238"></div>
        <div class="abs" style="left:9px;top:50px;width:70px;height:60px;border-radius:34px 34px 0 0;background:#2b3238"></div>
        <div class="abs" style="left:0;right:0;top:14px;text-align:center;font-weight:900;font-size:40px;color:#fbf6e6">?</div>
      </div>
      <div class="abs" style="left:0;right:0;bottom:4px;text-align:center;${typed};font-size:11px">${label}</div>
    </div>
    <div class="abs" style="left:${x + 44}px;top:${y - 8}px;width:16px;height:16px;border-radius:50%;background:#dc2626;border:2px solid #5f0f0f;z-index:3"></div>`
  return page(`
    <div class="abs" style="inset:0;background:#3a2a1a"></div>
    <div class="abs" style="left:14px;top:14px;right:14px;bottom:14px;border-radius:6px;background:
      radial-gradient(circle, rgba(80,50,20,.35) 1.2px, transparent 1.6px) 0 0/9px 9px,
      radial-gradient(circle, rgba(255,230,180,.25) 1px, transparent 1.4px) 4px 5px/11px 11px,
      #c69a62;border:6px solid #6b4a2a"></div>
    <div class="abs" style="left:38px;top:32px;background:#fff59d;border:2px solid #2b2620;padding:8px 14px;transform:rotate(-3deg);font-family:'Bitter',serif;font-weight:900;font-size:31px;line-height:1;color:#b91c1c;box-shadow:3px 4px 0 rgba(0,0,0,.3)">WHO DIDN'T<br>DO IT?</div>
    <svg class="abs" style="left:0;top:0;z-index:2" width="512" height="512" viewBox="0 0 512 512"><path d="M330 62 L132 196 L282 214 L96 360 M282 214 L410 330" fill="none" stroke="#dc2626" stroke-width="3.5" stroke-linecap="round"/></svg>
    ${mug(278, 54, 5, 'SUSPECT A')}
    ${mug(80, 188, -6, 'SUSPECT B')}
    ${mug(230, 206, 3, 'THE COUCH')}
    <div class="abs" style="left:44px;top:352px;background:#fbf6e6;border:2px solid #2b2620;padding:8px 10px;transform:rotate(-4deg);${typed};font-size:14px;line-height:1.35;box-shadow:3px 4px 0 rgba(0,0,0,.3);width:170px">CHORES TODAY: 0<br>ALIBI: "I WAS<br>GOING TO."</div>
    ${creature('lobster:hungry', 210, 'left:296px;top:296px;z-index:4', fedora)}
  `, '#3a2a1a')
}

function noir() {
  return page(`
    <div class="abs" style="inset:0;background:linear-gradient(180deg,#0d1b2a,#132a3f 60%,#0a1420)"></div>
    <div class="abs" style="left:-80px;top:-40px;width:720px;height:420px;transform:rotate(-16deg);background:repeating-linear-gradient(180deg, rgba(255,226,150,.30) 0 20px, transparent 20px 44px);-webkit-mask-image:linear-gradient(90deg, transparent 6%, #000 34%, #000 62%, transparent 90%)"></div>
    <div class="abs" style="left:0;right:0;top:372px;bottom:0;background:linear-gradient(180deg,#1c2b3a,#0a1118)"></div>
    <div class="abs" style="left:320px;top:86px;width:130px;height:84px;background:#0a1118;border:5px solid #53606d;border-radius:6px">
      <div style="margin:10px auto 0;width:92px;height:22px;background:#1d2a36;border:3px solid #53606d;text-align:center;font-weight:900;font-size:11px;line-height:16px;color:#8aa0b3;letter-spacing:1px">FOOD FLAP</div>
      <div style="margin:8px auto 0;width:66px;text-align:center;font-weight:900;font-size:17px;color:#ef4444;letter-spacing:2px">SHUT</div>
    </div>
    <div class="abs" style="left:150px;top:392px;width:230px;height:26px;border-radius:50%;background:rgba(0,0,0,.55)"></div>
    ${creature('lobster:hungry', 290, 'left:104px;top:128px;filter:saturate(.72) brightness(.92)', fedora)}
    <div class="abs" style="left:26px;top:26px;width:290px;font-family:'Bitter',serif;font-weight:900;font-size:36px;line-height:1.02;color:#f4e7c1;text-shadow:0 3px 0 #000">THE FLAP<br>WAS SHUT.</div>
    <div class="abs" style="left:26px;right:26px;top:432px;font-family:'Lora',serif;font-style:italic;font-weight:600;font-size:21px;line-height:1.2;color:#d9cfb3">Somebody in this house knew something.</div>
    <div class="abs" style="right:22px;top:26px;border:4px solid #ef4444;color:#ef4444;font-family:'Bitter',serif;font-weight:900;font-size:17px;letter-spacing:2px;padding:2px 9px;transform:rotate(7deg)">CASE OPEN</div>
  `, '#0d1b2a')
}

export const scenes = {
  'tank-times-good-1': tankTimes({
    headline: 'Chores done!', extra: 'EXTRA', deck: 'Economists stunned. Flakes at record high.', kicker: 'Lobster "cautiously optimistic"',
    caption: 'The lobster addresses reporters: &ldquo;Two claws up.&rdquo;',
    photo: `${confetti(34, 7, { x: 0, y: 0, w: 310, h: 110 })}${podium}${creature('lobster:happy', 170, 'left:76px;top:-2px')}`,
  }),
  'tank-times-good-2': tankTimes({
    headline: 'What a day!', deck: 'Local family does things. Residents report one small dance.', kicker: 'Fish report full bellies, high morale',
    caption: 'Benny Fish, staff writer: &ldquo;I have no notes.&rdquo;',
    photo: `${confetti(26, 21, { x: 0, y: 0, w: 310, h: 90 })}${creature('benny-fish:happy', 196, 'left:22px;top:8px')}${trophy}`,
  }),
  'tank-times-bad-1': tankTimes({
    headline: 'Zero chores', extra: 'DEVELOPING', deck: 'Lobster demands recount. Recount confirms: zero.', kicker: 'Danio "too weak to zoom"',
    caption: 'A danio, pictured at regular fish speed.',
    photo: `${creature('danio:very_hungry', 190, 'left:62px;top:14px')}<div class="abs" style="left:14px;top:84px;width:44px;height:4px;background:${ink};opacity:.4;border-radius:2px"></div><div class="abs" style="left:24px;top:104px;width:30px;height:4px;background:${ink};opacity:.3;border-radius:2px"></div>`,
  }),
  'tank-times-bad-2': tankTimes({
    headline: 'Flap still shut', deck: 'Residents gather at the glass. &ldquo;We can see you,&rdquo; says spokesfish.', kicker: 'Pufferfish puffs in protest',
    caption: 'Protester vows to stay round &ldquo;until somebody does something.&rdquo;',
    photo: `${creature('pufferfish:sad', 188, 'left:18px;top:12px')}${protestSign('FEED<br>US')}`,
  }),
  'postcards-good-1': postcard({ scene: beachScene, sub: 'Greetings from', title: 'THE<br>BEACH', stampKey: 'clownfish:happy', tilt: -3 }),
  'postcards-good-2': postcard({ scene: mountainScene, sub: 'Wish you were here', title: 'THE<br>SUMMIT', stampKey: 'seahorse:happy', tilt: 3, bg: '#7a4b2a' }),
  'postcards-bad-1': postcard({ scene: restStopScene, sub: 'Greetings from', title: 'A REST<br>STOP', stampKey: 'crab:sad', tilt: 2, bg: '#4a4a55', titleColor: '#f1f5f9' }),
  'postcards-bad-2': postcard({ scene: rainScene, sub: 'Still stuck in', title: 'THE<br>RAIN', stampKey: 'starfish:sad', tilt: -2, bg: '#33414f', titleColor: '#e2e8f0' }),
  'reviews-good-1': reviewCard({ who: 'lobster:happy', name: 'Lobster', stars: 5, quote: 'Would absolutely swim here again.', verdict: 'RECOMMENDED', verdictColor: '#15803d', helpful: '12 fish found this review helpful' }),
  'reviews-good-2': plaque(),
  'reviews-bad-1': reviewCard({ who: 'crab:sad', name: 'Crab', stars: 1, quote: 'Would not swim here again.', verdict: 'NOT RECOMMENDED', verdictColor: '#b91c1c', helpful: 'Management has not responded' }),
  'reviews-bad-2': reviewCard({ who: 'pufferfish:hungry', name: 'Pufferfish', stars: 0, quote: 'I would like to speak to the manager.', verdict: 'ZERO STARS', verdictColor: '#7f1d1d', helpful: 'The manager is reportedly on the couch' }),
  'detective-good-1': caseFile({ status: 'SOLVED', statusColor: '#15803d', stamp: 'CASE CLOSED', stampColor: '#b91c1c', photoKey: 'lobster:happy', lines: ['CHORES: DONE', 'FISH: FED', 'SUSPECTS: NONE', 'MOTIVE: BEING', '&nbsp;GREAT', 'NOTES: GOOD WORK,', '&nbsp;EVERYBODY.'] }),
  'detective-good-2': commendation(),
  'detective-bad-1': corkboard(),
  'detective-bad-2': noir(),
}
