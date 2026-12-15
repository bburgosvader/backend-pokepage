import express from 'express'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { config } from '../config.js'
import { Account } from '../models/account.model.js'

// Protege las rutas que necesitan una sesión.
// El cliente envía el token en la cabecera "Authorization: Bearer <token>".
//   1. jwt.verify comprueba la firma y el vencimiento.
//   2. La consulta a MongoDB confirma que la cuenta sigue activa y que el token
//      es de su versión actual (al bloquear o eliminar una cuenta, la versión sube
//      y sus tokens anteriores dejan de servir).
// Si todo es correcto, deja la cuenta en res.locals.account.
export const requireSession: express.RequestHandler = async (req, res, next) => {
  const token = (req.get('Authorization') || '').replace(/^Bearer /, '')
  let claims
  try {
    claims = jwt.verify(token, config.jwtSecret)
  } catch {
    res.status(401).json({ error: 'Inicia sesión nuevamente.' })
    return
  }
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
  res.locals.account = account
  next()
}

// Solo deja pasar a las cuentas con rol admin. Se usa después de requireSession.
export const requireAdmin: express.RequestHandler = (_req, res, next) => {
  if (res.locals.account.rol !== 'admin') {
    res.status(403).json({ error: 'Acceso restringido.' })
    return
  }
  next()
}
