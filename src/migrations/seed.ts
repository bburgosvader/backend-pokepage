// Migración de datos iniciales: puebla las colecciones `cards` y `storeaccounts`.
//
// Uso:
//   npm run seed        (desarrollo, con tsx)
//   npm run seed:prod   (después de `npm run build`)
//
// Es idempotente: se puede ejecutar varias veces. Solo inserta las cartas y
// cuentas que faltan, sin modificar ni borrar las que ya existen.
import mongoose from "mongoose";
import { config } from "../config.js";
import { CardModel } from "../models/card.model.js";
import { Account } from "../models/account.model.js";
import { products } from "../originalCards.js";
import { initializeAccounts } from "../services/accounts.js";

async function seedCards() {
  const result = await CardModel.bulkWrite(
    products.map(card => ({
      updateOne: {
        filter: { id: card.id },
        update: { $setOnInsert: card },
        upsert: true,
      },
    }))
  );
  console.log(`🃏 Cartas: ${result.upsertedCount} insertadas, ${products.length - result.upsertedCount} ya existían`);
}

async function seedAccounts() {
  const before = await Account.countDocuments();
  await initializeAccounts();
  const after = await Account.countDocuments();
  console.log(`👤 Cuentas: ${after - before} insertadas, ${after} en total`);
}

try {
  await mongoose.connect(config.mongoUri);
  console.log("✅ Conectado a MongoDB");
  await seedCards();
  await seedAccounts();
  console.log("🌱 Migración completada");
} catch (error) {
  console.error("❌ Error en la migración:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
