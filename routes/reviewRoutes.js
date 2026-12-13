
const express = require("express");
const Review = require("../models/Review");
const Booking = require("../models/Booking");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleAuthorizationMiddleware");
const { USER_ROLES } = require("../roles");
const {
    isValidObjectId,
    sendWriteError,
    validateAllowedFields
} = require("./routeHelpers");

const router = express.Router();

// Submit a review for a completed booking
router.post(
    "/",
    authMiddleware,
    authorizeRoles(USER_ROLES.CUSTOMER),
    async (req, res) => {
        const bodyError = validateAllowedFields(
            req.body,
            ["booking", "rating", "comment"],
            ["booking", "rating"]
        );

        if (bodyError) {
            return res.status(400).json({ message: bodyError });
        }

        const { booking, rating, comment } = req.body;

        if (!isValidObjectId(booking)) {
            return res.status(400).json({
                message: "Invalid booking ID"
            });
        }

        if (
            !Number.isInteger(rating) ||
            rating < 1 ||
            rating > 5
        ) {
            return res.status(400).json({
                message: "Rating must be a whole number between 1 and 5"
            });
        }

        let normalizedComment = "";

        if (comment !== undefined && comment !== null) {
            if (typeof comment !== "string") {
                return res.status(400).json({
                    message: "Comment must be text"
                });
            }

            normalizedComment = comment.trim();

            if (
                normalizedComment.length > 0 &&
                normalizedComment.length < 5
            ) {
                return res.status(400).json({
                    message: "Comment must contain at least 5 characters"
                });
            }

            if (normalizedComment.length > 2000) {
                return res.status(400).json({
                    message: "Comment cannot exceed 2000 characters"
                });
            }
        }

        try {
            const completedBooking = await Booking.findOne({
                _id: booking,
                customer: req.user.id,
                status: "work_completed"
            }).select("_id customer provider service");

            if (!completedBooking) {
                return res.status(404).json({
                    message: "Completed booking not found or you are not allowed to review it"
                });
            }

            const reviewData = {
                booking: completedBooking._id,
                customer: completedBooking.customer,
                provider: completedBooking.provider,
                service: completedBooking.service,
                rating
            };

            // Save comment only when the customer provides one
            if (normalizedComment) {
                reviewData.comment = normalizedComment;
            }

            const review = new Review(reviewData);

            await review.save();

            return res.status(201).json({
                message: "Review submitted successfully",
                review
            });
        } catch (error) {
            return sendWriteError(res, error, {
                duplicate: "You have already reviewed this booking",
                failure: "Unable to submit review"
            });
        }
    }
);

// Get public reviews for a provider
router.get(
    "/provider/:providerId",
    async (req, res) => {
        if (!isValidObjectId(req.params.providerId)) {
            return res.status(400).json({
                message: "Invalid provider ID"
            });
        }

        try {
            const reviews = await Review.find({
                provider: req.params.providerId,
                isVisible: true
            })
                .populate("customer", "name")
                .populate("service", "name category")
                .select("-__v")
                .sort({ createdAt: -1 });

            return res.status(200).json({ reviews });
        } catch {
            return res.status(500).json({
                message: "Unable to retrieve provider reviews"
            });
        }
    }
);

// Get reviews submitted by the logged-in customer
router.get(
    "/my-reviews",
    authMiddleware,
    authorizeRoles(USER_ROLES.CUSTOMER),
    async (req, res) => {
        try {
            const reviews = await Review.find({
                customer: req.user.id
            })
                .populate("provider", "name")
                .populate("service", "name category")
                .populate("booking", "scheduledAt status")
                .sort({ createdAt: -1 });

            return res.status(200).json({ reviews });
        } catch {
            return res.status(500).json({
                message: "Unable to retrieve your reviews"
            });
        }
    }
);

module.exports = router;
