const mongoose = require("mongoose");

const BOOKING_STATUSES = Object.freeze([
    "requested",
    "accepted",
    "rejected",
    "on_the_way",
    "work_started",
    "work_completed",
    "cancelled"
]);

const bookingLocationSchema = new mongoose.Schema(
    {
        address: {
            type: String,
            required: true,
            trim: true,
            maxlength: 300
        },
        city: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100
        },
        state: {
            type: String,
            trim: true,
            maxlength: 100,
            default: ""
        },
        postalCode: {
            type: String,
            required: true,
            trim: true,
            maxlength: 20
        },
        latitude: {
            type: Number,
            min: -90,
            max: 90
        },
        longitude: {
            type: Number,
            min: -180,
            max: 180
        }
    },
    {
        _id: false
    }
);

const statusHistorySchema = new mongoose.Schema(
    {
        status: {
            type: String,
            enum: BOOKING_STATUSES,
            required: true
        },
        changedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        note: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: ""
        },
        changedAt: {
            type: Date,
            default: Date.now
        }
    },
    {
        _id: false
    }
);

const bookingSchema = new mongoose.Schema(
    {
        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        provider: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        service: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Service",
            required: true
        },
        scheduledAt: {
            type: Date,
            required: true
        },
        durationMinutes: {
            type: Number,
            required: true,
            min: 15,
            max: 1440
        },
        location: {
            type: bookingLocationSchema,
            required: true
        },
        customerNotes: {
            type: String,
            trim: true,
            maxlength: 2000,
            default: ""
        },
        status: {
            type: String,
            enum: BOOKING_STATUSES,
            default: "requested",
            required: true
        },
        statusHistory: {
            type: [statusHistorySchema],
            default: []
        }
    },
    {
        timestamps: true
    }
);

bookingSchema.index({ provider: 1, scheduledAt: 1, status: 1 });
bookingSchema.index({ customer: 1, createdAt: -1 });

const Booking = mongoose.model("Booking", bookingSchema);

module.exports = Booking;
module.exports.BOOKING_STATUSES = BOOKING_STATUSES;
