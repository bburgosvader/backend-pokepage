import { Schema, model } from 'mongoose'

// Modelo de las cuentas de usuario.
//
// Mongoose deriva el nombre de la colección del nombre del modelo: 'StoreAccount'
// se guarda en la colección `storeaccounts` (minúsculas y en plural).
//
// Nunca se guarda la contraseña: solo `passwordHash` (ver services/accounts.ts).
const accountSchema = new Schema({
  // `unique` crea un índice único en MongoDB (se construye con Account.init()
  // al arrancar). Si dos registros llegan a la vez con el mismo correo, MongoDB
  // rechaza el segundo con el error 11000, que storeRoutes traduce a un 409.
  email: { type: String, unique: true, required: true },
  nombre: { type: String, required: true },
  // Formato "salt:hash" en hexadecimal, generado con scrypt.
  passwordHash: { type: String, required: true },
  // 'user' o 'admin'. Se incluye en el token y se revisa en las rutas /admin.
  rol: { type: String, default: 'user' },
  // Eliminación lógica: la cuenta queda en la base de datos pero no puede iniciar sesión.
  deleted: { type: Boolean, default: false },
  blocked: { type: Boolean, default: false },
  // Cambiar la versión invalida los tokens emitidos antes de un bloqueo.
  // El token guarda la versión en el claim `v`; requireSession solo acepta el
  // token si coincide con la versión actual de la cuenta.
  version: { type: Number, default: 0 }
})

export const Account = model('StoreAccount', accountSchema)
