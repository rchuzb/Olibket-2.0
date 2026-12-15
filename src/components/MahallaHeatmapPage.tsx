import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Navigation } from 'lucide-react';
import type { AppState } from '../shared/types';
import {
  computeStreetHeatmapMetrics,
  type HeatmapStatusColor,
} from '../shared/planner';
import { formatDateTime, formatKg } from '../lib/format';

interface MahallaHeatmapPageProps {
  state: AppState;
}

const COLOR_HEX: Record<HeatmapStatusColor, string> = {
  green: '#15803D',
  yellow: '#D97706',
  red: '#DC2626',
  purple: '#7E22CE',
  blue: '#2563EB',
};

const LEGEND_ITEMS: Array<{ color: HeatmapStatusColor; label: string; desc: string }> = [
  { color: 'green', label: 'Yashil — Xizmat yakunlangan', desc: 'Joriy yig‘im bajarilgan' },
  { color: 'yellow', label: 'Sariq — Chiqindi to‘planmoqda', desc: 'O‘rtacha to‘planish bosqichi' },
  { color: 'red', label: 'Qizil — Yig‘im zarur', desc: 'Faol so‘rovlar yoki yuqori yuklama' },
  { color: 'purple', label: 'Binafsha — Muddati o‘tgan', desc: 'Majburiy muddatdan kechikkan' },
  { color: 'blue', label: 'Ko‘k — Texnika tayinlangan', desc: 'Tasdiqlangan yoki ijrodagi reys' },
];

export function MahallaHeatmapPage({ state }: MahallaHeatmapPageProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const vectorLayerRef = useRef<L.LayerGroup | null>(null);

  const heatmap = useMemo(() => computeStreetHeatmapMetrics(state), [state]);
  const [selectedKind, setSelectedKind] = useState<'street' | 'mahalla'>('street');
  const [selectedId, setSelectedId] = useState<string>(
    heatmap.streets[0]?.streetId ?? ''
  );

  const selectedStreet = useMemo(
    () =>
      selectedKind === 'street'
        ? heatmap.streets.find((s) => s.streetId === selectedId) ?? heatmap.streets[0]
        : null,
    [heatmap.streets, selectedId, selectedKind]
  );

  const selectedMahalla = useMemo(
    () =>
      selectedKind === 'mahalla'
        ? heatmap.mahallas.find((m) => m.mahallaId === selectedId) ?? heatmap.mahallas[0]
        : null,
    [heatmap.mahallas, selectedId, selectedKind]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [41.322, 69.254],
      zoom: 12,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap hissa qo‘shuvchilari',
      maxZoom: 18,
    }).addTo(map);

    vectorLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      vectorLayerRef.current = null;
    };
  }, []);

  // Draw interactive mahalla zones & color-coded street polylines
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = vectorLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    // 1. Mahalla zone rings (clickable)
    for (const mh of heatmap.mahallas) {
      const hex = COLOR_HEX[mh.statusColor];
      const isSelected = selectedKind === 'mahalla' && selectedId === mh.mahallaId;
      boundsPoints.push([mh.centerLat, mh.centerLng]);

      const zone = L.circle([mh.centerLat, mh.centerLng], {
        radius: 1150,
        color: hex,
        weight: isSelected ? 3 : 1.5,
        fillColor: hex,
        fillOpacity: isSelected ? 0.2 : 0.08,
        dashArray: '6 4',
      }).addTo(layer);

      const zoneTooltip = document.createElement('span');
      zoneTooltip.textContent = `${mh.mahallaName} (${mh.statusLabelUz}) · ${formatKg(mh.estimatedWasteKg)}`;
      zone.bindTooltip(zoneTooltip, { sticky: true });
      zone.on('click', () => {
        setSelectedKind('mahalla');
        setSelectedId(mh.mahallaId);
      });
    }

    // 2. Street polylines & clickable midpoint markers
    for (const st of heatmap.streets) {
      if (st.coordinates.length < 2) continue;
      const hex = COLOR_HEX[st.statusColor];
      const isSelected = selectedKind === 'street' && selectedId === st.streetId;

      for (const pt of st.coordinates) boundsPoints.push(pt);

      const line = L.polyline(st.coordinates, {
        color: hex,
        weight: isSelected ? 9 : 6,
        opacity: 0.92,
      }).addTo(layer);

      const streetTooltip = document.createElement('span');
      streetTooltip.textContent = `${st.streetName} — ${st.statusLabelUz} (${formatKg(st.estimatedWasteKg)})`;
      line.bindTooltip(streetTooltip, { sticky: true });
      line.on('click', () => {
        setSelectedKind('street');
        setSelectedId(st.streetId);
      });

      const mid = st.coordinates[Math.floor(st.coordinates.length / 2)];
      const dot = L.circleMarker(mid, {
        radius: isSelected ? 9 : 7,
        color: '#FFFFFF',
        weight: 2.5,
        fillColor: hex,
        fillOpacity: 1,
      }).addTo(layer);
      dot.on('click', () => {
        setSelectedKind('street');
        setSelectedId(st.streetId);
      });
    }

    if (boundsPoints.length > 0 && !map.getContainer().dataset.fitted) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36] });
      map.getContainer().dataset.fitted = '1';
    }
  }, [heatmap, selectedId, selectedKind]);

  const handleFocusOnMap = (lat: number, lng: number) => {
    mapInstanceRef.current?.setView([lat, lng], 14, { animate: true });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            Leaflet + OpenStreetMap · Jonli operatsion holat xaritasi
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            Mahalla issiqlik xaritasi
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Istalgan ko‘cha yoki mahallani bosing — xonadonlar soni, taxminiy chiqindi hajmi, faol so‘rovlar, texnika va shikoyatlar ko‘rsatiladi.
          </p>
        </div>

        <div className="px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <strong>Koordinata manbasi:</strong> Sintetik DEMO joylashuvlar (Toshkent) · Haqiqiy GPS bort trekerlari ulanmagan
        </div>
      </div>

      {/* Explicit Status Legend (Color + Text Labels) */}
      <div className="bg-white border border-[#DCE7E0] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {LEGEND_ITEMS.map((item) => (
          <div key={item.color} className="flex items-start gap-2.5 text-xs">
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0 mt-0.5 border border-black/15"
              style={{ backgroundColor: COLOR_HEX[item.color] }}
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-[#0F1F17] leading-tight">{item.label}</p>
              <p className="text-[11px] text-[#526B5D]">{item.desc}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Map + Live Operational Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white border border-[#DCE7E0] rounded-xl overflow-hidden">
            <div
              ref={mapContainerRef}
              aria-label="Toshkent mahallalari issiqlik xaritasi"
              className="w-full h-[460px] z-0"
            />
          </div>

          {/* Clickable Street & Mahalla Strip for Keyboard/Mobile Accessibility */}
          <div className="bg-white border border-[#DCE7E0] rounded-xl p-4 space-y-3">
            <p className="text-xs font-semibold text-[#0F1F17]">
              Ko‘cha va mahallalarni tezkor tanlash
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {heatmap.streets.map((st) => {
                const active = selectedKind === 'street' && selectedId === st.streetId;
                return (
                  <button
                    key={st.streetId}
                    type="button"
                    onClick={() => {
                      setSelectedKind('street');
                      setSelectedId(st.streetId);
                      const pt = st.coordinates[0];
                      if (pt) handleFocusOnMap(pt[0], pt[1]);
                    }}
                    className={`flex items-center justify-between gap-2 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#ECFDF3] border-[#15803D]'
                        : 'bg-[#FAFCFB] border-[#E7F0EA] hover:border-[#C9DDD0]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: COLOR_HEX[st.statusColor] }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0F1F17] truncate">
                          {st.streetName}
                        </p>
                        <p className="text-[11px] text-[#526B5D] truncate">
                          {st.mahallaName} · {st.statusLabelUz}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#0F1F17] tabular-nums shrink-0">
                      {formatKg(st.estimatedWasteKg)}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2 pt-1 border-t border-[#E7F0EA]">
              {heatmap.mahallas.map((mh) => {
                const active = selectedKind === 'mahalla' && selectedId === mh.mahallaId;
                return (
                  <button
                    key={mh.mahallaId}
                    type="button"
                    onClick={() => {
                      setSelectedKind('mahalla');
                      setSelectedId(mh.mahallaId);
                      handleFocusOnMap(mh.centerLat, mh.centerLng);
                    }}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                      active
                        ? 'bg-[#ECFDF3] border-[#15803D] text-[#14532D]'
                        : 'bg-white border-[#DCE7E0] text-[#374B40] hover:bg-[#F7FAF8]'
                    }`}
                  >
                    <Navigation className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />
                    <span>{mh.mahallaName} ({mh.statusLabelUz})</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Operational Inspector Card */}
        <aside className="lg:col-span-4 bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-4 h-fit">
          <div className="flex items-center gap-2 text-xs font-medium text-[#15803D]">
            <MapPin className="w-4 h-4" aria-hidden="true" />
            <span>
              {selectedKind === 'street' ? 'Tanlangan ko‘cha ma’lumotlari' : 'Tanlangan mahalla ma’lumotlari'}
            </span>
          </div>

          {selectedStreet && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0F1F17]">
                  {selectedStreet.streetName}
                </h2>
                <p className="text-xs text-[#42584C]">
                  {selectedStreet.mahallaName} · {selectedStreet.district}
                </p>
                <div className="mt-2 flex items-center gap-2 text-xs font-semibold">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: COLOR_HEX[selectedStreet.statusColor] }}
                    aria-hidden="true"
                  />
                  <span>{selectedStreet.statusLabelUz}</span>
                </div>
                <p className="text-xs text-[#42584C] mt-1">{selectedStreet.statusReasonUz}</p>
              </div>

              <dl className="divide-y divide-[#E7F0EA] text-xs">
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Xonadonlar / Aholi soni</dt>
                  <dd className="font-mono font-semibold text-[#0F1F17] tabular-nums">
                    {selectedStreet.householdCount} uy · {selectedStreet.residentCount} kishi
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Taxminiy chiqindi hajmi</dt>
                  <dd className="font-mono font-semibold text-[#14532D] tabular-nums">
                    {formatKg(selectedStreet.estimatedWasteKg)}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Joriy aholi so‘rovlari</dt>
                  <dd className="font-mono font-semibold text-[#0F1F17] tabular-nums">
                    {selectedStreet.currentRequestsCount} ta ({selectedStreet.overdueCount} muddati o‘tgan)
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Oxirgi xizmat sanasi</dt>
                  <dd className="font-mono tabular-nums text-[#0F1F17]">
                    {formatDateTime(selectedStreet.lastServiceDate)}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Keyingi xizmat sanasi</dt>
                  <dd className="font-mono tabular-nums text-[#0F1F17]">
                    {formatDateTime(selectedStreet.nextServiceDate)}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Biriktirilgan texnika</dt>
                  <dd className="font-mono font-semibold text-[#0F1F17] text-right">
                    {selectedStreet.assignedVehiclePlate
                      ? `${selectedStreet.assignedVehiclePlate}${selectedStreet.assignedRouteCode ? ` (${selectedStreet.assignedRouteCode})` : ''}`
                      : 'Tayinlanmagan'}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Shikoyatlar</dt>
                  <dd className="font-mono font-semibold text-[#0F1F17] tabular-nums">
                    {selectedStreet.complaintsCount} ta ({selectedStreet.openComplaintsCount} ochiq)
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Koordinata manbasi</dt>
                  <dd className="font-medium text-amber-800">
                    {selectedStreet.coordinateSource === 'HAQIQIY_GPS'
                      ? 'Haqiqiy GPS'
                      : 'Sintetik DEMO'}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {selectedMahalla && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0F1F17]">
                  {selectedMahalla.mahallaName}
                </h2>
                <p className="text-xs text-[#42584C]">
                  {selectedMahalla.district} · {selectedMahalla.sanitationCompanyName}
                </p>
                <div className="mt-2 flex items-center gap-2 text-xs font-semibold">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: COLOR_HEX[selectedMahalla.statusColor] }}
                    aria-hidden="true"
                  />
                  <span>{selectedMahalla.statusLabelUz}</span>
                </div>
              </div>

              <dl className="divide-y divide-[#E7F0EA] text-xs">
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Xonadonlar / Aholi</dt>
                  <dd className="font-mono font-semibold text-[#0F1F17] tabular-nums">
                    {selectedMahalla.householdCount} uy · {selectedMahalla.residentCount} kishi
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Taxminiy chiqindi hajmi</dt>
                  <dd className="font-mono font-semibold text-[#14532D] tabular-nums">
                    {formatKg(selectedMahalla.estimatedWasteKg)}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Faol so‘rovlar / Kechikkan</dt>
                  <dd className="font-mono font-semibold text-[#0F1F17] tabular-nums">
                    {selectedMahalla.currentRequestsCount} / {selectedMahalla.overdueCount}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Oxirgi xizmat</dt>
                  <dd className="font-mono tabular-nums">{formatDateTime(selectedMahalla.lastServiceDate)}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Keyingi xizmat</dt>
                  <dd className="font-mono tabular-nums">{formatDateTime(selectedMahalla.nextServiceDate)}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Biriktirilgan texnika</dt>
                  <dd className="font-mono font-semibold text-right">{selectedMahalla.assignedVehicleLabel}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Shikoyatlar</dt>
                  <dd className="font-mono font-semibold tabular-nums">
                    {selectedMahalla.complaintsCount} ta ({selectedMahalla.openComplaintsCount} ochiq)
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-[#526B5D]">Koordinata manbasi</dt>
                  <dd className="font-medium text-amber-800">
                    {selectedMahalla.coordinateSource === 'HAQIQIY_GPS'
                      ? 'Haqiqiy GPS'
                      : 'Sintetik DEMO'}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
