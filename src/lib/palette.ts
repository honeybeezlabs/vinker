// The instructor's quick search: open from the search button or "/" on a keyboard.
import { reactive } from 'vue'
export const palette = reactive({ open: false })
export const openPalette = () => { palette.open = true }
