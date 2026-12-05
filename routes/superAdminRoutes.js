const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const router = express.Router();
const auth = require("../middleware/auth");
const User = require("../models/Users");
const Config = require("../models/Config");
const Referido = require("../models/Referido");
const HistorialUsuario = require("../models/HistorialUsuario");
const { sumarMesGratis, registrarHistorial, asegurarCodigoReferido } = require("../helpers/referidos");

function soloSuperAdmin(req, res, next) {
    if (req.user.tipo !== 3) {
        return res.status(403).json({ error: "Solo el super administrador puede acceder" });
    }
    next();
}

async function getConfig() {
    let cfg = await Config.findOne({ key: "global" });
    if (!cfg) cfg = await Config.create({ key: "global" });
    return cfg;
}

/* ---------------- CONFIGURACIÓN (valor mensualidad) ---------------- */
router.get("/config", auth, soloSuperAdmin, async (req, res) => {
    try {
        const cfg = await getConfig();
        res.json(cfg);
    } catch (e) {
        res.status(500).json({ error: "Error al obtener configuración" });
    }
});

router.put("/config", auth, soloSuperAdmin, async (req, res) => {
    try {
        const { monthlyPrice, nequi, breB, supportWhatsapp, discountPercent } = req.body;
        const cfg = await getConfig();
        if (monthlyPrice !== undefined) cfg.monthlyPrice = Number(monthlyPrice) || 0;
        if (nequi !== undefined) cfg.nequi = nequi;
        if (breB !== undefined) cfg.breB = breB;
        if (supportWhatsapp !== undefined) cfg.supportWhatsapp = supportWhatsapp;
        if (discountPercent !== undefined) cfg.discountPercent = Number(discountPercent) || 0;
        await cfg.save();
        res.json({ message: "Configuración actualizada", config: cfg });
    } catch (e) {
        res.status(500).json({ error: "Error al guardar configuración" });
    }
});

/* ---------------- SOLICITUDES ---------------- */
router.get("/solicitudes", auth, soloSuperAdmin, async (req, res) => {
    try {
        const solicitudes = await User.find({ estadoCuenta: "pendiente" })
            .select("-password")
            .populate("referidoPor", "name username businessName codigoReferido")
            .sort({ createdAt: -1 });
        res.json(solicitudes);
    } catch (e) {
        res.status(500).json({ error: "Error al obtener solicitudes" });
    }
});

router.post("/solicitudes/:id/aprobar", auth, soloSuperAdmin, async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: "Solicitud no válida" });
        }

        const solicitud = await User.findById(req.params.id);
        if (!solicitud) return res.status(404).json({ error: "Solicitud no encontrada" });
        if (solicitud.estadoCuenta !== "pendiente") {
            return res.status(400).json({ error: "Esta solicitud ya fue procesada" });
        }

        const hoy = new Date();
        solicitud.estadoCuenta = "activo";
        solicitud.pagado = true;
        solicitud.fechaPago = hoy;
        const venc = new Date(hoy);
        venc.setMonth(venc.getMonth() + 1);
        solicitud.fechaVencimiento = venc;

        // Recompensa al referidor (una sola vez por nueva cuenta aprobada).
        // Se comprueba el log de Referido para que un reintento no duplique el premio.
        let recompensaAplicada = false;
        const yaRecompensado = solicitud.referidoRecompensaAplicada ||
            !!(await Referido.exists({ usuarioReferido: solicitud._id }));

        if (
            solicitud.referidoPor &&
            !solicitud.referidoDeshabilitado &&
            !yaRecompensado
        ) {
            const dueno = await User.findById(solicitud.referidoPor);
            if (dueno) {
                dueno.fechaVencimiento = sumarMesGratis(dueno);
                dueno.referidosActivos = (dueno.referidosActivos || 0) + 1;
                dueno.bonoMesGratis = true;

                const codigoLog = solicitud.codigoReferidoUsado ||
                    dueno.codigoReferido ||
                    (await asegurarCodigoReferido(dueno));

                dueno.pendingCongrats = dueno.pendingCongrats || [];
                dueno.pendingCongrats.push(JSON.stringify({
                    tipo: "referido_ganado",
                    referido: solicitud.businessName || solicitud.name || solicitud.username
                }));
                await dueno.save();

                solicitud.referidoRecompensaAplicada = true;
                recompensaAplicada = true;

                // El log no debe impedir la aprobación si el índice legado aún existe.
                try {
                    await Referido.create({
                        codigo: codigoLog,
                        usuarioCreador: dueno._id,
                        usuarioReferido: solicitud._id,
                        estado: "completado",
                        fechaCompletado: hoy
                    });
                } catch (errorLog) {
                    console.error("No se pudo registrar el log de referido:", errorLog.message);
                }

                await registrarHistorial(
                    dueno._id,
                    "referido_ganado",
                    `Ganaste 1 mes gratis por referir a ${solicitud.businessName || solicitud.name}`,
                    { referido: solicitud._id, nuevoUsuario: solicitud.username },
                    req.user.id
                );
                await registrarHistorial(
                    dueno._id,
                    "mes_gratis",
                    "Se sumaron 30 días por referido (completado)",
                    { nuevaFechaVencimiento: dueno.fechaVencimiento },
                    req.user.id
                );
            }
        }

        solicitud.pendingCongrats = solicitud.pendingCongrats || [];
        solicitud.pendingCongrats.push("activada");

        await solicitud.save();

        await registrarHistorial(
            solicitud._id,
            "aprobacion",
            "Solicitud aprobada y pago registrado" + (recompensaAplicada ? " (recompensa de referido aplicada)" : ""),
            { montoPagado: req.body && req.body.montoPagado !== undefined ? req.body.montoPagado : null, recompensaAplicada },
            req.user.id
        );

        res.json({
            message: "Solicitud aprobada. El usuario ya puede iniciar sesión.",
            recompensaAplicada,
            fechaPago: solicitud.fechaPago,
            fechaVencimiento: solicitud.fechaVencimiento
        });
    } catch (e) {
        console.error("Error aprobando solicitud:", e);
        res.status(500).json({
            error: "Error al aprobar la solicitud",
            detalle: e.message
        });
    }
});

// Rechazar / eliminar (borra la solicitud)
router.delete("/solicitudes/:id", auth, soloSuperAdmin, async (req, res) => {
    try {
        const solicitud = await User.findById(req.params.id);
        if (!solicitud) return res.status(404).json({ error: "Solicitud no encontrada" });
        if (solicitud.estadoCuenta === "activo") {
            return res.status(400).json({ error: "No puedes eliminar una cuenta activa desde aquí" });
        }
        await User.findByIdAndDelete(req.params.id);
        res.json({ message: "Solicitud eliminada" });
    } catch (e) {
        res.status(500).json({ error: "Error al eliminar la solicitud" });
    }
});

// Deshabilitar el referido de una solicitud (con confirmación en frontend)
router.post("/solicitudes/:id/deshabilitar-referido", auth, soloSuperAdmin, async (req, res) => {
    try {
        const solicitud = await User.findById(req.params.id);
        if (!solicitud) return res.status(404).json({ error: "Solicitud no encontrada" });
        solicitud.referidoPor = null;
        solicitud.codigoReferidoUsado = null;
        solicitud.referidoDeshabilitado = true;
        await solicitud.save();
        await registrarHistorial(
            solicitud._id,
            "nota",
            "Referido deshabilitado manualmente por el super admin",
            {},
            req.user.id
        );
        res.json({ message: "Referido deshabilitado para esta cuenta" });
    } catch (e) {
        res.status(500).json({ error: "Error al deshabilitar referido" });
    }
});

/* ---------------- ADMINISTRADORES Y TRABAJADORES ---------------- */
router.get("/admins", auth, soloSuperAdmin, async (req, res) => {
    try {
        const admins = await User.find({ tipo: 2, estadoCuenta: { $ne: "pendiente" } })
            .select("-password")
            .sort({ createdAt: -1 });
        res.json(admins);
    } catch (e) {
        res.status(500).json({ error: "Error al obtener administradores" });
    }
});

router.get("/historial/:userId", auth, soloSuperAdmin, async (req, res) => {
    try {
        const historial = await HistorialUsuario.find({ usuario: req.params.userId })
            .sort({ createdAt: -1 })
            .limit(200);
        res.json(historial);
    } catch (e) {
        res.status(500).json({ error: "Error al obtener historial" });
    }
});

router.get("/trabajadores/:userId", auth, soloSuperAdmin, async (req, res) => {
    try {
        const trabajadores = await User.find({ jefe: req.params.userId })
            .select("-password")
            .sort({ createdAt: -1 });
        res.json(trabajadores);
    } catch (e) {
        res.status(500).json({ error: "Error al obtener trabajadores" });
    }
});

// Habilitar o deshabilitar la creación de otras sedes para un administrador
router.put("/admins/:id/otra-sede", auth, soloSuperAdmin, async (req, res) => {
    try {
        const admin = await User.findById(req.params.id);
        if (!admin || admin.tipo !== 2) {
            return res.status(404).json({ error: "Administrador no encontrado" });
        }
        const habilitar = req.body.puedeCrearSedes !== undefined
            ? Boolean(req.body.puedeCrearSedes)
            : !admin.puedeCrearSedes;

        admin.puedeCrearSedes = habilitar;
        await admin.save();

        await registrarHistorial(
            admin._id,
            "nota",
            habilitar
                ? "Super admin habilitó la creación de otras sedes"
                : "Super admin deshabilitó la creación de otras sedes",
            { puedeCrearSedes: habilitar },
            req.user.id
        );

        res.json({
            message: habilitar
                ? "Creación de otras sedes habilitada para este administrador"
                : "Creación de otras sedes deshabilitada para este administrador",
            puedeCrearSedes: admin.puedeCrearSedes
        });
    } catch (e) {
        res.status(500).json({ error: "Error al actualizar permiso de otra sede" });
    }
});

// Entrar/inspeccionar la cuenta de un administrador
router.post("/admins/:id/inspeccionar", auth, soloSuperAdmin, async (req, res) => {
    try {
        const admin = await User.findById(req.params.id);
        if (!admin || admin.tipo !== 2) {
            return res.status(404).json({ error: "Administrador no encontrado" });
        }

        const token = jwt.sign(
            {
                id: admin._id,
                tipo: admin.tipo,
                username: admin.username,
                impersonatedBy: req.user.id
            },
            process.env.JWT_SECRET,
            { expiresIn: "6h" }
        );

        res.json({
            token,
            admin: {
                id: admin._id,
                name: admin.name,
                businessName: admin.businessName,
                username: admin.username
            }
        });
    } catch (e) {
        res.status(500).json({ error: "Error al inspeccionar administrador" });
    }
});

module.exports = router;
