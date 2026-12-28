/**
 * AgriConnect — App Helpers & Authentication
 */

var API_BASE = window.API_BASE || (
  window.location.protocol.startsWith('http') && window.location.port === '5000'
    ? `${window.location.origin}/api`
    : 'http://localhost:5000/api'
);

const ROLE_DASHBOARD_MAP = {
  farmer: 'farmer-dashboard.html',
  worker: 'worker-dashboard.html',
  consumer: 'consumer-dashboard.html',
  producer: 'producer-dashboard.html',
  admin: 'admin-dashboard.html',
};

const Auth = {
  token: () => localStorage.getItem('agri_token'),
  role: () => localStorage.getItem('agri_role'),
  name: () => localStorage.getItem('agri_name'),
  isLoggedIn: () => Boolean(localStorage.getItem('agri_token')),

  save: (token, role, name, city) => {
    localStorage.setItem('agri_token', token);
    localStorage.setItem('agri_role', role);
    localStorage.setItem('agri_name', name);
    if (city) localStorage.setItem('agri_city', city);
  },

  clear: () => {
    localStorage.removeItem('agri_token');
    localStorage.removeItem('agri_role');
    localStorage.removeItem('agri_name');
    localStorage.removeItem('agri_city');
  },

  goToDashboard: () => {
    window.location.href = ROLE_DASHBOARD_MAP[Auth.role()] || 'index.html';
  },

  requireAuth: (allowedRoles = []) => {
    if (!Auth.isLoggedIn()) {
      window.location.href = 'login.html';
      return false;
    }
    if (allowedRoles.length > 0 && !allowedRoles.includes(Auth.role())) {
      Auth.goToDashboard();
      return false;
    }
    return true;
  },
};

// Update top navbar with user profile info if logged in & attach dashboard menu toggle
function _agriT(key, vars) {
  return window.AgriI18n ? window.AgriI18n.t(key, vars) : key;
}

function _agriTranslateVal(type, val) {
  return window.AgriI18n ? window.AgriI18n.translateValue(type, val) : val;
}

function renderLoggedInNavbar() {
  const navLinks = document.querySelector('.nav-links');
  if (!navLinks || !Auth.isLoggedIn()) return;

  const role = Auth.role();
  const roleLabel = _agriTranslateVal('role', role);
  const name = Auth.name() || _agriT('common.account');
  const dashHref = ROLE_DASHBOARD_MAP[role] || 'index.html';
  const currentBadgeCount = document.getElementById('nav-chat-badge')?.textContent || '0';
  const badgeVisible = Number(currentBadgeCount) > 0 ? 'inline' : 'none';

  navLinks.innerHTML = `
      <a href="products.html" class="nav-link">🌾 ${_agriT('common.products')}</a>
      <a href="workers.html" class="nav-link">👨‍🌾 ${_agriT('common.workers')}</a>
      <a href="map.html" class="nav-link">🗺️ ${_agriT('common.map')}</a>
      <a href="chat.html" class="nav-link" style="position:relative">
        💬 ${_agriT('common.chat')} <span id="nav-chat-badge" style="position:absolute;top:-4px;right:-8px;background:#e53935;color:#fff;border-radius:10px;font-size:10px;padding:1px 5px;display:${badgeVisible}">${currentBadgeCount}</span>
      </a>
      <a href="${dashHref}" class="btn btn-outline btn-sm">
        <i class="fas fa-user-circle"></i> ${name} (${roleLabel})
      </a>
      <button class="btn btn-primary btn-sm" onclick="Auth.clear(); window.location.href='index.html';">
        <i class="fas fa-sign-out-alt"></i> ${_agriT('common.logout')}
      </button>
    `;
}

document.addEventListener('DOMContentLoaded', () => {
  const dashLayout = document.querySelector('.dashboard-layout');
  const dashTopbar = dashLayout?.querySelector('.dashboard-topbar');
  const sidebar = dashLayout?.querySelector('.sidebar');
  if (dashLayout && dashTopbar && sidebar) {
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.id = 'sidebar-toggle-btn';
    toggleBtn.className = 'sidebar-toggle-btn';
    toggleBtn.setAttribute('aria-label', _agriT('common.toggleMenu'));
    toggleBtn.title = _agriT('common.toggleMenu');
    toggleBtn.innerHTML = '<span></span><span></span><span></span>';
    dashTopbar.insertBefore(toggleBtn, dashTopbar.firstChild);

    const backdrop = document.createElement('div');
    backdrop.className = 'sidebar-backdrop';
    dashLayout.appendChild(backdrop);

    toggleBtn.addEventListener('click', () => {
      if (window.innerWidth <= 860) {
        dashLayout.classList.toggle('sidebar-open');
      } else {
        dashLayout.classList.toggle('sidebar-collapsed');
      }
    });

    backdrop.addEventListener('click', () => {
      dashLayout.classList.remove('sidebar-open');
    });

    sidebar.querySelectorAll('.sidebar-link').forEach(link => {
      link.addEventListener('click', () => {
        if (window.innerWidth <= 860) {
          dashLayout.classList.remove('sidebar-open');
        }
      });
    });

    window.addEventListener('agri:langchange', () => {
      toggleBtn.setAttribute('aria-label', _agriT('common.toggleMenu'));
      toggleBtn.title = _agriT('common.toggleMenu');
    });
  }

  const navLinks = document.querySelector('.nav-links');
  if (navLinks && Auth.isLoggedIn()) {
    renderLoggedInNavbar();
    window.addEventListener('agri:langchange', renderLoggedInNavbar);

    // Poll for unread messages every 10 seconds
    async function pollUnread() {
      try {
        const r = await fetch(`${API_BASE}/chat/unread`, {
          headers: { Authorization: `Bearer ${Auth.token()}` }
        });
        const j = await r.json();
        if (j.success) {
          const count = j.data.count || 0;
          const badge = document.getElementById('nav-chat-badge');
          if (badge) {
            badge.textContent = count;
            badge.style.display = count > 0 ? 'inline' : 'none';
          }
          // Also update sidebar badge if on dashboard
          const sbBadge = document.getElementById('chat-badge');
          if (sbBadge) {
            sbBadge.textContent = count;
            sbBadge.style.display = count > 0 ? 'inline' : 'none';
          }
        }
      } catch {}
    }
    pollUnread();
    setInterval(pollUnread, 10000);
  }
});
