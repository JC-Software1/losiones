const express = require("express");
const router = express.Router();
const Referido = require("../models/Referido");
const User = require("../models/Users");

// GET /api/referidos/:userId - Obtener códigos y stats del usuario
router.get("/:userId", async (req, res) => {
    try {
        const user = await User.findById(req.params.userId);
        if (!user) return res.status(404).json({ error: "Usuario no encontrado" });
        
        const referidos = await Referido.find({ usuarioCreador: user._id }).populate("usuarioReferido", "name username");
        
        res.json({
            codigoReferido: user.codigoReferido,
            referidosActivos: user.referidosActivos,
            bonoMesGratis: user.bonoMesGratis,
            totalReferidos: referidos.length,
            referidos: referidos.map(r => ({
                codigo: r.codigo,
                usado: r.usado,
                fechaCreacion: r.fechaCreacion,
                usuarioReferido: r.usuarioReferido ? r.usuarioReferido.name : null
            }))
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// POST /api/referidos/validar - Validar código al registrarse/usar
router.post("/validar", async (req, res) => {
    try {
        const { codigo, userId } = req.body;
        
        if (!codigo || !userId) {
            return res.status(400).json({ error: "Código y usuario requeridos" });
        }
        
        const referido = await Referido.findOne({ codigo, usado: false });
        
        if (!referido) {
            return res.status(404).json({ error: "Código no válido o ya usado" });
        }
        
        if (referido.usuarioReferido) {
            return res.status(400).json({ error: "Este código ya fue usado" });
        }
        
        // Marcar como usado y actualizar usuario
        referido.usado = true;
        referido.fechaUsado = new Date();
        referido.usuarioReferido = userId;
        
        await referido.save();
        
        // Actualizar usuario que invitó
        const usuarioCreador = await User.findById(referido.usuarioCreador);
        usuarioCreador.referidosActivos = (usuarioCreador.referidosActivos || 0) + 1;
        
        // Activar bono de mes gratis si alcanzó ciertas referencias
        if (usuarioCreador.referidosActivos >= 3 && !usuarioCreador.bonoMesGratis) {
            usuarioCreador.bonoMesGratis = true;
        }
        
        await usuarioCreador.save();
        
        // Actualizar usuario referido (opcional: agregar info)
        const usuarioReferido = await User.findById(userId);
        
        res.json({
            success: true,
            mensaje: "¡Código válido! Has sido registrado con éxito.",
            referido,
            usuarioCreadorReferidos: usuarioCreador.referidosActivos,
            bonoActivado: usuarioCreador.bonoMesGratis
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// POST /api/referidos/generar - Generar código para un usuario
router.post("/generar", async (req, res) => {
    try {
        const { userId } = req.body;
        
        if (!userId) {
            return res.status(400).json({ error: "ID de usuario requerido" });
        }
        
        const user = await User.findById(userId);
        if (!user) return res.status(404).json({ error: "Usuario no encontrado" });
        
        // Verificar si ya tiene código
        if (user.codigoReferido) {
            return res.status(400).json({ error: "Este usuario ya tiene un código de referido" });
        }
        
        // Crear registro de referido
        const referido = new Referido({
            codigo: user.codigoReferido || null,
            usuarioCreador: user._id
        });
        
        await referido.save();
        
        res.json({
            success: true,
            codigo: referido.codigo,
            mensaje: "Código de referido generado correctamente"
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
