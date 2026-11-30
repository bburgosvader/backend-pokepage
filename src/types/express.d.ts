import { JwtPayload } from "./user.js";

// Extiende el tipo Request de Express para que TypeScript acepte `req.user`,
// que completa el middleware validarToken.
declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}
