const mongoose = require("mongoose");
require("dotenv").config();

// El modelo antiguo de Referido tenía "codigo" como índice único.
// Ahora el código pertenece al usuario y puede usarse varias veces, por lo que
// ese índice legado hace fallar la aprobación de la segunda conversión con E11000.
async function corregirIndiceReferidos() {
    try {
        const collection = mongoose.connection.collection("referidos");
        let indexes;
        try {
            indexes = await collection.indexes();
        } catch (e) {
            return; // La colección aún no existe: Mongoose la creará con el índice correcto
        }

        const indiceUnico = indexes.find(
            (idx) => idx.unique && idx.key && idx.key.codigo === 1
        );
        if (indiceUnico) {
            await collection.dropIndex(indiceUnico.name);
            console.log(`🔧 Índice único legado eliminado en referidos (${indiceUnico.name})`);
        }

        const tieneIndiceNormal = indexes.some(
            (idx) => !idx.unique && idx.key && idx.key.codigo === 1
        );
        if (!tieneIndiceNormal) {
            await collection.createIndex({ codigo: 1 });
            console.log("🔧 Índice no único creado para referidos.codigo");
        }
    } catch (error) {
        console.error("No se pudo ajustar el índice de referidos.codigo:", error.message);
    }
}

const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI); // Eliminamos opciones obsoletas
        console.log("🟢 Conexión a MongoDB exitosa");
        await corregirIndiceReferidos();
    } catch (error) {
        console.error("🔴 Error en la conexión a MongoDB:", error.message);
        process.exit(1); // Detiene la ejecución si hay un error
    }
};

module.exports = connectDB;
