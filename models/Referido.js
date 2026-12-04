const mongoose = require("mongoose");

// Registro (log) de una conversión por referido.
// El código pertenece al usuario (User.codigoReferido) y puede usarse muchas veces.
const ReferidoSchema = new mongoose.Schema({
    codigo: { type: String, required: true, index: true },
    usuarioCreador: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    usuarioReferido: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    estado: { type: String, enum: ["pendiente", "completado", "cancelado"], default: "pendiente" },
    fechaCompletado: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model("Referido", ReferidoSchema);
