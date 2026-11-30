// Servicio de cuentas: hash de contraseñas, creación de sesiones (JWT) y
// creación de las cuentas iniciales.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import jwt from 'jsonwebtoken'
import { config } from '../config.js'
import { Account } from '../models/account.model.js'
import { users as initialUsers } from '../repositories/usersRepository.js'

// scrypt trabaja con callbacks; promisify permite usarlo con async/await.
const deriveKey = promisify(scrypt)

// Convierte una contraseña en un hash que se puede guardar en la base de datos.
//
// - Se genera un "salt" aleatorio de 16 bytes por cada contraseña. Así, dos
//   usuarios con la misma contraseña tienen hashes distintos.
// - scrypt es una función de derivación de claves lenta a propósito, lo que
//   encarece los ataques de fuerza bruta si alguien obtiene la base de datos.
// - El resultado se guarda como "salt:hash" (ambos en hexadecimal), porque el
//   salt se necesita después para comprobar la contraseña.
export async function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  const key = await deriveKey(password, salt, 64) as Buffer
  return salt + ':' + key.toString('hex')
}

// Comprueba una contraseña contra el hash guardado.
// Se toma el salt del hash guardado, se vuelve a calcular el hash con la
// contraseña recibida y se comparan ambos resultados.
// timingSafeEqual tarda lo mismo sin importar en qué carácter difieran, para
// que no se pueda deducir el hash midiendo el tiempo de respuesta.
export async function matchesPassword(password: string, storedHash: string) {
  const [salt] = storedHash.split(':')
  const candidate = await hashPassword(password, salt)
  return timingSafeEqual(Buffer.from(candidate), Buffer.from(storedHash))
}

// Crea la "sesión" que se devuelve al frontend tras registrarse o iniciar sesión.
//
// La sesión es un JWT (JSON Web Token) firmado con config.jwtSecret (HS256).
// El backend no guarda la sesión en ningún lado: cualquiera que tenga el token
// puede usarlo hasta que venza, y el backend lo acredita verificando la firma.
//
// Contenido del token (claims):
//   - sub:   _id de la cuenta en MongoDB (opción `subject`)
//   - email: correo de la cuenta
//   - rol:   'user' o 'admin'
//   - v:     versión de la cuenta; al bloquear o eliminar la cuenta se incrementa
//            y los tokens anteriores dejan de servir (ver requireSession)
//   - iat / exp: fecha de emisión y de vencimiento (1 hora)
//
// El token se puede decodificar sin la clave (por ejemplo en jwt.io), así que
// nunca se incluyen datos secretos como la contraseña.
export function createSession(account: InstanceType<typeof Account>) {
  const { email, rol, nombre } = account
  const claims = { email, rol, v: account.version }
  const token = jwt.sign(claims, config.jwtSecret, { subject: String(account._id), expiresIn: '1h' })
  // El frontend guarda este objeto completo y envía `token` en la cabecera
  // Authorization de las rutas protegidas.
  return { email, nombre, rol, token }
}

// Crea las cuentas iniciales que todavía no existen en MongoDB.
// Se ejecuta al arrancar el servidor (index.ts) y en la migración (npm run seed).
export async function initializeAccounts() {
  // Construye los índices definidos en el esquema (el índice único de `email`)
  // antes de insertar cuentas.
  await Account.init()
  // Usuarios de usersRepository.ts. Se crean en todos los entornos, incluido producción.
  const seeds = initialUsers.map(user => ({
    email: user.email, nombre: user.nombre, password: user.contraseña, rol: user.rol
  }))
  const development = process.env.NODE_ENV !== 'production'
  // Cuenta admin@pokestore.cl: en producción solo se crea si se define
  // POKESTORE_ADMIN_PASSWORD; en desarrollo usa 'Pokemon123!' por defecto.
  const adminPassword = process.env.POKESTORE_ADMIN_PASSWORD || (development ? 'Pokemon123!' : undefined)
  if (adminPassword) {
    seeds.push({ email: 'admin@pokestore.cl', nombre: 'Administrador', password: adminPassword, rol: 'admin' })
  }
  // Cuentas de prueba con rol 'user', solo fuera de producción.
  if (development) {
    for (const nombre of ['Ignacio', 'Bryan', 'Felipe']) {
      seeds.push({ email: nombre.toLowerCase() + '@pokestore.cl', nombre, password: '123456', rol: 'user' })
    }
  }
  // Al reiniciar el servidor se conservan las cuentas existentes, incluso las bloqueadas o eliminadas.
  for (const { password, ...user } of seeds) {
    if (await Account.exists({ email: user.email })) continue
    const passwordHash = await hashPassword(password)
    // upsert + $setOnInsert: inserta la cuenta solo si no existe. Si otra
    // instancia la creó justo antes, no se modifica nada.
    await Account.updateOne({ email: user.email }, { $setOnInsert: { ...user, passwordHash } }, { upsert: true })
  }
}
