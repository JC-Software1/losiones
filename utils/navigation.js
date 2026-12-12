/**
 * Global Navigation System with Triple-Tap Gesture
 */

(function () {
    'use strict';

    // Configuration
    const TAP_THRESHOLD = 300; // ms between taps
    const TAP_COUNT_TARGET = 3;
    let lastTapTime = 0;
    let tapCount = 0;

    function isDemoAccount() {
        const token = localStorage.getItem('authToken');
        if (!token) return false;
        try {
            const payload = JSON.parse(atob(token.split('.')[1]));
            if (payload && payload.esDemo === true) return true;
        } catch (_) {}
        return localStorage.getItem('isDemo') === '1';
    }

    function getCurrentUserId() {
        let userId = localStorage.getItem('userId');
        if (userId) return userId;
        const token = localStorage.getItem('authToken') || localStorage.getItem('jwtToken') || localStorage.getItem('token');
        if (!token) return '';
        try {
            const payload = JSON.parse(atob(token.split('.')[1]));
            if (payload && payload.id) {
                localStorage.setItem('userId', payload.id);
                return payload.id;
            }
        } catch (_) {}
        return '';
    }

    function referralSeenKey(kind) {
        const userId = getCurrentUserId();
        return `jcReferral${kind}${userId ? ':' + userId : ''}`;
    }

    function hasSeenReferralOnboarding() {
        return localStorage.getItem(referralSeenKey('IntroSeen')) === '1';
    }

    function markReferralOnboardingSeen() {
        localStorage.setItem(referralSeenKey('IntroSeen'), '1');
    }

    function hasSeenReferralHint() {
        return localStorage.getItem(referralSeenKey('HintSeen')) === '1';
    }

    function markReferralHintSeen() {
        localStorage.setItem(referralSeenKey('HintSeen'), '1');
    }

    function shouldShowReferralFab() {
        if (isDemoAccount()) return false;
        if (localStorage.getItem('userType') === '3') return false;
        return !!getCurrentUserId();
    }

    function init() {
        injectStyles();
        document.addEventListener('click', handleGlobalClick);
        document.addEventListener('touchstart', handleGlobalTouch, { passive: true });
        injectSupportButton();
        injectReferralFab();
        if (isDemoAccount()) {
            injectDemoRegisterButton();
        }
        setTimeout(showLoginModals, 800);
        console.log('🎯 Global Navigation System Initialized (Triple-tap to open)');
    }

    function injectDemoRegisterButton() {
        if (document.getElementById('demoCreateAccountFab')) return;
        const a = document.createElement('a');
        a.id = 'demoCreateAccountFab';
        a.href = 'register.html';
        a.innerHTML = '<i class="fas fa-user-plus"></i> Crear cuenta';
        a.style.cssText = `
            position: fixed;
            left: 18px;
            bottom: 18px;
            height: 46px;
            padding: 0 18px;
            border-radius: 999px;
            background: linear-gradient(160deg, #3f9e70, #245f46);
            color: #fff;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            font-family: 'Inter', system-ui, sans-serif;
            font-size: 14px;
            font-weight: 700;
            box-shadow: 0 10px 25px rgba(47, 125, 91, 0.38);
            z-index: 9998;
            text-decoration: none;
            transition: transform 0.2s ease, filter 0.2s ease;
        `;
        a.addEventListener('mouseenter', () => {
            a.style.transform = 'translateY(-2px)';
            a.style.filter = 'brightness(1.06)';
        });
        a.addEventListener('mouseleave', () => {
            a.style.transform = 'translateY(0)';
            a.style.filter = 'none';
        });
        document.body.appendChild(a);
    }

    function injectSupportButton() {
        if (document.getElementById('supportWhatsappFab')) return;
        const a = document.createElement('a');
        a.id = 'supportWhatsappFab';
        a.href = 'https://wa.me/3016726199';
        a.target = '_blank';
        a.rel = 'noopener';
        a.setAttribute('aria-label', 'Soporte técnico por WhatsApp');
        a.innerHTML = '<i class="fab fa-whatsapp"></i>';
        a.style.cssText = `
            position: fixed;
            right: 18px;
            bottom: 18px;
            width: 54px;
            height: 54px;
            border-radius: 50%;
            background: #25d366;
            color: #fff;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 26px;
            box-shadow: 0 10px 25px rgba(37,211,102,0.45);
            z-index: 99990;
            text-decoration: none;
            transition: transform .2s ease;
        `;
        a.addEventListener('mouseenter', () => a.style.transform = 'scale(1.08)');
        a.addEventListener('mouseleave', () => a.style.transform = 'scale(1)');
        document.body.appendChild(a);
    }

    function injectReferralFab() {
        if (!shouldShowReferralFab()) return;
        if (document.getElementById('referralFab')) return;

        const pendingIntro = sessionStorage.getItem('showReferralWelcome') === '1' && !hasSeenReferralOnboarding();
        const a = document.createElement('a');
        a.id = 'referralFab';
        a.href = 'referidos.html';
        a.setAttribute('aria-label', 'Invitar a alguien a CAJOMA');
        a.innerHTML = `
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"
                stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 3v3.2M10.4 4.6h3.2"></path>
                <circle cx="8.5" cy="12" r="3.1"></circle>
                <path d="M3.2 21a5.3 5.3 0 0 1 10.6 0"></path>
                <circle cx="17.2" cy="12.8" r="2.4"></circle>
                <path d="M15.4 21a4.8 4.8 0 0 1 5.4-4.7"></path>
            </svg>`;
        a.style.cssText = `
            position: fixed;
            left: 16px;
            bottom: calc(16px + env(safe-area-inset-bottom));
            width: 50px;
            height: 50px;
            border-radius: 50%;
            background: linear-gradient(160deg, #3f9e70, #245f46);
            color: #fff;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 10px 24px rgba(47, 125, 91, 0.38);
            z-index: 99997;
            text-decoration: none;
            opacity: ${pendingIntro ? '0' : '1'};
            pointer-events: ${pendingIntro ? 'none' : 'auto'};
            transition: transform .2s ease, filter .2s ease, opacity .2s ease;
        `;
        a.addEventListener('mouseenter', () => {
            a.style.transform = 'translateY(-2px) scale(1.04)';
            a.style.filter = 'brightness(1.06)';
        });
        a.addEventListener('mouseleave', () => {
            a.style.transform = 'translateY(0) scale(1)';
            a.style.filter = 'none';
        });
        document.body.appendChild(a);
    }

    function revealReferralFab() {
        const fab = document.getElementById('referralFab');
        if (!fab) return;
        fab.style.opacity = '1';
        fab.style.pointerEvents = 'auto';
    }

    function showLoginModals() {
        if (isDemoAccount()) {
            sessionStorage.removeItem('showReferralWelcome');
            return;
        }
        let congrats = [];
        try {
            congrats = JSON.parse(sessionStorage.getItem('pendingCongrats') || '[]');
        } catch (e) { congrats = []; }
        sessionStorage.removeItem('pendingCongrats');

        const referido = congrats.find(c => {
            if (typeof c !== 'string') return false;
            try { return JSON.parse(c).tipo === 'referido_ganado'; } catch (_) { return false; }
        });
        const activada = congrats.includes('activada');

        if (activada) {
            revealReferralFab();
            showCongratsModal({
                icon: '✅',
                title: '¡Tu cuenta está activa!',
                message: 'Tu cuenta fue aprobada y ya puedes usar CAJOMA. ¡Bienvenido a la familia CAJOMA!'
            });
            // Si además hay referido ganado, lo mostramos después de cerrar
            if (referido) {
                const original = window.__afterCongrats;
                window.__afterCongrats = () => {
                    if (original) original();
                    showReferidoCongrats(referido);
                };
            } else {
                sessionStorage.removeItem('showReferralWelcome');
            }
            return;
        }

        if (referido) {
            revealReferralFab();
            showReferidoCongrats(referido);
            sessionStorage.removeItem('showReferralWelcome');
            return;
        }

        showReferralWelcome();
    }

    function showReferidoCongrats(raw) {
        let data = {};
        try { data = JSON.parse(raw); } catch (e) { data = {}; }
        const nombre = localStorage.getItem('userName') || '';
        const ref = data.referido || 'tu referido';
        showCongratsModal({
            icon: '🎁',
            title: `¡Felicidades${nombre ? ', ' + nombre : ''}!`,
            message: `${ref} ya activó su cuenta con tu código. CAJOMA te obsequia 1 mes gratis por referirlo. ¡Sigue compartiendo y gana más!`
        });
    }

    function showCongratsModal({ icon, title, message }) {
        if (document.getElementById('congratsModal')) return;
        const overlay = document.createElement('div');
        overlay.id = 'congratsModal';
        overlay.style.cssText = `
            position: fixed; inset: 0; background: rgba(22,19,16,0.72);
            backdrop-filter: blur(12px); z-index: 99999;
            display: flex; align-items: center; justify-content: center;
            opacity: 0; transition: opacity .35s ease; padding: 20px;
        `;
        overlay.innerHTML = `
            <div style="position:relative;width:100%;max-width:430px;background:linear-gradient(160deg,#26221c,#161310);
                border:1px solid rgba(231,221,201,0.18);border-radius:24px;padding:38px 30px 30px;text-align:center;
                box-shadow:0 25px 70px rgba(0,0,0,0.45);transform:translateY(30px) scale(.92);opacity:0;
                transition:transform .45s cubic-bezier(0.175,0.885,0.32,1.275),opacity .35s ease;" id="congratsCard">
                <div style="width:80px;height:80px;margin:0 auto 18px;border-radius:50%;
                    background:linear-gradient(160deg,#3f9e70,#245f46);display:flex;align-items:center;justify-content:center;
                    font-size:40px;box-shadow:0 10px 30px rgba(47,125,91,0.45);animation:referralFloat 2.5s ease-in-out infinite;">${icon}</div>
                <h2 style="color:#fff;font-size:24px;font-weight:800;margin:0 0 12px;">${title}</h2>
                <p style="color:rgba(255,255,255,0.9);font-size:15px;line-height:1.6;margin:0 0 22px;">${message}</p>
                <button id="closeCongrats" style="width:100%;background:linear-gradient(160deg,#3f9e70,#245f46);
                    color:#fff;border:none;border-radius:16px;padding:15px;font-size:16px;font-weight:700;cursor:pointer;">
                    ¡Genial!</button>
            </div>
        `;
        if (!document.getElementById('referralWelcomeStyles')) {
            const style = document.createElement('style');
            style.id = 'referralWelcomeStyles';
            style.textContent = `@keyframes referralFloat {0%,100%{transform:translateY(0);}50%{transform:translateY(-8px);}}`;
            document.head.appendChild(style);
        }
        document.body.appendChild(overlay);
        requestAnimationFrame(() => {
            overlay.style.opacity = '1';
            const card = document.getElementById('congratsCard');
            card.style.opacity = '1';
            card.style.transform = 'translateY(0) scale(1)';
        });
        document.getElementById('closeCongrats').addEventListener('click', () => {
            overlay.style.opacity = '0';
            setTimeout(() => {
                overlay.remove();
                const after = window.__afterCongrats;
                window.__afterCongrats = null;
                if (after) after();
            }, 320);
        });
    }

    function injectStyles() {
        if (document.getElementById('nav-global-styles')) return;
        const link = document.createElement('link');
        link.id = 'nav-global-styles';
        link.rel = 'stylesheet';
        link.href = 'css/navigation.css';
        document.head.appendChild(link);
    }

    function handleGlobalClick(e) {
        // Ignore if clicking oninteractive elements that aren't the backdrop
        if (e.target.closest('button, a, input, select, textarea') && !e.target.closest('.nav-modal-overlay')) return;

        processTap();
    }

    function handleGlobalTouch(e) {
        // Optional: specific touch logic if needed, but click usually handles it for mobile too
    }

    function processTap() {
        const currentTime = new Date().getTime();
        const tapGap = currentTime - lastTapTime;

        if (tapGap < TAP_THRESHOLD) {
            tapCount++;
        } else {
            tapCount = 1;
        }

        lastTapTime = currentTime;

        if (tapCount >= TAP_COUNT_TARGET) {
            openNavigation();
            tapCount = 0; // Reset
        }
    }

    function currentNavItems() {
        const isSuperAdmin = localStorage.getItem('userType') === '3';
        const currentPath = window.location.pathname.split('/').pop() || 'index.html';

        const navItems = [
            { href: 'categories.html', icon: 'fas fa-shopping-cart', text: 'Ventas' },
            { href: 'abonos.html', icon: 'fas fa-receipt', text: 'Abonos' },
            { href: 'vendidos.html', icon: 'fas fa-tags', text: 'Vendidos' },
            { href: 'historial.html', icon: 'fas fa-history', text: 'Historial' },
             { href: 'inventario.html', icon: 'fas fa-warehouse', text: 'Inventario' },

            { href: 'productos.html', icon: 'fas fa-box', text: 'Productos' },
            { href: 'liquidados.html', icon: 'fas fa-check-double', text: 'Liquidados' },
            { href: 'gastos.html', icon: 'fas fa-wallet', text: 'Gastos' },
            { href: 'liquidacion.html', icon: 'fas fa-cash-register', text: 'Liquidación' },
            { href: 'historial-liquidaciones.html', icon: 'fas fa-list-alt', text: 'His. Liq.' },
            { href: 'ajustes.html', icon: 'fas fa-cogs', text: 'Ajustes' }
        ];

        let navHtml = '';
        navItems.forEach(item => {
            if (item.href !== currentPath) {
                navHtml += `
                    <a href="${item.href}" class="nav-item">
                        <i class="${item.icon}"></i>
                        <span>${item.text}</span>
                    </a>`;
            }
        });

        if (isSuperAdmin && currentPath !== 'superAdmin.html') {
            navHtml += `
                <a href="superAdmin.html" class="nav-item admin-exclusive">
                    <i class="fas fa-user-shield"></i>
                    <span>Super Admin</span>
                </a>`;
        }

        return navHtml;
    }

    function renderNavInto(dlg) {
        // El init de ModalAnimado mueve los hijos al panel; re-renderizar cada vez
        // destruye la estructura animada, así que solo se pinta la primera vez.
        if (dlg._maListo) return;
        dlg.innerHTML = `
            <button class="ma-x" type="button" data-modal-cerrar aria-label="Cerrar"></button>
            <h2>Navegación Global</h2>
            <p>Selecciona un destino</p>
            <div class="nav-grid">
                ${currentNavItems()}
                <a href="#" class="nav-item logout" onclick="handleLogout(event)">
                    <i class="fas fa-sign-out-alt"></i>
                    <span>Salir</span>
                </a>
            </div>
        `;
    }

    function openNavigation() {
        // Si el modal animado está disponible, usar <dialog> con animación de dibujo
        if (window.ModalAnimado) {
            let dlg = document.getElementById('globalNavDialog');
            if (!dlg) {
                dlg = document.createElement('dialog');
                dlg.id = 'globalNavDialog';
                dlg.setAttribute('data-modal-animado', '');
                document.body.appendChild(dlg);
            }
            renderNavInto(dlg);
            window.ModalAnimado.abrir('globalNavDialog');
            return;
        }
        if (document.getElementById('globalNavModal')) {
            const modal = document.getElementById('globalNavModal');
            modal.classList.add('show');
            return;
        }

        const isSuperAdmin = localStorage.getItem('userType') === '3';
        const currentPath = window.location.pathname.split('/').pop() || 'index.html';

        const overlay = document.createElement('div');
        overlay.id = 'globalNavModal';
        overlay.className = 'nav-modal-overlay';

        const navItems = [
            { href: 'categories.html', icon: 'fas fa-shopping-cart', text: 'Ventas' },
            { href: 'abonos.html', icon: 'fas fa-receipt', text: 'Abonos' },
            { href: 'vendidos.html', icon: 'fas fa-tags', text: 'Vendidos' },
            { href: 'historial.html', icon: 'fas fa-history', text: 'Historial' },
            { href: 'inventario.html', icon: 'fas fa-warehouse', text: 'Inventario' },
            { href: 'productos.html', icon: 'fas fa-box', text: 'Productos' },
            { href: 'liquidados.html', icon: 'fas fa-check-double', text: 'Liquidados' },
            { href: 'gastos.html', icon: 'fas fa-wallet', text: 'Gastos' },
            { href: 'liquidacion.html', icon: 'fas fa-cash-register', text: 'Liquidación' },
            { href: 'historial-liquidaciones.html', icon: 'fas fa-list-alt', text: 'His. Liq.' },
            { href: 'ajustes.html', icon: 'fas fa-cogs', text: 'Ajustes' }
        ];

        let navHtml = '';

        // Filter out current page and "Recibos" (already absent from arrays)
        navItems.forEach(item => {
            if (item.href !== currentPath) {
                navHtml += `
                    <a href="${item.href}" class="nav-item">
                        <i class="${item.icon}"></i>
                        <span>${item.text}</span>
                    </a>`;
            }
        });

        if (isSuperAdmin && currentPath !== 'superAdmin.html') {
            navHtml += `
                <a href="superAdmin.html" class="nav-item admin-exclusive">
                    <i class="fas fa-user-shield"></i>
                    <span>Super Admin</span>
                </a>`;
        }

        overlay.innerHTML = `
            <div class="nav-modal-content">
                <div class="nav-header">
                    <h2>Navegación Global</h2>
                    <p>Selecciona un destino</p>
                </div>
                <div class="nav-grid">
                    ${navHtml}
                    <a href="#" class="nav-item logout" onclick="handleLogout(event)">
                        <i class="fas fa-sign-out-alt"></i>
                        <span>Salir</span>
                    </a>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        // Animation
        setTimeout(() => overlay.classList.add('show'), 10);

        // Close logic
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) closeNavigation();
        });

        // Prevention of multiple initializations
        window.handleLogout = async function (e) {
            e.preventDefault();
            if (typeof window.showConfirm === 'function') {
                if (await window.showConfirm('¿Estás seguro de que deseas cerrar sesión?')) {
                    performLogout();
                }
            } else if (confirm('¿Estás seguro de que deseas cerrar sesión?')) {
                performLogout();
            }
        };
    }

    function closeNavigation() {
        const modal = document.getElementById('globalNavModal');
        if (modal) {
            modal.classList.remove('show');
        }
    }

    function performLogout() {
        const referralFlags = {};
        Object.keys(localStorage).forEach(key => {
            if (key.startsWith('jcReferral')) referralFlags[key] = localStorage.getItem(key);
        });
        localStorage.clear();
        Object.entries(referralFlags).forEach(([key, value]) => localStorage.setItem(key, value));
        sessionStorage.clear();
        window.location.href = 'index.html';
    }

    function showReferralWelcome() {
        if (!shouldShowReferralFab()) {
            sessionStorage.removeItem('showReferralWelcome');
            return;
        }
        if (sessionStorage.getItem('showReferralWelcome') !== '1') return;
        if (hasSeenReferralOnboarding()) { sessionStorage.removeItem('showReferralWelcome'); return; }
        if (document.getElementById('referralWelcomeModal')) return;

        sessionStorage.removeItem('showReferralWelcome');
        injectReferralFab();
        const existingFab = document.getElementById('referralFab');
        if (existingFab) {
            existingFab.style.opacity = '0';
            existingFab.style.pointerEvents = 'none';
        }

        const overlay = document.createElement('div');
        overlay.id = 'referralWelcomeModal';
        overlay.style.cssText = `
            position: fixed;
            inset: 0;
            background: rgba(22, 19, 16, 0.62);
            backdrop-filter: blur(10px);
            z-index: 99998;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0;
            transition: opacity 0.3s ease, background 0.55s ease;
            padding: 10px;
            overflow-y: auto;
        `;

        overlay.innerHTML = `
            <div id="referralWelcomeCard" style="
                position: relative;
                width: 100%;
                max-width: 400px;
                margin: auto;
                background: #fff;
                border: 1px solid #e7ddc9;
                border-radius: 22px;
                padding: 20px 18px 16px;
                box-shadow: 0 24px 60px rgba(22, 19, 16, 0.28);
                text-align: center;
                transform: translateY(24px) scale(0.96);
                opacity: 0;
                transition: transform 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 0.3s ease;
                font-family: 'Inter', system-ui, sans-serif;
                max-height: calc(100dvh - 20px);
                overflow-y: auto;
            ">
                <div style="
                    width: 54px;
                    height: 54px;
                    margin: 0 auto 10px;
                    border-radius: 50%;
                    background: linear-gradient(160deg, #3f9e70, #245f46);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: #fff;
                    box-shadow: 0 10px 24px rgba(47, 125, 91, 0.3);
                ">
                    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor"
                        stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 3v3.2M10.4 4.6h3.2"></path>
                        <circle cx="8.5" cy="12" r="3.1"></circle>
                        <path d="M3.2 21a5.3 5.3 0 0 1 10.6 0"></path>
                        <circle cx="17.2" cy="12.8" r="2.4"></circle>
                        <path d="M15.4 21a4.8 4.8 0 0 1 5.4-4.7"></path>
                    </svg>
                </div>
                <p style="font-size: 11px; letter-spacing: .18em; text-transform: uppercase; color: #2f7d5b; font-weight: 800; margin: 0 0 5px;">Referidos</p>
                <h2 style="font-size: 21px; line-height: 1.15; color: #161310; margin: 0 0 6px; font-weight: 800;">Invita y gana 1 mes gratis</h2>
                <p style="font-size: 12.5px; line-height: 1.45; color: #7c7466; margin: 0 0 12px;">Comparte tu código. Cuando tu invitado active su cuenta, ganas 1 mes de CAJOMA gratis.</p>

                <div style="background: #faf8f3; border: 1.5px dashed #d8c8a8; border-radius: 14px; padding: 10px 12px; margin-bottom: 9px;">
                    <span style="display: block; font-size: 10.5px; letter-spacing: .14em; text-transform: uppercase; color: #7c7466; font-weight: 700; margin-bottom: 3px;">Tu código</span>
                    <strong id="referralWelcomeCode" style="display: block; font-size: 27px; letter-spacing: .22em; color: #26221c; font-weight: 800; font-variant-numeric: tabular-nums;">······</strong>
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px;">
                    <button id="copyReferralCode" type="button" class="rw-btn rw-secondary" disabled>
                        <i class="fas fa-copy"></i> Copiar
                    </button>
                    <button id="shareReferralWhatsapp" type="button" class="rw-btn rw-whatsapp" disabled>
                        <i class="fab fa-whatsapp"></i> WhatsApp
                    </button>
                </div>

                <button id="acceptReferralOnboarding" type="button" class="rw-btn rw-primary">Entendido</button>
            </div>
        `;

        if (!document.getElementById('referralOnboardingStyles')) {
            const style = document.createElement('style');
            style.id = 'referralOnboardingStyles';
            style.textContent = `
                #referralWelcomeModal .rw-btn {
                    display: flex; align-items: center; justify-content: center; gap: 6px;
                    width: 100%; padding: 11px 8px; border: none; border-radius: 12px;
                    font-family: 'Inter', system-ui, sans-serif; font-size: 13px; font-weight: 700;
                    cursor: pointer; transition: transform .18s ease, filter .18s ease, opacity .18s ease;
                }
                #referralWelcomeModal .rw-btn:hover { transform: translateY(-1px); filter: brightness(1.04); }
                #referralWelcomeModal .rw-btn:active { transform: translateY(0); }
                #referralWelcomeModal .rw-btn:disabled { cursor: not-allowed; opacity: .55; transform: none; filter: none; }
                #referralWelcomeModal .rw-secondary { background: #f2ece0; color: #26221c; border: 1px solid #e7ddc9; }
                #referralWelcomeModal .rw-whatsapp { background: #25d366; color: #fff; }
                #referralWelcomeModal .rw-primary {
                    background: linear-gradient(135deg, #3f9e70, #245f46); color: #fff;
                    box-shadow: 0 8px 20px rgba(47, 125, 91, 0.28);
                }
            `;
            document.head.appendChild(style);
        }

        document.body.appendChild(overlay);
        requestAnimationFrame(() => {
            overlay.style.opacity = '1';
            const card = document.getElementById('referralWelcomeCard');
            card.style.opacity = '1';
            card.style.transform = 'translateY(0) scale(1)';
        });

        setReferralActionsEnabled(false);
        loadReferralCode();

        document.getElementById('copyReferralCode').addEventListener('click', async () => {
            if (!referralCodeValue) return;
            const ok = await copyReferralText(referralCodeValue);
            const btn = document.getElementById('copyReferralCode');
            const original = btn.innerHTML;
            btn.innerHTML = ok ? '<i class="fas fa-check"></i> ¡Copiado!' : '<i class="fas fa-times"></i> No se pudo';
            setTimeout(() => { btn.innerHTML = original; }, 1600);
        });

        document.getElementById('shareReferralWhatsapp').addEventListener('click', () => {
            if (!referralCodeValue) return;
            const link = new URL(`register.html?ref=${encodeURIComponent(referralCodeValue)}`, window.location.href).href;
            const text = `¡Hola! Te recomiendo CAJOMA para organizar tu negocio. Regístrate con mi código ${referralCodeValue} y recibe 25% de descuento en tu primer mes: ${link}`;
            window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
        });

        document.getElementById('acceptReferralOnboarding').addEventListener('click', () => {
            markReferralOnboardingSeen();
            collapseReferralIntoFab(overlay, document.getElementById('referralWelcomeCard'), document.getElementById('referralFab'));
        });
    }

    function setReferralActionsEnabled(enabled) {
        ['copyReferralCode', 'shareReferralWhatsapp'].forEach(id => {
            const btn = document.getElementById(id);
            if (!btn) return;
            btn.disabled = !enabled;
        });
    }

    async function copyReferralText(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (_) {
            try {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                const ok = document.execCommand('copy');
                ta.remove();
                return ok;
            } catch (_) {
                return false;
            }
        }
    }

    function collapseReferralIntoFab(overlay, card, fab) {
        const cardRect = card ? card.getBoundingClientRect() : null;
        const fabRect = fab ? fab.getBoundingClientRect() : null;
        overlay.style.pointerEvents = 'none';
        overlay.style.background = 'rgba(22, 19, 16, 0)';
        if (card && cardRect) {
            const targetX = fabRect ? fabRect.left + fabRect.width / 2 : 42;
            const targetY = fabRect ? fabRect.top + fabRect.height / 2 : window.innerHeight - 41;
            const dx = targetX - (cardRect.left + cardRect.width / 2);
            const dy = targetY - (cardRect.top + cardRect.height / 2);
            card.style.transition = 'transform .55s cubic-bezier(.4, 0, .2, 1), opacity .55s ease';
            card.style.transform = `translate(${dx}px, ${dy}px) scale(.12)`;
            card.style.opacity = '0';
        }
        setTimeout(() => {
            const f = document.getElementById('referralFab');
            if (f) {
                f.style.opacity = '1';
                f.style.pointerEvents = 'auto';
            }
        }, 300);
        setTimeout(() => {
            overlay.remove();
            const f = document.getElementById('referralFab');
            if (f) {
                f.style.opacity = '1';
                f.style.pointerEvents = 'auto';
            }
            showReferralHint();
        }, 560);
    }

    function showReferralHint() {
        if (hasSeenReferralHint()) return;
        markReferralHintSeen();
        if (document.getElementById('referralHintOverlay')) return;

        const overlay = document.createElement('div');
        overlay.id = 'referralHintOverlay';
        overlay.style.cssText = `
            position: fixed;
            inset: 0;
            background: rgba(22, 19, 16, 0.55);
            backdrop-filter: blur(3px);
            z-index: 99996;
        `;

        const tip = document.createElement('a');
        tip.id = 'referralHintTip';
        tip.href = 'referidos.html';
        tip.textContent = 'Presiona aquí cuando quieras invitar a alguien';
        tip.style.cssText = `
            position: fixed;
            left: 16px;
            bottom: calc(78px + env(safe-area-inset-bottom));
            max-width: 220px;
            background: #fff;
            border: 1px solid #e7ddc9;
            border-radius: 14px;
            padding: 10px 12px;
            font-family: 'Inter', system-ui, sans-serif;
            font-size: 12.5px;
            font-weight: 700;
            line-height: 1.35;
            color: #245f46;
            text-decoration: none;
            box-shadow: 0 12px 30px rgba(22, 19, 16, 0.22);
            z-index: 99997;
        `;

        if (!document.getElementById('referralHintStyles')) {
            const style = document.createElement('style');
            style.id = 'referralHintStyles';
            style.textContent = `
                #referralHintTip::after {
                    content: "";
                    position: absolute;
                    left: 22px;
                    bottom: -6px;
                    width: 12px;
                    height: 12px;
                    background: #fff;
                    border-right: 1px solid #e7ddc9;
                    border-bottom: 1px solid #e7ddc9;
                    transform: rotate(45deg);
                }
                #referralHintTip:hover { background: #f2ece0; }
            `;
            document.head.appendChild(style);
        }

        const cleanup = () => {
            overlay.remove();
            tip.remove();
        };
        overlay.addEventListener('click', cleanup);
        tip.addEventListener('click', cleanup);
        const fab = document.getElementById('referralFab');
        if (fab) fab.addEventListener('click', cleanup, { once: true });

        document.body.appendChild(overlay);
        document.body.appendChild(tip);
    }

    let referralCodeValue = '';

    async function loadReferralCode() {
        const el = document.getElementById('referralWelcomeCode');
        if (!el) return;
        referralCodeValue = '';
        setReferralActionsEnabled(false);
        try {
            const token = localStorage.getItem('authToken') || localStorage.getItem('jwtToken') || localStorage.getItem('token');
            const userId = getCurrentUserId();
            if (!userId) { el.textContent = '------'; return; }
            const res = await fetch(`https://losiones-fjt0.onrender.com/api/referido/${userId}`, {
                headers: token ? { 'Authorization': `Bearer ${token}` } : {}
            });
            if (!res.ok) { el.textContent = '------'; return; }
            const data = await res.json();
            referralCodeValue = data.codigoReferido || '';
            el.textContent = referralCodeValue || '------';
            setReferralActionsEnabled(!!referralCodeValue);
        } catch (e) {
            el.textContent = '------';
        }
    }

    // Export close function to window for programmatic use
    window.closeGlobalNav = closeNavigation;

    // Run when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
