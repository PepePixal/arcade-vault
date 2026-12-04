# SPEC 19 — Inicio de sesión con Google y GitHub

> **Status:** Implementado
> **Depends on:** SPEC 18
> **Date:** 2026-11-30
> **Objective:** Permitir registrarse e iniciar sesión con Google y GitHub mediante Supabase Auth, obligando a cada usuario OAuth nuevo a elegir su nombre de usuario único antes de usar la aplicación.

## Why this spec exists

La SPEC 18 introduce cuentas por email con un username único en `public.profiles`, creado por el trigger `handle_new_user` a partir de `raw_user_meta_data ->> 'username'`. Un registro OAuth no pasa por el formulario y no trae ese dato, así que con la SPEC 18 tal cual el trigger lo rechazaría. Esta spec añade los dos proveedores y un paso obligatorio "elige tu nombre" para las cuentas OAuth sin perfil.

Esta spec se implementa **después** de la SPEC 18.

## Scope

**In:**

- Botones GOOGLE y GITHUB en `/auth`, bajo el separador "O CONTINÚA CON", en las dos pestañas (INICIAR SESIÓN y CREAR CUENTA). El mismo botón registra o inicia sesión. Se vuelven a mostrar los botones que oculta la SPEC 18.
- Al pulsarlos se llama a `signInWithOAuth` con `redirectTo` a `/auth/callback?next=<safeNextPath(next)>`.
- **Callback** `app/auth/callback/route.ts`: canjea el `code` por sesión y redirige:
  - con perfil → `safeNextPath(next)`;
  - sin perfil → `/auth/elegir-nombre?next=<safeNextPath(next)>`;
  - error o `code` ausente → `/auth?error=oauth`.
- **Pantalla `/auth/elegir-nombre`**:
  - Pide el username con las reglas de la SPEC 18 (`sanitizeName`, 3–12 caracteres, único, sin nombres de `scores` históricos de invitados).
  - Valida con `is_username_available()` y crea el perfil con la RPC nueva `create_profile()`.
  - Al terminar redirige a `safeNextPath(next)`.
  - Tiene un botón SALIR que cierra la sesión y vuelve a `/auth`.
  - Sin sesión redirige a `/auth`. Con perfil ya creado redirige a `/juego`.
- **Bloqueo hasta elegir nombre**: `lib/supabase/middleware.ts` (`updateSession`, invocado por `proxy.ts`) redirige a `/auth/elegir-nombre?next=<ruta pedida>` cualquier petición de un usuario autenticado sin fila en `profiles`, excepto:
  - `/auth/elegir-nombre`
  - `/auth/callback`
  - `/auth/confirm`
- `handle_new_user` deja de rechazar registros sin `username`: si falta, no crea perfil (lo creará `create_profile`). Si llega, valida igual que en la SPEC 18.
- **Vinculación automática** de identidades (default de Supabase): si el email de Google/GitHub coincide con una cuenta existente verificada, se añade a esa cuenta y conserva su username y puntuaciones.
- `usePlayer()` gana el estado `needs-username`. La nav y el `GameOverModal` lo tratan como "sin perfil": la nav no muestra username, el modal no permite guardar.
- Mensaje de error OAuth en `/auth` para `?error=oauth`.
- Documentación: `CLAUDE.md` (sección Data Layer y estructura de `app/auth/`).

**Not in:**

- Otros proveedores (Apple, Discord, etc.).
- Vincular o desvincular proveedores manualmente desde la app.
- Cambio de username (igual que en la SPEC 18).
- Usar el nombre o el avatar del proveedor (ni sugerir username, ni mostrar avatar).
- Página de perfil.
- Cambios en rankings, estadísticas, home o Salón de la Fama.

## Data model

### Base de datos

Una migración nueva en `supabase/migrations/`: **`<ts>_oauth_profiles.sql`** (el timestamp lo asigna la herramienta al aplicarla).

- `public.validate_new_username(p_username text) returns void`: `security definer`, `set search_path = ''`. Lanza excepción si el formato no cumple `^[A-Z0-9 -]{3,12}$` / `btrim`, o si el nombre existe en `profiles` o en `scores.player_name` con `user_id is null`. Sin `grant` a `anon` ni `authenticated` (uso interno).
- `create or replace function public.handle_new_user()`: si `raw_user_meta_data ->> 'username'` es nulo, `return new` sin crear perfil. Si llega, llama a `validate_new_username` e inserta en `profiles`.
- `public.create_profile(p_username text) returns void`: `security definer`, `set search_path = ''`.
  - Lanza excepción si `auth.uid()` es nulo o si ya existe perfil para ese usuario.
  - Llama a `validate_new_username(p_username)` e inserta `(auth.uid(), p_username)` en `profiles`.
  - `grant execute` solo a `authenticated`.
- `is_username_available` se reescribe para delegar en la misma regla (devuelve `false` si `validate_new_username` lanzaría).
- Sin tablas ni columnas nuevas. Las policies de `profiles` y `scores` de la SPEC 18 no cambian.

Tras la migración se regenera `lib/supabase/database.types.ts` y se ejecutan los advisors de Supabase.

### Configuración manual (fuera del repo)

- **Google Cloud Console**: cliente OAuth "Web application" con redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`.
- **GitHub → Settings → Developer settings → OAuth Apps**: app con "Authorization callback URL" `https://<project-ref>.supabase.co/auth/v1/callback`.
- **Supabase → Auth → Providers**: activar Google y GitHub con su Client ID y Client Secret. Los secretos viven solo en el dashboard de Supabase, nunca en `.env.local` ni en el repo.
- **Supabase → Auth → URL Configuration → Redirect URLs**: añadir `http://localhost:3000/auth/callback` y la equivalente de producción.

### TypeScript

```ts
// lib/auth/index.ts — additions
export type OAuthProvider = "google" | "github";

export type PlayerState =
  | { status: "loading" }
  | { status: "guest" }
  | { status: "needs-username"; userId: string }
  | { status: "authenticated"; player: Player };

// signInWithProvider(provider: OAuthProvider, next?: string): Promise<void>
// createProfile(username: string): Promise<Player>
```

### Textos de UI (exactos)

| Caso | Texto |
| --- | --- |
| Error en el callback OAuth | No se pudo iniciar sesión con el proveedor. Inténtalo de nuevo. |
| Título de `/auth/elegir-nombre` | ELIGE TU NOMBRE DE JUGADOR |
| Ayuda bajo el título | Así aparecerás en los rankings. No podrás cambiarlo después. |
| Botón de confirmar | CONFIRMAR NOMBRE |

Los errores de formato y de nombre en uso reutilizan los textos de la SPEC 18.

## Implementation plan

1. Migración `oauth_profiles` (`validate_new_username`, `handle_new_user` reemplazado, `create_profile`, `is_username_available` reescrito). Aplicarla con confirmación explícita del usuario, regenerar tipos, ejecutar advisors. El registro por email de la SPEC 18 sigue funcionando igual.
2. Añadir en `lib/auth/index.ts` `signInWithProvider` y `createProfile`, y el estado `needs-username` en `usePlayer()`. Ajustar nav y `GameOverModal` para ese estado.
3. Crear `app/auth/elegir-nombre/page.tsx` (server: redirecciones sin sesión / con perfil) y su formulario client. Diseño con `/frontend-design`.
4. Crear `app/auth/callback/route.ts` (canje del `code`, consulta de perfil, redirecciones).
5. Configuración manual de Google, GitHub y Supabase (sección Data model). Mostrar los botones GOOGLE / GITHUB en `/auth` y el error `?error=oauth`.
6. Bloqueo en `lib/supabase/middleware.ts`: tras `getUser()`, si hay usuario y no tiene perfil y la ruta no está exenta, redirigir a `/auth/elegir-nombre?next=<ruta>` conservando las cookies de sesión de `supabaseResponse`.
7. Actualizar `CLAUDE.md`.

## Acceptance criteria

- [ ] `/auth` muestra GOOGLE y GITHUB en las pestañas INICIAR SESIÓN y CREAR CUENTA.
- [ ] Entrar con una cuenta de Google nueva lleva a `/auth/elegir-nombre` y no crea fila en `profiles`.
- [ ] Entrar con una cuenta de GitHub nueva lleva a `/auth/elegir-nombre` y no crea fila en `profiles`.
- [ ] Con una cuenta OAuth sin perfil, visitar `/`, `/juego`, `/juego/tetris/jugar` o `/salon-de-la-fama` redirige a `/auth/elegir-nombre?next=<esa ruta>`.
- [ ] En `/auth/elegir-nombre`, un nombre ocupado en `profiles` muestra "Ese nombre de usuario ya está en uso." y no crea perfil.
- [ ] Un nombre que solo existe en `scores` históricos de invitados muestra el mismo error.
- [ ] Un nombre válido y libre crea la fila en `profiles` y redirige al `next` original.
- [ ] Tras elegir nombre, la nav muestra ese username y el `GameOverModal` muestra "GUARDAR COMO <USERNAME>".
- [ ] Llamar a `create_profile` una segunda vez para el mismo usuario falla y no cambia el username.
- [ ] Llamar a `create_profile` con la clave anon devuelve error de permisos.
- [ ] El botón SALIR de `/auth/elegir-nombre` cierra la sesión y lleva a `/auth`.
- [ ] Visitar `/auth/elegir-nombre` sin sesión redirige a `/auth`; con perfil ya creado redirige a `/juego`.
- [ ] Entrar de nuevo con la misma cuenta OAuth tras elegir nombre lleva directo al `next` (o `/juego`), sin pasar por `/auth/elegir-nombre`.
- [ ] Una cuenta de email verificada de la SPEC 18 que entra con Google usando el mismo email conserva su username y no pasa por `/auth/elegir-nombre`.
- [ ] `/auth?next=/juego/snake/jugar` + GOOGLE termina en `/juego/snake/jugar`; `next=//evil.com` termina en `/juego`.
- [ ] Cancelar el consentimiento en Google o GitHub vuelve a `/auth` con "No se pudo iniciar sesión con el proveedor. Inténtalo de nuevo.".
- [ ] El registro por email de la SPEC 18 sigue creando el perfil en el `signUp`, sin pasar por `/auth/elegir-nombre`.
- [ ] Ningún Client Secret aparece en el repositorio ni en `.env.local`.
- [ ] Los advisors de seguridad de Supabase no reportan avisos nuevos introducidos por la migración.
- [ ] `npm run lint`, `npx tsc --noEmit` y `npm run build` terminan sin errores.

## Decisions

- **Yes:** pantalla obligatoria "elige tu nombre". **No:** autogenerar el username desde el proveedor, porque el usuario no lo elige y el cambio de username está fuera de alcance.
- **Yes:** bloqueo en `proxy.ts` (vía `updateSession`) hasta elegir nombre. **No:** dejar navegar como invitado, porque el usuario prefirió una cuenta sin nombre no usable. Contra aceptado: una consulta extra a `profiles` en cada petición de un usuario autenticado.
- **Yes:** `handle_new_user` sin `username` no crea perfil, en vez de rechazar el registro. Es la única forma de que OAuth funcione con el trigger de la SPEC 18.
- **Yes:** `create_profile` como RPC `security definer`. **No:** policy de insert en `profiles`, porque RLS no puede comprobar los nombres reservados de `scores` históricos sin duplicar la regla.
- **Yes:** `validate_new_username` como única fuente de la regla del username, usada por el trigger, por `create_profile` y por `is_username_available`.
- **Yes:** vinculación automática de identidades (default de Supabase). **No:** cuentas separadas, porque el login OAuth fallaría para emails ya registrados.
- **Yes:** botones en ambas pestañas. OAuth registra e inicia sesión con el mismo botón.
- **Yes:** flujo PKCE con `code` en `/auth/callback` (default de `@supabase/ssr` para OAuth). La SPEC 18 usa `token_hash` solo para enlaces de email.
- **Yes:** secretos OAuth solo en el dashboard de Supabase. La app nunca los necesita.
- **No:** usar nombre o avatar del proveedor. No se necesitan y evitan guardar datos personales extra.

## Risks

| Risk | Mitigation |
| --- | --- |
| La redirección en `updateSession` pierde las cookies de sesión refrescadas y deja al usuario en bucle. | La respuesta de redirección copia las cookies de `supabaseResponse`, como indica la documentación de `@supabase/ssr`. Criterio de aceptación de rutas redirigidas. |
| Una ruta exenta mal escrita produce un bucle de redirección en `/auth/elegir-nombre`. | Lista de exenciones cerrada en esta spec. Criterio que visita `/auth/elegir-nombre` con y sin perfil. |
| Consulta extra a `profiles` en cada petición autenticada. | Solo se hace cuando hay usuario. Aceptado para este volumen de tráfico. |
| Cuenta de email **sin confirmar** con el mismo email que una cuenta OAuth: Supabase no vincula identidades no verificadas. | Fuera de alcance. Se verifica manualmente durante la implementación y, si el resultado no es aceptable, se abre una spec propia. |
| Cuenta de GitHub sin email verificado: Supabase no recibe email y el login falla. | Se muestra el error OAuth genérico. Aceptado. |
| Configuración manual (Google, GitHub, Redirect URLs) fuera del repo. | Valores exactos documentados en la sección Data model. |

## What is **not** in this spec

- Otros proveedores OAuth.
- Vincular o desvincular proveedores desde la app.
- Cambio de username.
- Nombre o avatar del proveedor.
- Página de perfil.
- Cambios en rankings, estadísticas, home o Salón de la Fama.

Cada uno de esos, si llega, va en su propia spec.
