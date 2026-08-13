# El Espejo Oráculo

Instalación interactiva local que usa [UniFace](https://github.com/yakhyo/uniface) para mostrar IA en acción frente a una cámara. La experiencia se ejecuta en el navegador; un servicio Python local procesa los fotogramas y no necesita enviar imágenes a un servidor externo.

La narrativa guía a una persona a través de geometría facial, orientación de cabeza, sonrisa y una interpretación de edad y apariencia estimadas. Al finalizar, el espejo muestra **“Borrando tu reflejo…”** y reinicia la sesión para el siguiente participante.

## Funcionalidades

- Detección de rostro, landmarks de 106 puntos y seguimiento con BYTETracker.
- Estimación de pose con cubo 3D de UniFace.
- Detección de expresión y segmentación facial BiSeNet al sonreír.
- Estimación estabilizada de edad y apariencia a partir de 12 fotogramas.
- Guía para una persona y pausa automática si hay más de un rostro dentro de la zona de interacción.
- Reinicio automático: limpia la interfaz y los datos temporales de la sesión, conservando la cámara y los modelos cargados.
- Humo, glifos y puesta en escena visual en el navegador.

## Requisitos

Para Windows 10/11:

- Python **3.10 o superior** (se recomienda Python 3.11).
- Node.js **20 o superior**.
- Una cámara web y permiso del navegador para usarla.
- Conexión a internet sólo durante la primera instalación/descarga de dependencias y modelos de UniFace.

Opcionalmente, instala Git si quieres clonar o actualizar el repositorio desde GitHub.

## Inicio rápido (Windows)

1. Descarga o clona este repositorio.
2. Abre la carpeta `espejo-oraculo` en el Explorador de archivos.
3. Haz doble clic en `INICIAR.bat`, o abre PowerShell **dentro de esta carpeta** y ejecuta:

   ```powershell
   .\run.ps1
   ```

4. Espera la preparación inicial. La primera vez se crean el entorno Python, las dependencias web y los modelos necesarios; puede tomar varios minutos.
5. Abre [http://127.0.0.1:5173](http://127.0.0.1:5173).
6. Cuando el navegador lo solicite, permite el acceso a la cámara.

La experiencia espera a que UniFace y la cámara estén listos. No existe modo demostración: el recorrido comienza automáticamente cuando detecta una sola persona dentro de la guía central durante cuatro segundos.

### Si PowerShell no encuentra `run.ps1`

Ese error normalmente significa que PowerShell se abrió en otra carpeta. En lugar de ejecutar el comando desde `C:\Users\TU_USUARIO`, entra primero al proyecto:

```powershell
cd "C:\ruta\a\espejo-oraculo"
.\run.ps1
```

También puedes usar `INICIAR.bat`, que ya abre el script desde la ubicación correcta.

### Si no se detecta Python

Instala Python desde [python.org](https://www.python.org/downloads/) y marca la opción **Add Python to PATH**. Cierra y vuelve a abrir PowerShell antes de volver a ejecutar el lanzador.

Puedes comprobar la instalación con:

```powershell
py --version
```

## Instalación manual

Usa esta opción si quieres controlar los procesos por separado o desarrollar sin el lanzador.

### 1. Backend de UniFace

Desde la raíz del proyecto:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000 --reload
```

Si tu instalación de Python no usa el selector `py`, sustituye `py -3.11` por la ruta a `python.exe` o por `python`.

### 2. Interfaz web

En una segunda ventana de PowerShell, desde la raíz del proyecto:

```powershell
npm install
npm run dev
```

Abre [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite reenvía `/api` y `/ws` al backend local en el puerto `8000`.

## Uso de la instalación

1. Una persona se sitúa dentro de la guía tenue del centro.
2. Tras cuatro segundos de detección continua, el espejo captura el reflejo y comienza el recorrido.
3. Sigue las instrucciones: mira al centro, gira a la izquierda, a la derecha, vuelve al centro, eleva el rostro hacia la luz y sonríe.
4. El resultado final se conserva ocho segundos junto al mensaje de borrado.
5. El sistema se restablece y queda listo para otra persona.

Si hay más de una cara dentro de la guía, la experiencia se pausa y muestra:

> Mmmhh… demasiados reflejos se están mezclando.
> Uno solo debo ver.

Al volver a haber una sola persona, la actividad continúa donde se detuvo.

## Desarrollo y comprobaciones

| Acción | Comando |
| --- | --- |
| Ejecutar frontend | `npm run dev` |
| Compilar frontend | `npm run build` |
| Ejecutar backend | `python -m uvicorn backend.app:app --reload --port 8000` |
| Salud del backend | abrir `http://127.0.0.1:8000/api/health` |

Los modelos se cargan de manera perezosa: UniFace puede descargar o inicializar un modelo al llegar por primera vez a una etapa. Déjalo terminar antes de evaluar el rendimiento de esa etapa.

## Estructura del proyecto

```text
backend/app.py       WebSocket, sesión y módulos de UniFace
src/oracle.tsx       Narrativa, reloj de escenas y capas visuales
src/styles.css       Estilos principales
src/intro.css        Humo y transiciones de la introducción
src/session.css      Guía central, pausa de múltiples personas y borrado
public/smoke.mp4     Recurso de humo de la experiencia
run.ps1              Lanzador local para Windows
INICIAR.bat          Acceso directo al lanzador
```

## Privacidad y uso responsable

- Los fotogramas se procesan en `127.0.0.1`, dentro del equipo que ejecuta la experiencia.
- No se implementa almacenamiento permanente de imágenes ni de embeddings.
- Al finalizar un ciclo se reinician tracker, muestras de edad/apariencia, referencia temporal, estado de sonrisa y segmentación.
- Edad y apariencia son estimaciones probabilísticas y visuales; no son identidad, género autopercibido, prueba de edad ni una decisión automatizada.
- Para una instalación pública, muestra el aviso de privacidad en pantalla y obtén el consentimiento apropiado de los participantes.

## Solución de problemas

| Problema | Qué hacer |
| --- | --- |
| La pantalla dice que no puede abrir la cámara | Revisa el permiso de cámara del navegador y cierra otra aplicación que la esté usando. |
| La visión local no responde | Confirma que el proceso de backend sigue abierto y visita `/api/health`. |
| La primera escena tarda | Es normal durante la descarga/carga inicial de modelos. Espera a que termine. |
| PowerShell bloquea el script | Ejecuta `powershell -ExecutionPolicy Bypass -File .\run.ps1` desde la carpeta del proyecto, o usa `INICIAR.bat`. |
| El rostro no inicia la experiencia | Colócate dentro de la guía central, con buena luz, y espera cuatro segundos sin que haya otra persona dentro de la zona. |
