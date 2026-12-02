import asyncHandler from 'express-async-handler';
import Contact from '../models/contactModel.js';
import User from '../models/userModel.js';
import { validateEmail, validateContactName, validatePhone } from '../utils/validation.js';

//@desc Get all contacts
//@route GET /api/contacts
//@access private
const getContacts = asyncHandler(async (req, res) => {
    const contacts = await Contact.find({ user_id: req.user.id });
    res.status(200).json(contacts);
})

//@desc Create New contact
//@route POST /api/contacts
//@access private
const createContact = asyncHandler(async (req, res) => {
    const { name, email, phone } = req.body;
    if (!name || !email || !phone) {
        res.status(400);
        throw new Error("All fields are mandatory!");
    }

    const nameError = validateContactName(name);
    if (nameError) {
        res.status(400);
        throw new Error(nameError);
    }

    if (!validateEmail(email)) {
        res.status(400);
        throw new Error("Invalid email address format!");
    }

    if (!validatePhone(phone)) {
        res.status(400);
        throw new Error("Phone must be 10–15 digits, numbers only!");
    }

    const contactData = {
        name: name.toUpperCase(),
        email: email.toLowerCase(),
        phone: phone,
        user_id: req.user.id
    }

    await Contact.init();
    const contact = await Contact.db.transaction(async (session) => {
        // Write to the owner in the same transaction so creation and account deletion cannot race.
        const owner = await User.updateOne(
            { _id: req.user.id },
            { $inc: { contactWriteVersion: 1 } },
            { session, timestamps: false }
        );
        if (!owner.matchedCount) {
            return null;
        }
        return new Contact(contactData).save({ session });
    });

    if (!contact) {
        res.status(401);
        throw new Error("User is not authorized");
    }
    res.status(201).json(contact);
})

//@desc Get contact
//@route GET /api/contacts/:id
//@access private
const getContact = asyncHandler(async (req, res) => {
    const contact = await Contact.findById(req.params.id);
    if (!contact) {
        res.status(404);
        throw new Error("Contact not found");
    }

    if (contact.user_id.toString() !== req.user.id) {
        res.status(403);
        throw new Error("User doesn't have permission to access other user contacts");
    }

    res.status(200).json(contact);
})

//@desc Update contact
//@route PUT /api/contacts/:id
//@access private
const updateContact = asyncHandler(async (req, res) => {
    const contact = await Contact.findById(req.params.id);
    if (!contact) {
        res.status(404);
        throw new Error("Contact not found");
    }

    if (contact.user_id.toString() !== req.user.id) {
        res.status(403);
        throw new Error("User doesn't have permission to update other user contacts");
    }

    const { name, email, phone } = req.body;
    const newData = {};

    if (name) {
        const nameError = validateContactName(name);
        if (nameError) {
            res.status(400);
            throw new Error(nameError);
        }
        newData.name = name.trim().toUpperCase();
    }

    if (email) {
        if (!validateEmail(email)) {
            res.status(400);
            throw new Error("Invalid email address format!");
        }
        newData.email = email.trim().toLowerCase();
    }

    if (phone) {
        if (!validatePhone(phone)) {
            res.status(400);
            throw new Error("Invalid phone number!");
        }
        newData.phone = phone.trim();
    }

    if (Object.keys(newData).length === 0) {
        res.status(400);
        throw new Error("Please provide at least one field to update");
    }

    await Contact.init();
    const updatedContact = await Contact.findOneAndUpdate(
        { _id: req.params.id, user_id: req.user.id },
        { $set: newData },
        { returnDocument: 'after' }
    );
    if (!updatedContact) {
        res.status(404);
        throw new Error("Contact not found");
    }
    res.status(200).json(updatedContact);
})

//@desc Delete contact
//@route DELETE /api/contacts/:id
//@access private
const deleteContact = asyncHandler(async (req, res) => {
    const contact = await Contact.findById(req.params.id);
    if (!contact) {
        res.status(404);
        throw new Error("Contact not found");
    }

    if (contact.user_id.toString() !== req.user.id) {
        res.status(403);
        throw new Error("User doesn't have permission to delete other user contacts");
    }
    await Contact.deleteOne({ _id: req.params.id });
    res.status(200).json({ message: "Contact deleted successfully", id: req.params.id });
})

export { getContacts, createContact, getContact, updateContact, deleteContact };
