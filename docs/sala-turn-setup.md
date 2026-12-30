# Sala tablet-ordenador: activar TURN (opcional)

Sin TURN la sala funciona igual (STUN + respaldo por servidor). TURN solo mejora el **vídeo directo** cuando
ordenador y tablet están en redes móviles distintas (CGNAT). Las órdenes de la tablet NO dependen de TURN.

1. En Cloudflare (dash.cloudflare.com → Realtime → TURN) crear una **TURN key**. Apunta el *Key ID* y el *API token*.
   Precio (consultado 2026-12-17): 0,05 USD/GB, 1.000 GB/mes gratis. Región UE: no verificada.
2. En Render, servicio de la API (`traininghub-api-eu`), añadir las variables de entorno:
   - `CLOUDFLARE_TURN_KEY_ID`
   - `CLOUDFLARE_TURN_API_TOKEN`
3. Redesplegar la API. Comprobación: en la sala, el estado muestra «enlace directo» también con datos móviles.

Seguridad: la clave solo vive en el servidor; el navegador recibe credenciales efímeras de 1 h por el WebSocket de la sala.
Si Cloudflare falla, la sala sigue con STUN y no se insiste durante 60 s.
Código: `backend/app/services/sala_ice.py`, mensaje `sala_ice_request` en `backend/app/api/v1/websocket.py`.
