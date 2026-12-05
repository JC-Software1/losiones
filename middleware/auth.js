const jwt = require("jsonwebtoken");
const User = require("../models/Users");

const auth = async (req, res, next) => {
  const authHeader = req.header("Authorization"); // "Bearer <token>"

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Token no proporcionado o inválido" });
  }

  const token = authHeader.split(" ")[1];

  try {
    const verified = jwt.verify(token, process.env.JWT_SECRET);
    req.user = verified; // { id, tipo, iat, exp }

    // Si es trabajador (tipo 1), usar cuentaDatos compartida si pertenece a la misma sede
    if (verified.tipo === 1) {
        try {
            const dbWorker = await User.findById(verified.id).select('cuentaDatos');
            req.user.originalId = verified.id;
            if (dbWorker && dbWorker.cuentaDatos) {
                req.user.id = dbWorker.cuentaDatos.toString();
            }
        } catch (dbError) {
            console.error("Error cargando cuentaDatos:", dbError);
        }
    }

    // Si es administrador o superadmin, cargar si tiene un vendedor enlazado
    if (verified.tipo === 2 || verified.tipo === 3) {
        try {
            const dbUser = await User.findById(verified.id)
                .select('linkedVendedor')
                .populate('linkedVendedor', 'cuentaDatos');
            if (dbUser && dbUser.linkedVendedor) {
                const targetId = dbUser.linkedVendedor.cuentaDatos || dbUser.linkedVendedor._id;
                req.user.linkedVendedor = targetId.toString();
            }
        } catch (dbError) {
            console.error("Error cargando linkedVendedor:", dbError);
        }
    }

    next();
  } catch (err) {
    console.error("Error al verificar el token:", err.name, err.message);

    let message = "Token inválido";
    if (err.name === "TokenExpiredError") message = "Token expirado";

    return res.status(401).json({ error: message });
  }
};

module.exports = auth;