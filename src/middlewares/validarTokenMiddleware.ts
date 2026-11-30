// Middleware de ejemplo para validar un JWT. Solo lo usa la ruta de prueba
// GET /api/v1/test (testRoutes.ts).
//
// Las rutas reales de la tienda (/auth/perfil y /admin/*) usan otro middleware,
// requireSession (storeRoutes.ts), que además consulta MongoDB para comprobar que
// la cuenta sigue activa. Este middleware solo verifica la firma y el vencimiento,
// por eso un token de una cuenta bloqueada todavía pasa aquí hasta que vence.
import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { JwtPayload } from "../types/user.js";

export const validarToken = (req: Request, res: Response, next: NextFunction) => {
  // Obtener el header 'Authorization'
  const authHeader = req.headers["authorization"];

  // Extraer el token del formato "Bearer <token>"
  const token = authHeader?.split(" ")[1];

  // Si no hay token, responder 401 (No autorizado)
  if (!token) {
    res.status(401).json({ message: "Token no proporcionado" });
    return;
  }

  // Verificar la firma y expiración del token
  jwt.verify(token, config.jwtSecret, (err, decoded) => {
    if (err) {
      // 403 Forbidden si el token es inválido o ha expirado
      // (requireSession, en cambio, responde 401 en este caso).
      res.status(403).json({ message: "Token inválido o expirado" });
      return;
    }

    // Guardar el payload decodificado en la petición
    // (ver la extensión del tipo Request en types/express.d.ts).
    req.user = decoded as JwtPayload;
    next();
  });
};
