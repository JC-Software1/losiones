const express = require("express");
const router = express.Router();
const Referido = require("../models/Referido");
const User = require("../models/Users");

function generarCodigo() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let out = '';
    for (let i = 0; i < 6; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    return out;
}

async function generarCodigoUnico() {
    let codigo;
    let existe = true;
    while (existe) {
        codigo = generarCodigo();
        existe = !!(await Referido.findOne({ codigo }));
    }
    return codigo;
}

// GET /api/referidos/:userId - Obtener códigos y stats del usuario
router.get("/:userId", async (req, res) => {
    try {
        const user = await User.findById(req.params.userId);
        if (!user) return res.status(404).json({ error: "Usuario no encontrado" });

        // Si no tiene código, generarlo automáticamente
        if (!user.codigoReferido) {
            const codigo = await generarCodigoUnico();
            user.codigoReferido = codigo;
            await user.save();
            const existente = await Referido.findOne({ usuarioCreador: user._id, usado: false });
            if (!existente) {
                await Referido.create({ codigo, usuarioCreador: user._id });
            }
        }
        
        const referidos = await Referido.find({ usuarioCreador: user._id, usado: true }).populate("usuarioReferido", "name username");
        
        res.json({
            codigoReferido: user.codigoReferido,
            referidosActivos: user.referidosActivos || 0,
            bonoMesGratis: !!user.bonoMesGratis,
            totalReferidos: referidos.length,
            referidos: referidos.map(r => ({
                codigo: r.codigo,
                usado: r.usado,
                fechaCreacion: r.fechaCreacion,
                usuarioReferido: r.usuarioReferido ? (r.usuarioReferido.name || r.usuarioReferido.username) : null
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
