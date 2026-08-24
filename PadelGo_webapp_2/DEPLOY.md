# Cómo poner PadelGo en marcha de verdad

Esta versión guarda las reservas en una base de datos real. El pago se hace
en el club (no hay cobro online todavía), así que solo necesitas **2 cuentas
gratuitas**, no 3. Ninguna la puedo crear yo por ti porque piden confirmar tu
email, pero cada paso es corto y te digo exactamente qué copiar y dónde
pegarlo.

Usa **donvitocapisci@gmail.com** para registrarte en las dos.

---

## Paso 1 — Supabase (la base de datos)

Supabase es donde se guardan de verdad los clubs, las pistas y las reservas.

1. Ve a [supabase.com](https://supabase.com) y crea una cuenta con
   donvitocapisci@gmail.com.
2. Crea un proyecto nuevo (elige un nombre, una contraseña para la base de
   datos — guárdala en un sitio seguro — y una región cercana, ej. "West EU").
3. Espera 1-2 minutos a que el proyecto termine de crearse.
4. Ve a **SQL Editor** (menú izquierdo) → **New query**.
5. Abre el archivo `supabase/schema.sql` de esta misma carpeta, copia **todo**
   su contenido, pégalo en el editor y pulsa **Run**. Esto crea las tablas y
   deja un club de ejemplo con 3 pistas ya cargado.
6. Ve a **Project Settings** (icono de engranaje) → **API**. Ahí verás:
   - **Project URL** (algo como `https://abcdefgh.supabase.co`)
   - **anon public** key (una clave larga)

   Envíame los dos. Son claves públicas, seguras para compartir — la
   seguridad de verdad la dan las políticas de la base de datos, no el
   secreto de esta clave.

---

## Paso 2 — Vercel (donde vive la web, con una URL real)

Vercel es gratis para este tamaño de proyecto y es lo que le da a tu app una
dirección real (ej. `https://padelgo.vercel.app`) a la que apuntar el QR o
el enlace que le des al club.

Esta parte la publicas tú mismo directamente desde el navegador — es
literalmente arrastrar una carpeta, nada de terminales ni comandos:

1. Ve a [vercel.com](https://vercel.com) y entra con
   donvitocapisci@gmail.com (o crea la cuenta si no lo has hecho ya).
2. Ve a [vercel.com/drop](https://vercel.com/drop).
3. Descarga el archivo `PadelGo_webapp.zip` que te mandé por el chat (ya
   lleva `js/config.js` relleno con los datos de tu Supabase) y arrástralo
   directamente sobre esa página, o pulsa para elegirlo desde tus archivos.
4. Ponle un nombre al proyecto (ej. "padelgo") y pulsa **Deploy**.
5. En 10-20 segundos te da una URL real (algo como
   `https://padelgo-xxxx.vercel.app`) — esa es la que le das al club.

**Nota:** Vercel Drop crea un proyecto nuevo (con URL nueva) cada vez que lo
usas — bien para la primera publicación, pero no para actualizar. Para las
siguientes veces, sigue el apartado "Cómo actualizar la app" más abajo, que
mantiene siempre la misma URL.

---

## Cómo actualizar la app cuando te mande cambios (una sola vez para configurar)

Ya tienes la app publicada con una URL fija (ej.
`https://padelgowebapp1.vercel.app`). Para que futuras actualizaciones se
publiquen ahí mismo, sin crear una URL nueva cada vez ni tener que
reconfigurar Supabase, conecta el proyecto a GitHub. Se hace una sola vez;
después, actualizar es solo subir archivos nuevos.

### Configuración inicial (una vez)

1. Ve a [github.com](https://github.com) y crea una cuenta con
   donvitocapisci@gmail.com.
2. Pulsa **New repository**, ponle un nombre (ej. "padelgo-webapp"), déjalo
   como quieras (público o privado) y créalo vacío (sin plantillas).
3. En la página del repositorio, pulsa **Add file → Upload files**.
4. Descomprime el zip que te mando y arrastra **todo el contenido de la
   carpeta** (los archivos y las subcarpetas `css`, `js`, `icons`,
   `supabase`, etc.) sobre esa página. Confirma el commit ("Commit changes").
5. Ve a tu proyecto en Vercel (`padelgowebapp1`) → **Settings → Git** →
   conecta ese repositorio de GitHub.

### Cada vez que te mande una actualización

1. Descomprime el zip nuevo.
2. En GitHub, en tu repositorio, **Add file → Upload files** otra vez, y
   arrastra los archivos actualizados (sobrescribe a los que ya había).
3. Confirma el commit — Vercel detecta el cambio y publica solo, en 10-20
   segundos, en la misma URL de siempre.

---

## Qué te voy a pedir, resumido

| De dónde | Qué copiar |
|---|---|
| Supabase → Project Settings → API | Project URL |
| Supabase → Project Settings → API | anon public/publishable key |

Con esos 2 datos relleno `js/config.js` (ya hecho) — el último paso, publicar
en Vercel, lo haces tú mismo en el navegador con Vercel Drop (arriba), sin
necesitar nada más de mí.

---

## Vincular tu primer club real

Los datos de ejemplo del `schema.sql` crean "Club Pádel Demo" con 3 pistas,
sin dueño asignado. Cuando tengas tu primer club piloto:

1. Pide al responsable del club que entre en la app y se registre con su
   email (recibirá un enlace mágico, sin contraseña).
2. En Supabase → **Table Editor** → tabla `clubs`, edita la fila del club
   (o crea una nueva con el nombre real) y en la columna `owner_id` pega el
   `id` de ese usuario (lo encuentras en **Authentication → Users**).
3. Ese usuario ya puede entrar en "Vista club" dentro de la app y ver su
   panel de gestión, incluida la opción de añadir reservas manuales desde
   recepción.

(Si lo prefieres, dímelo cuando llegue el momento y te preparo un formulario
dentro de la propia app para hacer esto sin tocar Supabase directamente.)

---

## Actualizaciones de la base de datos (migraciones)

Como tu Supabase ya tiene datos reales, cuando cambio la estructura de la
base de datos (por ejemplo, para añadir una función nueva) no basta con
volver a pegar `schema.sql` — te mando además un archivo de migración
pequeño, solo para ese cambio. Se pega igual que el paso 1: **SQL Editor →
New query → pegar todo → Run**. Son seguros de ejecutar aunque los pegues
por error dos veces.

- `supabase/migration_001_terracita.sql` — ya aplicada (cambió el club de
  ejemplo a "La Terracita Pádel" con sus 2 pistas y precios reales).
- `supabase/migration_002_horarios_por_pista.sql` — **nueva, pendiente de
  aplicar**. Añade la posibilidad de que cada pista tenga sus propias horas
  de reserva (ver siguiente apartado).

---

## Horarios propios por pista

Antes todas las pistas compartían el mismo horario de reservas. Ahora cada
pista tiene el suyo, editable por ti sin tocar Supabase:

1. Entra en "Vista club" con tu usuario de administrador.
2. Baja hasta **"Horarios por pista"**. Verás cada pista con sus horas
   actuales en forma de etiquetas.
3. Para quitar una hora, pulsa la **×** de esa etiqueta.
4. Para añadir una hora, elígela en el reloj y pulsa **"+ Añadir hora"**.

Los cambios se guardan al momento y ya afectan a lo que ven los jugadores al
reservar. Así puedes, por ejemplo, dejar la Pista 1 disponible hasta las
19:30 y la Pista 2 hasta las 20:00, si un día no quieren que se juegue más
tarde en una de ellas.

**Recuerda aplicar antes `migration_002_horarios_por_pista.sql`** (apartado
anterior) — si no, esta sección del panel no funcionará porque la base de
datos todavía no tiene dónde guardar los horarios.

---

## Instalar la app en el móvil (PWA)

Una vez publicada, cualquiera puede "instalarla" sin pasar por ninguna
tienda de apps:

- **Android (Chrome):** abrir el enlace → menú (⋮) → "Añadir a pantalla de
  inicio".
- **iPhone (Safari):** abrir el enlace → botón compartir → "Añadir a
  pantalla de inicio".

Queda como un icono más en el móvil, a pantalla completa, sin barra de
navegador.

---

## Sobre el pago online (para el futuro)

Ahora mismo el pago siempre es "en el club" — más simple de lanzar y de
entender para los primeros clubs piloto. El código ya tenía preparada la
integración con Stripe para pago online con tarjeta; la he quitado por
ahora para no complicar el primer despliegue, pero se puede volver a añadir
en cualquier momento sin rehacer nada, cuando te interese ofrecerlo.

---

## Qué NO incluye todavía esta versión

Para ser honesto sobre el alcance: esta es una base sólida y funcional, no
un producto terminado. Cosas que faltan antes de venderlo a más clubs:

- Un formulario para que un club se dé de alta solo (hoy se hace a mano en
  Supabase, ver arriba).
- Pago online con tarjeta (ver apartado anterior).
- Notificaciones push / recordatorios por email antes del partido.
- Panel para que el club edite el nombre y el precio de sus propias pistas
  desde la app (hoy se edita en la tabla `courts` de Supabase; los
  **horarios** de cada pista sí se editan ya desde el panel, ver arriba).

Todo esto es ampliable sobre la misma base — dímelo cuando quieras que
sigamos con la siguiente pieza.
