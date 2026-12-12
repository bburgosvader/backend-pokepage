import cors from "cors";
import express from "express";
import mongoose from "mongoose";
import swaggerUi from "swagger-ui-express";
import { readFileSync } from "node:fs";
import { config } from "./config.js";
import storeRouter from "./routes/storeRoutes.js";
import { initializeAccounts } from "./services/accounts.js";
import testRouter from "./routes/testRoutes.js";
import cardRouter from "./routes/cardRoutes.js";
import { handleError } from "./middlewares/errorHandler.js";

const app = express();

app.use(express.json());
app.use(cors({ origin: config.frontendUrls }));

app.use("/api/v1", storeRouter);
app.use("/api/v1/test", testRouter);
app.use("/api/v1/cards", cardRouter);
// Errores de todas las rutas de la API, incluido el catálogo público.
app.use("/api", handleError);

const swaggerFile = JSON.parse(readFileSync("./swagger-output.json", "utf-8"));
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerFile));

const startServer = async () => {
  try {
    await mongoose.connect(config.mongoUri);
    console.log("✅ Conectado exitosamente a MongoDB Atlas");

    await initializeAccounts();
    app.listen(config.port, () => {
      console.log(`🚀 Servidor corriendo en http://localhost:${config.port}`);
    });
  } catch (error) {
    console.error(
      "❌ Error al conectar a MongoDB Atlas:",
      error instanceof Error ? error.message : "Error desconocido"
    );
    process.exit(1);
  }
};

startServer();