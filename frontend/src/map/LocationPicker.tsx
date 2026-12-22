import L from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import { useSignedIn } from '../lib/session'
import type { Zone } from '../lib/types'
import { Icon } from '../ui'
import { createMap, defaultStyle, disposeMap, districtAt, loadBasemap, type Basemap } from './basemap'
import { dropPin } from './pins'

export interface Pin { latitude: number; longitude: number; source: 'MAP_PIN' | 'DEVICE_GPS' }

/** Tap to drop a pin, drag to adjust, or use the phone's position. Reports the district the pin falls in. */
export default function LocationPicker({ pin, onChange, resolveInitial, removable = true }: {
  pin: Pin | null; onChange: (pin: Pin | null, zone: Zone | null) => void
  /** Report the district of a pin that was set before the map opened. Off for corrections, which keep the recorded one. */
  resolveInitial?: boolean
  removable?: boolean
}) {
  const { reference } = useSignedIn()
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const basemap = useRef<Basemap | null>(null)
  const marker = useRef<L.Marker | null>(null)
  const [message, setMessage] = useState('')
  const [ready, setReady] = useState(false)

  const place = (point: L.LatLng, source: Pin['source']) => {
    const name = basemap.current && districtAt(basemap.current, point)
    const zone = reference.zones.find((z) => z.active && z.name === name) ?? null
    setMessage(name ? `Pin is in ${name}.` : 'The pin is outside the Filinvest City outline. Check the position.')
    onChange({ latitude: +point.lat.toFixed(6), longitude: +point.lng.toFixed(6), source }, zone)
  }
  const placeRef = useRef(place)
  placeRef.current = place

  useEffect(() => {
    let live = true
    loadBasemap().then((data) => {
      if (!live || !box.current) return
      basemap.current = data
      const created = createMap(box.current, data, defaultStyle)
      map.current = created.map
      created.map.on('click', (e) => placeRef.current(e.latlng, 'MAP_PIN'))
      setReady(true)
    }).catch(() => setMessage('The map could not be loaded. Choose the district below instead.'))
    return () => {
      live = false
      disposeMap(map.current)
      map.current = null
      marker.current = null
    }
  }, [])

  const given = useRef(pin)
  useEffect(() => {
    if (ready && resolveInitial && given.current) placeRef.current(L.latLng(given.current.latitude, given.current.longitude), given.current.source)
  }, [ready, resolveInitial])

  useEffect(() => {
    if (!map.current) return
    if (!pin) {
      marker.current?.remove()
      marker.current = null
      return
    }
    const point = L.latLng(pin.latitude, pin.longitude)
    if (marker.current) marker.current.setLatLng(point)
    else {
      marker.current = L.marker(point, { draggable: true, icon: dropPin(), alt: 'Incident location', keyboard: false }).addTo(map.current)
      marker.current.on('dragend', () => placeRef.current(marker.current!.getLatLng(), 'MAP_PIN'))
      map.current.setView(point, Math.max(map.current.getZoom(), 17))
    }
  }, [pin, ready])

  const locate = () => {
    if (!navigator.geolocation) return setMessage('This device cannot share its position. Tap the map instead.')
    setMessage('Finding your position…')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = L.latLng(coords.latitude, coords.longitude)
        if (!basemap.current?.extent.contains(point)) return setMessage('You appear to be outside Filinvest City. Tap the map instead.')
        place(point, 'DEVICE_GPS')
        map.current?.setView(point, 18)
      },
      () => setMessage('Your position is unavailable. Tap the map instead.'),
      { enableHighAccuracy: true, timeout: 12_000 },
    )
  }

  return (
    <div>
      <div className="relative isolate overflow-hidden rounded-xl border border-slate-300">
        <div ref={box} className="h-64 w-full" aria-label="Map of Filinvest City. Tap to place the incident." />
        <div className="absolute right-2 top-2 z-[1000] flex flex-col gap-1">
          {[['fa-plus', 'Zoom in', () => map.current?.zoomIn()], ['fa-minus', 'Zoom out', () => map.current?.zoomOut()], ['fa-location-crosshairs', 'Use my position', locate]].map(([icon, label, action]) => (
            <button key={label as string} type="button" aria-label={label as string} title={label as string} onClick={action as () => void}
              className="grid size-10 place-items-center rounded-lg bg-[#202833] text-white shadow hover:bg-[#2d3846]"><Icon name={icon as string} /></button>
          ))}
        </div>
      </div>
      <div className="mt-1.5 flex items-start justify-between gap-3 text-xs text-slate-600">
        <span aria-live="polite">{message || 'Tap the map to mark where it happened, or skip and choose the district.'}</span>
        {pin && removable && <button type="button" className="shrink-0 font-semibold text-crimson hover:underline" onClick={() => { setMessage(''); onChange(null, null) }}>Remove pin</button>}
      </div>
    </div>
  )
}
