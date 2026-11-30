// Configuración central del backend.
//
// `dotenv/config` lee el archivo `.env` (en local) y copia sus valores a
// `process.env`. En Render no hay `.env`: las variables se definen en el panel
// del servicio y llegan directamente a `process.env`.
//
// Todo el resto del código importa `config` desde aquí en vez de leer
// `process.env` por su cuenta, así la validación se hace en un solo lugar.
import "dotenv/config";

// Devuelve el valor de una variable obligatoria o lanza un error.
// Como `config` se construye al importar este módulo, si falta una variable el
// servidor se detiene al arrancar (antes de conectarse a MongoDB) con un
// mensaje claro, en vez de fallar más tarde con un error difícil de entender.
const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable de entorno ${name}`);
  return value;
};

export const config = {
  port: Number(process.env.PORT ?? 3000),
  // Clave secreta con la que se firman y verifican los JWT (ver services/accounts.ts
  // y routes/storeRoutes.ts). Si cambia, todos los tokens emitidos dejan de ser válidos.
  jwtSecret: required("JWT_SECRET"),
  // Cadena de conexión de MongoDB Atlas: mongodb+srv://usuario:contraseña@cluster/base_de_datos
  // El nombre de la base de datos va al final de la URI.
  mongoUri: required("MONGO_URI"),
  // Orígenes permitidos por CORS, separados por coma.
  // Se quitan espacios y la "/" final porque el navegador envía el origen sin ella
  // (https://poke-page-react.vercel.app) y CORS compara el texto exacto.
  frontendUrls: (process.env.FRONTEND_URL ?? "http://localhost:5173")
    .split(",")
    .map(url => url.trim().replace(/\/$/, ""))
    .filter(Boolean),
};
