import React, { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Circle, useMap } from 'react-leaflet';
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
  }, [focusHazard, map]);

  useEffect(() => {
    if (center && Array.isArray(center) && !focusHazard) {
      map.setView(center, zoom || 13, { animate: false });
    }
  }, [center?.[0], center?.[1]]);

  return null;
}

export default function HazardMap({
  hazards = [],
  center = DEFAULT_CENTER,
  selectedHazard = null,
  onSelectHazard,
  viewMode = 'pins', // 'pins' | 'heatmap'
  tileStyle = 'dark', // 'dark' | 'osm'
}) {
  const tileUrl = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  const tileAttribution =
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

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
      zoomControl={true}
      className={`h-full w-full z-0 ${tileStyle === 'dark' ? 'rp-dark-tiles' : ''}`}
    >
      <TileLayer url={tileUrl} attribution={tileAttribution} maxZoom={19} />
      <MapViewController center={center} zoom={13} focusHazard={selectedHazard} />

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
