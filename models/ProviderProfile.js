const mongoose = require("mongoose");

const APPLICATION_STATUSES = Object.freeze([
    "pending",
    "approved",
    "rejected"
]);

const providerProfileSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            unique: true
        },
        skills: {
            type: [
                {
                    type: String,
                    trim: true,
                    minlength: 1
                }
            ],
            required: true,
            validate: {
                validator: (skills) => skills.length > 0,
                message: "At least one skill is required"
            }
        },
        experienceYears: {
            type: Number,
            min: 0,
            max: 70,
            default: 0
        },
        bio: {
            type: String,
            required: true,
            trim: true,
            minlength: 20,
            maxlength: 2000
        },
        serviceAreas: {
            type: [
                {
                    type: String,
                    trim: true,
                    minlength: 1
                }
            ],
            default: []
        },
        applicationStatus: {
            type: String,
            enum: APPLICATION_STATUSES,
            default: "pending",
            required: true
        },
        reviewedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },
        reviewedAt: {
            type: Date,
            default: null
        },
        rejectionReason: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: ""
        }
    },
    {
        timestamps: true
    }
);

providerProfileSchema.index({ applicationStatus: 1, createdAt: 1 });

const ProviderProfile = mongoose.model("ProviderProfile", providerProfileSchema);

module.exports = ProviderProfile;
module.exports.APPLICATION_STATUSES = APPLICATION_STATUSES;
