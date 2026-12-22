import L from 'leaflet'
import type { MarkerCluster } from 'leaflet.markercluster'
import { severityColor, severityLabel } from '../lib/format'
import type { Category, Marker, Severity } from '../lib/types'

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

export function incidentIcon(m: Marker, category: Category, selected: boolean) {
  const classes = ['pin', !m.verified && 'pin-unverified', m.reviewed && 'pin-reviewed', selected && 'pin-selected',
    m.severity === 'CRITICAL' && m.status === 'OPEN' && 'pin-pulse'].filter(Boolean).join(' ')
  const badge = m.reviewed ? '<b class="pin-badge"><i class="fa-solid fa-check"></i></b>' : !m.verified ? '<b class="pin-badge">?</b>' : ''
  return L.divIcon({
    className: 'pin-anchor', iconSize: [42, 50], iconAnchor: [21, 49], popupAnchor: [0, -46],
    html: `<div class="${classes}" style="--ring:${m.severity ? severityColor[m.severity] : '#94A3B8'};--glyph:${escape(category.color)}">
      <span class="pin-disc"><i class="fa-solid ${escape(category.icon)}"></i></span>${badge}</div>`,
  })
}

const RANK: Record<Severity, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 }

const worstOf = (cluster: MarkerCluster) => cluster.getAllChildMarkers()
  .map((m) => (m.options as { severity?: Severity | null }).severity)
  .reduce<Severity | null>((a, b) => (b && (!a || RANK[b] > RANK[a]) ? b : a), null)

/** Overlapping pins collapse into a count that takes the colour of the most severe incident inside. */
export function clusterIcon(cluster: MarkerCluster) {
  const worst = worstOf(cluster)
  return L.divIcon({
    className: 'pin-anchor', iconSize: [46, 46], iconAnchor: [23, 23],
    html: `<div class="pin-cluster" style="--ring:${worst ? severityColor[worst] : '#94A3B8'}">${cluster.getChildCount()}</div>`,
  })
}

export function clusterLabel(cluster: MarkerCluster) {
  const worst = worstOf(cluster)
  return `${cluster.getChildCount()} incidents${worst ? `, most severe ${severityLabel[worst]}` : ''}`
}

export const dropPin = () => L.divIcon({
  className: 'pin-anchor', iconSize: [42, 50], iconAnchor: [21, 49],
  html: '<div class="pin pin-selected" style="--ring:#0D9488;--glyph:#2DD4BF"><span class="pin-disc"><i class="fa-solid fa-location-crosshairs"></i></span></div>',
})
