import express from "express";
import cors from "cors";
import { fleetRouter } from "./routes/fleet.js";

const app = express();
const port = Number(process.env.PORT ?? 3001);

app.use(cors({ origin: true }));
app.use(express.json());

app.get("/healthz", (_req, res) => res.json({ status: "ok", service: "api-service" }));
app.use("/api/fleet", fleetRouter);

app.listen(port, () => console.log(`API service listening on ${port}`));
