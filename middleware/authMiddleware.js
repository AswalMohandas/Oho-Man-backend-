
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const { USER_ROLES, USER_ROLE_VALUES } = require("../roles");

const authMiddleware = async (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
            message: "Access denied. No token provided."
        });
    }

    let decoded;
    try {
        const token = authHeader.split(" ")[1];
        decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
        return res.status(401).json({
            message: "Invalid or expired token"
        });
    }

    if (
        !decoded ||
        typeof decoded !== "object" ||
        typeof decoded.userId !== "string" ||
        !mongoose.isValidObjectId(decoded.userId)
    ) {
        return res.status(401).json({
            message: "Invalid or expired token"
        });
    }

    let user;
    try {
        user = await User.findById(decoded.userId).select("_id role");
    } catch {
        return res.status(500).json({
            message: "Authentication check failed"
        });
    }

    if (!user) {
        return res.status(401).json({
            message: "User no longer exists"
        });
    }

    const role = user.role ?? USER_ROLES.CUSTOMER;

    if (!USER_ROLE_VALUES.includes(role)) {
        return res.status(403).json({
            message: "Account role is invalid"
        });
    }

    req.userId = user._id.toString();
    req.user = {
        id: req.userId,
        role
    };

    return next();
};

module.exports = authMiddleware;
