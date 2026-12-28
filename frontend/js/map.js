/**
 * AgriConnect — Live Agricultural Map Engine (Google + Leaflet hybrid)
 * Features:
 *  - Google Maps tiles (Road / Satellite / Terrain) + OpenStreetMap fallback
 *  - Live registered user pins (Farmers 🌾, Workers 👨‍🌾, Consumers 🛒, Producers 🏭)
 *  - Role-specific coloured map markers with popup cards
 *  - "💬 Chat Now" button in each popup (links to chat.html)
 *  - Live counter badge showing registered users
 *  - Auto-refresh every 30 seconds
 *  - City zoom + GPS locate-me
 *  - Automatic resize invalidation for crisp tile rendering
 */

var API_BASE = window.API_BASE || (
  window.location.protocol.startsWith('http') && window.location.port === '5000'
    ? `${window.location.origin}/api`
    : 'http://localhost:5000/api'
);

class AgriMap {
  constructor(mapContainerId, options = {}) {
    this.containerId = mapContainerId;
    this.options = {
      defaultCenter: [20.5937, 78.9629], // Centre of India
      defaultZoom: 5,
      ...options,
    };
    this.map = null;
    this.markersGroup = null;
    this.locationsData = [];
    this.activeFilter = 'all';
    this.currentTileLayer = null;
    this._refreshTimer = null;

    this.init();
    window.addEventListener('agri:langchange', () => {
      this._updateCounter();
      this.renderMarkers(this.activeFilter);
    });
  }

  _t(key, vars) {
    return window.AgriI18n ? window.AgriI18n.t(key, vars) : key;
  }

  _tv(type, val) {
    return window.AgriI18n ? window.AgriI18n.translateValue(type, val) : val;
  }

  async init() {
    const container = document.getElementById(this.containerId);
    if (!container) {
      console.warn(`[AgriMap] Container #${this.containerId} not found.`);
      return;
    }

    if (typeof L === 'undefined') {
      console.warn('[AgriMap] Leaflet library not loaded yet. Retrying in 500ms...');
      setTimeout(() => this.init(), 500);
      return;
    }

    try {
      this.map = L.map(this.containerId, {
        zoomControl: true,
        scrollWheelZoom: true,
      }).setView(this.options.defaultCenter, this.options.defaultZoom);

      // Google Maps Tile Layers (mt1.google.com public tiles) + OSM
      this.tileLayers = {
        roadmap: L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
          maxZoom: 20,
          attribution: '&copy; Google Maps',
        }),
        satellite: L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
          maxZoom: 20,
          attribution: '&copy; Google Satellite Imagery',
        }),
        terrain: L.tileLayer('https://mt1.google.com/vt/lyrs=p&x={x}&y={y}&z={z}', {
          maxZoom: 20,
          attribution: '&copy; Google Terrain Maps',
        }),
        osm: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors',
        }),
      };

      // Default to Google Maps Roadmap
      this.tileLayers.roadmap.addTo(this.map);
      this.currentTileLayer = this.tileLayers.roadmap;

      this.markersGroup = L.layerGroup().addTo(this.map);

      // Invalidate size once DOM stabilizes so tiles render completely without grey gaps
      setTimeout(() => {
        if (this.map) this.map.invalidateSize();
      }, 300);

      window.addEventListener('resize', () => {
        if (this.map) this.map.invalidateSize();
      });

      // Initial load of markers
      await this.fetchAndRenderLocations();

      // Auto-refresh every 30 seconds for live updates
      if (this._refreshTimer) clearInterval(this._refreshTimer);
      this._refreshTimer = setInterval(() => this.fetchAndRenderLocations(this.activeFilter), 30000);
    } catch (err) {
      console.error('[AgriMap] Initialization error:', err);
    }
  }

  switchLayer(type) {
    if (!this.map || !this.tileLayers || !this.tileLayers[type]) return;
    try {
      if (this.currentTileLayer) this.map.removeLayer(this.currentTileLayer);
      this.tileLayers[type].addTo(this.map);
      this.currentTileLayer = this.tileLayers[type];
      this.map.invalidateSize();
    } catch (e) {
      console.warn('[AgriMap] Layer switch error:', e);
    }
  }

  async fetchAndRenderLocations(filterRole = 'all') {
    this.activeFilter = filterRole;
    try {
      const res = await fetch(`${API_BASE}/locations`);
      const json = await res.json();
      if (!json.success) throw new Error('API returned failure');

      this.locationsData = json.data?.locations || [];
      this.renderMarkers(filterRole);
      this._updateCounter();
    } catch (err) {
      console.warn('[AgriMap] Could not load locations from API:', err.message);
      this.locationsData = [];
      this.renderMarkers(this.activeFilter);
      this._updateCounter();
    }
  }

  _updateCounter() {
    const el = document.getElementById('map-user-count');
    if (!el) return;
    const counts = { farmer: 0, worker: 0, consumer: 0, producer: 0 };
    this.locationsData.forEach(l => { if (counts[l.role] !== undefined) counts[l.role]++; });
    el.innerHTML = `
      <span style="color:#2e7d32">🌾 ${counts.farmer} ${this._t('common.farmers')}</span>
      <span style="color:#e65100">👨‍🌾 ${counts.worker} ${this._t('common.workers')}</span>
      <span style="color:#1565c0">🛒 ${counts.consumer} ${this._t('common.consumers')}</span>
      <span style="color:#7b1fa2">🏭 ${counts.producer} ${this._t('common.producers')}</span>`;
  }

  renderMarkers(filterRole = 'all') {
    if (!this.markersGroup || !this.map) return;
    this.markersGroup.clearLayers();

    const isLoggedIn = !!localStorage.getItem('agri_token');
    const items = filterRole === 'all'
      ? this.locationsData
      : this.locationsData.filter(item => item.role === filterRole);

    items.forEach(loc => {
      if (!loc.lat || !loc.lng) return;

      const pinColors = {
        farmer:   '#2e7d32',
        worker:   '#e65100',
        consumer: '#1565c0',
        producer: '#7b1fa2',
      };
      const pinColor = pinColors[loc.role] || '#2e7d32';
      const iconEmoji = loc.icon || (loc.role === 'farmer' ? '🌾' : loc.role === 'worker' ? '👨‍🌾' : loc.role === 'producer' ? '🏭' : '🛒');

      const customIcon = L.divIcon({
        className: 'custom-map-pin',
        html: `<div style="
          background:${pinColor};
          width:36px;height:36px;border-radius:50% 50% 50% 0;
          transform:rotate(-45deg);border:3px solid #fff;
          box-shadow:0 3px 12px rgba(0,0,0,0.35);
          display:flex;align-items:center;justify-content:center;cursor:pointer;">
          <span style="transform:rotate(45deg);font-size:16px;line-height:1">${iconEmoji}</span>
        </div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -38],
      });

      const marker = L.marker([loc.lat, loc.lng], { icon: customIcon });

      // Chat button
      const chatBtn = isLoggedIn
        ? `<a href="chat.html?chatWith=${loc.id}" class="btn btn-primary btn-sm" style="display:inline-flex;align-items:center;gap:5px;padding:6px 14px;font-size:12px;text-decoration:none;border-radius:20px;">
            ${this._t('common.chatNow')}
           </a>`
        : `<a href="login.html" class="btn btn-outline btn-sm" style="display:inline-flex;align-items:center;gap:5px;padding:6px 14px;font-size:12px;text-decoration:none;border-radius:20px;">
            ${this._t('common.loginToChat')}
           </a>`;

      let popupContent = '';
      const cityLabel = this._tv('city', loc.city || '');

      if (loc.role === 'farmer') {
        popupContent = `
          <div class="map-popup-card">
            <div class="popup-header" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
              <span class="badge badge-green" style="font-size:11px;padding:3px 8px;border-radius:12px">${this._t('map.badgeFarmer')}</span>
              <span class="popup-city" style="font-size:12px;color:var(--text-muted)"><i class="fas fa-map-marker-alt"></i> ${cityLabel}</span>
            </div>
            <div class="popup-name" style="font-weight:800;font-size:15px;color:var(--text);margin-bottom:4px">${loc.name}</div>
            <div class="popup-meta" style="font-size:12px;color:var(--text-muted)">${this._t('map.farmLand')} <strong style="color:var(--text)">${loc.farmSize || '10+ Acres'}</strong></div>
            <div class="popup-meta" style="font-size:12px;color:var(--text-muted);margin-bottom:6px">${this._t('map.crops')} <strong style="color:var(--text)">${(loc.cropsGrown || ['Wheat', 'Vegetables']).join(', ')}</strong></div>
            ${loc.items && loc.items.length > 0 ? `
              <div class="popup-items" style="background:#f9fbf9;padding:6px 8px;border-radius:8px;margin:6px 0">
                <div style="font-size:11px;font-weight:700;color:var(--primary);margin-bottom:4px">${this._t('map.freshProduceAvail')}</div>
                ${loc.items.map(p => `
                  <div style="display:flex;justify-content:space-between;font-size:12px;padding:2px 0;border-bottom:1px dashed #eee">
                    <span>${p.title}</span>
                    <strong style="color:var(--primary)">₹${p.price}/${this._tv('unit', p.unit)}</strong>
                  </div>`).join('')}
              </div>` : ''}
            <div style="margin-top:10px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
              <a href="products.html" class="btn btn-outline btn-sm" style="padding:6px 12px;font-size:12px;text-decoration:none;border-radius:20px">${this._t('common.viewProduce')}</a>
              ${chatBtn}
            </div>
          </div>`;

      } else if (loc.role === 'worker') {
        popupContent = `
          <div class="map-popup-card">
            <div class="popup-header" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
              <span class="badge badge-amber" style="font-size:11px;padding:3px 8px;border-radius:12px">${this._t('map.badgeWorker')}</span>
              <span class="popup-city" style="font-size:12px;color:var(--text-muted)"><i class="fas fa-map-marker-alt"></i> ${cityLabel}</span>
            </div>
            <div class="popup-name" style="font-weight:800;font-size:15px;color:var(--text);margin-bottom:2px">${loc.name}</div>
            <div class="popup-sub" style="color:var(--accent);font-weight:700;font-size:12px;margin-bottom:4px">${loc.title || this._t('map.defaultWorkerTitle')}</div>
            <div class="popup-rate" style="font-size:16px;font-weight:800;color:var(--primary);margin:4px 0">₹${loc.dailyRate} / ${this._t('common.day')}</div>
            <div class="popup-meta" style="font-size:12px;color:var(--text-muted);margin-bottom:8px">${this._t('map.experience')} <strong style="color:var(--text)">${loc.experience || '5+ Years'}</strong></div>
            <div style="margin-top:10px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
              <button class="btn btn-accent btn-sm" style="padding:6px 14px;font-size:12px;border-radius:20px" onclick="if(typeof openHireModal==='function') openHireModal('${loc.id}', '${loc.title || 'Farm Worker'}', ${loc.dailyRate})">
                ${this._t('common.hireWorker')}
              </button>
              ${chatBtn}
            </div>
          </div>`;

      } else if (loc.role === 'producer') {
        popupContent = `
          <div class="map-popup-card">
            <div class="popup-header" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
              <span class="badge" style="background:#f3e5f5;color:#7b1fa2;font-size:11px;padding:3px 8px;border-radius:12px">${this._t('map.badgeProducer')}</span>
              <span class="popup-city" style="font-size:12px;color:var(--text-muted)"><i class="fas fa-map-marker-alt"></i> ${cityLabel}</span>
            </div>
            <div class="popup-name" style="font-weight:800;font-size:15px;color:var(--text);margin-bottom:4px">${loc.name}</div>
            <div class="popup-meta" style="font-size:12px;color:var(--text-muted)"><strong>${loc.companyName || this._t('map.defaultCompany')}</strong></div>
            <div style="font-size:12px;color:var(--text-muted);margin:4px 0 6px">${this._t('map.producerDesc')}</div>
            ${loc.items && loc.items.length > 0 ? `
              <div class="popup-items" style="background:#faf5ff;padding:6px 8px;border-radius:8px;margin:6px 0">
                <div style="font-size:11px;font-weight:700;color:#6A1B9A;margin-bottom:4px">${this._t('map.freshProduceAvail')}</div>
                ${loc.items.map(p => `
                  <div style="display:flex;justify-content:space-between;font-size:12px;padding:2px 0;border-bottom:1px dashed #eee">
                    <span>${p.title}</span>
                    <strong style="color:#6A1B9A">₹${p.price}/${this._tv('unit', p.unit)}</strong>
                  </div>`).join('')}
              </div>` : ''}
            <div style="margin-top:10px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
              ${loc.items && loc.items.length > 0 ? `<a href="products.html" class="btn btn-outline btn-sm" style="padding:6px 12px;font-size:12px;text-decoration:none;border-radius:20px">${this._t('common.viewProduce')}</a>` : ''}
              ${chatBtn}
            </div>
          </div>`;

      } else {
        popupContent = `
          <div class="map-popup-card">
            <div class="popup-header" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
              <span class="badge badge-blue" style="font-size:11px;padding:3px 8px;border-radius:12px">${this._t('map.badgeConsumer')}</span>
              <span class="popup-city" style="font-size:12px;color:var(--text-muted)"><i class="fas fa-map-marker-alt"></i> ${cityLabel}</span>
            </div>
            <div class="popup-name" style="font-weight:800;font-size:15px;color:var(--text);margin-bottom:4px">${loc.name}</div>
            <div class="popup-meta" style="font-size:12px;color:var(--text-muted)"><strong>${loc.companyName || this._t('map.defaultConsumer')}</strong></div>
            <div style="font-size:12px;color:var(--text-muted);margin:4px 0 10px">${this._t('map.consumerDesc')}</div>
            <div style="margin-top:10px">${chatBtn}</div>
          </div>`;
      }

      marker.bindPopup(popupContent, { maxWidth: 300 });
      this.markersGroup.addLayer(marker);
    });
  }

  zoomToCity(cityName) {
    if (!cityName) return;
    const cityCoords = {
      chikkamagaluru: [13.3161, 75.7720],
      chikamagaluru:  [13.3161, 75.7720],
      chikmagalur:    [13.3161, 75.7720],
      shivamogga:     [13.9299, 75.5681],
      shimoga:        [13.9299, 75.5681],
      mandya:         [12.5244, 76.8958],
      mysuru:         [12.2958, 76.6394],
      mysore:         [12.2958, 76.6394],
      hubballi:       [15.3647, 75.1240],
      hubli:          [15.3647, 75.1240],
      belagavi:       [15.8497, 74.4977],
      belgaum:        [15.8497, 74.4977],
      bengaluru:      [12.9716, 77.5946],
      hassan:         [13.0033, 76.1004],
      tumakuru:       [13.3379, 77.1173],
      davanagere:     [14.4644, 75.9218],
      mangaluru:      [12.9141, 74.8560],
      udupi:          [13.3409, 74.7421],
      kalaburagi:     [17.3297, 76.8343],
      pune:           [18.5204, 73.8567],
      nashik:         [19.9975, 73.7898],
      ludhiana:       [30.9010, 75.8573],
      indore:         [22.7196, 75.8577],
      mumbai:         [19.0760, 72.8777],
      ahmedabad:      [23.0225, 72.5714],
      delhi:          [28.6139, 77.2090],
      kolkata:        [22.5726, 88.3639],
      hyderabad:      [17.3850, 78.4867],
      jaipur:         [26.9124, 75.7873],
      amritsar:       [31.6340, 74.8723],
    };
    const key = cityName.toLowerCase().trim();
    let coords = cityCoords[key];
    if (!coords) {
      const match = this.locationsData.find(l => (l.city || '').toLowerCase().includes(key));
      if (match) coords = [match.lat, match.lng];
    }
    if (coords && this.map) {
      this.map.flyTo(coords, 11, { duration: 1.2 });
    }
  }

  locateUser() {
    if (!navigator.geolocation || !this.map) {
      if (typeof agriToast === 'function') agriToast(this._t('map.geoUnsupported'), 'warning');
      return;
    }
    if (typeof agriToast === 'function') agriToast(this._t('map.detectingGps'), 'info');
    navigator.geolocation.getCurrentPosition(
      pos => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        this.map.flyTo([lat, lng], 13);

        const userPin = L.divIcon({
          className: 'user-location-pin',
          html: `<div style="background:#2979FF;width:20px;height:20px;border-radius:50%;border:3px solid white;box-shadow:0 0 12px #2979FF"></div>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });
        L.marker([lat, lng], { icon: userPin }).addTo(this.map)
          .bindPopup(this._t('map.youAreHere'))
          .openPopup();
      },
      () => {
        if (typeof agriToast === 'function') agriToast(this._t('map.gpsFailed'), 'warning');
        this.zoomToCity('Chikkamagaluru');
      }
    );
  }
}

// Attach globally
window.AgriMap = AgriMap;
