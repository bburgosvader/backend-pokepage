# Backend PokéStore

API REST de la tienda de cartas Pokémon **PokéStore**. Gestiona el catálogo de cartas, el registro e inicio de sesión de usuarios con JWT, y un panel de administración para gestionar cartas y usuarios. Funciona junto al frontend, que se sirve en `http://localhost:5173`.

## Tecnologías

- **Node.js** + **TypeScript** (módulos ES)
- **Express 5**
- **MongoDB Atlas** con **Mongoose**
- **JSON Web Tokens** (`jsonwebtoken`) para la autenticación
- **scrypt** (`node:crypto`) para el hash de contraseñas
- **Swagger UI** para la documentación de la API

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
| `PORT` | No | Puerto del servidor. Por defecto, `3000`. |
| `JWT_SECRET` | Sí | Clave con la que se firman los tokens. Usa una cadena larga y aleatoria. |
| `MONGO_URI` | Sí | Cadena de conexión a MongoDB. |
| `POKESTORE_ADMIN_PASSWORD` | No | Contraseña de la cuenta `admin@pokestore.cl`. En producción, si no se define, esa cuenta no se crea. |
| `NODE_ENV` | No | Con `production` no se crean las cuentas de desarrollo. |

El servidor no arranca si faltan `JWT_SECRET` o `MONGO_URI`.

## Scripts

| Comando | Descripción |
|---|---|
| `npm run dev` | Inicia el servidor en modo desarrollo y lo recarga al guardar cambios (`tsx watch`). |
| `npm run build` | Compila TypeScript a JavaScript en `dist/`. |
| `npm start` | Ejecuta la versión compilada (`dist/index.js`). |

Al iniciar, el servidor se conecta a MongoDB, crea las cuentas iniciales que no existan y queda escuchando en `http://localhost:3000`.

## Estructura del proyecto

```
src/
├── index.ts                  # Punto de entrada: Express, CORS, rutas, Swagger y conexión a MongoDB
├── config.ts                 # Lectura y validación de variables de entorno
├── originalCards.ts          # Catálogo inicial de cartas (se usa al restablecer)
├── middlewares/
│   └── validarTokenMiddleware.ts   # Verificación de JWT para /api/v1/test
├── models/                   # Esquemas de Mongoose: cuentas, cartas y películas
├── repositories/
│   └── usersRepository.ts    # Usuarios semilla
├── routes/
│   ├── storeRoutes.ts        # Autenticación, perfil y administración
│   ├── cardRoutes.ts         # Catálogo público y CRUD de cartas (admin)
│   ├── movieRoutes.ts        # Consulta de películas
│   └── testRoutes.ts         # Ruta protegida de prueba
├── services/
│   └── accounts.ts           # Hash de contraseñas, creación de sesiones y cuentas iniciales
└── types/                    # Tipos compartidos y extensión de Request de Express
```

## Endpoints

Todas las rutas tienen el prefijo `/api/v1`.

### Autenticación

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| `POST` | `/auth/registro` | — | Registra un usuario. Cuerpo: `{ email, password, nombre }`. La contraseña debe tener al menos 6 caracteres. |
| `POST` | `/auth/iniciar-sesion` | — | Inicia sesión. Cuerpo: `{ email, password }`. |
| `PATCH` | `/auth/perfil` | Usuario | Cambia el nombre. Cuerpo: `{ nombre }`. |

Registro e inicio de sesión responden con:

```json
{ "email": "ash@pokestore.cl", "nombre": "Ash", "rol": "user", "token": "<jwt>" }
```

Las rutas protegidas reciben el token en la cabecera `Authorization: Bearer <token>`. Los tokens vencen en 1 hora. Si un administrador bloquea o elimina una cuenta, sus tokens dejan de ser válidos de inmediato.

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

Reglas de validación de cartas:

- `name`: obligatorio, máximo 40 caracteres.
- `type`: uno de `fuego`, `agua`, `planta`, `electrico`, `psiquico`, `normal`, `lucha`.
- `price`: entero positivo.
- `image`: opcional; si se omite se usa `/img/poke-bola.png`.

Un administrador no puede bloquearse ni eliminarse a sí mismo.

### Otras rutas

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| `GET` | `/movies?limit=10&title=matrix` | — | Lista películas (máximo 50), con filtro opcional por título. |
| `GET` | `/movies/:id` | — | Obtiene una película por su `_id`. |
| `GET` | `/test` | Token | Ruta protegida de prueba que devuelve los datos del token. |

### Errores

Los errores se devuelven como `{ "error": "mensaje" }` con el código HTTP correspondiente: `400` datos inválidos, `401` sin sesión o credenciales incorrectas, `403` sin permisos, `404` no encontrado y `409` correo ya registrado.

## Cuentas iniciales

Al arrancar, el servidor crea las cuentas que todavía no existen. Las cuentas que ya existen, incluidas las bloqueadas o eliminadas, no se modifican.

- **Siempre:** los usuarios definidos en `src/repositories/usersRepository.ts`.
- **Administrador:** `admin@pokestore.cl`, con la contraseña de `POKESTORE_ADMIN_PASSWORD`. En desarrollo, si la variable no está definida, la contraseña es `Pokemon123!`.
- **Solo en desarrollo:** `ignacio@pokestore.cl`, `bryan@pokestore.cl` y `felipe@pokestore.cl`, con la contraseña `123456`.

## Documentación Swagger

La interfaz de Swagger está disponible en `http://localhost:3000/api-docs` y se genera a partir de `swagger-output.json`.

> **Nota:** `swagger-output.json` está desactualizado (solo documenta `/api/v1/auth/login`, que ya no existe), y el script `npm run swagger` apunta a `swagger.ts` mientras que el archivo se llama `swagger.js`. Usa la tabla de endpoints de este README como referencia.

## CORS

El servidor solo acepta peticiones desde `http://localhost:5173`, el origen del frontend en desarrollo. Para otro origen, cambia la configuración de `cors` en `src/index.ts`.

## Autores

- Felipe Ríos
- Bryan Burgos
- Ignacio Moya
