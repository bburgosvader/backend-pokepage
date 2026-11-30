import { Schema, model } from "mongoose";

// Forma de una carta. El frontend usa exactamente estos campos.
export interface Card {
  // Identificador propio de la carta (por ejemplo "pikachu" o un UUID).
  // Es distinto del `_id` que MongoDB agrega automáticamente: las rutas y el
  // frontend buscan siempre por `id`.
  id: string;
  type: string;
  name: string;
  price: number;
  image: string;

}

const cardSchema = new Schema<Card>(
  {
    id: { type: String, required: true },
    type: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true },
    image: { type: String, required: true },
  },
  // Nombre de colección explícito: se guarda en `cards`.
  { collection: "cards" }
);

export const CardModel = model<Card>("Card", cardSchema);
