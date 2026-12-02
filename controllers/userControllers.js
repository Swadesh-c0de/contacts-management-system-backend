import asyncHandler from 'express-async-handler';
import User from '../models/userModel.js';
import Contact from '../models/contactModel.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { validateEmail, validatePassword } from '../utils/validation.js';

const refreshLifetime = 7 * 24 * 60 * 60;

const signAccessToken = (user) => jwt.sign(
    {
        user: { username: user.username, email: user.email, id: user.id },
        sessionVersion: user.sessionVersion,
    },
    process.env.ACCESS_TOKEN_SECRET,
    { expiresIn: '15m' }
);

const signRefreshToken = (userId, expiresAt) => jwt.sign(
    { user: { id: userId }, exp: expiresAt },
    process.env.REFRESH_TOKEN_SECRET,
    { jwtid: randomUUID() }
);

const sessionCookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
});

const sendSession = (res, accessToken, refreshToken, expiresAt) => {
    const options = sessionCookieOptions();
    res.cookie('accessToken', accessToken, { ...options, maxAge: 15 * 60 * 1000 });
    res.cookie('refreshToken', refreshToken, { ...options, expires: new Date(expiresAt * 1000) });
    res.status(200).json({ accessToken });
};

const clearSession = (res) => {
    const options = sessionCookieOptions();
    res.clearCookie('accessToken', options);
    res.clearCookie('refreshToken', options);
};

//@desc Register the user
//@route POST /api/users/register
//@access public
const registerUser = asyncHandler(async (req, res) => {
    const { username, email, password } = req.body ?? {};
    if (!username || !email || !password) {
        res.status(400);
        throw new Error("All fields are mandatory!");
    }

    if ([username, email, password].some((field) => typeof field !== 'string')) {
        res.status(400);
        throw new Error("Username, email and password must be strings!");
    }

    const normalizedEmail = email.toLowerCase();
    if (!validateEmail(normalizedEmail)) {
        res.status(400);
        throw new Error("Invalid email address format!");
    }

    const errors = validatePassword(password);

    if (errors.length > 0) {
        res.status(400);
        throw new Error(`Password must contain ${errors.join(", ")}`);
    }

    const userAvailable = await User.findOne({ email: normalizedEmail });
    if (userAvailable) {
        res.status(400);
        throw new Error("User already registered!");
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
        username,
        email: normalizedEmail,
        password: hashedPassword,
    });

    if (user) {
        res.status(201).json({ _id: user.id, email: user.email });
    } else {
        res.status(400);
        throw new Error("User data is not valid");
    }
})

//@desc Login the user
//@route POST /api/users/login
//@access public
const loginUser = asyncHandler(async (req, res) => {
    const { email, password } = req.body ?? {};
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
        res.status(400);
        throw new Error("All fields are mandatory!");
    }
    const user = await User.findOne({ email: email.toLowerCase() });

    if (!user || !(await bcrypt.compare(password, user.password))) {
        res.status(401);
        throw new Error("email or password is not valid");
    }

    const expiresAt = Math.floor(Date.now() / 1000) + refreshLifetime;
    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user.id, expiresAt);
    const result = await User.updateOne(
        { _id: user.id, password: user.password },
        { $set: { refreshToken } }
    );
    if (!result.matchedCount) {
        res.status(401);
        throw new Error("email or password is not valid");
    }
    sendSession(res, accessToken, refreshToken, expiresAt);
})

//@desc Current user info
//@route GET /api/users/profile
//@access private
const currentUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id);
    if (!user) {
        res.status(404);
        throw new Error("User not found");
    }
    res.json({
        id: user.id,
        username: user.username,
        email: user.email
    });
})

//desc Current user profile update
//@route PUT /api/users/profile
//@access private
const updateProfile = asyncHandler(async (req, res) => {
    let { username, email } = req.body;

    if (!username && !email) {
        res.status(400);
        throw new Error("Please provide at least one field to update!");
    }

    const user = await User.findById(req.user.id);
    if (!user) {
        res.status(404);
        throw new Error("User not found");
    }

    if (username) {
        user.username = username;
    }

    if (email) {
        email = email.toLowerCase();
        if (!validateEmail(email)) {
            res.status(400);
            throw new Error("Invalid email address format!");
        }

        const emailInUse = await User.findOne({ email, _id: { $ne: req.user.id } });
        if (emailInUse) {
            res.status(400);
            throw new Error("Email address already taken!");
        }
        user.email = email;
    }

    const updatedUser = await user.save();

    res.status(200).json({
        _id: updatedUser.id,
        username: updatedUser.username,
        email: updatedUser.email,
    });
});

//@desc Change user password
//@route PUT /api/users/change-password
//@access private
const changePassword = asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {};

    if (!currentPassword || !newPassword || typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
        res.status(400);
        throw new Error("All fields are mandatory!");
    }

    const user = await User.findById(req.user.id);
    if (!user) {
        res.status(404);
        throw new Error("User not found");
    }

    const isPasswordCorrect = await bcrypt.compare(currentPassword, user.password);
    if (!isPasswordCorrect) {
        res.status(401);
        throw new Error("Current password is incorrect");
    }

    const errors = validatePassword(newPassword);

    if (errors.length > 0) {
        res.status(400);
        throw new Error(`Password must contain ${errors.join(", ")}`);
    }

    // Hash new password
    const hashedNewPassword = await bcrypt.hash(newPassword, 10);
    const result = await User.updateOne(
        { _id: user.id, password: user.password },
        {
            $set: { password: hashedNewPassword, refreshToken: null },
            $inc: { sessionVersion: 1 },
        }
    );
    if (!result.matchedCount) {
        res.status(401);
        throw new Error("Current password is incorrect");
    }

    clearSession(res);
    res.status(200).json({ message: "Password changed successfully" });
});

//@desc Refresh access token
//@route POST /api/users/refresh
//@access public
const refreshAccessToken = asyncHandler(async (req, res) => {
    const refreshToken = req.cookies.refreshToken;
    
    if (!refreshToken) {
        res.status(401);
        throw new Error("Refresh token is missing");
    }

    let decoded;
    try {
        decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);
    } catch (err) {
        res.status(401);
        throw new Error("Invalid or expired refresh token");
    }
    if (!User.base.isObjectIdOrHexString(decoded?.user?.id) || !Number.isInteger(decoded.exp)) {
        res.status(401);
        throw new Error("Invalid or expired refresh token");
    }

    const newRefreshToken = signRefreshToken(decoded.user.id, decoded.exp);
    const user = await User.findOneAndUpdate(
        { _id: decoded.user.id, refreshToken },
        { $set: { refreshToken: newRefreshToken } },
        { returnDocument: 'after' }
    );
    if (!user) {
        res.status(401);
        throw new Error("Invalid or expired refresh token");
    }
    sendSession(res, signAccessToken(user), newRefreshToken, decoded.exp);
});

//@desc Logout the user
//@route GET /api/users/logout
//@access private
const logoutUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id);
    if (user) {
        user.refreshToken = null;
        await user.save();
    }

    clearSession(res);
    res.status(200).json({ message: "User logged out" });
})

//@desc Delete user profile
//@route DELETE /api/users/profile
//@access private
const deleteUser = asyncHandler(async (req, res) => {
    const userWasDeleted = await User.db.transaction(async (session) => {
        const result = await User.deleteOne({ _id: req.user.id }, { session });
        if (!result.deletedCount) {
            return false;
        }
        await Contact.deleteMany({ user_id: req.user.id }, { session });
        return true;
    });
    if (!userWasDeleted) {
        res.status(404);
        throw new Error("User not found");
    }

    clearSession(res);

    res.status(200).json({ message: "User and associated contacts deleted successfully" });
});


export { registerUser, loginUser, currentUser, updateProfile, changePassword, logoutUser, deleteUser, refreshAccessToken };
