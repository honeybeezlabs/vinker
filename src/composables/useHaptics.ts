// A tap you can feel on Android. iOS Safari ignores vibrate(); the motion carries it there.
const can = typeof navigator !== 'undefined' && 'vibrate' in navigator

export const haptics = {
  tap: () => can && navigator.vibrate(8),
  confirm: () => can && navigator.vibrate([10, 40, 18]),
  error: () => can && navigator.vibrate([30, 30, 30]),
}
