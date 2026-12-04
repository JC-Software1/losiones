const mongoose = require("mongoose");

const ReferidoSchema = new mongoose.Schema({
    codigo: { type: String, unique: true, default: null }, // Código alfanumérico de 6 caracteres
    usuarioCreador: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    usuarioReferido: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    usado: { type: Boolean, default: false },
    fechaCreacion: { type: Date, default: Date.now },
    fechaUsado: { type: Date, default: null }
}, {
    timestamps: true
});

// Generar código alfanumérico único de 6 caracteres si no existe
ReferidoSchema.pre('save', async function(next) {
    if (!this.codigo) {
        const caracteres = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let codigo;
        let existe = true;
        
        while (existe) {
            codigo = '';
            for (let i = 0; i < 6; i++) {
                codigo += caracteres.charAt(Math.floor(Math.random() * caracteres.length));
            }
            // Verificar si ya existe en la base de datos
            const existe = await mongoose.model('Referido').findOne({ codigo });
            existe = !!existe;
        }
        this.codigo = codigo;
    }
    next();
});

module.exports = mongoose.model("Referido", ReferidoSchema);
