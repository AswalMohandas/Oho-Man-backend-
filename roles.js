const USER_ROLES = Object.freeze({
    CUSTOMER: "customer",
    PROVIDER: "provider",
    ADMIN: "admin"
});

const USER_ROLE_VALUES = Object.values(USER_ROLES);

module.exports = { USER_ROLES, USER_ROLE_VALUES };
