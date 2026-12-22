import L from 'leaflet'
import { BASE } from '../lib/demo'

/** The self-drawn Filinvest City base map: vector data painted onto canvas tiles.
 * It is flat and pale like common street maps, so that only the incident pins carry strong colour. */

interface RawShape { p: number[]; n?: string }
interface RawBasemap {
  origin: [number, number]; extent: [number, number, number, number]
  estate: number[]
  districts: { name: string; centre: [number, number]; p: number[] }[]
  lots: RawShape[]; green: RawShape[]; water: RawShape[]
  roads: (RawShape & { c: RoadClass })[]
  buildings: (RawShape & { d: number; h: number })[]
}
type RoadClass = 'x' | 'a' | 'b' | 'c' | 's' | 'f' | 'r'
type Box = [number, number, number, number]
interface Shape { path: Path2D; box: Box; name?: string; points: number[] }
interface Building extends Shape { district: number; height: number }
interface Road extends Shape { kind: RoadClass; inside: boolean }
interface Label { text: string; x: number; y: number; angle: number; road: boolean; weight: number }

export interface Basemap {
  extent: L.LatLngBounds; estateBounds: L.LatLngBounds
  districts: { name: string; centre: L.LatLng; ring: L.LatLng[] }[]
  estate: Shape; areas: Shape[]; lots: Shape[]; green: Shape[]; water: Shape[]
  roads: Road[]; buildings: Building[]; labels: Label[]
  origin: L.LatLng; metresPerDegree: [number, number]
}

export interface BasemapStyle { night: boolean; buildings: boolean; tint: boolean; lots: boolean; names: boolean }
export const defaultStyle: BasemapStyle = { night: false, buildings: true, tint: false, lots: false, names: true }

/** One hue per district, in the order of the data file, for the optional district colours. */
const DISTRICT_COLORS = ['#3F9A86', '#8C7CC2', '#4B8FB8', '#86A843', '#4A9160', '#D9AC33', '#CB7C52']
const SCALE = 1e-6

let pending: Promise<Basemap> | null = null
export function loadBasemap() {
  pending ??= fetch(`${BASE}/basemap/filinvest-city.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('The base map could not be loaded.'))))
    .then(prepare)
    .catch((e) => { pending = null; throw e })
  return pending
}

function prepare(raw: RawBasemap): Basemap {
  const [west, south] = raw.origin
  // Local metres: fine for an area of three kilometres, and it lets line widths be given in metres.
  const metresPerDegree: [number, number] = [111_320 * Math.cos((14.418 * Math.PI) / 180), 110_640]
  const shape = (p: number[], closed: boolean, name?: string): Shape => {
    const path = new Path2D()
    const box: Box = [Infinity, Infinity, -Infinity, -Infinity]
    const points: number[] = []
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i] * SCALE * metresPerDegree[0]
      const y = -p[i + 1] * SCALE * metresPerDegree[1]
      points.push(x, y)
      if (i === 0) path.moveTo(x, y)
      else path.lineTo(x, y)
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y)
      box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y)
    }
    if (closed) path.closePath()
    return { path, box, name, points }
  }
  const ring = (p: number[]) => {
    const out: L.LatLng[] = []
    for (let i = 0; i < p.length; i += 2) out.push(L.latLng(south + p[i + 1] * SCALE, west + p[i] * SCALE))
    return out
  }
  const estateRing = ring(raw.estate)
  const estate = shape(raw.estate, true)
  const roads = raw.roads.map((r) => {
    const s = shape(r.p, false, r.n)
    const m = Math.floor(s.points.length / 4) * 2
    return { ...s, kind: r.c, inside: contains(estate.points, s.points[m], s.points[m + 1]) }
  })
  const buildings = raw.buildings
    .map((b) => ({ ...shape(b.p, true, b.n), district: b.d, height: b.h }))
    .sort((a, b) => a.box[3] - b.box[3]) // Paint back to front so that taller blocks overlap correctly.
  const map: Basemap = {
    extent: L.latLngBounds([raw.extent[1], raw.extent[0]], [raw.extent[3], raw.extent[2]]),
    estateBounds: L.latLngBounds(estateRing),
    districts: raw.districts.map((d) => ({ name: d.name, centre: L.latLng(d.centre[1], d.centre[0]), ring: ring(d.p) })),
    estate, areas: raw.districts.map((d) => shape(d.p, true, d.name)),
    lots: raw.lots.map((l) => shape(l.p, true, l.n)),
    green: raw.green.map((g) => shape(g.p, true, g.n)), water: raw.water.map((w) => shape(w.p, true, w.n)),
    roads, buildings, labels: [], origin: L.latLng(south, west), metresPerDegree,
  }
  map.labels = placeNames(map)
  return map
}

function contains(points: number[], x: number, y: number) {
  let inside = false
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [points[i], points[i + 1], points[j], points[j + 1]]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Which district a point falls in, or null outside the estate. */
export function districtAt(map: Basemap, point: L.LatLng) {
  const x = (point.lng - map.origin.lng) * map.metresPerDegree[0]
  const y = -(point.lat - map.origin.lat) * map.metresPerDegree[1]
  return map.areas.find((a) => contains(a.points, x, y))?.name ?? null
}

function placeNames(map: Basemap): Label[] {
  const labels: Label[] = []
  for (const s of [...map.buildings.filter((b) => b.district >= 0), ...map.green]) {
    const [x, y] = [(s.box[0] + s.box[2]) / 2, (s.box[1] + s.box[3]) / 2]
    if (s.name && contains(map.estate.points, x, y)) {
      labels.push({ text: s.name, x, y, angle: 0, road: false, weight: Math.sqrt((s.box[2] - s.box[0]) * (s.box[3] - s.box[1])) })
    }
  }
  const longest = new Map<string, { length: number; label: Label }>()
  for (const r of map.roads) {
    if (!r.name || !r.inside || !'abc'.includes(r.kind)) continue
    for (let i = 0; i + 3 < r.points.length; i += 2) {
      const [x1, y1, x2, y2] = r.points.slice(i, i + 4)
      const length = Math.hypot(x2 - x1, y2 - y1)
      if (length <= (longest.get(r.name)?.length ?? 0)) continue
      let angle = Math.atan2(y2 - y1, x2 - x1)
      if (Math.abs(angle) > Math.PI / 2) angle += angle > 0 ? -Math.PI : Math.PI
      longest.set(r.name, { length, label: { text: r.name, x: (x1 + x2) / 2, y: (y1 + y2) / 2, angle, road: true, weight: r.kind === 'c' ? 30 : 95 } })
    }
  }
  longest.forEach((v) => labels.push(v.label))
  return labels.sort((a, b) => b.weight - a.weight)
}

/** Greedy de-cluttering, once per zoom level: larger places win, and later labels may not overlap them. */
function visibleLabels(labels: Label[], pixelsPerMetre: number) {
  const measure = document.createElement('canvas').getContext('2d')!
  measure.font = LABEL_FONT
  const taken: Box[] = []
  // Zoomed right out, only the district names (drawn separately) are readable.
  if (pixelsPerMetre < 0.55) return []
  const minimum = pixelsPerMetre < 0.9 ? 70 : pixelsPerMetre < 1.8 ? 40 : pixelsPerMetre < 3.5 ? 22 : 0
  return labels.filter((l) => {
    if (l.weight < minimum) return false
    const half = measure.measureText(l.text).width / 2 + 6
    const w = Math.abs(Math.cos(l.angle)) * half + Math.abs(Math.sin(l.angle)) * 9
    const h = Math.abs(Math.sin(l.angle)) * half + 9
    const [x, y] = [l.x * pixelsPerMetre, l.y * pixelsPerMetre]
    const box: Box = [x - w, y - h, x + w, y + h]
    if (taken.some((t) => overlaps(t, box))) return false
    taken.push(box)
    return true
  })
}

const LABEL_FONT = "600 11px 'Plus Jakarta Sans Variable', system-ui, sans-serif"
const overlaps = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]

const DAY = {
  land: '#F5F5F3', estate: '#FCFCFB', building: '#E9EAED', buildingEdge: '#D3D6DB', green: '#D2EBD3', water: '#A6DAEB',
  casing: '#D5D9DE', road: '#FFFFFF', major: '#FCE9B0', majorCasing: '#E9CB76', path: '#C9CED4', rim: '#7C8591', text: '#4A5058', roadText: '#6A7079', halo: '#FFFFFF', lot: '#9F1239',
}
const NIGHT: typeof DAY = {
  land: '#1B2430', estate: '#212C3A', building: '#2D3949', buildingEdge: '#3B495B', green: '#203A33', water: '#15344B',
  casing: '#151C26', road: '#3D4A5C', major: '#6A6148', majorCasing: '#1A1D22', path: '#46546A', rim: '#8592A3', text: '#CDD6E1', roadText: '#A9B5C4', halo: '#161E29', lot: '#F4C95D',
}

const WIDTH: Record<RoadClass, number> = { x: 15, a: 10, b: 9, c: 6.5, s: 4.2, f: 1.6, r: 3 }

export const BasemapLayer = L.GridLayer.extend({
  initialize(this: BasemapLayerInstance, map: Basemap, style: BasemapStyle, options: L.GridLayerOptions) {
    L.Util.setOptions(this, options)
    this.data = map
    this.look = style
    this.names = new Map()
  },

  onAdd(this: BasemapLayerInstance, map: L.Map) {
    this.box = map.getContainer()
    this.box.classList.toggle('map-night', this.look.night)
    return L.GridLayer.prototype.onAdd.call(this, map)
  },

  restyle(this: BasemapLayerInstance, style: BasemapStyle) {
    this.look = style
    this.box?.classList.toggle('map-night', style.night)
    this.redraw()
  },

  /**
   * Leaflet 1.9 draws tiles at whole zoom levels only and stretches them in between, which shrinks the lettering.
   * This copy of GridLayer._setView differs in one point: it rounds to half levels, matching the map's zoomSnap.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- private Leaflet members
  _setView(this: any, centre: L.LatLng, zoom: number, noPrune?: boolean, noUpdate?: boolean) {
    const tileZoom = this._clampZoom(Math.round(zoom * 2) / 2)
    if (!noUpdate || (this.options.updateWhenZooming && tileZoom !== this._tileZoom)) {
      this._tileZoom = tileZoom
      this._updateLevels()
      this._resetGrid()
      this._update(centre)
      if (!noPrune) this._pruneTiles()
      this._noPrune = !!noPrune
    }
    this._setZoomTransforms(centre, zoom)
  },

  createTile(this: BasemapLayerInstance, coords: L.Coords) {
    const size = this.getTileSize().x
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const tile = document.createElement('canvas')
    tile.width = tile.height = size * ratio
    const ctx = tile.getContext('2d')!
    // A linear fit of the projection across the extent; the error stays under half a metre.
    const { extent } = this.data
    const crs = L.CRS.EPSG3857
    const sw = crs.latLngToPoint(extent.getSouthWest(), coords.z)
    const ne = crs.latLngToPoint(extent.getNorthEast(), coords.z)
    const width = (extent.getEast() - extent.getWest()) * this.data.metresPerDegree[0]
    const height = (extent.getNorth() - extent.getSouth()) * this.data.metresPerDegree[1]
    const [kx, ky] = [(ne.x - sw.x) / width, (sw.y - ne.y) / height]
    const [dx, dy] = [sw.x - coords.x * size, sw.y - coords.y * size]
    const pad = 40 / kx
    const view: Box = [-dx / kx - pad, -dy / ky - pad, (size - dx) / kx + pad, (size - dy) / ky + pad]

    let names = this.names.get(coords.z)
    if (!names) this.names.set(coords.z, (names = visibleLabels(this.data.labels, kx)))
    ctx.setTransform(kx * ratio, 0, 0, ky * ratio, dx * ratio, dy * ratio)
    paint(ctx, this.data, this.look, view, kx, names)
    return tile
  },
}) as unknown as new (map: Basemap, style: BasemapStyle, options?: L.GridLayerOptions) => BasemapLayerInstance

export interface BasemapLayerInstance extends L.GridLayer {
  box?: HTMLElement; data: Basemap; look: BasemapStyle; names: Map<number, Label[]>
  restyle(style: BasemapStyle): void
}

function paint(ctx: CanvasRenderingContext2D, map: Basemap, style: BasemapStyle, view: Box, k: number, names: Label[]) {
  const c = style.night ? NIGHT : DAY
  const px = 1 / k // one screen pixel, in metres
  const seen = <T extends Shape>(list: T[]) => list.filter((s) => overlaps(s.box, view))
  const fill = (shapes: Shape[], colour: string) => { ctx.fillStyle = colour; for (const s of shapes) ctx.fill(s.path) }
  ctx.lineJoin = ctx.lineCap = 'round'

  ctx.fillStyle = c.land
  ctx.fillRect(view[0], view[1], view[2] - view[0], view[3] - view[1])
  fill([map.estate], c.estate)
  if (style.tint) {
    ctx.save()
    ctx.clip(map.estate.path)
    ctx.globalAlpha = 0.16
    map.areas.forEach((a, i) => fill([a], DISTRICT_COLORS[i]))
    ctx.restore()
  }
  fill(seen(map.green), c.green)
  fill(seen(map.water), c.water)

  // Roads: every casing first, then every surface, so that junctions join cleanly.
  const order = 'rfscbax'
  const roads = seen(map.roads).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
  const main = (r: Road) => r.kind === 'x' || r.kind === 'a' || r.kind === 'b'
  for (const r of roads) {
    if (r.kind === 'f') continue
    ctx.strokeStyle = main(r) ? c.majorCasing : c.casing
    ctx.lineWidth = Math.max(WIDTH[r.kind], px) + 2 * px
    ctx.stroke(r.path)
  }
  for (const r of roads) {
    if (r.kind === 'f') {
      if (k < 0.9) continue
      ctx.setLineDash([3, 3.2])
    }
    ctx.strokeStyle = r.kind === 'f' ? c.path : main(r) ? c.major : c.road
    ctx.lineWidth = Math.max(WIDTH[r.kind], px)
    ctx.stroke(r.path)
    ctx.setLineDash([])
  }

  if (style.buildings) {
    const buildings = seen(map.buildings)
    fill(buildings, c.building)
    if (k > 0.5) {
      ctx.strokeStyle = c.buildingEdge
      ctx.lineWidth = px
      for (const b of buildings) ctx.stroke(b.path)
    }
  }

  if (style.lots) {
    ctx.strokeStyle = c.lot
    ctx.fillStyle = c.lot + '26'
    ctx.lineWidth = Math.max(1.2, 1.4 * px)
    ctx.setLineDash([5, 3])
    for (const l of seen(map.lots)) { ctx.fill(l.path); ctx.stroke(l.path) }
    ctx.setLineDash([])
  }

  // The data ends at the extent: fade out instead of stopping at a hard line.
  const [w, h] = [(map.extent.getEast() - map.extent.getWest()) * map.metresPerDegree[0], (map.extent.getNorth() - map.extent.getSouth()) * map.metresPerDegree[1]]
  for (const [x, y, dx, dy] of [[0, 0, 1, 0], [w, 0, -1, 0], [0, -h, 0, 1], [0, 0, 0, -1]]) {
    const fade = ctx.createLinearGradient(x + dx * 15, y + dy * 15, x + dx * 170, y + dy * 170)
    fade.addColorStop(0, c.land)
    fade.addColorStop(1, c.land + '00')
    ctx.fillStyle = fade
    ctx.fillRect(view[0], view[1], view[2] - view[0], view[3] - view[1])
  }

  ctx.strokeStyle = c.rim
  ctx.lineWidth = 1.6 * px
  ctx.setLineDash([7 * px, 5 * px])
  ctx.stroke(map.estate.path)
  ctx.setLineDash([])

  const write = (text: string, x: number, y: number, angle: number, colour: string) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(px, px)
    ctx.rotate(angle)
    ctx.font = LABEL_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.strokeStyle = c.halo
    ctx.lineWidth = 3.5
    ctx.strokeText(text, 0, 0)
    ctx.fillStyle = colour
    ctx.fillText(text, 0, 0)
    ctx.restore()
  }
  const reach = 110 * px
  const near = (x: number, y: number) => x > view[0] - reach && x < view[2] + reach && y > view[1] - reach && y < view[3] + reach
  if (style.names) for (const l of names) if (near(l.x, l.y)) write(l.text, l.x, l.y, l.angle, l.road ? c.roadText : c.text)
  if (style.lots && k > 1.6) {
    for (const l of map.lots) {
      const [x, y] = [(l.box[0] + l.box[2]) / 2, (l.box[1] + l.box[3]) / 2]
      if (near(x, y)) write(l.name!, x, y, 0, c.lot)
    }
  }
}

export const districtColor = (index: number) => DISTRICT_COLORS[index % DISTRICT_COLORS.length]

/** Standard setup shared by the incident map and the location picker. */
export function createMap(container: HTMLElement, basemap: Basemap, style: BasemapStyle, options: L.MapOptions = {}) {
  const map = L.map(container, {
    zoomControl: false, attributionControl: false, minZoom: 14, maxZoom: 20, zoomSnap: 0.5, wheelPxPerZoomLevel: 90,
    maxBounds: basemap.extent.pad(0.5), maxBoundsViscosity: 0.8, ...options,
  })
  const layer = new BasemapLayer(basemap, style, { maxZoom: 20, minZoom: 14, bounds: basemap.extent, keepBuffer: 3 })
  layer.addTo(map)
  map.fitBounds(basemap.estateBounds, { padding: [10, 10] })
  return { map, layer }
}

/** Leaflet finishes a zoom animation on a timer and fails if the map has gone by then, so cancel it first. */
export function disposeMap(map: L.Map | null) {
  if (!map) return
  map.stop()
  ;(map as unknown as { _animatingZoom: boolean })._animatingZoom = false
  map.remove()
}
