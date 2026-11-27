# Campeonato Nonguen · Pro Fondos 100 Años

Sitio estático (HTML/CSS/JS) del campeonato de fútbol de barrio en Nonguen.

- `index.html`: portada con el afiche, flyer de equipos confirmados, partido en vivo (marcador + reloj), llave del torneo e inscripción.
- `admin.html`: panel de la organización (clave de administración): confirmar equipos, añadir/editar, sortear la llave, marcar goles, controlar el reloj y cerrar partidos.

## Datos

Supabase (proyecto `kxldsjodgfonrrlwjbws`), tablas con prefijo `ngn_`:

| Tabla | Uso | Lectura pública |
|---|---|---|
| `ngn_teams` | equipos | solo confirmados |
| `ngn_team_contacts` | teléfono de cada equipo | no |
| `ngn_matches` | llave, marcador y reloj | sí |
| `ngn_settings` | minutos por tiempo, inscripciones abiertas | sí |
| `ngn_secret` | hash de la clave de admin | no |

Toda escritura pasa por funciones `security definer`:
- `ngn_register_team(...)`: inscripción pública (queda *pendiente*).
- `ngn_admin(clave, accion, datos)`: acciones de la organización, valida la clave.

La llave se arma sola según los equipos confirmados: 2 → final, 3-4 → semifinal, 5-8 → cuartos, 9-16 → octavos (hasta 64). Si no es potencia de 2, algunos equipos pasan libre a la segunda fase.

## Deploy

Cloudflare Pages conectado a este repo, sin comando de build, directorio de salida `/`.
