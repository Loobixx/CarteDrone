/* DroneMap France — Connecté en direct à la Géoplateforme IGN / DGAC (data.geopf.fr) */

const WMTS_BASE = 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0';
const WFS_ROOT = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json';
const WFS_BASE = `${WFS_ROOT}&TYPENAMES=TRANSPORTS.DRONES.RESTRICTIONS:carte_restriction_drones_lf`;
const GEOCODE_SEARCH = 'https://data.geopf.fr/geocodage/search';
const GEOCODE_REVERSE = 'https://data.geopf.fr/geocodage/reverse';

// --- Initialisation de la carte (centrée sur la France, comme le lien cartes.gouv.fr) ---
const map = L.map('map', {
  center: [46.198188, 1.796311],
  zoom: 7,
  zoomControl: false,
  maxZoom: 18,
  minZoom: 5,
});

L.control.zoom({ position: 'bottomright' }).addTo(map);

// Fonds de carte (keepBuffer: 0 sur mobile pour éviter de télécharger des tuiles hors-écran sur 4G)
const tileBuffer = window.innerWidth <= 768 ? 0 : 2;
const basemaps = {
  ortho: L.tileLayer(
    `${WMTS_BASE}&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`,
    { attribution: '© IGN — BD ORTHO', maxZoom: 18, keepBuffer: tileBuffer }
  ),
  plan: L.tileLayer(
    `${WMTS_BASE}&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`,
    { attribution: '© IGN — Plan IGN v2', maxZoom: 18, keepBuffer: tileBuffer }
  ),
  osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap',
    maxZoom: 18,
    keepBuffer: tileBuffer,
  }),
};

let currentBasemap = basemaps.osm;
currentBasemap.addTo(map);

// Couche officielle Restrictions Drones (IGN / DGAC)
// Chargée juste après le premier affichage du fond de carte pour accélérer le LCP sur mobile 4G
const droneRestrictionsLayer = L.tileLayer(
  `${WMTS_BASE}&LAYER=TRANSPORTS.DRONES.RESTRICTIONS&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`,
  {
    attribution: '© DGAC / IGN — Restrictions UAS',
    opacity: 0.78,
    maxNativeZoom: 15,
    maxZoom: 18,
    zIndex: 10,
    keepBuffer: tileBuffer,
  }
);

let droneLayerMounted = false;
function mountDroneLayerOnce() {
  if (droneLayerMounted) return;
  droneLayerMounted = true;
  if (document.getElementById('toggleRestrictions')?.checked !== false) {
    droneRestrictionsLayer.addTo(map);
  }
}
currentBasemap.once('load', mountDroneLayerOnce);
setTimeout(mountDroneLayerOnce, 900);

// --- État de l'application ---
let selectedPoint = null; // { lat, lon, label, status }
let userLocation = null;  // { lat, lon }
let selectedMarker = null;
let previewMarker = null;
let pendingTapCoords = null;
let lastMapGestureAt = 0;
let userMarker = null;
let vlosCircle = null;
let vlosRadius = 0;
let spotLayerGroup = L.layerGroup().addTo(map);
let favorites = loadFavorites();

// Filtres actifs de recherche de spot + cache des derniers spots analysés
let spotMode = 'fiable';       // 'fiable' | 'proche' | 'fun' | 'haut'
let minHeightFilter = 30;      // 30 | 50 | 60 | 100 | 120
let droneClass = localStorage.getItem('dronemap_class_v1') || 'C0';
let lastSpotSearch = null;     // { originLat, originLon, analyzed: [...] }

// --- Éléments DOM ---
const sidebar = document.getElementById('sidebar');
const toggleSidebarBtn = document.getElementById('toggleSidebarBtn');
const openSidebarBtn = document.getElementById('openSidebarBtn');
const searchInput = document.getElementById('searchInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');
const searchResultsEl = document.getElementById('searchResults');
const locateBtn = document.getElementById('locateBtn');
const findSpotBtn = document.getElementById('findSpotBtn');
const findSpotFromPointBtn = document.getElementById('findSpotFromPointBtn');

const pointEmpty = document.getElementById('pointEmpty');
const pointLoading = document.getElementById('pointLoading');
const pointDetails = document.getElementById('pointDetails');
const statusBadge = document.getElementById('statusBadge');
const statusTitle = document.getElementById('statusTitle');
const placeNameEl = document.getElementById('placeName');
const placeCoordsEl = document.getElementById('placeCoords');
const copyCoordsBtn = document.getElementById('copyCoordsBtn');
const shareSpotBtn = document.getElementById('shareSpotBtn');
const gmapsLink = document.getElementById('gmapsLink');
const restrictionsListEl = document.getElementById('restrictionsList');
const weatherCompact = document.getElementById('weatherCompact');
const spotMoreDetails = document.getElementById('spotMoreDetails');
const weatherBox = document.getElementById('weatherBox');
const weatherVerdict = document.getElementById('weatherVerdict');
const weatherTemp = document.getElementById('weatherTemp');
const weatherMetrics = document.getElementById('weatherMetrics');
const hourlySlotsEl = document.getElementById('hourlySlots');
const sunInfo = document.getElementById('sunInfo');
const droneRuleBox = document.getElementById('droneRuleBox');
const themeToggleBtn = document.getElementById('themeToggleBtn');
const filtersSummaryText = document.getElementById('filtersSummaryText');
const legendDetails = document.getElementById('legendDetails');
const mapTapBar = document.getElementById('mapTapBar');
const confirmTapBtn = document.getElementById('confirmTapBtn');
const cancelTapBtn = document.getElementById('cancelTapBtn');
const firBadge = document.getElementById('firBadge');
const sofiaLink = document.getElementById('sofiaLink');
const cartesGouvLink = document.getElementById('cartesGouvLink');
const saveFavoriteBtn = document.getElementById('saveFavoriteBtn');

const spotsCard = document.getElementById('spotsCard');
const spotsLoading = document.getElementById('spotsLoading');
const spotsLoadingText = document.getElementById('spotsLoadingText');
const spotsSummary = document.getElementById('spotsSummary');
const spotsListEl = document.getElementById('spotsList');
const closeSpotsBtn = document.getElementById('closeSpotsBtn');

const favoritesCard = document.getElementById('favoritesCard');
const favoritesEmpty = document.getElementById('favoritesEmpty');
const favoritesCount = document.getElementById('favoritesCount');
const favoritesListEl = document.getElementById('favoritesList');

const tabPanes = {
  explore: document.getElementById('tabExplore'),
  favorites: document.getElementById('tabFavorites'),
  legend: document.getElementById('tabLegend'),
};

function switchTab(tabKey) {
  Object.entries(tabPanes).forEach(([k, el]) => {
    if (el) el.classList.toggle('hidden', k !== tabKey);
  });
  document.querySelectorAll('.panel-tabs .tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabKey;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
}

document.querySelectorAll('.panel-tabs .tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

const toggleRestrictions = document.getElementById('toggleRestrictions');
const opacitySlider = document.getElementById('opacitySlider');
const toastEl = document.getElementById('toast');

// --- Utilitaires UI ---
let toastTimer = null;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 3200);
}

function setSidebarVisible(visible) {
  sidebar.classList.toggle('collapsed', !visible);
  openSidebarBtn.classList.toggle('hidden', visible);
  toggleSidebarBtn.setAttribute('aria-expanded', String(visible));
}

toggleSidebarBtn.addEventListener('click', () => setSidebarVisible(false));
openSidebarBtn.addEventListener('click', () => setSidebarVisible(true));

// Raccourci clavier Échap pour masquer le panneau si la liste de recherche n'est pas ouverte
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && searchResultsEl.classList.contains('hidden') && document.activeElement !== searchInput) {
    if (!sidebar.classList.contains('collapsed')) {
      setSidebarVisible(false);
    }
  }
});

// Thème clair / sombre (utile en plein soleil sur téléphone)
function applyTheme(theme) {
  const isLight = theme === 'light';
  document.documentElement.classList.toggle('theme-light', isLight);
  if (themeToggleBtn) {
    themeToggleBtn.textContent = isLight ? '🌙' : '☀️';
    themeToggleBtn.setAttribute('aria-pressed', String(isLight));
    themeToggleBtn.title = isLight ? 'Passer en mode sombre' : 'Passer en mode clair (plein soleil)';
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', isLight ? '#f1f5f9' : '#0f172a');
}

const savedTheme = localStorage.getItem('dronemap_theme_v1') || 'dark';
applyTheme(savedTheme);
if (themeToggleBtn) {
  themeToggleBtn.addEventListener('click', () => {
    const next = document.documentElement.classList.contains('theme-light') ? 'dark' : 'light';
    localStorage.setItem('dronemap_theme_v1', next);
    applyTheme(next);
  });
}

// Cercle de portée visuelle (VLOS 200 m / 500 m)
function updateVlosCircle() {
  if (vlosCircle) {
    map.removeLayer(vlosCircle);
    vlosCircle = null;
  }
  if (!selectedPoint || vlosRadius <= 0) return;
  vlosCircle = L.circle([selectedPoint.lat, selectedPoint.lon], {
    radius: vlosRadius,
    color: '#3b82f6',
    weight: 2,
    dashArray: '6, 6',
    fillColor: '#3b82f6',
    fillOpacity: 0.08,
    interactive: false,
  }).addTo(map);
}

document.querySelectorAll('.vlos-row [data-vlos]').forEach((btn) => {
  btn.addEventListener('click', () => {
    vlosRadius = parseInt(btn.dataset.vlos, 10) || 0;
    document.querySelectorAll('.vlos-row [data-vlos]').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    updateVlosCircle();
  });
});

// Changement de fond de carte
function switchBasemap(key) {
  if (!basemaps[key] || basemaps[key] === currentBasemap) return;
  map.removeLayer(currentBasemap);
  currentBasemap = basemaps[key];
  currentBasemap.addTo(map);
  currentBasemap.bringToBack();
  document.querySelectorAll('.seg-btn[data-basemap]').forEach((b) => {
    const active = b.dataset.basemap === key;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
}

document.querySelectorAll('.seg-btn[data-basemap]').forEach((btn) => {
  btn.addEventListener('click', () => switchBasemap(btn.dataset.basemap));
});

// Contrôle de la couche drones
toggleRestrictions.addEventListener('change', () => {
  if (toggleRestrictions.checked) {
    droneRestrictionsLayer.addTo(map);
  } else {
    map.removeLayer(droneRestrictionsLayer);
  }
});

opacitySlider.addEventListener('input', () => {
  droneRestrictionsLayer.setOpacity(parseFloat(opacitySlider.value));
});

// --- Parsing des niveaux de restriction DGAC ---
function parseLimitMeters(limiteStr) {
  if (!limiteStr) return 120;
  const lower = limiteStr.toLowerCase();
  if (lower.includes('interdit')) return 0;
  const match = lower.match(/(\d+)\s*m/);
  if (match) return parseInt(match[1], 10);
  return 0;
}

function getStatusMeta(meters) {
  if (meters === 0) return { cls: 'status-forbidden', itemCls: 'lvl-0', label: 'Vol interdit' };
  if (meters <= 30) return { cls: 'status-30', itemCls: 'lvl-30', label: `Autorisé jusqu'à ${meters} m max` };
  if (meters <= 50) return { cls: 'status-50', itemCls: 'lvl-50', label: `Autorisé jusqu'à ${meters} m max` };
  if (meters <= 60) return { cls: 'status-60', itemCls: 'lvl-60', label: `Autorisé jusqu'à ${meters} m max` };
  if (meters <= 100) return { cls: 'status-100', itemCls: 'lvl-100', label: `Autorisé jusqu'à ${meters} m max` };
  return { cls: 'status-free', itemCls: 'lvl-free', label: "Vol autorisé jusqu'à 120 m" };
}

// --- Géométrie : Point dans polygone (GeoJSON Polygon / MultiPolygon avec trous) ---
function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = ((yi > lat) !== (yj > lat)) &&
      (lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygonCoords(lon, lat, rings) {
  if (!rings || rings.length === 0) return false;
  if (!pointInRing(lon, lat, rings[0])) return false;
  // Vérifier les trous éventuels
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(lon, lat, rings[i])) return false;
  }
  return true;
}

function computeFeatureBBox(feature) {
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  const geom = feature.geometry;
  if (!geom) return [minLon, minLat, maxLon, maxLat];

  const scanRing = (ring) => {
    for (let i = 0; i < ring.length; i++) {
      const x = ring[i][0], y = ring[i][1];
      if (x < minLon) minLon = x;
      if (x > maxLon) maxLon = x;
      if (y < minLat) minLat = y;
      if (y > maxLat) maxLat = y;
    }
  };

  if (geom.type === 'Polygon') {
    geom.coordinates.forEach(scanRing);
  } else if (geom.type === 'MultiPolygon') {
    geom.coordinates.forEach((poly) => poly.forEach(scanRing));
  }
  return [minLon, minLat, maxLon, maxLat];
}

function isPointInFeature(lon, lat, feature) {
  const bbox = feature._bbox;
  if (bbox && (lon < bbox[0] || lon > bbox[2] || lat < bbox[1] || lat > bbox[3])) {
    return false;
  }
  const geom = feature.geometry;
  if (!geom) return false;
  if (geom.type === 'Polygon') {
    return pointInPolygonCoords(lon, lat, geom.coordinates);
  }
  if (geom.type === 'MultiPolygon') {
    for (let i = 0; i < geom.coordinates.length; i++) {
      if (pointInPolygonCoords(lon, lat, geom.coordinates[i])) return true;
    }
  }
  return false;
}

// --- API IGN WFS & Géocodage ---
async function fetchRestrictionsInBBox(minLon, minLat, maxLon, maxLat) {
  const url = `${WFS_BASE}&BBOX=${minLon.toFixed(6)},${minLat.toFixed(6)},${maxLon.toFixed(6)},${maxLat.toFixed(6)},CRS:84`;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Erreur WFS IGN (${resp.status})`);
  const data = await resp.json();
  const features = data.features || [];
  features.forEach((f) => {
    f._bbox = computeFeatureBBox(f);
    f._limitMeters = parseLimitMeters(f.properties?.limite);
  });
  return features;
}

async function reverseGeocode(lat, lon) {
  try {
    const resp = await fetch(`${GEOCODE_REVERSE}?lon=${lon.toFixed(6)}&lat=${lat.toFixed(6)}&limit=1`);
    if (resp.ok) {
      const data = await resp.json();
      const feat = data.features?.[0];
      if (feat) {
        const p = feat.properties;
        const label = p.label || [p.name, p.postcode, p.city].filter(Boolean).join(' ');
        if (label) return label;
      }
    }
  } catch {
    // Fallback vers l'API officielle des communes (utile en pleine campagne)
  }
  try {
    const commResp = await fetch(`https://geo.api.gouv.fr/communes?lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}&fields=nom,codesPostaux`);
    if (commResp.ok) {
      const communes = await commResp.json();
      if (communes?.[0]) {
        const cp = communes[0].codesPostaux?.[0] ? ` (${communes[0].codesPostaux[0]})` : '';
        return `Près de ${communes[0].nom}${cp}`;
      }
    }
  } catch {
    // Ignorer
  }
  return null;
}

async function searchPlaces(query) {
  const resp = await fetch(`${GEOCODE_SEARCH}?q=${encodeURIComponent(query)}&limit=6`);
  if (!resp.ok) return [];
  const data = await resp.json();
  return (data.features || []).map((f) => ({
    label: f.properties.label,
    context: f.properties.context || f.properties.city || '',
    lon: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
  }));
}

// --- Analyse d'un point précis ---
function evaluatePointAgainstFeatures(lon, lat, features) {
  const matching = [];
  for (const f of features) {
    if (isPointInFeature(lon, lat, f)) {
      matching.push(f);
    }
  }
  if (matching.length === 0) {
    return { maxMeters: 120, zones: [] };
  }
  matching.sort((a, b) => a._limitMeters - b._limitMeters);
  return {
    maxMeters: matching[0]._limitMeters,
    zones: matching.map((f) => ({
      limite: f.properties?.limite || 'Zone réglementée',
      remarque: f.properties?.remarque || '',
      meters: f._limitMeters,
    })),
  };
}

// --- Météo, vent en altitude & lever/coucher du soleil (Open-Meteo, gratuit sans clé) ---
function weatherCodeToLabel(code) {
  if (code === 0) return 'Ciel dégagé';
  if (code <= 3) return 'Peu nuageux';
  if (code === 45 || code === 48) return 'Brouillard';
  if (code >= 51 && code <= 67) return 'Pluie / bruine';
  if (code >= 71 && code <= 77) return 'Neige';
  if (code >= 80 && code <= 82) return 'Averses';
  if (code >= 95) return 'Orage';
  return 'Variable';
}

function formatHm(date) {
  return `${String(date.getHours()).padStart(2, '0')}h${String(date.getMinutes()).padStart(2, '0')}`;
}

async function fetchWeatherAndSun(lat, lon) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,weather_code&hourly=wind_speed_10m,wind_gusts_10m,precipitation,weather_code,wind_speed_80m,wind_speed_120m&daily=sunrise,sunset&timezone=Europe%2FParis&forecast_days=1`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const data = await resp.json();
    const cur = data.current;
    if (!cur) return null;

    const nowHour = new Date().getHours();
    const wind80 = data.hourly?.wind_speed_80m?.[nowHour] ?? null;
    const wind120 = data.hourly?.wind_speed_120m?.[nowHour] ?? null;
    const sunriseStr = data.daily?.sunrise?.[0] || null;
    const sunsetStr = data.daily?.sunset?.[0] || null;

    const hourly = [];
    const times = data.hourly?.time || [];
    for (let i = 0; i < times.length; i++) {
      hourly.push({
        hour: new Date(times[i]).getHours(),
        wind: Math.round(data.hourly.wind_speed_10m?.[i] ?? 0),
        gusts: Math.round(data.hourly.wind_gusts_10m?.[i] ?? 0),
        precip: Number(data.hourly.precipitation?.[i] ?? 0),
        code: data.hourly.weather_code?.[i] ?? 0,
      });
    }

    return {
      temp: Math.round(cur.temperature_2m),
      precip: Number(cur.precipitation || 0),
      wind10: Math.round(cur.wind_speed_10m),
      gusts: Math.round(cur.wind_gusts_10m),
      wind80: wind80 !== null ? Math.round(wind80) : null,
      wind120: wind120 !== null ? Math.round(wind120) : null,
      code: cur.weather_code,
      sunrise: sunriseStr ? new Date(sunriseStr) : null,
      sunset: sunsetStr ? new Date(sunsetStr) : null,
      hourly,
    };
  } catch {
    return null;
  }
}

function renderWeatherBox(wx) {
  if (!weatherBox) return;
  if (!wx) {
    weatherBox.classList.add('hidden');
    if (weatherCompact) weatherCompact.classList.add('hidden');
    return;
  }

  // Verdict vol (plus strict si C0 < 250g)
  const isLightDrone = droneClass === 'C0';
  const badWind = isLightDrone ? 32 : 42;
  const warnWind = isLightDrone ? 20 : 28;
  const isStormOrRain = wx.precip > 0.2 || wx.code >= 51;

  let wxCls = 'wx-good';
  let wxDot = '🟢';
  let verdict = '🟢 Météo idéale pour voler';
  if (isStormOrRain || wx.gusts >= badWind || wx.code === 45 || wx.code === 48) {
    wxCls = 'wx-bad';
    wxDot = '🔴';
    verdict = isStormOrRain
      ? '🔴 Vol déconseillé (pluie / averse)'
      : wx.code === 45 || wx.code === 48
        ? '🔴 Vol déconseillé (brouillard)'
        : `🔴 Vent fort (rafales ${wx.gusts} km/h)`;
  } else if (wx.gusts >= warnWind || (wx.wind120 && wx.wind120 >= badWind)) {
    wxCls = 'wx-warn';
    wxDot = '🟠';
    verdict = `🟠 Prudence — rafales ${wx.gusts} km/h`;
  }

  if (weatherCompact) {
    const sunBit = wx.sunset ? ` • Coucher ${formatHm(wx.sunset)}` : '';
    weatherCompact.textContent = `${wxDot} ${wx.temp}°C • Vent ${wx.wind10} km/h (raf. ${wx.gusts})${sunBit}`;
    weatherCompact.classList.remove('hidden');
  }

  weatherBox.className = `weather-box ${wxCls}`;
  weatherVerdict.textContent = verdict;
  weatherTemp.textContent = `${wx.temp}°C • ${weatherCodeToLabel(wx.code)}`;

  const altWindText = wx.wind120 !== null ? `${wx.wind120} km/h` : wx.wind80 !== null ? `${wx.wind80} km/h` : '—';
  weatherMetrics.innerHTML = `
    <div class="wx-cell"><span>Vent sol</span><strong>${wx.wind10} km/h</strong></div>
    <div class="wx-cell"><span>Rafales</span><strong>${wx.gusts} km/h</strong></div>
    <div class="wx-cell"><span>Vent 120 m</span><strong>${altWindText}</strong></div>
  `;

  // Frise horaire & meilleur créneau de jour restant
  if (hourlySlotsEl && wx.hourly?.length && wx.sunrise && wx.sunset) {
    const nowH = new Date().getHours();
    const riseH = wx.sunrise.getHours();
    const setH = wx.sunset.getHours();
    const daylightUpcoming = wx.hourly.filter((h) => h.hour >= Math.max(nowH, riseH) && h.hour <= setH);

    if (daylightUpcoming.length > 0) {
      const slotQuality = (h) => {
        if (h.precip > 0.2 || h.code >= 51 || h.gusts >= badWind) return { cls: 'slot-bad', score: 100 + h.gusts };
        if (h.gusts >= warnWind) return { cls: 'slot-warn', score: 40 + h.gusts };
        return { cls: 'slot-good', score: h.gusts };
      };
      const best = [...daylightUpcoming].sort((a, b) => slotQuality(a).score - slotQuality(b).score)[0];
      const step = Math.max(1, Math.ceil(daylightUpcoming.length / 5));
      const shown = daylightUpcoming.filter((_, idx) => idx % step === 0).slice(0, 5);
      const bestQ = slotQuality(best);
      const bestMsg = bestQ.cls === 'slot-bad'
        ? `⏰ Aucun créneau vraiment calme restant aujourd'hui`
        : `⏰ Meilleur créneau aujourd'hui : ${best.hour}h (${best.wind} km/h, raf. ${best.gusts})`;

      hourlySlotsEl.innerHTML = `
        <div class="best-slot-line">${bestMsg}</div>
        <div class="slots-strip">
          ${shown.map((h) => {
            const q = slotQuality(h);
            return `<div class="slot-pill ${q.cls}"><span>${h.hour}h</span><strong>${h.wind} km/h</strong></div>`;
          }).join('')}
        </div>
      `;
      hourlySlotsEl.classList.remove('hidden');
    } else {
      hourlySlotsEl.classList.add('hidden');
    }
  } else if (hourlySlotsEl) {
    hourlySlotsEl.classList.add('hidden');
  }

  if (wx.sunrise && wx.sunset) {
    const now = new Date();
    const goldenStart = new Date(wx.sunset.getTime() - 45 * 60000);
    const diffMin = Math.round((wx.sunset.getTime() - now.getTime()) / 60000);
    let statusHtml = '';
    if (now < wx.sunrise || now > wx.sunset) {
      statusHtml = `<span class="sun-warn">Nuit — vol interdit en catégorie Ouverte</span> (lever ${formatHm(wx.sunrise)})`;
    } else {
      const h = Math.floor(diffMin / 60);
      const m = diffMin % 60;
      const rem = h > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`;
      statusHtml = `<span class="sun-ok">Il reste ${rem} de vol de jour</span> (coucher ${formatHm(wx.sunset)} • Golden Hour dès ${formatHm(goldenStart)})`;
    }
    sunInfo.innerHTML = `🌅 Lever ${formatHm(wx.sunrise)} / Coucher ${formatHm(wx.sunset)}<br>${statusHtml}`;
  } else {
    sunInfo.textContent = '';
  }

  weatherBox.classList.remove('hidden');
}

// --- Règles adaptées selon la classe de drone ---
const DRONE_CLASS_RULES = {
  C0: {
    title: '🚁 Règles classe C0 (< 250 g — Sous-catégorie A1)',
    body: 'Pas de formation A1/A3 obligatoire (recommandée). Enregistrement AlphaTango obligatoire si caméra. Survol bref de personnes isolées toléré, jamais de rassemblements.',
  },
  C1: {
    title: '🚁 Règles classe C1 (< 900 g — Sous-catégorie A1)',
    body: 'Formation & examen en ligne A1/A3 + enregistrement AlphaTango + signalement électronique actif requis. Éviter le survol de personnes non impliquées.',
  },
  C2: {
    title: '🚁 Règles classe C2 (< 4 kg — Sous-catégorie A2)',
    body: 'Examen A1/A3 + brevet A2 (BAPD) + AlphaTango requis. Garder min. 30 m des personnes (5 m uniquement en mode basse vitesse).',
  },
  LEGACY: {
    title: '🚁 FPV / Sans classe (A1 si < 250 g, sinon A3)',
    body: 'Si > 250 g : vol uniquement en zone dégagée à min. 150 m des zones résidentielles, commerciales ou de loisirs. En FPV avec lunettes, un observateur à vue à côté de toi est obligatoire.',
  },
};

function renderDroneClassRule() {
  if (!droneRuleBox) return;
  const info = DRONE_CLASS_RULES[droneClass] || DRONE_CLASS_RULES.C0;
  droneRuleBox.innerHTML = `<strong>${info.title}</strong>${info.body}`;
}

function syncDroneClassChips() {
  document.querySelectorAll('#droneClassChips .chip').forEach((b) => {
    b.classList.toggle('active', b.dataset.class === droneClass);
  });
}

function updateFiltersSummary() {
  if (!filtersSummaryText) return;
  const modeMap = { fiable: 'Fiable', proche: 'Proche', fun: 'Fun', haut: 'Plus haut' };
  const hLabel = minHeightFilter >= 120 ? '120m' : `${minHeightFilter}m+`;
  const cLabel = droneClass === 'LEGACY' ? 'FPV' : droneClass;
  filtersSummaryText.textContent = `${modeMap[spotMode] || 'Fiable'} • ${hLabel} • ${cLabel}`;
}

function clearPendingTap() {
  pendingTapCoords = null;
  if (previewMarker) {
    map.removeLayer(previewMarker);
    previewMarker = null;
  }
  if (mapTapBar) mapTapBar.classList.add('hidden');
}

document.querySelectorAll('#droneClassChips .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    droneClass = btn.dataset.class;
    localStorage.setItem('dronemap_class_v1', droneClass);
    syncDroneClassChips();
    updateFiltersSummary();
    renderDroneClassRule();
    if (selectedPoint?.weather) renderWeatherBox(selectedPoint.weather);
  });
});

// Format aéronautique pour Sofia-Briefing (ex: 4545N00450E)
function formatAviationCoords(lat, lon) {
  const latH = lat >= 0 ? 'N' : 'S';
  const lonH = lon >= 0 ? 'E' : 'W';
  const toDM = (val) => {
    const abs = Math.abs(val);
    let d = Math.floor(abs);
    let m = Math.round((abs - d) * 60);
    if (m === 60) { d += 1; m = 0; }
    return [d, m];
  };
  const [latD, latM] = toDM(lat);
  const [lonD, lonM] = toDM(lon);
  const pad2 = (n) => String(n).padStart(2, '0');
  const pad3 = (n) => String(n).padStart(3, '0');
  return `${pad2(latD)}${pad2(latM)}${latH}${pad3(lonD)}${pad2(lonM)}${lonH}`;
}

if (sofiaLink) {
  sofiaLink.addEventListener('click', () => {
    if (!selectedPoint) return;
    const avCoords = formatAviationCoords(selectedPoint.lat, selectedPoint.lon);
    navigator.clipboard?.writeText(avCoords).catch(() => {});
    showToast(`Coordonnées Sofia (${avCoords}) copiées !`);
  });
}

// Estimation de la région d'information de vol (FIR) française pour faciliter la vérif NOTAM / SUP AIP
function getFrenchFir(lat, lon) {
  if (lat < 41 || lat > 52 || lon < -6 || lon > 10) return 'Hors métropole';
  if (lat < 45.2 && lon >= 2.2) return 'FIR LFMM (Marseille)';
  if (lat < 46.2 && lon < 2.2) return 'FIR LFBB (Bordeaux)';
  if (lon < -0.5) return 'FIR LFRR (Brest)';
  if (lon >= 3.8 && lat >= 45.2) return 'FIR LFEE (Reims)';
  return 'FIR LFFF (Paris)';
}

async function inspectPoint(lat, lon, customLabel = null, shouldFly = false) {
  setSidebarVisible(true);
  switchTab('explore');
  pointEmpty.classList.add('hidden');
  pointDetails.classList.add('hidden');
  pointLoading.classList.remove('hidden');

  if (selectedMarker) {
    selectedMarker.setLatLng([lat, lon]);
  } else {
    selectedMarker = L.marker([lat, lon]).addTo(map);
  }

  if (shouldFly) {
    map.flyTo([lat, lon], Math.max(map.getZoom(), 13), { duration: 0.7 });
  }

  try {
    const delta = 0.0008;
    const [features, reverseLabel, weather] = await Promise.all([
      fetchRestrictionsInBBox(lon - delta, lat - delta, lon + delta, lat + delta),
      customLabel ? Promise.resolve(customLabel) : reverseGeocode(lat, lon),
      fetchWeatherAndSun(lat, lon),
    ]);

    const result = evaluatePointAgainstFeatures(lon, lat, features);
    const meta = getStatusMeta(result.maxMeters);
    const label = reverseLabel || `Point (${lat.toFixed(4)}, ${lon.toFixed(4)})`;

    selectedPoint = { lat, lon, label, maxMeters: result.maxMeters, zones: result.zones, weather };

    // Mise à jour de l'interface
    statusBadge.className = `status-badge ${meta.cls}`;
    statusTitle.textContent = meta.label;
    placeNameEl.textContent = label;
    placeCoordsEl.textContent = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    gmapsLink.href = `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lon.toFixed(6)}`;
    if (firBadge) firBadge.textContent = getFrenchFir(lat, lon);
    if (cartesGouvLink) {
      cartesGouvLink.href = `https://cartes.gouv.fr/explorer-les-cartes/?c=${lon.toFixed(6)}%2C${lat.toFixed(6)}&l=TRANSPORTS.DRONES.RESTRICTIONS%24GEOPORTAIL%3AOGC%3AWMTS%282%3B0.9%3B1%3B0%29%2CORTHOIMAGERY.ORTHOPHOTOS%24GEOPORTAIL%3AOGC%3AWMTS%281%3B1%3B1%3B1%29&z=14`;
    }

    // Liste des restrictions
    restrictionsListEl.innerHTML = '';
    if (result.zones.length === 0) {
      const div = document.createElement('div');
      div.className = 'restriction-item lvl-free';
      div.innerHTML = `
        <strong>Aucune restriction permanente détectée</strong>
        <span>Vol autorisé jusqu'à 120 m en catégorie Ouverte (en vue directe, hors NOTAM temporaires et hors survol de personnes).</span>
      `;
      restrictionsListEl.appendChild(div);
      findSpotFromPointBtn.classList.add('hidden');
    } else {
      // Dédupliquer les remarques identiques
      const seen = new Set();
      result.zones.forEach((z) => {
        const key = `${z.limite}|${z.remarque}`;
        if (seen.has(key)) return;
        seen.add(key);
        const zMeta = getStatusMeta(z.meters);
        const div = document.createElement('div');
        div.className = `restriction-item ${zMeta.itemCls}`;
        const cleanLimit = z.limite.replace(/\s*\*\s*$/, '');
        div.innerHTML = `
          <strong>${escapeHtml(cleanLimit)}</strong>
          <span>${escapeHtml(z.remarque || 'Zone réglementée DGAC.')}</span>
        `;
        restrictionsListEl.appendChild(div);
      });
      findSpotFromPointBtn.classList.remove('hidden');
    }

    renderWeatherBox(weather);
    renderDroneClassRule();
    updateFavoriteButtonState();
    updateVlosCircle();
    pointLoading.classList.add('hidden');
    pointDetails.classList.remove('hidden');
  } catch (err) {
    console.error(err);
    pointLoading.classList.add('hidden');
    pointEmpty.classList.remove('hidden');
    showToast("Impossible d'interroger la base IGN pour le moment.");
  }
}

// Protection anti-clic involontaire sur la carte (surtout sur téléphone)
map.on('movestart moveend zoomstart zoomend', () => {
  lastMapGestureAt = Date.now();
});

map.on('click', (e) => {
  // Ignorer les faux clics juste après un glissement ou un zoom à 2 doigts
  if (Date.now() - lastMapGestureAt < 300) return;

  const isMobile = window.innerWidth <= 768;
  const sidebarHidden = sidebar.classList.contains('collapsed');

  if (isMobile || sidebarHidden) {
    // Ne pas ouvrir le panneau de force : proposer une confirmation claire en bas
    pendingTapCoords = { lat: e.latlng.lat, lon: e.latlng.lng };
    if (previewMarker) {
      previewMarker.setLatLng([e.latlng.lat, e.latlng.lng]);
    } else {
      previewMarker = L.circleMarker([e.latlng.lat, e.latlng.lng], {
        radius: 8,
        color: '#3b82f6',
        weight: 3,
        fillColor: '#ffffff',
        fillOpacity: 0.9,
      }).addTo(map);
    }
    if (mapTapBar) mapTapBar.classList.remove('hidden');
  } else {
    clearPendingTap();
    inspectPoint(e.latlng.lat, e.latlng.lng);
  }
});

if (confirmTapBtn) {
  confirmTapBtn.addEventListener('click', () => {
    if (!pendingTapCoords) return;
    const { lat, lon } = pendingTapCoords;
    clearPendingTap();
    inspectPoint(lat, lon);
  });
}

if (cancelTapBtn) {
  cancelTapBtn.addEventListener('click', clearPendingTap);
}

// Copier les coordonnées
copyCoordsBtn.addEventListener('click', async () => {
  if (!selectedPoint) return;
  const text = `${selectedPoint.lat.toFixed(5)}, ${selectedPoint.lon.toFixed(5)}`;
  try {
    await navigator.clipboard.writeText(text);
    showToast('Coordonnées copiées !');
  } catch {
    showToast(text);
  }
});

// Partager un lien direct vers le spot (?lat=...&lon=...)
if (shareSpotBtn) {
  shareSpotBtn.addEventListener('click', async () => {
    if (!selectedPoint) return;
    const base = `${window.location.origin}${window.location.pathname}`;
    const shareUrl = `${base}?lat=${selectedPoint.lat.toFixed(5)}&lon=${selectedPoint.lon.toFixed(5)}`;
    const shareTitle = `Spot drone — ${selectedPoint.label}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: shareTitle, url: shareUrl });
        return;
      } catch {
        // Utilisateur a annulé ou fallback presse-papiers
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Lien direct du spot copié !');
    } catch {
      showToast(shareUrl);
    }
  });
}

// --- Recherche par nom de ville / adresse ---
let searchTimeout = null;
let currentSearchResults = [];
let activeResultIndex = -1;

searchInput.addEventListener('input', () => {
  const q = searchInput.value.trim();
  clearSearchBtn.classList.toggle('hidden', q.length === 0);
  clearTimeout(searchTimeout);
  activeResultIndex = -1;

  if (q.length < 2) {
    searchResultsEl.classList.add('hidden');
    return;
  }

  searchTimeout = setTimeout(async () => {
    try {
      currentSearchResults = await searchPlaces(q);
      renderSearchResults();
    } catch {
      searchResultsEl.classList.add('hidden');
    }
  }, 240);
});

function renderSearchResults() {
  searchResultsEl.innerHTML = '';
  if (currentSearchResults.length === 0) {
    searchResultsEl.classList.add('hidden');
    return;
  }

  currentSearchResults.forEach((item, idx) => {
    const li = document.createElement('li');
    if (idx === activeResultIndex) li.classList.add('active');
    li.innerHTML = `
      <span class="res-title">${escapeHtml(item.label)}</span>
      <span class="res-sub">${escapeHtml(item.context)}</span>
    `;
    li.addEventListener('click', () => selectSearchResult(item));
    searchResultsEl.appendChild(li);
  });
  searchResultsEl.classList.remove('hidden');
}

function selectSearchResult(item) {
  searchInput.value = item.label;
  clearSearchBtn.classList.remove('hidden');
  searchResultsEl.classList.add('hidden');
  inspectPoint(item.lat, item.lon, item.label, true);
}

searchInput.addEventListener('keydown', (e) => {
  if (searchResultsEl.classList.contains('hidden') || currentSearchResults.length === 0) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    activeResultIndex = (activeResultIndex + 1) % currentSearchResults.length;
    renderSearchResults();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    activeResultIndex = (activeResultIndex - 1 + currentSearchResults.length) % currentSearchResults.length;
    renderSearchResults();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const chosen = currentSearchResults[activeResultIndex >= 0 ? activeResultIndex : 0];
    if (chosen) selectSearchResult(chosen);
  } else if (e.key === 'Escape') {
    searchResultsEl.classList.add('hidden');
  }
});

clearSearchBtn.addEventListener('click', () => {
  searchInput.value = '';
  clearSearchBtn.classList.add('hidden');
  searchResultsEl.classList.add('hidden');
  searchInput.focus();
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-section')) {
    searchResultsEl.classList.add('hidden');
  }
});

// --- Géolocalisation ("Me localiser") ---
function locateUser(onLocated = null, silent = false) {
  if (!navigator.geolocation) {
    if (!silent) showToast('La géolocalisation n’est pas supportée par votre navigateur.');
    return;
  }
  if (!silent) showToast('Localisation en cours...');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude: lat, longitude: lon } = pos.coords;
      userLocation = { lat, lon };

      const icon = L.divIcon({
        className: '',
        html: '<div class="user-dot"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      if (userMarker) {
        userMarker.setLatLng([lat, lon]);
      } else {
        userMarker = L.marker([lat, lon], { icon, zIndexOffset: 500 })
          .bindTooltip('Ma position')
          .addTo(map);
      }

      inspectPoint(lat, lon, null, true);
      if (onLocated) onLocated(lat, lon);
    },
    (err) => {
      if (silent) return;
      const messages = {
        1: "Autorisation de géolocalisation refusée. Recherchez votre ville à la place !",
        2: "Position GPS indisponible pour le moment.",
        3: "Délai de localisation dépassé.",
      };
      showToast(messages[err.code] || 'Impossible de vous localiser.');
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

locateBtn.addEventListener('click', () => locateUser(null, false));

// --- Algorithme : Trouver l'endroit le plus simple pour voler ---
function offsetLatLon(lat, lon, distanceKm, bearingDeg) {
  const R = 6371;
  const brng = (bearingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lon1 = (lon * Math.PI) / 180;
  const dR = distanceKm / R;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(dR) + Math.cos(lat1) * Math.sin(dR) * Math.cos(brng)
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(dR) * Math.cos(lat1),
      Math.cos(dR) - Math.sin(lat1) * Math.sin(lat2)
    );

  return { lat: (lat2 * 180) / Math.PI, lon: (lon2 * 180) / Math.PI };
}

function bearingToCardinal(deg) {
  const dirs = ['Nord', 'Nord-Est', 'Est', 'Sud-Est', 'Sud', 'Sud-Ouest', 'Ouest', 'Nord-Ouest'];
  return dirs[Math.round(((deg % 360) / 45)) % 8];
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function fetchWfsLayer(typeName, minLon, minLat, maxLon, maxLat, count = 40, propertyName = null) {
  let url = `${WFS_ROOT}&TYPENAMES=${encodeURIComponent(typeName)}&COUNT=${count}&BBOX=${minLon.toFixed(6)},${minLat.toFixed(6)},${maxLon.toFixed(6)},${maxLat.toFixed(6)},CRS:84`;
  if (propertyName) url += `&PROPERTYNAME=${encodeURIComponent(propertyName)}`;
  try {
    const resp = await fetch(url);
    if (!resp.ok) return [];
    const data = await resp.json();
    const feats = data.features || [];
    feats.forEach((f) => {
      if (f.geometry) f._bbox = computeFeatureBBox(f);
    });
    return feats;
  } catch {
    return [];
  }
}

// Calcule un score /100 adapté à l'objectif choisi (fiable / proche / fun / haut)
function computeModeScore(spot, mode) {
  const m = spot.context.metrics;
  if (m.inWater) return 0;

  let score = 0;

  if (mode === 'proche') {
    // Priorité absolue à la proximité + praticabilité de base
    score = 88 - Math.min(72, m.distKm * 4.5);
    if (m.roadAccess === 'paved') score += 10;
    else if (m.roadAccess === 'gravel') score += 6;
    else if (m.roadAccess === 'none') score -= 12;
    if (m.inForest) score -= 18;
    if (m.bCount > 25) score -= 10;
    if (spot.maxMeters >= 100) score += 4;
  } else if (mode === 'haut') {
    // Priorité au plafond d'altitude le plus élevé + grande marge de sécurité + terrain dégagé
    const altPoints = spot.maxMeters >= 120 ? 55 : spot.maxMeters >= 100 ? 42 : spot.maxMeters >= 60 ? 28 : spot.maxMeters >= 50 ? 20 : 10;
    score += altPoints;
    if (spot.comfortable) score += 16;
    if (!m.inForest) score += 12;
    else score -= 22;
    if (m.roadAccess === 'paved') score += 10;
    else if (m.roadAccess === 'gravel') score += 6;
    if (m.bCount <= 12) score += 7;
    score -= Math.min(10, Math.round(m.distKm * 0.5));
  } else if (mode === 'fun') {
    // Espace très isolé (pas de monde), grand terrain dégagé, cadre sympa (bord de bois/prairie) pour tester librement
    if (m.bCount <= 2) score += 35;
    else if (m.bCount <= 8) score += 22;
    else if (m.bCount <= 18) score += 8;
    else score -= 22;

    if (m.terrainType === 'grass' || m.terrainType === 'near_grass') score += 28;
    else if (m.terrainType === 'field' || m.terrainType === 'near_field') score += 24;
    else if (m.terrainType === 'open') score += 18;
    else if (m.inForest) score -= 18;

    // Bonus décor varié si lisière de bois à proximité sans être dedans
    if (!m.inForest && m.nearForest) score += 8;

    if (m.roadAccess === 'paved') score += 15;
    else if (m.roadAccess === 'gravel') score += 14;
    else if (m.roadAccess === 'track') score += 8;
    else score -= 12;

    if (spot.maxMeters >= 120) score += 14;
    else if (spot.maxMeters >= 100) score += 8;

    score -= Math.min(8, Math.round(m.distKm * 0.4));
  } else {
    // Mode 'fiable' (défaut) : terrain propre, accès route goudronnée, calme, marge réglementaire
    if (m.inForest) score -= 35;
    else if (m.inOrchardOrVine) score += 5;
    else if (m.terrainType === 'grass') score += 32;
    else if (m.terrainType === 'near_grass') score += 26;
    else if (m.terrainType === 'field') score += 22;
    else if (m.terrainType === 'near_field') score += 20;
    else score += 15;

    if (m.roadAccess === 'paved') score += 30;
    else if (m.roadAccess === 'gravel') score += 22;
    else if (m.roadAccess === 'track') score += 6;
    else score -= 18;

    if (m.bCount <= 3) score += 25;
    else if (m.bCount <= 12) score += 16;
    else if (m.bCount <= 25) score += 4;
    else score -= 18;

    if (spot.maxMeters === 120 && spot.comfortable) score += 13;
    else if (spot.maxMeters === 120) score += 7;
    else if (spot.maxMeters >= 60) score += 2;
    else score -= 6;

    score = score - Math.min(12, Math.round(m.distKm * 0.7)) + 5;
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

// Analyse du contexte terrain réel via IGN BDTOPO_V3 + RPG (accès propre, champs/prairies, calme, hors bois/eau)
async function analyzeSpotContext(lat, lon, distKm, maxMeters, comfortable) {
  const radiusM = 260;
  const dLat = radiusM / 111000;
  const dLon = radiusM / (111000 * Math.cos((lat * Math.PI) / 180));
  const minLon = lon - dLon, maxLon = lon + dLon;
  const minLat = lat - dLat, maxLat = lat + dLat;

  const [routes, veg, buildings, water, parcels] = await Promise.all([
    fetchWfsLayer('BDTOPO_V3:troncon_de_route', minLon, minLat, maxLon, maxLat, 30, 'nature'),
    fetchWfsLayer('BDTOPO_V3:zone_de_vegetation', minLon, minLat, maxLon, maxLat, 25),
    fetchWfsLayer('BDTOPO_V3:batiment', minLon, minLat, maxLon, maxLat, 40, 'nature'),
    fetchWfsLayer('BDTOPO_V3:surface_hydrographique', minLon, minLat, maxLon, maxLat, 15),
    fetchWfsLayer('RPG.LATEST:parcelles_graphiques', minLon, minLat, maxLon, maxLat, 15),
  ]);

  const tags = [];

  // 1. Eau / forêt / végétation
  const inWater = water.some((f) => isPointInFeature(lon, lat, f));
  const inVegFeature = veg.find((f) => isPointInFeature(lon, lat, f));
  const vegNature = (inVegFeature?.properties?.nature || '').toLowerCase();
  const inForest = vegNature.includes('forêt') || vegNature.includes('bois');
  const inOrchardOrVine = vegNature.includes('vigne') || vegNature.includes('verger');
  const nearForest = veg.some((f) => {
    const n = (f.properties?.nature || '').toLowerCase();
    return n.includes('forêt') || n.includes('bois');
  });

  // 2. Type de terrain / champs (RPG)
  const inParcel = parcels.find((f) => isPointInFeature(lon, lat, f));
  const nearParcels = parcels.length > 0;
  const isGrassParcel = (p) => {
    if (!p?.properties) return false;
    const pr = p.properties;
    const cg = String(pr.code_group || '');
    const cc = String(pr.code_cultu || '').toUpperCase();
    return pr.pp === true || ['17', '18', '19', '11'].includes(cg) || ['PPH', 'PTR', 'PRL', 'JAC', 'SPH'].includes(cc);
  };

  let terrainType = 'open';
  if (inWater) {
    tags.push({ text: "Plan d'eau", cls: 'bad' });
  } else if (inForest) {
    tags.push({ text: 'Zone boisée', cls: 'bad' });
  } else if (inOrchardOrVine) {
    tags.push({ text: 'Vignes / verger', cls: 'warn' });
  } else if (inParcel && isGrassParcel(inParcel)) {
    terrainType = 'grass';
    tags.push({ text: 'Prairie / herbe', cls: 'good' });
  } else if (inParcel) {
    terrainType = 'field';
    tags.push({ text: 'Champ dégagé', cls: 'good' });
  } else if (nearParcels && parcels.some(isGrassParcel)) {
    terrainType = 'near_grass';
    tags.push({ text: 'Bord de prairie', cls: 'good' });
  } else if (nearParcels) {
    terrainType = 'near_field';
    tags.push({ text: 'Bord de champ', cls: 'good' });
  } else {
    tags.push({ text: 'Terrain ouvert', cls: 'good' });
  }

  // 3. Accès propre (anti-boue)
  const routeNatures = routes.map((r) => (r.properties?.nature || '').toLowerCase());
  const hasPavedRoad = routeNatures.some(
    (n) => n.includes('chaussée') || (n.includes('route') && !n.includes('empierr'))
  );
  const hasGravelRoad = routeNatures.some((n) => n.includes('empierr'));
  const hasTrack = routeNatures.some((n) => n.includes('chemin') || n.includes('sentier'));

  let roadAccess = 'none';
  if (hasPavedRoad) {
    roadAccess = 'paved';
    tags.push({ text: 'Accès route propre', cls: 'good' });
  } else if (hasGravelRoad) {
    roadAccess = 'gravel';
    tags.push({ text: 'Route empierrée', cls: 'good' });
  } else if (hasTrack) {
    roadAccess = 'track';
    tags.push({ text: 'Chemin (boue possible)', cls: 'warn' });
  } else {
    tags.push({ text: 'Accès difficile', cls: 'bad' });
  }

  // 4. Tranquillité (nombre de bâtiments)
  const bCount = buildings.length;
  if (bCount <= 3) {
    tags.push({ text: 'Très calme', cls: 'good' });
  } else if (bCount <= 12) {
    tags.push({ text: 'Calme', cls: 'good' });
  } else if (bCount <= 25) {
    tags.push({ text: 'Hameau proche', cls: 'warn' });
  } else {
    tags.push({ text: 'Zone habitée', cls: 'bad' });
  }

  const metrics = {
    inWater,
    inForest,
    inOrchardOrVine,
    nearForest,
    terrainType,
    roadAccess,
    bCount,
    distKm,
    maxMeters,
    comfortable,
  };

  return { tags, inWater, inForest, metrics };
}

const MODE_LABELS = {
  fiable: 'Plus fiable',
  proche: 'Plus proche',
  fun: 'Plus fun',
  haut: 'Plus haut',
};

function renderFilteredSpots() {
  if (!lastSpotSearch) return;
  const { originLat, originLon, analyzed } = lastSpotSearch;

  spotsListEl.innerHTML = '';
  spotLayerGroup.clearLayers();

  const eligible = analyzed.filter((s) => s.maxMeters >= minHeightFilter);

  if (eligible.length === 0) {
    spotsSummary.classList.remove('hidden');
    spotsSummary.innerHTML = `Aucun spot trouvé avec un plafond ≥ <strong>${minHeightFilter} m</strong> dans ce rayon. Essaie de baisser la hauteur souhaitée ou de relancer la recherche.`;
    return;
  }

  eligible.forEach((s) => {
    s.displayScore = computeModeScore(s, spotMode);
  });

  eligible.sort((a, b) => {
    if (a.context.inWater !== b.context.inWater) return a.context.inWater ? 1 : -1;
    if (spotMode === 'haut' && b.maxMeters !== a.maxMeters) return b.maxMeters - a.maxMeters;
    if (spotMode === 'proche' && Math.abs(a.distKm - b.distKm) > 0.3) return a.distKm - b.distKm;
    return b.displayScore - a.displayScore;
  });

  const chosen = eligible.slice(0, 4);
  const bounds = L.latLngBounds([[originLat, originLon]]);

  chosen.forEach((spot, idx) => {
    bounds.extend([spot.lat, spot.lon]);

    L.circle([spot.lat, spot.lon], {
      radius: 250,
      color: '#10b981',
      weight: idx === 0 ? 2 : 1,
      fillColor: '#10b981',
      fillOpacity: idx === 0 ? 0.14 : 0.06,
    }).addTo(spotLayerGroup);

    L.polyline(
      [
        [originLat, originLon],
        [spot.lat, spot.lon],
      ],
      {
        color: '#10b981',
        weight: idx === 0 ? 3 : 1.8,
        dashArray: '6, 8',
        opacity: idx === 0 ? 0.9 : 0.45,
      }
    ).addTo(spotLayerGroup);

    const pinIcon = L.divIcon({
      className: '',
      html: `<div class="spot-pin"><span>${idx + 1}</span></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 28],
    });

    const marker = L.marker([spot.lat, spot.lon], { icon: pinIcon })
      .bindTooltip(`#${idx + 1} — ★ ${spot.displayScore}/100 • ${spot.maxMeters} m (${spot.distKm.toFixed(1)} km)`)
      .addTo(spotLayerGroup);

    marker.on('click', () => inspectPoint(spot.lat, spot.lon, spot.label, true));

    const item = document.createElement('div');
    item.className = 'spot-item';
    const dir = bearingToCardinal(spot.bearing);
    const badgeText = spot.maxMeters === 120 ? '120 m libre' : `Max ${spot.maxMeters} m`;
    const gmapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${originLat.toFixed(6)},${originLon.toFixed(6)}&destination=${spot.lat.toFixed(6)},${spot.lon.toFixed(6)}`;
    const tagsHtml = spot.context.tags
      .map((t) => `<span class="ctx-tag ${t.cls}">${escapeHtml(t.text)}</span>`)
      .join('');

    item.innerHTML = `
      <div class="spot-top">
        <span class="spot-name">#${idx + 1} ${escapeHtml(spot.label)}</span>
        <span class="spot-score">★ ${spot.displayScore}/100</span>
      </div>
      <div class="spot-tags">${tagsHtml}</div>
      <div class="spot-meta">
        <span>${spot.distKm.toFixed(1)} km (${dir}) • ${badgeText}</span>
        <div class="spot-actions">
          <button type="button" class="link-btn sat-btn" title="Voir ce spot en vue satellite">Satellite</button>
          <a class="link-btn" href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Itinéraire ↗</a>
        </div>
      </div>
    `;

    item.querySelector('.sat-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      switchBasemap('ortho');
      map.flyTo([spot.lat, spot.lon], 16, { duration: 0.7 });
      inspectPoint(spot.lat, spot.lon, spot.label, false);
      if (window.innerWidth <= 768) setSidebarVisible(false);
    });

    item.addEventListener('click', () => {
      inspectPoint(spot.lat, spot.lon, spot.label, true);
    });

    spotsListEl.appendChild(item);
  });

  const isDesktop = window.innerWidth > 768;
  const sidebarOpen = !sidebar.classList.contains('collapsed');
  map.fitBounds(bounds, {
    paddingTopLeft: isDesktop && sidebarOpen ? [425, 45] : [40, 80],
    paddingBottomRight: !isDesktop && sidebarOpen ? [40, 260] : [45, 45],
    maxZoom: 14,
  });

  spotsSummary.classList.remove('hidden');
  const best = chosen[0];
  const hLabel = minHeightFilter <= 30 ? '≥ 30 m' : `≥ ${minHeightFilter} m`;
  let wxLine = '';
  if (lastSpotSearch.weather) {
    const w = lastSpotSearch.weather;
    wxLine = `<br>🌬️ Météo du secteur : <strong>${w.temp}°C</strong>, vent <strong>${w.wind10} km/h</strong> (rafales ${w.gusts} km/h)${w.sunset ? ` • coucher ${formatHm(w.sunset)}` : ''}`;
  }
  spotsSummary.innerHTML = `Filtre <strong>${MODE_LABELS[spotMode]}</strong> (${hLabel}) : meilleur spot à <strong>${best.distKm.toFixed(1)} km</strong> (${bearingToCardinal(best.bearing)}), plafond <strong>${best.maxMeters} m</strong>.${wxLine}`;
}

async function findSimplestSpots(originLat, originLon) {
  setSidebarVisible(true);
  switchTab('explore');
  spotsCard.classList.remove('hidden');
  spotsLoading.classList.remove('hidden');
  spotsLoadingText.textContent = 'Étape 1/2 : analyse des zones DGAC dans un rayon de 18 km...';
  spotsSummary.classList.add('hidden');
  spotsListEl.innerHTML = '';
  spotLayerGroup.clearLayers();

  try {
    const radiusKm = 18;
    const dLat = radiusKm / 111.0;
    const dLon = radiusKm / (111.0 * Math.cos((originLat * Math.PI) / 180));

    const features = await fetchRestrictionsInBBox(
      originLon - dLon,
      originLat - dLat,
      originLon + dLon,
      originLat + dLat
    );

    const radii = [0.5, 1.0, 1.8, 2.8, 4.0, 5.5, 7.5, 10.0, 13.0, 16.5];
    const candidates = [];

    for (const r of radii) {
      const steps = r <= 2 ? 24 : 36;
      for (let i = 0; i < steps; i++) {
        const bearing = (i * 360) / steps;
        const pt = offsetLatLon(originLat, originLon, r, bearing);
        const ev = evaluatePointAgainstFeatures(pt.lon, pt.lat, features);
        if (ev.maxMeters < minHeightFilter) continue;

        let comfortable = true;
        if (ev.maxMeters === 120) {
          for (let b = 0; b < 360; b += 90) {
            const marginPt = offsetLatLon(pt.lat, pt.lon, 0.15, b);
            if (evaluatePointAgainstFeatures(marginPt.lon, marginPt.lat, features).maxMeters < 120) {
              comfortable = false;
              break;
            }
          }
        }

        candidates.push({
          lat: pt.lat,
          lon: pt.lon,
          distKm: r,
          bearing,
          maxMeters: ev.maxMeters,
          comfortable,
        });
      }
      // Continuer jusqu'à avoir assez de variété (proches + zones 120m)
      const highSpots = candidates.filter((c) => c.maxMeters >= Math.max(120, minHeightFilter) && c.comfortable);
      if (highSpots.length >= 24 && r >= 5.5) break;
    }

    // Construire une shortlist variée : les plus proches + les plus hauts / libres
    const byDistance = [...candidates].sort((a, b) => a.distKm - b.distKm);
    const byAltitude = [...candidates].sort((a, b) => {
      if (b.maxMeters !== a.maxMeters) return b.maxMeters - a.maxMeters;
      if (b.comfortable !== a.comfortable) return (b.comfortable ? 1 : 0) - (a.comfortable ? 1 : 0);
      return a.distKm - b.distKm;
    });

    const shortlist = [];
    const addUnique = (list, limit) => {
      for (const c of list) {
        if (shortlist.length >= limit) break;
        const tooClose = shortlist.some(
          (existing) => haversineKm(existing.lat, existing.lon, c.lat, c.lon) < Math.max(0.9, c.distKm * 0.32)
        );
        if (!tooClose) shortlist.push(c);
      }
    };

    if (spotMode === 'proche') {
      addUnique(byDistance, 7);
      addUnique(byAltitude, 10);
    } else {
      addUnique(byAltitude, 7);
      addUnique(byDistance, 10);
    }

    if (shortlist.length === 0) {
      spotsLoading.classList.add('hidden');
      spotsSummary.classList.remove('hidden');
      spotsSummary.innerHTML = `Aucun spot avec un plafond ≥ <strong>${minHeightFilter} m</strong> trouvé dans un rayon de 18 km. Essaie une hauteur plus basse ou déplace la carte plus loin.`;
      return;
    }

    // Étape 2 : Analyse réelle du terrain par petits lots (évite le rate-limit 429 IGN)
    spotsLoadingText.textContent = `Étape 2/2 : analyse du terrain sur ${shortlist.length} spots (accès route, champs, calme)...`;
    const contexts = [];
    const batchSize = 3;
    for (let i = 0; i < shortlist.length; i += batchSize) {
      const batch = shortlist.slice(i, i + batchSize);
      const batchRes = await Promise.all(
        batch.map((s) => analyzeSpotContext(s.lat, s.lon, s.distKm, s.maxMeters, s.comfortable))
      );
      contexts.push(...batchRes);
      if (i + batchSize < shortlist.length) {
        await new Promise((r) => setTimeout(r, 150));
      }
    }

    shortlist.forEach((s, idx) => {
      s.context = contexts[idx];
    });

    // Géocodage inverse de la shortlist pour pouvoir switcher instantanément de filtre
    const labels = await Promise.all(shortlist.map((s) => reverseGeocode(s.lat, s.lon)));
    shortlist.forEach((s, idx) => {
      s.label = labels[idx] || `Spot #${idx + 1} (${bearingToCardinal(s.bearing)})`;
    });

    lastSpotSearch = { originLat, originLon, analyzed: shortlist, weather: await fetchWeatherAndSun(originLat, originLon) };
    spotsLoading.classList.add('hidden');
    renderFilteredSpots();
  } catch (err) {
    console.error(err);
    spotsLoading.classList.add('hidden');
    spotsSummary.classList.remove('hidden');
    spotsSummary.textContent = "Erreur lors de l'analyse des zones autour de ce point.";
  }
}

// Gestion des filtres Objectif & Hauteur
document.querySelectorAll('#modeChips .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    spotMode = btn.dataset.mode;
    document.querySelectorAll('#modeChips .chip').forEach((b) => b.classList.toggle('active', b === btn));
    updateFiltersSummary();
    if (lastSpotSearch && !spotsCard.classList.contains('hidden')) {
      renderFilteredSpots();
    }
  });
});

document.querySelectorAll('#heightChips .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    minHeightFilter = parseInt(btn.dataset.minHeight, 10);
    document.querySelectorAll('#heightChips .chip').forEach((b) => b.classList.toggle('active', b === btn));
    updateFiltersSummary();
    if (lastSpotSearch && !spotsCard.classList.contains('hidden')) {
      const hasMatches = lastSpotSearch.analyzed.some((s) => s.maxMeters >= minHeightFilter);
      if (hasMatches) {
        renderFilteredSpots();
      } else {
        findSimplestSpots(lastSpotSearch.originLat, lastSpotSearch.originLon);
      }
    }
  });
});

function triggerFindSpot() {
  if (selectedPoint) {
    findSimplestSpots(selectedPoint.lat, selectedPoint.lon);
  } else if (userLocation) {
    findSimplestSpots(userLocation.lat, userLocation.lon);
  } else {
    // Utiliser le centre de la carte ou proposer la géolocalisation
    const c = map.getCenter();
    if (map.getZoom() < 10) {
      locateUser((lat, lon) => findSimplestSpots(lat, lon));
    } else {
      findSimplestSpots(c.lat, c.lng);
    }
  }
}

findSpotBtn.addEventListener('click', triggerFindSpot);
findSpotFromPointBtn.addEventListener('click', () => {
  if (selectedPoint) findSimplestSpots(selectedPoint.lat, selectedPoint.lon);
});

closeSpotsBtn.addEventListener('click', () => {
  spotsCard.classList.add('hidden');
  spotLayerGroup.clearLayers();
});

// --- Favoris (localStorage) ---
function loadFavorites() {
  try {
    return JSON.parse(localStorage.getItem('dronemap_favorites_v1') || '[]');
  } catch {
    return [];
  }
}

function saveFavorites() {
  localStorage.setItem('dronemap_favorites_v1', JSON.stringify(favorites));
}

function isCurrentPointFavorite() {
  if (!selectedPoint) return false;
  return favorites.some(
    (f) => Math.abs(f.lat - selectedPoint.lat) < 0.0002 && Math.abs(f.lon - selectedPoint.lon) < 0.0002
  );
}

function updateFavoriteButtonState() {
  saveFavoriteBtn.classList.toggle('saved', isCurrentPointFavorite());
}

function renderFavorites() {
  if (favoritesCount) favoritesCount.textContent = favorites.length;
  if (favoritesEmpty) favoritesEmpty.classList.toggle('hidden', favorites.length > 0);
  favoritesListEl.innerHTML = '';

  favorites.forEach((fav, idx) => {
    const div = document.createElement('div');
    div.className = 'spot-item';
    const noteHtml = fav.note ? `<div class="fav-note">${escapeHtml(fav.note)}</div>` : '';
    div.innerHTML = `
      <div class="spot-top">
        <span class="spot-name">${escapeHtml(fav.label)}</span>
        <div class="fav-actions">
          <button type="button" class="fav-remove fav-note-btn" title="Ajouter ou modifier une note sur ce spot" aria-label="Modifier la note du spot">✏️</button>
          <button type="button" class="fav-remove fav-del-btn" title="Retirer des favoris" aria-label="Retirer des favoris">&times;</button>
        </div>
      </div>
      ${noteHtml}
      <div class="spot-meta">
        <span>${fav.maxMeters === 120 ? 'Zone libre 120 m' : fav.maxMeters === 0 ? 'Vol interdit' : `Max ${fav.maxMeters} m`}</span>
        <span>${fav.lat.toFixed(4)}, ${fav.lon.toFixed(4)}</span>
      </div>
    `;

    div.querySelector('.fav-note-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const updated = window.prompt('Note perso pour ce spot (ex : parking facile, pré sec) :', fav.note || '');
      if (updated === null) return;
      fav.note = updated.trim();
      saveFavorites();
      renderFavorites();
    });

    div.querySelector('.fav-del-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      if (!window.confirm(`Retirer « ${fav.label} » de vos favoris ?`)) return;
      favorites.splice(idx, 1);
      saveFavorites();
      renderFavorites();
      updateFavoriteButtonState();
    });

    div.addEventListener('click', () => {
      inspectPoint(fav.lat, fav.lon, fav.label, true);
    });

    favoritesListEl.appendChild(div);
  });
}

saveFavoriteBtn.addEventListener('click', () => {
  if (!selectedPoint) return;
  const idx = favorites.findIndex(
    (f) => Math.abs(f.lat - selectedPoint.lat) < 0.0002 && Math.abs(f.lon - selectedPoint.lon) < 0.0002
  );
  if (idx >= 0) {
    favorites.splice(idx, 1);
    showToast('Retiré des favoris.');
  } else {
    favorites.unshift({
      lat: selectedPoint.lat,
      lon: selectedPoint.lon,
      label: selectedPoint.label,
      maxMeters: selectedPoint.maxMeters,
    });
    showToast('Spot enregistré dans vos favoris !');
  }
  saveFavorites();
  renderFavorites();
  updateFavoriteButtonState();
});

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Initialisation des favoris, classe de drone, lien partagé (?lat=&lon=) et géolocalisation si déjà autorisée
renderFavorites();
syncDroneClassChips();
updateFiltersSummary();
renderDroneClassRule();
if (spotMoreDetails && window.innerWidth > 768) {
  spotMoreDetails.open = true;
}

const urlParams = new URLSearchParams(window.location.search);
const sharedLat = parseFloat(urlParams.get('lat'));
const sharedLon = parseFloat(urlParams.get('lon'));
if (Number.isFinite(sharedLat) && Number.isFinite(sharedLon) && Math.abs(sharedLat) <= 90 && Math.abs(sharedLon) <= 180) {
  map.setView([sharedLat, sharedLon], 14);
  inspectPoint(sharedLat, sharedLon, null, false);
} else if (navigator.permissions?.query) {
  navigator.permissions
    .query({ name: 'geolocation' })
    .then((status) => {
      if (status.state === 'granted') {
        locateUser(null, true);
      }
    })
    .catch(() => {});
}

// Enregistrement du Service Worker PWA après le chargement pour ouverture rapide hors-ligne
if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
