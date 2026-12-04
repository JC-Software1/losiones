const mongoose = require("mongoose");

const ConfigSchema = new mongoose.Schema({
    key: { type: String, default: "global", unique: true },
    monthlyPrice: { type: Number, default: 0 },
    nequi: { type: String, default: "3016726199" },
    breB: { type: String, default: "CQT281" },
    supportWhatsapp: { type: String, default: "3016726199" },
    discountPercent: { type: Number, default: 25 }
}, { timestamps: true });

module.exports = mongoose.model("Config", ConfigSchema);
