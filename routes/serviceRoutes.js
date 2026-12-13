const express = require("express");
const Service = require("../models/Service");
const { SERVICE_CATEGORIES } = Service;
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
const SERVICE_FIELDS = [
    "name",
    "category",
    "description",
    "startingPrice",
    "durationMinutes"
];
const REQUIRED_SERVICE_FIELDS = [
    "name",
    "category",
    "description",
    "startingPrice"
];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const validateServiceId = (id, res) => {
    if (!isValidObjectId(id)) {
        res.status(400).json({
            message: "Invalid service ID"
        });
        return false;
    }

    return true;
};

router.get("/", async (req, res) => {
    const filter = { isActive: true };
    const { category, search } = req.query;

    if (category !== undefined) {
        if (
            typeof category !== "string" ||
            !SERVICE_CATEGORIES.includes(category)
        ) {
            return res.status(400).json({
                message: "Invalid service category"
            });
        }

        filter.category = category;
    }

    if (search !== undefined) {
        if (typeof search !== "string" || search.length > 100) {
            return res.status(400).json({
                message: "Search must be a string of at most 100 characters"
            });
        }

        const searchTerm = search.trim();
        if (searchTerm) {
            filter.name = {
                $regex: escapeRegex(searchTerm),
                $options: "i"
            };
        }
    }

    try {
        const services = await Service.find(filter).sort({ name: 1, _id: 1 });
        return res.status(200).json({ services });
    } catch {
        return res.status(500).json({
            message: "Unable to retrieve services"
        });
    }
}); 

router.get(
    "/admin",
    authMiddleware,
    authorizeRoles(USER_ROLES.ADMIN),
    async (req, res) => {
        try {
            const services = await Service.find().sort({
                createdAt: -1,
                _id: -1
            });

            return res.status(200).json({ services });
        } catch {
            return res.status(500).json({
                message: "Unable to retrieve services"
            });
        }
    }
);


router.get("/:id", async (req, res) => {
    if (!validateServiceId(req.params.id, res)) {
        return;
    }

    try {
        const service = await Service.findOne({
            _id: req.params.id,
            isActive: true
        });

        if (!service) {
            return res.status(404).json({
                message: "Service not found"
            });
        }

        return res.status(200).json({ service });
    } catch {
        return res.status(500).json({
            message: "Unable to retrieve service"
        });
    }
});

router.post(
    "/",
    authMiddleware,
    authorizeRoles(USER_ROLES.ADMIN),
    async (req, res) => {
        const bodyError = validateAllowedFields(
            req.body,
            SERVICE_FIELDS,
            REQUIRED_SERVICE_FIELDS
        );

        if (bodyError) {
            return res.status(400).json({ message: bodyError });
        }

        try {
            const service = await Service.create(pickFields(req.body, SERVICE_FIELDS));
            return res.status(201).json({
                message: "Service created successfully",
                service
            });
        } catch (error) {
            return sendWriteError(res, error, {
                duplicate: "A service with these details already exists",
                failure: "Unable to create service"
            });
        }
    }
);

router.put(
    "/:id",
    authMiddleware,
    authorizeRoles(USER_ROLES.ADMIN),
    async (req, res) => {
        if (!validateServiceId(req.params.id, res)) {
            return;
        }

        const bodyError = validateAllowedFields(
            req.body,
            SERVICE_FIELDS,
            REQUIRED_SERVICE_FIELDS
        );

        if (bodyError) {
            return res.status(400).json({ message: bodyError });
        }

        try {
            const service = await Service.findById(req.params.id);

            if (!service) {
                return res.status(404).json({
                    message: "Service not found"
                });
            }

            service.set(pickFields(req.body, SERVICE_FIELDS));
            await service.save();

            return res.status(200).json({
                message: "Service updated successfully",
                service
            });
        } catch (error) {
            return sendWriteError(res, error, {
                duplicate: "A service with these details already exists",
                failure: "Unable to update service"
            });
        }
    }
);

router.patch(
    "/:id/status",
    authMiddleware,
    authorizeRoles(USER_ROLES.ADMIN),
    async (req, res) => {
        if (!validateServiceId(req.params.id, res)) {
            return;
        }

        const bodyError = validateAllowedFields(req.body, ["isActive"], ["isActive"]);
        if (bodyError) {
            return res.status(400).json({ message: bodyError });
        }

        if (typeof req.body.isActive !== "boolean") {
            return res.status(400).json({
                message: "isActive must be a boolean"
            });
        }

        try {
            const service = await Service.findById(req.params.id);

            if (!service) {
                return res.status(404).json({
                    message: "Service not found"
                });
            }

            service.isActive = req.body.isActive;
            await service.save();

            return res.status(200).json({
                message: "Service status updated successfully",
                service
            });
        } catch (error) {
            return sendWriteError(res, error, {
                duplicate: "A service with these details already exists",
                failure: "Unable to update service status"
            });
        }
    }
);

module.exports = router;
