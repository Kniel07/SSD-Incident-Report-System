import L from 'leaflet'
import { MarkerClusterGroup } from 'leaflet.markercluster'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router'
import { api, errorText } from '../lib/api'
import { ago, dateTime, date, SEVERITIES, severityColor, severityLabel, statusLabel } from '../lib/format'
import { useSignedIn } from '../lib/session'
import type { Category, Marker, Severity } from '../lib/types'
import { useApi } from '../lib/useApi'
import { ErrorNote, Icon, SeverityBadge, useToast } from '../ui'
import { createMap, defaultStyle, disposeMap, districtColor, loadBasemap, type Basemap, type BasemapLayerInstance, type BasemapStyle } from './basemap'
import CasePreview from './CasePreview'
import { clusterIcon, clusterLabel, incidentIcon } from './pins'

interface Filters {
  hiddenCategories: number[]; severities: Severity[]; activeOnly: boolean; unverified: boolean; days: number; hideReviewed: boolean
}
const initialFilters: Filters = { hiddenCategories: [], severities: SEVERITIES, activeOnly: false, unverified: true, days: 90, hideReviewed: false }
const PERIODS: [number, string][] = [[1, '24 hours'], [7, '7 days'], [30, '30 days'], [90, '90 days'], [3650, 'All']]
type Tab = 'markers' | 'case' | 'districts' | 'guide'

/** Remembers a view preference on this device. Holds no incident data. */
function useStored<T extends object>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try { return { ...initial, ...JSON.parse(localStorage.getItem(key) ?? '{}') } } catch { return initial }
  })
  useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [key, value])
  return [value, setValue] as const
}

const matches = (m: Marker, f: Filters) =>
  (m.severity ? f.severities.includes(m.severity) : true) && (m.verified || f.unverified)
  && (!f.activeOnly || (!m.closed && (m.status === 'OPEN' || m.status === 'PENDING'))) && !(f.hideReviewed && m.reviewed)

export default function IncidentMap() {
  const { user, reference } = useSignedIn()
  const navigate = useNavigate()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [filters, setFilters] = useStored('ssd-map-filters', initialFilters)
  const [style, setStyle] = useStored<BasemapStyle & { heat: boolean; group: boolean; districts: boolean }>('ssd-map-style-2',
    { ...defaultStyle, heat: false, group: true, districts: true })
  const { data, error, reload, setData } = useApi<{ generalized: boolean; markers: Marker[] }>(`/api/map/incidents?days=${filters.days}`, 30_000)
  const [tab, setTab] = useState<Tab>(params.has('icn') ? 'case' : 'markers')
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth >= 768)
  const [layersOpen, setLayersOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [selectedKey, setSelectedKey] = useState<string | null>(params.get('icn'))
  const [basemap, setBasemap] = useState<Basemap | null>(null)
  const [loadError, setLoadError] = useState('')
  const [route, setRoute] = useState<L.LatLng[] | null>(null)

  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const ground = useRef<BasemapLayerInstance | null>(null)
  const pins = useRef(new Map<string, L.Marker>())
  const cluster = useRef<MarkerClusterGroup | null>(null)
  const popup = useRef<L.Popup | null>(null)
  const [popupBox] = useState(() => document.createElement('div'))
  const focusOnce = useRef(params.has('icn'))
  const routing = useRef(false)
  routing.current = route !== null

  const categories = useMemo(() => new Map(reference.categories.map((c) => [c.id, c])), [reference])
  const zones = useMemo(() => new Map(reference.zones.map((z) => [z.id, z])), [reference])
  const markers = useMemo(() => data?.markers ?? [], [data])
  const filtered = useMemo(() => markers.filter((m) => {
    if (!matches(m, filters)) return false
    const text = `${m.icn ?? ''} ${m.place ?? ''} ${zones.get(m.zoneId)?.name ?? ''} ${categories.get(m.categoryId)?.name ?? ''}`
    return text.toLowerCase().includes(search.trim().toLowerCase())
  }), [markers, filters, search, zones, categories])
  const shown = useMemo(() => filtered.filter((m) => !filters.hiddenCategories.includes(m.categoryId)), [filtered, filters.hiddenCategories])
  const selected = markers.find((m) => m.key === selectedKey) ?? null
  const generalized = data?.generalized ?? false
  const canOpen = user.caseAccess && !data?.generalized

  const select = useCallback((key: string | null) => {
    setSelectedKey(key)
    setParams(key?.startsWith('ICN') ? { icn: key } : {}, { replace: true })
    if (key?.startsWith('ICN')) setTab('case')
  }, [setParams])

  // Create the map once.
  useEffect(() => {
    let live = true
    loadBasemap().then((loaded) => {
      if (!live || !box.current) return
      const created = createMap(box.current, loaded, style)
      map.current = created.map
      ground.current = created.layer
      created.map.createPane('heat').classList.add('heat-pane')
      created.map.getPane('heat')!.style.zIndex = '350'
      created.map.on('click', (e) => {
        if (routing.current) setRoute((r) => [...(r ?? []), e.latlng])
      })
      setBasemap(loaded)
    }).catch((e) => live && setLoadError(errorText(e)))
    return () => {
      live = false
      disposeMap(map.current)
      map.current = null
      cluster.current = null
      pins.current.clear()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- later style changes go through restyle()
  }, [])

  useEffect(() => ground.current?.restyle(style), [style, basemap])

  // Clustering on or off means a different container.
  useEffect(() => {
    if (!map.current) return
    const group = new MarkerClusterGroup({
      maxClusterRadius: style.group ? 34 : 1, showCoverageOnHover: false, iconCreateFunction: clusterIcon, clusterLabel,
      spiderfyDistanceMultiplier: 1.7, zoomToBoundsOnClick: true, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    })
    // The plugin's types target Leaflet 2, where Layer is declared differently.
    const layer = group as unknown as L.Layer
    layer.addTo(map.current)
    cluster.current = group
    pins.current.clear()
    return () => void layer.remove()
  }, [basemap, style.group])

  useEffect(() => {
    const group = cluster.current
    if (!group) return
    const wanted = new Set(shown.map((m) => m.key))
    const gone: L.Marker[] = []
    pins.current.forEach((pin, key) => {
      if (!wanted.has(key)) { gone.push(pin); pins.current.delete(key) }
    })
    group.removeLayers(gone)
    const added: L.Marker[] = []
    for (const m of shown) {
      const category = categories.get(m.categoryId)
      if (!category) continue
      const icon = incidentIcon(m, category, m.key === selectedKey)
      const existing = pins.current.get(m.key)
      if (existing) {
        if ((existing.options.icon as L.DivIcon).options.html !== (icon as L.DivIcon).options.html) existing.setIcon(icon)
        const at = existing.getLatLng()
        if (at.lat !== m.latitude || at.lng !== m.longitude) { group.removeLayer(existing); existing.setLatLng([m.latitude, m.longitude]); added.push(existing) }
        continue
      }
      const name = `${category.name}, ${m.severity ? severityLabel[m.severity] : 'unverified'}, ${zones.get(m.zoneId)?.name ?? ''}`
      const pin = L.marker([m.latitude, m.longitude], { icon, alt: name, title: name, severity: m.severity } as L.MarkerOptions)
      pin.on('click', () => {
        if (routing.current) setRoute((r) => [...(r ?? []), pin.getLatLng()])
        else select(m.key)
      })
      pins.current.set(m.key, pin)
      added.push(pin)
    }
    group.addLayers(added)
  }, [shown, selectedKey, categories, zones, select, basemap, style.group])

  // Popup card above the selected pin.
  useEffect(() => {
    const m = map.current
    if (!m || !selected || !shown.includes(selected)) {
      popup.current?.remove()
      popup.current = null
      return
    }
    if (focusOnce.current) {
      focusOnce.current = false
      m.setView([selected.latitude, selected.longitude], 18)
    }
    const card = L.popup({ className: 'incident-popup', offset: [0, -42], closeButton: false, autoClose: false, closeOnClick: false, maxWidth: 270, minWidth: 270, autoPanPaddingTopLeft: [72, 20], autoPanPaddingBottomRight: [14, 40] })
      .setLatLng([selected.latitude, selected.longitude]).setContent(popupBox)
    popup.current = card.openOn(m)
    return () => void card.remove()
    // Re-open only when another pin is chosen or this one disappears, not on every poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, basemap, selected !== null && shown.includes(selected), popupBox])

  useEffect(() => {
    if (!map.current || !basemap || !style.districts) return
    const layer = L.layerGroup(basemap.districts.map((d) => {
      const zone = reference.zones.find((z) => z.name === d.name)
      const count = shown.filter((m) => m.zoneId === zone?.id).length
      return L.marker(d.centre, {
        interactive: false, keyboard: false, zIndexOffset: -2000,
        icon: L.divIcon({ className: 'pin-anchor', iconSize: [0, 0], html: `<div class="district-name${generalized ? ' below' : ''}">${d.name}${count && !generalized ? `<small>${count} incident${count === 1 ? '' : 's'}</small>` : ''}</div>` }),
      })
    })).addTo(map.current)
    return () => void layer.remove()
  }, [basemap, style.districts, shown, reference, generalized])

  useEffect(() => {
    if (!map.current || !style.heat) return
    const weight = { LOW: 0.16, MEDIUM: 0.24, HIGH: 0.34, CRITICAL: 0.45 }
    const layer = L.layerGroup(shown.map((m) => L.circle([m.latitude, m.longitude], {
      pane: 'heat', radius: 85, stroke: false, fillColor: '#E3341E', fillOpacity: m.severity ? weight[m.severity] : 0.16, interactive: false,
    }))).addTo(map.current)
    return () => void layer.remove()
  }, [shown, style.heat, basemap])

  useEffect(() => {
    if (!map.current || !route) return
    const layer = L.layerGroup([
      L.polyline(route, { color: '#17212f', weight: 7, opacity: 0.8, interactive: false }),
      L.polyline(route, { color: '#ffd76a', weight: 3.5, dashArray: '8 7', interactive: false }),
      ...route.map((p) => L.marker(p, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'route-point', iconSize: [13, 13] }) })),
    ]).addTo(map.current)
    return () => void layer.remove()
  }, [route])

  // Leaflet needs to know when the side panel changes the space available.
  useEffect(() => {
    const timer = setTimeout(() => map.current?.invalidateSize(), 220)
    return () => clearTimeout(timer)
  }, [panelOpen])

  const setReviewed = async (m: Marker, reviewed: boolean) => {
    const apply = (value: boolean) => setData((d) => d && { ...d, markers: d.markers.map((x) => (x.key === m.key ? { ...x, reviewed: value } : x)) })
    apply(reviewed)
    try {
      await (reviewed ? api.put(`/api/incidents/${m.icn}/reviewed`) : api.delete(`/api/incidents/${m.icn}/reviewed`))
    } catch (e) {
      apply(!reviewed)
      toast(errorText(e))
    }
  }
  const toggleCategory = (id: number) => setFilters((f) => ({
    ...f, hiddenCategories: f.hiddenCategories.includes(id) ? f.hiddenCategories.filter((c) => c !== id) : [...f.hiddenCategories, id],
  }))
  const flyTo = (m: Marker) => {
    select(m.key)
    map.current?.flyTo([m.latitude, m.longitude], 18, { duration: 0.8 })
    if (window.innerWidth < 768) setPanelOpen(false)
  }

  /** Phones: open the case sheet and keep the pin in the strip of map above it. */
  const openSheet = () => {
    const m = map.current
    setTab('case')
    setPanelOpen(true)
    if (m && selected) m.panBy(m.latLngToContainerPoint([selected.latitude, selected.longitude]).subtract([m.getSize().x / 2 + 20, m.getSize().y * 0.24]))
  }

  if (!reference.mapEnabled) return <div className="p-8"><ErrorNote>The incident map is switched off for this deployment.</ErrorNote></div>

  const tabs: [Tab, string, string][] = [['markers', 'fa-location-dot', 'Markers'], ...(canOpen ? [['case', 'fa-comment-dots', 'Case'] as [Tab, string, string]] : []),
    ['districts', 'fa-map', 'Districts'], ['guide', 'fa-book-open', 'Guide']]

  return (
    <div className={`relative isolate flex h-full overflow-hidden bg-[#1c232d] ${panelOpen ? 'sheet-open' : ''}`}>
      <aside className={`z-[1100] flex-col bg-[#1c232d] text-slate-200 shadow-2xl max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:h-[62%] max-md:rounded-t-2xl md:w-[372px] md:shrink-0 ${panelOpen ? 'flex' : 'hidden'}`} aria-label="Map panel">
        <div className="flex border-b border-white/10 px-2" role="tablist">
          {tabs.map(([id, icon, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={`flex flex-1 items-center justify-center gap-1.5 border-b-[3px] px-1 py-3.5 text-sm font-semibold ${tab === id ? 'border-teal-400 text-teal-300' : 'border-transparent text-slate-400 hover:text-white'}`}>
              <Icon name={icon} />{label}
            </button>
          ))}
          <button className="px-3 text-slate-300 md:hidden" aria-label="Close panel" onClick={() => setPanelOpen(false)}><Icon name="fa-chevron-down" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" role="tabpanel">
          {(error || loadError) && <div className="p-4"><ErrorNote>{error || loadError}</ErrorNote></div>}
          {tab === 'markers' && (
            <MarkersTab {...{ filters, setFilters, search, setSearch, filtered, shown, markers, categories: reference.categories, toggleCategory, canOpen, onPick: flyTo }}
              placeOf={(m) => m.place ?? zones.get(m.zoneId)?.name ?? ''} showUnverified={user.role === 'COMCEN' || user.role === 'SSD'} />
          )}
          {tab === 'case' && (selected?.icn
            ? <CasePreview key={selected.icn} icn={selected.icn} reviewed={selected.reviewed} onReviewed={(v) => setReviewed(selected, v)} onChanged={reload} />
            : <p className="px-6 py-14 text-center text-sm text-slate-400"><Icon name="fa-location-dot" className="mb-3 block text-3xl text-slate-600" />Select a pin to see its photos, notes and history.</p>)}
          {tab === 'districts' && basemap && (
            <ul className="p-3">
              {basemap.districts.map((d, i) => {
                const zone = reference.zones.find((z) => z.name === d.name)
                const inside = shown.filter((m) => m.zoneId === zone?.id)
                const active = inside.filter((m) => !m.closed && (m.status === 'OPEN' || m.status === 'PENDING')).length
                return (
                  <li key={d.name}>
                    <button onClick={() => map.current?.flyToBounds(L.latLngBounds(d.ring), { duration: 0.8 })} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-white/5">
                      {style.tint && <span className="size-4 shrink-0 rounded" style={{ background: districtColor(i) }} />}
                      <span className="min-w-0 flex-1"><b className="block font-semibold text-white">{d.name}</b><span className="text-xs text-slate-400">{active} open or pending</span></span>
                      <span className="text-lg font-bold tabular-nums text-white">{inside.length}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {tab === 'guide' && <Guide generalized={!!data?.generalized} />}
        </div>
      </aside>

      <div className="relative min-w-0 flex-1">
        <div ref={box} className="absolute inset-0 z-0" aria-label="Incident map of Filinvest City" />
        {!basemap && !loadError && <div className="absolute inset-0 grid place-items-center font-semibold text-navy">Loading the map…</div>}

        <div className="absolute left-3 top-3 z-[1000] flex flex-col gap-2">
          <ToolGroup>
            <Tool icon={panelOpen ? 'fa-chevron-left' : 'fa-chevron-right'} label={panelOpen ? 'Hide panel' : 'Show panel'} onClick={() => setPanelOpen(!panelOpen)} />
            <Tool icon="fa-layer-group" label="Map layers" active={layersOpen} onClick={() => setLayersOpen(!layersOpen)} />
            <Tool icon="fa-plus" label="Zoom in" onClick={() => map.current?.zoomIn()} />
            <Tool icon="fa-minus" label="Zoom out" onClick={() => map.current?.zoomOut()} />
            {canOpen && <Tool icon="fa-eye-slash" label={filters.hideReviewed ? 'Show reviewed incidents' : 'Hide reviewed incidents'} active={filters.hideReviewed} onClick={() => setFilters((f) => ({ ...f, hideReviewed: !f.hideReviewed }))} />}
            <Tool icon="fa-expand" label="Show the whole estate" onClick={() => basemap && map.current?.flyToBounds(basemap.estateBounds, { duration: 0.7 })} />
          </ToolGroup>
          <ToolGroup>
            {user.role === 'COMCEN' && <Tool icon="fa-map-pin" label="Report an incident at the map centre" onClick={() => {
              const c = map.current!.getCenter()
              navigate(`/report?lat=${c.lat.toFixed(6)}&lng=${c.lng.toFixed(6)}`)
            }} />}
            <Tool icon="fa-route" label={route ? 'Finish patrol route' : 'Measure a patrol route'} active={route !== null} onClick={() => { if (!route) select(null); setRoute(route ? null : []) }} />
            <Tool icon="fa-fire-flame-curved" label="Hotspots" active={style.heat} onClick={() => setStyle((s) => ({ ...s, heat: !s.heat }))} />
          </ToolGroup>
        </div>

        {layersOpen && (
          <div className="absolute left-[72px] top-3 z-[1000] w-60 rounded-xl bg-[#1c232d] p-2 text-sm text-slate-200 shadow-xl">
            {([['night', 'Night map'], ['tint', 'District colours'], ['districts', 'District names'], ['buildings', 'Buildings'], ['names', 'Streets and landmarks'], ['lots', 'Commercial lots'], ['group', 'Group overlapping pins']] as const).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 hover:bg-white/5">
                {label}<input type="checkbox" className="size-4 accent-teal-500" checked={style[key]} onChange={(e) => setStyle((s) => ({ ...s, [key]: e.target.checked }))} />
              </label>
            ))}
          </div>
        )}

        {route && <RouteBar route={route} onUndo={() => setRoute(route.slice(0, -1))} onClose={() => setRoute(null)} />}

        <div className="pointer-events-none absolute bottom-2 right-2 z-[900] flex flex-col items-end gap-1.5 text-xs">
          {data?.generalized && <span className="rounded-lg bg-[#1c232d]/90 px-3 py-1.5 font-semibold text-white"><Icon name="fa-user-shield" className="mr-1.5" />District-level view. Exact locations are restricted.</span>}
          <span className="hidden gap-3 rounded-lg bg-[#1c232d]/90 px-3 py-1.5 text-white sm:flex">
            {SEVERITIES.map((s) => <span key={s} className="flex items-center gap-1.5"><i className="size-2.5 rounded-full border border-white/70" style={{ background: severityColor[s] }} />{severityLabel[s]}</span>)}
          </span>
          <span className="pointer-events-auto rounded bg-white/75 px-1.5 text-[10px] text-slate-700">© <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>, Overture Maps</span>
        </div>
      </div>

      {selected && createPortal(
        <PinCard marker={selected} category={categories.get(selected.categoryId)!} zone={zones.get(selected.zoneId)?.name ?? ''} canReview={canOpen}
          onClose={() => select(null)} onHideAll={() => { toggleCategory(selected.categoryId); select(null) }} onReviewed={(v) => setReviewed(selected, v)}
          onOpen={canOpen ? openSheet : undefined} />, popupBox)}
    </div>
  )
}

const ToolGroup = ({ children }: { children: React.ReactNode }) => <div className="flex flex-col rounded-xl bg-[#1c232d]/95 p-1 shadow-lg">{children}</div>
function Tool({ icon, label, active, onClick }: { icon: string; label: string; active?: boolean; onClick: () => void }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={active} onClick={onClick}
      className={`grid size-11 place-items-center rounded-lg text-lg ${active ? 'bg-teal-500 text-[#0b1a26]' : 'text-slate-200 hover:bg-white/10'}`}><Icon name={icon} /></button>
  )
}

function PinCard({ marker: m, category, zone, canReview, onClose, onHideAll, onReviewed, onOpen }: {
  marker: Marker; category: Category; zone: string; canReview: boolean
  onClose: () => void; onHideAll: () => void; onReviewed: (v: boolean) => void; onOpen?: () => void
}) {
  return (
    <div>
      <div className="flex gap-3 p-3.5 pr-10">
        <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-[#131a23] text-xl" style={{ color: `color-mix(in oklab, ${category.color} 60%, white)` }}><Icon name={category.icon} /></span>
        <div className="min-w-0">
          <div className="text-[15px] font-bold leading-tight text-white">{category.name}</div>
          <button type="button" onClick={onHideAll} className="mt-1 text-slate-400 hover:text-white"><Icon name="fa-eye-slash" className="mr-1.5" />Hide all of these</button>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-2 top-2 grid size-8 place-items-center rounded text-slate-400 hover:text-white"><Icon name="fa-xmark" /></button>
      </div>
      <div className="space-y-1 border-t border-white/10 px-3.5 py-3">
        <div className="flex flex-wrap items-center gap-2"><SeverityBadge value={m.severity} dark /><span className="font-semibold text-slate-200">{m.closed ? 'Closed' : m.verified ? statusLabel[m.status] : 'Unverified report'}</span></div>
        <div className="text-slate-300">{m.place ?? zone}</div>
        <div className="text-slate-400">{m.icn ? `${dateTime(m.occurredAt)} (${ago(m.occurredAt)})` : date(m.occurredAt)}{!m.exact && m.icn && ', approximate spot'}</div>
      </div>
      {canReview && (
        <div className="flex gap-2 border-t border-white/10 p-3">
          <button type="button" onClick={() => onReviewed(!m.reviewed)} className={`flex-1 rounded-lg py-2.5 font-bold ${m.reviewed ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-[#0fd68f] text-[#06281c] hover:bg-[#35e3a5]'}`}>
            {m.reviewed ? <><Icon name="fa-rotate-left" className="mr-1.5" />Reviewed</> : 'Mark as reviewed'}
          </button>
          {onOpen && <button type="button" onClick={onOpen} className="rounded-lg bg-white/10 px-3 font-bold text-white hover:bg-white/20 md:hidden">Details</button>}
        </div>
      )}
    </div>
  )
}

function MarkersTab({ filters, setFilters, search, setSearch, filtered, shown, markers, categories, toggleCategory, canOpen, onPick, placeOf, showUnverified }: {
  filters: Filters; setFilters: React.Dispatch<React.SetStateAction<Filters>>; search: string; setSearch: (v: string) => void
  filtered: Marker[]; shown: Marker[]; markers: Marker[]; categories: Category[]; toggleCategory: (id: number) => void
  canOpen: boolean; onPick: (m: Marker) => void; placeOf: (m: Marker) => string; showUnverified: boolean
}) {
  const visible = categories.filter((c) => c.active || markers.some((m) => m.categoryId === c.id))
  const pool = markers.filter((m) => matches(m, { ...filters, hideReviewed: false }))
  const reviewed = pool.filter((m) => m.reviewed).length
  const chip = (on: boolean) => `rounded-lg px-2.5 py-1.5 text-xs font-semibold ${on ? 'bg-teal-500 text-[#0b1a26]' : 'bg-white/[.07] text-slate-300 hover:bg-white/15'}`
  return (
    <div className="space-y-5 p-4">
      <div className="relative">
        <Icon name="fa-magnifying-glass" className="absolute left-3 top-3 text-slate-500" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search markers" placeholder={canOpen ? 'Search place, category or ICN' : 'Search district or category'}
          className="w-full rounded-xl bg-[#11171f] py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500" />
      </div>
      {search.trim() && (
        <ul className="space-y-0.5">
          {shown.slice(0, 8).map((m) => (
            <li key={m.key}><button onClick={() => onPick(m)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5">
              <i className="size-2.5 shrink-0 rounded-full" style={{ background: m.severity ? severityColor[m.severity] : '#94a3b8' }} /><span className="truncate">{placeOf(m)}</span></button></li>
          ))}
          {shown.length === 0 && <li className="px-2 text-sm text-slate-400">No matching incidents.</li>}
        </ul>
      )}

      <div>
        <h3 className="mb-2 text-sm font-bold text-white">Period</h3>
        <div className="flex flex-wrap gap-1.5">{PERIODS.map(([days, label]) => <button key={days} aria-pressed={filters.days === days} onClick={() => setFilters((f) => ({ ...f, days }))} className={chip(filters.days === days)}>{label}</button>)}</div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Incidents <span className="font-medium text-slate-400">{shown.length} shown</span></h3>
          <span className="flex gap-1.5">
            <button className={chip(false)} onClick={() => setFilters((f) => ({ ...f, hiddenCategories: [] }))}>Show all</button>
            <button className={chip(false)} onClick={() => setFilters((f) => ({ ...f, hiddenCategories: categories.map((c) => c.id) }))}>Hide all</button>
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {visible.map((c) => {
            const on = !filters.hiddenCategories.includes(c.id)
            return (
              <button key={c.id} aria-pressed={on} onClick={() => toggleCategory(c.id)}
                className={`flex items-center gap-2.5 rounded-xl border p-2 text-left ${on ? 'border-teal-500/70 bg-[#26303d]' : 'border-transparent bg-[#161c25] opacity-60 hover:opacity-90'}`}>
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#11171f] text-base" style={{ color: `color-mix(in oklab, ${c.color} 60%, white)` }}><Icon name={c.icon} /></span>
                <span className="min-w-0 flex-1 text-xs font-semibold leading-tight text-slate-100">{c.name}</span>
                <span className="text-sm font-bold tabular-nums text-white">{filtered.filter((m) => m.categoryId === c.id).length}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-bold text-white">Severity</h3>
        <div className="flex flex-wrap gap-1.5">
          {SEVERITIES.map((s) => {
            const on = filters.severities.includes(s)
            return (
              <button key={s} aria-pressed={on} onClick={() => setFilters((f) => ({ ...f, severities: on ? f.severities.filter((x) => x !== s) : [...f.severities, s] }))}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${on ? 'bg-white/15 text-white' : 'bg-white/5 text-slate-500 line-through'}`}>
                <i className="size-2.5 rounded-full" style={{ background: severityColor[s] }} />{severityLabel[s]}
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-1 text-sm">
        <Check label="Only open and pending" checked={filters.activeOnly} onChange={(v) => setFilters((f) => ({ ...f, activeOnly: v }))} />
        {showUnverified && <Check label="Include unverified reports" checked={filters.unverified} onChange={(v) => setFilters((f) => ({ ...f, unverified: v }))} />}
      </div>

      {canOpen && pool.length > 0 && (
        <div>
          <div className="mb-1.5 flex justify-between text-sm"><span className="font-bold text-white">Reviewed by you</span><span className="tabular-nums text-slate-300">{reviewed} of {pool.length}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-[#11171f]"><div className="h-full bg-[#0fd68f] transition-[width]" style={{ width: `${(reviewed / pool.length) * 100}%` }} /></div>
        </div>
      )}
    </div>
  )
}

const Check = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex cursor-pointer items-center gap-2.5 py-1"><input type="checkbox" className="size-4 accent-teal-500" checked={checked} onChange={(e) => onChange(e.target.checked)} />{label}</label>
)

function RouteBar({ route, onUndo, onClose }: { route: L.LatLng[]; onUndo: () => void; onClose: () => void }) {
  const metres = route.slice(1).reduce((sum, p, i) => sum + p.distanceTo(route[i]), 0)
  return (
    <div className="absolute left-1/2 top-3 z-[1000] flex -translate-x-1/2 items-center gap-3 rounded-xl bg-[#1c232d] px-4 py-2.5 text-sm text-white shadow-xl" role="status">
      {route.length < 2 ? <span>Tap the map to add route points</span>
        : <span className="tabular-nums"><b>{metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(2)} km`}</b>, about {Math.max(1, Math.round(metres / 80))} min on foot</span>}
      <button disabled={!route.length} onClick={onUndo} className="font-semibold text-teal-300 disabled:text-slate-500">Undo</button>
      <button onClick={onClose} className="font-semibold text-teal-300">Done</button>
    </div>
  )
}

function Guide({ generalized }: { generalized: boolean }) {
  const rows: [string, string][] = [
    ['Ring colour', 'Severity assigned by ComCen: blue low, yellow medium, orange high, dark red critical.'],
    ['Dashed pin with ?', 'A report that ComCen has not verified yet.'],
    ['Pulsing pin', 'An open critical incident.'],
    ['Faded pin with a check', 'You marked it as reviewed. Only you see your marks.'],
    ['Number in a circle', 'Several incidents close together. Select it to zoom in or fan them out.'],
  ]
  return (
    <div className="space-y-4 p-5 text-sm leading-relaxed text-slate-300">
      <h3 className="text-base font-bold text-white">Reading the map</h3>
      <dl className="space-y-3">{(generalized ? [rows[0], rows[4]] : rows).map(([k, v]) => <div key={k}><dt className="font-semibold text-white">{k}</dt><dd>{v}</dd></div>)}</dl>
      <p className="border-t border-white/10 pt-4">District outlines are working approximations and await FAI-SSD confirmation. The map supports review and patrol planning. It does not replace radio or emergency calls.</p>
    </div>
  )
}
