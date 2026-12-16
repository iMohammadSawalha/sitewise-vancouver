export const formatRadius = (metres = 500) =>
  metres >= 1000
    ? (metres / 1000).toLocaleString('en-CA') + ' km'
    : metres + ' m'
