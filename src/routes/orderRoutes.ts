import express from 'express'
import { CardModel } from '../models/card.model.js'
import { Order } from '../models/order.model.js'

// Rutas de pedidos. storeRoutes las monta detrás de requireSession:
//   orderRoutes      → /api/v1/orders        (usuario con sesión)
//   adminOrderRoutes → /api/v1/admin/orders  (solo admin)
export const orderRoutes = express.Router()
export const adminOrderRoutes = express.Router()

const MAX_ITEMS = 50
const MAX_QUANTITY = 99

function badRequest(message: string) {
  return Object.assign(new Error(message), { status: 400 })
}

// Valida el carrito recibido: [{ id, quantity }]. Junta las cartas repetidas.
function readItems(body: Record<string, unknown> = {}) {
  const items = body.items
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) {
    throw badRequest('El pedido debe tener entre 1 y 50 cartas.')
  }
  const quantities = new Map<string, number>()
  for (const item of items) {
    const id = typeof item?.id === 'string' ? item.id.trim() : ''
    const quantity = item?.quantity
    if (!id || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw badRequest('Cada carta necesita un id y una cantidad entre 1 y 99.')
    }
    quantities.set(id, (quantities.get(id) ?? 0) + quantity)
  }
  return quantities
}

// POST /api/v1/orders  { items: [{ id, quantity }] }
// El precio y el total se calculan con los datos de MongoDB: el cliente solo
// indica qué cartas y cuántas, así no puede cambiar los precios.
orderRoutes.post('/', async (req, res) => {
  const quantities = readItems(req.body)
  const cards = await CardModel.find({ id: { $in: [...quantities.keys()] } }).lean()
  if (cards.length !== quantities.size) {
    throw badRequest('Una de las cartas del pedido ya no está disponible.')
  }
  const items = cards.map(card => ({
    cardId: card.id,
    name: card.name,
    price: card.price,
    image: card.image,
    quantity: quantities.get(card.id) as number,
  }))
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const account = res.locals.account
  const order = await Order.create({ account: account._id, email: account.email, items, total })
  res.status(201).json(order)
})

// GET /api/v1/orders/mine: pedidos de la cuenta de la sesión, del más reciente al más antiguo.
orderRoutes.get('/mine', async (_req, res) => {
  const orders = await Order.find({ account: res.locals.account._id }).sort({ createdAt: -1 }).lean()
  res.json(orders)
})

// GET /api/v1/admin/orders: todos los pedidos (solo admin).
adminOrderRoutes.get('/', async (_req, res) => {
  const orders = await Order.find().sort({ createdAt: -1 }).lean()
  res.json(orders)
})
