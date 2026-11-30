# Guía: conexión a MongoDB y autenticación de usuarios

Esta guía explica cómo el backend de PokéStore se conecta a la base de datos, cómo registra e identifica a los usuarios y cómo protege las rutas. También cubre la comunicación con el frontend (CORS y formato de las respuestas).

Para instalar, ver los endpoints o desplegar, consulta el [README](../README.md). La guía equivalente del frontend está en el repositorio `poke-page-react`, en `docs/GUIA-CONEXION-BACKEND.md`.

## Índice

1. [Visión general](#1-visión-general)
2. [Variables de entorno](#2-variables-de-entorno)
3. [Conexión a MongoDB](#3-conexión-a-mongodb)
4. [Modelos y colecciones](#4-modelos-y-colecciones)
5. [Cuentas iniciales y migración](#5-cuentas-iniciales-y-migración)
6. [Contraseñas: hash con scrypt](#6-contraseñas-hash-con-scrypt)
7. [Registro e inicio de sesión](#7-registro-e-inicio-de-sesión)
8. [El token JWT](#8-el-token-jwt)
9. [Rutas protegidas: `requireSession`](#9-rutas-protegidas-requiresession)
10. [Rutas de administrador](#10-rutas-de-administrador)
11. [Bloquear o eliminar una cuenta invalida sus tokens](#11-bloquear-o-eliminar-una-cuenta-invalida-sus-tokens)
12. [El middleware `validarToken` y la ruta `/test`](#12-el-middleware-validartoken-y-la-ruta-test)
13. [CORS: cómo se comunica con el frontend](#13-cors-cómo-se-comunica-con-el-frontend)
14. [Manejo de errores](#14-manejo-de-errores)
15. [Probar la autenticación a mano](#15-probar-la-autenticación-a-mano)
16. [Limitaciones conocidas](#16-limitaciones-conocidas)

---

## 1. Visión general

```mermaid
flowchart LR
  F["Frontend React<br/>(Vercel / localhost:5173)"] -- "HTTP + JSON<br/>Authorization: Bearer &lt;token&gt;" --> B["Backend Express<br/>(Render / localhost:3000)"]
  B -- "Mongoose" --> M[("MongoDB Atlas<br/>cards · storeaccounts")]
```

- El frontend nunca habla con MongoDB: todo pasa por la API REST en `/api/v1`.
- El backend no guarda sesiones. Al iniciar sesión entrega un **JWT** firmado; el frontend lo guarda y lo envía en cada petición protegida.
- En cada petición protegida, el backend verifica la firma del token **y** consulta MongoDB para confirmar que la cuenta sigue activa.

Archivos principales:

| Archivo | Qué hace |
|---|---|
| [src/config.ts](../src/config.ts) | Lee y valida las variables de entorno. |
| [src/index.ts](../src/index.ts) | Arma Express (JSON, CORS, rutas, Swagger), se conecta a MongoDB y arranca el servidor. |
| [src/models/account.model.ts](../src/models/account.model.ts) | Esquema de las cuentas. |
| [src/models/card.model.ts](../src/models/card.model.ts) | Esquema de las cartas. |
| [src/services/accounts.ts](../src/services/accounts.ts) | Hash de contraseñas, creación del JWT y cuentas iniciales. |
| [src/routes/storeRoutes.ts](../src/routes/storeRoutes.ts) | Registro, login, perfil, middleware `requireSession` y rutas `/admin`. |
| [src/routes/cardRoutes.ts](../src/routes/cardRoutes.ts) | Catálogo público y CRUD de cartas para el admin. |
| [src/migrations/seed.ts](../src/migrations/seed.ts) | Carga inicial de cartas y cuentas (`npm run seed`). |

## 2. Variables de entorno

[src/config.ts](../src/config.ts) carga el archivo `.env` con `dotenv` y expone un objeto `config`. El resto del código usa `config` y no lee `process.env` directamente.

| Variable | Uso en el código |
|---|---|
| `MONGO_URI` | `mongoose.connect(config.mongoUri)` en `index.ts`. **Obligatoria.** |
| `JWT_SECRET` | `jwt.sign` y `jwt.verify`. **Obligatoria.** |
| `FRONTEND_URL` | Lista de orígenes permitidos por CORS. |
| `PORT` | Puerto del servidor (por defecto `3000`). |
| `NODE_ENV` | Con `production` no se crean las cuentas de desarrollo. |
| `POKESTORE_ADMIN_PASSWORD` | Contraseña de `admin@pokestore.cl`. |

La función `required` ([config.ts:15](../src/config.ts#L15)) lanza un error si falta `MONGO_URI` o `JWT_SECRET`. Como `config` se crea al importar el módulo, el servidor se detiene **al arrancar** con el mensaje `Falta la variable de entorno ...`, y no más tarde con un error confuso.

El archivo `.env` está en `.gitignore`: las credenciales de la base de datos y la clave del JWT no se suben al repositorio. En Render se configuran en el panel del servicio.

## 3. Conexión a MongoDB

El arranque está en `startServer` ([index.ts:48-70](../src/index.ts#L48-L70)):

```mermaid
sequenceDiagram
  participant N as Node (npm run dev / start)
  participant C as config.ts
  participant I as index.ts
  participant DB as MongoDB Atlas
  N->>C: import config
  C-->>N: error y fin si faltan MONGO_URI o JWT_SECRET
  N->>I: crear app Express (JSON, CORS, rutas, Swagger)
  I->>DB: mongoose.connect(MONGO_URI)
  alt conexión correcta
    DB-->>I: conectado
    I->>DB: initializeAccounts() (índices + cuentas que falten)
    I->>I: app.listen(PORT)
  else error
    I->>N: console.error + process.exit(1)
  end
```

Puntos importantes:

- **La conexión se abre una sola vez.** `mongoose.connect` crea un *pool* de conexiones que comparten todos los modelos. Las rutas usan `Account` o `CardModel` directamente, sin abrir conexiones propias.
- **El servidor no escucha hasta que la base de datos está lista.** `app.listen` se llama después de `mongoose.connect` e `initializeAccounts`. Así ninguna petición llega sin base de datos.
- **Si la conexión falla, el proceso termina con código 1.** Las causas más comunes son una URI mal escrita, una contraseña incorrecta o que la IP del servidor no esté permitida en *Network Access* de Atlas.
- **La base de datos se elige en la URI**: `mongodb+srv://usuario:contraseña@cluster.mongodb.net/<base_de_datos>`.
- **Transacciones**: `POST /admin/cards/reset` borra y vuelve a insertar el catálogo dentro de una transacción ([cardRoutes.ts:78](../src/routes/cardRoutes.ts#L78)). Si la inserción falla, el borrado se deshace. Esto requiere un *replica set*; los clústeres de Atlas lo son.

## 4. Modelos y colecciones

| Modelo | Colección | Archivo |
|---|---|---|
| `Account` (nombre `StoreAccount`) | `storeaccounts` | [account.model.ts](../src/models/account.model.ts) |
| `CardModel` (nombre `Card`) | `cards` (fijado con `collection`) | [card.model.ts](../src/models/card.model.ts) |

Mongoose pone el nombre del modelo en minúsculas y en plural para nombrar la colección, por eso `StoreAccount` se guarda en `storeaccounts`.

Campos de una cuenta:

| Campo | Tipo | Para qué sirve |
|---|---|---|
| `email` | String, **único** | Identifica la cuenta al iniciar sesión. Se guarda en minúsculas. |
| `nombre` | String | Nombre visible. |
| `passwordHash` | String | `salt:hash` generado con scrypt. Nunca se guarda la contraseña. |
| `rol` | `'user'` (por defecto) o `'admin'` | Permisos. |
| `blocked` | Boolean | Cuenta bloqueada por un admin. |
| `deleted` | Boolean | Eliminación lógica: el documento sigue en la base de datos. |
| `version` | Number | Se incrementa al bloquear o eliminar; invalida los tokens anteriores (sección 11). |

El índice único de `email` se crea con `Account.init()` ([accounts.ts:67](../src/services/accounts.ts#L67)). Si dos registros con el mismo correo llegan a la vez, MongoDB rechaza el segundo con el error `11000` y el manejador de errores responde `409`.

Las cartas tienen un campo `id` propio (`"pikachu"` o un UUID) además del `_id` de MongoDB. Las rutas y el frontend buscan siempre por `id`.

## 5. Cuentas iniciales y migración

`initializeAccounts` ([accounts.ts:64](../src/services/accounts.ts#L64)) se ejecuta al arrancar el servidor y en `npm run seed`. Crea las cuentas que faltan:

| Cuentas | Entorno | Rol |
|---|---|---|
| `felipe@example.com`, `bryan@example.com`, `ignacio@example.com` (de [usersRepository.ts](../src/repositories/usersRepository.ts)) | Todos | `admin` |
| `admin@pokestore.cl` | Desarrollo (contraseña `Pokemon123!`) o producción si se define `POKESTORE_ADMIN_PASSWORD` | `admin` |
| `ignacio@pokestore.cl`, `bryan@pokestore.cl`, `felipe@pokestore.cl` (contraseña `123456`) | Solo desarrollo | `user` |

Si una cuenta ya existe no se toca, aunque esté bloqueada o eliminada. Por eso un usuario eliminado desde el panel no reaparece al reiniciar el servidor.

`npm run seed` ([seed.ts](../src/migrations/seed.ts)) se conecta a MongoDB, inserta las cartas de `originalCards.ts` que falten y llama a `initializeAccounts`. Se puede ejecutar varias veces sin duplicar datos.

## 6. Contraseñas: hash con scrypt

Las contraseñas nunca se guardan en texto plano. [accounts.ts:21-35](../src/services/accounts.ts#L21-L35):

```ts
// Registro: se genera un salt aleatorio y se guarda "salt:hash"
hashPassword('123456')  // → "9f2c...e1:5ab8...77"

// Login: se toma el salt guardado, se recalcula y se compara
matchesPassword('123456', cuenta.passwordHash)  // → true / false
```

- **Salt aleatorio (16 bytes) por contraseña**: dos usuarios con la misma contraseña obtienen hashes distintos.
- **scrypt** es lento a propósito, lo que encarece los ataques de fuerza bruta si alguien obtiene la base de datos.
- **`timingSafeEqual`** compara en tiempo constante, para que no se pueda deducir el hash midiendo cuánto tarda la respuesta.

Se usa `node:crypto`, incluido en Node, así que no hace falta instalar `bcrypt`.

## 7. Registro e inicio de sesión

Ambas rutas están en [storeRoutes.ts](../src/routes/storeRoutes.ts) y responden lo mismo cuando todo va bien:

```json
{ "email": "ash@pokestore.cl", "nombre": "Ash", "rol": "user", "token": "eyJhbGciOi..." }
```

### `POST /api/v1/auth/registro` ([storeRoutes.ts:32](../src/routes/storeRoutes.ts#L32))

1. `credentials()` valida el correo (formato, máximo 254 caracteres) y lo pasa a minúsculas. Si no es válido → `400`.
2. Exige un `nombre` (máximo 60) y una contraseña de al menos 6 caracteres → si no, `400`.
3. Si el correo ya existe, o es `admin@pokestore.cl` (reservado) → `409`.
4. Guarda la cuenta con el hash de la contraseña. El rol siempre es `user`: no se lee del cuerpo, así nadie puede registrarse como admin.
5. Responde con una sesión nueva (el usuario queda con la sesión iniciada).

### `POST /api/v1/auth/iniciar-sesion` ([storeRoutes.ts:57](../src/routes/storeRoutes.ts#L57))

1. Valida el correo y la contraseña con `credentials()`.
2. Busca la cuenta con `deleted: false, blocked: false`. Una cuenta bloqueada o eliminada no se encuentra.
3. Compara la contraseña con `matchesPassword`.
4. Si falla cualquiera de los dos pasos anteriores → `401 { "error": "Credenciales inválidas" }`. El mensaje es el mismo en ambos casos para no revelar qué correos existen.
5. Si todo está bien → responde con `createSession(account)`.

```mermaid
sequenceDiagram
  participant F as Frontend
  participant R as storeRoutes.ts
  participant S as services/accounts.ts
  participant DB as MongoDB
  F->>R: POST /api/v1/auth/iniciar-sesion { email, password }
  R->>R: credentials() → 400 si el formato no es válido
  R->>DB: Account.findOne({ email, deleted:false, blocked:false })
  DB-->>R: cuenta o null
  R->>S: matchesPassword(password, passwordHash)
  alt cuenta y contraseña correctas
    R->>S: createSession(cuenta)
    S-->>R: { email, nombre, rol, token }
    R-->>F: 200 + sesión
  else
    R-->>F: 401 { error: "Credenciales inválidas" }
  end
```

## 8. El token JWT

`createSession` ([accounts.ts:53](../src/services/accounts.ts#L53)) firma el token:

```ts
jwt.sign({ email, rol, v: account.version }, config.jwtSecret, {
  subject: String(account._id),  // claim "sub"
  expiresIn: '1h'                // claim "exp"
})
```

Un token decodificado se ve así:

```json
{
  "email": "ash@pokestore.cl",
  "rol": "user",
  "v": 0,
  "sub": "665f1c2e9b1d8a0012345678",
  "iat": 1764500000,
  "exp": 1764503600
}
```

| Claim | Significado |
|---|---|
| `sub` | `_id` de la cuenta en MongoDB. Con él se busca la cuenta en cada petición. |
| `email`, `rol` | Datos informativos (el frontend los recibe aparte en la respuesta). |
| `v` | Versión de la cuenta al momento de emitir el token. |
| `iat`, `exp` | Emisión y vencimiento (1 hora después). |

Un JWT tiene tres partes separadas por puntos: `cabecera.contenido.firma`. El contenido **no está cifrado**, solo codificado en Base64: cualquiera puede leerlo (por ejemplo en jwt.io). Por eso no contiene la contraseña. Lo que no se puede hacer sin `JWT_SECRET` es **modificarlo**: si se cambia un solo carácter, la firma deja de coincidir y `jwt.verify` lo rechaza. Así, un usuario no puede editar su token para cambiar `rol` a `admin`.

## 9. Rutas protegidas: `requireSession`

`requireSession` ([storeRoutes.ts:87](../src/routes/storeRoutes.ts#L87)) es el middleware que protege `PATCH /auth/perfil` y todo `/admin/*`. El frontend debe enviar:

```
Authorization: Bearer eyJhbGciOi...
```

Pasos:

1. Quita el prefijo `Bearer ` de la cabecera.
2. `jwt.verify(token, JWT_SECRET)` comprueba la firma y el vencimiento. Si falta el token, está alterado o venció → `401 "Inicia sesión nuevamente."`.
3. Comprueba que `sub` sea un ObjectId válido → si no, `401`.
4. Busca en MongoDB una cuenta con ese `_id`, `blocked: false`, `deleted: false` y `version` igual al claim `v` → si no existe, `401 "Sesión inválida."`.
5. Guarda la cuenta en `res.locals.account` y llama a `next()`.

```mermaid
flowchart TD
  A["Petición con Authorization: Bearer token"] --> B{"jwt.verify<br/>¿firma válida y no vencido?"}
  B -- no --> X1["401 Inicia sesión nuevamente."]
  B -- sí --> C{"¿sub es un ObjectId?"}
  C -- no --> X1
  C -- sí --> D{"MongoDB: cuenta con _id = sub,<br/>no bloqueada, no eliminada,<br/>version = v"}
  D -- no existe --> X2["401 Sesión inválida."]
  D -- existe --> E["res.locals.account = cuenta<br/>next()"]
```

**¿Por qué consultar MongoDB si el token ya está firmado?** La firma solo demuestra que el servidor emitió el token, no que la cuenta siga activa. Sin la consulta, un usuario bloqueado podría seguir usando su token durante la hora que le queda. La consulta cuesta una lectura por petición, pero permite bloquear al instante.

Las rutas siguientes usan `res.locals.account` (los datos actuales de la base de datos), no el contenido del token. Por ejemplo, `PATCH /auth/perfil` actualiza la cuenta con `_id: res.locals.account._id`: un usuario solo puede cambiar su propio nombre.

## 10. Rutas de administrador

[storeRoutes.ts:137](../src/routes/storeRoutes.ts#L137):

```ts
router.use('/admin', requireSession, (_req, res, next) => {
  if (res.locals.account.rol !== 'admin') → 403 "Acceso restringido."
  next()
})
```

Todo lo que empieza por `/api/v1/admin` pasa por dos filtros:

| Situación | Respuesta |
|---|---|
| Sin token, token alterado o vencido, cuenta bloqueada | `401` (lo responde `requireSession`) |
| Token válido de una cuenta con rol `user` | `403` |
| Token válido de una cuenta `admin` | Continúa a la ruta |

El rol se toma de la cuenta en MongoDB, no del token. Si un admin pasa a ser `user` en la base de datos, pierde el acceso en la siguiente petición.

Las rutas de cartas para el admin están en `adminCardRoutes` ([cardRoutes.ts](../src/routes/cardRoutes.ts)) y se montan en `/admin/cards` **después** de este filtro ([storeRoutes.ts:145](../src/routes/storeRoutes.ts#L145)), así que no necesitan comprobar nada por su cuenta.

Además, un admin no puede bloquearse ni eliminarse a sí mismo (`400`).

## 11. Bloquear o eliminar una cuenta invalida sus tokens

Los JWT no se pueden "borrar": son válidos hasta que vencen. Para cortar el acceso de inmediato se usa el campo `version`:

1. Al iniciar sesión, el token guarda `v = account.version` (por ejemplo, `0`).
2. Un admin bloquea la cuenta: `$set: { blocked: true }, $inc: { version: 1 }` → `version` pasa a `1`.
3. En la siguiente petición, `requireSession` busca `{ _id, blocked: false, deleted: false, version: 0 }` y no encuentra nada → `401`.
4. Si el admin la desbloquea, `version` pasa a `2`. El token antiguo (`v: 0`) sigue sin servir: el usuario debe volver a iniciar sesión.

La eliminación (`DELETE /admin/users/:email`) es lógica: marca `deleted: true, blocked: true` e incrementa `version`. El documento se conserva para que `initializeAccounts` no vuelva a crear la cuenta al reiniciar.

## 12. El middleware `validarToken` y la ruta `/test`

Existen **dos** middlewares que verifican JWT. Es fácil confundirlos:

| | `requireSession` | `validarToken` |
|---|---|---|
| Archivo | [storeRoutes.ts](../src/routes/storeRoutes.ts#L87) | [validarTokenMiddleware.ts](../src/middlewares/validarTokenMiddleware.ts) |
| Protege | `/auth/perfil`, `/admin/*` | Solo `GET /api/v1/test` |
| Token inválido o vencido | `401` | `403` |
| ¿Consulta MongoDB? | Sí (bloqueo, eliminación, versión) | No |
| Dónde deja los datos | `res.locals.account` (documento de MongoDB) | `req.user` (contenido del token) |
| Formato del error | `{ "error": "..." }` | `{ "message": "..." }` |

`validarToken` es la primera versión, de cuando los usuarios estaban en memoria. Se conserva como ejemplo: `GET /api/v1/test` devuelve el contenido del token, útil para comprobar qué trae. Las rutas reales de la tienda usan `requireSession`.

## 13. CORS: cómo se comunica con el frontend

El frontend y el backend están en orígenes distintos (por ejemplo, `https://poke-page-react.vercel.app` y `https://backend-pokepage.onrender.com`). El navegador bloquea las respuestas de otro origen salvo que el servidor lo autorice con cabeceras CORS.

[index.ts:32](../src/index.ts#L32):

```ts
app.use(cors({ origin: config.frontendUrls }))
```

- Solo se aceptan los orígenes de `FRONTEND_URL`. Con otro origen, el navegador no deja que el frontend lea la respuesta.
- Cuando el frontend envía `Authorization` o `Content-Type: application/json`, el navegador primero hace una petición `OPTIONS` (*preflight*). El paquete `cors` la responde automáticamente.
- CORS solo lo aplican los navegadores. Swagger (abierto desde el mismo servidor), `curl` o Postman no se ven afectados.

Las dos variables deben apuntarse mutuamente:

| Dónde | Variable | Valor en producción |
|---|---|---|
| Backend (Render) | `FRONTEND_URL` | `https://poke-page-react.vercel.app` |
| Frontend (Vercel) | `VITE_API_URL` | `https://backend-pokepage.onrender.com` |

Si el login funciona en local pero en producción aparece en la consola del navegador un error del tipo *blocked by CORS policy*, casi siempre falta el dominio del frontend en `FRONTEND_URL` (o sobra una ruta como `/admin`).

## 14. Manejo de errores

`handleError` ([storeRoutes.ts:185](../src/routes/storeRoutes.ts#L185)) atiende los errores de las rutas de `storeRoutes.ts`, incluidas las de `adminCardRoutes`:

- Error `11000` de MongoDB (correo duplicado) → `409`.
- Errores con `status` menor que 500 (los que lanzan `credentials()` y `readCard()`) → ese código y su mensaje.
- Cualquier otro → `500 "No se pudo completar la operación."`, sin detalles internos.

Express 5 envía al manejador de errores también los errores lanzados dentro de funciones `async`, por eso las rutas no necesitan `try/catch`.

Las rutas públicas de cartas (`/api/v1/cards`) y la ruta `/test` no pasan por `handleError`. Si fallan (por ejemplo, si se cae la conexión a MongoDB), responde el manejador por defecto de Express con un `500` en HTML.

## 15. Probar la autenticación a mano

Con el servidor en marcha (`npm run dev`):

```bash
# 1. Iniciar sesión y copiar el token de la respuesta
curl -s -X POST http://localhost:3000/api/v1/auth/iniciar-sesion \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@pokestore.cl","password":"Pokemon123!"}'

# 2. Usar el token en una ruta protegida
curl -s http://localhost:3000/api/v1/admin/users \
  -H "Authorization: Bearer <token>"

# 3. Sin token → 401
curl -s -i http://localhost:3000/api/v1/admin/users

# 4. Con el token de un usuario normal (ignacio@pokestore.cl / 123456) → 403
```

También se puede usar Swagger en `http://localhost:3000/api-docs`: iniciar sesión, copiar el token, pulsar **Authorize** y pegarlo sin escribir `Bearer`.

Para ver qué contiene un token: `GET /api/v1/test` con la cabecera `Authorization`.

## 16. Limitaciones conocidas

Aspectos que conviene conocer (por ejemplo, si se preguntan en la evaluación). No se corrigieron en esta rama, que solo agrega documentación:

- **Cuentas `@example.com` con rol `admin` en todos los entornos.** [usersRepository.ts](../src/repositories/usersRepository.ts) define tres administradores con contraseñas en texto plano dentro del código, y `initializeAccounts` los crea también en producción.
- **No hay *refresh token*.** El token vence a la hora y el usuario debe volver a iniciar sesión.
- **Sin límite de intentos de login.** No hay *rate limiting* contra fuerza bruta.
- **Dos middlewares de token con comportamientos distintos** (sección 12). `validarToken` responde `403` cuando debería ser `401` y no detecta cuentas bloqueadas.
- **Las rutas públicas de cartas no tienen manejador de errores propio** (sección 14).
- **`swagger.js` está obsoleto.** Apunta a `src/index.js`, que no existe. `swagger-output.json` se mantiene a mano.
