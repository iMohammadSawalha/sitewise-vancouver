import { language } from './i18n.js'

export const formatRadius = (metres = 500) => {
  const ar = language() === 'ar'
  return metres >= 1000
    ? (metres / 1000).toLocaleString('en-CA') + (ar ? ' كم' : ' km')
    : metres + (ar ? ' م' : ' m')
}
