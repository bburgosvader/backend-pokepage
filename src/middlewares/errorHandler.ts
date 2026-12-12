import express from 'express'

// Manejador de errores de toda la API. Responde siempre { error: mensaje }.
// Express 5 envía aquí también los errores lanzados dentro de funciones async.
export const handleError: express.ErrorRequestHandler = (error, _req, res, _next) => {
  // 11000 = clave duplicada en MongoDB (índice único de email).
  if (error.code === 11000) {
    res.status(409).json({ error: 'El correo ya está registrado.' })
    return
  }
  // JSON mal formado en el cuerpo de la petición.
  if (error.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'El cuerpo de la petición no es un JSON válido.' })
    return
  }
  // Errores 4xx propios muestran su mensaje; los 500 uno genérico.
  const status = error.status || 500
  const message = status < 500 ? error.message : 'No se pudo completar la operación.'
  if (status >= 500) console.error(error)
  res.status(status).json({ error: message })
}
