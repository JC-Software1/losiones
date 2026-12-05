const express = require("express");
const router = express.Router();
const Referido = require("../models/Referido");
const User = require("../models/Users");
const { asegurarCodigoReferido } = require("../helpers/referidos");

// GET /api/referido/:userId - Código y estadísticas del usuario
router.get("/:userId", async (req, res) => {
    try {
        const user = await User.findById(req.params.userId);
        if (!user) return res.status(404).json({ error: "Usuario no encontrado" });

        if (user.esDemo) {
            return res.json({
                codigoReferido: null,
                referidosActivos: 0,
                bonoMesGratis: false,
                totalReferidos: 0,
                referidos: [],
                esDemo: true
            });
        }

        await asegurarCodigoReferido(user);

        const referidos = await Referido.find({ usuarioCreador: user._id, estado: "completado" })
            .populate("usuarioReferido", "name username businessName");

        res.json({
            codigoReferido: user.codigoReferido,
            referidosActivos: user.referidosActivos || 0,
            bonoMesGratis: !!user.bonoMesGratis,
            totalReferidos: referidos.length,
            referidos: referidos.map(r => ({
                codigo: r.codigo,
                usado: true,
                fechaCreacion: r.createdAt,
                usuarioReferido: r.usuarioReferido
                    ? (r.usuarioReferido.businessName || r.usuarioReferido.name || r.usuarioReferido.username)
                    : null
            }))
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
