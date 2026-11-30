// Rutas de autenticación (/auth/*) y de administración (/admin/*).
// Se montan en /api/v1 (ver index.ts), así que la ruta completa del login es
// POST /api/v1/auth/iniciar-sesion.
import express from 'express'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { config } from '../config.js'
import { Account } from '../models/account.model.js'
import { createSession, hashPassword, matchesPassword } from '../services/accounts.js'
import { adminCardRoutes } from './cardRoutes.js'

const router = express.Router()

// Lee y valida el correo y la contraseña del cuerpo de la petición.
// Ambas operaciones aceptan el correo sin distinguir mayúsculas.
// Si los datos no son válidos lanza un error con status 400, que llega a
// handleError (al final de este archivo). Express 5 captura también los
// errores lanzados dentro de funciones async.
function credentials(body: Record<string, unknown> = {}) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = body.password
  const validEmail = email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  if (!validEmail || typeof password !== 'string' || !password || password.length > 256) {
    throw Object.assign(new Error('Credenciales inválidas'), { status: 400 })
  }
  return { email, password }
}

// ---------------------------------------------------------------------------
// Registro: POST /api/v1/auth/registro  { email, password, nombre }
// ---------------------------------------------------------------------------
router.post('/auth/registro', async (req, res) => {
  const { email, password } = credentials(req.body)
  const nombre = typeof req.body.nombre === 'string' ? req.body.nombre.trim() : ''
  if (!nombre || nombre.length > 60 || password.length < 6) {
    res.status(400).json({ error: 'Escribe un nombre y una contraseña de al menos 6 caracteres.' })
    return
  }
  // El correo del administrador queda reservado aunque esa cuenta no exista
  // (por ejemplo, en producción sin POKESTORE_ADMIN_PASSWORD).
  if (email === 'admin@pokestore.cl' || await Account.exists({ email })) {
    res.status(409).json({ error: 'El correo ya está registrado.' })
    return
  }
  // Se guarda el hash, nunca la contraseña. La cuenta nueva siempre tiene
  // rol 'user' (valor por defecto del esquema): el rol no se lee del cuerpo.
  const passwordHash = await hashPassword(password)
  const account = await Account.create({ email, nombre, passwordHash })
  // El usuario queda con la sesión iniciada: se responde con el token.
  res.json(createSession(account))
})

// ---------------------------------------------------------------------------
// Inicio de sesión: POST /api/v1/auth/iniciar-sesion  { email, password }
// Responde { email, nombre, rol, token } o 401.
// ---------------------------------------------------------------------------
router.post('/auth/iniciar-sesion', async (req, res) => {
  const { email, password } = credentials(req.body)
  // Las cuentas bloqueadas o eliminadas no se encuentran, así que no pueden entrar.
  const account = await Account.findOne({ email, deleted: false, blocked: false })
  // Mismo mensaje si el correo no existe o si la contraseña es incorrecta,
  // para no revelar qué correos están registrados.
  if (!account || !await matchesPassword(password, account.passwordHash)) {
    res.status(401).json({ error: 'Credenciales inválidas' })
    return
  }
  res.json(createSession(account))
})

// ---------------------------------------------------------------------------
// Middleware requireSession: protege las rutas que necesitan una sesión.
//
// El frontend envía el token en la cabecera:
//   Authorization: Bearer <token>
//
// Se hacen dos comprobaciones:
//   1. jwt.verify: la firma es válida (el token lo emitió este servidor con
//      JWT_SECRET y nadie lo modificó) y no ha vencido.
//   2. Consulta a MongoDB: la cuenta del token (`sub`) sigue existiendo, no está
//      bloqueada ni eliminada, y su `version` coincide con el claim `v`.
//      Esto permite invalidar un token al instante cuando un admin bloquea o
//      elimina la cuenta, aunque el token todavía no haya vencido.
//
// Si todo es correcto deja la cuenta en res.locals.account para las rutas
// siguientes. Cualquier fallo responde 401 (el frontend debe volver a iniciar sesión).
// ---------------------------------------------------------------------------
const requireSession: express.RequestHandler = async (req, res, next) => {
  // Quita el prefijo "Bearer " para quedarse solo con el token.
  const token = (req.get('Authorization') || '').replace(/^Bearer /, '')
  let claims
  try {
    // Lanza un error si falta el token, si la firma no coincide o si venció.
    claims = jwt.verify(token, config.jwtSecret)
  } catch {
    res.status(401).json({ error: 'Inicia sesión nuevamente.' })
    return
  }
  // `sub` debe ser un ObjectId válido para poder buscar la cuenta por _id.
  if (typeof claims === 'string' || !mongoose.isObjectIdOrHexString(claims.sub)) {
    res.status(401).json({ error: 'Inicia sesión nuevamente.' })
    return
  }
  // La firma acredita el token. La consulta confirma que la cuenta sigue activa.
  const account = await Account.findOne({ _id: claims.sub, blocked: false, deleted: false, version: claims.v })
  if (!account) {
    res.status(401).json({ error: 'Sesión inválida.' })
    return
  }
  // Se usa la cuenta leída de la base de datos (no los datos del token), así
  // un cambio de rol o de nombre se refleja de inmediato.
  res.locals.account = account
  next()
}

// ---------------------------------------------------------------------------
// Perfil: PATCH /api/v1/auth/perfil  { nombre }   (requiere sesión)
// ---------------------------------------------------------------------------
router.patch('/auth/perfil', requireSession, async (req, res) => {
  const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : ''
  if (!nombre || nombre.length > 60) {
    res.status(400).json({ error: 'Nombre inválido.' })
    return
  }
  // Solo se puede cambiar la cuenta propia: el _id sale de la sesión, no del cuerpo.
  await Account.updateOne({ _id: res.locals.account._id }, { nombre })
  res.json({ nombre })
})

// ---------------------------------------------------------------------------
// Administración: todo lo que empieza por /admin pasa primero por
// requireSession (¿hay sesión válida?, si no 401) y luego por la revisión del
// rol (¿es admin?, si no 403). Las rutas definidas más abajo ya no necesitan
// comprobar nada.
//
// El rol se lee de la cuenta en MongoDB (res.locals.account), no del token.
// ---------------------------------------------------------------------------
router.use('/admin', requireSession, (_req, res, next) => {
  if (res.locals.account.rol !== 'admin') {
    res.status(403).json({ error: 'Acceso restringido.' })
    return
  }
  next()
})
// CRUD de cartas (definido en cardRoutes.ts), protegido por el middleware anterior.
router.use('/admin/cards', adminCardRoutes)
// Lista de usuarios no eliminados. El segundo argumento limita los campos
// devueltos: nunca se envía passwordHash.
router.get('/admin/users', async (_req, res) => {
  const users = await Account.find({ deleted: false }, 'email nombre blocked rol').lean()
  res.json(users)
})
// Bloquear o desbloquear: PATCH /admin/users/:email  { blocked: true | false }
router.patch('/admin/users/:email', async (req, res) => {
  const { email } = req.params
  const blocked = req.body?.blocked
  // Un admin no puede bloquearse a sí mismo.
  if (email === res.locals.account.email || typeof blocked !== 'boolean') {
    res.status(400).json({ error: 'Cambio inválido.' })
    return
  }
  // $inc version: los tokens que ya tenía ese usuario dejan de ser válidos
  // (requireSession compara la versión), así que el bloqueo es inmediato.
  const result = await Account.updateOne({ email }, { $set: { blocked }, $inc: { version: 1 } })
  if (!result.matchedCount) {
    res.status(404).json({ error: 'Usuario no encontrado.' })
    return
  }
  res.json({ ok: true })
})
router.delete('/admin/users/:email', async (req, res) => {
  const { email } = req.params
  if (email === res.locals.account.email) {
    res.status(400).json({ error: 'No puedes eliminar tu propia cuenta.' })
    return
  }
  // La eliminación lógica impide que la inicialización vuelva a crear esta cuenta.
  // También incrementa la versión para invalidar sus tokens.
  await Account.updateOne({ email }, { $set: { deleted: true, blocked: true }, $inc: { version: 1 } })
  res.json({ ok: true })
})

// Manejador de errores de este router (auth y admin, incluidas las rutas de
// adminCardRoutes). Devuelve siempre { error: mensaje }.
// Las rutas públicas de cartas (/api/v1/cards) no pasan por aquí.
const handleError: express.ErrorRequestHandler = (error, _req, res, _next) => {
  // 11000 = clave duplicada en MongoDB (índice único de email).
  if (error.code === 11000) {
    res.status(409).json({ error: 'El correo ya está registrado.' })
    return
  }
  // Errores 4xx propios (como los de credentials o readCard) muestran su mensaje.
  // Los 500 muestran un mensaje genérico para no filtrar detalles internos.
  const status = error.status || 500
  const message = status < 500 ? error.message : 'No se pudo completar la operación.'
  res.status(status).json({ error: message })
}
router.use(handleError)
export default router
