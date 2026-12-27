# Conector de Gmail de Kasa (se instala una sola vez)

Con esto, cada persona del hogar conecta su correo del banco con **un toque**
("Conectar con Gmail" en Kasa) y el permiso de Google. Nadie más tiene que copiar programas.

## Instalación (una vez, desde un computador, ~3 minutos)

1. Abre <https://script.google.com> → **Nuevo proyecto**. Ponle de nombre **Kasa**.
2. ⚙️ **Configuración del proyecto** → marca **"Mostrar el archivo de manifiesto appsscript.json en el editor"**.
3. En el editor:
   - Abre `Código.gs`, borra todo y pega el contenido de `Code.gs`.
   - Abre `appsscript.json`, borra todo y pega el contenido de `appsscript.json`.
   - Guarda (💾).
4. **Implementar → Nueva implementación** → ⚙️ tipo **Aplicación web**:
   - Ejecutar como: **Usuario que accede a la aplicación web**
   - Quién tiene acceso: **Cualquier usuario con una cuenta de Google**
   - **Implementar** → autoriza con tu cuenta.
5. Copia la **URL de la aplicación web** (termina en `/exec`) y pásasela a Claude
   (no es secreta). Se guarda en Netlify como `VITE_KASA_GMAIL_URL`.

## Qué hace

- Corre **como cada persona**, en su propia cuenta, con permiso de **solo lectura** de Gmail.
- Cada 10 minutos busca correos de bancos y billeteras y los envía a Kasa con la llave de esa persona.
- La primera vez trae el último mes.
- Si la persona desactiva la lectura en Kasa, su llave deja de servir y el programa se apaga solo para ella.

Si cambias el código, usa **Implementar → Administrar implementaciones → ✏️ → Versión: nueva**
para mantener la misma URL.
