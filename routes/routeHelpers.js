const mongoose = require("mongoose");

const validateAllowedFields = (body, allowedFields, requiredFields = []) => {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return "Request body must be a JSON object";
    }

    const unsupportedFields = Object.keys(body).filter(
        (field) => !allowedFields.includes(field)
    );

    if (unsupportedFields.length > 0) {
        return `Unsupported fields: ${unsupportedFields.join(", ")}`;
    }

    const missingFields = requiredFields.filter(
        (field) => !Object.prototype.hasOwnProperty.call(body, field)
    );

    if (missingFields.length > 0) {
        return `Required fields are missing: ${missingFields.join(", ")}`;
    }

    return null;
};

const pickFields = (body, fields) => {
    return Object.fromEntries(
        fields
            .filter((field) => Object.prototype.hasOwnProperty.call(body, field))
            .map((field) => [field, body[field]])
    );
};

const isValidObjectId = (value) => {
    return typeof value === "string" && mongoose.isValidObjectId(value);
};

const formatValidationErrors = (error) => {
    return Object.fromEntries(
        Object.entries(error.errors).map(([field, validationError]) => [
            field,
            validationError.message
        ])
    );
};

const sendWriteError = (res, error, messages) => {
    if (error?.name === "ValidationError") {
        return res.status(400).json({
            message: "Validation failed",
            errors: formatValidationErrors(error)
        });
    }

    if (error?.code === 11000) {
        return res.status(409).json({
            message: messages.duplicate
        });
    }

    return res.status(500).json({
        message: messages.failure
    });
};

module.exports = {
    isValidObjectId,
    pickFields,
    sendWriteError,
    validateAllowedFields
};
