
// Lista temporal para almacenar usuarios registrados
//
// Hoy esta lista solo se usa como datos semilla: initializeAccounts
// (services/accounts.ts) crea estas cuentas en MongoDB si no existen, guardando
// el hash de la contraseña. Los usuarios reales se leen siempre desde MongoDB.
// Ojo: estas cuentas tienen rol "admin" y se crean en todos los entornos,
// también en producción.

import { Usuario } from "../types/user.js";

// Esto en producción va a cambiar porque NUNCA SE DEBEN DE ALMACENAR CONTRASEÑAS EN TEXTO PLANO
export const users: Usuario[] = [
  {
    id: 1,
    email: "felipe@example.com",
    contraseña: "felipe1234",
    nombre: "felipe",
    apellido: "rios",
    rol: "admin"
  },
  {
    id: 1,
    email: "bryan@example.com",
    contraseña: "bryan1234",
    nombre: "bryan",
    apellido: "burgos",
    rol: "admin"
  },
  {
    id: 1,
    email: "ignacio@example.com",
    contraseña: "ignacio1234",
    nombre: "ignacio",
    apellido: "moya",
    rol: "admin"
  }
];

// Búsqueda en memoria de la primera versión del login. Ya no se usa:
// el inicio de sesión ahora consulta MongoDB (storeRoutes.ts).
export const obtenerUsuarioPorEmailYContrasena = async (email: string, password: string): Promise<Usuario | undefined> => {
  return users.find(
    (u) => u.email === email && u.contraseña === password
  );
}
