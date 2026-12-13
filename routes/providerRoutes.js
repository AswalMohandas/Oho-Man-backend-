const express = require("express");
const mongoose = require("mongoose");
const ProviderProfile = require("../models/ProviderProfile");
const User = require("../models/User");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleAuthorizationMiddleware");
const { USER_ROLES } = require("../roles");
const {
    isValidObjectId,
    pickFields,
    sendWriteError,
    validateAllowedFields
} = require("./routeHelpers");

const router = express.Router();
const APPLICATION_STATUSES = ProviderProfile.APPLICATION_STATUSES;
const APPLICATION_FIELDS = [
    "skills",
    "experienceYears",
    "bio",
    "serviceAreas"
];

class RouteError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const validateApplicationId = (id, res) => {
    if (!isValidObjectId(id)) {
        res.status(400).json({
            message: "Invalid application ID"
        });
        return false;
    }

    return true;
};

router.post(
    "/apply",
    authMiddleware,
    authorizeRoles(USER_ROLES.CUSTOMER),
    async (req, res) => {
        const bodyError = validateAllowedFields(
            req.body,
            APPLICATION_FIELDS,
            ["skills", "bio"]
        );

        if (bodyError) {
            return res.status(400).json({ message: bodyError });
        }

        try {
            const existingApplication = await ProviderProfile.findOne({
                user: req.user.id
            });

            if (existingApplication) {
                return res.status(409).json({
                    message: "A provider application already exists for this account"
                });
            }

            const application = await ProviderProfile.create({
                ...pickFields(req.body, APPLICATION_FIELDS),
                user: req.user.id,
                applicationStatus: "pending"
            });

            return res.status(201).json({
                message: "Provider application submitted successfully",
                application
            });
        } catch (error) {
            return sendWriteError(res, error, {
                duplicate: "A provider application already exists for this account",
                failure: "Unable to submit provider application"
            });
        }
    }
);

router.get("/my-application", authMiddleware, async (req, res) => {
    try {
        const application = await ProviderProfile.findOne({
            user: req.user.id
        });

        if (!application) {
            return res.status(404).json({
                message: "Provider application not found"
            });
        }

        return res.status(200).json({ application });
    } catch {
        return res.status(500).json({
            message: "Unable to retrieve provider application"
        });
    }
});

router.get(
    "/approved",
    authMiddleware,
    authorizeRoles(USER_ROLES.CUSTOMER),
    async (req, res) => {
        try {
            const profiles = await ProviderProfile.find({
                applicationStatus: "approved"
            })
                .select("_id user skills experienceYears bio serviceAreas")
                .populate({
                    path: "user",
                    select: "name"
                })
                .sort({ createdAt: -1, _id: 1 });

            const providers = profiles
                .filter((profile) => profile.user)
                .map((profile) => ({
                    profileId: profile._id,
                    userId: profile.user._id,
                    name: profile.user.name,
                    skills: profile.skills,
                    experienceYears: profile.experienceYears,
                    bio: profile.bio,
                    serviceAreas: profile.serviceAreas
                }));

            return res.status(200).json({ providers });
        } catch {
            return res.status(500).json({
                message: "Unable to retrieve approved providers"
            });
        }
    }
);

router.get(
    "/applications",
    authMiddleware,
    authorizeRoles(USER_ROLES.ADMIN),
    async (req, res) => {
        const { status } = req.query;
        const filter = {};

        if (status !== undefined) {
            if (
                typeof status !== "string" ||
                !APPLICATION_STATUSES.includes(status)
            ) {
                return res.status(400).json({
                    message: "Invalid application status"
                });
            }

            filter.applicationStatus = status;
        }

        try {
            const applications = await ProviderProfile.find(filter)
                .populate("user", "name email role")
                .populate("reviewedBy", "name email")
                .sort({ createdAt: -1 });

            return res.status(200).json({ applications });
        } catch {
            return res.status(500).json({
                message: "Unable to retrieve provider applications"
            });
        }
    }
);

router.get(
    "/applications/:id",
    authMiddleware,
    authorizeRoles(USER_ROLES.ADMIN),
    async (req, res) => {
        if (!validateApplicationId(req.params.id, res)) {
            return;
        }

        try {
            const application = await ProviderProfile.findById(req.params.id)
                .populate("user", "name email role")
                .populate("reviewedBy", "name email");

            if (!application) {
                return res.status(404).json({
                    message: "Provider application not found"
                });
            }

            return res.status(200).json({ application });
        } catch {
            return res.status(500).json({
                message: "Unable to retrieve provider application"
            });
        }
    }
);

router.patch(
    "/applications/:id/decision",
    authMiddleware,
    authorizeRoles(USER_ROLES.ADMIN),
    async (req, res) => {
        if (!validateApplicationId(req.params.id, res)) {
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

        if (decision !== "approve" && decision !== "reject") {
            return res.status(400).json({
                message: "decision must be either approve or reject"
            });
        }

        if (decision === "approve" && rejectionReason !== undefined) {
            return res.status(400).json({
                message: "rejectionReason is only allowed when rejecting"
            });
        }

        let normalizedRejectionReason = "";
        if (decision === "reject") {
            if (typeof rejectionReason !== "string" || !rejectionReason.trim()) {
                return res.status(400).json({
                    message: "A rejection reason is required"
                });
            }

            normalizedRejectionReason = rejectionReason.trim();
            if (normalizedRejectionReason.length > 1000) {
                return res.status(400).json({
                    message: "Rejection reason must be at most 1000 characters"
                });
            }
        }

        let session;
        let updatedApplication;

        try {
            session = await mongoose.startSession();
            await session.withTransaction(async () => {
                const pendingApplication = await ProviderProfile.findById(
                    req.params.id
                ).session(session);

                if (!pendingApplication) {
                    throw new RouteError(404, "Provider application not found");
                }

                if (pendingApplication.applicationStatus !== "pending") {
                    throw new RouteError(
                        409,
                        "Provider application has already been decided"
                    );
                }

                if (pendingApplication.user.toString() === req.user.id) {
                    throw new RouteError(
                        403,
                        "You cannot decide your own provider application"
                    );
                }

                const applicationStatus =
                    decision === "approve" ? "approved" : "rejected";

                updatedApplication = await ProviderProfile.findOneAndUpdate(
                    {
                        _id: req.params.id,
                        applicationStatus: "pending"
                    },
                    {
                        $set: {
                            applicationStatus,
                            reviewedBy: req.user.id,
                            reviewedAt: new Date(),
                            rejectionReason: normalizedRejectionReason
                        }
                    },
                    {
                        new: true,
                        runValidators: true,
                        session
                    }
                );

                if (!updatedApplication) {
                    throw new RouteError(
                        409,
                        "Provider application has already been decided"
                    );
                }

                if (decision === "approve") {
                    const applicant = await User.findOneAndUpdate(
                        {
                            _id: updatedApplication.user,
                            $or: [
                                { role: USER_ROLES.CUSTOMER },
                                { role: { $exists: false } },
                                { role: null }
                            ]
                        },
                        {
                            $set: { role: USER_ROLES.PROVIDER }
                        },
                        {
                            new: true,
                            runValidators: true,
                            session
                        }
                    );

                    if (!applicant) {
                        const accountExists = await User.exists({
                            _id: updatedApplication.user
                        }).session(session);

                        if (!accountExists) {
                            throw new RouteError(
                                409,
                                "Applicant account no longer exists"
                            );
                        }

                        throw new RouteError(
                            409,
                            "Applicant account is not eligible for provider approval"
                        );
                    }
                }
            });
        } catch (error) {
            if (error instanceof RouteError) {
                return res.status(error.status).json({
                    message: error.message
                });
            }

            return res.status(500).json({
                message: "Unable to process provider application decision"
            });
        } finally {
            if (session) {
                try {
                    await session.endSession();
                } catch {
                    console.error("Failed to close provider decision session");
                }
            }
        }

        return res.status(200).json({
            message: `Provider application ${updatedApplication.applicationStatus}`,
            application: updatedApplication
        });
    }
);

module.exports = router;
