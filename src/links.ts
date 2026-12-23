export const itemRoute = (mid: string, work = false) =>
  (work ? '/work/' : '/admin/') + 'item/' + encodeURIComponent(mid)
export function itemURL(mid: string, work = false) {
  const path = itemRoute(mid, work)
  return location.protocol === 'file:'
    ? location.href.split('#')[0] + '#' + path
    : new URL(path, location.href).href
}
export function openItem(mid: string, work = false) {
  const next = window.open('', '_blank')
  const url = itemURL(mid, work)
  if (next) {
    next.opener = null
    next.location.replace(url)
  } else location.assign(url)
}
