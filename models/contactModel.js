import mongoose from 'mongoose';

const contactSchema = mongoose.Schema(
    {
        user_id: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        name: {
            type: String,
            required: [true, "Please add the contact name"],
        },
        email: {
            type: String,
            required: [true, "Please add the contact email address"],
        },
        phone: {
            type: String,
            required: [true, "Please add the contact phone number"],
        },
    },
    {
        timestamps: true,
    }
);

contactSchema.index({ user_id: 1, email: 1 }, { unique: true });
contactSchema.index({ user_id: 1, phone: 1 }, { unique: true });

export default mongoose.model("Contact", contactSchema);
