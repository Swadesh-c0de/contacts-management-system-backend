import asyncHandler from 'express-async-handler';
import jwt from 'jsonwebtoken';
import User from '../models/userModel.js';

const validateToken = asyncHandler(async (req, res, next) => {
    let token;
    let authHeader = req.headers.Authorization || req.headers.authorization;
    // console.log(authHeader);
    if (authHeader && authHeader.startsWith("Bearer")) {
        token = authHeader.split(" ")[1];
    } else if (req.cookies && req.cookies.accessToken) {
        token = req.cookies.accessToken;
    }

    if (!token) {
        res.status(401);
        throw new Error("User is not authorized or token is missing");
    }

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
    } catch (err) {
        res.status(401);
        throw new Error("User is not authorized");
    }

    const user = User.base.isObjectIdOrHexString(decoded?.user?.id)
        ? await User.findById(decoded.user.id).select('sessionVersion')
        : null;
    if (!user || (user.sessionVersion ?? 0) !== (decoded.sessionVersion ?? 0)) {
        res.status(401);
        throw new Error("User is not authorized");
    }

    req.user = decoded.user;
    next();
})

export default validateToken;
