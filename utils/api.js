import { getToken, getDemoDeviceId, removeToken } from "./auth.js";

// Cambiado temporalmente a localhost para que puedas probar los cambios del backend localmente
const API_URL = "https://losiones-fjt0.onrender.com/api";

export function showDemoLimitModal() {
    if (document.getElementById("demoLimitOverlay")) return;

    const overlay = document.createElement("div");
    overlay.id = "demoLimitOverlay";
    overlay.style.cssText = `
        position: fixed;
        inset: 0;
        background: rgba(22, 19, 16, 0.76);
        backdrop-filter: blur(7px);
        -webkit-backdrop-filter: blur(7px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        z-index: 2147483647;
        pointer-events: auto;
    `;

    overlay.innerHTML = `
        <div role="dialog" aria-modal="true" aria-label="Límite de demo alcanzado" style="
            width: min(100%, 460px);
            background: #ffffff;
            border-radius: 24px;
            padding: 32px 28px 28px;
            box-shadow: 0 30px 80px rgba(0,0,0,0.35);
            text-align: center;
            font-family: 'Poppins', system-ui, -apple-system, sans-serif;
            color: #26221c;
            position: relative;
        ">
            <div style="
                width: 72px;
                height: 72px;
                margin: 0 auto 18px;
                border-radius: 20px;
                background: #161310;
                display: flex;
                align-items: center;
                justify-content: center;
                overflow: hidden;
                box-shadow: 0 12px 28px rgba(22,19,16,0.22);
            ">
                <img src="${new URL('../icons/logo.svg', import.meta.url).href}" alt="CAJOMA" style="width:100%;height:100%;object-fit:cover;display:block;">
            </div>
            <p style="margin:0 0 10px; font-size:12px; letter-spacing:.18em; text-transform:uppercase; color:#7c7466; font-weight:700;">Cuenta demo</p>
            <h2 style="margin:0 0 14px; font-size:28px; line-height:1.15; color:#161310; font-family:'Montserrat',sans-serif; font-weight:800;">
                CAJOMA <span style="color:#2f7d5b;">- CONTABLE</span>
            </h2>
            <p style="margin:0 0 24px; font-size:15px; line-height:1.7; color:#5f584f;">
                Para seguir utilizando <strong style="font-family:'Montserrat',sans-serif; font-weight:800; color:#161310;">CAJOMA - CONTABLE</strong> debes adquirir tu suscripción.
            </p>
            <button id="demoLimitCreateAccountBtn" style="
                width: 100%;
                border: none;
                border-radius: 14px;
                padding: 15px 20px;
                background: #2f7d5b;
                color: #ffffff;
                font-size: 15px;
                font-weight: 700;
                font-family: 'Poppins', system-ui, -apple-system, sans-serif;
                cursor: pointer;
                box-shadow: 0 10px 24px rgba(47,125,91,0.28);
            ">Crear cuenta</button>
        </div>
    `;

    // Bloquear cierre: no cerrar por click afuera ni Escape
    overlay.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
    });
    const blockKeys = (e) => {
        if (!document.getElementById("demoLimitOverlay")) {
            document.removeEventListener("keydown", blockKeys, true);
            return;
        }
        if (e.key === "Escape" || e.key === "Esc") {
            e.preventDefault();
            e.stopPropagation();
        }
    };
    document.addEventListener("keydown", blockKeys, true);

    overlay.style.setProperty("display", "flex", "important");
    overlay.style.setProperty("visibility", "visible", "important");
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    (document.body || document.documentElement).appendChild(overlay);

    const btn = document.getElementById("demoLimitCreateAccountBtn");
    if (btn) {
        btn.addEventListener("click", () => {
            try { removeToken(); } catch (_) {}
            localStorage.removeItem("isDemo");
            sessionStorage.clear();
            window.location.href = new URL("../register.html", import.meta.url).href;
        });
    }
}

if (typeof window !== "undefined" && !window.__demoLimitFetchPatched) {
    window.__demoLimitFetchPatched = true;
    const originalFetch = window.fetch.bind(window);
    window.fetch = async function (...args) {
        const response = await originalFetch(...args);
        if (response.status === 403) {
            try {
                const clone = response.clone();
                const contentType = clone.headers.get("content-type");
                if (contentType && contentType.includes("application/json")) {
                    const data = await clone.json();
                    if (data && data.code === "DEMO_LIMIT_REACHED") {
                        showDemoLimitModal();
                    }
                }
            } catch (_) {}
        }
        return response;
    };
}

export async function apiFetch(endpoint, method = "GET", body = null, token = null) {
    const headers = { "Content-Type": "application/json" };

    // Si no se proporciona token, intentar obtenerlo del localStorage
    const authToken = token || getToken();

    if (authToken) {
        headers["Authorization"] = `Bearer ${authToken}`;
    }

    const demoDeviceId = getDemoDeviceId();
    if (demoDeviceId) {
        headers["X-Demo-Device-Id"] = demoDeviceId;
    }

    try {
        const response = await fetch(`${API_URL}${endpoint}`, {
            method,
            headers,
            body: body ? JSON.stringify(body) : null,
        });


        // Si la respuesta no es JSON válido, manejarlo antes de intentar parsearlo
        const contentType = response.headers.get("content-type");
        if (!contentType || !contentType.includes("application/json")) {
            const text = await response.text();
            throw new Error(`Error inesperado: ${text}`);
        }

        const data = await response.json();

        if (!response.ok) {
            if (response.status === 403 && data.code === "DEMO_LIMIT_REACHED") {
                showDemoLimitModal(data);
                const err = new Error(data.error || "Límite de demo alcanzado");
                err.code = "DEMO_LIMIT_REACHED";
                throw err;
            }
            // Si es error de autenticación, solo limpiar el token, no redirigir automáticamente
            if (response.status === 401) {
                localStorage.removeItem("authToken");
            }
            throw new Error(data.error || "Error en la solicitud");
        }

        return data;
    } catch (error) {
        console.error("Error en apiFetch:", error.message);
        throw error;
    }
}
