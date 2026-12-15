import { Schema, Types, model } from 'mongoose'

// Pedido de un usuario. Se guarda una copia del nombre y del precio de cada carta
// al momento de la compra, para que el pedido no cambie si después se edita o
// elimina la carta del catálogo.
const orderItemSchema = new Schema(
  {
    cardId: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true },
    image: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false }
)

const orderSchema = new Schema(
  {
    // Cuenta que hizo el pedido (referencia a la colección storeaccounts).
    account: { type: Types.ObjectId, ref: 'StoreAccount', required: true, index: true },
    email: { type: String, required: true },
    items: { type: [orderItemSchema], required: true },
    // Lo calcula el servidor con los precios de la base de datos.
    total: { type: Number, required: true },
  },
  // timestamps agrega createdAt (fecha del pedido) y updatedAt.
  { collection: 'orders', timestamps: true }
)

export const Order = model('Order', orderSchema)
