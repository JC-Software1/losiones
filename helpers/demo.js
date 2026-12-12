const bcrypt = require("bcrypt");
const User = require("../models/Users");
const Sale = require("../models/Sale");
const Product = require("../models/Product");
const Expense = require("../models/Expense");
const CashMovement = require("../models/CashMovement");
const DailyLiquidation = require("../models/DailyLiquidation");
const Receipt = require("../models/receipt");
const VendedorAsignado = require("../models/VendedorAsignado");
const { seedDemoData } = require("./demoSeed");

const DEMO_ADMIN_USER = "demo";
const DEMO_WORKER_USER = "demo.worker";

async function ensureDemo() {
    let admin = await User.findOne({ username: DEMO_ADMIN_USER });
    if (!admin) {
        const hash = await bcrypt.hash("demo1234", 10);
        const venc = new Date();
        venc.setFullYear(venc.getFullYear() + 5);
        admin = await User.create({
            name: "Negocio Demo",
            businessName: "Negocio Demo CAJOMA",
            username: DEMO_ADMIN_USER,
            password: hash,
            tipo: 2,
            esDemo: true,
            estadoCuenta: "activo",
            pagado: true,
            fechaPago: new Date(),
            fechaVencimiento: venc,
            referidoDeshabilitado: true
        });
    }

    let worker = await User.findOne({ username: DEMO_WORKER_USER });
    if (!worker) {
        const hash = await bcrypt.hash("demo1234", 10);
        worker = await User.create({
            name: "Trabajador Demo",
            username: DEMO_WORKER_USER,
            password: hash,
            tipo: 1,
            jefe: admin._id,
            permisos: true,
            businessName: admin.businessName,
            businessNit: admin.businessNit,
            esDemo: true,
            estadoCuenta: "activo",
            pagado: true,
            fechaPago: new Date(),
            fechaVencimiento: admin.fechaVencimiento,
            referidoDeshabilitado: true
        });
    }

    if (admin.codigoReferido) {
        admin.codigoReferido = null;
        await admin.save();
    }
    if (worker.codigoReferido) {
        worker.codigoReferido = null;
        await worker.save();
    }

    await VendedorAsignado.findOneAndUpdate(
        { administrador: admin._id, vendedor: worker._id },
        { administrador: admin._id, vendedor: worker._id, fechaAsignacion: new Date() },
        { upsert: true, new: true }
    );

    return { admin, worker };
}

async function resetDemoData(ids) {
    await Promise.all([
        Sale.deleteMany({ user: { $in: ids } }),
        Product.deleteMany({ user: { $in: ids } }),
        Expense.deleteMany({ user: { $in: ids } }),
        CashMovement.deleteMany({ user: { $in: ids } }),
        DailyLiquidation.deleteMany({ user: { $in: ids } }),
        Receipt.deleteMany({ userId: { $in: ids } })
    ]);
    await User.updateMany(
        { _id: { $in: ids } },
        { $set: { demoLastReset: new Date(), demoSeedVersion: 0 } }
    );
}

// La demo conserva sus datos entre sesiones (sin reinicio automático).
// resetDemoData queda disponible solo para mantenimiento manual.
async function maybeResetDemo() {
    const { admin, worker } = await ensureDemo();
    try {
        await seedDemoData(admin, worker);
    } catch (error) {
        console.error("Error al sembrar datos demo:", error);
    }
    return { admin, worker };
}

module.exports = { ensureDemo, maybeResetDemo, resetDemoData, DEMO_ADMIN_USER, DEMO_WORKER_USER };
