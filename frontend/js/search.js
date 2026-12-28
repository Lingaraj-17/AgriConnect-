/**
 * AgriConnect — Unified Client Engine
 * AI Search, Weather Widget, AgriBot AI Assistant & Modal Handlers
 */

// Dynamically determine API base URL (works for localhost, 127.0.0.1, Live Server, or remote deployment)
var API_BASE = window.API_BASE || (
  window.location.protocol.startsWith('http') && window.location.port === '5000'
    ? `${window.location.origin}/api`
    : 'http://localhost:5000/api'
);

function _t(key, vars) {
  return window.AgriI18n ? window.AgriI18n.t(key, vars) : key;
}

function _tv(type, val) {
  return window.AgriI18n ? window.AgriI18n.translateValue(type, val) : val;
}

function _lang() {
  return window.AgriI18n ? window.AgriI18n.getLang() : 'en';
}

function _escapeAttr(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Track active weather widgets so switching language refreshes them automatically
const _activeWeatherWidgets = new Map();

// ── AgriSearch Component ──────────────────────────────────────────
class AgriSearch {
  constructor(containerId, options = {}) {
    this.container = document.getElementById(containerId);
    if (!this.container) return;
    this.options = {
      showResults: true,
      onResult: null,
      placeholderKey: 'search.heroPlaceholder',
      placeholder: null,
      ...options,
    };
    this.debounceTimer = null;
    this.activeTab = 'all';
    this.render();
    this.bindEvents();

    window.addEventListener('agri:langchange', () => {
      this.applyLanguage();
    });
  }

  getPlaceholder() {
    if (this.options.placeholderKey && window.AgriI18n) {
      return _t(this.options.placeholderKey);
    }
    return this.options.placeholder || _t('search.heroPlaceholder');
  }

  render() {
    this.container.innerHTML = `
      <div class="ai-search-wrapper">
        <div class="ai-search-bar">
          <span class="ai-badge"><span class="ai-dot"></span><span id="agri-search-badge-${this.container.id}">${_t('search.badge')}</span></span>
          <input class="ai-search-input" id="agri-search-input-${this.container.id}" type="text"
            placeholder="${_escapeAttr(this.getPlaceholder())}" autocomplete="off" />
          <button class="ai-search-btn" id="agri-search-btn-${this.container.id}">
            <i class="fas fa-search"></i> ${_t('common.search')}
          </button>
        </div>
        <div class="ai-suggestions" id="agri-suggestions-${this.container.id}"></div>
      </div>
      ${this.options.showResults ? `
      <div class="ai-results-panel" id="agri-results-panel-${this.container.id}">
        <div class="ai-results-header">
          <div class="ai-summary-box">
            <span class="ai-summary-icon">🤖</span>
            <span class="ai-summary-text" id="agri-ai-summary-${this.container.id}">${_t('search.ready')}</span>
          </div>
          <span class="ai-results-count" id="agri-results-count-${this.container.id}"></span>
        </div>
        <div class="ai-suggestions-chips" id="agri-chips-${this.container.id}"></div>
        <div class="results-tabs">
          <div class="results-tab active" data-tab="all">${_t('search.tabAll')}</div>
          <div class="results-tab" data-tab="products">${_t('search.tabProducts')}</div>
          <div class="results-tab" data-tab="workers">${_t('search.tabWorkers')}</div>
        </div>
        <div id="agri-results-body-${this.container.id}"></div>
      </div>` : ''}
    `;

    this.badge   = document.getElementById(`agri-search-badge-${this.container.id}`);
    this.input   = document.getElementById(`agri-search-input-${this.container.id}`);
    this.btn     = document.getElementById(`agri-search-btn-${this.container.id}`);
    this.sugg    = document.getElementById(`agri-suggestions-${this.container.id}`);
    this.panel   = document.getElementById(`agri-results-panel-${this.container.id}`);
    this.summary = document.getElementById(`agri-ai-summary-${this.container.id}`);
    this.count   = document.getElementById(`agri-results-count-${this.container.id}`);
    this.chips   = document.getElementById(`agri-chips-${this.container.id}`);
    this.body    = document.getElementById(`agri-results-body-${this.container.id}`);
  }

  applyLanguage() {
    if (this.badge) this.badge.textContent = _t('search.badge');
    if (this.input) this.input.placeholder = this.getPlaceholder();
    if (this.btn && !this.btn.disabled) {
      this.btn.innerHTML = `<i class="fas fa-search"></i> ${_t('common.search')}`;
    }
    if (this.panel) {
      const tabAll = this.panel.querySelector('.results-tab[data-tab="all"]');
      const tabProducts = this.panel.querySelector('.results-tab[data-tab="products"]');
      const tabWorkers = this.panel.querySelector('.results-tab[data-tab="workers"]');
      if (tabAll) tabAll.textContent = _t('search.tabAll');
      if (tabProducts) tabProducts.textContent = _t('search.tabProducts');
      if (tabWorkers) tabWorkers.textContent = _t('search.tabWorkers');
      if (!this._lastResults && this.summary) {
        this.summary.textContent = _t('search.ready');
      } else if (this._lastResults) {
        if (this.count) this.count.textContent = _t('common.resultsCount', { n: this._lastResults.totalCount });
        this.renderResults(this._lastResults, this.activeTab);
      }
    }
  }

  bindEvents() {
    this.input.addEventListener('input', () => {
      clearTimeout(this.debounceTimer);
      const q = this.input.value.trim();
      if (q.length < 2) { this.closeSuggestions(); return; }
      this.debounceTimer = setTimeout(() => this.fetchSuggestions(q), 250);
    });

    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.search(); });
    this.btn.addEventListener('click', () => this.search());

    document.addEventListener('click', (e) => {
      if (!this.container.contains(e.target)) this.closeSuggestions();
    });

    if (this.panel) {
      this.panel.querySelectorAll('.results-tab').forEach(tab => {
        tab.addEventListener('click', () => {
          this.panel.querySelectorAll('.results-tab').forEach(t => t.classList.remove('active'));
          tab.classList.add('active');
          this.activeTab = tab.dataset.tab;
          this.renderResults(this._lastResults, this.activeTab);
        });
      });
    }
  }

  async fetchSuggestions(q) {
    try {
      const res = await fetch(`${API_BASE}/search/suggestions?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!data.data || data.data.length === 0) { this.closeSuggestions(); return; }
      this.sugg.innerHTML = data.data.map(s => `
        <div class="suggestion-item" data-label="${_escapeAttr(s.label)}">
          <div class="suggestion-icon ${s.type}">${s.type === 'product' ? this.categoryEmoji(s.category) : '👨‍🌾'}</div>
          <div class="suggestion-text">
            <div class="suggestion-label">${_escapeAttr(s.label)}</div>
            <div class="suggestion-category">${_escapeAttr(s.type === 'product' ? _tv('category', s.category) : _tv('serviceType', s.category))}</div>
          </div>
          <span class="suggestion-type-badge ${s.type}">${s.type === 'product' ? _t('common.products') : _t('common.workers')}</span>
        </div>
      `).join('');

      this.sugg.querySelectorAll('.suggestion-item').forEach(item => {
        item.addEventListener('click', () => {
          this.input.value = item.dataset.label;
          this.closeSuggestions();
          this.search();
        });
      });
      this.sugg.classList.add('open');
    } catch {
      this.closeSuggestions();
    }
  }

  async search() {
    const q = this.input.value.trim();
    if (!q) return;
    this.closeSuggestions();
    this.setLoading(true);

    const userRole = localStorage.getItem('agri_role') || 'consumer';

    try {
      const res = await fetch(`${API_BASE}/search/ai-search`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(localStorage.getItem('agri_token') && { Authorization: `Bearer ${localStorage.getItem('agri_token')}` }),
        },
        body: JSON.stringify({ query: q, userRole, limit: 20, lang: _lang() }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Search failed');

      this._lastResults = data.data;

      if (this.options.onResult) {
        this.options.onResult(data.data);
      } else {
        this.displayResults(data.data);
      }
    } catch (err) {
      if (this.summary) this.summary.textContent = _t('search.unavailable');
      agriToast(`${_t('common.search')}: ${err.message}`, 'warning');
    } finally {
      this.setLoading(false);
    }
  }

  displayResults(data) {
    if (!this.panel) return;
    this.panel.classList.add('visible');
    this.summary.textContent = data.aiSummary || _t('common.resultsCount', { n: data.totalCount });
    this.count.textContent   = _t('common.resultsCount', { n: data.totalCount });

    if (data.aiSuggestions && data.aiSuggestions.length > 0) {
      this.chips.innerHTML = '';
      data.aiSuggestions.forEach(s => {
        const chip = document.createElement('span');
        chip.className = 'ai-chip';
        chip.textContent = s;
        chip.addEventListener('click', () => {
          this.input.value = s;
          this.search();
        });
        this.chips.appendChild(chip);
      });
    } else {
      this.chips.innerHTML = '';
    }

    this.renderResults(data, this.activeTab || 'all');
  }

  renderResults(data, tab = 'all') {
    if (!this.body || !data) return;
    const showProducts = tab === 'all' || tab === 'products';
    const showWorkers  = tab === 'all' || tab === 'workers';
    let html = '';

    if (showProducts && data.products && data.products.length > 0) {
      if (tab === 'all') html += `<h3 style="font-size:16px;font-weight:700;margin-bottom:14px;color:var(--primary)">${_t('common.farmProduceCount', { n: data.products.length })}</h3>`;
      html += `<div class="card-grid">`;
      html += data.products.map(p => `
        <div class="product-card">
          <div class="card-img">
            ${this.categoryEmoji(p.category)}
            <span class="card-category-badge">${_tv('category', p.category)}</span>
            ${p.isOrganic ? `<span class="card-organic-badge">🌱 ${_t('common.organic')}</span>` : ''}
          </div>
          <div class="card-body">
            <div class="card-title">${_escapeAttr(p.title)}</div>
            <div class="card-desc">${_escapeAttr((p.description || '').substring(0, 75))}...</div>
            <div class="card-price">₹${p.price.toLocaleString('en-IN')} <span>/${_tv('unit', p.unit)}</span></div>
            <div class="card-meta">
              <span><i class="fas fa-map-marker-alt"></i> ${_escapeAttr(_tv('city', p.location?.city || '') || _t('common.india'))}</span>
              <span><i class="fas fa-star" style="color:#FFB300"></i> ${p.rating || 4.8}</span>
            </div>
            <button class="btn btn-primary btn-sm" style="margin-top:14px;width:100%" data-buy-id="${_escapeAttr(p._id)}" data-buy-title="${_escapeAttr(p.title)}" data-buy-price="${p.price}" data-buy-unit="${_escapeAttr(p.unit)}">
              ${_t('common.buyDirectly')}
            </button>
          </div>
        </div>
      `).join('');
      html += `</div>`;
    }

    if (showWorkers && data.workers && data.workers.length > 0) {
      if (tab === 'all') html += `<h3 style="font-size:16px;font-weight:700;margin:24px 0 14px;color:var(--accent)">${_t('common.agriWorkersCount', { n: data.workers.length })}</h3>`;
      html += data.workers.map(w => `
        <div class="worker-card" style="margin-bottom:14px">
          <div class="worker-avatar">${(w.worker?.name || w.title || 'W')[0].toUpperCase()}</div>
          <div class="worker-info">
            <div class="worker-name">${_escapeAttr(w.title)}</div>
            <div class="worker-service">${_t('common.specialist', { type: _tv('serviceType', w.serviceType) })}</div>
            <div class="worker-rate">₹${w.dailyRate}/${_t('common.day')}</div>
            <div class="worker-desc">${_escapeAttr((w.description || '').substring(0, 90))}...</div>
            <div class="worker-skills">
              ${(w.skills || []).map(s => `<span class="skill-tag">${_escapeAttr(s)}</span>`).join('')}
            </div>
          </div>
          <div style="text-align:right">
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px">
              <i class="fas fa-map-marker-alt"></i> ${_escapeAttr(_tv('city', w.location?.city || '') || _t('common.india'))}
            </div>
            <button class="btn btn-accent btn-sm" data-hire-id="${_escapeAttr(w._id)}" data-hire-title="${_escapeAttr(w.title)}" data-hire-rate="${w.dailyRate}">
              ${_t('common.hireWorker')}
            </button>
          </div>
        </div>
      `).join('');
    }

    if (!data.products?.length && !data.workers?.length) {
      html = `
        <div style="text-align:center;padding:40px;color:var(--text-muted)">
          <div style="font-size:52px;margin-bottom:12px">🌾</div>
          <h4 style="font-size:16px;font-weight:700">${_t('common.noDirectMatches')}</h4>
          <p style="font-size:13px;margin-top:4px">${_t('common.tryKeywords')}</p>
        </div>`;
    }

    this.body.innerHTML = html;

    this.body.querySelectorAll('[data-buy-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        openBuyModal(btn.dataset.buyId, btn.dataset.buyTitle, Number(btn.dataset.buyPrice), btn.dataset.buyUnit);
      });
    });
    this.body.querySelectorAll('[data-hire-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        openHireModal(btn.dataset.hireId, btn.dataset.hireTitle, Number(btn.dataset.hireRate));
      });
    });
  }

  setLoading(state) {
    this.btn.innerHTML = state
      ? `<span style="display:inline-block;width:16px;height:16px;border:2px solid rgba(255,255,255,0.4);border-top-color:white;border-radius:50%;animation:spin 0.8s linear infinite"></span> ${_t('common.searching')}`
      : `<i class="fas fa-search"></i> ${_t('common.search')}`;
    this.btn.disabled = state;
    if (state && this.panel) {
      this.panel.classList.add('visible');
      this.summary.textContent = _t('search.analyzing');
      this.body.innerHTML = `<div style="text-align:center;padding:36px"><div style="display:inline-block;width:24px;height:24px;border:3px solid #C8E6C9;border-top-color:var(--primary);border-radius:50%;animation:spin 0.8s linear infinite"></div></div>`;
    }
  }

  closeSuggestions() {
    if (this.sugg) {
      this.sugg.classList.remove('open');
      this.sugg.innerHTML = '';
    }
  }

  categoryEmoji(cat) {
    return { crops: '🌾', fruits: '🍎', vegetables: '🥦', nuts: '🥜' }[cat] || '🌱';
  }
}

// ── Toast Alerts ──────────────────────────────────────────────────
function agriToast(msg, type = 'success', duration = 3500) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span style="font-size:18px">${icons[type] || 'ℹ️'}</span><span style="font-size:14px;font-weight:500">${msg}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100px)';
    toast.style.transition = '0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ── Weather Loader ────────────────────────────────────────────────
async function loadWeatherWidget(containerId, city = 'Chikkamagaluru') {
  const el = document.getElementById(containerId);
  if (!el) return;
  _activeWeatherWidgets.set(containerId, city);
  try {
    const res = await fetch(`${API_BASE}/weather/current?city=${encodeURIComponent(city)}&lang=${encodeURIComponent(_lang())}`);
    const json = await res.json();
    if (!json.success) throw new Error();
    const w = json.data;
    const weatherEmojis = { Clear: '☀️', Clouds: '⛅', Rain: '🌧️', Drizzle: '🌦️', Haze: '🌫️', Thunderstorm: '⛈️' };
    const cityLabel = w.cityDisplay || _tv('city', w.city) || w.city;

    el.innerHTML = `
      <div class="weather-widget">
        <div class="weather-main">
          <div>
            <div class="weather-temp">${w.temp}°C</div>
            <div class="weather-info">
              <div class="city"><i class="fas fa-map-marker-alt"></i> ${cityLabel} ${_t('common.farmWeather')}</div>
              <div class="desc">${w.description}</div>
            </div>
          </div>
          <div style="font-size:68px;line-height:1">${weatherEmojis[w.condition] || '🌤️'}</div>
        </div>
        <div class="weather-details">
          <div class="weather-detail"><div class="val">💧 ${w.humidity}%</div><div class="key">${_t('common.humidity')}</div></div>
          <div class="weather-detail"><div class="val">💨 ${w.windSpeed} ${_t('common.ms')}</div><div class="key">${_t('common.wind')}</div></div>
          <div class="weather-detail"><div class="val">🌡️ ${w.feelsLike}°C</div><div class="key">${_t('common.feelsLike')}</div></div>
        </div>
        <div class="weather-advisory">
          🌱 <strong>${_t('common.farmingAdvisory')}</strong> ${w.advisory}
        </div>
      </div>`;
  } catch {
    el.innerHTML = `<div class="weather-widget"><p>${_t('common.weatherUnavailable')}</p></div>`;
  }
}

window.addEventListener('agri:langchange', () => {
  _activeWeatherWidgets.forEach((city, containerId) => {
    if (document.getElementById(containerId)) {
      loadWeatherWidget(containerId, city);
    }
  });
});

// ── AgriBot AI Floating Chat Assistant ────────────────────────────
class AgriBot {
  constructor() {
    this.voiceEnabled = false;
    this.userInteracted = false;
    this.render();
    this.bindEvents();
    this.addWelcomeMessage(true);

    window.addEventListener('agri:langchange', () => {
      this.applyLanguage();
    });
  }

  getChipsHtml() {
    return [1, 2, 3, 4, 5, 6, 7, 8]
      .map(i => `<button class="bot-chip" data-q="${_escapeAttr(_t(`bot.chip${i}q`))}">${_t(`bot.chip${i}`)}</button>`)
      .join('');
  }

  render() {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <button class="chatbot-btn" id="chatbot-toggle" title="${_escapeAttr(_t('bot.toggleTitle'))}">🤖</button>
      <div class="chatbot-window" id="chatbot-window">
        <div class="chatbot-header">
          <div class="chatbot-avatar">🌾</div>
          <div>
            <div class="chatbot-name" id="chatbot-name">${_t('bot.name')}</div>
            <div class="chatbot-status" id="chatbot-status">${_t('bot.status')}</div>
          </div>
          <div class="chatbot-tools">
            <button class="chatbot-tool-btn" id="chatbot-voice" title="${_escapeAttr(_t('bot.voiceToggle'))}">🔇</button>
            <button class="chatbot-tool-btn" id="chatbot-clear" title="${_escapeAttr(_t('bot.restart'))}">🔄</button>
            <button class="chatbot-close" id="chatbot-close" title="${_escapeAttr(_t('bot.close'))}">✕</button>
          </div>
        </div>

        <!-- Quick Question Chips -->
        <div class="chatbot-chips-bar" id="chatbot-chips">
          ${this.getChipsHtml()}
        </div>

        <div class="chatbot-messages" id="chatbot-messages"></div>

        <div class="chatbot-input-row">
          <input class="chatbot-input" id="chatbot-input" placeholder="${_escapeAttr(_t('bot.inputPlaceholder'))}" autocomplete="off" />
          <button class="chatbot-send" id="chatbot-send" title="${_escapeAttr(_t('bot.sendTitle'))}"><i class="fas fa-paper-plane"></i></button>
        </div>
      </div>`;
    document.body.appendChild(wrap);

    this.toggleBtn = document.getElementById('chatbot-toggle');
    this.window    = document.getElementById('chatbot-window');
    this.messages  = document.getElementById('chatbot-messages');
    this.input     = document.getElementById('chatbot-input');
    this.nameEl    = document.getElementById('chatbot-name');
    this.statusEl  = document.getElementById('chatbot-status');
    this.chipsEl   = document.getElementById('chatbot-chips');
    this.voiceBtn  = document.getElementById('chatbot-voice');
    this.clearBtn  = document.getElementById('chatbot-clear');
    this.closeBtn  = document.getElementById('chatbot-close');
    this.sendBtn   = document.getElementById('chatbot-send');
  }

  applyLanguage() {
    if (this.toggleBtn) this.toggleBtn.title = _t('bot.toggleTitle');
    if (this.nameEl) this.nameEl.textContent = _t('bot.name');
    if (this.statusEl) this.statusEl.textContent = _t('bot.status');
    if (this.voiceBtn) {
      this.voiceBtn.title = this.voiceEnabled ? _t('bot.voiceOn') : _t('bot.voiceOff');
    }
    if (this.clearBtn) this.clearBtn.title = _t('bot.restart');
    if (this.closeBtn) this.closeBtn.title = _t('bot.close');
    if (this.input) this.input.placeholder = _t('bot.inputPlaceholder');
    if (this.sendBtn) this.sendBtn.title = _t('bot.sendTitle');
    if (this.chipsEl) this.chipsEl.innerHTML = this.getChipsHtml();

    if (!this.userInteracted && this.messages) {
      this.messages.innerHTML = '';
      this.addWelcomeMessage(true);
    }
  }

  bindEvents() {
    this.toggleBtn.addEventListener('click', () => {
      this.window.classList.toggle('open');
      if (this.window.classList.contains('open')) {
        setTimeout(() => this.input.focus(), 200);
      }
    });
    this.closeBtn.addEventListener('click', () => this.window.classList.remove('open'));
    this.sendBtn.addEventListener('click', () => this.send());
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.send(); });

    // Clear Chat
    this.clearBtn.addEventListener('click', () => {
      this.userInteracted = false;
      this.messages.innerHTML = '';
      this.addWelcomeMessage(true);
    });

    // Toggle Voice Readout
    this.voiceBtn.addEventListener('click', () => {
      this.voiceEnabled = !this.voiceEnabled;
      this.voiceBtn.textContent = this.voiceEnabled ? '🔊' : '🔇';
      this.voiceBtn.title = this.voiceEnabled ? _t('bot.voiceOn') : _t('bot.voiceOff');
      if (!this.voiceEnabled && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    });

    // Chips click handler
    this.chipsEl.addEventListener('click', (e) => {
      const chip = e.target.closest('.bot-chip');
      if (chip && chip.dataset.q) {
        this.ask(chip.dataset.q);
      }
    });
  }

  addWelcomeMessage(silent = false) {
    this.addBotMsg(
      _t('bot.welcome'),
      [
        { label: _t('bot.actionTomato'), url: 'products.html?category=vegetables' },
        { label: _t('bot.actionHire'), url: 'workers.html' },
        { label: _t('bot.actionMap'), url: 'map.html' },
      ],
      silent
    );
  }

  formatMarkdown(text) {
    if (!text) return '';
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/\n\n/g, '<p style="margin:6px 0"></p>')
      .replace(/\n/g, '<br>');
  }

  speak(text) {
    if (!this.voiceEnabled || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const clean = text.replace(/[*_#•]/g, '').replace(/https?:\/\/\S+/g, '');
      const utter = new SpeechSynthesisUtterance(clean);
      const speechLocale = window.AgriI18n ? window.AgriI18n.speechLang() : 'en-IN';
      utter.lang = speechLocale;
      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      const matchingVoice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(speechLocale.slice(0, 2)));
      if (matchingVoice) utter.voice = matchingVoice;
      utter.rate = 1.0;
      window.speechSynthesis.speak(utter);
    } catch (e) {
      console.warn('Speech synthesis error:', e);
    }
  }

  addBotMsg(text, actions = [], silent = false) {
    const el = document.createElement('div');
    el.className = 'chat-msg bot';

    let actionHtml = '';
    if (actions && actions.length > 0) {
      actionHtml = `
        <div class="bot-actions-container">
          ${actions.map(a => `<a href="${a.url}" class="bot-action-pill">${a.label} →</a>`).join('')}
        </div>`;
    }

    el.innerHTML = `
      <div class="chat-bubble">
        ${this.formatMarkdown(text)}
        ${actionHtml}
      </div>`;
    this.messages.appendChild(el);
    this.messages.scrollTop = this.messages.scrollHeight;

    if (!silent) this.speak(text);
  }

  addUserMsg(text) {
    const el = document.createElement('div');
    el.className = 'chat-msg user';
    el.innerHTML = `<div class="chat-bubble">${this.formatMarkdown(text)}</div>`;
    this.messages.appendChild(el);
    this.messages.scrollTop = this.messages.scrollHeight;
  }

  ask(text) {
    this.input.value = text;
    this.send();
  }

  async send() {
    const msg = this.input.value.trim();
    if (!msg) return;
    this.userInteracted = true;
    this.input.value = '';
    this.addUserMsg(msg);

    const typing = document.createElement('div');
    typing.className = 'chat-msg bot';
    typing.innerHTML = `<div class="chat-bubble" style="display:flex;align-items:center;gap:6px">
      <span style="animation:pulse 1s infinite">🌾</span>
      <span>${_t('bot.analyzing')}</span>
    </div>`;
    this.messages.appendChild(typing);
    this.messages.scrollTop = this.messages.scrollHeight;

    try {
      const res = await fetch(`${API_BASE}/search/ai-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: msg,
          userRole: localStorage.getItem('agri_role') || 'visitor',
          lang: _lang(),
        }),
      });
      const json = await res.json();
      typing.remove();
      if (json.success && json.data?.reply) {
        this.addBotMsg(json.data.reply, json.data.actions || []);
      } else {
        this.addBotMsg(_t('bot.fallback'));
      }
    } catch {
      typing.remove();
      this.addBotMsg(_t('bot.offline'), [
        { label: _t('bot.actionBrowseProduce'), url: 'products.html' },
        { label: _t('bot.actionHireWorkers'), url: 'workers.html' },
      ]);
    }
  }
}

// ── Direct Order / Hire Modals ────────────────────────────────────
function _syncBuyModalText(modal) {
  const titleEl = document.getElementById('buy-modal-title');
  const qtyLabel = document.getElementById('buy-qty-label');
  const addrLabel = document.getElementById('buy-address-label');
  const addrInput = document.getElementById('buy-address');
  const submitBtn = document.getElementById('buy-submit-btn');
  if (titleEl) titleEl.textContent = _t('modal.buyTitle');
  if (qtyLabel) qtyLabel.textContent = _t('modal.quantity');
  if (addrLabel) addrLabel.textContent = _t('modal.deliveryAddress');
  if (addrInput) addrInput.placeholder = _t('modal.deliveryPlaceholder');
  if (submitBtn) submitBtn.textContent = _t('modal.confirmOrder');
  const q = Number(document.getElementById('buy-qty')?.value) || 1;
  const p = Number(modal?.dataset?.unitPrice) || 0;
  const totalEl = document.getElementById('buy-total');
  if (totalEl) totalEl.textContent = _t('modal.total', { amount: (q * p).toLocaleString('en-IN') });
}

function openBuyModal(productId, productTitle, price, unit) {
  if (!localStorage.getItem('agri_token')) {
    agriToast(_t('modal.loginToOrder'), 'warning');
    setTimeout(() => { window.location.href = 'login.html'; }, 1000);
    return;
  }

  let modal = document.getElementById('buy-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'buy-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal-card">
        <div class="modal-header">
          <div class="modal-title" id="buy-modal-title"></div>
          <button class="modal-close" onclick="document.getElementById('buy-modal').classList.remove('open')">✕</button>
        </div>
        <form id="buy-order-form">
          <input type="hidden" id="buy-prod-id" />
          <div style="font-size:15px;font-weight:700;margin-bottom:4px" id="buy-prod-title"></div>
          <div style="font-size:14px;color:var(--primary);font-weight:700;margin-bottom:16px" id="buy-prod-price"></div>
          <div class="form-group">
            <label class="form-label" id="buy-qty-label"></label>
            <input type="number" id="buy-qty" class="form-input" min="1" value="1" required />
          </div>
          <div class="form-group">
            <label class="form-label" id="buy-address-label"></label>
            <textarea id="buy-address" class="form-input" rows="2" required></textarea>
          </div>
          <div style="font-size:16px;font-weight:800;color:var(--primary);margin:16px 0" id="buy-total"></div>
          <button type="submit" class="btn btn-primary" style="width:100%" id="buy-submit-btn"></button>
        </form>
      </div>`;
    document.body.appendChild(modal);

    document.getElementById('buy-qty').addEventListener('input', () => _syncBuyModalText(modal));

    document.getElementById('buy-order-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await fetch(`${API_BASE}/orders`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localStorage.getItem('agri_token')}`,
          },
          body: JSON.stringify({
            productId: document.getElementById('buy-prod-id').value,
            quantity: document.getElementById('buy-qty').value,
            deliveryAddress: document.getElementById('buy-address').value,
          }),
        });
        const json = await res.json();
        if (json.success) {
          modal.classList.remove('open');
          agriToast(_t('modal.orderSuccess'), 'success');
        } else {
          agriToast(json.message || _t('modal.orderFailed'), 'error');
        }
      } catch (err) {
        agriToast(_t('modal.orderError'), 'error');
      }
    });

    window.addEventListener('agri:langchange', () => {
      _syncBuyModalText(modal);
      if (modal.dataset.unit) {
        const p = Number(modal.dataset.unitPrice) || 0;
        document.getElementById('buy-prod-price').textContent = `₹${p.toLocaleString('en-IN')} / ${_tv('unit', modal.dataset.unit)}`;
      }
    });
  }

  modal.dataset.unitPrice = price;
  modal.dataset.unit = unit;
  document.getElementById('buy-prod-id').value = productId;
  document.getElementById('buy-prod-title').textContent = productTitle;
  document.getElementById('buy-prod-price').textContent = `₹${price.toLocaleString('en-IN')} / ${_tv('unit', unit)}`;
  document.getElementById('buy-qty').value = 1;
  _syncBuyModalText(modal);
  modal.classList.add('open');
}

function _syncHireModalText(modal) {
  const titleEl = document.getElementById('hire-modal-title');
  const daysLabel = document.getElementById('hire-days-label');
  const notesLabel = document.getElementById('hire-notes-label');
  const notesInput = document.getElementById('hire-notes');
  const submitBtn = document.getElementById('hire-submit-btn');
  if (titleEl) titleEl.textContent = _t('modal.hireTitle');
  if (daysLabel) daysLabel.textContent = _t('modal.workingDays');
  if (notesLabel) notesLabel.textContent = _t('modal.farmLocationNotes');
  if (notesInput) notesInput.placeholder = _t('modal.hirePlaceholder');
  if (submitBtn) submitBtn.textContent = _t('modal.confirmBooking');
  const d = Number(document.getElementById('hire-days')?.value) || 1;
  const r = Number(modal?.dataset?.rate) || 0;
  const totalEl = document.getElementById('hire-total');
  if (totalEl) totalEl.textContent = _t('modal.estWage', { amount: (d * r).toLocaleString('en-IN') });
}

function openHireModal(workerId, workerTitle, dailyRate) {
  if (!localStorage.getItem('agri_token')) {
    agriToast(_t('modal.loginToHire'), 'warning');
    setTimeout(() => { window.location.href = 'login.html'; }, 1000);
    return;
  }

  let modal = document.getElementById('hire-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'hire-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal-card">
        <div class="modal-header">
          <div class="modal-title" id="hire-modal-title"></div>
          <button class="modal-close" onclick="document.getElementById('hire-modal').classList.remove('open')">✕</button>
        </div>
        <form id="hire-worker-form">
          <input type="hidden" id="hire-worker-id" />
          <div style="font-size:15px;font-weight:700;margin-bottom:4px" id="hire-worker-title"></div>
          <div style="font-size:14px;color:var(--accent);font-weight:700;margin-bottom:16px" id="hire-worker-rate"></div>
          <div class="form-group">
            <label class="form-label" id="hire-days-label"></label>
            <input type="number" id="hire-days" class="form-input" min="1" value="1" required />
          </div>
          <div class="form-group">
            <label class="form-label" id="hire-notes-label"></label>
            <textarea id="hire-notes" class="form-input" rows="2" required></textarea>
          </div>
          <div style="font-size:16px;font-weight:800;color:var(--primary);margin:16px 0" id="hire-total"></div>
          <button type="submit" class="btn btn-accent" style="width:100%" id="hire-submit-btn"></button>
        </form>
      </div>`;
    document.body.appendChild(modal);

    document.getElementById('hire-days').addEventListener('input', () => _syncHireModalText(modal));

    document.getElementById('hire-worker-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('hire-submit-btn');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await fetch(`${API_BASE}/bookings`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localStorage.getItem('agri_token')}`,
          },
          body: JSON.stringify({
            workerServiceId: document.getElementById('hire-worker-id').value,
            workerTitle: document.getElementById('hire-worker-title').textContent,
            dailyRate: Number(modal.dataset.rate) || 0,
            days: Number(document.getElementById('hire-days').value) || 1,
            notes: document.getElementById('hire-notes').value,
          }),
        });
        const json = await res.json();
        if (json.success) {
          modal.classList.remove('open');
          e.target.reset();
          agriToast(_t('modal.hireSuccess'), 'success');
        } else {
          agriToast(json.message || _t('modal.hireFailed'), 'error');
        }
      } catch {
        agriToast(_t('modal.hireError'), 'error');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    window.addEventListener('agri:langchange', () => {
      _syncHireModalText(modal);
      const r = Number(modal.dataset.rate) || 0;
      document.getElementById('hire-worker-rate').textContent = `₹${r} / ${_t('common.day')}`;
    });
  }

  modal.dataset.rate = dailyRate;
  document.getElementById('hire-worker-id').value = workerId;
  document.getElementById('hire-worker-title').textContent = workerTitle;
  document.getElementById('hire-worker-rate').textContent = `₹${dailyRate} / ${_t('common.day')}`;
  document.getElementById('hire-days').value = 1;
  _syncHireModalText(modal);
  modal.classList.add('open');
}

// ── Auto Initialization on Page Load ──────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Main Hero AI Search Bar
  if (document.getElementById('agri-search-container')) {
    window.search_hero = new AgriSearch('agri-search-container', {
      placeholderKey: 'search.heroPlaceholder',
    });
  }

  // Topbar Nav Search Bar
  if (document.getElementById('nav-search-container')) {
    window.search_nav = new AgriSearch('nav-search-container', {
      showResults: false,
      placeholderKey: 'search.navPlaceholder',
      onResult: (data) => {
        sessionStorage.setItem('agri_search_data', JSON.stringify(data));
        window.location.href = 'products.html?search=active';
      },
    });
  }

  // Auto-load AgriBot on all pages
  window.agriBot = new AgriBot();
});
