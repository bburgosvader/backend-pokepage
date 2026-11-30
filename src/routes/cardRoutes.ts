// Rutas de cartas. Este archivo exporta dos routers:
//   - publicRoutes (export default): se monta en /api/v1/cards y no pide token.
//   - adminCardRoutes: se monta en /api/v1/admin/cards desde storeRoutes.ts,
//     detrás de requireSession y de la revisión del rol admin.
import express from 'express'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { CardModel } from '../models/card.model.js'
import { products } from '../originalCards.js'

const publicRoutes = express.Router()
export const adminCardRoutes = express.Router()

// GET /api/v1/cards: todas las cartas.
// .lean() devuelve objetos JavaScript simples en vez de documentos de Mongoose
// (más livianos, suficientes para responder JSON).
publicRoutes.get('/', async (_req, res) => {
  const cards = await CardModel.find().lean()
  res.json(cards)
})

// GET /api/v1/cards/:id: una carta por su `id` propio (no por el _id de MongoDB).
publicRoutes.get('/:id', async (req, res) => {
  const card = await CardModel.findOne({ id: req.params.id }).lean()
  if (!card) {
    res.status(404).json({ error: 'Tarjeta no encontrada' })
    return
  }
  res.json(card)
})

// Valida el cuerpo al crear o editar una carta. Si algo no es válido lanza un
// error 400 que responde handleError (storeRoutes.ts).
const types = ['fuego', 'agua', 'planta', 'electrico', 'psiquico', 'normal', 'lucha']
function readCard(body: Record<string, unknown> = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const type = typeof body.type === 'string' ? body.type.trim() : ''
  const image = typeof body.image === 'string' ? body.image.trim() : ''
  const price = body.price
  if (!name || name.length > 40 || !types.includes(type) ||
      typeof price !== 'number' || !Number.isSafeInteger(price) || price <= 0) {
    throw Object.assign(new Error('Datos de la carta inválidos.'), { status: 400 })
  }
  // Solo se devuelven los campos permitidos: cualquier otro dato del cuerpo se ignora.
  return { name, type, price, image: image || '/img/poke-bola.png' }
}

// storeRoutes exige una sesión de administrador antes de entrar en estas rutas.
// POST /api/v1/admin/cards: crea una carta con un id nuevo (UUID).
adminCardRoutes.post('/', async (req, res) => {
  const fields = readCard(req.body)
  const card = await CardModel.create({ ...fields, id: randomUUID() })
  res.status(201).json(card)
})

// PUT /api/v1/admin/cards/:id: reemplaza los datos de una carta.
// { new: true } hace que se devuelva la carta ya actualizada.
adminCardRoutes.put('/:id', async (req, res) => {
  const fields = readCard(req.body)
  const card = await CardModel.findOneAndUpdate({ id: req.params.id }, fields, { new: true })
  if (!card) {
    res.status(404).json({ error: 'Carta no encontrada.' })
    return
  }
  res.json(card)
})

// DELETE /api/v1/admin/cards/:id
adminCardRoutes.delete('/:id', async (req, res) => {
  await CardModel.deleteOne({ id: req.params.id })
  res.json({ ok: true })
})

// POST /api/v1/admin/cards/reset: vuelve al catálogo original de originalCards.ts.
adminCardRoutes.post('/reset', async (_req, res) => {
  // Si falla la inserción, MongoDB deshace también el borrado del catálogo anterior.
  // Las transacciones requieren que MongoDB funcione como replica set (Atlas lo hace).
  await mongoose.connection.transaction(async session => {
    await CardModel.deleteMany({}, { session })
    await CardModel.insertMany(products, { session })
  })
  res.json({ ok: true })
})

export default publicRoutes
