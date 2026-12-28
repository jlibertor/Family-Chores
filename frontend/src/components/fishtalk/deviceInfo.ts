// Talking fish lab: working out, from the outside, what is showing the tank.
//
// Which browser or kiosk app the tablet uses decides a lot: Chrome has
// speech synthesis and asks for the camera in the usual way, while a kiosk
// app built on Android WebView has no speech synthesis at all and needs its
// own camera and microphone switches turned on. Pure string work.

export type HostDescription = {
  /** What to call it on the page. */
  host: string
  /** "Chrome 131" and so on, when the user agent says. */
  engine: string | null
  android: string | null
  /** The device model, when the user agent still carries one. */
  device: string | null
  /** True for a kiosk or in-app browser built on Android WebView. */
  isWebView: boolean
  /** What that means for the lab, in a sentence. Empty when there is nothing to warn about. */
  advice: string
}

export function describeHost(input: { userAgent: string; hasFullyBridge: boolean; standalone: boolean }): HostDescription {
  const ua = input.userAgent
  const chrome = /(?:Chrome|CriOS)\/(\d+)/.exec(ua)
  const android = /Android (\d+(?:\.\d+)*)/.exec(ua)
  // "Android 14; SM-X210 Build/..." in a WebView; Chrome itself now reports "Android 10; K".
  const deviceMatch = /Android [\d.]+; ([^;)]+?)(?: Build\/[^;)]*)?[;)]/.exec(ua)
  const device = deviceMatch && deviceMatch[1].trim() !== 'K' ? deviceMatch[1].trim() : null
  const isWebView = /; wv\)/.test(ua) || input.hasFullyBridge

  let host = 'Unknown browser'
  if (input.hasFullyBridge) host = 'Fully Kiosk Browser'
  else if (/; wv\)/.test(ua)) host = 'An Android WebView app (a kiosk or in-app browser)'
  else if (/SamsungBrowser\//.test(ua)) host = 'Samsung Internet'
  else if (/Edg(?:A|e)?\//.test(ua)) host = 'Microsoft Edge'
  else if (/Firefox\//.test(ua)) host = 'Firefox'
  else if (chrome) host = 'Chrome'
  else if (/Safari\//.test(ua)) host = 'Safari'
  if (input.standalone) host += ', installed as an app'

  let advice = ''
  if (input.hasFullyBridge) {
    advice =
      'Fully Kiosk runs on Android WebView, which has no built-in speech. The tablet voice uses Fully\'s own speech instead. ' +
      'Camera and microphone need "Enable Webcam Access" and "Enable Microphone Access" in Fully\'s Web Content Settings.'
  } else if (isWebView) {
    advice =
      'Android WebView has no built-in speech, so only the cloud voice will work here. If this is Fully Kiosk, turn on ' +
      '"Enable JavaScript Interface" (a PLUS feature) so the lab can use Fully\'s speech and sensors.'
  }

  return {
    host,
    engine: chrome ? `Chrome ${chrome[1]}` : null,
    android: android ? android[1] : null,
    device,
    isWebView,
    advice,
  }
}

/** The ways asking for a camera or microphone fails, by the name on the browser's error. */
export type MediaFailure = 'blocked' | 'missing' | 'busy' | 'other'

export function classifyMediaError(name: string): MediaFailure {
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'blocked'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing'
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy'
  return 'other'
}

/**
 * How to let a blocked camera or microphone through, for whatever is showing
 * the page. A browser that has the device blocked answers at once without
 * asking, so the page has to say where the switch is.
 */
export function unblockAdvice(device: 'camera' | 'microphone', host: Pick<HostDescription, 'host' | 'isWebView' | 'android'>): string {
  const setting = device === 'camera' ? 'Enable Webcam Access' : 'Enable Microphone Access'
  const name = device === 'camera' ? 'Camera' : 'Microphone'
  if (host.host.startsWith('Fully Kiosk')) {
    return (
      `In Fully Kiosk: Settings, Web Content Settings, turn on "${setting}". Android must allow it too: ` +
      `Android Settings, Apps, Fully Kiosk Browser, Permissions, ${name}. Then reload this page.`
    )
  }
  if (host.isWebView) {
    return `This is a browser built into another app. If that app has a ${device} setting, turn it on; otherwise open this page in Chrome.`
  }
  if (host.android !== null) {
    return (
      `Tap the icon at the left of the address bar, then Permissions, and allow the ${name}. If it is not listed there: ` +
      `Android Settings, Apps, your browser, Permissions, ${name}. Then reload this page.`
    )
  }
  return (
    `In Chrome or Edge, click the icon at the left end of the address bar, open Site settings, set ${name} to Allow, and reload this page. ` +
    `If the browser never asks, check Windows Settings, Privacy & security, ${name}. ` +
    `A browser built into another app, such as a preview pane, never allows the ${device}: open this page in Chrome or Edge itself.`
  )
}

/** Android's sensor type number for ambient light, for Fully Kiosk's sensor bridge. */
export const androidLightSensorType = 5

/** A lux number in words, so the reading means something at a glance. */
export function describeLux(lux: number): string {
  if (lux < 10) return 'dark'
  if (lux < 80) return 'dim'
  if (lux < 400) return 'indoor light'
  if (lux < 2000) return 'bright indoors'
  return 'daylight'
}

/** The same idea for the camera-brightness stand-in (0..255). */
export function describeBrightness(level: number): string {
  if (level < 35) return 'very dark'
  if (level < 75) return 'dim'
  if (level < 170) return 'well lit'
  return 'very bright'
}
