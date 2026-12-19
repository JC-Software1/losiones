const mongoose = require("mongoose");

const demoDeviceUsageSchema = new mongoose.Schema({
    deviceId: { type: String, required: true, unique: true, index: true },
    ips: { type: [String], default: [] },
    userAgent: { type: String, default: "" },
    counts: { type: Map, of: Number, default: {} },
    lastSeenAt: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model("DemoDeviceUsage", demoDeviceUsageSchema);
