const express = require("express");
const auth = require("../middleware/auth");
const { reserveDemoLimit } = require("../middleware/demoLimit");
const Sale = require("../models/Sale");
const Product = require("../models/Product");
const DailyLiquidation = require("../models/DailyLiquidation");
const Expense = require("../models/Expense");
const {
    getPaginationParams,
    paginatedResponse,
    escapeRegex
} = require("../helpers/pagination");
const router = express.Router();

async function getSalesForLiquidation(userId) {
    return await Sale.find({
        user: userId,
        $or: [
            // Ventas activas (no liquidadas)
            { settled: false },
            // Ventas ya liquidadas pero que tienen abonos pendientes de liquidar por día
            { 
                settled: true, 
                "payments.liquidatedDay": false 
            }
        ]
    }).lean().select('_id clientName payments advancePayment settled settledDate');
}

// RUTA PARA ADMINS: Datos pendientes de un vendedor
router.get("/vendedor/:vendedorId/pending", auth, async (req, res) => {
    try {
        const { vendedorId } = req.params;

        if (req.user.tipo !== 2 && req.user.tipo !== 3) {
            return res.status(403).json({ error: 'No tienes permisos' });
        }

        const sales = await Sale.find({
            user: vendedorId,
            liquidatedDay: false
        }).lean().select('_id clientName productName price advancePayment payments metodoPago');

        const products = await Product.find({
            user: vendedorId,
            liquidatedDay: false,
            sold: false
        }).lean().select('_id name brand costPrice stock');

        const expenses = await Expense.find({
            user: vendedorId,
            liquidatedDay: false
        }).lean().select('_id date totalAmount items');

        // ✅ CORRECCIÓN: Usar función auxiliar que incluye ventas liquidadas hoy
        const allActiveSales = await getSalesForLiquidation(vendedorId);

        let paymentsData = [];
        let totalPayments = 0;
        let totalInitialPayments = 0;
        let totalEfectivo = 0;
        let totalTransferencia = 0;
        const clientsWhoPaidToday = new Set();

        allActiveSales.forEach(sale => {
            if (!sale.payments) return;

            const unliquidatedPayments = sale.payments.filter(p => !p.liquidatedDay);

            unliquidatedPayments.forEach((payment, index) => {
                const isFirstPayment = index === 0 && sale.advancePayment > 0 && payment.amount === sale.advancePayment;

                if (isFirstPayment) {
                    totalInitialPayments += payment.amount;
                }

                totalPayments += payment.amount;
                clientsWhoPaidToday.add(sale.clientName);

                const metodo = payment.metodoPago === 'transferencia' ? 'transferencia' : 'efectivo';
                if (metodo === 'transferencia') totalTransferencia += payment.amount;
                else totalEfectivo += payment.amount;

                paymentsData.push({
                    saleId: sale._id,
                    clientName: sale.clientName,
                    amount: payment.amount,
                    date: payment.date,
                    paymentId: payment._id,
                    isInitialPayment: isFirstPayment,
                    metodoPago: metodo
                });
            });
        });

        const totalSales = sales.reduce((sum, s) => sum + s.price, 0);
        const totalStock = products.reduce((sum, p) => sum + (p.stock || 1), 0);
        const totalInventoryCost = products.reduce((sum, p) => sum + (p.costPrice * (p.stock || 1)), 0);
        const totalExpensesAmount = expenses.reduce((sum, exp) => sum + exp.totalAmount, 0);

        const totalActiveClients = allActiveSales.length;
        const paidTodayCount = clientsWhoPaidToday.size;
        const clientsWhoDidntPayToday = totalActiveClients - paidTodayCount;
        const effectivenessPercentage = totalActiveClients > 0
            ? ((paidTodayCount / totalActiveClients) * 100).toFixed(1)
            : 0;

        const salesData = sales.map(s => ({
            _id: s._id,
            clientName: s.clientName,
            productName: s.productName,
            price: s.price,
            metodoPago: s.metodoPago === 'transferencia' ? 'transferencia' : 'efectivo'
        }));

        const salesEfectivo = salesData.filter(s => s.metodoPago === 'efectivo').reduce((sum, s) => sum + s.price, 0);
        const salesTransferencia = salesData.filter(s => s.metodoPago === 'transferencia').reduce((sum, s) => sum + s.price, 0);

        const productsData = products.map(p => ({
            _id: p._id,
            name: p.name,
            brand: p.brand,
            costPrice: p.costPrice,
            stock: p.stock || 1
        }));

        const expensesData = expenses.map(e => ({
            _id: e._id,
            date: e.date,
            totalAmount: e.totalAmount,
            items: e.items
        }));

        res.json({
            sales: {
                count: sales.length,
                total: totalSales,
                efectivo: salesEfectivo,
                transferencia: salesTransferencia,
                data: salesData
            },
            payments: {
                count: paymentsData.length,
                total: totalPayments,
                totalInitialPayments: totalInitialPayments,
                efectivo: totalEfectivo,
                transferencia: totalTransferencia,
                data: paymentsData
            },
            inventory: {
                count: totalStock,
                totalCost: totalInventoryCost,
                data: productsData
            },
            expenses: {
                count: expenses.length,
                total: totalExpensesAmount,
                data: expensesData
            },
            clientTracking: {
                totalActiveClients,
                paidToday: paidTodayCount,
                didNotPayToday: clientsWhoDidntPayToday,
                effectivenessPercentage: parseFloat(effectivenessPercentage),
                totalIncome: totalPayments
            }
        });
    } catch (error) {
        console.error("Error al obtener datos pendientes del vendedor:", error);
        res.status(500).json({ error: "Error al obtener datos pendientes" });
    }
});

// RUTA PARA ADMINS: Historial de liquidaciones de un vendedor (con paginación opt-in)
router.get("/vendedor/:vendedorId/history", auth, async (req, res) => {
    try {
        const { vendedorId } = req.params;

        if (req.user.tipo !== 2 && req.user.tipo !== 3) {
            return res.status(403).json({ error: 'No tienes permisos' });
        }

        const baseQuery = { user: vendedorId };
        const pagination = getPaginationParams(req);

        if (!pagination.paginated) {
            const liquidations = await DailyLiquidation.find(baseQuery)
                .sort({ liquidationDate: -1 });
            return res.json(liquidations);
        }

        const [result] = await DailyLiquidation.aggregate(
            buildHistoryPipeline(baseQuery, req)
        );

        res.json(extractHistoryResponse(result, pagination));
    } catch (error) {
        console.error("Error al obtener historial del vendedor:", error);
        res.status(500).json({ error: "Error al obtener historial" });
    }
});

// Obtener datos pendientes de liquidación
router.get("/pending", auth, async (req, res) => {
    try {
        const userId = req.user.linkedVendedor || req.user.id;

        const sales = await Sale.find({
            user: userId,
            liquidatedDay: false
        }).lean().select('_id clientName productName price advancePayment payments metodoPago');

        const products = await Product.find({
            user: userId,
            liquidatedDay: false,
            sold: false
        }).lean().select('_id name brand costPrice stock');

        const expenses = await Expense.find({
            user: userId,
            liquidatedDay: false
        }).lean().select('_id date totalAmount items');

        // ✅ CORRECCIÓN: Usar función auxiliar que incluye ventas liquidadas hoy
        const allActiveSales = await getSalesForLiquidation(userId);

        let paymentsData = [];
        let totalPayments = 0;
        let totalInitialPayments = 0;
        let totalEfectivo = 0;
        let totalTransferencia = 0;
        const clientsWhoPaidToday = new Set();

        allActiveSales.forEach(sale => {
            if (!sale.payments) return;

            const unliquidatedPayments = sale.payments.filter(p => !p.liquidatedDay);

            unliquidatedPayments.forEach((payment, index) => {
                const isFirstPayment = index === 0 && sale.advancePayment > 0 && payment.amount === sale.advancePayment;

                if (isFirstPayment) {
                    totalInitialPayments += payment.amount;
                }

                totalPayments += payment.amount;
                clientsWhoPaidToday.add(sale.clientName);

                const metodo = payment.metodoPago === 'transferencia' ? 'transferencia' : 'efectivo';
                if (metodo === 'transferencia') totalTransferencia += payment.amount;
                else totalEfectivo += payment.amount;

                paymentsData.push({
                    saleId: sale._id,
                    clientName: sale.clientName,
                    amount: payment.amount,
                    date: payment.date,
                    paymentId: payment._id,
                    isInitialPayment: isFirstPayment,
                    metodoPago: metodo
                });
            });
        });

        const totalSales = sales.reduce((sum, s) => sum + s.price, 0);
        const totalStock = products.reduce((sum, p) => sum + (p.stock || 1), 0);
        const totalInventoryCost = products.reduce((sum, p) => sum + (p.costPrice * (p.stock || 1)), 0);
        const totalExpensesAmount = expenses.reduce((sum, exp) => sum + exp.totalAmount, 0);

        const totalActiveClients = allActiveSales.length;
        const paidTodayCount = clientsWhoPaidToday.size;
        const clientsWhoDidntPayToday = totalActiveClients - paidTodayCount;
        const effectivenessPercentage = totalActiveClients > 0
            ? ((paidTodayCount / totalActiveClients) * 100).toFixed(1)
            : 0;

        const salesData = sales.map(s => ({
            _id: s._id,
            clientName: s.clientName,
            productName: s.productName,
            price: s.price,
            metodoPago: s.metodoPago === 'transferencia' ? 'transferencia' : 'efectivo'
        }));

        const salesEfectivo = salesData.filter(s => s.metodoPago === 'efectivo').reduce((sum, s) => sum + s.price, 0);
        const salesTransferencia = salesData.filter(s => s.metodoPago === 'transferencia').reduce((sum, s) => sum + s.price, 0);

        const productsData = products.map(p => ({
            _id: p._id,
            name: p.name,
            brand: p.brand,
            costPrice: p.costPrice,
            stock: p.stock || 1
        }));

        const expensesData = expenses.map(e => ({
            _id: e._id,
            date: e.date,
            totalAmount: e.totalAmount,
            items: e.items
        }));

        res.json({
            sales: {
                count: sales.length,
                total: totalSales,
                efectivo: salesEfectivo,
                transferencia: salesTransferencia,
                data: salesData
            },
            payments: {
                count: paymentsData.length,
                total: totalPayments,
                totalInitialPayments: totalInitialPayments,
                efectivo: totalEfectivo,
                transferencia: totalTransferencia,
                data: paymentsData
            },
            inventory: {
                count: totalStock,
                totalCost: totalInventoryCost,
                data: productsData
            },
            expenses: {
                count: expenses.length,
                total: totalExpensesAmount,
                data: expensesData
            },
            clientTracking: {
                totalActiveClients,
                paidToday: paidTodayCount,
                didNotPayToday: clientsWhoDidntPayToday,
                effectivenessPercentage: parseFloat(effectivenessPercentage),
                totalIncome: totalPayments
            }
        });
    } catch (error) {
        console.error("Error al obtener datos pendientes:", error);
        res.status(500).json({ error: "Error al obtener datos pendientes" });
    }
});

// Crear nueva liquidación (para el usuario logueado, e.g. vendedores)
router.post("/new", auth, reserveDemoLimit('liquidations'), async (req, res) => {
    try {
        const { initialCash, notes } = req.body;

        const userId = req.user.linkedVendedor || req.user.id;
        const sales = await Sale.find({
            user: userId,
            liquidatedDay: false
        }).lean().select('_id clientName price advancePayment payments metodoPago');

        const products = await Product.find({
            user: userId,
            liquidatedDay: false,
            sold: false
        }).lean().select('_id name brand costPrice stock');

        const expenses = await Expense.find({
            user: userId,
            liquidatedDay: false
        }).lean().select('_id date totalAmount items');

        // ✅ CORRECCIÓN: Usar función auxiliar que incluye ventas liquidadas hoy
        const allActiveSales = await getSalesForLiquidation(userId);

        let paymentsData = [];
        let paymentUpdates = [];
        let totalPayments = 0;
        let totalInitialPayments = 0;
        let totalEfectivo = 0;
        let totalTransferencia = 0;

        allActiveSales.forEach(sale => {
            if (!sale.payments) return;

            const unliquidatedPayments = sale.payments.filter(p => !p.liquidatedDay);

            unliquidatedPayments.forEach((payment, index) => {
                const isFirstPayment = index === 0 && sale.advancePayment > 0 && payment.amount === sale.advancePayment;

                if (isFirstPayment) {
                    totalInitialPayments += payment.amount;
                }

                totalPayments += payment.amount;
                const metodo = payment.metodoPago === 'transferencia' ? 'transferencia' : 'efectivo';
                if (metodo === 'transferencia') totalTransferencia += payment.amount;
                else totalEfectivo += payment.amount;
                paymentsData.push({
                    saleId: sale._id,
                    clientName: sale.clientName,
                    amount: payment.amount,
                    date: payment.date,
                    paymentId: payment._id,
                    metodoPago: metodo
                });
                paymentUpdates.push({
                    saleId: sale._id,
                    paymentId: payment._id
                });
            });
        });

        const totalSales = sales.reduce((sum, s) => sum + s.price, 0);

        const paymentsCommission = req.body.paymentsCommission || 0;
        const salesCommission = req.body.salesCommission || 0;

        const regularPayments = totalPayments - totalInitialPayments;
        const paymentsAfterCommission = Math.round(regularPayments - (regularPayments * (paymentsCommission / 100)));
        const salesAfterCommission = Math.round(totalSales - (totalSales * (salesCommission / 100)));
        const totalIncome = paymentsAfterCommission + totalInitialPayments;

        const totalStock = products.reduce((sum, p) => sum + (p.stock || 1), 0);
        const totalInventoryCost = products.reduce((sum, p) => sum + (p.costPrice * (p.stock || 1)), 0);
        const totalExpensesAmount = expenses.reduce((sum, exp) => sum + exp.totalAmount, 0);
        const totalExpenses = totalInventoryCost + totalExpensesAmount;
        const finalCash = initialCash + totalIncome - totalExpenses;

        const liquidation = new DailyLiquidation({
            user: userId,
            initialCash,
            finalCash,
            payments: {
                count: paymentsData.length,
                total: totalPayments,
                totalInitialPayments: totalInitialPayments,
                afterCommission: paymentsAfterCommission,
                commissionPercentage: paymentsCommission,
                efectivo: totalEfectivo,
                transferencia: totalTransferencia
            },
            sales: {
                count: sales.length,
                total: totalSales,
                afterCommission: salesAfterCommission,
                commissionPercentage: salesCommission,
                efectivo: sales.filter(s => s.metodoPago !== 'transferencia').reduce((sum, s) => sum + s.price, 0),
                transferencia: sales.filter(s => s.metodoPago === 'transferencia').reduce((sum, s) => sum + s.price, 0)
            },
            totalIncome,
            inventory: {
                totalCost: totalInventoryCost,
                productCount: totalStock
            },
            expenses: {
                totalAmount: totalExpensesAmount,
                count: expenses.length
            },
            totalExpenses,
            liquidatedSales: sales.map(s => ({
                saleId: s._id,
                clientName: s.clientName,
                amount: s.price,
                metodoPago: s.metodoPago === 'transferencia' ? 'transferencia' : 'efectivo'
            })),
            liquidatedPayments: paymentsData,
            liquidatedProducts: products.map(p => ({
                productId: p._id,
                name: p.name,
                costPrice: p.costPrice,
                stock: p.stock
            })),
            liquidatedExpenses: expenses.map(e => ({
                expenseId: e._id,
                date: e.date,
                totalAmount: e.totalAmount,
                items: e.items
            })),
            notes: notes || ""
        });

        await liquidation.save();

        await Sale.updateMany(
            {
                _id: { $in: sales.map(s => s._id) },
                user: userId
            },
            { $set: { liquidatedDay: true } }
        );

        await Product.updateMany(
            {
                _id: { $in: products.map(p => p._id) },
                user: userId
            },
            { $set: { liquidatedDay: true } }
        );

        await Expense.updateMany(
            {
                _id: { $in: expenses.map(e => e._id) },
                user: userId
            },
            { $set: { liquidatedDay: true } }
        );

        for (const update of paymentUpdates) {
            await Sale.updateOne(
                {
                    _id: update.saleId,
                    'payments._id': update.paymentId
                },
                {
                    $set: { 'payments.$.liquidatedDay': true }
                }
            );
        }

        res.json({
            message: "Liquidación creada exitosamente",
            liquidation
        });
    } catch (error) {
        console.error("Error al crear liquidación:", error);
        res.status(500).json({ error: "Error al crear liquidación: " + error.message });
    }
});

// RUTA NUEVA PARA ADMINS: Crear liquidación para un vendedor específico
router.post("/vendedor/:vendedorId/new", auth, reserveDemoLimit('liquidations'), async (req, res) => {
    try {
        const { vendedorId } = req.params;
        const { initialCash, notes } = req.body;

        if (req.user.tipo !== 2 && req.user.tipo !== 3) {
            return res.status(403).json({ error: 'No tienes permisos' });
        }

        const sales = await Sale.find({
            user: vendedorId,
            liquidatedDay: false
        }).lean().select('_id clientName price advancePayment payments metodoPago');

        const products = await Product.find({
            user: vendedorId,
            liquidatedDay: false,
            sold: false
        }).lean().select('_id name brand costPrice stock');

        const expenses = await Expense.find({
            user: vendedorId,
            liquidatedDay: false
        }).lean().select('_id date totalAmount items');

        // ✅ CORRECCIÓN: Usar función auxiliar que incluye ventas liquidadas hoy
        const allActiveSales = await getSalesForLiquidation(vendedorId);

        let paymentsData = [];
        let paymentUpdates = [];
        let totalPayments = 0;
        let totalInitialPayments = 0;
        let totalEfectivo = 0;
        let totalTransferencia = 0;

        allActiveSales.forEach(sale => {
            if (!sale.payments) return;

            const unliquidatedPayments = sale.payments.filter(p => !p.liquidatedDay);

            unliquidatedPayments.forEach((payment, index) => {
                const isFirstPayment = index === 0 && sale.advancePayment > 0 && payment.amount === sale.advancePayment;

                if (isFirstPayment) {
                    totalInitialPayments += payment.amount;
                }

                totalPayments += payment.amount;
                const metodo = payment.metodoPago === 'transferencia' ? 'transferencia' : 'efectivo';
                if (metodo === 'transferencia') totalTransferencia += payment.amount;
                else totalEfectivo += payment.amount;
                paymentsData.push({
                    saleId: sale._id,
                    clientName: sale.clientName,
                    amount: payment.amount,
                    date: payment.date,
                    paymentId: payment._id,
                    metodoPago: metodo
                });
                paymentUpdates.push({
                    saleId: sale._id,
                    paymentId: payment._id
                });
            });
        });

        const totalSales = sales.reduce((sum, s) => sum + s.price, 0);

        const paymentsCommission = req.body.paymentsCommission || 0;
        const salesCommission = req.body.salesCommission || 0;

        const regularPayments = totalPayments - totalInitialPayments;
        const paymentsAfterCommission = Math.round(regularPayments - (regularPayments * (paymentsCommission / 100)));
        const salesAfterCommission = Math.round(totalSales - (totalSales * (salesCommission / 100)));
        const totalIncome = paymentsAfterCommission + totalInitialPayments;

        const totalStock = products.reduce((sum, p) => sum + (p.stock || 1), 0);
        const totalInventoryCost = products.reduce((sum, p) => sum + (p.costPrice * (p.stock || 1)), 0);
        const totalExpensesAmount = expenses.reduce((sum, exp) => sum + exp.totalAmount, 0);
        const totalExpenses = totalInventoryCost + totalExpensesAmount;
        const finalCash = initialCash + totalIncome - totalExpenses;

        const liquidation = new DailyLiquidation({
            user: vendedorId,
            initialCash,
            finalCash,
            payments: {
                count: paymentsData.length,
                total: totalPayments,
                totalInitialPayments: totalInitialPayments,
                afterCommission: paymentsAfterCommission,
                commissionPercentage: paymentsCommission,
                efectivo: totalEfectivo,
                transferencia: totalTransferencia
            },
            sales: {
                count: sales.length,
                total: totalSales,
                afterCommission: salesAfterCommission,
                commissionPercentage: salesCommission,
                efectivo: sales.filter(s => s.metodoPago !== 'transferencia').reduce((sum, s) => sum + s.price, 0),
                transferencia: sales.filter(s => s.metodoPago === 'transferencia').reduce((sum, s) => sum + s.price, 0)
            },
            totalIncome,
            inventory: {
                totalCost: totalInventoryCost,
                productCount: totalStock
            },
            expenses: {
                totalAmount: totalExpensesAmount,
                count: expenses.length
            },
            totalExpenses,
            liquidatedSales: sales.map(s => ({
                saleId: s._id,
                clientName: s.clientName,
                amount: s.price,
                metodoPago: s.metodoPago === 'transferencia' ? 'transferencia' : 'efectivo'
            })),
            liquidatedPayments: paymentsData,
            liquidatedProducts: products.map(p => ({
                productId: p._id,
                name: p.name,
                costPrice: p.costPrice,
                stock: p.stock
            })),
            liquidatedExpenses: expenses.map(e => ({
                expenseId: e._id,
                date: e.date,
                totalAmount: e.totalAmount,
                items: e.items
            })),
            notes: notes || ""
        });

        await liquidation.save();

        await Sale.updateMany(
            {
                _id: { $in: sales.map(s => s._id) },
                user: vendedorId
            },
            { $set: { liquidatedDay: true } }
        );

        await Product.updateMany(
            {
                _id: { $in: products.map(p => p._id) },
                user: vendedorId
            },
            { $set: { liquidatedDay: true } }
        );

        await Expense.updateMany(
            {
                _id: { $in: expenses.map(e => e._id) },
                user: vendedorId
            },
            { $set: { liquidatedDay: true } }
        );

        for (const update of paymentUpdates) {
            await Sale.updateOne(
                {
                    _id: update.saleId,
                    'payments._id': update.paymentId
                },
                {
                    $set: { 'payments.$.liquidatedDay': true }
                }
            );
        }

        res.json({
            message: "Liquidación creada exitosamente para el vendedor",
            liquidation
        });
    } catch (error) {
        console.error("Error al crear liquidación para vendedor:", error);
        res.status(500).json({ error: "Error al crear liquidación: " + error.message });
    }
});

// ===== Helpers de paginación para historial de liquidaciones =====
// Expresiones de agregación que replican los cálculos del frontend
const LIQ = {
    totalPayments: { $ifNull: ["$payments.total", 0] },
    initialPayments: { $ifNull: ["$payments.totalInitialPayments", 0] },
    efectivo: { $ifNull: ["$payments.efectivo", 0] },
    transferencia: { $ifNull: ["$payments.transferencia", 0] },
    commission: { $ifNull: ["$payments.commissionPercentage", 0] },
    expensesAmount: { $ifNull: ["$expenses.totalAmount", 0] }
};
// Ingreso real = pagos regulares menos comisión + abonos iniciales (redondeado por liquidación)
const regularPayments = { $subtract: [LIQ.totalPayments, LIQ.initialPayments] };
const commissionAmount = {
    $round: [{ $multiply: [regularPayments, { $divide: [LIQ.commission, 100] }] }]
};
const realIncomeExpr = {
    $round: [{ $add: [{ $subtract: [regularPayments, commissionAmount] }, LIQ.initialPayments] }]
};
// Efectivo: lo marcado como efectivo + el remanente sin clasificar (legacy)
const unclassified = { $subtract: [LIQ.totalPayments, LIQ.efectivo, LIQ.transferencia] };
const efectivoTotalExpr = {
    $add: [LIQ.efectivo, { $cond: [{ $gt: [unclassified, 0] }, unclassified, 0] }]
};

// Construye la pipeline de /history con stats globales (sin filtros de búsqueda/fecha)
function buildHistoryPipeline(baseQuery, req) {
    const pagination = getPaginationParams(req);
    const facet = {
        items: [{ $sort: { liquidationDate: -1, _id: -1 } }],
        total: [{ $count: "count" }]
    };

    // Filtros de búsqueda/fecha solo afectan a items y total, NO a las estadísticas
    const filterMatch = [];
    if (req.query.search) {
        filterMatch.push({ notes: { $regex: escapeRegex(req.query.search), $options: "i" } });
    }
    if (req.query.date) {
        // Día exacto en UTC, igual que el filtro del frontend (toISOString)
        const start = new Date(`${req.query.date}T00:00:00.000Z`);
        const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
        if (!isNaN(start)) {
            filterMatch.push({ liquidationDate: { $gte: start, $lt: end } });
        }
    }
    if (filterMatch.length) {
        facet.items.unshift({ $match: { $and: filterMatch } });
        facet.total.unshift({ $match: { $and: filterMatch } });
    }

    if (pagination.paginated) {
        facet.items.push({ $skip: pagination.skip }, { $limit: pagination.limit });
    }

    if (!pagination.paginated || pagination.page === 1) {
        // Estadísticas globales sobre TODAS las liquidaciones del usuario
        facet.stats = [
            {
                $group: {
                    _id: null,
                    count: { $sum: 1 },
                    totalExpenses: { $sum: "$totalExpenses" },
                    totalPayments: { $sum: LIQ.totalPayments },
                    totalInitialPayments: { $sum: LIQ.initialPayments },
                    totalEfectivo: { $sum: efectivoTotalExpr },
                    totalTransferencia: { $sum: LIQ.transferencia },
                    totalCashInHand: {
                        $sum: { $subtract: [LIQ.totalPayments, LIQ.expensesAmount] }
                    },
                    totalIncome: { $sum: realIncomeExpr }
                }
            }
        ];
        // Caja actual = liquidación más reciente
        facet.currentCash = [
            { $sort: { liquidationDate: -1, _id: -1 } },
            { $limit: 1 },
            { $project: { finalCash: 1 } }
        ];
        // Mejor día = mayor caja final (empates → la más reciente)
        facet.bestDay = [
            { $sort: { finalCash: -1, liquidationDate: -1, _id: -1 } },
            { $limit: 1 },
            { $project: { date: "$liquidationDate", finalCash: 1 } }
        ];
    }

    return [{ $match: baseQuery }, { $facet: facet }];
}

function extractHistoryResponse(result, pagination) {
    const items = result?.items || [];
    const total = result?.total?.[0]?.count || 0;

    let stats = null;
    if (!pagination.paginated || pagination.page === 1) {
        const s = result?.stats?.[0];
        if (s && s.count > 0) {
            stats = {
                count: s.count,
                currentCash: result?.currentCash?.[0]?.finalCash || 0,
                totalIncome: s.totalIncome || 0,
                totalExpenses: s.totalExpenses || 0,
                totalPayments: s.totalPayments || 0,
                totalInitialPayments: s.totalInitialPayments || 0,
                totalEfectivo: s.totalEfectivo || 0,
                totalTransferencia: s.totalTransferencia || 0,
                totalCashInHand: s.totalCashInHand || 0,
                bestDay: result?.bestDay?.[0] || null
            };
        }
    }

    return paginatedResponse(items, total, pagination, stats);
}

// Obtener historial de liquidaciones (con paginación opt-in ?page=)
router.get("/history", auth, async (req, res) => {
    try {
        const query = (req.user.tipo === 2 || req.user.tipo === 3)
            ? (req.user.linkedVendedor ? { user: req.user.linkedVendedor } : {})
            : { user: req.user.id };

        const pagination = getPaginationParams(req);

        if (!pagination.paginated) {
            const liquidations = await DailyLiquidation.find(query)
                .sort({ liquidationDate: -1 });
            return res.json(liquidations);
        }

        const [result] = await DailyLiquidation.aggregate(
            buildHistoryPipeline(query, req)
        );

        res.json(extractHistoryResponse(result, pagination));
    } catch (error) {
        console.error("Error al obtener historial:", error);
        res.status(500).json({ error: "Error al obtener historial" });
    }
});

// Obtener una liquidación específica
router.get("/:id", auth, async (req, res) => {
    try {
        const query = req.user.tipo === 1
            ? { _id: req.params.id, user: req.user.id }
            : { _id: req.params.id };

        const liquidation = await DailyLiquidation.findOne(query);

        if (!liquidation) {
            return res.status(404).json({ error: "Liquidación no encontrada" });
        }

        res.json(liquidation);
    } catch (error) {
        console.error("Error al obtener liquidación:", error);
        res.status(500).json({ error: "Error al obtener liquidación" });
    }
});

// Eliminar liquidación
router.delete("/:id", auth, async (req, res) => {
    try {
        const query = req.user.tipo === 1
            ? { _id: req.params.id, user: req.user.id }
            : { _id: req.params.id };

        const liquidation = await DailyLiquidation.findOneAndDelete(query);

        if (!liquidation) {
            return res.status(404).json({ error: "Liquidación no encontrada" });
        }

        res.json({ message: "Liquidación eliminada correctamente" });
    } catch (error) {
        console.error("Error al eliminar liquidación:", error);
        res.status(500).json({ error: "Error al eliminar liquidación" });
    }
});

// Corregir cálculo de liquidaciones existentes
router.post("/fix-calculations", auth, async (req, res) => {
    try {
        const query = req.user.tipo === 1 ? { user: req.user.id } : {};
        const liquidations = await DailyLiquidation.find(query);

        let fixed = 0;
        const results = [];

        for (const liq of liquidations) {
            const paymentsAfterComm = Math.round(
                liq.payments.total - (liq.payments.total * (liq.payments.commissionPercentage / 100))
            );

            const initialPayments = liq.payments.totalInitialPayments || 0;
            const totalIncome = Math.round(paymentsAfterComm + initialPayments);
            const expensesAmount = liq.expenses?.totalAmount || 0;
            const totalExpenses = Math.round(liq.inventory.totalCost + expensesAmount);
            const correctFinalCash = Math.round(liq.initialCash + totalIncome - totalExpenses);

            const needsUpdate =
                !liq.payments.totalInitialPayments ||
                liq.finalCash !== correctFinalCash ||
                liq.totalIncome !== totalIncome ||
                liq.totalExpenses !== totalExpenses;

            if (needsUpdate) {
                results.push({
                    id: liq._id,
                    date: liq.liquidationDate,
                    oldFinalCash: liq.finalCash,
                    newFinalCash: correctFinalCash,
                    oldTotalIncome: liq.totalIncome,
                    newTotalIncome: totalIncome,
                    oldTotalExpenses: liq.totalExpenses,
                    newTotalExpenses: totalExpenses,
                    initialPayments: initialPayments,
                    expensesAmount: expensesAmount,
                    difference: correctFinalCash - liq.finalCash
                });

                liq.finalCash = correctFinalCash;
                liq.totalIncome = totalIncome;
                liq.totalExpenses = totalExpenses;
                liq.payments.afterCommission = paymentsAfterComm;
                liq.payments.totalInitialPayments = initialPayments;

                await liq.save();
                fixed++;
            }
        }

        res.json({
            message: `${fixed} liquidaciones corregidas`,
            totalLiquidations: liquidations.length,
            corrections: results
        });

    } catch (error) {
        console.error("Error al corregir liquidaciones:", error);
        res.status(500).json({ error: "Error al corregir liquidaciones: " + error.message });
    }
});

module.exports = router;