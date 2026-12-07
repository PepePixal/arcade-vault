# SPEC 20 — Medidas de seguridad básicas

> **Status:** Implementado
> **Depends on:** SPEC 18, SPEC 19
> **Date:** 2026-12-07
> **Objective:** Aplicar el checklist de seguridad básico de `references/security/security-checklist.md` (RLS, Auth de Supabase con contraseñas robustas, avisos del advisor, headers HTTP y la ruta de diagnóstico en el proxy) y documentar las excepciones aceptadas.

## Why this spec exists

El advisor de seguridad de Supabase muestra seis avisos (`references/security/security-checklist.md`) y el checklist pide además configurar Auth y añadir headers en Next.js. Al revisar el estado real del proyecto (2026-12-07):

- RLS ya está activo en las tres tablas de `public`: `games` (1 policy), `scores` (2 policies) y `profiles` (1 policy).
- `public.rls_auto_enable()` no viene de las migraciones del repo. Es la función del event trigger `ensure_rls` (`ddl_command_end`) que crea Supabase para activar RLS automáticamente en tablas nuevas. Nadie necesita llamarla por la API.
- `is_username_available` y `create_profile` se exponen a propósito (SPEC 18 y SPEC 19). Necesitan `SECURITY DEFINER` para leer los usernames de todos saltándose el RLS de `profiles`, que solo deja leer la fila propia.
- El cliente exige una contraseña mínima de 6 caracteres (`PASSWORD_MIN_LENGTH = 6` en `lib/auth/index.ts`). En Supabase, el usuario ya subió el mínimo a 8 (Minimum password length: 8, 2026-12-07). Cliente y servidor están desalineados hasta implementar esta spec: con 6 o 7 caracteres el formulario deja pasar la contraseña y Supabase la rechaza.
- La protección de contraseñas filtradas (HaveIBeenPwned) requiere plan Pro y el proyecto está en plan Free.

Además, hoy cualquier contraseña de 6 caracteres pasa el cliente (por ejemplo `aaaaaa`). Esta spec exige un mínimo de 8 caracteres con minúsculas, mayúsculas, dígitos y símbolos, en el cliente y en Supabase. Es más estricto que el mínimo de 6 del checklist.

Por eso esta spec mezcla tres tipos de trabajo: cambios reales (migración, rate limit, requisitos de contraseña, headers), comprobaciones de lo que ya está bien y excepciones documentadas.

## Scope

**In:**

- **RLS:** comprobar que `games`, `scores` y `profiles` tienen RLS activo. No hay cambios.
- **`rls_auto_enable()`:** migración que revoca `EXECUTE` a `public`, `anon` y `authenticated`. Elimina los avisos 2 y 5 del advisor. El event trigger `ensure_rls` sigue funcionando.
- **`is_username_available` y `create_profile`:** se aceptan los avisos 1, 3 y 4 del advisor como intencionados. Se documentan en `CLAUDE.md` (sección Data Layer) con el motivo. No cambian las funciones ni sus grants.
- **Contraseña mínima de 8 caracteres:**
  - **Dashboard:** comprobar que Auth → Providers → Email → Minimum password length es 8. El usuario ya lo cambió, así que no hay acción.
  - **Cliente:** `PASSWORD_MIN_LENGTH` pasa de 6 a 8 en `lib/auth/index.ts`.
  - **Dónde se aplica:** en el registro por email y en `/auth/nueva-contrasena`, igual que los requisitos de composición. Supabase también exige el mínimo al cambiar la contraseña.
- **Requisitos de contraseña:**
  - **Dashboard:** en Auth → Providers → Email → Password requirements, elegir "Lowercase, uppercase letters, digits and symbols". Supabase rechaza así en el servidor las contraseñas que no cumplen, aunque alguien se salte el formulario.
  - **Cliente:** una expresión regular `PASSWORD_PATTERN` en `lib/auth/index.ts` exige al menos 8 caracteres, una minúscula, una mayúscula, un dígito y un símbolo. Usa el mismo conjunto de símbolos que Supabase, para que el cliente y el servidor acepten lo mismo.
  - **Dónde se aplica:** en el registro por email (`/auth`, pestaña CREAR CUENTA) y en el cambio de contraseña (`/auth/nueva-contrasena`). Afecta a los formularios (`auth-form.tsx`, `new-password-form.tsx`) y a `signUp()` y `updatePassword()`.
  - **Dónde no se aplica:** en el inicio de sesión, que no valida la contraseña en el cliente. Las cuentas existentes con contraseñas débiles siguen entrando.
  - **Error en la UI:** al pulsar el botón, si la contraseña no cumple, se muestra el mensaje de error con el patrón actual de los formularios de auth y no se llama a Supabase. No hay UI nueva.
  - **Error de Supabase:** el error `weak_password` que devuelve Supabase (por longitud o por composición) se traduce al mismo mensaje.
- **Límite de registros por IP:** bajar en el dashboard (Auth → Rate Limits → sign-ups y sign-ins por IP) de 30 a **10 cada 5 minutos**.
- **Mensaje para ese límite:** nuevo texto en `AUTH_TEXT` para el error de límite de peticiones (HTTP 429, `over_request_rate_limit`), distinto del de límite de correos.
- **Headers de seguridad:** en `next.config.ts`, los tres del checklist en todas las rutas (`/(.*)`):
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
- **Documentación:** `CLAUDE.md` recoge la configuración de Auth del dashboard (rate limit, contraseña mínima, requisitos de contraseña, contraseñas filtradas pendientes) y las funciones `SECURITY DEFINER` aceptadas.
- Marcar el checklist de `references/security/security-checklist.md` con el resultado de cada punto.
- **Protección de rutas con el proxy de Next.js** ([documentación](https://nextjs.org/docs/app/getting-started/proxy)):
  - En producción, `proxy.ts` responde **404** a `/supabase-check` y a cualquier subruta (`/supabase-check/...`), antes de llamar a `updateSession`.
  - En desarrollo (`npm run dev`), `/supabase-check` sigue accesible para diagnosticar la conexión.
  - Se mantiene todo lo que ya hace `proxy.ts`: la redirección de `/?code=...` a `/auth/confirm` y `updateSession`, con el bloqueo de cuentas sin perfil de la SPEC 19.
  - El `matcher` actual ya cubre `/supabase-check` y no cambia.

**Out of scope (for future specs):**

- Activar la protección de contraseñas filtradas. Requiere plan Pro. Queda pendiente hasta cambiar de plan.
- CAPTCHA (Turnstile o hCaptcha) en el registro.
- `Content-Security-Policy`, `Strict-Transport-Security` y `Permissions-Policy`.
- Mover `is_username_available` y `create_profile` a un esquema privado con wrappers `SECURITY INVOKER`.
- Subir la contraseña mínima por encima de 8.
- Lista de requisitos de contraseña en vivo bajo el campo.
- Obligar a las cuentas existentes con contraseña débil a cambiarla.
- Rate limit propio en `app/api/contact/route.ts`.
- Proteger otras rutas en el proxy o mover a él las comprobaciones de sesión de `/auth`, `/auth/elegir-nombre` y `/auth/nueva-contrasena`, que ya se hacen en cada página.

## Data model

### Base de datos

Una migración nueva en `supabase/migrations/`: **`<ts>_revoke_rls_auto_enable.sql`** (el timestamp lo asigna la herramienta al aplicarla).

```sql
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
```

No cambian tablas, policies ni el resto de funciones. Se regenera `lib/supabase/database.types.ts` y solo se acepta el cambio si el diff toca únicamente `rls_auto_enable`.

### Configuración manual en Supabase (dashboard)

| Ajuste | Ruta | Valor |
| --- | --- | --- |
| Minimum password length | Auth → Providers → Email | 8 (ya cambiado por el usuario, antes 6; solo comprobar) |
| Password requirements | Auth → Providers → Email | Lowercase, uppercase letters, digits and symbols |
| Sign-ups y sign-ins por IP | Auth → Rate Limits | 10 cada 5 minutos (antes 30) |
| Leaked password protection | Auth → Providers → Email | Desactivado (requiere plan Pro) |

### TypeScript

`lib/auth/index.ts`:

```ts
// AUTH_TEXT
requestRateLimit: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
```

En `AUTH_MESSAGES`, una entrada nueva **antes** de la de `emailRateLimit`, que reconoce el mensaje del límite por IP de Supabase (`Request rate limit reached`) y lo mapea a `AUTH_TEXT.requestRateLimit`. La regla genérica `/rate limit|security purposes/i` sigue mapeando el límite de correos.

Requisitos de contraseña:

```ts
// Same as Supabase Auth → Minimum password length.
export const PASSWORD_MIN_LENGTH = 8;

// Same symbol set as Supabase Auth's "digits and symbols" requirement:
// !@#$%^&*()_+-=[]{};'\:"|<>?,./`~  (includes the backslash; confirmed against
// Supabase's real weak_password message, 2026-12-07)
export const PASSWORD_PATTERN =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]).{8,}$/;

export function isStrongPassword(password: string): boolean;

// AUTH_TEXT (sustituye al texto actual de weakPassword)
weakPassword:
  "La contraseña debe tener al menos 8 caracteres e incluir minúsculas, mayúsculas, números y símbolos.",
```

- `PASSWORD_MIN_LENGTH` pasa de 6 a 8. El patrón usa el mismo valor en `.{8,}`. Si se construye con `new RegExp` a partir de `PASSWORD_MIN_LENGTH`, mejor: así no hay dos números que mantener.
- `isStrongPassword` sustituye a las comprobaciones `password.length < PASSWORD_MIN_LENGTH` en `signUp()`, `updatePassword()`, `handleSignUp` (`app/auth/auth-form.tsx`) y `new-password-form.tsx`. Las cuatro lanzan o muestran `AUTH_TEXT.weakPassword`.
- La entrada de `AUTH_MESSAGES` para `weakPassword` reconoce también el mensaje de composición de Supabase (`Password should contain at least one character of each`), además de `weak_password` y el de longitud (`at least 8 characters`). La regex de longitud pasa de `at least 6 characters` a `at least \d+ characters`, para no depender del valor del dashboard.

`next.config.ts`:

```ts
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];
// headers: async () => [{ source: "/(.*)", headers: securityHeaders }]
```

Se conserva `allowedDevOrigins`.

`proxy.ts`:

```ts
// Diagnostic routes that only exist in development.
const DEV_ONLY_PATHS = ["/supabase-check"];
// In production, a request to one of them (or a subpath) gets a 404
// before updateSession runs.
```

- "Producción" significa `process.env.NODE_ENV === "production"`, el valor de `next build` y `next start`.
- Una ruta coincide si `pathname` es igual a la ruta o empieza por `<ruta>/`.
- La forma exacta de devolver el 404 desde el proxy se comprueba en `node_modules/next/dist/docs/` antes de implementar (Next 16).

### Textos de UI (exactos)

| Caso | Texto |
| --- | --- |
| Límite de peticiones por IP en registro o inicio de sesión | Demasiados intentos. Espera unos minutos e inténtalo de nuevo. |
| Contraseña que no cumple los requisitos (registro o nueva contraseña) | La contraseña debe tener al menos 8 caracteres e incluir minúsculas, mayúsculas, números y símbolos. |

Este texto sustituye al de la SPEC 18 ("La contraseña debe tener al menos 6 caracteres.").

## Implementation plan

1. Comprobar con SQL que `games`, `scores` y `profiles` tienen `relrowsecurity = true`. Anotar el resultado en el checklist.
2. Escribir la migración `<ts>_revoke_rls_auto_enable.sql`. **Aplicarla al proyecto remoto solo tras confirmación explícita del usuario.** Después, ejecutar los advisors de seguridad.
3. Añadir `securityHeaders` y `headers()` en `next.config.ts`. Comprobar con `curl -I http://localhost:3000/` que salen los tres headers.
4. Añadir `DEV_ONLY_PATHS` en `proxy.ts` y responder 404 en producción a esas rutas y sus subrutas, antes de `updateSession`. Manual: con `npm run dev`, `/supabase-check` muestra el diagnóstico. Con `npm run build` y `npm start`, `curl -I http://localhost:3000/supabase-check` devuelve 404 y `/juego` sigue devolviendo 200.
5. Añadir `requestRateLimit` a `AUTH_TEXT` y su entrada en `AUTH_MESSAGES` antes de la regla de `emailRateLimit`.
6. Cambiar `PASSWORD_MIN_LENGTH` a 8 y añadir `PASSWORD_PATTERN`, `isStrongPassword` y el nuevo texto de `weakPassword` en `lib/auth/index.ts`. Usarlos en `signUp()` y `updatePassword()`, y ampliar la regex de `AUTH_MESSAGES` para el error de composición de Supabase.
7. Usar `isStrongPassword` en `handleSignUp` (`app/auth/auth-form.tsx`) y en `app/auth/nueva-contrasena/new-password-form.tsx`. Manual: registrarse con `abcdef` muestra el error y no llega ninguna petición a Supabase.
8. Cambio manual del usuario en el dashboard: rate limit de sign-ups y sign-ins a 10 cada 5 minutos, requisitos de contraseña en "Lowercase, uppercase letters, digits and symbols" y comprobar que la contraseña mínima es 8.
9. Actualizar `CLAUDE.md` (Data Layer: funciones `SECURITY DEFINER` aceptadas, revocación de `rls_auto_enable`, configuración de Auth del dashboard; estructura: `/supabase-check` solo en desarrollo) y marcar `references/security/security-checklist.md`.

## Acceptance criteria

- [ ] `games`, `scores` y `profiles` tienen RLS activo (consulta a `pg_class.relrowsecurity`).
- [ ] La migración `<ts>_revoke_rls_auto_enable.sql` existe en `supabase/migrations/` y está aplicada en el proyecto remoto.
- [ ] `has_function_privilege('anon', 'public.rls_auto_enable()', 'execute')` y el mismo con `authenticated` devuelven `false`.
- [ ] El event trigger `ensure_rls` sigue existiendo y activo en `pg_event_trigger` (`evtenabled = 'O'`).
- [ ] El advisor de seguridad ya no muestra avisos para `rls_auto_enable`.
- [ ] El advisor solo muestra los avisos aceptados: `is_username_available` (anon y authenticated), `create_profile` (authenticated) y `auth_leaked_password_protection`.
- [ ] `curl -I http://localhost:3000/` devuelve `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` y `Referrer-Policy: strict-origin-when-cross-origin`.
- [ ] `curl -I` a `/juego` y a `/auth` devuelve los mismos tres headers.
- [ ] El login con email, con Google y con GitHub sigue funcionando con los headers activos.
- [ ] Con `npm run build` y `npm start`, `curl -I http://localhost:3000/supabase-check` devuelve 404.
- [ ] Con `npm run build` y `npm start`, `curl -I http://localhost:3000/supabase-check/x` devuelve 404.
- [ ] Con `npm run build` y `npm start`, `/juego` y `/auth` devuelven 200.
- [ ] Con `npm run dev`, `/supabase-check` muestra "Conexión con Supabase: OK".
- [ ] Una cuenta OAuth sin perfil sigue siendo redirigida a `/auth/elegir-nombre` (SPEC 19).
- [ ] Un enlace de email que llega a `/?code=...` sigue reenviándose a `/auth/confirm`.
- [ ] El dashboard muestra 10 sign-ups y sign-ins por IP cada 5 minutos.
- [ ] El dashboard muestra la contraseña mínima en 8.
- [ ] `toAuthErrorMessage(new Error("Request rate limit reached"))` devuelve "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.".
- [ ] `toAuthErrorMessage(new Error("email rate limit exceeded"))` sigue devolviendo "Se han enviado demasiados correos. Espera unos minutos e inténtalo de nuevo.".
- [ ] El dashboard muestra los requisitos de contraseña en "Lowercase, uppercase letters, digits and symbols".
- [ ] `isStrongPassword` devuelve `false` para `abcdefgh`, `ABCDEFGH`, `abcd1234`, `Abcd1234`, `Abc12!` (6 caracteres) y `Abc12!x` (7 caracteres).
- [ ] `isStrongPassword` devuelve `true` para `Abc12!xy` (8 caracteres) y `Arcade-Vault9`.
- [ ] En `/auth`, pestaña CREAR CUENTA, la contraseña `abcdefgh` muestra "La contraseña debe tener al menos 8 caracteres e incluir minúsculas, mayúsculas, números y símbolos." y no crea la cuenta.
- [ ] En `/auth`, pestaña CREAR CUENTA, la contraseña `Abc12!x` (7 caracteres, cumple la composición) muestra el mismo error y no crea la cuenta.
- [ ] En `/auth`, pestaña CREAR CUENTA, la contraseña `Abc12!xy` con un email y un username válidos muestra "REVISA TU CORREO".
- [ ] En `/auth/nueva-contrasena`, la contraseña `abcdef` muestra el mismo error y no cambia la contraseña.
- [ ] En `/auth/nueva-contrasena`, la contraseña `Abc12!x` (7 caracteres) muestra el mismo error y no cambia la contraseña.
- [ ] En `/auth/nueva-contrasena`, la contraseña `Abc12!xy` cambia la contraseña.
- [ ] `toAuthErrorMessage(new Error("Password should be at least 8 characters."))` devuelve el nuevo texto de `weakPassword`.
- [ ] Una cuenta existente con contraseña débil sigue pudiendo iniciar sesión.
- [ ] Llamar a `supabase.auth.signUp` directamente con la contraseña `abcdef` (saltándose el formulario) devuelve un error `weak_password`.
- [ ] `toAuthErrorMessage` devuelve el nuevo texto de `weakPassword` para el mensaje de composición de Supabase.
- [ ] `CLAUDE.md` documenta las funciones `SECURITY DEFINER` aceptadas y la configuración de Auth del dashboard.
- [ ] `npm run lint`, `npx tsc --noEmit` y `npm run build` pasan sin errores.

## Decisions

- **Yes:** aceptar y documentar los avisos de `is_username_available` y `create_profile`. El acceso es intencional: una devuelve solo un booleano y la otra solo crea el perfil propio, una vez.
- **No:** moverlas a un esquema privado con wrappers `SECURITY INVOKER`. Quita el aviso, pero la superficie de ataque es la misma. Añade una capa y una migración sin mejora real.
- **No:** cambiar esas funciones a `SECURITY INVOKER`. El RLS de `profiles` solo deja leer la fila propia, así que la comprobación de unicidad dejaría de ver los demás usernames.
- **Yes:** revocar `EXECUTE` de `rls_auto_enable()` en lugar de borrarla. El event trigger `ensure_rls` la necesita. Postgres comprueba el privilegio `EXECUTE` al crear el trigger, no cada vez que se dispara (se verifica en los criterios de aceptación).
- **Yes:** contraseña mínima de 8, decisión del usuario (2026-12-07), ya aplicada en el dashboard. Es más estricta que el mínimo de 6 del checklist y sustituye al de la SPEC 18.
- **No:** contraseña mínima de 6. Era el valor por defecto de Supabase y de la SPEC 18, pero 6 caracteres es poco aunque se exija composición.
- **Yes:** requisitos de contraseña en el cliente **y** en el dashboard. La regex da el error inmediato. El dashboard hace cumplir la regla aunque alguien llame a la API directamente.
- **No:** solo regex en el cliente. Se salta llamando a la API de Supabase: sería validación de experiencia de usuario, no de seguridad.
- **Yes:** la regla se aplica también en `/auth/nueva-contrasena`. Si no, la recuperación permitiría poner una contraseña débil.
- **Yes:** el mismo conjunto de símbolos que Supabase. Con un conjunto distinto, el cliente aceptaría contraseñas que el servidor rechaza, o al revés. Durante la implementación (paso 8), el mensaje real de `weak_password` mostró que el conjunto incluye la barra invertida `\`. Se añadió al cliente por decisión del usuario.
- **Yes:** un único mensaje que cubre la longitud y la composición, mostrado al enviar con el patrón actual.
- **No:** lista de requisitos en vivo. Es mejor experiencia de usuario, pero es UI nueva. Queda para otra spec.
- **No:** protección de contraseñas filtradas. El proyecto está en plan Free y la función requiere Pro.
- **Yes:** rate limit de 10 cada 5 minutos por IP. Frena bots y sobra para una persona que se equivoca varias veces.
- **No:** CAPTCHA. Es la mejor defensa contra bots, pero necesita UI, claves y configuración nueva. Merece su propia spec.
- **Yes:** solo los tres headers del checklist.
- **No:** CSP y HSTS. Con Next.js, Supabase, OAuth y scripts inline, un CSP mal ajustado rompe la app. Va en otra spec.
- **Yes:** el proxy responde 404 a `/supabase-check` en producción. Es la única ruta de diagnóstico expuesta y, si hay un error, muestra el mensaje interno de Supabase.
- **No:** borrar `/supabase-check`. Sigue siendo útil en desarrollo para comprobar la conexión.
- **No:** usar el proxy como barrera de autenticación para otras rutas. No hay páginas privadas. Guardar puntuaciones lo protege el RLS (`scores_insert_own`). La documentación de Next indica que el proxy no debe ser la única comprobación de autenticación.
- **No:** mover al proxy las comprobaciones de sesión de las páginas de `/auth`. Ya funcionan en cada página y duplicarlas no añade seguridad.
- **Yes:** mensaje propio para el límite por IP. Hoy la regla genérica lo mostraría como "demasiados correos", que es falso en un inicio de sesión.

## Risks

| Risk | Mitigation |
| --- | --- |
| El límite de Supabase cuenta sign-ups **y** sign-ins juntos, así que 10 cada 5 minutos también limita los inicios de sesión desde una IP compartida (oficina, NAT). | Para la escala actual del proyecto es suficiente. Si hay quejas, se sube el valor en el dashboard sin tocar código. |
| El texto exacto del error de Supabase para el límite por IP puede no ser `Request rate limit reached`. | Al implementar, provocar el 429 (o leer la respuesta de Auth en los logs) y ajustar la regex. El criterio de aceptación lo comprueba. |
| Las cuentas creadas antes de esta spec pueden tener contraseñas débiles o de 6 y 7 caracteres. | Supabase solo comprueba los requisitos al registrarse y al cambiar la contraseña, así que esas cuentas siguen entrando. Forzar el cambio queda fuera de alcance. |
| Hasta implementar esta spec, el formulario acepta contraseñas de 6 y 7 caracteres que Supabase ya rechaza (el dashboard ya está en 8). | No se crean cuentas débiles, pero el mensaje de Supabase ("at least 8 characters") no coincide con la regex actual (`at least 6 characters`), así que el usuario probablemente ve el error genérico "No se pudo conectar. Inténtalo de nuevo.". Esta spec lo corrige con la regex `at least \d+ characters`. |
| Un símbolo fuera del conjunto de Supabase (por ejemplo `€`, `¿` o un espacio) no cuenta como símbolo. | Es el mismo criterio en el cliente y en el servidor. El mensaje pide "símbolos" y el usuario puede usar cualquiera de los habituales del teclado. |
| El texto exacto del error de composición de Supabase puede variar. | Al implementar, provocar el error con la API y ajustar la regex de `AUTH_MESSAGES`. El criterio de aceptación lo comprueba. |
| `X-Frame-Options: DENY` impide embeber la app en un iframe. | No hay ningún uso de iframes en el proyecto. OAuth usa redirecciones, no iframes. |
| Un cambio en `proxy.ts` puede romper la redirección de cuentas sin perfil o la de `/?code=...`. | El bloqueo de `/supabase-check` va antes de esas dos lógicas y solo responde para esa ruta. Los criterios de aceptación comprueban las dos redirecciones. |
| Revocar `EXECUTE` de `rls_auto_enable()` rompe la activación automática de RLS. | El criterio de aceptación comprueba que `ensure_rls` sigue activo. Si falla, se revierte con `grant execute`. |

## What is **not** in this spec

- Protección de contraseñas filtradas (requiere plan Pro).
- CAPTCHA en el registro.
- `Content-Security-Policy`, `Strict-Transport-Security` y `Permissions-Policy`.
- Mover las funciones `SECURITY DEFINER` a un esquema privado.
- Subir la contraseña mínima por encima de 8.
- Lista de requisitos de contraseña en vivo.
- Forzar el cambio de contraseñas débiles en cuentas existentes.
- Rate limit en el formulario de contacto.
- Proteger otras rutas en el proxy.

Cada uno de esos, si llega, va en su propia spec.
