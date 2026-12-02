import constants from "../constants.js";

const errorHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    // Handle Mongoose CastError (invalid ObjectId)
    if (err.name === 'CastError') {
        return res.status(constants.VALIDATION_ERROR).json({
            title: "Validation Failed",
            message: `Invalid ID format for field '${err.path}'`,
            stackTrace: process.env.NODE_ENV === "production" ? null : err.stack,
        });
    }

    // Handle Mongoose Schema ValidationError
    if (err.name === 'ValidationError') {
        const message = Object.values(err.errors).map(val => val.message).join(', ');
        return res.status(constants.VALIDATION_ERROR).json({
            title: "Validation Failed",
            message: message || err.message,
            stackTrace: process.env.NODE_ENV === "production" ? null : err.stack,
        });
    }

    // Handle MongoDB duplicate key error (code 11000)
    if (err.code === 11000) {
        const fields = err.keyPattern || err.keyValue || {};
        const message = 'user_id' in fields && ('email' in fields || 'phone' in fields)
            ? "Contact with this email or phone already exists!"
            : `Duplicate value entered for ${Object.keys(fields)[0] || 'field'}`;
        return res.status(constants.VALIDATION_ERROR).json({
            title: "Validation Failed",
            message,
            stackTrace: process.env.NODE_ENV === "production" ? null : err.stack,
        });
    }

    const errorStatus = err.status ?? err.statusCode;
    const statusCode = res.statusCode >= 400
        ? res.statusCode
        : Number.isInteger(errorStatus) && errorStatus >= 400 && errorStatus <= 599
            ? errorStatus
            : constants.SERVER_ERROR;
    res.status(statusCode);

    switch (statusCode) {
        case constants.VALIDATION_ERROR:
            res.json({
                title: "Validation Failed",
                message: err.message,
                stackTrace: process.env.NODE_ENV === "production" ? null : err.stack,
            });
            break;
        case constants.NOT_FOUND:
            res.json({
                title: "Not Found",
                message: err.message,
                stackTrace: process.env.NODE_ENV === "production" ? null : err.stack,
            });
            break;
        case constants.UNAUTHORIZED:
            res.json({
                title: "Unauthorized",
                message: err.message,
                stackTrace: process.env.NODE_ENV === "production" ? null : err.stack,
            });
            break;
        case constants.FORBIDDEN:
            res.json({
                title: "Forbidden",
                message: err.message,
                stackTrace: process.env.NODE_ENV === "production" ? null : err.stack,
            });
            break;
        case constants.SERVER_ERROR:
        default:
            res.json({
                title: statusCode < 500 ? "Request Failed" : "Server Error",
                message: err.message || "An unexpected error occurred",
                stackTrace: process.env.NODE_ENV === "production" ? null : err.stack,
            });
            break;
    }
};

export default errorHandler;
