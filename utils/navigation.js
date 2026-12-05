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

    function init() {
        injectStyles();
        document.addEventListener('click', handleGlobalClick);
        document.addEventListener('touchstart', handleGlobalTouch, { passive: true });
        injectSupportButton();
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
            showCongratsModal({
                icon: '✅',
                title: '¡Tu cuenta está activa!',
                message: 'Tu cuenta fue aprobada y ya puedes usar JC-C. ¡Bienvenido a la familia JC-C!'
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
            message: `${ref} ya activó su cuenta con tu código. JC-C te obsequia 1 mes gratis por referirlo. ¡Sigue compartiendo y gana más!`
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
        const isAdmin = localStorage.getItem('userType') === '2' || localStorage.getItem('userType') === '3';
        const isSuperAdmin = localStorage.getItem('userType') === '3';
        const currentPath = window.location.pathname.split('/').pop() || 'index.html';

        const navItems = [
            { href: 'categories.html', icon: 'fas fa-shopping-cart', text: 'Ventas' },
            { href: 'abonos.html', icon: 'fas fa-receipt', text: 'Abonos' },
            { href: 'vendidos.html', icon: 'fas fa-tags', text: 'Vendidos' },
            { href: 'historial.html', icon: 'fas fa-history', text: 'Historial' },
             { href: 'referidos.html', icon: 'fas fa-user-friends', text: 'Referidos' },
             { href: 'inventario.html', icon: 'fas fa-warehouse', text: 'Inventario' },

            { href: 'productos.html', icon: 'fas fa-box', text: 'Productos' },
            { href: 'liquidados.html', icon: 'fas fa-check-double', text: 'Liquidados' },
            { href: 'gastos.html', icon: 'fas fa-wallet', text: 'Gastos' },
            { href: 'liquidacion.html', icon: 'fas fa-cash-register', text: 'Liquidación' },
            { href: 'historial-liquidaciones.html', icon: 'fas fa-list-alt', text: 'His. Liq.' },
            { href: 'ajustes.html', icon: 'fas fa-cogs', text: 'Ajustes' }
        ];

        const adminItems = [
            { href: 'admin.html', icon: 'fas fa-user-cog', text: 'Admin' },
            { href: 'GestorVendedores.html', icon: 'fas fa-users-cog', text: 'Vendedores' },
            { href: 'trabajadores.html', icon: 'fas fa-user-group', text: 'Trabajadores' },
            { href: 'inspeccion-liquidacion.html', icon: 'fas fa-search-dollar', text: 'Inspección' },
            { href: 'saleDetails.html', icon: 'fas fa-info-circle', text: 'Detalles' },
            { href: 'fix-liquidations.html', icon: 'fas fa-tools', text: 'Fix Liq.' }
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

        if (isAdmin) {
            adminItems.forEach(item => {
                if (item.href !== currentPath) {
                    navHtml += `
                        <a href="${item.href}" class="nav-item admin-exclusive">
                            <i class="${item.icon}"></i>
                            <span>${item.text}</span>
                        </a>`;
                }
            });
        }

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

        const isAdmin = localStorage.getItem('userType') === '2' || localStorage.getItem('userType') === '3';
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
            { href: 'referidos.html', icon: 'fas fa-user-friends', text: 'Referidos' },
            { href: 'inventario.html', icon: 'fas fa-warehouse', text: 'Inventario' },
            { href: 'productos.html', icon: 'fas fa-box', text: 'Productos' },
            { href: 'liquidados.html', icon: 'fas fa-check-double', text: 'Liquidados' },
            { href: 'gastos.html', icon: 'fas fa-wallet', text: 'Gastos' },
            { href: 'liquidacion.html', icon: 'fas fa-cash-register', text: 'Liquidación' },
            { href: 'historial-liquidaciones.html', icon: 'fas fa-list-alt', text: 'His. Liq.' },
            { href: 'ajustes.html', icon: 'fas fa-cogs', text: 'Ajustes' }
        ];

        const adminItems = [
            { href: 'admin.html', icon: 'fas fa-user-cog', text: 'Admin' },
            { href: 'GestorVendedores.html', icon: 'fas fa-users-cog', text: 'Vendedores' },
            { href: 'trabajadores.html', icon: 'fas fa-user-group', text: 'Trabajadores' },
            { href: 'inspeccion-liquidacion.html', icon: 'fas fa-search-dollar', text: 'Inspección' },
            { href: 'saleDetails.html', icon: 'fas fa-info-circle', text: 'Detalles' },
            { href: 'fix-liquidations.html', icon: 'fas fa-tools', text: 'Fix Liq.' }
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

        if (isAdmin) {
            adminItems.forEach(item => {
                if (item.href !== currentPath) {
                    navHtml += `
                        <a href="${item.href}" class="nav-item admin-exclusive">
                            <i class="${item.icon}"></i>
                            <span>${item.text}</span>
                        </a>`;
                }
            });
        }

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
        localStorage.clear();
        sessionStorage.clear();
        window.location.href = 'index.html';
    }

    function showReferralWelcome() {
        if (sessionStorage.getItem('showReferralWelcome') !== '1') return;
        if (document.getElementById('referralWelcomeModal')) return;

        sessionStorage.removeItem('showReferralWelcome');

        const overlay = document.createElement('div');
        overlay.id = 'referralWelcomeModal';
        overlay.style.cssText = `
            position: fixed;
            inset: 0;
            background: rgba(22, 19, 16, 0.72);
            backdrop-filter: blur(12px);
            z-index: 99998;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0;
            transition: opacity 0.35s ease;
            padding: 20px;
        `;

        overlay.innerHTML = `
            <div style="
                position: relative;
                width: 100%;
                max-width: 440px;
                background: linear-gradient(160deg, #26221c 0%, #161310 100%);
                border: 1px solid rgba(231, 221, 201, 0.18);
                border-radius: 24px;
                padding: 38px 32px 32px;
                box-shadow: 0 25px 70px rgba(0, 0, 0, 0.45);
                text-align: center;
                overflow: hidden;
                transform: translateY(30px) scale(0.92);
                opacity: 0;
                transition: transform 0.45s cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 0.35s ease;
            " id="referralWelcomeCard">
                <div style="
                    position: absolute;
                    top: -80px;
                    left: -80px;
                    width: 220px;
                    height: 220px;
                    background: radial-gradient(circle, rgba(63, 158, 112, 0.35), transparent 70%);
                    border-radius: 50%;
                    pointer-events: none;
                "></div>
                <div style="
                    position: absolute;
                    bottom: -100px;
                    right: -60px;
                    width: 240px;
                    height: 240px;
                    background: radial-gradient(circle, rgba(216, 200, 168, 0.16), transparent 70%);
                    border-radius: 50%;
                    pointer-events: none;
                "></div>

                <button id="closeReferralWelcome" style="
                    position: absolute;
                    top: 16px;
                    right: 18px;
                    background: rgba(255,255,255,0.08);
                    border: none;
                    color: rgba(255,255,255,0.75);
                    width: 32px;
                    height: 32px;
                    border-radius: 50%;
                    cursor: pointer;
                    font-size: 16px;
                    z-index: 2;
                ">&times;</button>

                <div style="
                    width: 78px;
                    height: 78px;
                    margin: 0 auto 20px;
                    border-radius: 50%;
                    background: linear-gradient(160deg, #3f9e70, #245f46);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 38px;
                    box-shadow: 0 10px 30px rgba(47, 125, 91, 0.4);
                    animation: referralFloat 2.5s ease-in-out infinite;
                ">🎁</div>

                <p style="
                    color: #d8c8a8;
                    font-size: 12px;
                    letter-spacing: 2px;
                    text-transform: uppercase;
                    margin: 0 0 8px;
                    font-weight: 700;
                ">REFERIDOS</p>

                <h2 style="
                    color: white;
                    font-size: 30px;
                    font-weight: 800;
                    margin: 0 0 14px;
                    text-shadow: 0 2px 10px rgba(0,0,0,0.3);
                ">¡Refiere y gana!</h2>

                <p style="
                    color: rgba(255,255,255,0.9);
                    font-size: 16px;
                    line-height: 1.6;
                    margin: 0 0 22px;
                ">Comparte JC-C con alguien más. Si acepta usando tu código, ganas <strong style="color:#e7ddc9">1 mes de uso completamente gratis</strong>.</p>

                <div style="
                    background: rgba(255,255,255,0.06);
                    border: 1px solid rgba(231,221,201,0.15);
                    border-radius: 16px;
                    padding: 16px;
                    margin-bottom: 22px;
                ">
                    <span style="color: rgba(255,255,255,0.6); font-size: 12px; display: block; margin-bottom: 6px;">TU CÓDIGO</span>
                    <strong id="referralWelcomeCode" style="color: white; font-size: 26px; letter-spacing: 6px;">······</strong>
                </div>

                <button id="goToReferrals" style="
                    width: 100%;
                    background: linear-gradient(160deg, #3f9e70, #245f46);
                    color: white;
                    border: none;
                    border-radius: 16px;
                    padding: 16px 24px;
                    font-size: 16px;
                    font-weight: 700;
                    cursor: pointer;
                    box-shadow: 0 8px 24px rgba(47,125,91,0.35);
                    transition: transform 0.2s ease, filter 0.2s ease;
                ">Ver mis referidos</button>
            </div>
        `;

        const style = document.createElement('style');
        style.id = 'referralWelcomeStyles';
        style.textContent = `
            @keyframes referralFloat {
                0%, 100% { transform: translateY(0); }
                50% { transform: translateY(-8px); }
            }
            #goToReferrals:hover { transform: translateY(-2px); filter: brightness(1.08); }
            #goToReferrals:active { transform: translateY(0); }
            #closeReferralWelcome:hover { background: rgba(255,255,255,0.16); color: white; }
        `;
        document.head.appendChild(style);

        document.body.appendChild(overlay);
        requestAnimationFrame(() => {
            overlay.style.opacity = '1';
            const card = document.getElementById('referralWelcomeCard');
            card.style.opacity = '1';
            card.style.transform = 'translateY(0) scale(1)';
        });

        function closeModal() {
            overlay.style.opacity = '0';
            setTimeout(() => overlay.remove(), 350);
        }

        document.getElementById('closeReferralWelcome').addEventListener('click', closeModal);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });
        document.getElementById('goToReferrals').addEventListener('click', () => {
            window.location.href = 'referidos.html';
        });

        loadReferralCode();
    }

    async function loadReferralCode() {
        const el = document.getElementById('referralWelcomeCode');
        if (!el) return;
        try {
            const token = localStorage.getItem('authToken') || localStorage.getItem('jwtToken') || localStorage.getItem('token');
            let userId = localStorage.getItem('userId');
            if (!userId && token) {
                try {
                    const payload = JSON.parse(atob(token.split('.')[1]));
                    userId = payload.id;
                    if (userId) localStorage.setItem('userId', userId);
                } catch (_) {}
            }
            if (!userId) { el.textContent = '------'; return; }
            const res = await fetch(`https://losiones-fjt0.onrender.com/api/referido/${userId}`, {
                headers: token ? { 'Authorization': `Bearer ${token}` } : {}
            });
            if (!res.ok) { el.textContent = '------'; return; }
            const data = await res.json();
            el.textContent = data.codigoReferido || '------';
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
