const express = require("express");
const bcrypt = require("bcrypt");
const validator = require("validator");
const router = express.Router();

const User = require("../models/Users");
const Config = require("../models/Config");
const {
    normalizar,
    buscarDuenoPorCodigo,
    detectarDuplicado,
    registrarHistorial
} = require("../helpers/referidos");

async function getConfig() {
    let cfg = await Config.findOne({ key: "global" });
    if (!cfg) cfg = await Config.create({ key: "global" });
    return cfg;
}

// GET /api/solicitud/config - configuración pública (precio, medios de pago)
router.get("/config", async (req, res) => {
    try {
        const cfg = await getConfig();
        res.json({
            monthlyPrice: cfg.monthlyPrice || 0,
            discountPercent: cfg.discountPercent || 25,
            nequi: cfg.nequi,
            breB: cfg.breB,
            supportWhatsapp: cfg.supportWhatsapp
        });
    } catch (e) {
        res.status(500).json({ error: "Error al obtener configuración" });
    }
});

// POST /api/solicitud/validar-codigo - valida que el código de referido exista
router.post("/validar-codigo", async (req, res) => {
    try {
        const { codigo } = req.body;
        if (!codigo || !codigo.trim()) {
            return res.status(400).json({ valido: false, error: "Escribe un código" });
        }
        const dueno = await buscarDuenoPorCodigo(codigo);
        if (!dueno) {
            return res.status(404).json({
                valido: false,
                error: "Este código de referido no existe, cámbialo o quítalo para crear la cuenta"
            });
        }
        res.json({ valido: true, dueno: dueno.name || dueno.username });
    } catch (e) {
        res.status(500).json({ valido: false, error: "Error validando el código" });
    }
});

// POST /api/solicitud/crear - crea una solicitud de cuenta (queda pendiente)
router.post("/crear", async (req, res) => {
    try {
        const {
            businessName,
            username,
            password,
            whatsapp,
            businessNit = "",
            codigoReferido = ""
        } = req.body;

        if (!businessName || !businessName.trim()) {
            return res.status(400).json({ error: "El nombre del negocio es obligatorio" });
        }
        if (!username || !username.trim()) {
            return res.status(400).json({ error: "El usuario es obligatorio" });
        }
        if (!whatsapp || !whatsapp.trim()) {
            return res.status(400).json({ error: "El WhatsApp es obligatorio" });
        }
        if (!validator.isLength(password || "", { min: 6 })) {
            return res.status(400).json({ error: "La contraseña debe tener al menos 6 caracteres" });
        }

        const existeUsuario = await User.findOne({ username: username.trim() });
        if (existeUsuario) {
            return res.status(400).json({ error: "Ese nombre de usuario ya está en uso" });
        }

        const cfg = await getConfig();

        // Detectar duplicados (mismo negocio / NIT / WhatsApp)
        const dup = await detectarDuplicado({ businessName, businessNit, whatsapp });

        // Validar referido solo si no es duplicado
        let dueno = null;
        let referidoValido = false;
        let codigoNormalizado = "";
        if (!dup.duplicado && codigoReferido && codigoReferido.trim()) {
            dueno = await buscarDuenoPorCodigo(codigoReferido);
            if (!dueno) {
                return res.status(400).json({
                    error: "Este código de referido no existe, cámbialo o quítalo para crear la cuenta",
                    codigoInvalido: true
                });
            }
            referidoValido = true;
            codigoNormalizado = dueno.codigoReferido;
        }

        const hash = await bcrypt.hash(password, 10);
        const solicitud = await User.create({
            name: businessName.trim(),
            businessName: businessName.trim(),
            businessNit: (businessNit || "").trim(),
            username: username.trim(),
            password: hash,
            whatsapp: whatsapp.trim(),
            tipo: 2,
            estadoCuenta: "pendiente",
            codigoReferidoUsado: referidoValido ? codigoNormalizado : null,
            referidoPor: referidoValido ? dueno._id : null,
            referidoDeshabilitado: dup.duplicado
        });

        await registrarHistorial(
            solicitud._id,
            "solicitud",
            `Solicitud de cuenta creada${dup.duplicado ? " (código de referido deshabilitado por duplicado)" : ""}`,
            { duplicado: dup.motivo || null, referido: referidoValido ? codigoNormalizado : null }
        );

        const precioBase = cfg.monthlyPrice || 0;
        const descuento = cfg.discountPercent || 25;
        const precioFinal = referidoValido
            ? Math.round(precioBase * (1 - descuento / 100))
            : precioBase;

        res.status(201).json({
            success: true,
            id: solicitud._id,
            referidoAplicado: referidoValido,
            referidoDeshabilitado: dup.duplicado,
            precioBase,
            descuentoPercent: descuento,
            precioFinal,
            nequi: cfg.nequi,
            breB: cfg.breB,
            supportWhatsapp: cfg.supportWhatsapp
        });
    } catch (e) {
        console.error("Error creando solicitud:", e);
        res.status(500).json({ error: "Error al crear la solicitud" });
    }
});

module.exports = router;
