// ========== SIAODQQ — Общий модуль: Хедер, Док и Авторизация (Supabase версия) ==========

const path = location.pathname.toLowerCase();
const currentPage = path.endsWith('/') ? 'index.html' : path.split('/').pop();

// ========== 1. УПРАВЛЕНИЕ АВТОРИЗАЦИЕЙ (AUTH STATE) ==========
function getToken() { 
    const token = localStorage.getItem('siaodqq_token');
    return (token && token !== "undefined" && token !== "null") ? token : null; 
}
function getUser() { 
    const u = localStorage.getItem('siaodqq_user'); 
    try { return u ? JSON.parse(u) : null; } catch(e) { return null; }
}
function setAuth(token, user) { 
    localStorage.setItem('siaodqq_token', token); 
    localStorage.setItem('siaodqq_user', JSON.stringify(user)); 
}
function clearAuth() { 
    localStorage.removeItem('siaodqq_token'); 
    localStorage.removeItem('siaodqq_user'); 
}
function isLoggedIn() { return getToken() !== null; }
function logout() { 
    const token = getToken();
    if (token) API.logout(token).catch(() => {});
    clearAuth(); 
    location.href = 'auth.html'; 
}
function requireAuth() { if (!isLoggedIn()) { location.href = 'auth.html'; return false; } return true; }

// ========== THEME ==========
function getTheme() { return localStorage.getItem('siaodqq_theme') || 'dark'; }
function setTheme(theme) { localStorage.setItem('siaodqq_theme', theme); applyTheme(theme); }
function applyTheme(theme) {
    if (theme === 'auto') {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
    } else {
        document.documentElement.setAttribute('data-theme', theme);
    }
}

// ========== 2. ГЕНЕРАЦИЯ ХЕДЕРА (HEADER) ==========
function populateHeader() {
    const navLinks = document.getElementById('nav-links');
    const navActions = document.getElementById('nav-actions');
    if (!navLinks || !navActions) return;

    const links = [
        { href: 'index.html', label: 'Лента' },
        { href: 'users.html', label: 'Люди' },
        { href: 'friends.html', label: 'Друзья' },
        { href: 'message.html', label: 'Чаты' },
        { href: 'channels.html', label: 'Каналы' },
        { href: 'music.html', label: 'Музыка' },
    ];

    navLinks.innerHTML = '';
    links.forEach(link => {
        const a = document.createElement('a');
        a.href = link.href;
        a.className = `nav-pill${currentPage === link.href ? ' active' : ''}`;
        a.textContent = link.label;
        navLinks.appendChild(a);
    });

    // Replace text logo with SVG logo
    const logoLink = document.querySelector('.header-logo');
    if (logoLink) {
        logoLink.innerHTML = '<img src="logo.svg" alt="SIAODQQ" style="height:32px; width:auto;">';
        logoLink.style.display = 'flex';
        logoLink.style.alignItems = 'center';
    }

    const user = getUser();
    const avatarSeed = user ? (user.username || user.name) : 'Siaodqq';
    const avatarUrl = user && user.avatar ? user.avatar : `https://api.dicebear.com/7.x/avataaars/svg?seed=${avatarSeed}`;

    if (isLoggedIn()) {
        navActions.innerHTML = `
            <button class="mobile-menu-btn" onclick="toggleMobileMenu()" title="Меню">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-width="2" d="M4 6h16M4 12h16M4 18h16"></path></svg>
            </button>
            <button class="action-icon" onclick="location.href='message.html'" title="Сообщения">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"></path>
                </svg>
            </button>
            <div class="w-9 h-9 rounded-full bg-gradient-to-tr from-purple-600 to-blue-500 p-[1.5px] cursor-pointer hover:scale-110 transition-transform" 
                 onclick="location.href='profile.html'">
                <div class="w-full h-full rounded-full bg-black overflow-hidden">
                    <img src="${avatarUrl}" alt="Avatar" style="width:100%; height:100%; object-fit:cover;">
                </div>
            </div>
            <button onclick="logout()" class="action-icon" title="Выйти" style="color:rgba(255,255,255,0.3);">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"></path>
                </svg>
            </button>
        `;
    } else {
        navActions.innerHTML = `
            <button class="mobile-menu-btn" onclick="toggleMobileMenu()" title="Меню">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-width="2" d="M4 6h16M4 12h16M4 18h16"></path></svg>
            </button>
            <button onclick="location.href='auth.html'" class="nav-pill" 
                    style="background:#fff; color:#000; border:none; cursor:pointer; font-weight:900;">
                Войти
            </button>
        `;
    }
}

// ========== 3. ГЕНЕРАЦИЯ БОКОВОГО ДОКА (DOCK) ==========
function renderDock() {
    if (currentPage === 'auth.html') return;
    const dock = document.createElement('div');
    dock.className = 'nav-dock';

    const items = [
        { href: 'index.html', label: 'Лента', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"></path>' },
        { href: 'message.html', label: 'Чаты', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"></path>' },
        { href: 'channels.html', label: 'Каналы', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"></path>' },
        { href: 'users.html', label: 'Люди', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"></path>' },
        { href: 'friends.html', label: 'Друзья', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"></path>' },
        { href: 'music.html', label: 'Музыка', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"></path>' },
        { href: 'profile.html', label: 'Профиль', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path>' },
        { href: 'edit_info.html', label: 'Настройки', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path>' },
    ];

    items.forEach(item => {
        const isActive = currentPage === item.href;
        const div = document.createElement('div');
        div.className = `dock-item${isActive ? ' active' : ''}`;
        div.setAttribute('data-label', item.label);
        div.onclick = () => { location.href = item.href; };
        div.innerHTML = `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">${item.icon}</svg>`;
        dock.appendChild(div);
    });

    document.body.prepend(dock);
}

// ========== MOBILE MENU ==========
function renderMobileMenu() {
    if (document.getElementById('mobileMenuOverlay')) return;
    const overlay = document.createElement('div');
    overlay.className = 'mobile-menu-overlay';
    overlay.id = 'mobileMenuOverlay';
    const items = [
        { href: 'index.html', label: 'Лента', icon: '🏠' },
        { href: 'message.html', label: 'Чаты', icon: '💬' },
        { href: 'channels.html', label: 'Каналы', icon: '📺' },
        { href: 'users.html', label: 'Люди', icon: '👥' },
        { href: 'friends.html', label: 'Друзья', icon: '🤝' },
        { href: 'music.html', label: 'Музыка', icon: '🎵' },
        { href: 'profile.html', label: 'Профиль', icon: '👤' },
        { href: 'edit_info.html', label: 'Настройки', icon: '⚙️' },
    ];
    overlay.innerHTML = `
        <button class="mobile-menu-close" onclick="toggleMobileMenu()">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
        </button>
        <div class="mb-8"><h2 class="huge-text text-3xl">SIAODQQ</h2><p class="text-xs opacity-30 uppercase font-bold mt-2">Меню навигации</p></div>
        <div class="space-y-2">
            ${items.map(item => `<a href="${item.href}" class="mobile-nav-item ${currentPage === item.href ? 'active' : ''}"><span style="font-size:20px;">${item.icon}</span><span>${item.label}</span></a>`).join('')}
        </div>
        ${isLoggedIn() ? `<div class="mt-8 pt-6 border-t border-white/5"><a href="#" onclick="logout(); return false;" class="mobile-nav-item" style="color:#ef4444;"><span style="font-size:20px;">🚪</span><span>Выйти</span></a></div>` : `<div class="mt-8 pt-6 border-t border-white/5"><a href="auth.html" class="mobile-nav-item" style="color:var(--accent);"><span style="font-size:20px;">🔑</span><span>Войти</span></a></div>`}
    `;
    document.body.appendChild(overlay);
}

function renderMobileBottomNav() {
    if (currentPage === 'auth.html') return;
    if (document.getElementById('mobileBottomNav')) return;
    const nav = document.createElement('div');
    nav.className = 'mobile-bottom-nav';
    nav.id = 'mobileBottomNav';
    const items = [
        { href: 'index.html', label: 'Лента', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"></path>' },
        { href: 'message.html', label: 'Чаты', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"></path>' },
        { href: 'channels.html', label: 'Каналы', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"></path>' },
        { href: 'music.html', label: 'Музыка', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"></path>' },
        { href: 'profile.html', label: 'Профиль', icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path>' },
    ];
    nav.innerHTML = `<div class="mobile-bottom-nav-inner">${items.map(item => `<a href="${item.href}" class="mobile-bottom-nav-item ${currentPage === item.href ? 'active' : ''}"><svg fill="none" stroke="currentColor" viewBox="0 0 24 24">${item.icon}</svg><span>${item.label}</span></a>`).join('')}</div>`;
    document.body.appendChild(nav);
}

function toggleMobileMenu() {
    const overlay = document.getElementById('mobileMenuOverlay');
    if (overlay) overlay.classList.toggle('open');
}

// ========== 4. ПРОВЕРКА ТОКЕНА (Supabase) ==========
let _authChecked = false;
let _authPromise = null;

async function checkAuth() {
    const token = getToken();
    if (!token) {
        _authChecked = true;
        return false;
    }
    try {
        const data = await API.getMe(token);
        localStorage.setItem('siaodqq_user', JSON.stringify(data.user));
        populateHeader();
        _authChecked = true;
        return true;
    } catch(e) {
        clearAuth();
        _authChecked = true;
        if (currentPage !== 'auth.html' && currentPage !== 'index.html' && currentPage !== 'admin.html') {
            location.href = 'auth.html';
        }
        return false;
    }
}

// Wait for auth to complete before page logic
function waitForAuth() {
    if (_authChecked) return Promise.resolve(isLoggedIn());
    if (!_authPromise) _authPromise = checkAuth();
    return _authPromise;
}

// ========== 5. УВЕДОМЛЕНИЯ О ЗВОНКАХ НА ВСЕХ СТРАНИЦАХ ==========
let _globalCallChannel = null;
let _globalCallRingtone = null;
let _globalIncomingCallData = null;

function _injectCallBannerHTML() {
    if (document.getElementById('globalIncomingCallBanner')) return;
    const banner = document.createElement('div');
    banner.id = 'globalIncomingCallBanner';
    banner.style.cssText = 'position:fixed;top:80px;left:50%;transform:translateX(-50%);z-index:9999;background:linear-gradient(135deg,rgba(16,185,129,0.95),rgba(59,130,246,0.95));backdrop-filter:blur(30px);border-radius:28px;padding:20px 32px;display:none;align-items:center;gap:20px;box-shadow:0 20px 60px rgba(0,0,0,0.5),0 0 40px rgba(16,185,129,0.3);max-width:500px;width:90%;animation:slideDown 0.5s cubic-bezier(0.34,1.56,0.64,1);';
    banner.innerHTML = `
        <div style="position:relative;width:56px;height:56px;flex-shrink:0;">
            <img id="globalBannerCallerAvatar" src="" style="width:56px;height:56px;object-fit:cover;border-radius:50%;border:2px solid rgba(255,255,255,0.3);">
        </div>
        <div style="flex:1;">
            <p id="globalBannerCallerName" style="font-weight:900;font-size:16px;color:#fff;">—</p>
            <p id="globalBannerCallType" style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.15em;color:rgba(255,255,255,0.7);">Входящий звонок...</p>
        </div>
        <div style="display:flex;gap:12px;">
            <button onclick="_globalRejectCall()" style="width:50px;height:50px;border-radius:50%;border:none;cursor:pointer;display:flex;align-items:center;justify-content:center;background:#ef4444;color:#fff;box-shadow:0 4px 20px rgba(239,68,68,0.4);" title="Отклонить">
                <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-width="3" d="M6 18L18 6M6 6l12 12"></path></svg>
            </button>
            <button onclick="_globalAcceptCall()" style="width:50px;height:50px;border-radius:50%;border:none;cursor:pointer;display:flex;align-items:center;justify-content:center;background:#10b981;color:#fff;box-shadow:0 4px 20px rgba(16,185,129,0.4);" title="Принять">
                <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-width="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"></path></svg>
            </button>
        </div>
    `;
    document.body.appendChild(banner);
}

function _createGlobalRingtone() {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.frequency.value = 440; osc.type = 'sine'; gain.gain.value = 0.15;
        let t = ctx.currentTime;
        for (let i = 0; i < 20; i++) {
            gain.gain.setValueAtTime(0.15, t); gain.gain.setValueAtTime(0, t + 0.4); t += 0.8;
            gain.gain.setValueAtTime(0.18, t); gain.gain.setValueAtTime(0, t + 0.4); t += 1.2;
        }
        osc.start(); osc.stop(t);
        return { ctx, osc, gain };
    } catch(e) { return null; }
}

function _stopGlobalRingtone() {
    if (_globalCallRingtone) {
        try { _globalCallRingtone.osc.stop(); _globalCallRingtone.ctx.close(); } catch(e) {}
        _globalCallRingtone = null;
    }
}

function _globalAcceptCall() {
    _stopGlobalRingtone();
    document.getElementById('globalIncomingCallBanner').style.display = 'none';
    if (_globalIncomingCallData) {
        // Redirect to message.html with call data
        localStorage.setItem('siaodqq_pending_call', JSON.stringify(_globalIncomingCallData));
        location.href = 'message.html?answerCall=1';
    }
    _globalIncomingCallData = null;
}

function _globalRejectCall() {
    _stopGlobalRingtone();
    document.getElementById('globalIncomingCallBanner').style.display = 'none';
    if (_globalIncomingCallData) {
        // Send rejection via broadcast
        const callerId = _globalIncomingCallData.callerId;
        const ch = supabase.channel('user-signals-' + callerId);
        ch.subscribe().then(() => {
            ch.send({ type: 'broadcast', event: 'call_ended', payload: { fromUserId: getUser()?.id } });
            setTimeout(() => supabase.removeChannel(ch), 1000);
        });
    }
    _globalIncomingCallData = null;
}

function initGlobalCallListener() {
    const user = getUser();
    if (!user || !isLoggedIn()) return;
    // Don't init on message.html — it has its own handler
    if (currentPage === 'message.html') return;
    
    _injectCallBannerHTML();
    
    _globalCallChannel = supabase.channel('user-signals-' + user.id);
    _globalCallChannel.on('broadcast', { event: 'incoming_call' }, (payload) => {
        const data = payload.payload;
        _globalIncomingCallData = data;
        const banner = document.getElementById('globalIncomingCallBanner');
        document.getElementById('globalBannerCallerName').textContent = data.callerName || 'Неизвестный';
        document.getElementById('globalBannerCallType').textContent = data.callType === 'video' ? '📹 Входящий видеозвонок' : '🎙 Входящий аудиозвонок';
        document.getElementById('globalBannerCallerAvatar').src = `https://api.dicebear.com/7.x/avataaars/svg?seed=${data.callerName}`;
        banner.style.display = 'flex';
        _globalCallRingtone = _createGlobalRingtone();
        if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('SIAODQQ — Входящий звонок', { body: `${data.callerName} ${data.callType === 'video' ? 'видеозвонок' : 'аудиозвонок'}`, icon: `https://api.dicebear.com/7.x/avataaars/svg?seed=${data.callerName}` });
        }
    });
    _globalCallChannel.on('broadcast', { event: 'call_ended' }, () => {
        _stopGlobalRingtone();
        const banner = document.getElementById('globalIncomingCallBanner');
        if (banner) banner.style.display = 'none';
        _globalIncomingCallData = null;
    });
    _globalCallChannel.subscribe();
    
    // Request notification permission
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
    }
}

// ========== 6. ИНИЦИАЛИЗАЦИЯ ==========
async function initCommon() {
    applyTheme(getTheme());
    populateHeader();
    renderDock();
    renderMobileMenu();
    renderMobileBottomNav();
    
    // Wait for auth check to complete before other logic
    _authPromise = checkAuth();
    await _authPromise;
    
    initGlobalCallListener();
}

document.addEventListener('DOMContentLoaded', initCommon);
