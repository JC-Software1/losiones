const DemoDeviceUsage = require("../models/DemoDeviceUsage");

const LABELS = {
    products: "productos",
    sales: "ventas",
    expenses: "gastos",
    abonos: "abonos",
    liquidations: "liquidaciones",
    receipts: "recibos",
    acueductoClientes: "clientes",
    acueductoAbonos: "abonos de acueducto",
    acueductoGastos: "gastos de acueducto",
    acueductoLiquidaciones: "liquidaciones de acueducto",
    payrollEmployees: "empleados",
    payrollLiquidaciones: "liquidaciones de nómina",
    commissions: "comisiones",
    salesCommissions: "comisiones de venta",
    cashMovements: "movimientos de caja",
    barberiaBarberos: "barberos",
    barberiaServicios: "servicios",
    barberiaInventario: "productos de inventario",
    barberiaVentas: "ventas de barbería",
    workers: "trabajadores"
};

function getClientIp(req) {
    const xf = req.headers["x-forwarded-for"];
    if (typeof xf === "string" && xf.length > 0) return xf.split(",")[0].trim();
    return req.ip || req.connection?.remoteAddress || "";
}

function getDemoDeviceId(req) {
    const header = req.headers["x-demo-device-id"];
    const body = req.body && req.body.demoDeviceId;
    const query = req.query && req.query.demoDeviceId;
    const raw = (typeof header === "string" && header) || (typeof body === "string" && body) || (typeof query === "string" && query) || "";
    const clean = raw.trim().slice(0, 128);
    if (clean) return clean;
    const ip = getClientIp(req) || "unknown-ip";
    const ua = String(req.headers["user-agent"] || "unknown-ua").slice(0, 120);
    return `fallback:${ip}:${ua}`;
}

async function touchDemoDevice(req) {
    const deviceId = getDemoDeviceId(req);
    const ip = getClientIp(req);
    const ua = String(req.headers["user-agent"] || "").slice(0, 300);
    const now = new Date();
    const update = { $set: { lastSeenAt: now, userAgent: ua } };
    if (ip) update.$addToSet = { ips: ip };
    await DemoDeviceUsage.findOneAndUpdate(
        { deviceId },
        { $setOnInsert: { deviceId, counts: {} }, ...update },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return deviceId;
}

function reserveDemoLimit(key, limit = 3) {
    return async (req, res, next) => {
        try {
            if (!req.user || !req.user.esDemo) return next();

            const deviceId = getDemoDeviceId(req);
            const ip = getClientIp(req);
            const ua = String(req.headers["user-agent"] || "").slice(0, 300);
            const now = new Date();
            const countPath = `counts.${key}`;

            // Ensure device doc exists
            const updateBase = { $set: { lastSeenAt: now, userAgent: ua } };
            if (ip) updateBase.$addToSet = { ips: ip };
            await DemoDeviceUsage.findOneAndUpdate(
                { deviceId },
                { $setOnInsert: { deviceId, counts: {} }, ...updateBase },
                { upsert: true, setDefaultsOnInsert: true }
            );

            // Atomic reserve: allow if missing or below limit
            const reserved = await DemoDeviceUsage.findOneAndUpdate(
                {
                    deviceId,
                    $or: [
                        { [countPath]: { $exists: false } },
                        { [countPath]: null },
                        { [countPath]: { $lt: limit } }
                    ]
                },
                { $inc: { [countPath]: 1 }, ...updateBase },
                { new: true }
            );

            if (!reserved) {
                const doc = await DemoDeviceUsage.findOne({ deviceId }).lean();
                const current = (doc && doc.counts && doc.counts[key]) || 0;
                const label = LABELS[key] || "registros";
                return res.status(403).json({
                    error: `Cuenta demo: límite alcanzado. Solo puedes registrar ${limit} ${label} en este dispositivo.`,
                    code: "DEMO_LIMIT_REACHED",
                    limit,
                    key,
                    current
                });
            }

            res.on("finish", () => {
                if (res.statusCode >= 400) {
                    DemoDeviceUsage.updateOne(
                        { deviceId, [countPath]: { $gt: 0 } },
                        { $inc: { [countPath]: -1 } }
                    ).catch((rollbackErr) => {
                        console.error("Error revirtiendo límite demo:", rollbackErr.message);
                    });
                }
            });

            return next();
        } catch (err) {
            console.error("Error en demoLimit:", err);
            if (req.user && req.user.esDemo) {
                return res.status(500).json({ error: "No se pudo validar el límite de la cuenta demo." });
            }
            return next();
        }
    };
}

module.exports = { reserveDemoLimit, touchDemoDevice, getDemoDeviceId, getClientIp };
