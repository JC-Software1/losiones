const mongoose = require("mongoose");
const Product = require("../models/Product");
const Sale = require("../models/Sale");

const DEMO_SEED_VERSION = 1;
const INVENTORY_COUNT = 100;
const SOLD_COUNT = 100;
const CREDIT_COUNT = 30;

const BASE_NAMES = [
    "Camisa", "Pantalón", "Blusa", "Chaqueta", "Vestido", "Falda", "Short", "Jean",
    "Zapatos", "Tenis", "Sandalias", "Botas", "Bolso", "Cinturón", "Gorra", "Bufanda",
    "Sudadera", "Camiseta", "Polo", "Chaleco", "Abrigo", "Medias", "Corbata", "Pijama"
];
const MODELS = ["Clásico", "Slim", "Premium", "Urbano", "Deportivo", "Casual", "Ejecutivo", "Moderno"];
const BRANDS = ["Nova", "Andina", "Urban", "Clásica", "Delta", "Vértice", "Aurora", "Solar"];
const CATEGORIES = ["Ropa", "Calzado", "Accesorios", "Deportivo", "Casual", "Formal"];
const SIZES = ["XS", "S", "M", "L", "XL", "36", "38", "40", "42", "Único"];
const CLIENTS = [
    "María Gómez", "Carlos Pérez", "Laura Rodríguez", "Andrés Martínez", "Sofía Ramírez",
    "Jorge Herrera", "Valentina Torres", "Camila Díaz", "Felipe Castro", "Daniela Ríos",
    "Santiago Vargas", "Isabella Moreno", "Mateo Jiménez", "Lucía Salazar", "Sebastián Ortiz",
    "Gabriela Peña", "Nicolás Cárdenas", "Mariana López", "Alejandro Rojas", "Paula Medina"
];
const ADDRESSES = [
    "Calle 10 #5-32", "Carrera 7 #45-12", "Av. Principal #12-08", "Calle 50 #23-14",
    "Carrera 15 #8-90", "Calle 80 #34-21", "Av. Los Ángeles #6-45", "Carrera 22 #18-33",
    "Calle 3 #2-76", "Av. Central #90-11", "Carrera 9 #14-28", "Calle 26 #7-54"
];
const PAYMENT_PLANS = [
    { frequency: "diario", days: ["diario"], text: "Todos los días", step: 1 },
    { frequency: "semanal", days: ["Lunes", "Miércoles", "Viernes"], text: "Lunes, Miércoles y Viernes", step: 7 },
    { frequency: "quincenal", days: ["15", "30"], text: "Días 15 y 30", step: 15 },
    { frequency: "mensual", days: ["5", "20"], text: "Días 5 y 20", step: 30 }
];

function rand(seed) {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
}

function between(min, max, seed) {
    return Math.floor(min + rand(seed) * (max - min + 1));
}

function money(value, step = 500) {
    return Math.max(step, Math.round(value / step) * step);
}

function pick(list, index) {
    return list[index % list.length];
}

function daysAgo(days) {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - days);
    return date;
}

function addDays(date, days) {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
}

function productName(index) {
    return `${pick(BASE_NAMES, index)} ${pick(MODELS, index * 3 + 1)} #${String(index).padStart(3, "0")}`;
}

function creditTimeline(index) {
    const plan = pick(PAYMENT_PLANS, index);
    const numberOfInstallments = [3, 4, 6, 8, 10, 12][index % 6];
    const paidInstallments = 1 + (index % Math.max(1, numberOfInstallments - 1));
    const saleDate = daysAgo(45 + index * 2 + paidInstallments * plan.step);
    return { plan, numberOfInstallments, paidInstallments, saleDate };
}

function buildInventoryProducts(workerId) {
    return Array.from({ length: INVENTORY_COUNT }, (_, index) => {
        const costPrice = money(between(18000, 120000, index + 1));
        const salePrice = money(costPrice * (1.25 + rand(index + 2) * 0.55));
        return {
            name: productName(index + 1),
            costPrice,
            salePrice,
            sold: false,
            stock: between(3, 35, index + 3),
            user: workerId,
            category: pick(CATEGORIES, index),
            brand: pick(BRANDS, index),
            size: pick(SIZES, index),
            barcode: `DEMO-INV-${String(index + 1).padStart(3, "0")}`,
            liquidatedDay: true,
            taxType: index % 7 === 0 ? "IVA" : "NINGUNO",
            taxPercent: index % 7 === 0 ? 19 : 0
        };
    });
}

function buildSoldProducts(workerId) {
    return Array.from({ length: SOLD_COUNT }, (_, index) => {
        const position = SOLD_COUNT + index + 1;
        const costPrice = money(between(18000, 120000, position));
        const salePrice = money(costPrice * (1.3 + rand(position + 1) * 0.6));
        const soldDate = daysAgo(12 + (position % 160));
        return {
            name: productName(position),
            costPrice,
            salePrice,
            sold: true,
            stock: 0,
            soldDate,
            soldTo: pick(CLIENTS, position),
            user: workerId,
            category: pick(CATEGORIES, position),
            brand: pick(BRANDS, position),
            size: pick(SIZES, position),
            barcode: `DEMO-SOLD-${String(index + 1).padStart(3, "0")}`,
            liquidatedDay: true,
            taxType: position % 9 === 0 ? "IVA" : "NINGUNO",
            taxPercent: position % 9 === 0 ? 19 : 0
        };
    });
}

function buildCreditProducts(workerId) {
    return Array.from({ length: CREDIT_COUNT }, (_, index) => {
        const position = SOLD_COUNT + INVENTORY_COUNT + index + 1;
        const { saleDate } = creditTimeline(index);
        const costPrice = money(between(60000, 450000, position), 1000);
        const salePrice = money(costPrice * (1.35 + rand(position + 1) * 0.55), 1000);
        return {
            name: productName(position),
            costPrice,
            salePrice,
            sold: true,
            stock: 0,
            soldDate: saleDate,
            soldTo: pick(CLIENTS, position),
            user: workerId,
            category: pick(CATEGORIES, position),
            brand: pick(BRANDS, position),
            size: pick(SIZES, position),
            barcode: `DEMO-CRED-${String(index + 1).padStart(3, "0")}`,
            liquidatedDay: true,
            taxType: index % 5 === 0 ? "IVA" : "NINGUNO",
            taxPercent: index % 5 === 0 ? 19 : 0
        };
    });
}

function buildLiquidatedSales(workerId, soldProducts, productIdsByBarcode) {
    return soldProducts.map((product, index) => {
        const productId = productIdsByBarcode.get(product.barcode);
        const settledDate = addDays(product.soldDate, between(0, 30, index + 500));
        const metodoPago = index % 3 === 0 ? "transferencia" : "efectivo";
        return {
            clientName: product.soldTo,
            productName: product.name,
            products: [{
                productId,
                name: product.name,
                brand: product.brand,
                category: product.category,
                size: product.size,
                salePrice: product.salePrice,
                quantity: 1
            }],
            productIds: productId ? [productId] : [],
            advancePayment: 0,
            payments: [{
                _id: new mongoose.Types.ObjectId(),
                amount: product.salePrice,
                date: settledDate,
                liquidatedDay: true,
                metodoPago
            }],
            saleDate: product.soldDate,
            price: product.salePrice,
            installments: "1",
            numberOfInstallments: 1,
            paymentPerInstallment: product.salePrice,
            user: workerId,
            settled: true,
            settledDate,
            clientAddress: pick(ADDRESSES, index),
            paymentFrequency: "mensual",
            paymentDays: [],
            paymentDaysText: "",
            liquidatedDay: true,
            paymentType: "contado",
            paidAmount: product.salePrice,
            remainingBalance: 0,
            metodoPago,
            facturacionType: "ninguna",
            agenteCredicitio: false,
            clientRef: `demo-seed-v1-liquidated-${String(index + 1).padStart(3, "0")}`
        };
    });
}

function buildCreditSales(workerId, creditProducts, productIdsByBarcode) {
    return creditProducts.map((product, index) => {
        const { plan, numberOfInstallments, paidInstallments, saleDate } = creditTimeline(index);
        const advance = index % 3 === 0
            ? money(product.salePrice * (0.1 + rand(index + 700) * 0.15), 1000)
            : 0;
        const financed = Math.max(0, product.salePrice - advance);
        const paymentPerInstallment = Math.ceil(financed / numberOfInstallments);
        const payments = [];

        if (advance > 0) {
            payments.push({
                _id: new mongoose.Types.ObjectId(),
                amount: advance,
                date: saleDate,
                liquidatedDay: index % 2 === 0,
                metodoPago: index % 4 === 0 ? "transferencia" : "efectivo"
            });
        }

        let remainingFinanced = financed;
        for (let installment = 0; installment < paidInstallments && remainingFinanced > 0; installment++) {
            const amount = Math.min(paymentPerInstallment, remainingFinanced);
            payments.push({
                _id: new mongoose.Types.ObjectId(),
                amount,
                date: addDays(saleDate, plan.step * (installment + 1)),
                liquidatedDay: (index + installment) % 3 === 0,
                metodoPago: (index + installment) % 4 === 0 ? "transferencia" : "efectivo"
            });
            remainingFinanced -= amount;
        }

        const paidAmount = payments.reduce((sum, payment) => sum + payment.amount, 0);
        const remainingBalance = Math.max(0, product.salePrice - paidAmount);
        const productId = productIdsByBarcode.get(product.barcode);

        return {
            clientName: product.soldTo,
            productName: product.name,
            products: [{
                productId,
                name: product.name,
                brand: product.brand,
                category: product.category,
                size: product.size,
                salePrice: product.salePrice,
                quantity: 1
            }],
            productIds: productId ? [productId] : [],
            advancePayment: advance,
            payments,
            saleDate,
            price: product.salePrice,
            installments: `${numberOfInstallments} cuotas`,
            numberOfInstallments,
            paymentPerInstallment,
            user: workerId,
            settled: false,
            settledDate: null,
            clientAddress: pick(ADDRESSES, index + 10),
            paymentFrequency: plan.frequency,
            paymentDays: plan.days,
            paymentDaysText: plan.text,
            liquidatedDay: false,
            paymentType: "cuotas",
            paidAmount,
            remainingBalance,
            metodoPago: payments.length ? payments[payments.length - 1].metodoPago : "efectivo",
            facturacionType: "ninguna",
            agenteCredicitio: false,
            clientRef: `demo-seed-v1-credit-${String(index + 1).padStart(3, "0")}`
        };
    });
}

async function seedDemoData(admin, worker) {
    if ((admin.demoSeedVersion || 0) >= DEMO_SEED_VERSION) return;

    const workerId = worker._id;
    const inventoryProducts = buildInventoryProducts(workerId);
    const soldProducts = buildSoldProducts(workerId);
    const creditProducts = buildCreditProducts(workerId);
    const allProducts = [...inventoryProducts, ...soldProducts, ...creditProducts];

    await Product.bulkWrite(
        allProducts.map(product => ({
            updateOne: {
                filter: { user: workerId, barcode: product.barcode },
                update: { $setOnInsert: product },
                upsert: true
            }
        })),
        { ordered: false }
    );

    const savedProducts = await Product.find({
        user: workerId,
        barcode: { $in: [...soldProducts, ...creditProducts].map(product => product.barcode) }
    }).select("_id barcode").lean();

    const productIdsByBarcode = new Map(savedProducts.map(product => [product.barcode, product._id]));
    const allSales = [
        ...buildLiquidatedSales(workerId, soldProducts, productIdsByBarcode),
        ...buildCreditSales(workerId, creditProducts, productIdsByBarcode)
    ];

    await Sale.bulkWrite(
        allSales.map(sale => ({
            updateOne: {
                filter: { clientRef: sale.clientRef },
                update: { $setOnInsert: sale },
                upsert: true
            }
        })),
        { ordered: false }
    );

    admin.demoSeedVersion = DEMO_SEED_VERSION;
    await admin.save();
}

module.exports = { seedDemoData, DEMO_SEED_VERSION };
