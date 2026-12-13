const express = require("express");
const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const ProviderProfile = require("../models/ProviderProfile");
const Service = require("../models/Service");
const User = require("../models/User");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleAuthorizationMiddleware");
const { USER_ROLES } = require("../roles");
const {
    isValidObjectId,
    sendWriteError,
    validateAllowedFields
} = require("./routeHelpers");
const {
    ACTIVE_BOOKING_STATUSES,
    PROVIDER_STATUS_TRANSITIONS,
    buildActiveBookingOverlapFilter,
    normalizeBookingLocation,
    parseFutureScheduledAt
} = require("./bookingRules");

const router = express.Router();
const BOOKING_STATUSES = Booking.BOOKING_STATUSES;

class RouteError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const validateBookingId = (id, res) => {
    if (!isValidObjectId(id)) {
        res.status(400).json({
            message: "Invalid booking ID"
        });
        return false;
    }

    return true;
};

const addStatusFilter = (status, filter, res) => {
    if (status === undefined) {
        return true;
    }

    if (typeof status !== "string" || !BOOKING_STATUSES.includes(status)) {
        res.status(400).json({
            message: "Invalid booking status"
        });
        return false;
    }

    filter.status = status;
    return true;
};

const requireApprovedProvider = async (req, res, next) => {
    try {
        const providerProfile = await ProviderProfile.findOne({
            user: req.user.id,
            applicationStatus: "approved"
        }).select("_id");

        if (!providerProfile) {
            return res.status(403).json({
                message: "An approved provider profile is required"
            });
        }

        req.providerProfileId = providerProfile._id;
        return next();
    } catch {
        return res.status(500).json({
            message: "Unable to verify provider approval"
        });
    }
};

router.post(
    "/",
    authMiddleware,
    authorizeRoles(USER_ROLES.CUSTOMER),
    async (req, res) => {
        const bodyError = validateAllowedFields(
            req.body,
            ["service", "provider", "scheduledAt", "location", "customerNotes"],
            ["service", "provider", "scheduledAt", "location"]
        );

        if (bodyError) {
            return res.status(400).json({ message: bodyError });
        }

        if (
            !isValidObjectId(req.body.service) ||
            !isValidObjectId(req.body.provider)
        ) {
            return res.status(400).json({
                message: "Invalid service or provider ID"
            });
        }

        if (req.body.provider.toLowerCase() === req.user.id.toLowerCase()) {
            return res.status(400).json({
                message: "Customers cannot book their own provider account"
            });
        }

        const scheduledAt = parseFutureScheduledAt(req.body.scheduledAt);
        if (!scheduledAt) {
            return res.status(400).json({
                message: "scheduledAt must be a future ISO date-time with a timezone"
            });
        }

        const locationResult = normalizeBookingLocation(req.body.location);
        if (locationResult.error) {
            return res.status(400).json({
                message: locationResult.error
            });
        }

        let customerNotes = "";
        if (req.body.customerNotes !== undefined) {
            if (
                typeof req.body.customerNotes !== "string" ||
                req.body.customerNotes.length > 2000
            ) {
                return res.status(400).json({
                    message: "customerNotes must be a string of at most 2000 characters"
                });
            }

            customerNotes = req.body.customerNotes.trim();
        }

        try {
            const service = await Service.findOne({
                _id: req.body.service,
                isActive: true
            }).select("_id durationMinutes");

            if (!service) {
                return res.status(404).json({
                    message: "Active service not found"
                });
            }

            const provider = await User.findOne({
                _id: req.body.provider,
                role: USER_ROLES.PROVIDER
            }).select("_id");

            if (!provider) {
                return res.status(404).json({
                    message: "Approved provider not found"
                });
            }

            const providerProfile = await ProviderProfile.findOne({
                user: provider._id,
                applicationStatus: "approved"
            }).select("_id");

            if (!providerProfile) {
                return res.status(409).json({
                    message: "Provider is not approved to accept bookings"
                });
            }

            const booking = new Booking({
                customer: req.user.id,
                provider: provider._id,
                service: service._id,
                scheduledAt,
                durationMinutes: service.durationMinutes,
                location: locationResult.value,
                customerNotes,
                status: "requested",
                statusHistory: [
                    {
                        status: "requested",
                        changedBy: req.user.id,
                        changedAt: new Date()
                    }
                ]
            });

            await booking.save();

            return res.status(201).json({
                message: "Booking requested successfully",
                booking
            });
        } catch (error) {
            return sendWriteError(res, error, {
                duplicate: "A duplicate booking could not be created",
                failure: "Unable to create booking"
            });
        }
    }
);

router.get(
    "/my-bookings",
    authMiddleware,
    authorizeRoles(USER_ROLES.CUSTOMER),
    async (req, res) => {
        const filter = { customer: req.user.id };
        if (!addStatusFilter(req.query.status, filter, res)) {
            return;
        }

        try {
            const bookings = await Booking.find(filter)
                .populate("service", "name category startingPrice durationMinutes")
                .populate("provider", "name")
                .sort({ createdAt: -1 });

            return res.status(200).json({ bookings });
        } catch {
            return res.status(500).json({
                message: "Unable to retrieve customer bookings"
            });
        }
    }
);

router.get(
    "/provider-bookings",
    authMiddleware,
    authorizeRoles(USER_ROLES.PROVIDER),
    requireApprovedProvider,
    async (req, res) => {
        const filter = { provider: req.user.id };
        if (!addStatusFilter(req.query.status, filter, res)) {
            return;
        }

        try {
            const bookings = await Booking.find(filter)
                .populate("customer", "name")
                .populate("service", "name category startingPrice durationMinutes")
                .sort({ createdAt: -1 });

            return res.status(200).json({ bookings });
        } catch {
            return res.status(500).json({
                message: "Unable to retrieve provider bookings"
            });
        }
    }
);

router.patch(
    "/:id/decision",
    authMiddleware,
    authorizeRoles(USER_ROLES.PROVIDER),
    requireApprovedProvider,
    async (req, res) => {
        if (!validateBookingId(req.params.id, res)) {
            return;
        }

        const bodyError = validateAllowedFields(
            req.body,
            ["decision", "rejectionReason"],
            ["decision"]
        );

        if (bodyError) {
            return res.status(400).json({ message: bodyError });
        }

        const { decision, rejectionReason } = req.body;
        if (decision !== "accept" && decision !== "reject") {
            return res.status(400).json({
                message: "decision must be either accept or reject"
            });
        }

        if (decision === "accept" && rejectionReason !== undefined) {
            return res.status(400).json({
                message: "rejectionReason is only allowed when rejecting"
            });
        }

        let normalizedRejectionReason = "";
        if (decision === "reject") {
            if (
                typeof rejectionReason !== "string" ||
                !rejectionReason.trim() ||
                rejectionReason.trim().length > 1000
            ) {
                return res.status(400).json({
                    message: "A rejection reason of at most 1000 characters is required"
                });
            }

            normalizedRejectionReason = rejectionReason.trim();
        }

        let session;
        let updatedBooking;

        try {
            session = await mongoose.startSession();
            await session.withTransaction(async () => {
                const booking = await Booking.findById(req.params.id).session(session);

                if (!booking) {
                    throw new RouteError(404, "Booking not found");
                }

                if (booking.provider.toString() !== req.user.id) {
                    throw new RouteError(
                        403,
                        "You are not assigned to this booking"
                    );
                }

                if (booking.status !== "requested") {
                    throw new RouteError(
                        409,
                        "Only requested bookings can be decided"
                    );
                }

                const providerProfile = await ProviderProfile.findOne({
                    user: req.user.id,
                    applicationStatus: "approved"
                }).select("_id").session(session);

                if (!providerProfile) {
                    throw new RouteError(
                        403,
                        "An approved provider profile is required"
                    );
                }

                if (decision === "accept") {
                    // This same-document write serializes acceptances per provider.
                    const lockResult = await ProviderProfile.updateOne(
                        {
                            _id: providerProfile._id,
                            applicationStatus: "approved"
                        },
                        {
                            $inc: { __v: 1 }
                        },
                        {
                            session,
                            timestamps: false
                        }
                    );

                    if (lockResult.modifiedCount !== 1) {
                        throw new RouteError(
                            409,
                            "Provider approval changed; retry the decision"
                        );
                    }

                    const requestedEnd = new Date(
                        booking.scheduledAt.getTime() +
                            booking.durationMinutes * 60_000
                    );
                    const conflictingBooking = await Booking.findOne(
                        buildActiveBookingOverlapFilter(
                            booking.provider,
                            booking._id,
                            booking.scheduledAt,
                            requestedEnd
                        )
                    )
                        .select("_id")
                        .session(session);

                    if (conflictingBooking) {
                        throw new RouteError(
                            409,
                            "Provider already has an overlapping accepted booking"
                        );
                    }
                }

                const nextStatus = decision === "accept" ? "accepted" : "rejected";
                updatedBooking = await Booking.findOneAndUpdate(
                    {
                        _id: booking._id,
                        provider: req.user.id,
                        status: "requested"
                    },
                    {
                        $set: { status: nextStatus },
                        $push: {
                            statusHistory: {
                                status: nextStatus,
                                changedBy: req.user.id,
                                changedAt: new Date(),
                                note: normalizedRejectionReason
                            }
                        }
                    },
                    {
                        new: true,
                        runValidators: true,
                        session
                    }
                );

                if (!updatedBooking) {
                    throw new RouteError(
                        409,
                        "Booking has already been decided"
                    );
                }
            });
        } catch (error) {
            if (error instanceof RouteError) {
                return res.status(error.status).json({
                    message: error.message
                });
            }

            return res.status(500).json({
                message: "Unable to process booking decision"
            });
        } finally {
            if (session) {
                try {
                    await session.endSession();
                } catch {
                    console.error("Failed to close booking decision session");
                }
            }
        }

        return res.status(200).json({
            message: `Booking ${updatedBooking.status}`,
            booking: updatedBooking
        });
    }
);

router.patch(
    "/:id/status",
    authMiddleware,
    authorizeRoles(USER_ROLES.PROVIDER),
    requireApprovedProvider,
    async (req, res) => {
        if (!validateBookingId(req.params.id, res)) {
            return;
        }

        const bodyError = validateAllowedFields(
            req.body,
            ["status"],
            ["status"]
        );

        if (bodyError) {
            return res.status(400).json({ message: bodyError });
        }

        if (!BOOKING_STATUSES.includes(req.body.status)) {
            return res.status(400).json({
                message: "Invalid booking status"
            });
        }

        try {
            const booking = await Booking.findById(req.params.id).select(
                "_id provider status"
            );

            if (!booking) {
                return res.status(404).json({
                    message: "Booking not found"
                });
            }

            if (booking.provider.toString() !== req.user.id) {
                return res.status(403).json({
                    message: "You are not assigned to this booking"
                });
            }

            const nextStatus = PROVIDER_STATUS_TRANSITIONS[booking.status];
            if (req.body.status !== nextStatus) {
                return res.status(409).json({
                    message: "Invalid booking status transition"
                });
            }

            const updatedBooking = await Booking.findOneAndUpdate(
                {
                    _id: booking._id,
                    provider: req.user.id,
                    status: booking.status
                },
                {
                    $set: { status: nextStatus },
                    $push: {
                        statusHistory: {
                            status: nextStatus,
                            changedBy: req.user.id,
                            changedAt: new Date()
                        }
                    }
                },
                {
                    new: true,
                    runValidators: true
                }
            );

            if (!updatedBooking) {
                return res.status(409).json({
                    message: "Booking status changed; retry the update"
                });
            }

            return res.status(200).json({
                message: `Booking ${updatedBooking.status}`,
                booking: updatedBooking
            });
        } catch {
            return res.status(500).json({
                message: "Unable to update booking status"
            });
        }
    }
);

router.patch(
    "/:id/cancel",
    authMiddleware,
    authorizeRoles(USER_ROLES.CUSTOMER),
    async (req, res) => {
        if (!validateBookingId(req.params.id, res)) {
            return;
        }

        if (req.body !== undefined) {
            const bodyError = validateAllowedFields(req.body, []);
            if (bodyError) {
                return res.status(400).json({ message: bodyError });
            }
        }

        try {
            const booking = await Booking.findById(req.params.id).select(
                "_id customer status"
            );

            if (!booking) {
                return res.status(404).json({
                    message: "Booking not found"
                });
            }

            if (booking.customer.toString() !== req.user.id) {
                return res.status(403).json({
                    message: "You do not own this booking"
                });
            }

            if (!["requested", "accepted"].includes(booking.status)) {
                return res.status(409).json({
                    message: "This booking can no longer be cancelled"
                });
            }

            const updatedBooking = await Booking.findOneAndUpdate(
                {
                    _id: booking._id,
                    customer: req.user.id,
                    status: { $in: ["requested", "accepted"] }
                },
                {
                    $set: { status: "cancelled" },
                    $push: {
                        statusHistory: {
                            status: "cancelled",
                            changedBy: req.user.id,
                            changedAt: new Date()
                        }
                    }
                },
                {
                    new: true,
                    runValidators: true
                }
            );

            if (!updatedBooking) {
                return res.status(409).json({
                    message: "Booking status changed; it can no longer be cancelled"
                });
            }

            return res.status(200).json({
                message: "Booking cancelled successfully",
                booking: updatedBooking
            });
        } catch {
            return res.status(500).json({
                message: "Unable to cancel booking"
            });
        }
    }
);

router.get(
    "/admin",
    authMiddleware,
    authorizeRoles(USER_ROLES.ADMIN),
    async (req, res) => {
        const filter = {};
        if (!addStatusFilter(req.query.status, filter, res)) {
            return;
        }

        try {
            const bookings = await Booking.find(filter)
                .select(
                    "_id service customer provider status scheduledAt location customerNotes createdAt"
                )
                .populate("customer", "name email")
                .populate("provider", "name email")
                .populate("service", "name category")
                .sort({ createdAt: -1 });

            return res.status(200).json({ bookings });
        } catch {
            return res.status(500).json({
                message: "Unable to retrieve bookings"
            });
        }
    }
);

module.exports = router;
