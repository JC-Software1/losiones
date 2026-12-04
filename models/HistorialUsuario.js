const mongoose = require("mongoose");

const HistorialUsuarioSchema = new mongoose.Schema({
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tipo: {
        type: String,
        enum: ["solicitud", "aprobacion", "rechazo", "pago", "referido_ganado", "mes_gratis", "bloqueo", "desbloqueo", "nota"],
        required: true
    },
    descripcion: { type: String, default: "" },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: true });

module.exports = mongoose.model("HistorialUsuario", HistorialUsuarioSchema);
