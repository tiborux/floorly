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
index.html, src/styles/        hoja de estilos por áreas (main.css las importa en orden)
src/main.ts              arranque
src/app/viewer/          el visor (viewer), render y calidad (rendering), cristal líquido de las pills (glass), jugador y cámara (player), entrada, postproceso, escenario exterior
src/app/editor/          editor de muros y mobiliario, agarre en primera persona, catálogo
src/app/ui/              interfaz: HUD, selector de planos, minimapa, etiquetas, ficha, nuevo plano
src/engine/              escena, materiales, primitivas, mobiliario paramétrico, arquitectura, colisiones, luces
src/types/               tipos compartidos (plano, mobiliario, visor, materiales…)
src/plans/<id>/plan.json datos de cada vivienda (ver src/plans/README.md)
src/plans/<id>/furniture.ts  (opcional) mobiliario modelado a mano + acciones interactivas
public/textures/         texturas PBR en WebP (+ versiones @1k para móviles)
tests/                   Vitest: huella de la escena de cada plano
```

Despliegue: GitHub Actions (`.github/workflows/deploy.yml`) → Pages. En *Settings → Pages* la fuente debe ser **GitHub Actions**.
