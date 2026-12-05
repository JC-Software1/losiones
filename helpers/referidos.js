const User = require("../models/Users");
const Referido = require("../models/Referido");
const HistorialUsuario = require("../models/HistorialUsuario");

// Normaliza texto: minúsculas y sin espacios (para comparar "H o l a" === "hola")
function normalizar(texto) {
    if (!texto) return "";
    return String(texto).toLowerCase().replace(/\s+/g, "").trim();
}

function generarCodigo() {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    let out = "";
    for (let i = 0; i < 6; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    return out;
}

async function generarCodigoUnico() {
    let codigo;
    let existe = true;
    let intentos = 0;
    while (existe && intentos < 50) {
        codigo = generarCodigo();
        existe = !!(await User.findOne({ codigoReferido: codigo }));
        intentos++;
    }
    return codigo;
}

async function asegurarCodigoReferido(user) {
    if (!user || user.esDemo) {
        return null;
    }
    if (!user.codigoReferido) {
        user.codigoReferido = await generarCodigoUnico();
        await user.save();
    }
    return user.codigoReferido;
}

// Busca el dueño del código de referido
async function buscarDuenoPorCodigo(codigo) {
    if (!codigo) return null;
    return User.findOne({ codigoReferido: String(codigo).trim().toUpperCase() });
}

// Detecta si ya existe una cuenta aprobada con mismo negocio, whatsapp o nit (ignorando mayúsculas/espacios)
async function detectarDuplicado({ businessName, businessNit, whatsapp, excluirId }) {
    const candidatos = await User.find({
        estadoCuenta: "activo",
        _id: { $ne: excluirId || null }
    }).select("businessName businessNit whatsapp username");

    const bn = normalizar(businessName);
    const nit = normalizar(businessNit);
    const wa = normalizar(whatsapp);

    for (const c of candidatos) {
        if (bn && normalizar(c.businessName) === bn) return { duplicado: true, motivo: "nombre de negocio" };
        if (nit && normalizar(c.businessNit) === nit) return { duplicado: true, motivo: "NIT" };
        if (wa && normalizar(c.whatsapp) === wa) return { duplicado: true, motivo: "WhatsApp" };
    }
    return { duplicado: false };
}

async function registrarHistorial(usuario, tipo, descripcion, meta = {}, actor = null) {
    try {
        await HistorialUsuario.create({ usuario, tipo, descripcion, meta, actor });
    } catch (e) {
        console.error("Error guardando historial:", e.message);
    }
}

// Suma 30 días a partir de max(hoy, fechaVencimiento actual)
function sumarMesGratis(user) {
    const hoy = new Date();
    const base = user.fechaVencimiento && user.fechaVencimiento > hoy ? new Date(user.fechaVencimiento) : hoy;
    base.setDate(base.getDate() + 30);
    return base;
}

module.exports = {
    normalizar,
    generarCodigo,
    generarCodigoUnico,
    asegurarCodigoReferido,
    buscarDuenoPorCodigo,
    detectarDuplicado,
    registrarHistorial,
    sumarMesGratis
};
