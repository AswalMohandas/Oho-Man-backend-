const mongoose = require("mongoose");

const SERVICE_CATEGORIES = Object.freeze([
    "plumbing",
    "electrical",
    "ac_repair",
    "carpentry",
    "painting",
    "cleaning",
    "other"
]);

const serviceSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100
        },
        category: {
            type: String,
            enum: SERVICE_CATEGORIES,
            required: true
        },
        description: {
            type: String,
            required: true,
            trim: true,
            maxlength: 2000
        },
        startingPrice: {
            type: Number,
            required: true,
            min: 0
        },
        durationMinutes: {
            type: Number,
            required: true,
            min: 15,
            max: 1440,
            default: 60
        },
        isActive: {
            type: Boolean,
            default: true
        }
    },
    {
        timestamps: true
    }
);

serviceSchema.index({ isActive: 1, category: 1 });

const Service = mongoose.model("Service", serviceSchema);

module.exports = Service;
module.exports.SERVICE_CATEGORIES = SERVICE_CATEGORIES;
