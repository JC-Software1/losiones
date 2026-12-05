import { apiFetch } from "./utils/api.js";
import { logout, getUserInfo, isAuthenticated, getToken, setToken } from "./utils/auth.js";
import { showNotification, showConfirm } from "./utils/notifications.js";

/* ---------------- Guard de acceso ---------------- */
const info = getUserInfo();
if (!isAuthenticated() || !info || info.tipo !== 3) {
    window.location.href = "index.html";
}

/* ---------------- Estado ---------------- */
let solicitudes = [];
let admins = [];
let config = {};

/* ---------------- Utilidades ---------------- */
function money(n) {
    return "$" + Number(n || 0).toLocaleString("es-CO");
}

function fecha(d) {
    if (!d) return "—";
    try {
        return new Date(d).toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });
    } catch (e) { return "—"; }
}

function fechaHora(d) {
    if (!d) return "—";
    try {
        return new Date(d).toLocaleString("es-CO", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch (e) { return "—"; }
}

function esc(str) {
    return String(str == null ? "" : str)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

let toastTimer;
function toast(msg, type = "ok") {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.className = "toast show" + (type === "error" ? " error" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = "toast"; }, 3200);
}

function openModal(title, html) {
    document.getElementById("modalTitle").textContent = title;
    document.getElementById("modalBody").innerHTML = html;
    document.getElementById("modalOverlay").classList.add("show");
}
function closeModal() {
    document.getElementById("modalOverlay").classList.remove("show");
}

/* ---------------- Tabs ---------------- */
function setupTabs() {
    document.querySelectorAll(".tab").forEach(tab => {
        tab.addEventListener("click", () => {
            document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
            document.querySelectorAll(".section").forEach(s => s.classList.remove("active"));
            tab.classList.add("active");
            document.getElementById("sec-" + tab.dataset.tab).classList.add("active");
        });
    });
}

/* ---------------- Carga de datos ---------------- */
async function cargarTodo() {
    await Promise.all([cargarSolicitudes(), cargarAdmins(), cargarConfig()]);
}

async function cargarConfig() {
    try {
        config = await apiFetch("/superadmin/config", "GET");
        document.getElementById("monthlyPrice").value = config.monthlyPrice || "";
        document.getElementById("discountPercent").value = config.discountPercent ?? 25;
        document.getElementById("nequi").value = config.nequi || "";
        document.getElementById("breB").value = config.breB || "";
        document.getElementById("supportWhatsapp").value = config.supportWhatsapp || "";
    } catch (e) {
        toast("No se pudo cargar la configuración", "error");
    }
}

async function cargarSolicitudes() {
    const grid = document.getElementById("solicitudesGrid");
    try {
        solicitudes = await apiFetch("/superadmin/solicitudes", "GET");
        renderSolicitudes();
    } catch (e) {
        grid.innerHTML = `<div class="empty">No se pudieron cargar las solicitudes.</div>`;
    }
}

async function cargarAdmins() {
    const grid = document.getElementById("adminsGrid");
    try {
        admins = await apiFetch("/superadmin/admins", "GET");
        renderAdmins();
    } catch (e) {
        grid.innerHTML = `<div class="empty">No se pudieron cargar los administradores.</div>`;
    }
}

/* ---------------- Render: Solicitudes ---------------- */
function renderSolicitudes() {
    const grid = document.getElementById("solicitudesGrid");
    const badge = document.getElementById("solicitudesBadge");
    if (solicitudes.length) {
        badge.style.display = "inline-flex";
        badge.textContent = solicitudes.length;
    } else {
        badge.style.display = "none";
    }

    if (!solicitudes.length) {
        grid.innerHTML = `<div class="empty"><i class="fas fa-inbox" style="font-size:34px;display:block;margin-bottom:10px;color:var(--beige-300)"></i>No hay solicitudes pendientes por ahora.</div>`;
        return;
    }

    grid.innerHTML = solicitudes.map(s => {
        const tieneRef = !!s.referidoPor;
        const refName = s.referidoPor ? (s.referidoPor.businessName || s.referidoPor.name || s.referidoPor.username) : "";
        return `
        <div class="card" data-id="${s._id}">
            <h3>${esc(s.businessName || s.name)}</h3>
            <p class="sub">Solicitud de cuenta · ${fecha(s.createdAt)}</p>
            <div class="meta">
                <span><strong>Usuario:</strong> ${esc(s.username)}</span>
                <span><strong>WhatsApp:</strong> ${esc(s.whatsapp || "—")}</span>
                <span><strong>NIT:</strong> ${esc(s.businessNit || "—")}</span>
                <span><strong>Referido:</strong> ${tieneRef ? esc(refName) : (s.referidoDeshabilitado ? "Deshabilitado / duplicado" : "Sin referido")}</span>
            </div>
            <div class="actions">
                <button class="btn btn-primary" data-action="aprobar"><i class="fas fa-check"></i> Aprobar</button>
                ${s.whatsapp ? `<a class="btn btn-wa" href="https://wa.me/${esc(s.whatsapp.replace(/[^0-9]/g, ""))}" target="_blank"><i class="fab fa-whatsapp"></i> WhatsApp</a>` : ""}
                ${tieneRef ? `<button class="btn btn-warn" data-action="desref"><i class="fas fa-link-slash"></i> Deshabilitar referido</button>` : ""}
                <button class="btn btn-danger" data-action="rechazar"><i class="fas fa-trash"></i> Rechazar</button>
            </div>
        </div>`;
    }).join("");

    grid.querySelectorAll(".card").forEach(card => {
        const id = card.dataset.id;
        card.querySelectorAll("[data-action]").forEach(btn => {
            btn.addEventListener("click", () => handleSolicitud(id, btn.dataset.action, btn));
        });
    });
}

async function handleSolicitud(id, action, btn) {
    const sol = solicitudes.find(s => s._id === id);
    if (!sol) return;

    if (action === "aprobar") {
        const ok = await showConfirm(`¿Aprobar la cuenta de "${sol.businessName || sol.name}"? Se registrará el pago de hoy y se activará el acceso.`);
        if (!ok) return;
        btn.disabled = true;
        try {
            const res = await apiFetch(`/superadmin/solicitudes/${id}/aprobar`, "POST", {});
            toast(res.recompensaAplicada
                ? "Solicitud aprobada. Se otorgó 1 mes gratis al referidor."
                : "Solicitud aprobada. El usuario ya puede iniciar sesión.");
            await cargarTodo();
        } catch (e) {
            toast(e.message, "error");
            btn.disabled = false;
        }
    }

    if (action === "desref") {
        const ok = await showConfirm("¿Deshabilitar el referido de esta solicitud? No se otorgará el mes gratis al referidor.");
        if (!ok) return;
        btn.disabled = true;
        try {
            await apiFetch(`/superadmin/solicitudes/${id}/deshabilitar-referido`, "POST", {});
            toast("Referido deshabilitado.");
            await cargarSolicitudes();
        } catch (e) {
            toast(e.message, "error");
            btn.disabled = false;
        }
    }

    if (action === "rechazar") {
        const ok = await showConfirm("¿Rechazar y eliminar esta solicitud definitivamente?");
        if (!ok) return;
        btn.disabled = true;
        try {
            await apiFetch(`/superadmin/solicitudes/${id}`, "DELETE");
            toast("Solicitud eliminada.");
            await cargarSolicitudes();
        } catch (e) {
            toast(e.message, "error");
            btn.disabled = false;
        }
    }
}

/* ---------------- Render: Administradores ---------------- */
function renderAdmins() {
    const grid = document.getElementById("adminsGrid");
    if (!admins.length) {
        grid.innerHTML = `<div class="empty">No hay administradores registrados.</div>`;
        return;
    }
    grid.innerHTML = admins.map(a => {
        const bloqueado = !!a.bloqueado;
        return `
        <div class="card" data-id="${a._id}">
            <h3>${esc(a.businessName || a.name)}</h3>
            <p class="sub">@${esc(a.username)} · ${a.esDemo ? "Cuenta demo" : "Administrador"}</p>
            <div class="meta">
                <span><strong>NIT:</strong> ${esc(a.businessNit || "—")}</span>
                <span><strong>WhatsApp:</strong> ${esc(a.whatsapp || "—")}</span>
                <span><strong>Pago:</strong> ${fecha(a.fechaPago)} · <strong>Vence:</strong> ${fecha(a.fechaVencimiento)}</span>
                <span>${bloqueado ? '<span class="pill off"><i class="fas fa-lock"></i> Bloqueado</span>' : '<span class="pill ok"><i class="fas fa-circle-check"></i> Activo</span>'} ${a.pagado ? '<span class="pill ok">Pagado</span>' : '<span class="pill warn">Sin pago</span>'} ${a.puedeCrearSedes ? '<span class="pill ok"><i class="fas fa-store"></i> Otra sede</span>' : ''}</span>
            </div>
            <div class="actions">
                <button class="btn btn-primary" data-action="inspeccionar"><i class="fas fa-eye"></i> Inspeccionar</button>
                <button class="btn btn-ghost" data-action="historial"><i class="fas fa-clock-rotate-left"></i> Historial</button>
                <button class="btn btn-ghost" data-action="trabajadores"><i class="fas fa-users"></i> Trabajadores</button>
                <button class="btn ${a.puedeCrearSedes ? 'btn-primary' : 'btn-ghost'}" data-action="otraSede"><i class="fas fa-store"></i> ${a.puedeCrearSedes ? 'Otra sede: Activa' : 'Habilitar otra sede'}</button>
                <button class="btn ${bloqueado ? 'btn-primary' : 'btn-warn'}" data-action="bloqueo"><i class="fas ${bloqueado ? 'fa-lock-open' : 'fa-lock'}"></i> ${bloqueado ? 'Desbloquear' : 'Bloquear'}</button>
                <button class="btn btn-ghost" data-action="pago"><i class="fas fa-calendar-check"></i> Fecha pago</button>
                <button class="btn btn-ghost" data-action="editar"><i class="fas fa-pen"></i> Editar</button>
                <button class="btn btn-danger" data-action="eliminar"><i class="fas fa-trash"></i> Eliminar</button>
            </div>
        </div>`;
    }).join("");

    grid.querySelectorAll(".card").forEach(card => {
        const id = card.dataset.id;
        card.querySelectorAll("[data-action]").forEach(btn => {
            btn.addEventListener("click", () => handleAdmin(id, btn.dataset.action, btn));
        });
    });
}

async function handleAdmin(id, action, btn) {
    const admin = admins.find(a => a._id === id);
    if (!admin) return;

    if (action === "inspeccionar") {
        const ok = await showConfirm(`¿Entrar al panel del administrador ${admin.businessName || admin.name} (@${admin.username})?`);
        if (!ok) return;
        btn.disabled = true;
        try {
            const res = await apiFetch(`/superadmin/admins/${id}/inspeccionar`, "POST", {});
            const currentToken = getToken();
            if (currentToken) {
                sessionStorage.setItem("superAdminTokenBackup", currentToken);
                sessionStorage.setItem("superAdminInspectingName", admin.businessName || admin.name || admin.username);
            }
            sessionStorage.removeItem("adminMode");
            sessionStorage.removeItem("vendedorId");
            sessionStorage.removeItem("vendedorName");
            setToken(res.token);
            localStorage.setItem("userId", res.admin.id || "");
            localStorage.setItem("userName", res.admin.username || "");
            localStorage.setItem("userType", "2");
            window.location.href = "GestorVendedores.html";
        } catch (e) {
            toast(e.message, "error");
            btn.disabled = false;
        }
        return;
    }

    if (action === "historial") {
        openModal(`Historial · ${admin.businessName || admin.name}`, `<div class="empty">Cargando historial...</div>`);
        try {
            const data = await apiFetch(`/superadmin/historial/${id}`, "GET");
            if (!data.length) {
                document.getElementById("modalBody").innerHTML = `<div class="empty">Sin movimientos registrados.</div>`;
                return;
            }
            document.getElementById("modalBody").innerHTML = data.map(h => `
                <div class="history-item">
                    <div class="history-dot"></div>
                    <div>
                        <div class="t">${esc(h.descripcion || h.tipo)}</div>
                        <div class="d">${esc(h.tipo)}</div>
                        <div class="f">${fechaHora(h.createdAt)}</div>
                    </div>
                </div>`).join("");
        } catch (e) {
            document.getElementById("modalBody").innerHTML = `<div class="empty">No se pudo cargar el historial.</div>`;
        }
        return;
    }

    if (action === "trabajadores") {
        openModal(`Trabajadores · ${admin.businessName || admin.name}`, `<div class="empty">Cargando trabajadores...</div>`);
        const footer = `<div style="margin-top:16px" id="workerFormWrap"></div>`;
        try {
            const data = await apiFetch(`/superadmin/trabajadores/${id}`, "GET");
            const list = data.length ? data.map(w => `
                <div class="history-item">
                    <div class="history-dot" style="background:var(--amber)"></div>
                    <div>
                        <div class="t">${esc(w.name)} <span class="pill ${w.bloqueado ? 'off' : 'ok'}">${w.bloqueado ? 'Bloqueado' : 'Activo'}</span></div>
                        <div class="d">@${esc(w.username)} · WhatsApp: ${esc(w.whatsapp || "—")}</div>
                    </div>
                </div>`).join("") : `<div class="empty">Este administrador no tiene trabajadores vinculados.</div>`;

            const form = `
                <div class="field" style="margin-top:6px">
                    <label>Crear trabajador</label>
                </div>
                <form id="workerForm" style="display:grid;gap:10px">
                    <input class="field input" id="wName" placeholder="Nombre del trabajador" required style="padding:12px;border:1.5px solid var(--beige-200);border-radius:12px">
                    <input id="wUser" placeholder="Usuario" required style="padding:12px;border:1.5px solid var(--beige-200);border-radius:12px">
                    <input id="wPass" type="password" placeholder="Contraseña (mín. 6)" required style="padding:12px;border:1.5px solid var(--beige-200);border-radius:12px">
                    <input id="wWa" placeholder="WhatsApp (opcional)" style="padding:12px;border:1.5px solid var(--beige-200);border-radius:12px">
                    <button class="btn btn-primary" type="submit"><i class="fas fa-plus"></i> Crear trabajador</button>
                </form>`;
            document.getElementById("modalBody").innerHTML = list + footer;
            document.getElementById("workerFormWrap").innerHTML = form;
            document.getElementById("workerForm").addEventListener("submit", async (ev) => {
                ev.preventDefault();
                try {
                    await apiFetch("/admin/crear-trabajador", "POST", {
                        name: document.getElementById("wName").value.trim(),
                        username: document.getElementById("wUser").value.trim(),
                        password: document.getElementById("wPass").value,
                        whatsapp: document.getElementById("wWa").value.trim(),
                        jefeId: id
                    });
                    toast("Trabajador creado.");
                    handleAdmin(id, "trabajadores");
                } catch (e) { toast(e.message, "error"); }
            });
        } catch (e) {
            document.getElementById("modalBody").innerHTML = `<div class="empty">No se pudieron cargar los trabajadores.</div>`;
        }
        return;
    }

    if (action === "otraSede") {
        const habilitar = !admin.puedeCrearSedes;
        const ok = await showConfirm(habilitar
            ? `¿Habilitar la creación de otras sedes para ${admin.businessName || admin.name}?`
            : `¿Deshabilitar la creación de otras sedes para ${admin.businessName || admin.name}?`);
        if (!ok) return;
        btn.disabled = true;
        try {
            const res = await apiFetch(`/superadmin/admins/${id}/otra-sede`, "PUT", { puedeCrearSedes: habilitar });
            toast(res.message || "Permiso actualizado.");
            await cargarAdmins();
        } catch (e) {
            toast(e.message, "error");
            btn.disabled = false;
        }
        return;
    }

    if (action === "bloqueo") {
        const willBlock = !admin.bloqueado;
        const ok = await showConfirm(willBlock
            ? "¿Bloquear esta cuenta? No podrá iniciar sesión."
            : "¿Desbloquear esta cuenta?");
        if (!ok) return;
        btn.disabled = true;
        try {
            await apiFetch(`/auth/users/${id}/${willBlock ? "block" : "unblock"}`, "PUT");
            toast(willBlock ? "Cuenta bloqueada." : "Cuenta desbloqueada.");
            await cargarAdmins();
        } catch (e) { toast(e.message, "error"); btn.disabled = false; }
        return;
    }

    if (action === "pago") {
        const today = new Date().toISOString().slice(0, 10);
        const val = prompt("Fecha de pago (AAAA-MM-DD):", admin.fechaPago ? new Date(admin.fechaPago).toISOString().slice(0, 10) : today);
        if (!val) return;
        try {
            await apiFetch(`/auth/users/${id}/fecha-pago`, "PUT", { fechaPago: val });
            toast("Fecha de pago actualizada.");
            await cargarAdmins();
        } catch (e) { toast(e.message, "error"); }
        return;
    }

    if (action === "editar") {
        openModal(`Editar · ${admin.businessName || admin.name}`, `
            <form id="editAdminForm" style="display:grid;gap:12px">
                <div class="field"><label>Nombre completo</label><input id="eName" value="${esc(admin.name)}" required></div>
                <div class="field"><label>Usuario</label><input id="eUser" value="${esc(admin.username)}" required></div>
                <div class="field"><label>Nombre del negocio</label><input id="eBiz" value="${esc(admin.businessName || '')}"></div>
                <div class="field"><label>NIT</label><input id="eNit" value="${esc(admin.businessNit || '')}"></div>
                <div class="field"><label>WhatsApp</label><input id="eWa" value="${esc(admin.whatsapp || '')}"></div>
                <div class="field"><label>Nueva contraseña (opcional)</label><input id="ePass" type="password" placeholder="Dejar vacío para no cambiar"></div>
                <button class="btn btn-primary" type="submit"><i class="fas fa-floppy-disk"></i> Guardar</button>
            </form>`);
        document.getElementById("editAdminForm").addEventListener("submit", async (ev) => {
            ev.preventDefault();
            try {
                await apiFetch(`/auth/users/${id}`, "PUT", {
                    name: document.getElementById("eName").value.trim(),
                    username: document.getElementById("eUser").value.trim(),
                    password: document.getElementById("ePass").value || undefined,
                    businessName: document.getElementById("eBiz").value.trim(),
                    businessNit: document.getElementById("eNit").value.trim(),
                    whatsapp: document.getElementById("eWa").value.trim(),
                    tipo: 2
                });
                toast("Administrador actualizado.");
                closeModal();
                await cargarAdmins();
            } catch (e) { toast(e.message, "error"); }
        });
        return;
    }

    if (action === "eliminar") {
        const ok = await showConfirm("¿Eliminar este administrador definitivamente? Esta acción no se puede deshacer.");
        if (!ok) return;
        try {
            await apiFetch(`/auth/users/${id}`, "DELETE");
            toast("Administrador eliminado.");
            await cargarAdmins();
        } catch (e) { toast(e.message, "error"); }
    }
}

/* ---------------- Config ---------------- */
function setupConfig() {
    document.getElementById("configForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = document.getElementById("saveConfigBtn");
        btn.disabled = true;
        try {
            await apiFetch("/superadmin/config", "PUT", {
                monthlyPrice: Number(document.getElementById("monthlyPrice").value) || 0,
                discountPercent: Number(document.getElementById("discountPercent").value) || 0,
                nequi: document.getElementById("nequi").value.trim(),
                breB: document.getElementById("breB").value.trim(),
                supportWhatsapp: document.getElementById("supportWhatsapp").value.trim()
            });
            toast("Configuración guardada.");
        } catch (e) {
            toast(e.message, "error");
        } finally {
            btn.disabled = false;
        }
    });
}

/* ---------------- Init ---------------- */
function init() {
    if (info) {
        document.getElementById("userInfo").textContent = `${info.username || "Super Admin"} · Super Administrador`;
    }
    setupTabs();
    setupConfig();

    document.getElementById("modalClose").addEventListener("click", closeModal);
    document.getElementById("modalOverlay").addEventListener("click", (e) => {
        if (e.target.id === "modalOverlay") closeModal();
    });
    document.getElementById("logoutBtn").addEventListener("click", async () => {
        const ok = await showConfirm("¿Cerrar sesión?");
        if (ok) logout();
    });
    document.getElementById("refreshBtn").addEventListener("click", async () => {
        toast("Actualizando...");
        await cargarTodo();
    });

    cargarTodo();
}

document.addEventListener("DOMContentLoaded", init);
