import React, { useEffect, useMemo } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Tooltip,
  Circle,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import { APP_CONFIG, CATEGORY_MAP, SEVERITY_META, STATUS_META } from '@/lib/constants';
import { computeComplaintSla } from '@/lib/sla';
import { useLanguage } from '@/contexts/LanguageContext';
import { SafeImage } from '@/components/common/SafeImage';
import type { Complaint, IssueSeverity } from '@/types/database';
import { MapPin, Users, ArrowRight } from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';

interface InteractiveMapProps {
  complaints?: Complaint[];
  center?: [number, number];
  zoom?: number;
  height?: string;
  showHeatmap?: boolean;
  showClusters?: boolean;
  colorMode?: 'category' | 'severity';
  selectedId?: string | null;
  onSelectComplaint?: (complaint: Complaint) => void;
  pickerMode?: boolean;
  pickedLocation?: [number, number] | null;
  onPickLocation?: (lat: number, lng: number) => void;
  className?: string;
}

const MapController: React.FC<{ center: [number, number]; zoom: number }> = ({ center, zoom }) => {
  const map = useMap();
  useEffect(() => {
    map.flyTo(center, zoom, { duration: 0.65 });
  }, [center[0], center[1], zoom, map]);
  return null;
};

const LocationPickerEvents: React.FC<{
  enabled: boolean;
  onPick?: (lat: number, lng: number) => void;
}> = ({ enabled, onPick }) => {
  useMapEvents({
    click(e) {
      if (enabled && onPick) onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
};

function createPinIcon(
  color: string,
  severity: Complaint['severity'],
  isCritical: boolean,
  isSelected: boolean,
  symbol: string,
  isOverdue = false
) {
  const size = isSelected ? 40 : severity === 'critical' ? 34 : severity === 'high' ? 32 : 28;
  // Subtle shape variation so color is not the only visual cue (accessibility)
  const radius = severity === 'critical' ? '10px' : severity === 'high' ? '9999px' : '9999px';
  const ring = isSelected
    ? 'transform:scale(1.14);box-shadow:0 0 0 4px rgba(79,70,229,0.4),0 6px 16px rgba(15,23,42,0.32);'
    : isOverdue
      ? 'box-shadow:0 0 0 3px rgba(225,29,72,0.65),0 4px 12px rgba(15,23,42,0.28);'
      : '';
  return L.divIcon({
    className: 'custom-cp-pin',
    html: `<div class="cp-marker-pin ${isCritical ? 'cp-critical-pulse' : ''}" style="width:${size}px;height:${size}px;border-radius:${radius};background:${color};${ring}">
      <span style="color:#fff;font-size:${isSelected ? 14 : 12}px;font-weight:700;line-height:1;">${symbol}</span>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

function createClusterIcon(count: number) {
  const size = count >= 6 ? 44 : 38;
  return L.divIcon({
    className: 'custom-cp-cluster',
    html: `<div class="cp-cluster-pin" style="width:${size}px;height:${size}px;">${count}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

const CATEGORY_SYMBOL: Record<string, string> = {
  pothole: '!',
  garbage: 'G',
  streetlight: '✦',
  water_leakage: 'W',
  drainage: 'D',
  infrastructure: 'I',
  other: '•',
};

const pickedIcon = L.divIcon({
  className: 'picked-pin',
  html: `<div style="width:30px;height:30px;border-radius:9999px;background:#4F46E5;border:3px solid #fff;box-shadow:0 0 0 6px rgba(79,70,229,0.28),0 6px 14px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:14px;font-weight:700;">+</div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 15],
});

/** Shared clean legend communicating severity marker colors and shapes beyond color alone. */
export const SeverityMapLegend: React.FC<{
  showOverdueRing?: boolean;
  className?: string;
}> = ({ showOverdueRing = false, className }) => {
  const { t, severityLabel } = useLanguage();
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600 dark:text-slate-400',
        className
      )}
    >
      {(['critical', 'high', 'medium', 'low'] as IssueSeverity[]).map((sv) => (
        <span key={sv} className="inline-flex items-center gap-1.5">
          <span
            className={cn(
              'h-2.5 w-2.5 shrink-0',
              sv === 'critical' ? 'rounded-[3px] ring-2 ring-rose-900/30' : 'rounded-full'
            )}
            style={{ backgroundColor: SEVERITY_META[sv].color }}
            aria-hidden="true"
          />
          {severityLabel(sv)}
        </span>
      ))}
      {showOverdueRing && (
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-full bg-slate-300 ring-2 ring-rose-500/70 dark:bg-slate-600"
            aria-hidden="true"
          />
          {t('sla.overdueRingLegend')}
        </span>
      )}
    </div>
  );
};

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  complaints = [],
  center = [APP_CONFIG.defaultLat, APP_CONFIG.defaultLng],
  zoom = 12,
  height = '420px',
  showHeatmap = false,
  showClusters = false,
  colorMode = 'severity',
  selectedId,
  onSelectComplaint,
  pickerMode = false,
  pickedLocation,
  onPickLocation,
  className,
}) => {
  // Gracefully exclude records missing valid coordinates (never crash Leaflet or invent positions)
  const { validComplaints, missingCoordCount } = useMemo(() => {
    const valid: Complaint[] = [];
    let missing = 0;
    for (const c of complaints) {
      if (
        Number.isFinite(c.latitude) &&
        Number.isFinite(c.longitude) &&
        Math.abs(c.latitude) <= 90 &&
        Math.abs(c.longitude) <= 180 &&
        !(c.latitude === 0 && c.longitude === 0)
      ) {
        valid.push(c);
      } else {
        missing += 1;
      }
    }
    return { validComplaints: valid, missingCoordCount: missing };
  }, [complaints]);

  // Simple spatial grid clustering when showClusters is enabled
  const { singles, clusters } = useMemo(() => {
    if (!showClusters) return { singles: validComplaints, clusters: [] as { key: string; lat: number; lng: number; items: Complaint[] }[] };
    const buckets = new Map<string, Complaint[]>();
    validComplaints.forEach((c) => {
      const key = `${Math.round(c.latitude * 40)}_${Math.round(c.longitude * 40)}`;
      const arr = buckets.get(key) || [];
      arr.push(c);
      buckets.set(key, arr);
    });
    const s: Complaint[] = [];
    const cl: { key: string; lat: number; lng: number; items: Complaint[] }[] = [];
    buckets.forEach((items, key) => {
      if (items.length === 1) s.push(items[0]);
      else {
        cl.push({
          key,
          lat: items.reduce((a, b) => a + b.latitude, 0) / items.length,
          lng: items.reduce((a, b) => a + b.longitude, 0) / items.length,
          items,
        });
      }
    });
    return { singles: s, clusters: cl };
  }, [validComplaints, showClusters]);

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900',
        className
      )}
      style={{ height }}
    >
      <MapContainer
        center={center}
        zoom={zoom}
        scrollWheelZoom={true}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapController center={center} zoom={zoom} />
        <LocationPickerEvents enabled={pickerMode} onPick={onPickLocation} />

        {/* Heatmap density overlay */}
        {showHeatmap &&
          validComplaints
            .filter((c) => c.status !== 'resolved' && c.status !== 'withdrawn')
            .map((c) => {
              const color = SEVERITY_META[c.severity]?.color || '#4F46E5';
              const radius = 380 + c.priority_score * 5 + c.confirmation_count * 45;
              return (
                <React.Fragment key={`heat-${c.id}`}>
                  <Circle
                    center={[c.latitude, c.longitude]}
                    radius={radius}
                    pathOptions={{
                      fillColor: color,
                      fillOpacity: 0.14,
                      stroke: false,
                    }}
                  />
                  <Circle
                    center={[c.latitude, c.longitude]}
                    radius={radius * 0.45}
                    pathOptions={{
                      fillColor: color,
                      fillOpacity: 0.28,
                      stroke: false,
                    }}
                  />
                </React.Fragment>
              );
            })}

        {/* Clustered markers */}
        {clusters.map((cl) => (
          <Marker
            key={cl.key}
            position={[cl.lat, cl.lng]}
            icon={createClusterIcon(cl.items.length)}
          >
            <Popup>
              <div className="w-64 p-3">
                <p className="text-xs font-bold text-slate-900 dark:text-white mb-2">
                  {cl.items.length} issues in {cl.items[0].locality}
                </p>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {cl.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectComplaint?.(item)}
                      className="w-full text-left rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 hover:bg-indigo-50 transition-colors dark:border-slate-800 dark:bg-slate-800/80 dark:hover:bg-indigo-950/60 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {item.title}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5 flex items-center justify-between">
                        <span>{CATEGORY_MAP[item.category].shortLabel}</span>
                        <span>Score {item.priority_score}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Individual markers */}
        {singles.map((c) => {
          const color =
            colorMode === 'severity'
              ? SEVERITY_META[c.severity].color
              : CATEGORY_MAP[c.category].color;
          const isCrit =
            (c.severity === 'critical' || c.priority_level === 'critical') &&
            c.status !== 'resolved' &&
            c.status !== 'withdrawn';
          const sla = computeComplaintSla(c);

          return (
            <Marker
              key={c.id}
              position={[c.latitude, c.longitude]}
              icon={createPinIcon(
                color,
                c.severity,
                isCrit,
                selectedId === c.id,
                CATEGORY_SYMBOL[c.category] || '•',
                sla.isOverdue && c.status !== 'resolved'
              )}
              eventHandlers={{
                click: () => onSelectComplaint?.(c),
              }}
            >
              <Tooltip direction="top" offset={[0, -18]} opacity={0.96} className="cp-map-tooltip">
                <div className="min-w-[140px] max-w-[220px]">
                  <div className="font-mono text-[10px] font-bold text-indigo-300">{c.complaint_number}</div>
                  <div className="font-semibold text-white truncate">{c.title}</div>
                  <div className="text-[10px] text-slate-300">
                    {SEVERITY_META[c.severity].label} · {c.locality}
                  </div>
                </div>
              </Tooltip>
              <Popup>
                <div className="w-64 overflow-hidden">
                  <div className="relative h-28 bg-slate-200 dark:bg-slate-800">
                    <SafeImage
                      src={c.image_url}
                      alt={c.title}
                      className="h-full w-full object-cover"
                    />
                    <span
                      className="absolute top-2 left-2 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase text-white shadow"
                      style={{ backgroundColor: SEVERITY_META[c.severity].color }}
                    >
                      {SEVERITY_META[c.severity].label}
                    </span>
                    <span className="absolute top-2 right-2 rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                      {c.complaint_number}
                    </span>
                  </div>
                  <div className="p-3 space-y-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                      {c.title}
                    </p>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate">{c.locality}</span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {STATUS_META[c.status].label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-500 tabular-nums">
                        <Users className="w-3 h-3" /> {c.confirmation_count}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>{formatDate(c.created_at)}</span>
                      {onSelectComplaint && (
                        <button
                          type="button"
                          onClick={() => onSelectComplaint(c)}
                          className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
                        >
                          Details <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* Picked location marker */}
        {pickerMode && pickedLocation && (
          <Marker position={pickedLocation} icon={pickedIcon}>
            <Popup>
              <div className="p-2.5 text-xs font-medium">
                Selected pin: {pickedLocation[0].toFixed(4)}, {pickedLocation[1].toFixed(4)}
              </div>
            </Popup>
          </Marker>
        )}
      </MapContainer>

      {pickerMode && (
        <div className="pointer-events-none absolute top-2.5 left-12 right-2.5 z-[400] flex justify-center">
          <span className="rounded-full bg-slate-900/85 px-3 py-1 text-[11px] font-medium text-white shadow-lg backdrop-blur text-center leading-tight">
            Click map to adjust pin
          </span>
        </div>
      )}

      {!pickerMode && missingCoordCount > 0 && (
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-[400]">
          <span className="rounded-full bg-slate-900/85 px-2.5 py-1 text-[10px] font-medium text-slate-100 shadow backdrop-blur">
            {missingCoordCount} report{missingCoordCount === 1 ? '' : 's'} without GPS omitted
          </span>
        </div>
      )}
    </div>
  );
};
