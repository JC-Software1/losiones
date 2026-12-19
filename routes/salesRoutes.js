const express = require("express");
const auth = require("../middleware/auth");
const { reserveDemoLimit } = require("../middleware/demoLimit");
const { checkPermission } = require("../middleware/checkPermissions");
const Sale = require("../models/Sale");
const matiasApi = require("../services/matiasApi");
const {
    getPaginationParams,
    paginatedResponse,
    searchCondition,
    dateRangeCondition
} = require("../helpers/pagination");


// Normaliza el método de pago (efectivo | transferencia)
const normalizarMetodoPago = (m) =>
    (typeof m === "string" && ["efectivo", "transferencia"].includes(m.toLowerCase()))
        ? m.toLowerCase()
        : "efectivo";
const router = express.Router();



// ✅ FUNCIÓN AUXILIAR: Buscar venta con permisos admin
async function findSaleWithAdminPermission(saleId, userId, userTipo) {
    if (userTipo === 2 || userTipo === 3) {
        return await Sale.findById(saleId);
    } else {
        return await Sale.findOne({ _id: saleId, user: userId });
    }
}

// ========================================
// RUTAS ESPECÍFICAS (DEBEN IR PRIMERO)
// ========================================

// Obtener ventas por fecha
router.get("/by-date/:date", auth, checkPermission('verVentas'), async (req, res) => {
    try {
        const userId = req.user.id;
        const dateParam = new Date(req.params.date);

        const startOfDay = new Date(dateParam.setHours(0, 0, 0, 0));
        const endOfDay = new Date(dateParam.setHours(23, 59, 59, 999));

        const query = {
            saleDate: {
                $gte: startOfDay,
                $lte: endOfDay
            }
        };

        // Filtrar por usuario si es vendedor O si tiene un vendedor enlazado
        if (req.user.tipo === 1 || req.user.linkedVendedor) {
            query.user = req.user.linkedVendedor || req.user.id;
        }

        const sales = await Sale.find(query).sort({ saleDate: -1 });
        res.json(sales);
    } catch (error) {
        console.error("Error al filtrar por fecha:", error);
        res.status(500).json({ error: "Error al obtener ventas por fecha" });
    }
});

// Obtener todas las ventas
router.get("/all", auth, checkPermission('verVentas'), async (req, res) => {
    try {
        // Filtrar siempre por el usuario actual, excepto super admin (tipo 3)
        const query = req.user.tipo === 3
            ? {}  // super admin ve todo
            : { user: req.user.id };  // admin y vendedores solo los suyos
        const sales = await Sale.find(query).sort({ saleDate: -1 });
        res.json(sales);
    } catch (error) {
        res.status(500).json({ error: "Error al obtener ventas" });
    }
});

// Obtener ventas liquidadas
// Soporta paginación opt-in: ?page=&limit=&search=&dateFrom=&dateTo=&monthFrom=&monthTo=
router.get("/settled", auth, checkPermission('verVentas'), async (req, res) => {
    try {
        const baseQuery = (req.user.tipo === 1 || req.user.linkedVendedor)
            ? { user: req.user.linkedVendedor || req.user.id, settled: true }
            : { settled: true };

        const pagination = getPaginationParams(req);

        // Sin ?page= → respuesta tradicional (array plano)
        if (!pagination.paginated) {
            const sales = await Sale.find(baseQuery).sort({ settledDate: -1 });
            return res.json(sales);
        }

        const query = {
            ...baseQuery,
            ...searchCondition(req.query.search, ["clientName", "productName"]),
            ...dateRangeCondition("settledDate", req.query.dateFrom, req.query.dateTo)
        };

        // Facet: página + total; en página 1 se agregan las estadísticas
        const facet = {
            items: [
                { $skip: pagination.skip },
                { $limit: pagination.limit }
            ],
            total: [{ $count: "count" }]
        };

        if (pagination.page === 1) {
            facet.totals = [
                {
                    $group: {
                        _id: null,
                        count: { $sum: 1 },
                        totalLiquidated: { $sum: "$price" },
                        avgDaysRaw: {
                            $avg: {
                                // Redondeo por venta, igual que el frontend (Math.round por venta)
                                $round: {
                                    $divide: [
                                        { $subtract: ["$settledDate", "$saleDate"] },
                                        86400000
                                    ]
                                }
                            }
                        }
                    }
                }
            ];

            if (req.query.monthFrom && req.query.monthTo) {
                facet.thisMonth = [
                    {
                        $match: {
                            settledDate: {
                                $gte: new Date(req.query.monthFrom),
                                $lt: new Date(req.query.monthTo)
                            }
                        }
                    },
                    { $group: { _id: null, total: { $sum: "$price" } } }
                ];
            }
        }

        const [result] = await Sale.aggregate([
            { $match: query },
            { $sort: { settledDate: -1, _id: -1 } },
            { $facet: facet }
        ]);

        const items = result?.items || [];
        const total = result?.total?.[0]?.count || 0;

        let stats = null;
        if (pagination.page === 1) {
            const totals = result?.totals?.[0] || {};
            const thisMonth = result?.thisMonth?.[0] || {};
            stats = {
                totalLiquidated: totals.totalLiquidated || 0,
                count: totals.count || 0,
                avgDays: Math.round(totals.avgDaysRaw || 0),
                thisMonth: thisMonth.total || 0
            };
        }

        res.json(paginatedResponse(items, total, pagination, stats));
    } catch (error) {
        console.error("Error al obtener ventas liquidadas:", error);
        res.status(500).json({ error: "Error al obtener ventas liquidadas" });
    }
});

// ========================================
// ABONOS (paginados sobre payments embebidos)
// ========================================

// Obtener abonos paginados con búsqueda global y estadísticas
// GET /sales/payments?page=1&limit=20&search=&dateFrom=&dateTo=
router.get("/payments", auth, checkPermission('verVentas'), async (req, res) => {
    try {
        const baseQuery = (req.user.tipo === 1 || req.user.linkedVendedor)
            ? { user: req.user.linkedVendedor || req.user.id }
            : {};

        const pagination = getPaginationParams(req);

        // Condición sobre la venta (campos accesibles tras el $unwind)
        const saleMatch = {
            ...searchCondition(req.query.search, ["clientName", "productName", "clientAddress"]),
            ...dateRangeCondition("payments.date", req.query.dateFrom, req.query.dateTo)
        };

        const pipeline = [
            { $match: baseQuery },
            // Total pagado de la venta (se calcula antes del unwind)
            { $addFields: { _totalPaid: { $sum: "$payments.amount" } } },
            { $unwind: { path: "$payments", includeArrayIndex: "_paymentIndex" } },
            { $match: saleMatch },
            { $sort: { "payments.date": -1, _id: -1 } }
        ];

        const facet = {
            items: [
                { $skip: pagination.skip },
                { $limit: pagination.limit },
                { $project: paymentProjection }
            ],
            total: [{ $count: "count" }]
        };

        if (pagination.page === 1) {
            facet.totals = [
                {
                    $group: {
                        _id: null,
                        count: { $sum: 1 },
                        totalAmount: { $sum: "$payments.amount" },
                        totalEfectivo: {
                            $sum: {
                                $cond: [
                                    { $ne: [{ $ifNull: ["$payments.metodoPago", "efectivo"] }, "transferencia"] },
                                    "$payments.amount",
                                    0
                                ]
                            }
                        },
                        totalTransferencia: {
                            $sum: {
                                $cond: [
                                    { $eq: [{ $ifNull: ["$payments.metodoPago", ""] }, "transferencia"] },
                                    "$payments.amount",
                                    0
                                ]
                            }
                        }
                    }
                }
            ];
            // Suma de anticipo de las ventas que tienen al menos un abono filtrado
            facet.initialPayments = [
                {
                    $group: {
                        _id: "$_id",
                        advancePayment: { $first: { $ifNull: ["$advancePayment", 0] } }
                    }
                },
                { $group: { _id: null, total: { $sum: "$advancePayment" } } }
            ];
        }

        const [result] = await Sale.aggregate([
            ...pipeline,
            { $facet: facet }
        ]);

        const items = result?.items || [];
        const total = result?.total?.[0]?.count || 0;

        let stats = null;
        if (pagination.page === 1) {
            const totals = result?.totals?.[0] || {};
            const initial = result?.initialPayments?.[0] || {};
            const count = totals.count || 0;
            const totalAmount = totals.totalAmount || 0;

            stats = {
                totalAmount,
                count,
                averageAmount: count > 0 ? Math.round(totalAmount / count) : 0,
                totalInitialPayments: initial.total || 0,
                totalEfectivo: totals.totalEfectivo || 0,
                totalTransferencia: totals.totalTransferencia || 0
            };
        }

        res.json(paginatedResponse(items, total, pagination, stats));
    } catch (error) {
        console.error("Error al obtener abonos:", error);
        res.status(500).json({ error: "Error al obtener abonos" });
    }
});

// Proyección de cada abono (mismos campos que generaba extractAllPayments)
const paymentProjection = {
    _id: "$payments._id",
    amount: "$payments.amount",
    date: "$payments.date",
    liquidatedDay: "$payments.liquidatedDay",
    metodoPago: "$payments.metodoPago",
    clientName: 1,
    clientAddress: 1,
    productName: 1,
    saleId: "$_id",
    saleDate: 1,
    totalPrice: "$price",
    totalPaid: "$_totalPaid",
    remainingAmount: { $max: [0, { $subtract: ["$price", "$_totalPaid"] }] },
    progressPercentage: {
        $cond: [
            { $gt: ["$price", 0] },
            { $min: [100, { $multiply: [{ $divide: ["$_totalPaid", "$price"] }, 100] }] },
            0
        ]
    },
    isCompleted: { $gte: ["$_totalPaid", "$price"] },
    isSettled: { $ifNull: ["$settled", false] },
    settlementDate: "$settledDate",
    installments: { $ifNull: ["$installments", "No especificado"] },
    isInitialPayment: {
        $and: [
            { $eq: ["$_paymentIndex", 0] },
            { $gt: [{ $ifNull: ["$advancePayment", 0] }, 0] },
            { $eq: ["$payments.amount", { $ifNull: ["$advancePayment", 0] }] }
        ]
    }
};

// Crear nueva venta
// Crear nueva venta
router.post("/new", auth, checkPermission('crearVentas'), reserveDemoLimit('sales'), async (req, res) => {
    try {
        const {
            clientName,
            productName,
            saleDate,
            price,
            installments,
            advancePayment,
            clientAddress,
            paymentPerInstallment,  // ✅ RECIBIR DESDE EL FRONTEND
            paymentType,
            paidAmount,
            remainingBalance,
            products,  // ✅ NUEVO: array de productos con cantidades
            facturacionType, // ✅ MODO DE FACTURACION
            facturacionEmail,
            clienteCcNit,
            retenciones,
            metodoPago,
            clientRef // 📡 ID de sincronización offline
        } = req.body;

        // 📡 Idempotencia offline: si esta venta ya fue creada (reintento de sync), devolverla sin repetir
        if (clientRef) {
            const existing = await Sale.findOne({ clientRef, user: req.user.id });
            if (existing) {
                return res.json(existing);
            }
        }

        // ✅ REGLA: Nombre obligatorio solo para cuotas
        if (paymentType === 'cuotas' && !clientName) {
            return res.status(400).json({ error: "El nombre del cliente es obligatorio para ventas a cuotas" });
        }

        const finalClientName = clientName || `venta de ${productName}`;

        if (!productName || !price || !saleDate) {
            return res.status(400).json({ error: "Todos los campos son obligatorios" });
        }

        const isContado = paymentType === 'contado';

        // ✅ NUEVO: Descontar stock de los productos
        const Product = require("../models/Product");
        const productIdsToMarkSold = [];

        if (products && Array.isArray(products)) {
            for (const prod of products) {
                const productId = prod.productId;
                const quantityToSell = prod.quantity || 1;

                // Buscar el producto
                const product = await Product.findById(productId);
                if (!product) {
                    return res.status(400).json({ error: `Producto no encontrado: ${prod.name}` });
                }

                console.log(`📦 Procesando producto: ${product.name}, Stock actual: ${product.stock}, Cantidad a vender: ${quantityToSell}`);

                // Verificar stock (manejar productos sin campo stock)
                const currentStock = product.stock !== undefined ? product.stock : 1;
                console.log(`   Stock calculado: ${currentStock}`);

                if (currentStock < quantityToSell) {
                    return res.status(400).json({ error: `Stock insuficiente para "${product.name}". Disponible: ${currentStock}` });
                }

                // Descontar stock
                const newStock = currentStock - quantityToSell;
                console.log(`   Nuevo stock: ${newStock}`);

                // Actualizar stock en el producto
                product.stock = newStock;

                // NO marcar como vendido si queda stock (solo descuenta)
                // La venta se registra en cualquier caso
                if (newStock <= 0) {
                    product.sold = true;
                    product.soldDate = new Date();
                    product.soldTo = clientName;
                    productIdsToMarkSold.push(product._id);
                    console.log(`   ⚠️ Producto agotado (stock = 0), marcado como vendido`);
                } else {
                    console.log(`   ✓ Producto con stock remaining: ${newStock}`);
                }

                await product.save();
            }
        }

        const sale = new Sale({
            clientName: finalClientName,
            productName,
            saleDate: new Date(saleDate),
            price,
            installments,
            advancePayment: advancePayment || 0,
            clientAddress,
            paymentFrequency: req.body.paymentFrequency || 'mensual',
            paymentDays: req.body.paymentDays || [],
            paymentDaysText: req.body.paymentDaysText || '',
            paymentPerInstallment: paymentPerInstallment || 0, // ✅ USAR VALOR DEL FRONTEND
            numberOfInstallments: req.body.numberOfInstallments || 1,
            paymentType: paymentType || 'cuotas',
            paidAmount: paidAmount || (isContado ? price : advancePayment || 0),
            remainingBalance: remainingBalance !== undefined ? remainingBalance : (isContado ? 0 : price - (advancePayment || 0)),
            user: req.user.id,
            settled: isContado || advancePayment >= price,
            products: products,  // ✅ GUARDAR productos con cantidades
            productIds: productIdsToMarkSold,  // ✅ IDs de productos vendidos completamente
            facturacionType: facturacionType || 'ninguna',
            facturacionEmail: facturacionEmail || '',
            clienteCcNit: clienteCcNit || '',
            retenciones: retenciones || undefined,
            metodoPago: normalizarMetodoPago(metodoPago),
            agenteCredicitio: req.body.agenteCredicitio || false,
            clientRef: clientRef || null
        });

        if (advancePayment > 0) {
            if (!sale.payments) {
                sale.payments = [];
            }
            sale.payments.push({
                amount: advancePayment,
                date: new Date(saleDate),
                liquidatedDay: false,
                metodoPago: normalizarMetodoPago(metodoPago)
            });

            if (advancePayment >= price) {
                sale.settled = true;
                sale.settledDate = new Date();
            }
        } else if (isContado) {
            // Para ventas de contado, agregar pago completo
            if (!sale.payments) {
                sale.payments = [];
            }
            sale.payments.push({
                amount: price,
                date: new Date(saleDate),
                liquidatedDay: false,
                metodoPago: normalizarMetodoPago(metodoPago)
            });
            sale.settled = true;
            sale.settledDate = new Date();
        }

        await sale.save();

        if (facturacionType && facturacionType !== 'ninguna') {
            try {
                // Background async call (no bloqueamos la respuesta HTTP de la venta)
                if (facturacionType === 'pos' || facturacionType === 'ambas') {
                    matiasApi.emitirPos(sale, req.user.id).catch(err => console.error("Error Matias POS:", err.message));
                }
                if (facturacionType === 'electronica' || facturacionType === 'ambas') {
                    matiasApi.emitirFactura(sale, req.user.id).catch(err => console.error("Error Matias FE:", err.message));
                }
            } catch (err) {
                console.error("Error al iniciar facturación:", err);
            }
        }

        res.status(201).json(sale);
    } catch (error) {
        console.error("Error al crear la venta:", error);
        res.status(500).json({ error: "Error al crear la venta" });
    }
});

// Crear nueva venta para vendedor específico
router.post('/vendedor/:vendedorId/new', auth, reserveDemoLimit('sales'), async (req, res) => {
    try {
        const { vendedorId } = req.params;

        if (req.user.tipo !== 2 && req.user.tipo !== 3) {
            return res.status(403).json({ error: 'No tienes permisos para crear ventas para otros usuarios' });
        }

        const {
            clientName,
            productName,
            saleDate,
            price,
            installments,
            advancePayment,
            clientAddress,
            paymentPerInstallment,
            paymentType,
            paidAmount,
            remainingBalance,
            products,  // ✅ NUEVO: array de productos con cantidades
            facturacionType,
            facturacionEmail,
            clienteCcNit,
            retenciones,
            metodoPago,
            clientRef // 📡 ID de sincronización offline
        } = req.body;

        // 📡 Idempotencia offline: si esta venta ya fue creada (reintento de sync), devolverla sin repetir
        if (clientRef) {
            const existing = await Sale.findOne({ clientRef, user: vendedorId });
            if (existing) {
                return res.json(existing);
            }
        }

        // ✅ REGLA: Nombre obligatorio solo para cuotas
        if (paymentType === 'cuotas' && !clientName) {
            return res.status(400).json({ error: 'El nombre del cliente es obligatorio para ventas a cuotas' });
        }

        const finalClientName = clientName || `venta de ${productName}`;

        if (!productName || !price || !saleDate) {
            return res.status(400).json({ error: "Todos los campos son obligatorios" });
        }

        const isContado = paymentType === 'contado';

        // ✅ NUEVO: Descontar stock de los productos
        const Product = require("../models/Product");
        const productIdsToMarkSold = [];

        if (products && Array.isArray(products)) {
            for (const prod of products) {
                const productId = prod.productId;
                const quantityToSell = prod.quantity || 1;

                // Buscar el producto
                const product = await Product.findById(productId);
                if (!product) {
                    return res.status(400).json({ error: `Producto no encontrado: ${prod.name}` });
                }

                // Verificar stock
                const currentStock = product.stock || 1;
                if (currentStock < quantityToSell) {
                    return res.status(400).json({ error: `Stock insuficiente para "${product.name}". Disponible: ${currentStock}` });
                }

                // Descontar stock
                const newStock = currentStock - quantityToSell;

                // Si el stock llega a 0, marcar como vendido
                if (newStock <= 0) {
                    product.stock = 0;
                    product.sold = true;
                    product.soldDate = new Date();
                    product.soldTo = clientName;
                    productIdsToMarkSold.push(product._id);
                } else {
                    product.stock = newStock;
                }

                await product.save();
            }
        }

        const sale = new Sale({
            clientName: finalClientName,
            productName,
            saleDate: new Date(saleDate),
            price,
            installments,
            advancePayment: advancePayment || 0,
            clientAddress,
            paymentFrequency: req.body.paymentFrequency || 'mensual',
            paymentDays: req.body.paymentDays || [],
            paymentDaysText: req.body.paymentDaysText || '',
            paymentPerInstallment: paymentPerInstallment || 0, // ✅ USAR VALOR DEL FRONTEND
            numberOfInstallments: req.body.numberOfInstallments || 1,
            paymentType: paymentType || 'cuotas',
            paidAmount: paidAmount || (isContado ? price : advancePayment || 0),
            remainingBalance: remainingBalance !== undefined ? remainingBalance : (isContado ? 0 : price - (advancePayment || 0)),
            user: vendedorId,
            settled: isContado || advancePayment >= price,
            products: products,  // ✅ GUARDAR productos con cantidades
            productIds: productIdsToMarkSold,  // ✅ IDs de productos vendidos completamente
            facturacionType: facturacionType || 'ninguna',
            facturacionEmail: facturacionEmail || '',
            clienteCcNit: clienteCcNit || '',
            retenciones: retenciones || undefined,
            metodoPago: normalizarMetodoPago(metodoPago),
            agenteCredicitio: req.body.agenteCredicitio || false,
            clientRef: clientRef || null
        });

        if (advancePayment > 0) {
            if (!sale.payments) {
                sale.payments = [];
            }
            sale.payments.push({
                amount: advancePayment,
                date: new Date(saleDate),
                liquidatedDay: false,
                metodoPago: normalizarMetodoPago(metodoPago)
            });

            if (advancePayment >= price) {
                sale.settled = true;
                sale.settledDate = new Date();
            }
        } else if (isContado) {
            if (!sale.payments) {
                sale.payments = [];
            }
            sale.payments.push({
                amount: price,
                date: new Date(saleDate),
                liquidatedDay: false,
                metodoPago: normalizarMetodoPago(metodoPago)
            });
            sale.settled = true;
            sale.settledDate = new Date();
        }

        await sale.save();

        if (facturacionType && facturacionType !== 'ninguna') {
            try {
                // Usar req.user.id (admin) para facturación, ya que el admin tiene la config de Matias
                const facturacionUserId = req.user.id;
                if (facturacionType === 'pos' || facturacionType === 'ambas') {
                    matiasApi.emitirPos(sale, facturacionUserId).catch(err => console.error("Error Matias POS:", err.message));
                }
                if (facturacionType === 'electronica' || facturacionType === 'ambas') {
                    matiasApi.emitirFactura(sale, facturacionUserId).catch(err => console.error("Error Matias FE:", err.message));
                }
            } catch (err) {
                console.error("Error al iniciar facturación:", err);
            }
        }

        res.status(201).json(sale);
    } catch (error) {
        console.error("Error al crear la venta para vendedor:", error);
        res.status(500).json({ error: "Error al crear la venta" });
    }
});

// Obtener ventas de un vendedor específico
router.get('/vendedor/:vendedorId', auth, async (req, res) => {
    try {
        const { vendedorId } = req.params;

        if (req.user.tipo !== 2 && req.user.tipo !== 3) {
            return res.status(403).json({ error: 'No tienes permisos para ver ventas de otros usuarios' });
        }

        const sales = await Sale.find({ user: vendedorId }).sort({ saleDate: -1 });
        res.json(sales);
    } catch (error) {
        console.error('Error al obtener ventas del vendedor:', error);
        res.status(500).json({ error: 'Error al obtener ventas del vendedor' });
    }
});

// Obtener ventas liquidadas de un vendedor específico
router.get('/vendedor/:vendedorId/settled', auth, async (req, res) => {
    try {
        const { vendedorId } = req.params;

        if (req.user.tipo !== 2 && req.user.tipo !== 3) {
            return res.status(403).json({ error: 'No tienes permisos para ver ventas de otros usuarios' });
        }

        const sales = await Sale.find({ user: vendedorId, settled: true }).sort({ settledDate: -1 });
        res.json(sales);
    } catch (error) {
        console.error('Error al obtener ventas liquidadas del vendedor:', error);
        res.status(500).json({ error: 'Error al obtener ventas liquidadas' });
    }
});


router.get("/", auth, checkPermission('verVentas'), async (req, res) => {
    try {
        // Filtrar por usuario si es vendedor, todo si es admin (a menos que esté inspeccionando uno)
        const query = (req.user.tipo === 1 || req.user.linkedVendedor)
            ? { user: req.user.linkedVendedor || req.user.id }
            : {};

        const sales = await Sale.find(query).sort({ saleDate: -1 });
        res.json(sales);
    } catch (error) {
        console.error("Error al obtener ventas:", error);
        res.status(500).json({ error: "Error al obtener ventas" });
    }
});


// ========================================
// RUTAS CON PARÁMETROS DINÁMICOS
// ========================================

// Eliminar un abono específico
router.delete("/:saleId/payment/:paymentId", auth, checkPermission('eliminarAbonos'), async (req, res) => {
    try {
        const { saleId, paymentId } = req.params;

        const sale = await findSaleWithAdminPermission(saleId, req.user.id, req.user.tipo);

        if (!sale) {
            return res.status(404).json({ error: "Venta no encontrada" });
        }

        if (!sale.payments) {
            sale.payments = [];
        }

        const initialLength = sale.payments.length;
        sale.payments = sale.payments.filter(p => p._id.toString() !== paymentId);

        if (sale.payments.length === initialLength) {
            return res.status(404).json({ error: "Abono no encontrado" });
        }

        if (sale.settled) {
            const totalPaid = sale.payments.reduce((sum, payment) => sum + payment.amount, 0);
            if (totalPaid < sale.price) {
                sale.settled = false;
                sale.settledDate = null;
            }
        }

        await sale.save();
        res.json({ message: "Abono eliminado correctamente" });
    } catch (error) {
        console.error("Error al eliminar el abono:", error);
        res.status(500).json({ error: "Error al eliminar el abono" });
    }
});

// Eliminar una venta liquidada
router.delete("/:id/settled", auth, checkPermission('eliminarVentas'), async (req, res) => {
    try {
        const sale = await findSaleWithAdminPermission(req.params.id, req.user.id, req.user.tipo);

        if (!sale || !sale.settled) {
            return res.status(404).json({ error: "Venta liquidada no encontrada" });
        }

        await Sale.findByIdAndDelete(req.params.id);
        res.json({ message: "Venta liquidada eliminada correctamente" });
    } catch (error) {
        res.status(500).json({ error: "Error al eliminar la venta liquidada" });
    }
});

// Obtener una venta específica
router.get("/:id", auth, checkPermission('verVentas'), async (req, res) => {
    try {
        const sale = await findSaleWithAdminPermission(req.params.id, req.user.id, req.user.tipo);

        if (!sale) {
            return res.status(404).json({ error: "Venta no encontrada" });
        }

        res.json(sale);
    } catch (error) {
        res.status(500).json({ error: "Error al obtener la venta" });
    }
});

router.put("/:id", auth, checkPermission('editarVentas'), async (req, res) => {
    const {
        clientName,
        productName,
        saleDate,
        price,
        installments,
        clientAddress,
        advancePayment, // ✅ NUEVO
        paymentPerInstallment,
        updateProductPrices,
        paymentType,
        paidAmount,
        remainingBalance
    } = req.body;

    try {
        const sale = await findSaleWithAdminPermission(req.params.id, req.user.id, req.user.tipo);

        if (!sale) {
            return res.status(404).json({ error: "Venta no encontrada" });
        }

        // ✅ NUEVO: Actualizar precio de productos vendidos
        if (updateProductPrices && productName) {
            const Product = require("../models/Product");
            const productNames = productName.split(',').map(p => p.trim());

            for (const name of productNames) {
                await Product.updateMany(
                    {
                        name: name,
                        sold: true,
                        user: sale.user
                    },
                    {
                        $set: { salePrice: Math.round(price / productNames.length) }
                    }
                );
            }
        }

        if (advancePayment !== undefined) {
            if (!sale.payments) {
                sale.payments = [];
            }
            const saleDateOnly = new Date(sale.saleDate).toISOString().split('T')[0];

            let initialPaymentIndex = sale.payments.findIndex(p => {
                const paymentDateOnly = new Date(p.date).toISOString().split('T')[0];
                return paymentDateOnly === saleDateOnly;
            });

            if (advancePayment > 0) {
                if (initialPaymentIndex !== -1) {
                    sale.payments[initialPaymentIndex].amount = advancePayment;
                } else {
                    sale.payments.unshift({
                        amount: advancePayment,
                        date: new Date(sale.saleDate),
                        liquidatedDay: false
                    });
                }
            } else if (initialPaymentIndex !== -1) {
                sale.payments.splice(initialPaymentIndex, 1);
            }
        }

        sale.clientName = clientName;
        sale.productName = productName;
        sale.saleDate = new Date(saleDate);
        sale.price = price;
        sale.installments = installments;
        sale.clientAddress = clientAddress;
        sale.advancePayment = advancePayment || 0; // ✅ NUEVO
        sale.paymentFrequency = req.body.paymentFrequency || sale.paymentFrequency;
        sale.paymentDays = req.body.paymentDays || sale.paymentDays;
        sale.paymentDaysText = req.body.paymentDaysText || sale.paymentDaysText;
        sale.numberOfInstallments = req.body.numberOfInstallments || sale.numberOfInstallments;
        sale.paymentType = paymentType || sale.paymentType || 'cuotas';
        sale.paidAmount = paidAmount !== undefined ? paidAmount : sale.paidAmount;
        sale.remainingBalance = remainingBalance !== undefined ? remainingBalance : sale.remainingBalance;

        if (paymentPerInstallment !== undefined) {
            sale.paymentPerInstallment = paymentPerInstallment;
        }

        const totalPaid = (sale.payments || []).reduce((sum, payment) => sum + payment.amount, 0);

        if (totalPaid >= price && !sale.settled) {
            sale.settled = true;
            sale.settledDate = new Date();
        }
        else if (totalPaid < price && sale.settled) {
            sale.settled = false;
            sale.settledDate = null;
        }

        await sale.save();
        res.json(sale);
    } catch (error) {
        console.error("Error al actualizar la venta:", error);
        res.status(500).json({ error: "Error al actualizar la venta" });
    }
});

// Agregar abono
router.post("/:id/payment", auth, checkPermission('agregarAbonos'), reserveDemoLimit('abonos'), async (req, res) => {
    const { amount, date, force, metodoPago } = req.body;

    if (!amount || amount <= 0) {
        return res.status(400).json({ error: "El monto del abono debe ser mayor a cero" });
    }

    try {
        const sale = await findSaleWithAdminPermission(req.params.id, req.user.id, req.user.tipo);

        if (!sale) {
            return res.status(404).json({ error: "Venta no encontrada" });
        }

        if (sale.settled) {
            return res.status(400).json({ error: "La venta ya está liquidada, no puedes agregar más pagos" });
        }

        const paymentDate = date ? new Date(date) : new Date();
        const paymentDateOnly = paymentDate.toISOString().split('T')[0];

        const isDuplicate = (sale.payments || []).some(p => {
            const existingDateOnly = new Date(p.date).toISOString().split('T')[0];
            const timeDiff = Math.abs(new Date(p.date) - paymentDate);
            const withinWindow = timeDiff < 5000;
            return p.amount === amount && (existingDateOnly === paymentDateOnly || withinWindow);
        });

        if (isDuplicate && !force) {
            return res.status(400).json({ error: "Este abono ya fue registrado anteriormente" });
        }

        if (!sale.payments) {
            sale.payments = [];
        }

        sale.payments.push({
            amount,
            date: paymentDate,
            liquidatedDay: false,
            metodoPago: normalizarMetodoPago(metodoPago)
        });

        const totalPaid = sale.payments.reduce((sum, payment) => sum + payment.amount, 0);
        let justSettled = false;

        if (totalPaid >= sale.price) {
            sale.settled = true;
            sale.settledDate = new Date();
            justSettled = true;
        }

        await sale.save();

        res.json({
            settled: sale.settled,
            justSettled,
            remainingDebt: Math.max(0, sale.price - totalPaid),
            totalPaid: totalPaid,
            saleId: sale._id
        });
    } catch (error) {
        console.error("Error al agregar el abono:", error);
        res.status(500).json({ error: "Error al agregar el abono" });
    }
});

// Enviar factura electrónica de una venta ya creada (p. ej. liquidada)
router.post("/:id/factura-electronica", auth, checkPermission('crearVentas'), async (req, res) => {
    try {
        const { email } = req.body || {};

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
            return res.status(400).json({ error: "Correo electrónico inválido" });
        }

        const sale = await findSaleWithAdminPermission(req.params.id, req.user.id, req.user.tipo);
        if (!sale) {
            return res.status(404).json({ error: "Venta no encontrada" });
        }

        sale.facturacionType = 'electronica';
        sale.facturacionEmail = String(email).trim();
        await sale.save();

        try {
            const result = await matiasApi.emitirFactura(sale, req.user.id);
            return res.json({
                message: "Factura electrónica enviada",
                numero: result?.numero,
                cufe: result?.cufe
            });
        } catch (err) {
            console.error("Error Matias FE (reenvío):", err.message);
            return res.status(502).json({ error: err.message || "No se pudo emitir la factura electrónica" });
        }
    } catch (error) {
        console.error("Error al enviar factura electrónica:", error);
        res.status(500).json({ error: "Error al enviar la factura electrónica" });
    }
});

// 🏛️ Emitir Nota Crédito Electrónica (Anular / Devolver / Ajustar hacia abajo)
router.post("/:id/nota-credito", auth, checkPermission('editarVentas'), async (req, res) => {
    try {
        const { reason, discrepancyCode, amount, items } = req.body || {};
        const sale = await findSaleWithAdminPermission(req.params.id, req.user.id, req.user.tipo);
        if (!sale) return res.status(404).json({ error: "Venta no encontrada" });

        const result = await matiasApi.emitirNotaCredito(sale, req.user.id, {
            reason: reason || "Devolución o anulación de venta",
            discrepancyCode: discrepancyCode || "2",
            amount,
            items
        });

        res.json({
            message: "Nota Crédito electrónica emitida",
            numero: result.numero,
            cude: result.cude,
            isValid: result.isValid
        });
    } catch (error) {
        console.error("Error al emitir Nota Crédito:", error.message);
        res.status(502).json({ error: error.message || "Error al emitir Nota Crédito" });
    }
});

// 🏛️ Emitir Nota Débito Electrónica (Cargo adicional / Interés / Ajuste hacia arriba)
router.post("/:id/nota-debito", auth, checkPermission('editarVentas'), async (req, res) => {
    try {
        const { reason, discrepancyCode, amount, items } = req.body || {};
        if (!amount && (!items || items.length === 0)) {
            return res.status(400).json({ error: "Debe indicar el monto o los ítems de la Nota Débito" });
        }

        const sale = await findSaleWithAdminPermission(req.params.id, req.user.id, req.user.tipo);
        if (!sale) return res.status(404).json({ error: "Venta no encontrada" });

        const result = await matiasApi.emitirNotaDebito(sale, req.user.id, {
            reason: reason || "Cargo adicional a factura",
            discrepancyCode: discrepancyCode || "3",
            amount,
            items
        });

        res.json({
            message: "Nota Débito electrónica emitida",
            numero: result.numero,
            cude: result.cude,
            isValid: result.isValid
        });
    } catch (error) {
        console.error("Error al emitir Nota Débito:", error.message);
        res.status(502).json({ error: error.message || "Error al emitir Nota Débito" });
    }
});

// 🏛️ Consultar estado en DIAN por CUFE
router.post("/:id/estado-dian", auth, async (req, res) => {
    try {
        const sale = await findSaleWithAdminPermission(req.params.id, req.user.id, req.user.tipo);
        if (!sale) return res.status(404).json({ error: "Venta no encontrada" });
        if (!sale.dianCufe) return res.status(400).json({ error: "Esta venta aún no tiene CUFE registrado" });

        const statusData = await matiasApi.consultarEstadoDocumento(sale.dianCufe, req.user.id);
        const isValid = statusData?.is_valid === 1 || statusData?.response?.IsValid === 'true';
        sale.dianIsValid = isValid;
        sale.dianStatus = statusData?.response?.StatusDescription || sale.dianStatus;
        await sale.save();

        res.json({ isValid, status: sale.dianStatus, dian: statusData });
    } catch (error) {
        console.error("Error consultando estado DIAN:", error.message);
        res.status(502).json({ error: error.message || "Error al consultar estado DIAN" });
    }
});

// Eliminar una venta
router.delete("/:id", auth, checkPermission('eliminarVentas'), async (req, res) => {
    try {
        const sale = await findSaleWithAdminPermission(req.params.id, req.user.id, req.user.tipo);

        if (!sale) {
            return res.status(404).json({ error: "Venta no encontrada" });
        }

        const Product = require("../models/Product");
        let productsReactivated = 0;

        // ✅ MÉTODO 1: Si la venta tiene productIds guardados (nuevo sistema)
        if (sale.productIds && sale.productIds.length > 0) {
            for (const productId of sale.productIds) {
                const result = await Product.updateOne(
                    { _id: productId },
                    {
                        $set: {
                            sold: false,
                            soldDate: null,
                            soldTo: null
                        }
                    }
                );
                if (result.modifiedCount > 0) productsReactivated++;
            }
        }
        // ✅ MÉTODO 2: Fallback para ventas antiguas sin productIds
        else if (sale.productName) {
            const productNames = sale.productName.split(',').map(p => p.trim());
            const saleDate = new Date(sale.saleDate);
            const saleDateStart = new Date(saleDate.setHours(0, 0, 0, 0));
            const saleDateEnd = new Date(saleDate.setHours(23, 59, 59, 999));

            for (const productName of productNames) {
                // Solo reactiva productos vendidos en la MISMA FECHA y al MISMO CLIENTE
                const result = await Product.updateOne(
                    {
                        name: productName,
                        sold: true,
                        soldTo: sale.clientName,
                        soldDate: {
                            $gte: saleDateStart,
                            $lte: saleDateEnd
                        },
                        user: sale.user
                    },
                    {
                        $set: {
                            sold: false,
                            soldDate: null,
                            soldTo: null
                        }
                    }
                );
                if (result.modifiedCount > 0) productsReactivated++;
            }
        }

        await Sale.findByIdAndDelete(req.params.id);

        res.json({
            message: "Venta eliminada correctamente",
            productsReactivated,
            details: productsReactivated > 0
                ? `${productsReactivated} producto(s) reactivado(s)`
                : "Sin productos para reactivar"
        });
    } catch (error) {
        console.error("Error al eliminar la venta:", error);
        res.status(500).json({ error: "Error al eliminar la venta" });
    }
});

module.exports = router;