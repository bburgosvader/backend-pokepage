export type Rol = "admin" | "user";

// Forma de los usuarios semilla de repositories/usersRepository.ts.
export interface Usuario {
  id: number;
  email: string;
  contraseña: string;
  nombre: string;
  apellido: string;
  rol: Rol;
}

// Datos del token que usa validarToken. El token real (services/accounts.ts)
// también trae `sub` (el _id de la cuenta), `v` (versión), `iat` y `exp`.
export interface JwtPayload {
  email: string;
  rol: Rol;
}
