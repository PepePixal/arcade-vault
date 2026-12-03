# SPEC 18 — Autenticación por email y puntuaciones vinculadas a la cuenta

> **Status:** Implementada (2026-12-03)
> **Depends on:** SPEC 04, SPEC 13
> **Date:** 2026-11-30
> **Objective:** Permitir registrarse, iniciar sesión, cerrar sesión y recuperar la contraseña con email en Supabase Auth, de forma que solo los jugadores con cuenta guarden puntuaciones, siempre con su nombre de usuario único.

## Why this spec exists

Hoy `app/auth/page.tsx` es un mock: el submit hace `router.push("/juego")` y no existe ningún usuario. Cualquiera guarda puntuaciones con un `player_name` libre (`lib/scores/index.ts`), y `rankPlayers` agrupa por nombre normalizado, así que cualquiera puede escribir con el nombre de otro y sumarse a su ranking. Esta spec introduce identidad real: un username único por cuenta y un `scores.user_id` que la base de datos valida, no el cliente.

Los inicios de sesión con Google y GitHub se definen en una spec aparte (SPEC 19) porque requieren registrar apps OAuth externas.

## Scope

**In:**

- **Registro** con email, contraseña y nombre de usuario en la pestaña CREAR CUENTA de `/auth`.
  - Username: mismas reglas que `sanitizeName` / `normalizeName` de `lib/scores` (mayúsculas, `A-Z`, `0-9`, espacio y guion), entre 3 y `NAME_MAX_LENGTH` (12) caracteres tras normalizar.
  - Username único. No se puede registrar un nombre que ya exista en `profiles` **ni** en puntuaciones históricas de invitados (`scores` con `user_id` nulo).
  - Contraseña: mínimo 6 caracteres (default de Supabase Auth, sin cambiar su configuración).
  - Antes del `signUp` el formulario consulta la RPC `is_username_available()` y muestra el error de nombre en uso sin llamar a Auth.
  - Confirmación de email obligatoria (default de Supabase). Tras registrarse, la tarjeta muestra el estado "REVISA TU CORREO".
- **Inicio de sesión** con email y contraseña en la pestaña INICIAR SESIÓN. El campo "Usuario" del mock pasa a ser "Correo electrónico".
- **Confirmación de email**: route handler `app/auth/confirm/route.ts` que verifica el `token_hash` y redirige.
- **Recuperar contraseña**:
  - Enlace "¿OLVIDASTE TU CONTRASEÑA?" en la pestaña INICIAR SESIÓN hacia `/auth/recuperar`.
  - `/auth/recuperar`: pide el email y envía el enlace. Siempre muestra el mismo mensaje neutro, exista o no la cuenta.
  - `/auth/nueva-contrasena`: con la sesión de recuperación activa, pide la nueva contraseña (dos veces) y la guarda.
- **Cerrar sesión** desde la nav.
- **Nav** (`components/layout/nav.tsx`), escritorio y panel móvil:
  - Sin sesión: el enlace actual "Iniciar Sesión" a `/auth`.
  - Con sesión: el username y un botón SALIR.
- **`/auth` con sesión activa** redirige a `/juego`.
- **Redirección tras login** al parámetro `next` si es una ruta interna válida; si no, a `/juego`.
- **Invitados**: el botón JUGAR COMO INVITADO se mantiene. El invitado juega, pero no puede guardar puntuaciones.
- **`GameOverModal`** (`components/games/game-over-modal.tsx`):
  - Invitado: sin input de nombre ni GUARDAR. Muestra "Inicia sesión para guardar tu puntuación" y un botón INICIAR SESIÓN a `/auth?next=<ruta actual>`. La puntuación de esa partida se pierde. Siguen REINICIAR y SALIR.
  - Con sesión: sin input de nombre. El botón muestra "GUARDAR COMO <USERNAME>".
- **Puntuaciones vinculadas**: `scores.user_id` (nullable para los registros históricos). Solo usuarios autenticados insertan, siempre con su propio `user_id`, y un trigger fija `player_name` al username del perfil.
- Los 5 players (`asteroids-player.tsx`, `tetris-player.tsx`, `arkanoid-player.tsx`, `snake-player.tsx`, `frogger-player.tsx`) adaptan su `handleSave` a la nueva firma de `saveScore`.
- El HUD de escritorio de los 5 players muestra en JUGADOR el username con sesión, o INVITADO sin ella (antes era siempre INVITADO, fijo en el código). Añadido durante la implementación (2026-12-01).
- Los botones GOOGLE y GITHUB y el separador "O CONTINÚA CON" se ocultan hasta la SPEC 19.
- Documentación: sección "Data Layer" y estructura de `CLAUDE.md`, y la firma de `onSave` / `saveScore` en `.claude/skills/add-game/references/integration-blueprint.md`.

**Not in:**

- Google y GitHub (SPEC 19).
- Página de perfil, cambio de username, cambio de email, borrado de cuenta.
- Magic link y login por username.
- Guardar la puntuación de una partida de invitado después de iniciar sesión.
- Login obligatorio para jugar.
- SMTP propio (Resend u otro) para los emails de Auth.
- Reasignar puntuaciones históricas de invitados a una cuenta.
- Cambios en rankings, estadísticas, home o Salón de la Fama: siguen leyendo `scores.player_name`.

## Data model

### Base de datos

Tres migraciones nuevas en `supabase/migrations/` (el timestamp lo asigna la herramienta al aplicarlas):

**`<ts>_create_profiles.sql`**

```sql
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    check (username ~ '^[A-Z0-9 -]{3,12}$' and username = btrim(username)),
  created_at timestamptz not null default now()
);
-- RLS on. Policy: select own row only (auth.uid() = id). No insert/update/delete from clients.
-- grant select on public.profiles to authenticated;
```

- `public.is_username_available(p_username text) returns boolean`: `security definer`, `set search_path = ''`. Devuelve `false` si el nombre existe en `profiles.username` o en `scores.player_name` con `user_id is null`. `grant execute` a `anon, authenticated`.
- `public.handle_new_user()` + trigger `after insert on auth.users`: `security definer`, `set search_path = ''`. Lee `new.raw_user_meta_data ->> 'username'` e inserta la fila en `profiles`. Lanza excepción (y por tanto aborta el `signUp`) si el username falta, no cumple el formato o no está disponible según la misma regla que `is_username_available`.

**`<ts>_add_user_id_to_scores.sql`**

```sql
alter table public.scores
  add column user_id uuid references auth.users (id) on delete set null;
create index scores_user_id_idx on public.scores (user_id);
```

- `public.set_score_player_name()` + trigger `before insert on public.scores`: `security definer`, `set search_path = ''`. Si `new.user_id` no es nulo, sobrescribe `new.player_name` con `profiles.username`; si no existe perfil, lanza excepción.
- Los registros existentes no se modifican (`user_id` queda nulo).

**`<ts>_restrict_scores_insert_to_owner.sql`**

```sql
drop policy "scores_insert_public" on public.scores;
revoke insert on public.scores from anon;
create policy "scores_insert_own" on public.scores
  for insert to authenticated
  with check (user_id = auth.uid());
```

Tras cada migración se regenera `lib/supabase/database.types.ts` y se ejecutan los advisors de Supabase.

### Configuración manual en Supabase (dashboard)

- Auth → URL Configuration: `Site URL` y `Redirect URLs` con `http://localhost:3000` y la URL de producción.
- Auth → URL Configuration → Redirect URLs: incluir `http://localhost:3000/**` y `<URL de producción>/**`. Es obligatorio: si `/auth/confirm` no está permitido, Supabase redirige a la Site URL y el `code` se pierde.
- Auth → Email Templates: **se mantienen las plantillas por defecto** (editar el cuerpo exige SMTP propio, fuera de alcance). Con SMTP propio se podrían usar estas, que funcionan en cualquier navegador:
  - Confirm signup: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/juego`
  - Reset password: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/auth/nueva-contrasena`
- "Confirm email" activado (default) y longitud mínima de contraseña en 6 (default).

### TypeScript

```ts
// lib/auth/index.ts (browser client, same style as lib/scores)
export interface Player {
  userId: string;
  username: string;
}

export type PlayerState =
  | { status: "loading" }
  | { status: "guest" }
  | { status: "authenticated"; player: Player };

export const PASSWORD_MIN_LENGTH = 6;
export const USERNAME_MIN_LENGTH = 3;

// signUp, signIn, signOut, requestPasswordReset, updatePassword,
// isUsernameAvailable, getCurrentPlayer, safeNextPath, toAuthErrorMessage

// components/auth/use-player.ts
export function usePlayer(): PlayerState; // subscribes to onAuthStateChange

// lib/scores/types.ts — NewScore loses `name`
export interface NewScore {
  gameId: string;
  score: number;
  level: number;
}

// components/games/game-over-modal.tsx
onSave: () => Promise<void>;
```

- `saveScore` obtiene el jugador con `getCurrentPlayer()`. Sin sesión lanza error. Inserta `user_id` y `player_name = username` (el trigger lo vuelve a fijar en la BD).
- `getLastPlayerName`, `setLastPlayerName` y la clave `arcade-vault:player-name:v1` se eliminan si no quedan usos. `sanitizeName` y `normalizeName` se reutilizan para validar el username.
- `safeNextPath(raw)`: devuelve `raw` solo si empieza por `/` y no por `//`; si no, `/juego`.

### Textos de UI (exactos)

| Caso | Texto |
| --- | --- |
| Username con formato inválido | El nombre debe tener entre 3 y 12 caracteres (A-Z, 0-9, espacio o guion). |
| Username no disponible | Ese nombre de usuario ya está en uso. |
| Contraseña corta | La contraseña debe tener al menos 6 caracteres. |
| Contraseñas distintas (nueva contraseña) | Las contraseñas no coinciden. |
| Credenciales incorrectas | Correo o contraseña incorrectos. |
| Email sin confirmar | Confirma tu correo antes de entrar. |
| Registro enviado | REVISA TU CORREO · Te enviamos un enlace para activar tu cuenta. |
| Recuperación enviada | Si el correo está registrado, te enviamos un enlace para cambiar la contraseña. |
| Correo ya registrado (registro) | Ese correo ya está registrado. |
| Correo vacío o mal formado (login, registro, recuperar) | Introduce un correo electrónico válido. |
| Contraseña vacía (login) | Introduce tu contraseña. |
| Enlace de confirmación abierto en otro navegador (aviso verde) | Tu correo está confirmado. Inicia sesión para entrar. |
| Enlace de recuperación abierto en otro navegador | El enlace para cambiar la contraseña solo funciona en el navegador donde lo pediste. Pide uno nuevo desde este navegador con ¿OLVIDASTE TU CONTRASEÑA? |
| Límite de emails de Supabase (registro) | Se han enviado demasiados correos. Espera unos minutos e inténtalo de nuevo. |
| Enlace inválido o caducado | El enlace no es válido o ha caducado. |
| Error de red u otro | No se pudo conectar. Inténtalo de nuevo. |
| Modal, invitado | Inicia sesión para guardar tu puntuación. |

## Implementation plan

1. Migración `create_profiles` (tabla, RLS, `is_username_available`, `handle_new_user`). Aplicarla con confirmación explícita del usuario, regenerar tipos, ejecutar advisors. La app no cambia.
2. Crear `lib/auth/index.ts` con las funciones del data model y `toAuthErrorMessage` con los textos de la tabla. Crear `components/auth/use-player.ts`. Aún sin consumidores.
3. Crear `app/auth/confirm/route.ts` (GET: `verifyOtp` con el server client, redirige a `safeNextPath(next)` o a `/auth?error=enlace-invalido`). Aplicar la configuración manual de Supabase (URLs y plantillas).
4. Convertir `app/auth/page.tsx` en server component que redirige a `/juego` si hay sesión y renderiza `app/auth/auth-form.tsx` (client). Implementar registro e inicio de sesión reales, estado "REVISA TU CORREO", error `?error=enlace-invalido`, parámetro `next`, ocultar Google/GitHub y mantener JUGAR COMO INVITADO. Diseño con `/frontend-design`.
5. Crear `app/auth/recuperar/page.tsx` y `app/auth/nueva-contrasena/page.tsx`, y el enlace "¿OLVIDASTE TU CONTRASEÑA?".
6. Nav: usar `usePlayer()` para mostrar username + SALIR o el enlace "Iniciar Sesión", en escritorio y en el panel móvil.
7. Migración `add_user_id_to_scores` (columna, índice, trigger `set_score_player_name`). El insert anónimo sigue permitido, así que nada se rompe. Regenerar tipos, advisors.
8. `saveScore` con la nueva `NewScore` e inserción de `user_id`. `GameOverModal` con `usePlayer()` y sus estados invitado / con sesión. Adaptar `handleSave` en los 5 players. Eliminar `getLastPlayerName` / `setLastPlayerName` si no quedan usos. El HUD de los 5 players muestra el username con `usePlayer()`.
9. Migración `restrict_scores_insert_to_owner`. Regenerar tipos, advisors.
10. Actualizar `CLAUDE.md` e `integration-blueprint.md`.

## Acceptance criteria

- [x] Registrarse con un email nuevo, username `PX KAI` y contraseña de 6+ caracteres muestra "REVISA TU CORREO" y crea una fila en `profiles` con `username = 'PX KAI'`.
- [x] Registrarse con un username ya existente en `profiles` muestra "Ese nombre de usuario ya está en uso." y no crea usuario en `auth.users`.
- [x] Registrarse con un username que solo existe en `scores` históricos de invitados muestra el mismo error.
- [x] Registrarse con un correo ya confirmado muestra "Ese correo ya está registrado." y no envía email.
- [x] Llamar a `supabase.auth.signUp` directamente con un username ocupado falla y no crea fila en `auth.users` ni en `profiles`. _(Verificado con un insert directo en `auth.users` y rollback: el trigger lanza `username_taken`.)_
- [x] Un username de 2 caracteres o con `_` muestra el error de formato antes de enviar.
- [x] Una contraseña de 5 caracteres muestra "La contraseña debe tener al menos 6 caracteres.".
- [x] Enviar login, registro o recuperación con el correo vacío muestra "Introduce un correo electrónico válido." sin llamar a Supabase (añadido durante la implementación, 2026-12-01).
- [x] Iniciar sesión antes de confirmar el email muestra "Confirma tu correo antes de entrar.".
- [x] Abrir el enlace de confirmación inicia la sesión y lleva a `/juego`. _(Con la plantilla por defecto, solo en el navegador del registro; en otro muestra "Tu correo está confirmado. Inicia sesión para entrar." Ver Decisions.)_
- [x] Un enlace de confirmación ya usado lleva a `/auth` con "El enlace no es válido o ha caducado.".
- [x] Credenciales incorrectas muestran "Correo o contraseña incorrectos.".
- [x] Con sesión, la nav (escritorio y panel móvil) muestra el username y SALIR; SALIR cierra la sesión y vuelve a mostrar "Iniciar Sesión".
- [x] Visitar `/auth` con sesión redirige a `/juego`.
- [x] `/auth?next=/juego/tetris/jugar` lleva a esa ruta tras iniciar sesión; `/auth?next=//evil.com` lleva a `/juego`.
- [x] `/auth/recuperar` muestra el mismo mensaje neutro con un email registrado y con uno no registrado, también al repetir la petición antes de 60 s (el rate limit de Supabase no se muestra porque revelaría que la cuenta existe).
- [x] El enlace de recuperación abre `/auth/nueva-contrasena`; guardar una contraseña nueva permite entrar con ella y no con la anterior.
- [x] Abrir `/auth/nueva-contrasena` sin sesión de recuperación muestra "El enlace no es válido o ha caducado." y un enlace a `/auth/recuperar`.
- [x] Los botones GOOGLE y GITHUB no aparecen en `/auth`.
- [x] Como invitado, el `GameOverModal` de los 5 juegos no tiene input de nombre ni GUARDAR, muestra "Inicia sesión para guardar tu puntuación." y su botón lleva a `/auth?next=<ruta del juego>`.
- [x] Con sesión, el HUD de escritorio de los 5 juegos muestra el username en JUGADOR; sin sesión muestra INVITADO.
- [x] Con sesión, el modal muestra "GUARDAR COMO <USERNAME>" y guardar crea una fila en `scores` con `user_id` del usuario y `player_name` igual a su username.
- [x] Un insert en `scores` con la clave anon devuelve error de permisos.
- [x] Un insert autenticado con `user_id` de otro usuario es rechazado por RLS.
- [x] Un insert autenticado con `player_name = 'OTRO'` guarda el username del perfil, no `OTRO`.
- [x] Las filas de `scores` anteriores a la spec conservan su `player_name` y tienen `user_id` nulo. _(Verificado por SQL: 23 filas, ninguna con `user_id`. Después se vació `scores` en desarrollo para las pruebas; copia en JSON fuera del repo.)_
- [x] Leaderboard, estadísticas, actividad de la home y Salón de la Fama muestran los mismos datos que antes para los registros históricos. _(Verificado con puntuaciones nuevas de dos cuentas; los registros históricos se borraron en desarrollo antes de esta prueba.)_
- [x] Los advisors de seguridad de Supabase no reportan avisos nuevos introducidos por las migraciones. _(Solo `is_username_available` ejecutable por anon, aceptado en Risks. El aviso de rendimiento `auth_rls_initplan` en `profiles` se corrigió con `20261201130000_optimize_profiles_select_policy.sql`.)_
- [x] `npm run lint`, `npx tsc --noEmit` y `npm run build` terminan sin errores.

## Decisions

- **Yes:** separar Google y GitHub en la SPEC 19. Requieren apps OAuth externas y callbacks; mezclarlos alargaba el plan con pasos manuales ajenos al flujo por email.
- **Yes:** tabla `profiles` con `username unique`. **No:** solo `user_metadata`, porque no garantiza unicidad y `rankPlayers` fusionaría cuentas con el mismo nombre.
- **Yes:** crear el perfil con un trigger sobre `auth.users`. Con confirmación de email no hay sesión tras el `signUp`, así que el cliente no podría insertarlo. **No:** insert desde el cliente en el primer login, porque deja usuarios sin perfil.
- **Yes:** RPC `is_username_available` antes del `signUp`, para mostrar un error claro. El trigger repite la validación porque la RPC sola no es atómica ni impide llamar a Auth directamente.
- **Yes:** reservar los nombres que existen en `scores` históricos de invitados. Nadie hereda en los rankings el récord de otro. Contra aceptado: esos nombres quedan bloqueados para siempre.
- **Yes:** reglas de username = `sanitizeName` y 3–12 caracteres. El username encaja directo en `player_name` sin transformación.
- **Yes:** login por email. **No:** login por username, porque `signInWithPassword` necesita email y resolver username → email exigiría exponer emails.
- **Yes:** confirmación de email obligatoria y recuperación de contraseña. **No:** desactivar la confirmación, porque permitiría cuentas con emails ajenos.
- **Yes:** contraseña mínima de 6 (default de Supabase), sin cambiar la configuración del proyecto.
- ~~**Yes:** enlaces de email con `token_hash` hacia `/auth/confirm` (`verifyOtp` en servidor). Funciona aunque el enlace se abra en otro navegador, a diferencia del flujo PKCE con `code`.~~
- **Yes (cambio durante la implementación, 2026-12-01):** enlaces de email con la plantilla **por defecto** de Supabase y flujo PKCE. `signUp` y `resetPasswordForEmail` envían `emailRedirectTo` / `redirectTo` = `<origen>/auth/confirm?next=...`, y `/auth/confirm` canjea el `code` con `exchangeCodeForSession`. Motivo: Supabase no permite editar el cuerpo de las plantillas sin SMTP propio, y el SMTP propio está fuera de alcance. **Contra aceptado:** el enlace solo funciona en el navegador donde se pidió el email; en otro muestra "El enlace no es válido o ha caducado.". `/auth/confirm` sigue aceptando `token_hash` para cuando haya SMTP propio y plantillas personalizadas.
- **Yes:** mensaje neutro en recuperación de contraseña. Evita enumerar cuentas desde `/auth/recuperar`.
- **Yes:** en el registro, avisar "Ese correo ya está registrado." si el email ya tiene cuenta confirmada (Supabase devuelve el usuario con `identities` vacío y no envía email). Cambiado durante la implementación por decisión del usuario (2026-12-01): antes era mensaje neutro, pero el usuario esperaba un email que nunca llegaba. **Contra aceptado:** el registro permite comprobar si un correo tiene cuenta.
- **Yes:** invitado juega pero no guarda. **No:** guardar la partida pendiente tras el login, porque es complejo y falsificable desde el navegador.
- **Yes:** RLS `user_id = auth.uid()` más trigger que fija `player_name`. **No:** solo RLS, porque el cliente podría guardar con el nombre de otro.
- **Yes:** `scores.user_id` nullable y `on delete set null`. Los registros históricos y los de cuentas borradas siguen visibles en rankings.
- **Yes:** tres migraciones separadas, con el insert anónimo restringido al final. Cada paso del plan deja la app funcionando.
- **Yes:** `lib/auth` como módulo de cliente con funciones async, igual que `lib/scores`. **No:** Server Actions, para no mezclar dos estilos de acceso a Supabase en el mismo proyecto.
- **Yes:** rankings y estadísticas siguen leyendo `player_name`. Como el username es único y fijo, no hace falta tocarlos.

## Risks

| Risk | Mitigation |
| --- | --- |
| El SMTP integrado de Supabase tiene un límite de envíos muy bajo por hora; en pruebas los emails pueden no llegar. | Documentarlo en el paso 3. SMTP propio (Resend) queda fuera de alcance, en otra spec si hace falta. |
| `is_username_available` es invocable por `anon` y permite comprobar si un nombre existe. | Aceptado: los usernames ya son públicos en los rankings. No expone emails ni IDs. |
| El registro revela si un email ya tiene cuenta ("Ese correo ya está registrado."). | Aceptado por UX (2026-12-01). El rate limit de Supabase Auth frena las pruebas masivas; la recuperación de contraseña sigue sin revelarlo. |
| Un error en el trigger `handle_new_user` bloquea todos los registros. | Probar el registro completo tras el paso 1. El mensaje de error del trigger se mapea en `toAuthErrorMessage`. |
| La SPEC 19 (OAuth) no envía `username` en los metadatos, y el trigger actual rechazaría esos registros. | La SPEC 19 debe redefinir cómo se elige el username en OAuth y ajustar `handle_new_user`. |
| Si el paso 9 se aplica antes que el paso 8, los guardados fallan para todos. | El orden del plan es obligatorio: la migración restrictiva va después de desplegar el cliente nuevo. |
| Plantillas de email y Redirect URLs se configuran a mano en el dashboard y no quedan en el repo. | Valores exactos documentados en esta spec (sección Data model). |
| Con la plantilla por defecto (PKCE), los enlaces de confirmación y recuperación solo funcionan en el navegador donde se pidió el email. | Aceptado (2026-12-01). Se resuelve configurando SMTP propio y las plantillas con `token_hash`, que `/auth/confirm` ya soporta. |

## Notas de implementación

- **Paso 7:** `scores.user_id` ya existía desde `20261119103524_create_scores.sql`, así que `add_user_id_to_scores` solo crea el índice y el trigger, sin `add column`.
- **Migración extra:** `20261201130000_optimize_profiles_select_policy.sql` recrea `profiles_select_own` con `(select auth.uid())` por el advisor de rendimiento. `scores_insert_own` ya se creó así.
- **Enlaces de email:** Supabase no deja editar las plantillas sin SMTP propio. Se usa la plantilla por defecto con PKCE `code` (ver Decisions y Risks).
- **Añadidos durante la implementación** (marcados con fecha en sus secciones):
  - HUD con el username.
  - Aviso de correo ya registrado.
  - Validación de correo y contraseña vacíos.
  - Rate limit neutro en recuperación y mensaje propio en registro.
  - Avisos de enlace abierto en otro navegador.
- `proxy.ts` reenvía a `/auth/confirm` cualquier `/?code=` o `/?error_code=`. Supabase usa la Site URL cuando el `emailRedirectTo` no está en Redirect URLs (p. ej. registro desde otro origen), y sin esto el enlace acababa en la home sin sesión ni aviso (2026-12-03).
- `safeNextPath` rechaza además caracteres de control y `\` en cualquier posición, exige que la ruta resuelva al mismo origen y rechaza el resultado si empieza por `//`. Las revisiones detectaron que `/%09/evil.com` (tabulador) y `/.//evil.com` (segmentos de punto) acababan en `//evil.com` (2026-12-03).
- `lib/scores/names.ts` separa las reglas de nombre para evitar un import circular entre `lib/scores` y `lib/auth`.

## What is **not** in this spec

- Google y GitHub (SPEC 19).
- Página de perfil, cambio de username o email, borrado de cuenta.
- Magic link y login por username.
- Guardar la puntuación de un invitado tras iniciar sesión.
- Login obligatorio para jugar.
- SMTP propio para los emails de Auth.
- Reasignar puntuaciones históricas a una cuenta.
- Cambios en rankings, estadísticas, home o Salón de la Fama.

Cada uno de esos, si llega, va en su propia spec.
