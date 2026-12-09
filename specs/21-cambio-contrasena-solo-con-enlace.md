# SPEC 21 — Cambio de contraseña solo con enlace de recuperación

> **Status:** Aprobado
> **Depends on:** SPEC 18, SPEC 20
> **Date:** 2026-12-07
> **Objective:** Que `/auth/nueva-contrasena` solo deje cambiar la contraseña en los 5 minutos siguientes a abrir el enlace de recuperación del correo, y que Supabase exija reautenticación para cambiarla por la API.

## Why this spec exists

Hoy `app/auth/nueva-contrasena/page.tsx` solo comprueba que haya usuario (`getUser()`). Cualquier sesión abierta sirve, no solo la de recuperación. En un ordenador compartido con la sesión abierta, otra persona entra en `/auth/nueva-contrasena`, cambia la contraseña y se queda con la cuenta. El riesgo no viene del correo, sino del acceso físico a la sesión. Exigir el enlace del correo obliga a demostrar acceso al buzón.

## Scope

**In:**

- **Detección de la sesión de recuperación:** helper puro `isRecentRecovery(amr, nowSec, maxAgeSec)` en `lib/auth/recovery-session.ts` (seguro para servidor, como `safe-next-path.ts`). Devuelve true si algún elemento de `amr` tiene `method: "recovery"` y su `timestamp` tiene como mucho `RECOVERY_MAX_AGE_SEC = 300` segundos.
- **Página `/auth/nueva-contrasena`:** lee las claims con `supabase.auth.getClaims()`. Sin usuario, o sin recuperación reciente, muestra el bloque de error actual con el texto nuevo `AUTH_TEXT.recoveryRequired` ("Para cambiar la contraseña, pide un enlace a tu correo. El enlace vale 5 minutos.") y el botón PEDIR OTRO ENLACE. Con recuperación reciente, muestra el formulario como hoy.
- **Plan B (solo si el paso 1 demuestra que el `amr` no trae `"recovery"`):** `/auth/confirm` pone la cookie `httpOnly`, `secure`, `sameSite=lax` `av-recovery` con `maxAge` 300 cuando abre la sesión con `next === "/auth/nueva-contrasena"`. La página exige esa cookie en lugar del `amr`. Al guardar la contraseña, la cookie se borra.
- **Dashboard de Supabase:** activar Auth → Providers → Email → **Secure password change**. Supabase pide un nonce de reautenticación para cambiar la contraseña si la sesión no es reciente, aunque alguien llame a la API directamente.
- **Documentación:** `CLAUDE.md` (Data Layer → Auth configuration) recoge Secure password change y la regla de los 5 minutos. Se actualiza el comentario de `updatePassword()` en `lib/auth/index.ts`.

**Out of scope (for future specs):**

- Un botón CAMBIAR CONTRASEÑA para usuarios con sesión que pida la contraseña actual.
- Flujo de reautenticación con nonce (`auth.reauthenticate()`) en la UI.
- Cerrar las demás sesiones al cambiar la contraseña.
- Contraseñas para cuentas que solo usan OAuth.

## Data model

Esta spec no añade tablas ni columnas. Usa el `amr` del JWT de Supabase:

```ts
// Claim amr del access token (getClaims)
type AmrEntry = { method: string; timestamp: number }; // timestamp en segundos
const RECOVERY_MAX_AGE_SEC = 300;
```

Plan B: cookie `av-recovery` (valor `1`, `maxAge` 300, `httpOnly`).

## Implementation plan

1. Comprobar el `amr` real: abrir un enlace de recuperación en local y registrar temporalmente las claims en `page.tsx`. Anotar en la spec si trae `"recovery"`. Si no, seguir el plan B en los pasos 2 y 3.
   - **Resultado (2026-12-07):** la sesión abierta por el enlace de recuperación (PKCE, `/auth/confirm?code=...`) trae `amr: [{"method":"recovery","timestamp":1796668165}]`. Se usa el plan A; el plan B (cookie `av-recovery`) no se implementa.
2. Crear `lib/auth/recovery-session.ts` con `RECOVERY_MAX_AGE_SEC` e `isRecentRecovery()`, y exportarlos desde `lib/auth/index.ts`. Añadir `AUTH_TEXT.recoveryRequired`.
3. Usar el helper en `app/auth/nueva-contrasena/page.tsx` con `getClaims()`. Prueba manual: sesión normal → error; enlace del correo → formulario.
4. Activar Secure password change en el dashboard. Prueba manual: el enlace de recuperación sigue dejando guardar la contraseña.
5. Actualizar `CLAUDE.md` y el comentario de `updatePassword()`.

## Acceptance criteria

- [ ] Con sesión iniciada por email y contraseña, `/auth/nueva-contrasena` muestra el error y PEDIR OTRO ENLACE, no el formulario.
- [ ] Con sesión iniciada por Google o GitHub, pasa lo mismo.
- [ ] Sin sesión, la página muestra el error como hoy.
- [ ] Abriendo el enlace de recuperación en el mismo navegador, la página muestra el formulario y la contraseña nueva se guarda.
- [ ] Tras guardarla, se puede entrar con la contraseña nueva.
- [ ] Recargando la página más de 5 minutos después de abrir el enlace, se muestra el error.
- [ ] Secure password change está activado en Auth → Providers → Email.
- [ ] `CLAUDE.md` documenta Secure password change y la ventana de 5 minutos.
- [ ] `npm run lint`, `npx tsc --noEmit` y `npm run build` pasan.

## Decisions

- **Sí:** exigir el enlace del correo. Demuestra acceso al buzón, que quien solo tiene el ordenador no tiene.
- **No:** pedir la contraseña actual. Las cuentas OAuth no tienen, y quien recupera la ha olvidado.
- **Sí:** ventana de 5 minutos. Basta para escribir la contraseña y deja poco margen a quien use el ordenador después.
- **Sí:** `amr` del JWT con `getClaims()`. Lo firma Supabase y no depende de una marca nuestra.
- **Sí (plan B):** cookie `httpOnly` desde `/auth/confirm` solo si el `amr` no trae `"recovery"`.
- **Sí:** Secure password change. La puerta de la página es de UI; sin esto, alguien con el token podría llamar a `updateUser` por la API.

## Risks

| Risk | Mitigation |
| --- | --- |
| El `amr` de la recuperación por PKCE no trae `"recovery"` | El paso 1 lo comprueba antes de escribir código; si falla, se usa el plan B. |
| Secure password change solo pide nonce si la sesión tiene más de ~24 h | Cubre las sesiones viejas por la API. La puerta de 5 minutos cubre la UI. |
| El usuario tarda más de 5 minutos en escribir la contraseña | El error ofrece PEDIR OTRO ENLACE. |

## What is **not** in this spec

- Botón CAMBIAR CONTRASEÑA con la contraseña actual.
- Reautenticación con nonce en la UI.
- Cerrar otras sesiones al cambiar la contraseña.

Si alguna llega, va en su propia spec.
