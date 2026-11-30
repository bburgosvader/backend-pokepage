// Punto de entrada del backend.
//
// Orden de arranque:
//   1. Se importa `config` (valida JWT_SECRET y MONGO_URI; si faltan, se detiene).
//   2. Se arma la aplicación Express: JSON, CORS, rutas y Swagger.
//   3. Se conecta a MongoDB Atlas.
//   4. Se crean las cuentas iniciales que falten (initializeAccounts).
//   5. Recién entonces el servidor empieza a escuchar peticiones.
//
// Así nunca se atienden peticiones sin una base de datos disponible.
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

const app = express();

// Convierte el cuerpo JSON de las peticiones (Content-Type: application/json)
// en `req.body`. El frontend envía así el login, el registro y las cartas.
app.use(express.json());
// CORS: el frontend (Vercel o localhost:5173) corre en otro origen que el backend,
// así que el navegador bloquearía sus peticiones si el servidor no las autoriza.
// Solo se aceptan los orígenes de FRONTEND_URL. Esto también responde las
// peticiones "preflight" (OPTIONS) que el navegador hace antes de enviar
// la cabecera Authorization o un cuerpo JSON.
app.use(cors({ origin: config.frontendUrls }));

// Todas las rutas cuelgan de /api/v1.
// storeRouter: autenticación (/auth/*) y administración (/admin/*).
app.use("/api/v1", storeRouter);
// testRouter: ruta de prueba protegida con el middleware validarToken.
app.use("/api/v1/test", testRouter);
// cardRouter: catálogo público de cartas (GET /cards y GET /cards/:id).
app.use("/api/v1/cards", cardRouter);

// Documentación Swagger en /api-docs. swagger-output.json se mantiene a mano.
const swaggerFile = JSON.parse(readFileSync("./swagger-output.json", "utf-8"));
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerFile));

const startServer = async () => {
  try {
    // Conexión a MongoDB Atlas con Mongoose. Se hace una sola vez al arrancar:
    // Mongoose mantiene un pool de conexiones que comparten todos los modelos
    // (Account, CardModel), por eso las rutas no abren conexiones propias.
    await mongoose.connect(config.mongoUri);
    console.log("✅ Conectado exitosamente a MongoDB Atlas");

    // Crea los índices de la colección de cuentas y las cuentas iniciales que falten.
    await initializeAccounts();
    app.listen(config.port, () => {
      console.log(`🚀 Servidor corriendo en http://localhost:${config.port}`);
    });
  } catch (error) {
    // Si no hay base de datos (URI incorrecta, IP no permitida en Atlas,
    // contraseña errónea...), el proceso termina con código 1 para que el
    // error sea visible (en Render el despliegue aparece como fallido).
    console.error(
      "❌ Error al conectar a MongoDB Atlas:",
      error instanceof Error ? error.message : "Error desconocido"
    );
    process.exit(1);
  }
};

startServer();
