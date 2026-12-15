# Backend PokéStore

API REST de la tienda de cartas Pokémon **PokéStore**. Gestiona el catálogo de cartas, el registro e inicio de sesión de usuarios con JWT, y un panel de administración para gestionar cartas y usuarios.

El frontend (React + Vite) está en un repositorio aparte y consume esta API. En producción, el frontend se despliega en **Vercel** y este backend en **Render**.

## Links

### Producción

| Qué | URL |
|---|---|
| Tienda (frontend, Vercel) | https://poke-page-react.vercel.app/ |
| Panel de administración | https://poke-page-react.vercel.app/admin |
| Backend (Render) | https://backend-pokepage.onrender.com/ |
| Base de la API | https://backend-pokepage.onrender.com/api/v1 |
| Documentación Swagger | https://backend-pokepage.onrender.com/api-docs |
| Ejemplo: catálogo de cartas | https://backend-pokepage.onrender.com/api/v1/cards |

> Render apaga el backend cuando no recibe tráfico. La primera petición después de un rato puede tardar entre 30 y 60 segundos mientras el servidor vuelve a arrancar.

### Desarrollo local

| Qué | URL |
|---|---|
| Tienda (frontend, `npm run dev` en el repositorio del front) | http://localhost:5173 |
| Backend (`npm run dev` en este repositorio) | http://localhost:3000 |
| Base de la API | http://localhost:3000/api/v1 |
| Documentación Swagger | http://localhost:3000/api-docs |

La URL raíz del backend (`/`) no tiene contenido. Para probar la API usa `/api/v1/...` o Swagger.

## Tecnologías

- **Node.js** + **TypeScript** (módulos ES)
- **Express 5**
- **MongoDB Atlas** con **Mongoose**
- **JSON Web Tokens** (`jsonwebtoken`) para la autenticación
- **scrypt** (`node:crypto`) para el hash de contraseñas
- **Swagger UI** (OpenAPI 3) para la documentación de la API

## Requisitos

- Node.js 20 o superior
- Una base de datos MongoDB (por ejemplo, un clúster de MongoDB Atlas). El endpoint de restablecer el catálogo usa transacciones, así que MongoDB debe ejecutarse como *replica set* (Atlas ya lo hace).

## Instalación

```bash
git clone <url-del-repositorio>
cd backend-pokepage
npm install
```

Copia el archivo de ejemplo de variables de entorno y complétalo:

```bash
cp .env.example .env
```

| Variable | Obligatoria | Descripción |
|---|---|---|
| `PORT` | No | Puerto del servidor. Por defecto, `3000`. Render lo define automáticamente. |
| `JWT_SECRET` | Sí | Clave con la que se firman los tokens. Usa una cadena larga y aleatoria. |
| `MONGO_URI` | Sí | Cadena de conexión a MongoDB. |
| `FRONTEND_URL` | No | Orígenes permitidos por CORS, separados por coma. Por defecto, `http://localhost:5173`. |
| `POKESTORE_ADMIN_PASSWORD` | No | Contraseña de la cuenta `admin@pokestore.cl`. En producción, si no se define, esa cuenta no se crea. |
| `NODE_ENV` | No | Con `production` no se crean las cuentas de desarrollo. |

El servidor no arranca si faltan `JWT_SECRET` o `MONGO_URI`.

## Scripts

| Comando | Descripción |
|---|---|
| `npm run dev` | Inicia el servidor en modo desarrollo y lo recarga al guardar cambios (`tsx watch`). |
| `npm run build` | Compila TypeScript a JavaScript en `dist/`. |
| `npm start` | Ejecuta la versión compilada (`dist/index.js`). |
| `npm run seed` | Carga las cartas y cuentas iniciales que falten en MongoDB (desarrollo). |
| `npm run seed:prod` | Igual que `seed`, pero sobre la versión compilada (después de `npm run build`). |

Al iniciar, el servidor se conecta a MongoDB, crea las cuentas iniciales que no existan y queda escuchando en `http://localhost:3000`.

La migración (`seed`) se puede ejecutar varias veces: solo inserta lo que falta y no modifica ni borra cartas o cuentas existentes.

## Estructura del proyecto

```
src/
├── index.ts                  # Punto de entrada: Express, CORS, rutas, Swagger y conexión a MongoDB
├── config.ts                 # Lectura y validación de variables de entorno
├── originalCards.ts          # Catálogo inicial de cartas (se usa en el seed y al restablecer)
├── middlewares/
│   ├── requireSession.ts     # Verificación de JWT + cuenta activa (requireSession) y rol admin (requireAdmin)
│   ├── errorHandler.ts       # Respuestas de error { error } para toda la API
│   └── validarTokenMiddleware.ts   # Verificación de JWT para /api/v1/test
├── migrations/
│   └── seed.ts               # Carga de datos iniciales (cartas y cuentas)
├── models/
│   ├── account.model.ts      # Cuentas de usuario (colección storeaccounts)
│   ├── card.model.ts         # Cartas (colección cards)
│   └── order.model.ts        # Pedidos (colección orders)
├── repositories/
│   └── usersRepository.ts    # Usuarios semilla
├── routes/
│   ├── storeRoutes.ts        # Autenticación, perfil y administración
│   ├── cardRoutes.ts         # Catálogo público y CRUD de cartas (admin)
│   ├── orderRoutes.ts        # Pedidos del usuario y listado para el admin
│   └── testRoutes.ts         # Ruta protegida de prueba
├── services/
│   └── accounts.ts           # Hash de contraseñas, creación de sesiones y cuentas iniciales
└── types/                    # Tipos compartidos y extensión de Request de Express
swagger-output.json           # Especificación OpenAPI que sirve /api-docs
postman/                      # Colección y entornos (local y producción) de Postman
```

## Endpoints del backend

Todas las rutas tienen el prefijo `/api/v1`.

### Autenticación

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| `POST` | `/auth/registro` | — | Registra un usuario. Cuerpo: `{ email, password, nombre }`. La contraseña debe tener al menos 6 caracteres. |
| `POST` | `/auth/iniciar-sesion` | — | Inicia sesión. Cuerpo: `{ email, password }`. |
| `PATCH` | `/auth/perfil` | Usuario | Cambia el nombre. Cuerpo: `{ nombre }`. |
| `POST` | `/auth/renovar` | Usuario | Entrega un token nuevo (1 hora más) a partir de uno todavía válido. |

Registro, inicio de sesión y renovación responden con:

```json
{ "email": "ash@pokestore.cl", "nombre": "Ash", "rol": "user", "token": "<jwt>" }
```

Las rutas protegidas reciben el token en la cabecera `Authorization: Bearer <token>`. Los tokens vencen en 1 hora; el frontend los renueva automáticamente con `/auth/renovar` antes de que venzan. Si un administrador bloquea o elimina una cuenta, sus tokens dejan de ser válidos de inmediato y ya no se pueden renovar.

### Pedidos (requieren sesión)

| Método | Ruta | Descripción |
|---|---|---|
| `POST` | `/orders` | Crea un pedido con el carrito. Cuerpo: `{ items: [{ id, quantity }] }`. |
| `GET` | `/orders/mine` | Lista los pedidos de la cuenta actual, del más reciente al más antiguo. |

El cliente solo envía qué cartas y cuántas: el servidor toma el nombre y el precio de MongoDB y calcula el total, así no se pueden alterar los precios desde el navegador. Cada pedido guarda una copia del nombre y del precio, para que no cambie si después se edita la carta. Responde `400` si el carrito está vacío, tiene más de 50 cartas, una cantidad está fuera de 1–99 o una carta no existe.

```json
{
  "_id": "6b1dbc0ccb802190e88a877f",
  "email": "ash@pokestore.cl",
  "items": [{ "cardId": "pikachu", "name": "Pikachu", "price": 15000, "image": "https://…", "quantity": 2 }],
  "total": 30000,
  "createdAt": "2026-12-12T21:26:36.867Z"
}
```

### Cartas (públicas)

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/cards` | Lista todas las cartas. |
| `GET` | `/cards/:id` | Obtiene una carta por su `id`. |

Una carta tiene esta forma:

```json
{ "id": "pikachu", "type": "electrico", "name": "Pikachu", "price": 15000, "image": "https://images.pokemontcg.io/base1/58.png" }
```

### Administración (requiere rol `admin`)

| Método | Ruta | Descripción |
|---|---|---|
| `POST` | `/admin/cards` | Crea una carta. Cuerpo: `{ name, type, price, image? }`. |
| `PUT` | `/admin/cards/:id` | Actualiza una carta. Mismo cuerpo que al crear. |
| `DELETE` | `/admin/cards/:id` | Elimina una carta. |
| `POST` | `/admin/cards/reset` | Reemplaza el catálogo por las cartas originales de `originalCards.ts`. |
| `GET` | `/admin/users` | Lista los usuarios no eliminados. |
| `PATCH` | `/admin/users/:email` | Bloquea o desbloquea un usuario. Cuerpo: `{ blocked: true \| false }`. |
| `DELETE` | `/admin/users/:email` | Elimina un usuario (eliminación lógica). |
| `GET` | `/admin/orders` | Lista los pedidos de todos los usuarios. |

Sin token, estas rutas responden `401`; con el token de una cuenta que no es admin, `403`.

Reglas de validación de cartas:

- `name`: obligatorio, máximo 40 caracteres.
- `type`: uno de `fuego`, `agua`, `planta`, `electrico`, `psiquico`, `normal`, `lucha`.
- `price`: entero positivo.
- `image`: opcional; si se omite se usa `/img/poke-bola.png`.

Un administrador no puede bloquearse ni eliminarse a sí mismo.

### Otras rutas

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| `GET` | `/test` | Token | Ruta protegida de prueba que devuelve los datos del token. |

### Errores

Los errores se devuelven como `{ "error": "mensaje" }` con el código HTTP correspondiente: `400` datos inválidos (incluido un cuerpo que no es JSON válido), `401` sin sesión o credenciales incorrectas, `403` sin permisos, `404` no encontrado y `409` correo ya registrado. Un solo manejador de errores ([src/middlewares/errorHandler.ts](src/middlewares/errorHandler.ts)) atiende todas las rutas de `/api`; los errores internos responden `500` con un mensaje genérico.

## Rutas del frontend

Páginas de la aplicación React y los endpoints del backend que usa cada una:

| Ruta | Página | Acceso | Endpoints que usa |
|---|---|---|---|
| `/` | Inicio con cartas destacadas | Público | `GET /cards` |
| `/cartas` | Catálogo con buscador y filtro por tipo (`?tipo=` y `?q=`) | Público | `GET /cards` |
| `/productos/:id` | Detalle de una carta y cartas relacionadas | Público | `GET /cards/:id`, `GET /cards` |
| `/nosotros` | Información de la tienda | Público | — |
| `/login` | Inicio de sesión | Público | `POST /auth/iniciar-sesion` |
| `/registro` | Crear cuenta | Público | `POST /auth/registro` |
| `/recuperar` | Recuperar contraseña (aún no disponible) | Público | — |
| `/mi-cuenta` | Datos del usuario y sus pedidos | Usuario con sesión | `PATCH /auth/perfil`, `GET /orders/mine` |
| `/admin` | Panel de administración de cartas, usuarios y pedidos | Solo `admin` | `GET /cards` y todas las rutas `/admin/*` |
| Carrito (en todas las páginas) | Confirmar pedido | Usuario con sesión | `POST /orders` |

Todas las páginas con sesión usan además `POST /auth/renovar` para renovar el token antes de que venza.

El frontend guarda la sesión (`email`, `nombre`, `rol` y `token`) en `localStorage` si se marca "Recordarme", o en `sessionStorage` si no. Envía el token en la cabecera `Authorization` de las rutas protegidas. El carrito se guarda en el navegador hasta confirmar el pedido; los pedidos se guardan en el backend.

En el frontend, la URL del backend se define con la variable `VITE_API_URL` (por defecto, `http://localhost:3000`).

## Cuentas iniciales

Al arrancar (o al ejecutar `npm run seed`), el servidor crea las cuentas que todavía no existen. Las cuentas que ya existen, incluidas las bloqueadas o eliminadas, no se modifican.

- **Administrador:** `admin@pokestore.cl`, con la contraseña de `POKESTORE_ADMIN_PASSWORD`. En desarrollo, si la variable no está definida, la contraseña es `Pokemon123!`.
- **Solo en desarrollo:**
  - `ignacio@pokestore.cl`, `bryan@pokestore.cl` y `felipe@pokestore.cl` (rol `user`), con la contraseña `123456`.
  - Los usuarios de `src/repositories/usersRepository.ts` (`@example.com`, rol `admin`). Tienen la contraseña escrita en el código, por eso no se crean con `NODE_ENV=production`.

Si esas cuentas `@example.com` ya se crearon antes en la base de producción, hay que eliminarlas a mano (desde el panel de administración o en MongoDB Atlas): este cambio evita crearlas, pero no borra las existentes.

## Documentación Swagger

La interfaz de Swagger está en `/api-docs`: https://backend-pokepage.onrender.com/api-docs en producción o http://localhost:3000/api-docs en local. Se sirve a partir de `swagger-output.json` (OpenAPI 3) y usa el mismo servidor desde el que se abre, así que "Try it out" funciona tanto en local como en producción.

Para probar las rutas protegidas:

1. Ejecuta `POST /api/v1/auth/iniciar-sesion` con una cuenta (por ejemplo, la de admin).
2. Copia el `token` de la respuesta.
3. Pulsa **Authorize** y pega el token, sin escribir `Bearer`.

## Postman

La carpeta [postman/](postman/) tiene la colección con todos los endpoints y dos entornos (`Local` y `Produccion`). Al importarla, ejecuta primero **Auth > Iniciar sesión (usuario)** y **Auth > Iniciar sesión (admin)**: guardan los tokens en las variables `token` y `adminToken`, que usan el resto de las peticiones.

`swagger-output.json` se mantiene a mano. No ejecutes `swagger.js`: es el generador antiguo y sobrescribiría el archivo con una versión desactualizada.

## Despliegue

| Parte | Plataforma | URL | Variables necesarias |
|---|---|---|---|
| Backend | Render (`npm run build` y `npm start`) | https://backend-pokepage.onrender.com | `JWT_SECRET`, `MONGO_URI`, `FRONTEND_URL=https://poke-page-react.vercel.app`, `NODE_ENV=production`, `POKESTORE_ADMIN_PASSWORD` |
| Frontend | Vercel | https://poke-page-react.vercel.app | `VITE_API_URL=https://backend-pokepage.onrender.com` (sin `/` al final) |

`VITE_API_URL` se incluye al compilar el frontend, así que después de cambiarla hay que volver a desplegar en Vercel.

## CORS

El servidor solo acepta peticiones desde los orígenes definidos en `FRONTEND_URL` (por defecto, `http://localhost:5173`). En producción debe incluir el dominio de Vercel. Para aceptar a la vez el frontend local y el desplegado:

```
FRONTEND_URL=http://localhost:5173,https://poke-page-react.vercel.app
```

Cada origen va sin rutas: `https://poke-page-react.vercel.app`, no `https://poke-page-react.vercel.app/admin`.

## Autores

- Felipe Ríos
- Bryan Burgos
- Ignacio Moya
