import StreetTiles from './StreetTiles';
import React, { useEffect, useMemo } from 'react';
import { MapContainer, Marker, Circle, CircleMarker, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DEFAULT_CENTER, getMarkerColor } from '../lib/constants';

const HAZARD_GLYPHS = {
  pothole: 'P',
  waterlogging: 'W',
  speedbreaker: 'S',
  blockage: 'B',
};

function createHazardIcon(hazard, isSelected) {
  const color = getMarkerColor(hazard);
  const glyph = HAZARD_GLYPHS[hazard.hazard_type] || 'H';
  const isHighOpen = hazard.status !== 'resolved' && hazard.severity_score >= 70;
  const resolvedClass = hazard.status === 'resolved' ? 'rp-marker-resolved' : '';
  const selectedRing = isSelected ? 'box-shadow: 0 0 0 4px rgba(56, 189, 248, 0.55), 0 6px 18px rgba(0,0,0,0.65); transform: scale(1.18);' : '';

  return L.divIcon({
    className: 'rp-custom-div-icon',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `
      <div class="rp-marker-wrap ${resolvedClass}">
        ${
          isHighOpen
            ? `<span class="rp-marker-pulse" style="background:${color};"></span>`
            : ''
        }
        <div class="rp-marker-dot" style="background:${color}; ${selectedRing}">
          ${glyph}
        </div>
      </div>
    `,
  });
}

function MapViewController({ center, zoom, focusHazard }) {
  const map = useMap();

  useEffect(() => {
    if (focusHazard) {
      map.flyTo([focusHazard.latitude, focusHazard.longitude], Math.max(map.getZoom(), 15), {
        duration: 0.65,
      });
    }
  }, [focusHazard?.id, map]);

  useEffect(() => {
    if (center && Array.isArray(center) && !focusHazard) {
      map.setView(center, zoom || 13, { animate: false });
    }
  }, [center]);

  return null;
}

const draftIcon = L.divIcon({
  className: '',
  iconSize: [32, 32], iconAnchor: [16, 32],
  html: '<div style="width:28px;height:28px;background:#0284c7;border:3px solid white;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 3px 10px #0009"></div>',
});

function MapTools({ onPin }) {
  const map = useMapEvents({ click({ latlng }) {
    const { lat, lng } = latlng.wrap();
    onPin([lat, lng]);
  } });
  useEffect(() => {
    const zoom = L.control.zoom({ position: 'bottomleft' }).addTo(map);
    return () => zoom.remove();
  }, [map]);
  return null;
}

export default function HazardMap({
  location, accuracy, pin, onPin,
  hazards = [],
  center = DEFAULT_CENTER,
  selectedHazard = null,
  onSelectHazard,
  viewMode = 'pins', // 'pins' | 'heatmap'
}) {
  // Memoize icons per hazard key to avoid unnecessary DOM re-creation
  const markers = useMemo(
    () =>
      hazards.map((h) => ({
        hazard: h,
        icon: createHazardIcon(h, selectedHazard?.id === h.id),
      })),
    [hazards, selectedHazard?.id]
  );

  return (
    <MapContainer
      center={center}
      zoom={13}
      scrollWheelZoom={true}
      zoomControl={false}
      doubleClickZoom={false}
      className="h-full w-full z-0"
    >
      <StreetTiles />
      <MapTools onPin={onPin} />
      {location && <>
        <Circle center={location} radius={accuracy} interactive={false} pathOptions={{color:'#38bdf8', weight:1, fillOpacity:0.12}} />
        <CircleMarker center={location} radius={8} interactive={false} pathOptions={{color:'white', weight:3, fillColor:'#0284ff', fillOpacity:1}} />
      </>}
      {pin && <Marker position={pin} icon={draftIcon} draggable zIndexOffset={1000}
        eventHandlers={{dragend(e) {
          const {lat, lng} = e.target.getLatLng().wrap();
          onPin([lat, lng]);
        }}} />}
      <MapViewController center={center} zoom={location ? 16 : 13} focusHazard={selectedHazard} />

      {viewMode === 'heatmap'
        ? hazards.map((h) => {
            const color = getMarkerColor(h);
            const weight = Math.max(0.35, (h.severity_score || 30) / 100);
            const outerRadius = 190 + (h.confirmations_count || 1) * 55 + weight * 140;
            const innerRadius = 65 + weight * 75;
            return (
              <React.Fragment key={h.id}>
                <Circle
                  center={[h.latitude, h.longitude]}
                  radius={outerRadius}
                  pathOptions={{
                    color: 'transparent',
                    fillColor: color,
                    fillOpacity: h.status === 'resolved' ? 0.08 : 0.16 + weight * 0.14,
                  }}
                  eventHandlers={{
                    click: () => onSelectHazard?.(h),
                  }}
                />
                <Circle
                  center={[h.latitude, h.longitude]}
                  radius={innerRadius}
                  pathOptions={{
                    color: color,
                    weight: 1.2,
                    fillColor: color,
                    fillOpacity: h.status === 'resolved' ? 0.18 : 0.42 + weight * 0.2,
                  }}
                  eventHandlers={{
                    click: () => onSelectHazard?.(h),
                  }}
                />
              </React.Fragment>
            );
          })
        : markers.map(({ hazard, icon }) => (
            <Marker
              key={hazard.id}
              position={[hazard.latitude, hazard.longitude]}
              icon={icon}
              eventHandlers={{
                click: () => onSelectHazard?.(hazard),
              }}
            />
          ))}
    </MapContainer>
  );
}
