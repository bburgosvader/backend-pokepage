
// Ruta de prueba: GET /api/v1/test
// Sirve para comprobar que un token funciona: devuelve los datos que contiene.
import express from "express";
import { validarToken } from '../middlewares/validarTokenMiddleware.js';

// Creación del router
const router = express.Router();
// Configuiramos que el router use el middleware
// para revisar el token en todas las rutas
router.use(validarToken)

router.get("", (req, res) => {
  // req.user lo completó validarToken con el contenido del token.
  res.json({ message: "Ruta protegida, acceso concedido", user: req.user });
})

export default router;
