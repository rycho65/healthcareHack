import dotenv from "dotenv";
import mongoose from "mongoose";

dotenv.config();

async function test() {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        console.log("Connected to MongoDB!");

        const Test = mongoose.model("Test", new mongoose.Schema({
            message: String
        }));

        const doc = await Test.create({
            message: "Hello MongoDB!"
        });

        console.log("Inserted:", doc);

        const result = await Test.findById(doc._id);
        console.log("Retrieved:", result);

    } catch (err) {
        console.error("Test failed:", err);
    } finally {
        await mongoose.disconnect();
    }
}

test();