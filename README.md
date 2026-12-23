# Yacyretá: simulador 3D de la central hidroeléctrica

Ponete al mando de 20 turbinas Kaplan: regulá el caudal, seguí la demanda y sostené la red en 50 Hz. Funciona en el navegador, sin instalar nada.

**[Abrir el simulador](https://gonzalojbonifacio.github.io/yacyreta-simulador/)**

![Corte 3D de una unidad con el tablero de mando](portada.jpg)

**Es una simulación de estudio independiente, no oficial.** Los datos publicados y los estimados están separados, con su fuente, en el botón **Datos y fuentes**.

## Qué se puede hacer

- **Modo libre:** mover el río, el salto, la demanda y cada unidad, o partir de cinco situaciones, entre ellas un arranque en negro.
- **Misiones:** ola de calor, bajante, crecida y salida de servicio de una turbina, con puntaje y explicación.
- **Cómo funciona:** ocho pasos sobre el modelo 3D, del embalse a los 50 Hz.
- Recorrer la represa, la sala de máquinas, el corte de la unidad y el interior de la turbina.

## Qué se calcula

- Potencia de cada unidad: ρ·g·Q·H·η, con palas y álabes guía regulables.
- Frecuencia de la red a partir de la inercia de los rotores, el estatismo y la regulación secundaria.
- Nivel del embalse, vertido, alivio de carga y riesgo de cavitación.

El agua en movimiento, el paisaje y la espuma son representación visual.

## Pruebas

75 pruebas automáticas. Incluyen el balance de potencia, los transitorios de frecuencia y que cada misión se gane operando bien y no alcance sin intervenir.

## Código

TypeScript y Three.js, en [codigo](codigo). Con Node.js instalado:

```
cd codigo
npm install
npm run dev
npm run verificar
```

## Límites

- La colina de rendimiento, la inercia, las pérdidas y los límites de cavitación son estimados: no hay datos públicos completos.
- El relieve y la obra son esquemáticos.
- No sirve para operar ni evaluar la central real.
