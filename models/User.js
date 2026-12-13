
const mongoose = require("mongoose");
const { USER_ROLES, USER_ROLE_VALUES } = require("../roles");

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        password: {
            type: String,
            required: true
        },

        role: {
            type: String,
            enum: USER_ROLE_VALUES,
            default: USER_ROLES.CUSTOMER,
            required: true
        }
    },
    {
        timestamps: true
    }
);

const User = mongoose.model("User", userSchema);

module.exports = User;
