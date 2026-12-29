// The talking tank's mark: its small pictures. Drawn here, not taken from a
// font, so they look the same on every tablet. What each one means is in
// tankTalk.ts (`TankIcon`).

import type { ReactNode } from 'react'

import type { TankIcon } from './tankTalk.ts'

const mic = (
  <>
    <rect x="6" y="1.5" width="4" height="8" rx="2" />
    <path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5" />
  </>
)

const eye = (
  <>
    <path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8s-2.5 4.5-6.5 4.5S1.5 8 1.5 8z" />
    <circle cx="8" cy="8" r="2" />
  </>
)

const slash = <path d="M2.5 2.5l11 11" />

const shapes: Record<TankIcon, ReactNode> = {
  eye,
  'eye-off': (
    <>
      {eye}
      {slash}
    </>
  ),
  mic,
  hearing: mic,
  'mic-off': (
    <>
      {mic}
      {slash}
    </>
  ),
  dots: (
    <g fill="currentColor" stroke="none">
      <circle cx="3.5" cy="8" r="1.3" />
      <circle cx="8" cy="8" r="1.3" />
      <circle cx="12.5" cy="8" r="1.3" />
    </g>
  ),
  speaker: (
    <>
      <path d="M2 6h2.5L8 3v10L4.5 10H2z" />
      <path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.5 6.5 0 0 1 0 9" />
    </>
  ),
  clock: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5V8l2.5 1.5" />
    </>
  ),
  question: <path d="M5.5 6a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M8 12.6v.1" />,
  cross: <path d="M4 4l8 8M12 4l-8 8" />,
  moon: <path d="M13 9.5A5.5 5.5 0 1 1 6.5 3a4.5 4.5 0 0 0 6.5 6.5z" />,
  pause: <path d="M5.5 3.5v9M10.5 3.5v9" strokeWidth="2" />,
  alert: <path d="M8 2l6.5 11.5h-13zM8 6.5V10M8 11.9v.1" />,
}

export default function TankMarkIcon({ icon }: { icon: TankIcon }) {
  return (
    <svg
      className="tank-talk-icon"
      data-icon={icon}
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shapes[icon]}
    </svg>
  )
}
