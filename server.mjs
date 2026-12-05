/*
FILE DESCRIPTION
----------------
The web server for the JSON API that the React front end (frontend/) calls.
Every route lives in api.mjs and is reached under /api. There are no pages
here: doctors and patients use the React app.

1. Set up Express (the web server) and mount the API at /api.
2. Connect to MongoDB, then start listening for requests.

FUNCTION DICTIONARY
-------------------
startServer()
    Purpose: connect to the database, then open the web port.
    Parameters: none
    Returns: a Promise
    Side effects: network connections; prints the address the API is on.

SCHEMA DICTIONARY
-----------------
None here. All record types are in db.mjs.
*/

// express is a third-party web server framework.
import express from "express";
import { connectToDatabase } from "./db.mjs";
import { api } from "./api.mjs";

// Set PORT in .env to run on another port, e.g. when 3000 is taken.
const PORT = Number(process.env.PORT) || 3000;
const app = express();

// The JSON API for the React front end. See api.mjs.
app.use("/api", api);

// Anything else: point people to the app.
app.use((req, res) => {
  res.status(404).type("text").send("This is the API server. Open the app with `npm run dev` in frontend/.");
});

async function startServer() {
  await connectToDatabase();

  // "127.0.0.1" accepts connections from this computer only. There is no login,
  // so other machines on the network should not be able to reach it. (Phones
  // reach the API through the front end's dev server, which forwards /api.)
  app.listen(PORT, "127.0.0.1", (error) => {
    // Express 5 passes an error here if the port could not be opened.
    if (error) throw error;
    console.log(`API on http://localhost:${PORT}/api`);
  });
}

await startServer();
