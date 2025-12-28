// ====================
// CONFIG
// ====================
const API_BASE = "http://127.0.0.1:8000";

// ====================
// MAP
// ====================
const map = L.map("map").setView([40.217, 28.985], 13);

// Nilüfer sınırları (harita buradan kaçmasın)
const NILUFER_BOUNDS = L.latLngBounds(
  [40.08, 28.72],  // SW
  [40.36, 29.20]   // NE
);

map.setMaxBounds(NILUFER_BOUNDS);
map.on("drag", () => map.panInsideBounds(NILUFER_BOUNDS, { animate: false }));

map.createPane("routesPane");
map.getPane("routesPane").style.zIndex = 650;

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap"
}).addTo(map);

// Leaflet bazen container ölçüsünü yanlış alır
setTimeout(() => map.invalidateSize(), 300);

// Rota layer (tek!)
let routeLayer = null;
let stopsLayer = null;
let heatLayer = null;

// ====================
// UI ELEMENTS
// ====================
const statusEl = document.getElementById("status");
const backendStateEl = document.getElementById("backendState");

const daySelect = document.getElementById("daySelect");
const neighborhoodSelect = document.getElementById("neighborhoodSelect");

// BUTON id'leri bazen karışıyor: btnNewRoute varsa onu kullan
const optimizeBtn = document.getElementById("btnNewRoute") || document.getElementById("optimizeBtn");

const vehicleListEl = document.getElementById("vehicleList");
const activeCountEl = document.getElementById("activeCount");

const distanceVal = document.getElementById("distanceVal");
const fuelVal = document.getElementById("fuelVal");
const stopsVal = document.getElementById("stopsVal");

// KPI
const kpiTonnage = document.getElementById("kpiTonnage");
const kpiFill = document.getElementById("kpiFill");
const kpiActive = document.getElementById("kpiActive");

function setStatus(msg) {
  if (statusEl) statusEl.textContent = msg;
}
function setBackendState(connected) {
  if (backendStateEl) backendStateEl.textContent = connected ? "Bağlı" : "Bağlı değil";
}

// KPI’ları araç verisinden hesapla (MVP)
function updateKpisFromVehicles(list) {
  const active = list.length;
  const totalLoad = list.reduce((sum, v) => sum + (Number(v.load_ton) || 0), 0);
  const avgLoad = active ? totalLoad / active : 0;

  if (kpiTonnage) kpiTonnage.textContent = `${totalLoad.toFixed(1)} ton`;
  if (kpiFill) kpiFill.textContent = `${avgLoad.toFixed(1)} ton`;
  if (kpiActive) kpiActive.textContent = `${active}`;
}

function clearRoute() {
  if (routeLayer) {
    map.removeLayer(routeLayer);
    routeLayer = null;
  }
  if (stopsLayer) {
    map.removeLayer(stopsLayer);
    stopsLayer = null;
  }
  if (heatLayer) {
    map.removeLayer(heatLayer);
    heatLayer = null;
  }
}

function drawRouteGeoJSON(routeGeojson) {
  clearRoute();

  // Renk Paleti (Farklı araçlar için)
  const colors = ["#1976d2", "#d32f2f", "#388e3c", "#fbc02d", "#8e24aa", "#e64a19"];

  routeLayer = L.geoJSON(routeGeojson, {
    pane: "routesPane",
    style: (feature) => {
      // Backend'den gelen renk veya id'ye göre biz atayalım
      if (feature.properties?.color) return { color: feature.properties.color, weight: 5, opacity: 0.8 };

      // ID'ye göre hash'le veya sırayla
      const vid = feature.properties?.vehicle_id || "0";
      const hash = String(vid).charCodeAt(0) + (String(vid).charCodeAt(1) || 0);
      const color = colors[hash % colors.length];
      return { color: color, weight: 5, opacity: 0.8 };
    },
    onEachFeature: (feature, layer) => {
      if (feature.properties) {
        const p = feature.properties;
        layer.bindPopup(`
            <div style="font-family: Inter, sans-serif; min-width: 180px; padding: 4px;">
              <div style="font-weight: 800; color: ${p.color}; border-bottom: 2px solid ${p.color}; margin-bottom: 8px; padding-bottom: 4px; font-size: 14px;">
                🚛 ${p.name || p.plate || ('Araç ' + p.vehicle_id)}
              </div>
              <div style="font-size: 13px; color: #334155; line-height: 1.6;">
                <div style="display: flex; justify-content: space-between;">
                  <span style="color: #64748b;">Plaka:</span> 
                  <span style="font-weight: 600;">${p.plate}</span>
                </div>
                <div style="display: flex; justify-content: space-between;">
                  <span style="color: #64748b;">Sürücü:</span> 
                  <span style="font-weight: 600;">${p.driver}</span>
                </div>
                <div style="margin: 8px 0; border-top: 1px solid #e2e8f0; padding-top: 8px;">
                  <div style="display: flex; justify-content: space-between;">
                    <span>📍 Durak:</span> <strong>${p.stops}</strong>
                  </div>
                  <div style="display: flex; justify-content: space-between;">
                    <span>📏 Mesafe:</span> <strong>${p.distance_km} km</strong>
                  </div>
                  <div style="display: flex; justify-content: space-between; color: #d97706;">
                    <span>🗑️ Konteyner:</span> <strong>${p.container_total || 0}</strong>
                  </div>
                </div>
                <div style="margin-top: 8px; background: #f8fafc; border: 1px solid #e2e8f0; padding: 6px; border-radius: 6px; text-align: center;">
                  <div style="font-size: 11px; color: #64748b; margin-bottom: 2px;">DOLULUK ORANI</div>
                  <div style="font-size: 16px; font-weight: 900; color: ${p.utilization > 80 ? '#dc2626' : '#16a34a'};">
                    %${p.utilization || 0}
                  </div>
                </div>
              </div>
            </div>
          `);
      }
    }
  }).addTo(map);

  routeLayer.bringToFront();

  const bounds = routeLayer.getBounds();
  if (bounds.isValid()) {
    const inside =
      NILUFER_BOUNDS.contains(bounds.getSouthWest()) &&
      NILUFER_BOUNDS.contains(bounds.getNorthEast());

    if (inside) {
      map.fitBounds(bounds, { padding: [30, 30] });
      map.panInsideBounds(NILUFER_BOUNDS, { animate: false });
    } else {
      map.fitBounds(bounds, { padding: [30, 30] });
    }
  }

  // Durak markerları: Rotadaki tüm noktaları (konteynerleri) göster
  const allPoints = [];
  L.geoJSON(routeGeojson).eachLayer((layer) => {
    if (layer instanceof L.Polyline) {
      const latlngs = layer.getLatLngs();
      latlngs.forEach(p => allPoints.push(p));
    }
  });

  stopsLayer = L.layerGroup().addTo(map);

  // Isı haritası verisi: [lat, lon, intensity]
  const heatPoints = allPoints.map(p => [p.lat, p.lng, 0.8]);

  // Her nokta için ÇÖP KONTEYNERİ ikonu (SVG)
  allPoints.forEach((latlng, idx) => {
    // Özel SVG İkon
    const svgIcon = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 576 512" style="width:100%; height:100%; fill:#1f2937; stroke:white; stroke-width:15px; overflow:visible;">
        <path d="M576 128c0-35.3-28.7-64-64-64l-96 0c0-35.3-28.7-64-64-64l-128 0c-35.3 0-64 28.7-64 64l-96 0c-35.3 0-64 28.7-64 64l0 352c0 17.7 14.3 32 32 32l64 0c17.7 0 32-14.3 32-32l0-320 0-38c0-14.4 11.6-26 26-26s26 11.6 26 26l0 38 0 320c0 17.7 14.3 32 32 32l64 0c17.7 0 32-14.3 32-32l0-320 0-38c0-14.4 11.6-26 26-26s26 11.6 26 26l0 38 0 320c0 17.7 14.3 32 32 32l64 0c17.7 0 32-14.3 32-32l0-320 0-38c0-14.4 11.6-26 26-26s26 11.6 26 26l0 38 0 320c0 17.7 14.3 32 32 32l64 0c17.7 0 32-14.3 32-32l0-352-96 0c0-17.7-14.3-32-32-32l-128 0c-17.7 0-32 14.3-32 32l-96 0 0 64 448 0 0-64z"/>
      </svg>
    `;

    const icon = L.divIcon({
      className: "containerIcon",
      html: `<div style="width: 20px; height: 20px; filter: drop-shadow(0 3px 4px rgba(0,0,0,0.4));">${svgIcon}</div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 10]
    });

    const marker = L.marker(latlng, { icon }).addTo(stopsLayer);
    marker.bindTooltip(`Konteyner #${idx + 1}`, { direction: "top", offset: [0, -10] });
  });

  // Isı Haritası (Heatmap) - Route bazlı kapatıldı, global açılacak
  /*
  if (L.heatLayer) {
    heatLayer = L.heatLayer(heatPoints, ...).addTo(map);
  }
  */
}

async function loadGlobalHeatmap() {
  try {
    const res = await fetch(`${API_BASE}/api/all-points?limit=5000`);
    const data = await safeReadResponse(res);
    const points = data.points || [];

    if (points.length === 0) return;

    // [lat, lon, intensity]
    // Backend artık 'weight' gönderiyor (Nüfus yoğunluğuna göre 0.2 - 1.0 arası)
    const heatPoints = points.map(p => [
      p.lat,
      p.lon,
      p.weight || 0.5 // Fallback
    ]);

    if (heatLayer) map.removeLayer(heatLayer);

    if (L.heatLayer) {
      heatLayer = L.heatLayer(heatPoints, {
        radius: 35,
        blur: 25,
        maxZoom: 14,
        gradient: {
          0.1: '#eff6ff',
          0.3: '#93c5fd',
          0.5: '#3b82f6',
          0.7: '#1d4ed8',
          1.0: '#1e3a8a'
        }
      }).addTo(map);
    }

    // setStatus("Isı haritası yüklendi.");
  } catch (e) {
    console.error("Heatmap load error:", e);
  }
}

function showFillView() {
  if (!views.fill) {
    views.fill = document.createElement("div");
    views.fill.className = "viewContainer";
    views.fill.style.padding = "20px";
    views.fill.style.overflowY = "auto";
    document.querySelector(".main").appendChild(views.fill);
  }
  views.fill.style.display = "block";
  fetch(`${API_BASE}/api/neighborhoods`)
    .then(res => res.json())
    .then(data => {
      const neighborhoods = data.neighborhoods || [];

      // Renkli Grid
      // Nüfuslarına göre hafif renk verelim
      const maxPop = Math.max(...neighborhoods.map(n => n.population), 1);

      views.fill.innerHTML = `
        <div style="background: white; border-radius: 14px; padding: 20px; box-shadow: 0 6px 18px rgba(15, 23, 42, .08);">
          <h2 style="margin: 0 0 20px 0; color: #0f172a; font-size: 20px;">📊 Mahalle Özeti</h2>
          <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px;">
             ${neighborhoods.map(n => {
        // Oran
        const ratio = n.population / maxPop;
        // Renk: Mavi tonları
        // const bg = `rgba(59, 130, 246, ${0.05 + ratio * 0.2})`; 
        // Border
        const border = ratio > 0.5 ? '#3b82f6' : '#e2e8f0';

        return `
               <div style="
                  border: 1px solid ${border}; 
                  background: linear-gradient(145deg, #ffffff 0%, #f8fafc 100%);
                  padding: 16px; 
                  border-radius: 12px;
                  position: relative;
                  overflow: hidden;
               ">
                 <!-- Progress bar bg -->
                 <div style="
                    position: absolute; bottom:0; left:0; height: 4px; background: #3b82f6;
                    width: ${Math.round(ratio * 100)}%;
                    transition: width 0.5s ease;
                 "></div>
                 
                 <div style="font-size: 15px; font-weight: 800; color: #1e293b; margin-bottom: 4px;">
                   ${n.name}
                 </div>
                 <div style="font-size: 13px; color: #64748b; display: flex; justify-content: space-between;">
                   <span>Nüfus:</span>
                   <span style="font-weight: 600; color: #0f172a;">${n.population.toLocaleString()}</span>
                 </div>
                 <div style="font-size: 13px; color: #64748b; display: flex; justify-content: space-between; margin-top: 4px;">
                   <span>Konteyner:</span>
                   <span style="font-weight: 600; color: #0f172a;">${n.count || n.container_total || 0}</span>
                 </div>
               </div>
               `;
      }).join('')}
          </div>
        </div>
      `;
    });
}

// ====================
// BACKEND CALLS
// ====================
async function safeReadResponse(res) {
  const ct = res.headers.get("content-type") || "";
  try {
    if (ct.includes("application/json")) return await res.json();
    const text = await res.text();
    return { detail: text };
  } catch (e) {
    return { detail: "Response parse edilemedi", raw: String(e) };
  }
}

async function pingHealth() {
  try {
    const res = await fetch(`${API_BASE}/api/health`, { cache: "no-store" });
    let data = null;
    try {
      data = await safeReadResponse(res);
    } catch (_) { }

    const connected =
      res.ok ||
      data?.ok === true ||
      data?.status === "ok" ||
      data?.status === "healthy" ||
      data?.health === "ok";

    setBackendState(Boolean(connected));
    return Boolean(connected);
  } catch (e) {
    setBackendState(false);
    return false;
  }
}


async function loadNeighborhoods() {
  const res = await fetch(`${API_BASE}/api/neighborhoods`);
  const data = await safeReadResponse(res);

  if (!neighborhoodSelect) return;
  if (!data) return;

  neighborhoodSelect.innerHTML = "";
  const optAll = document.createElement("option");
  optAll.value = "";
  optAll.textContent = "(Tümü)";
  neighborhoodSelect.appendChild(optAll);

  // Mahalle datası (populasyon vs)
  window.neighborhoodDataMap = {};

  (data.neighborhoods || []).forEach(n => {
    // Map'e kaydet
    const name = n.name || n;
    window.neighborhoodDataMap[name] = n;

    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    neighborhoodSelect.appendChild(opt);
  });
}

function updateRecommendation() {
  const name = neighborhoodSelect.value;
  const recEl = document.getElementById("recommendationInfo");
  if (!recEl) return;

  if (!name || name === "(Tümü)") {
    recEl.style.display = "none";
    return;
  }

  const data = window.neighborhoodDataMap[name];
  if (!data || !data.population) {
    recEl.style.display = "none";
    return;
  }

  const pop = data.population;
  // Kural: 2500 kişiye 1 araç
  const recCount = Math.ceil(pop / 2500);

  recEl.style.display = "inline-flex";
  recEl.innerHTML = `
    <div style="display: flex; align-items: center; gap: 8px; font-size: 13px; color: #334155; bg-white; padding: 4px 8px; border-radius: 6px;">
      <span>👥 Nüfus: <strong>${pop.toLocaleString()}</strong></span>
      <span>➡️</span>
      <span>Önerilen: <strong>${recCount} Araç</strong></span>
      <label style="display: flex; align-items: center; gap: 4px; margin-left: 8px; cursor: pointer; background: #e0f2fe; padding: 2px 6px; border-radius: 4px; border: 1px solid #bae6fd;">
        <input type="checkbox" id="chkUseRec" checked>
        <span style="color: #0369a1; font-weight: 600;">Filtrele</span>
      </label>
    </div>
  `;
}

// Dropdown change listener
if (neighborhoodSelect) {
  neighborhoodSelect.addEventListener("change", updateRecommendation);
}

let vehiclesCache = [];
let selectedVehicleId = null;

function highlightSelectedVehicleCard() {
  document.querySelectorAll(".svCard").forEach(card => {
    const id = card.dataset.vehicleId;
    card.classList.toggle("isSelected", selectedVehicleId && id === String(selectedVehicleId));
  });
}

function renderVehicleCards(list) {
  if (!vehicleListEl) return;

  vehicleListEl.innerHTML = "";
  if (activeCountEl) activeCountEl.textContent = String(list.length);

  for (const v of list) {
    const card = document.createElement("div");
    card.className = "svCard";
    card.dataset.vehicleId = String(v.id);

    card.innerHTML = `
      <div class="svCardTop">
        <div class="svName">${v.name || "Araç"}</div>
        <div class="svTag">ID: ${v.id}</div>
      </div>

      <div class="svMeta">
        <div><b>Plaka:</b> ${v.plate || "-"}</div>
        <div><b>Sürücü:</b> ${v.driver || "-"}</div>
        <div><b>Tip:</b> ${v.type_name || v.truck_type || "-"}</div>
        <div><b>Kapasite:</b> ${v.capacity_ton ?? "-"} ton</div>
        <div><b>Doluluk:</b> ${(Number(v.load_ton) || 0).toFixed(1)} ton</div>
      </div>

      <div class="svBtnRow">
        <button class="svBtn primary" data-action="route" data-id="${v.id}">Rota Çiz</button>
      </div>
    `;

    // karta tıklayınca sadece seç (rota çizme yok)
    card.addEventListener("click", (e) => {
      if (e.target && e.target.tagName === "BUTTON") return;
      selectedVehicleId = String(v.id);
      highlightSelectedVehicleCard();
      setStatus(`Seçili araç: ${v.name || "Araç"} (ID: ${v.id})`);
    });

    vehicleListEl.appendChild(card);
  }

  // buton -> optimize (tek yer)
  vehicleListEl.querySelectorAll("button[data-action='route']").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const vehicleId = btn.dataset.id;

      selectedVehicleId = String(vehicleId);
      highlightSelectedVehicleCard();

      await optimizeForVehicle(vehicleId);
    });
  });

  highlightSelectedVehicleCard();

  // KPI'ları güncelle
  updateKpisFromVehicles(list);
}

async function loadVehicles() {
  const res = await fetch(`${API_BASE}/api/vehicles`);
  const data = await safeReadResponse(res);

  vehiclesCache = data.vehicles || [];

  renderVehicleCards(vehiclesCache);
  updateKpisFromVehicles(vehiclesCache);

  // ilk aracı otomatik seç (UX)
  if (!selectedVehicleId && vehiclesCache.length) {
    selectedVehicleId = String(vehiclesCache[0].id);
    highlightSelectedVehicleCard();
  }
}

async function optimizeForVehicle(vehicleId) {
  const day = (daySelect?.value || "Pazartesi").trim();
  const neighborhood = (neighborhoodSelect?.value || "").trim();

  // Öneri varsa al
  let maxVehicles = null;
  const chkRec = document.getElementById("chkUseRec");
  if (chkRec && chkRec.checked && neighborhood && window.neighborhoodDataMap?.[neighborhood]) {
    const pop = window.neighborhoodDataMap[neighborhood].population || 0;
    if (pop > 0) {
      maxVehicles = Math.ceil(pop / 2500);
    }
  }

  // URL'yi düzgün kur
  const params = new URLSearchParams();
  params.set("day", day);
  params.set("vehicle_id", String(vehicleId));

  if (maxVehicles) {
    params.set("max_vehicles", maxVehicles);
  }

  // Mahalle: seçilmemişse ilk mahalleyi kullan
  let neighborhoodToSend = neighborhood;
  if (!neighborhoodToSend && neighborhoodSelect?.options?.length > 1) {
    neighborhoodToSend = neighborhoodSelect.options[1].value; // 0 is "(Tümü)"
  }
  if (neighborhoodToSend) {
    params.set("neighborhood", neighborhoodToSend);
  }

  params.set("limit", "200");

  const url = `${API_BASE}/api/optimize?${params.toString()}`;

  const res = await fetch(url);
  const data = await safeReadResponse(res);

  if (!res.ok) {
    console.error("Optimize hata URL:", url);
    console.error("Optimize hata response:", data);
    setStatus("Hata: " + (data.detail || "Bilinmeyen hata"));
    return;
  }

  // backend: /api/optimize -> GeoJSON (Multi-Route) + stats
  const geo = data.route_geojson || data.geojson || data.route || data;
  drawRouteGeoJSON(geo);

  if (distanceVal) distanceVal.textContent = data.stats?.distance_km ?? "-";
  if (fuelVal) fuelVal.textContent = data.stats?.fuel_l ?? "-";
  if (stopsVal) {
    const stops = data.stats?.stops ?? "-";
    const vCount = data.stats?.vehicle_count ?? 1;
    stopsVal.textContent = `${stops} (Araç: ${vCount})`;
  }

  // AI Panel Güncelle
  updateRecPanel(data);

  setStatus(`Filo Rotası Çizildi (${data.stats?.vehicle_count || 1} araç)`);
}

function updateRecPanel(data) {
  const panel = document.getElementById("aiSuggestionPanel");
  const content = document.getElementById("aiContent");
  if (!panel || !content) return;

  panel.style.display = "block";
  content.innerHTML = "";

  const stats = data.stats || {};
  const vehicleCount = stats.vehicle_count || 1;
  const distance = stats.distance_km || 0;

  // Basit Karar Destek Mantığı
  const suggestions = [];

  // Analiz 1: Verimlilik
  if (stats.stops > 80 * vehicleCount) {
    suggestions.push({
      type: "warning",
      icon: "⚠️",
      text: "Rota araç başına çok yoğun. Ek araç gerekebilir."
    });
  } else if (stats.stops < 20 * vehicleCount) {
    suggestions.push({
      type: "success",
      icon: "✅",
      text: "Araç kapasiteleri verimli kullanılıyor."
    });
  }

  // Analiz 1.5: En verimli aracı bul
  const features = (data.route_geojson && data.route_geojson.features) || [];
  let bestVehicle = null;
  let maxUtil = -1;

  features.forEach(f => {
    const p = f.properties || {};
    const u = Number(p.utilization) || 0;
    if (u > maxUtil) {
      maxUtil = u;
      bestVehicle = p;
    }
  });

  if (bestVehicle && maxUtil > 0) {
    // Toplam yükü tahmin edelim (Kapasite * Doluluk)
    // bestVehicle bir geojson properties objesi, kapasite bilgisi olmayabilir.
    // Ancak vehicle_id'den cache'e bakabiliriz.
    const vId = bestVehicle.vehicle_id;
    const vInfo = vehiclesCache.find(v => v.id === vId);

    if (vInfo) {
      const load = vInfo.capacity_ton * (maxUtil / 100.0);

      // Cache'deki diğer araçlara bak:
      // Bu yükü taşıyabilecek (örn: %90 kapasiteyle) ama şu ankinden daha küçük/uygun bir araç var mı?
      // Ya da şu anki araç çok büyükse (%100 ama tonajı 20 ton, yük 5 ton gibi - gerçi utilization %25 olurdu)

      // Basit mantık: Eğer maxUtil < 50 ise, daha küçük araç öner.
      if (maxUtil < 50) {
        const betterOption = vehiclesCache.find(v => v.capacity_ton < vInfo.capacity_ton && v.capacity_ton >= load * 1.1);
        if (betterOption) {
          suggestions.push({
            type: "info",
            icon: "💡",
            text: `Bu işi <b>${betterOption.plate}</b> (Kapasite: ${betterOption.capacity_ton}t) yapsa daha verimli olur.`
          });
        } else {
          suggestions.push({
            type: "info",
            icon: "📉",
            text: `Bu yük (${load.toFixed(1)}t) için daha küçük bir araç filoda bulunamadı.`
          });
        }
      } else {
        // Zaten verimli kullanılıyor
        suggestions.push({
          type: "success",
          icon: "✨",
          text: `<b>${vInfo.plate}</b> bu rota için gayet uygun görünüyor (%${maxUtil} doluluk).`
        });
      }
    } else {
      // Cache'de bulamadık, eski mesaja dön
      suggestions.push({
        type: "success",
        icon: "🏆",
        text: `Günün Yıldızı: <b>${bestVehicle.plate}</b> (%${maxUtil} doluluk)`
      });
    }

  } else if (features.length > 0) {
    suggestions.push({
      type: "info",
      icon: "💡",
      text: "Yükü artırmak için daha küçük araçlar tercih edilebilir."
    });
  }

  // Analiz 2: Yakıt / Mesafe
  if (distance > 100 * vehicleCount) {
    suggestions.push({
      type: "warning",
      icon: "⛽",
      text: "Toplam mesafe yüksek. Rota optimizasyonunu kontrol edin."
    });
  }

  // Analiz 3: Genel
  if (suggestions.length === 0) {
    suggestions.push({
      type: "success",
      icon: "✅",
      text: "Rota planı şu an başarıyla optimize edildi."
    });
  }

  // Render
  suggestions.forEach(s => {
    const div = document.createElement("div");
    div.className = "aiItem";
    div.innerHTML = `
      <div style="font-size: 16px;">${s.icon}</div>
      <div>${s.text}</div>
    `;
    content.appendChild(div);
  });
}

async function optimizeSelectedOrFirst() {
  const id = selectedVehicleId || vehiclesCache[0]?.id;
  await optimizeForVehicle(id);
}

// ====================
// ROADS & ESTIMATED BINS
// ====================
let estimatedBinsLayer = null;

async function loadRoadsAndGenerateBins() {
  try {
    const res = await fetch("data/roads.geojson");
    if (!res.ok) return; // Dosya yoksa veya hata varsa sessizce geç

    const data = await res.json();
    const features = data.features || [];

    // Layer oluştur
    if (estimatedBinsLayer) map.removeLayer(estimatedBinsLayer);
    estimatedBinsLayer = L.layerGroup().addTo(map);

    let binCount = 0;

    // Yarı yarıya (hatta daha fazla) azaltmak için
    // Her 20 yoldan 1 tanesine kutu koyalım ki harita kasmasın
    const STEP = 20;

    features.forEach((f, idx) => {
      // Optimizasyon: Sadece belirli aralıklarla ekle
      if (idx % STEP !== 0) return;

      const geom = f.geometry;
      if (!geom || geom.type !== "LineString") return;

      const coords = geom.coordinates || [];
      // Her yolun ortasına bir kutu koyalım (Basit simülasyon)
      if (coords.length > 0) {
        const midIdx = Math.floor(coords.length / 2);
        const pt = coords[midIdx]; // [lon, lat]
        const lat = pt[1];
        const lon = pt[0];

        // Simüle edilmiş bin ikonu (Gri/Ghost)
        const svgIcon = `
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512" style="width:100%; height:100%; fill:#94a3b8; stroke:white; stroke-width:10px; opacity:0.7;">
            <path d="M135.2 17.7C140.6 6.8 151.7 0 163.8 0L284.2 0c12.1 0 23.2 6.8 28.6 17.7L320 32l96 0c17.7 0 32 14.3 32 32s-14.3 32-32 32L32 96C14.3 96 0 81.7 0 64S14.3 32 32 32l96 0 7.2-14.3zM32 128l384 0 0 320c0 35.3-28.7 64-64 64L96 512c-35.3 0-64-28.7-64-64l0-320z"/>
          </svg>
        `;

        const icon = L.divIcon({
          className: "estBinIcon",
          html: `<div style="width: 16px; height: 16px;">${svgIcon}</div>`,
          iconSize: [16, 16],
          iconAnchor: [8, 8]
        });

        // Neighborhood info al
        const props = f.properties || {};
        const neighName = (props["İdari Mahalle Adı"] || "").toUpperCase().trim();

        // Marker ekle
        const mk = L.marker([lat, lon], { icon });
        mk.neighborhood = neighName; // Store for filtering
        mk.addTo(estimatedBinsLayer);

        binCount++;
      }
    });

    console.log(`[INFO] ${binCount} tahmini çöp kutusu yerleştirildi.`);

  } catch (e) {
    console.error("Roads loading error:", e);
  }
}

// Bins Filtering Logic
function filterBinsByNeighborhood(selectedNeigh) {
  if (!estimatedBinsLayer) return;

  const target = selectedNeigh ? selectedNeigh.toUpperCase().trim() : "";

  estimatedBinsLayer.eachLayer(layer => {
    // If no selection, show all (or maybe hide all to be clean? Let's show all for now or match user request)
    // "mahalleye göre filtreleme yaparken o mahallenin gri konteynırlarını kullanacaksın"
    // Bu yüzden seçili değilse hepsini göster, seçiliyse sadece onunkileri göster.

    if (!target) {
      // Show all
      if (!map.hasLayer(layer)) estimatedBinsLayer.addLayer(layer);
      layer.setOpacity(1);
    } else {
      const ln = layer.neighborhood || "";
      if (ln === target) {
        if (!map.hasLayer(layer)) estimatedBinsLayer.addLayer(layer);
        layer.setOpacity(1);
      } else {
        // Hide
        layer.setOpacity(0); // or removeLayer
        // Opacity 0 is easier to toggle back without re-adding, but for performance remove might be better.
        // Let's use opacity for simplicity or remove from map.
        // Actually removing from the Group is better for performance if many points.
        // But Group.removeLayer removes it entirely. 
        // Better: just check neighborhood.
        // Let's rely on basic CSS or Leaflet method.
        // Using setOpacity(0) for simple hiding.
      }
    }
  });
}

// Hook into selection change
// In main code, we have: neighborhoodSelect.addEventListener("change", ...)
// We need to call filterBinsByNeighborhood there.


// ====================
// INIT
// ====================
window.addEventListener("DOMContentLoaded", async () => {
  setStatus("Backend kontrol ediliyor...");

  const ok = await pingHealth();
  if (!ok) {
    setStatus("Backend'e bağlanılamadı gibi görünüyor ama yine de veriler deneniyor...");
  }

  try {
    await loadNeighborhoods();
    await loadVehicles();
    setStatus("Hazır.");

    // Tahmini çöp kutularını yükle (Roads verisinden)
    loadRoadsAndGenerateBins();

  } catch (e) {
    console.error(e);
    setStatus("Hata: " + e.message);
  }

  if (optimizeBtn) {
    optimizeBtn.addEventListener("click", optimizeSelectedOrFirst);
  }

  const clrBtn = document.getElementById("btnClearRoute");
  if (clrBtn) {
    clrBtn.addEventListener("click", () => {
      clearRoute();
      setStatus("Rota temizlendi.");
      document.getElementById("aiSuggestionPanel").style.display = "none";

      if (distanceVal) distanceVal.textContent = "-";
      if (fuelVal) fuelVal.textContent = "-";
      if (stopsVal) stopsVal.textContent = "-";
    });
  }

  const botClrBtn = document.getElementById("btnBottomClear");
  if (botClrBtn) {
    botClrBtn.addEventListener("click", () => {
      // Üstteki butonun yaptığı işi yap
      if (clrBtn) clrBtn.click();
    });
  }

  // ====================
  // NAVİGASYON SİSTEMİ
  // ====================
  const navButtons = document.querySelectorAll(".navItem");
  const contentSection = document.querySelector(".content");

  const views = {
    routes: contentSection,
    fleet: null,
    fill: null,
    settings: null
  };

  function switchView(viewName) {
    navButtons.forEach(btn => {
      if (btn.dataset.view === viewName) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });

    if (viewName === "routes") {
      contentSection.style.display = "grid";
      if (views.fleet) views.fleet.style.display = "none";
      if (views.fill) views.fill.style.display = "none";
      if (views.settings) views.settings.style.display = "none";
    } else if (viewName === "fleet") {
      contentSection.style.display = "none";
      showFleetView();
    } else if (viewName === "fill") {
      contentSection.style.display = "none";
      showFillView();
    } else if (viewName === "settings") {
      contentSection.style.display = "none";
      showSettingsView();
    }
  }

  function showFleetView() {
    if (!views.fleet) {
      views.fleet = document.createElement("div");
      views.fleet.className = "viewContainer";
      views.fleet.style.padding = "20px";
      views.fleet.style.overflowY = "auto";
      document.querySelector(".main").appendChild(views.fleet);
    }
    views.fleet.style.display = "block";

    // Basit Fleet view logic (same as before)
    fetch(`${API_BASE}/api/vehicles`)
      .then(res => res.json())
      .then(data => {
        const vehicles = data.vehicles || [];
        views.fleet.innerHTML = `
          <div style="background: white; border-radius: 14px; padding: 20px; box-shadow: 0 6px 18px rgba(15, 23, 42, .08);">
            <h2 style="margin: 0 0 20px 0; color: #0f172a; font-size: 20px;">🧰 Araç Filosu</h2>
             <table style="width: 100%; border-collapse: collapse;">
              <thead>
                <tr style="background: #f8fafc; border-bottom: 2px solid #e5e7eb;">
                  <th style="padding: 12px; text-align: left; font-weight: 900; color: #64748b;">ID</th>
                  <th style="padding: 12px; text-align: left; font-weight: 900; color: #64748b;">Araç Adı</th>
                  <th style="padding: 12px; text-align: left; font-weight: 900; color: #64748b;">Plaka</th>
                  <th style="padding: 12px; text-align: left; font-weight: 900; color: #64748b;">Sürücü</th>
                  <th style="padding: 12px; text-align: left; font-weight: 900; color: #64748b;">Tip</th>
                  <th style="padding: 12px; text-align: right; font-weight: 900; color: #64748b;">Kapasite</th>
                </tr>
              </thead>
              <tbody>
                ${vehicles.map(v => `
                  <tr style="border-bottom: 1px solid #e5e7eb;">
                    <td style="padding: 12px; color: #0f172a;">${v.id}</td>
                    <td style="padding: 12px; color: #0f172a; font-weight: 700;">${v.name || '-'}</td>
                    <td style="padding: 12px; color: #0f172a;">${v.plate || '-'}</td>
                    <td style="padding: 12px; color: #0f172a;">${v.driver || '-'}</td>
                    <td style="padding: 12px; color: #64748b;">${v.type_name || v.truck_type || '-'}</td>
                    <td style="padding: 12px; text-align: right; color: #0f172a;">${v.capacity_ton || 0} ton</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      });
  }

  function showFillView() {
    if (!views.fill) {
      views.fill = document.createElement("div");
      views.fill.className = "viewContainer";
      views.fill.style.padding = "20px";
      views.fill.style.overflowY = "auto";
      document.querySelector(".main").appendChild(views.fill);
    }
    views.fill.style.display = "block";
    fetch(`${API_BASE}/api/neighborhoods`)
      .then(res => res.json())
      .then(data => {
        if (!data) return;
        const neighborhoods = data.neighborhoods || [];
        views.fill.innerHTML = `
          <div style="background: white; border-radius: 14px; padding: 20px; box-shadow: 0 6px 18px rgba(15, 23, 42, .08);">
            <h2 style="margin: 0 0 20px 0; color: #0f172a; font-size: 20px;">📊 Mahalle Özeti</h2>
            <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 16px;">
               ${neighborhoods.map(n => `
                 <div style="border: 1px solid #e2e8f0; padding: 12px; border-radius: 8px;">
                   <strong>${n.name}</strong><br>
                   <span style="font-size:12px; color:#64748b;">Nüfus: ${n.population}</span>
                 </div>
               `).join('')}
            </div>
          </div>
        `;
      });
  }

  function showSettingsView() {
    if (!views.settings) {
      views.settings = document.createElement("div");
      views.settings.className = "viewContainer";
      views.settings.style.padding = "20px";
      views.settings.style.overflowY = "auto";
      document.querySelector(".main").appendChild(views.settings);
    }
    views.settings.style.display = "block";
    views.settings.innerHTML = `
      <div style="background: white; border-radius: 14px; padding: 20px;">
        <h2>Ayarlar</h2>
        <p>Geliştirme aşamasında.</p>
      </div>
    `;
  }

  navButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      const view = btn.dataset.view;
      if (view) switchView(view);
    });
  });

  switchView("routes");
});

// --- HISTORY POINTS VISUALIZATION ---
async function loadHistoryPoints() {
  try {
    const res = await fetch(`${API_BASE}/api/history-points`);
    const points = await res.json();

    if (!points || points.length === 0) return;

    // Create a feature group for history points
    const historyLayer = L.featureGroup();

    points.forEach(p => {
      // Frequency-based size or just standard
      const iconHtml = `<div style="font-size: 20px; text-align: center;">🗑️</div>`;

      const icon = L.divIcon({
        html: iconHtml,
        className: 'history-marker',
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });

      const marker = L.marker([p.lat, p.lon], { icon: icon });
      marker.bindPopup(`
        <strong>Tekrar Eden Nokta</strong><br>
        Tekrar Sayısı: ${p.count}<br>
        Konum: ${p.lat}, ${p.lon}
      `);
      historyLayer.addLayer(marker);
    });

    historyLayer.addTo(map);
    // Optional: Add to layer control if we had one

    console.log(`Loaded ${points.length} history points.`);

  } catch (err) {
    console.error("Error loading history points:", err);
  }
}

// Call this in init
loadHistoryPoints();
