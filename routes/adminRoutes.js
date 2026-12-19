const express = require("express");
const bcrypt = require("bcrypt");
const validator = require("validator");
const router = express.Router();
const auth = require("../middleware/auth");
const { reserveDemoLimit } = require("../middleware/demoLimit");
const User = require("../models/Users");
const VendedorAsignado = require("../models/VendedorAsignado");
const { registrarHistorial } = require("../helpers/referidos");

// Consultar si el administrador actual tiene permiso para crear otras sedes
router.get("/permisos-sede", auth, async (req, res) => {
    try {
        if (req.user.tipo !== 2 && req.user.tipo !== 3) {
            return res.status(403).json({ error: "No autorizado" });
        }
        if (req.user.tipo === 3) {
            return res.json({ puedeCrearSedes: true });
        }
        const admin = await User.findById(req.user.id).select("puedeCrearSedes");
        res.json({ puedeCrearSedes: Boolean(admin && admin.puedeCrearSedes) });
    } catch (e) {
        res.status(500).json({ error: "Error al consultar permisos de sede" });
    }
});

// Crear trabajador bajo el mismo negocio/NIT del administrador
router.post("/crear-trabajador", auth, reserveDemoLimit('workers'), async (req, res) => {
    try {
        if (req.user.tipo !== 2 && req.user.tipo !== 3) {
            return res.status(403).json({ error: "No autorizado" });
        }

        const {
            name,
            username,
            password,
            whatsapp = "",
            jefeId,
            otraSede = false,
            sedeId = null,
            businessName = "",
            businessNit = ""
        } = req.body;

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

        const crearOtraSede = Boolean(otraSede) && !sedeId;
        if (crearOtraSede && req.user.tipo !== 3 && !admin.puedeCrearSedes) {
            return res.status(403).json({ error: "No tienes permiso para crear otra sede. Solicita habilitación al super administrador." });
        }
        if (crearOtraSede && (!businessName || !businessName.trim())) {
            return res.status(400).json({ error: "El nombre del negocio es obligatorio para crear otra sede" });
        }

        const existe = await User.findOne({ username: username.trim() });
        if (existe) return res.status(400).json({ error: "Ese nombre de usuario ya está en uso" });

        let cuentaDatosId = null;
        let workerOtraSede = false;
        let workerBusinessName = admin.businessName || "";
        let workerBusinessNit = admin.businessNit || "";

        if (sedeId) {
            const sedePrincipal = await User.findOne({
                _id: sedeId,
                jefe: admin._id,
                tipo: 1,
                otraSede: true
            });
            if (!sedePrincipal) {
                return res.status(404).json({ error: "La sede seleccionada no existe o no pertenece a este administrador" });
            }
            workerOtraSede = true;
            cuentaDatosId = sedePrincipal.cuentaDatos || sedePrincipal._id;
            workerBusinessName = sedePrincipal.businessName || "";
            workerBusinessNit = sedePrincipal.businessNit || "";
        } else if (crearOtraSede) {
            workerOtraSede = true;
            workerBusinessName = businessName.trim();
            workerBusinessNit = (businessNit || "").trim();
        } else {
            // Por defecto: enlazar al ID del primer trabajador normal creado para este admin
            const trabajadorPrincipal = await User.findOne({
                jefe: admin._id,
                tipo: 1,
                otraSede: { $ne: true }
            }).sort({ createdAt: 1 });
            if (trabajadorPrincipal) {
                cuentaDatosId = trabajadorPrincipal.cuentaDatos || trabajadorPrincipal._id;
            }
        }

        const hash = await bcrypt.hash(password, 10);
        const trabajador = await User.create({
            name: name.trim(),
            username: username.trim(),
            password: hash,
            whatsapp: whatsapp.trim(),
            tipo: 1,
            jefe: admin._id,
            otraSede: workerOtraSede,
            cuentaDatos: cuentaDatosId,
            businessName: workerBusinessName,
            businessNit: workerBusinessNit,
            estadoCuenta: "activo",
            pagado: true,
            fechaPago: new Date(),
            referidoDeshabilitado: true
        });

        if (!trabajador.cuentaDatos) {
            trabajador.cuentaDatos = trabajador._id;
            await trabajador.save();
        }

        await registrarHistorial(
            trabajador._id,
            "nota",
            `Trabajador creado por ${admin.businessName || admin.name}${crearOtraSede ? ` (Nueva sede: ${workerBusinessName})` : sedeId ? ` (Asignado a sede: ${workerBusinessName})` : ""}`,
            { otraSede: workerOtraSede, cuentaDatos: trabajador.cuentaDatos },
            req.user.id
        );

        res.status(201).json({
            message: "Trabajador creado correctamente",
            trabajador: {
                _id: trabajador._id,
                name: trabajador.name,
                username: trabajador.username,
                whatsapp: trabajador.whatsapp,
                otraSede: trabajador.otraSede,
                cuentaDatos: trabajador.cuentaDatos,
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
