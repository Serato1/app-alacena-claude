import type { ReactNode } from "react";
import { C } from "../lib/alacena";

const CONTACT = "linaresjesus409@gmail.com";
const UPDATED = "17 de septiembre de 2026";

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text }}>
      <header className="ala-hero" style={{ color: C.headerText, padding: "18px 20px" }}>
        <div style={{ maxWidth: 680, margin: "0 auto" }}>
          <a href="/" style={{ color: C.headerSub, fontSize: 13, fontWeight: 600, textDecoration: "none" }}>
            ← Volver a Kasa
          </a>
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: "10px 0 0" }}>{title}</h1>
          <p style={{ fontSize: 12.5, color: C.headerSub, margin: "6px 0 0" }}>Última actualización: {UPDATED}</p>
        </div>
      </header>
      <main style={{ maxWidth: 680, margin: "0 auto", padding: "24px 20px 64px", fontSize: 15, lineHeight: 1.65 }}>{children}</main>
    </div>
  );
}
function S({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ marginBottom: 26 }}>
      <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 8px" }}>{title}</h2>
      {children}
    </section>
  );
}
const P = ({ children }: { children: ReactNode }) => <p style={{ margin: "0 0 10px" }}>{children}</p>;
const L = ({ items }: { items: ReactNode[] }) => (
  <ul style={{ margin: "0 0 10px", paddingLeft: 20 }}>
    {items.map((it, i) => (
      <li style={{ marginBottom: 6 }} key={i}>
        {it}
      </li>
    ))}
  </ul>
);
const Mail = () => <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;

export function Privacidad() {
  return (
    <Page title="Política de Privacidad">
      <P>
        Kasa es una aplicación para organizar la despensa y las compras de un hogar. Esta política explica qué datos guarda, dónde
        quedan y con quién se comparten. Está escrita en lenguaje directo a propósito: no hay letra chica.
      </P>
      <S title="Quién es responsable">
        <P>
          La aplicación la administra una persona particular, no una empresa. Para cualquier consulta sobre tus datos, escribe a <Mail />.
        </P>
      </S>
      <S title="Qué datos se guardan">
        <L
          items={[
            <>
              <b>Tu cuenta.</b> Si entras con Google, se guarda tu dirección de correo electrónico. Google también entrega tu nombre y foto de
              perfil al iniciar sesión. Si entras con un enlace por correo, se guarda solo tu dirección.
            </>,
            <>
              <b>El contenido de tu hogar.</b> El nombre del hogar y todo lo que registres: productos de la despensa, cantidades, unidades,
              categorías, lista de compras, precios que anotes, carnes y porciones, mascotas y su comida, y la lista de deseos.
            </>,
            <>
              <b>Un registro de actividad.</b> Queda anotado quién agregó, consumió o quitó cada cosa, con la fecha. Sirve para que en la casa
              sepan qué pasó; no se usa para nada más.
            </>,
            <>
              <b>Preferencias en tu dispositivo.</b> El nombre y avatar que eliges mostrar, la sucursal preferida y si el sonido está activo se
              guardan solo en tu teléfono o computador, no en el servidor.
            </>,
            <>
              <b>Copia en tu teléfono.</b> Para abrir al instante y funcionar sin señal, la app guarda en tu dispositivo una copia de los datos de tu
              hogar y de tu conversación con el asistente. Se borra al cerrar sesión.
            </>,
            <>
              <b>Memoria del asistente.</b> Lo que le pides recordar (por ejemplo, “somos vegetarianos”) se guarda en tu hogar; puedes verlo y
              borrarlo en Más → Lo que Kasa recuerda. Los mensajes y fotos que envías al asistente se procesan con Google Gemini para responderte.
            </>,
            <>
              <b>Mi plata (privado).</b> Tu sueldo, tus cuentas y tus gastos personales solo los ves tú: ni siquiera los demás integrantes de
              tu hogar pueden leerlos. Si <b>tú decides activar</b> los movimientos automáticos, un programa en tu propio Gmail envía a Kasa
              solo los correos de bancos y billeteras (avisos de compra, transferencias y, si lo eliges, cartolas en PDF); se guardan el monto,
              la fecha, el comercio o persona y la tarjeta, no el texto del correo. Kasa nunca pide la clave de tu banco. Puedes desactivarlo
              cuando quieras y deja de funcionar al instante.
            </>,
            <>
              <b>Bloqueo con Face ID, huella o PIN (opcional).</b> Si lo activas, la verificación la hace tu dispositivo: tu rostro o huella
              nunca se envían a Kasa. El PIN se guarda cifrado solo en ese dispositivo.
            </>,
            <>
              <b>Copias de seguridad.</b> Una vez por semana se guarda una copia privada de los datos de los hogares (se conservan 8 semanas) para
              poder recuperarlos ante un problema.
            </>,
            <>
              <b>Foto de perfil (opcional).</b> Si eliges una foto, se guarda achicada en el almacenamiento de la app con un enlace difícil de
              adivinar, para que tu familia la vea junto a tus movimientos. Si no subes una, no se guarda ninguna imagen.
            </>,
          ]}
        />
        <P>No se pide ni se guarda tu dirección, tu teléfono, tus medios de pago ni tu ubicación.</P>
      </S>
      <S title="Quién puede ver tus datos">
        <P>
          Solo las personas que pertenecen a tu hogar. Cada hogar está aislado en la base de datos mediante reglas que se aplican en el
          servidor, no en la aplicación: aunque alguien manipulara la app, el servidor no le entregaría datos de un hogar del que no es
          integrante.
        </P>
        <P>
          Ser familiar de alguien no da acceso. El acceso se obtiene únicamente aceptando una invitación, y quien administra el hogar puede
          retirarla cuando quiera.
        </P>
      </S>
      <S title="Servicios externos que intervienen">
        <P>Para funcionar, la aplicación se apoya en estos servicios:</P>
        <L
          items={[
            <>
              <b>Supabase</b> — guarda la base de datos y gestiona el inicio de sesión.
            </>,
            <>
              <b>Netlify</b> — aloja la aplicación y recibe los datos técnicos habituales de cualquier visita a un sitio web (dirección IP,
              navegador).
            </>,
            <>
              <b>Google</b> — solo si eliges iniciar sesión con Google. Se solicita tu correo y perfil básico; no se pide acceso a tu Gmail,
              contactos, archivos ni a ningún otro servicio de Google.
            </>,
            <>
              <b>Servicio de identificación por imagen</b> — si usas la función de agregar un producto tomándole una foto,{" "}
              <b>esa foto se envía a un servicio externo de inteligencia artificial</b> para reconocer el producto. Si prefieres que eso no
              ocurra, agrega los productos escribiendo su nombre.
            </>,
            <>
              <b>Asistente con IA (Google Gemini)</b> — si está activado, lo que le escribes o dictas al asistente y un resumen de los productos y
              recordatorios de tu hogar se envían a Google para generar la respuesta. No se envía tu correo ni tu nombre.
            </>,
            <>
              <b>Lectura de movimientos bancarios (Google Gemini)</b> — solo si activas los movimientos automáticos o subes una cartola: el
              texto de esos correos o la cartola se envía a Google para extraer los movimientos. No se guarda el documento.
            </>,
            <>
              <b>Open Food Facts</b> — si escaneas un código de barras, ese código se consulta en esta base de datos abierta para obtener el
              nombre del producto.
            </>,
            <>
              <b>Servicio de búsqueda de precios</b> — si usas la búsqueda de precios, el nombre del producto se envía a las tiendas en línea
              para consultar su precio. No se envía quién eres ni el resto de tu despensa.
            </>,
          ]}
        />
        <P>
          Estos servicios tratan los datos bajo sus propias políticas. Tus datos no se venden, no se ceden con fines publicitarios y no hay
          publicidad en la aplicación.
        </P>
      </S>
      <S title="Cuánto tiempo se conservan">
        <P>Lo que registras permanece mientras no lo borres. Puedes eliminar productos y registros en cualquier momento desde la aplicación.</P>
        <P>
          Si quieres eliminar tu cuenta y todos tus datos, escribe a <Mail />. Ten presente que el contenido de un hogar compartido pertenece
          también a sus otros integrantes: al eliminar tu cuenta se retira tu acceso y tus datos personales, pero el inventario del hogar
          puede permanecer para quienes sigan en él.
        </P>
      </S>
      <S title="Tus derechos">
        <P>
          Puedes pedir acceso a los datos que se guardan sobre ti, su corrección o su eliminación, escribiendo a <Mail />. En Chile, el
          tratamiento de datos personales se rige por la Ley N.° 19.628 sobre protección de la vida privada.
        </P>
      </S>
      <S title="Seguridad">
        <P>
          La conexión con la aplicación va cifrada y el acceso a los datos está restringido por hogar en el servidor. Aun así, ningún sistema
          es infalible: no registres en la aplicación información sensible que no quieras que otros integrantes de tu hogar vean.
        </P>
      </S>
      <S title="Cambios en esta política">
        <P>
          Si cambia la forma en que se tratan los datos, se actualizará esta página y su fecha. Los cambios relevantes se avisarán dentro de
          la aplicación.
        </P>
      </S>
      <P>
        Consulta también las <a href="/terminos">condiciones del servicio</a>.
      </P>
    </Page>
  );
}

export function Terminos() {
  return (
    <Page title="Condiciones del Servicio">
      <P>Al usar Kasa aceptas estas condiciones. Son breves porque la aplicación también lo es.</P>
      <S title="Qué es esto">
        <P>
          Kasa es una aplicación gratuita para organizar la despensa y las compras de un hogar. La administra una persona particular,
          no una empresa, y se ofrece tal como está.
        </P>
      </S>
      <S title="Tu cuenta y tu hogar">
        <L
          items={[
            "Necesitas una cuenta propia para entrar. No compartas tu acceso con otras personas: si alguien más debe usar la aplicación, invítalo a tu hogar.",
            "Quien crea un hogar lo administra: puede invitar integrantes y retirarles el acceso.",
            "Eres responsable de a quién invitas. Los integrantes de un hogar ven y pueden modificar todo su contenido.",
            "Registra solo información que te pertenezca o que tengas derecho a registrar.",
          ]}
        />
      </S>
      <S title="Sobre los precios">
        <P>
          Los precios que muestra la aplicación son <b>estimaciones</b> obtenidas de búsquedas en tiendas en línea. Pueden estar
          desactualizados, corresponder a otro formato o marca del producto, o no coincidir con la sucursal que elegiste.
        </P>
        <P>No constituyen una oferta ni un compromiso de precio de ningún comercio. Verifica siempre el precio real en la tienda antes de comprar.</P>
      </S>
      <S title="Disponibilidad y respaldos">
        <P>
          La aplicación puede quedar fuera de servicio, cambiar o dejar de funcionar sin aviso previo. No se garantiza disponibilidad continua
          ni la conservación indefinida de los datos.
        </P>
        <P>Si el contenido de tu hogar es importante para ti, considera guardar una copia por tu cuenta.</P>
      </S>
      <S title="Uso aceptable">
        <P>
          No uses la aplicación para actividades ilegales, para almacenar datos de terceros sin su consentimiento, ni para intentar acceder a
          hogares de los que no eres integrante. El acceso puede suspenderse si esto ocurre.
        </P>
      </S>
      <S title="Responsabilidad">
        <P>
          La aplicación se entrega sin garantías de ningún tipo. Dentro de lo que permite la ley, no se asume responsabilidad por pérdidas
          derivadas de su uso, incluyendo pérdida de datos o decisiones de compra tomadas a partir de precios estimados.
        </P>
      </S>
      <S title="Terminación">
        <P>
          Puedes dejar de usar la aplicación cuando quieras y pedir la eliminación de tu cuenta escribiendo a <Mail />.
        </P>
      </S>
      <S title="Ley aplicable">
        <P>
          Estas condiciones se rigen por la ley chilena. Consulta también la <a href="/privacidad">política de privacidad</a>.
        </P>
      </S>
    </Page>
  );
}
