const mongoose = require("mongoose");

const platformSettingSchema = new mongoose.Schema(
    {
        key: {
            type: String,
            enum: ["platform"],
            default: "platform",
            required: true,
            unique: true
        },
        commissionPercent: {
            type: Number,
            required: true,
            min: 2,
            max: 3,
            default: 2.5
        }
    },
    {
        timestamps: true
    }
);

const PlatformSetting = mongoose.model("PlatformSetting", platformSettingSchema);

module.exports = PlatformSetting;
