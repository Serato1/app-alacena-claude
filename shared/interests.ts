// Intereses que cada hogar puede elegir para personalizar las ofertas.
// "solotodo": categorías de SoloTodo que alimentan las ofertas de ese interés (tecnología y electro).
import { normalize } from "./text.js";

export type Interest = { key: string; label: string; icon: string; words: string[]; solotodo?: number[] };

export const INTERESTS: Interest[] = [
  {
    key: "tecnologia",
    label: "Tecnología",
    icon: "💻",
    solotodo: [1, 6, 11, 14, 4, 50, 33, 48],
    words: ["notebook", "laptop", "macbook", "celular", "smartphone", "iphone", "samsung galaxy", "xiaomi", "motorola", "tablet", "ipad", "smart tv", "televisor", "tv", "monitor", "audifono", "audífono", "headset", "parlante", "consola", "ps5", "playstation", "nintendo", "xbox", "smartwatch", "reloj inteligente", "apple watch", "airpods", "teclado", "mouse", "impresora", "disco ssd", "ssd", "pendrive", "router", "camara", "cámara", "gamer", "computador", "kindle", "proyector", "soundbar", "barra de sonido"],
  },
  {
    key: "electro",
    label: "Electrodomésticos",
    icon: "🔌",
    solotodo: [256, 15, 19, 18, 17, 219],
    words: ["freidora", "air fryer", "refrigerador", "lavadora", "secadora", "aspiradora", "microondas", "horno", "cafetera", "hervidor", "licuadora", "batidora", "plancha", "estufa", "calefactor", "ventilador", "aire acondicionado", "lavavajillas", "cocina", "encimera", "robot de cocina", "sandwichera", "tostador", "olla", "enfriador", "purificador"],
  },
  {
    key: "hogar",
    label: "Hogar y muebles",
    icon: "🛋️",
    words: ["sofa", "sofá", "colchon", "colchón", "cama", "almohada", "sabana", "sábana", "plumon", "plumón", "mueble", "rack", "escritorio", "silla", "mesa", "comedor", "closet", "velador", "lampara", "lámpara", "cortina", "alfombra", "toalla", "vajilla", "sarten", "sartén", "cuchillo", "organizador", "decoracion", "decoración"],
  },
  {
    key: "ropa",
    label: "Ropa y zapatillas",
    icon: "👟",
    words: ["zapatilla", "zapato", "polera", "polerón", "poleron", "jeans", "pantalon", "pantalón", "chaqueta", "parka", "vestido", "camisa", "short", "calcetin", "bota", "sandalia", "mochila", "nike", "adidas", "puma", "under armour", "skechers", "reebok", "new balance"],
  },
  {
    key: "belleza",
    label: "Belleza y cuidado",
    icon: "💄",
    words: ["perfume", "colonia", "fragancia", "crema", "shampoo", "maquillaje", "labial", "serum", "sérum", "protector solar", "secador de pelo", "alisador", "plancha de pelo", "cortapelo", "afeitadora", "depiladora", "cepillo dental", "isdin", "loreal", "l'oreal", "nivea"],
  },
  {
    key: "super",
    label: "Supermercado y despensa",
    icon: "🛒",
    words: ["leche", "arroz", "aceite", "azucar", "azúcar", "cafe", "café", "detergente", "papel higienico", "papel higiénico", "pañal", "panal", "yogur", "queso", "carne", "pollo", "bebida", "cerveza", "vino", "galleta", "cereal", "fideo", "atun", "atún", "lavaloza", "suavizante", "cloro", "jumbo", "lider", "líder", "tottus", "unimarc", "santa isabel"],
  },
  {
    key: "deporte",
    label: "Deportes y aire libre",
    icon: "⚽",
    words: ["bicicleta", "bici", "trotadora", "pesas", "mancuerna", "yoga", "carpa", "camping", "saco de dormir", "pelota", "balon", "balón", "futbol", "fútbol", "running", "deportivo", "patin", "patín", "scooter", "kayak", "termo"],
  },
  {
    key: "ninos",
    label: "Niños y juguetes",
    icon: "🧸",
    words: ["juguete", "lego", "muñeca", "muneca", "peluche", "coche bebe", "coche de bebé", "silla auto", "cuna", "bebe", "bebé", "infantil", "niño", "nino", "niña", "hot wheels", "barbie", "funko", "puzzle", "rompecabezas"],
  },
  {
    key: "mascotas",
    label: "Mascotas",
    icon: "🐾",
    words: ["perro", "gato", "mascota", "alimento para", "dog chow", "cat chow", "pedigree", "whiskas", "royal canin", "pro plan", "arena sanitaria", "cama para perro", "rascador"],
  },
  {
    key: "herramientas",
    label: "Herramientas y construcción",
    icon: "🔧",
    words: ["taladro", "atornillador", "herramienta", "sierra", "esmeril", "hidrolavadora", "escalera", "pintura", "bosch", "makita", "dewalt", "stanley", "black+decker", "black decker", "generador", "compresor", "jardin", "jardín", "cortacesped", "cortacésped", "manguera", "parrilla", "quincho"],
  },
  {
    key: "viajes",
    label: "Viajes y entretención",
    icon: "✈️",
    words: ["vuelo", "pasaje", "hotel", "viaje", "maleta", "cine", "concierto", "entrada", "streaming", "netflix", "spotify", "suscripcion", "suscripción", "libro"],
  },
];

const PREPARED = INTERESTS.map((i) => ({ key: i.key, words: i.words.map((w) => ` ${normalize(w)}`) }));

/** Intereses a los que pertenece una oferta, según su título (y tienda). */
export function classify(text: string): string[] {
  const t = ` ${normalize(text)} `;
  // Palabra completa, aceptando plural ("zapatilla" calza con "zapatillas", pero "cama" no con "camara").
  return PREPARED.filter((i) => i.words.some((w) => t.includes(`${w} `) || t.includes(`${w}s `) || t.includes(`${w}es `))).map((i) => i.key);
}

/** Categorías de SoloTodo para los intereses elegidos. */
export function solotodoCategories(interests: string[]): number[] {
  return [...new Set(INTERESTS.filter((i) => interests.includes(i.key)).flatMap((i) => i.solotodo ?? []))];
}

export function interestOf(key: string): Interest | undefined {
  return INTERESTS.find((i) => i.key === key);
}
