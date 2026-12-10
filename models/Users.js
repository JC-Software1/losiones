const mongoose = require("mongoose");



const PermisosSchema = new mongoose.Schema({
    // Permisos de Productos
    verProductos: { type: Boolean, default: true },
    crearProductos: { type: Boolean, default: true },
    editarProductos: { type: Boolean, default: true },
    eliminarProductos: { type: Boolean, default: false },
    marcarVendido: { type: Boolean, default: true },

    // Permisos de Ventas
    verVentas: { type: Boolean, default: true },
    crearVentas: { type: Boolean, default: true },
    editarVentas: { type: Boolean, default: true },
    eliminarVentas: { type: Boolean, default: false },
    agregarAbonos: { type: Boolean, default: true },
    eliminarAbonos: { type: Boolean, default: false },
    verVentasLiquidadas: { type: Boolean, default: true },

    // Permisos de Gastos
    verGastos: { type: Boolean, default: true },
    crearGastos: { type: Boolean, default: true },
    editarGastos: { type: Boolean, default: true },
    eliminarGastos: { type: Boolean, default: false },

    // Permisos de Liquidación
    realizarLiquidacion: { type: Boolean, default: false },
    verHistorialLiquidaciones: { type: Boolean, default: true },

    // Permisos de Reportes
    verReportes: { type: Boolean, default: true },
    exportarReportes: { type: Boolean, default: false },
    verCostosYGanancias: { type: Boolean, default: true }
}, { _id: false });

const UserSchema = new mongoose.Schema({
    name: { type: String, required: true },
    username: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    tipo: { type: Number, default: 1 },
    bloqueado: { type: Boolean, default: false },
    permisos: { type: Boolean, default: false },
    permisosDetallados: { type: PermisosSchema, default: () => ({}) },
    jefe: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // NUEVOS CAMPOS
    fechaPago: { type: Date, default: null },
    fechaVencimiento: { type: Date, default: null },
    diasAvisoVencimiento: { type: Number, default: 5 },
    motivoBloqueo: { type: String, default: '' },
    fechaBloqueo: { type: Date, default: null },
    pagado: { type: Boolean, default: false },
    // CONFIGURACIÓN DE NEGOCIO PARA FACTURAS
    businessName: { type: String, default: "" },
    businessNit: { type: String, default: "" },
    // SISTEMA DE REFERIDOS
    codigoReferido: { type: String, default: null }, // Código único de 6 caracteres
    referidosActivos: { type: Number, default: 0 }, // Cantidad de referidos que usaron el código
    bonoMesGratis: { type: Boolean, default: false }, // Indica si tiene un mes gratis por referidos
    codigoReferidoUsado: { type: String, default: null }, // Código con el que se registró
    referidoPor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    referidoDeshabilitado: { type: Boolean, default: false },
    referidoRecompensaAplicada: { type: Boolean, default: false },
    whatsapp: { type: String, default: "" },
    estadoCuenta: { type: String, enum: ['activo', 'pendiente', 'rechazado'], default: 'activo' },
    esDemo: { type: Boolean, default: false },
    demoLastReset: { type: Date, default: null },
    demoSeedVersion: { type: Number, default: 0 },
    pendingCongrats: [{ type: String }],
    // ENLACE DE ADMINISTRADOR Y SEDES
    linkedVendedor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    puedeCrearSedes: { type: Boolean, default: false },
    otraSede: { type: Boolean, default: false },
    cuentaDatos: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // CONFIGURACIÓN MATIAS API
    matiasConfig: {
        activo: { type: Boolean, default: false },
        environment: { type: String, default: 'sandbox' },
        token: { type: String, default: '' },
        prefix: { type: String, default: 'FEV' },
        resolutionNumber: { type: String, default: '18760000001' },
        currentNumber: { type: Number, default: 1 },
        from: { type: Number, default: 1 },
        to: { type: Number, default: 1000 },
        nit: { type: String, default: '' },
        dv: { type: String, default: '' },
        razonSocial: { type: String, default: '' },
        email: { type: String, default: 'jcdev.software@gmail.com' },
        direccion: { type: String, default: 'Calle Principal' },
        municipioId: { type: String, default: '149' },
        // Configuración de Impuestos Globales y Notas
        defaultTaxType: { type: String, enum: ['IVA', 'INC', 'NINGUNO'], default: 'NINGUNO' },
        defaultTaxPercent: { type: Number, default: 0 },
        ncPrefix: { type: String, default: 'NC' },
        ncCurrentNumber: { type: Number, default: 1 },
        ndPrefix: { type: String, default: 'ND' },
        ndCurrentNumber: { type: Number, default: 1 }
    }
});

// Método para obtener el token
UserSchema.methods.getMatiasToken = function () {
    return this.matiasConfig ? this.matiasConfig.token : null;
};
{ timestamps: true };

module.exports = mongoose.model("User", UserSchema);
