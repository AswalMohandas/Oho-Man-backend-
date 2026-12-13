const Booking = require("../models/Booking");
const { validateAllowedFields } = require("./routeHelpers");

const ACTIVE_BOOKING_STATUSES = Object.freeze([
    "accepted",
    "on_the_way",
    "work_started"
]);

const PROVIDER_STATUS_TRANSITIONS = Object.freeze({
    accepted: "on_the_way",
    on_the_way: "work_started",
    work_started: "work_completed"
});

const LOCATION_FIELDS = [
    "address",
    "city",
    "state",
    "postalCode",
    "latitude",
    "longitude"
];

const ISO_DATE_TIME_WITH_TIMEZONE =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

const parseFutureScheduledAt = (value, now = Date.now()) => {
    if (typeof value !== "string" || !ISO_DATE_TIME_WITH_TIMEZONE.test(value)) {
        return null;
    }

    const datePart = value.slice(0, 10);
    const calendarTimestamp = Date.parse(`${datePart}T00:00:00.000Z`);
    if (
        !Number.isFinite(calendarTimestamp) ||
        new Date(calendarTimestamp).toISOString().slice(0, 10) !== datePart
    ) {
        return null;
    }

    const timestamp = Date.parse(value);
    if (!Number.isFinite(timestamp) || timestamp <= now) {
        return null;
    }

    return new Date(timestamp);
};

const normalizeBookingLocation = (location) => {
    const bodyError = validateAllowedFields(
        location,
        LOCATION_FIELDS,
        ["address", "city", "postalCode"]
    );

    if (bodyError) {
        return { error: bodyError };
    }

    const stringFields = ["address", "city", "postalCode"];
    for (const field of stringFields) {
        if (typeof location[field] !== "string" || !location[field].trim()) {
            return { error: `${field} must be a non-empty string` };
        }
    }

    if (
        location.address.trim().length > 300 ||
        location.city.trim().length > 100 ||
        location.postalCode.trim().length > 20
    ) {
        return { error: "One or more location fields exceed the allowed length" };
    }

    let state = "";
    if (location.state !== undefined) {
        if (typeof location.state !== "string" || location.state.length > 100) {
            return { error: "state must be a string of at most 100 characters" };
        }
        state = location.state.trim();
    }

    const hasLatitude = Object.prototype.hasOwnProperty.call(location, "latitude");
    const hasLongitude = Object.prototype.hasOwnProperty.call(location, "longitude");

    if (hasLatitude !== hasLongitude) {
        return { error: "latitude and longitude must be provided together" };
    }

    if (
        hasLatitude &&
        (
            typeof location.latitude !== "number" ||
            !Number.isFinite(location.latitude) ||
            location.latitude < -90 ||
            location.latitude > 90 ||
            typeof location.longitude !== "number" ||
            !Number.isFinite(location.longitude) ||
            location.longitude < -180 ||
            location.longitude > 180
        )
    ) {
        return { error: "Coordinates are invalid" };
    }

    const normalizedLocation = {
        address: location.address.trim(),
        city: location.city.trim(),
        state,
        postalCode: location.postalCode.trim()
    };

    if (hasLatitude) {
        normalizedLocation.latitude = location.latitude;
        normalizedLocation.longitude = location.longitude;
    }

    return { value: normalizedLocation };
};

const hasTimeRangeOverlap = (
    firstStart,
    firstDurationMinutes,
    secondStart,
    secondDurationMinutes
) => {
    const firstStartTime = new Date(firstStart).getTime();
    const secondStartTime = new Date(secondStart).getTime();
    const firstEndTime = firstStartTime + firstDurationMinutes * 60_000;
    const secondEndTime = secondStartTime + secondDurationMinutes * 60_000;

    return firstStartTime < secondEndTime && firstEndTime > secondStartTime;
};

const buildActiveBookingOverlapFilter = (
    providerId,
    bookingId,
    requestedStart,
    requestedEnd
) => ({
    provider: providerId,
    _id: { $ne: bookingId },
    status: { $in: ACTIVE_BOOKING_STATUSES },
    $expr: {
        $and: [
            { $lt: ["$scheduledAt", requestedEnd] },
            {
                $gt: [
                    {
                        $add: [
                            "$scheduledAt",
                            {
                                $multiply: ["$durationMinutes", 60_000]
                            }
                        ]
                    },
                    requestedStart
                ]
            }
        ]
    }
});

module.exports = {
    ACTIVE_BOOKING_STATUSES,
    PROVIDER_STATUS_TRANSITIONS,
    buildActiveBookingOverlapFilter,
    hasTimeRangeOverlap,
    normalizeBookingLocation,
    parseFutureScheduledAt
};
