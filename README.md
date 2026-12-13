# Floorly
<img width="1280" height="640" alt="social-preview" src="https://github.com/user-attachments/assets/946fcd3e-66e8-4150-9fb8-bf19c022545b" />

Recorrido virtual en 3D (Three.js) de pisos que estamos valorando: importa el plano desde una imagen, edítalo y paséate por él. Cada vivienda es un
`plan.json` con muros, huecos, habitaciones y mobiliario; el motor lo convierte en una escena 3D.

- Piso original: https://www.idealista.com/pro/pisojose233gmailcom/inmueble/112842475/

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5173  (?plan=puerto-tarna-11-real para abrir otro plano)
npm run validate   # valida todos los plan.json
npm test           # tests de regresión (la escena del piso original no debe cambiar)
npm run lint       # ESLint + typescript-eslint
npm run typecheck  # tsc en modo estricto sobre todo el código (TypeScript)
npm run build      # genera dist/
```

## Estructura

```
index.html, src/styles.css
src/main.ts              arranque, UI, cámara, bucle de render
src/app/                 visor: cámara y bucle (viewer), HUD, entrada, minimapa
src/engine/              escena, materiales, primitivas, catálogo, arquitectura, colisiones, luces, optimización
src/types/               tipos compartidos (plano, mobiliario, visor, materiales…)
src/plans/<id>/plan.json datos de cada vivienda (ver src/plans/README.md)
src/plans/<id>/furniture.ts  (opcional) mobiliario modelado a mano + acciones interactivas
public/textures/         texturas PBR en WebP (+ versiones @1k para móviles)
tests/                   Vitest: huella de la escena de cada plano
```

Despliegue: GitHub Actions (`.github/workflows/deploy.yml`) → Pages. En *Settings → Pages* la fuente debe ser **GitHub Actions**.
