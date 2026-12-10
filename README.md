# Visor 3D de viviendas

Recorrido virtual en primera persona (Three.js) de pisos que estamos valorando. Cada vivienda es un
`plan.json` con muros, huecos, habitaciones y mobiliario; el motor lo convierte en una escena 3D.

- Piso original: https://www.idealista.com/pro/pisojose233gmailcom/inmueble/112842475/

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5173  (?plan=demo-estudio para el plano de ejemplo)
npm run validate   # valida todos los plan.json
npm run build      # genera dist/
```

## Estructura

```
index.html, src/styles.css
src/main.js              arranque, UI, cámara, bucle de render
src/engine/              ctx, materiales, primitivas, catálogo de muebles, arquitectura, colisiones, luces, joysticks
src/plans/<id>/plan.json datos de cada vivienda (ver src/plans/README.md)
src/plans/<id>/furniture.js  (opcional) mobiliario modelado a mano + acciones interactivas
public/textures/         texturas PBR (color, bump, rugosidad)
```

Despliegue: GitHub Actions (`.github/workflows/deploy.yml`) → Pages. En *Settings → Pages* la fuente debe ser **GitHub Actions**.
