# El Espejo Oráculo

Experiencia local de IA en acción construida con UniFace. El navegador mantiene la cámara y la puesta en escena fluidas; un servicio Python procesa fotogramas con detección, mirada, pose, edad/sexo, expresión, reconocimiento y anti-spoofing.

## Inicio rápido en Windows

1. Instala Python 3.10 o superior y Node.js 20 o superior.
2. Abre PowerShell en esta carpeta.
3. Ejecuta `./run.ps1`.
4. Abre `http://127.0.0.1:5173` y permite el acceso a la cámara.

La primera ejecución instala dependencias y UniFace descarga los modelos cuando cada acto los necesita. Puede tardar varios minutos. Si el backend aún no está disponible, la interfaz entra automáticamente en **modo demostración** para revisar toda la narrativa y las animaciones.

## Desarrollo

Backend: `python -m uvicorn backend.app:app --reload --port 8000`

Frontend: `npm run dev`

Compilación: `npm run build`

## Privacidad

Los fotogramas se procesan localmente y no se guardan. El embedding usado en “El doble” vive solamente durante la conexión y se elimina al finalizar la sesión. Edad, sexo aparente y presencia son estimaciones probabilísticas, no afirmaciones de identidad ni mecanismos de seguridad.

