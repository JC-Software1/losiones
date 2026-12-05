const express = require("express");
const bcrypt = require("bcrypt");
const validator = require("validator");
const router = express.Router();
const auth = require("../middleware/auth");
const User = require("../models/Users");
const VendedorAsignado = require("../models/VendedorAsignado");
const { registrarHistorial } = require("../helpers/referidos");

// Crear trabajador bajo el mismo negocio/NIT del administrador
router.post("/crear-trabajador", auth, async (req, res) => {
    try {
        if (req.user.tipo !== 2 && req.user.tipo !== 3) {
            return res.status(403).json({ error: "No autorizado" });
        }

        const { name, username, password, whatsapp = "", jefeId } = req.body;

        if (!name || !name.trim()) return res.status(400).json({ error: "El nombre es obligatorio" });
        if (!username || !username.trim()) return res.status(400).json({ error: "El usuario es obligatorio" });
        if (!validator.isLength(password || "", { min: 6 })) {
            return res.status(400).json({ error: "La contraseña debe tener al menos 6 caracteres" });
        }

        let admin;
        if (req.user.tipo === 2) {
            admin = await User.findById(req.user.id);
        } else {
            if (!jefeId) return res.status(400).json({ error: "Debes indicar el administrador" });
            admin = await User.findById(jefeId);
        }
        if (!admin) return res.status(404).json({ error: "Administrador no encontrado" });

        const existe = await User.findOne({ username: username.trim() });
        if (existe) return res.status(400).json({ error: "Ese nombre de usuario ya está en uso" });

        const hash = await bcrypt.hash(password, 10);
        const trabajador = await User.create({
            name: name.trim(),
            username: username.trim(),
            password: hash,
            whatsapp: whatsapp.trim(),
            tipo: 1,
            jefe: admin._id,
            businessName: admin.businessName || "",
            businessNit: admin.businessNit || "",
            estadoCuenta: "activo",
            pagado: true,
            fechaPago: new Date(),
            referidoDeshabilitado: true
        });

        await registrarHistorial(
            trabajador._id,
            "nota",
            `Trabajador creado por ${admin.businessName || admin.name}`,
            {},
            req.user.id
        );

        res.status(201).json({
            message: "Trabajador creado correctamente",
            trabajador: {
                _id: trabajador._id,
                name: trabajador.name,
                username: trabajador.username,
                whatsapp: trabajador.whatsapp,
                businessName: trabajador.businessName,
                businessNit: trabajador.businessNit
            }
        });
    } catch (e) {
        console.error("Error creando trabajador:", e);
        res.status(500).json({ error: "Error al crear trabajador" });
    }
});

// Listar trabajadores del administrador actual (incluye los asignados antiguamente via VendedorAsignado)
router.get("/trabajadores", auth, async (req, res) => {
    try {
        if (req.user.tipo !== 2 && req.user.tipo !== 3) {
            return res.status(403).json({ error: "No autorizado" });
        }
        // Obtener trabajadores con el campo jefe establecido directamente
        const filtroDirecto = req.user.tipo === 2
            ? { jefe: req.user.id }
            : { jefe: { $ne: null } };
        const directWorkers = await User.find(filtroDirecto).select("-password").sort({ createdAt: -1 });

        // Obtener trabajadores asignados antiguamente via VendedorAsignado
        const asignados = await VendedorAsignado.find({ administrador: req.user.id }).select("vendedor");
        const vendedorIds = asignados.map(a => a.vendedor);

        // Obtener los documentos de usuario de esos trabajadores
        const oldWorkers = vendedorIds.length > 0
            ? await User.find({ _id: { $in: vendedorIds } }).select("-password -jefe").sort({ createdAt: -1 })
            : [];

        // Combinar y remover duplicados por _id
        const verIds = new Set();
        const todos = [];
        const agregar = (arr) => {
            for (const w of arr) {
                if (!verIds.has(w._id)) {
                    verIds.add(w._id);
                    todos.push(w);
                }
            }
        };
        agregar(directWorkers);
        agregar(oldWorkers);

        res.json(todos);
    } catch (e) {
        res.status(500).json({ error: "Error al obtener trabajadores" });
    }
});

module.exports = router;
