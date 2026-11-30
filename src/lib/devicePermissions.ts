// What this device lets Winker do, and asking for it. The browser decides; we only ask at the
// moment the person taps "allow", never on load.
export type PermState = 'granted' | 'denied' | 'prompt' | 'unsupported'
export type PermName = 'notifications' | 'camera' | 'microphone'

export async function permissionState(name: PermName): Promise<PermState> {
  if (name === 'notifications') {
    if (typeof Notification === 'undefined') return 'unsupported'
    return Notification.permission === 'default' ? 'prompt' : Notification.permission
  }
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported'
  try {
    const s = await navigator.permissions.query({ name: name as PermissionName })
    return s.state as PermState
  } catch {
    return 'prompt' // Older Safari cannot query camera/microphone; asking still works.
  }
}

/** Asks for the camera or the microphone; the stream is closed at once. */
export async function requestMedia(name: 'camera' | 'microphone'): Promise<PermState> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia(name === 'camera' ? { video: true } : { audio: true })
    stream.getTracks().forEach((t) => t.stop())
    return 'granted'
  } catch (e) {
    return (e as DOMException)?.name === 'NotAllowedError' ? 'denied' : 'unsupported'
  }
}
