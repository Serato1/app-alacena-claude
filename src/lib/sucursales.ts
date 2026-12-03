// Comunas de Santiago y sucursales de referencia por cadena.

export type Cadena = "Líder" | "Jumbo" | "Santa Isabel" | "Unimarc";
export type Sucursal = { id: string; cadena: Cadena; comuna: string; nombre: string; direccion: string };

export const COMUNAS: string[] = [
  "Santiago Centro",
  "Providencia",
  "Las Condes",
  "Vitacura",
  "Lo Barnechea",
  "Ñuñoa",
  "La Reina",
  "Macul",
  "Peñalolén",
  "La Florida",
  "Puente Alto",
  "San Miguel",
  "La Cisterna",
  "Maipú",
  "Estación Central",
  "Quinta Normal",
  "Recoleta",
  "Independencia",
  "Huechuraba",
  "Quilicura",
  "Conchalí",
  "Renca",
  "Pudahuel",
  "Cerrillos",
  "San Bernardo",
  "La Granja",
  "San Joaquín",
  "Pedro Aguirre Cerda"
];

export const SUCURSALES: Sucursal[] = [
  {"id":"lider-stgo-alameda","cadena":"Líder","comuna":"Santiago Centro","nombre":"Líder Express Alameda","direccion":"Av. Libertador Bernardo O'Higgins 3470"},
  {"id":"jumbo-stgo-alameda","cadena":"Jumbo","comuna":"Santiago Centro","nombre":"Jumbo Alameda","direccion":"Av. Libertador Bernardo O'Higgins 3405"},
  {"id":"si-stgo-portugal","cadena":"Santa Isabel","comuna":"Santiago Centro","nombre":"Santa Isabel Portugal","direccion":"Av. Portugal 20"},
  {"id":"uni-stgo-sanpablo","cadena":"Unimarc","comuna":"Santiago Centro","nombre":"Unimarc San Pablo","direccion":"San Pablo 1177"},
  {"id":"lider-prov-manuelmontt","cadena":"Líder","comuna":"Providencia","nombre":"Líder Express Manuel Montt","direccion":"Av. Providencia 1308"},
  {"id":"jumbo-prov-costanera","cadena":"Jumbo","comuna":"Providencia","nombre":"Jumbo Costanera Center","direccion":"Av. Andrés Bello 2447"},
  {"id":"si-prov-tobalaba","cadena":"Santa Isabel","comuna":"Providencia","nombre":"Santa Isabel Tobalaba","direccion":"Av. Tobalaba 1590"},
  {"id":"uni-prov-bilbao","cadena":"Unimarc","comuna":"Providencia","nombre":"Unimarc Bilbao","direccion":"Av. Francisco Bilbao 2450"},
  {"id":"lider-lc-kennedy","cadena":"Líder","comuna":"Las Condes","nombre":"Líder Kennedy","direccion":"Av. Presidente Kennedy 9001"},
  {"id":"jumbo-lc-bilbao","cadena":"Jumbo","comuna":"Las Condes","nombre":"Jumbo Bilbao","direccion":"Av. Francisco Bilbao 8750"},
  {"id":"si-lc-apoquindo","cadena":"Santa Isabel","comuna":"Las Condes","nombre":"Santa Isabel Apoquindo","direccion":"Av. Apoquindo 6415"},
  {"id":"uni-lc-estoril","cadena":"Unimarc","comuna":"Las Condes","nombre":"Unimarc Estoril","direccion":"Av. Estoril 50"},
  {"id":"jumbo-vit-kennedy","cadena":"Jumbo","comuna":"Vitacura","nombre":"Jumbo Kennedy","direccion":"Av. Presidente Kennedy 5413"},
  {"id":"lider-vit-vitacura","cadena":"Líder","comuna":"Vitacura","nombre":"Líder Express Vitacura","direccion":"Av. Vitacura 6900"},
  {"id":"si-vit-alonso","cadena":"Santa Isabel","comuna":"Vitacura","nombre":"Santa Isabel Alonso de Córdova","direccion":"Alonso de Córdova 4300"},
  {"id":"jumbo-lb-labarnechea","cadena":"Jumbo","comuna":"Lo Barnechea","nombre":"Jumbo Lo Barnechea","direccion":"Av. Lo Barnechea 1120"},
  {"id":"lider-lb-elrodeo","cadena":"Líder","comuna":"Lo Barnechea","nombre":"Líder Express El Rodeo","direccion":"Av. La Dehesa 1445"},
  {"id":"lider-nun-irarrazaval","cadena":"Líder","comuna":"Ñuñoa","nombre":"Líder Express Irarrázaval","direccion":"Av. Irarrázaval 2550"},
  {"id":"jumbo-nun-nunoa","cadena":"Jumbo","comuna":"Ñuñoa","nombre":"Jumbo Ñuñoa","direccion":"Av. Vicuña Mackenna Oriente 7110"},
  {"id":"si-nun-plazanunoa","cadena":"Santa Isabel","comuna":"Ñuñoa","nombre":"Santa Isabel Plaza Ñuñoa","direccion":"Av. Irarrázaval 3550"},
  {"id":"uni-nun-macul","cadena":"Unimarc","comuna":"Ñuñoa","nombre":"Unimarc Macul","direccion":"Av. Macul 1650"},
  {"id":"jumbo-lr-lareina","cadena":"Jumbo","comuna":"La Reina","nombre":"Jumbo La Reina","direccion":"Av. Larraín 5862"},
  {"id":"si-lr-principe","cadena":"Santa Isabel","comuna":"La Reina","nombre":"Santa Isabel Príncipe de Gales","direccion":"Av. Príncipe de Gales 6350"},
  {"id":"lider-mac-quilin","cadena":"Líder","comuna":"Macul","nombre":"Líder Quilín","direccion":"Av. Quilín 3250"},
  {"id":"uni-mac-departamental","cadena":"Unimarc","comuna":"Macul","nombre":"Unimarc Departamental","direccion":"Av. Departamental 1670"},
  {"id":"lider-pen-grecia","cadena":"Líder","comuna":"Peñalolén","nombre":"Líder Grecia","direccion":"Av. Grecia 8000"},
  {"id":"si-pen-tobalaba","cadena":"Santa Isabel","comuna":"Peñalolén","nombre":"Santa Isabel Peñalolén","direccion":"Av. Tobalaba 12500"},
  {"id":"lider-lf-vespucio","cadena":"Líder","comuna":"La Florida","nombre":"Líder Vicuña Mackenna","direccion":"Av. Vicuña Mackenna 7110"},
  {"id":"jumbo-lf-florida","cadena":"Jumbo","comuna":"La Florida","nombre":"Jumbo Mall Florida Center","direccion":"Av. Vicuña Mackenna 6100"},
  {"id":"si-lf-walker","cadena":"Santa Isabel","comuna":"La Florida","nombre":"Santa Isabel Walker Martínez","direccion":"Av. Walker Martínez 1360"},
  {"id":"uni-lf-froilan","cadena":"Unimarc","comuna":"La Florida","nombre":"Unimarc Froilán Roa","direccion":"Av. Froilán Roa 6800"},
  {"id":"lider-pa-concha","cadena":"Líder","comuna":"Puente Alto","nombre":"Líder Concha y Toro","direccion":"Av. Concha y Toro 1150"},
  {"id":"si-pa-gabriela","cadena":"Santa Isabel","comuna":"Puente Alto","nombre":"Santa Isabel Gabriela","direccion":"Av. Gabriela Oriente 1550"},
  {"id":"uni-pa-eyzaguirre","cadena":"Unimarc","comuna":"Puente Alto","nombre":"Unimarc Eyzaguirre","direccion":"Av. Eyzaguirre 1250"},
  {"id":"lider-sm-granavenida","cadena":"Líder","comuna":"San Miguel","nombre":"Líder Gran Avenida","direccion":"Gran Avenida José Miguel Carrera 4900"},
  {"id":"si-sm-llano","cadena":"Santa Isabel","comuna":"San Miguel","nombre":"Santa Isabel Llano Subercaseaux","direccion":"Llano Subercaseaux 3260"},
  {"id":"lider-lc2-cisterna","cadena":"Líder","comuna":"La Cisterna","nombre":"Líder La Cisterna","direccion":"Gran Avenida José Miguel Carrera 8445"},
  {"id":"uni-lc2-cisterna","cadena":"Unimarc","comuna":"La Cisterna","nombre":"Unimarc La Cisterna","direccion":"Av. Américo Vespucio 1300"},
  {"id":"lider-mai-pajaritos","cadena":"Líder","comuna":"Maipú","nombre":"Líder Pajaritos","direccion":"Av. Pajaritos 2650"},
  {"id":"jumbo-mai-maipu","cadena":"Jumbo","comuna":"Maipú","nombre":"Jumbo Maipú","direccion":"Av. Américo Vespucio 1001"},
  {"id":"si-mai-tresponientes","cadena":"Santa Isabel","comuna":"Maipú","nombre":"Santa Isabel Tres Poniente","direccion":"Av. Américo Vespucio 399"},
  {"id":"uni-mai-cinco","cadena":"Unimarc","comuna":"Maipú","nombre":"Unimarc 5 de Abril","direccion":"Av. 5 de Abril 220"},
  {"id":"lider-ec-alameda","cadena":"Líder","comuna":"Estación Central","nombre":"Líder Estación Central","direccion":"Av. Libertador Bernardo O'Higgins 3600"},
  {"id":"si-ec-ecuador","cadena":"Santa Isabel","comuna":"Estación Central","nombre":"Santa Isabel Ecuador","direccion":"Av. Ecuador 4100"},
  {"id":"lider-qn-carrascal","cadena":"Líder","comuna":"Quinta Normal","nombre":"Líder Express Carrascal","direccion":"Carrascal 4550"},
  {"id":"uni-qn-matucana","cadena":"Unimarc","comuna":"Quinta Normal","nombre":"Unimarc Matucana","direccion":"Av. Matucana 1200"},
  {"id":"jumbo-rec-bilbao","cadena":"Jumbo","comuna":"Recoleta","nombre":"Jumbo Recoleta","direccion":"Av. Recoleta 4020"},
  {"id":"lider-rec-dominica","cadena":"Líder","comuna":"Recoleta","nombre":"Líder Express Recoleta","direccion":"Av. Recoleta 1140"},
  {"id":"si-ind-independencia","cadena":"Santa Isabel","comuna":"Independencia","nombre":"Santa Isabel Independencia","direccion":"Av. Independencia 1050"},
  {"id":"uni-ind-fermin","cadena":"Unimarc","comuna":"Independencia","nombre":"Unimarc Fermín Vivaceta","direccion":"Fermín Vivaceta 1650"},
  {"id":"lider-hue-pedrofontova","cadena":"Líder","comuna":"Huechuraba","nombre":"Líder Pedro Fontova","direccion":"Av. Pedro Fontova 6650"},
  {"id":"jumbo-hue-huechuraba","cadena":"Jumbo","comuna":"Huechuraba","nombre":"Jumbo Huechuraba","direccion":"Av. Américo Vespucio 1737"},
  {"id":"lider-qui-quilicura","cadena":"Líder","comuna":"Quilicura","nombre":"Líder Quilicura","direccion":"Av. Manuel Antonio Matta 1550"},
  {"id":"si-qui-ohiggins","cadena":"Santa Isabel","comuna":"Quilicura","nombre":"Santa Isabel Quilicura","direccion":"Av. O'Higgins 400"},
  {"id":"lider-con-independencia","cadena":"Líder","comuna":"Conchalí","nombre":"Líder Express Conchalí","direccion":"Av. Independencia 4400"},
  {"id":"uni-con-guanaco","cadena":"Unimarc","comuna":"Conchalí","nombre":"Unimarc Guanaco","direccion":"Av. Guanaco 4200"},
  {"id":"lider-ren-renca","cadena":"Líder","comuna":"Renca","nombre":"Líder Renca","direccion":"Av. Domingo Santa María 3500"},
  {"id":"si-ren-renca","cadena":"Santa Isabel","comuna":"Renca","nombre":"Santa Isabel Renca","direccion":"Av. Balmaceda 4100"},
  {"id":"lider-pud-teniente","cadena":"Líder","comuna":"Pudahuel","nombre":"Líder Teniente Cruz","direccion":"Av. Teniente Cruz 1100"},
  {"id":"uni-pud-pudahuel","cadena":"Unimarc","comuna":"Pudahuel","nombre":"Unimarc Pudahuel","direccion":"Av. San Pablo 8500"},
  {"id":"lider-cer-cerrillos","cadena":"Líder","comuna":"Cerrillos","nombre":"Líder Cerrillos","direccion":"Av. Pedro Aguirre Cerda 5500"},
  {"id":"si-cer-lospastores","cadena":"Santa Isabel","comuna":"Cerrillos","nombre":"Santa Isabel Cerrillos","direccion":"Av. Departamental 2000"},
  {"id":"lider-sb-colon","cadena":"Líder","comuna":"San Bernardo","nombre":"Líder San Bernardo","direccion":"Av. Colón 1150"},
  {"id":"uni-sb-freire","cadena":"Unimarc","comuna":"San Bernardo","nombre":"Unimarc Freire","direccion":"Freire 550"},
  {"id":"si-lg-santarosa","cadena":"Santa Isabel","comuna":"La Granja","nombre":"Santa Isabel Santa Rosa","direccion":"Av. Santa Rosa 8600"},
  {"id":"uni-lg-lagranja","cadena":"Unimarc","comuna":"La Granja","nombre":"Unimarc La Granja","direccion":"Av. Américo Vespucio 900"},
  {"id":"lider-sj-vicuna","cadena":"Líder","comuna":"San Joaquín","nombre":"Líder Express San Joaquín","direccion":"Av. Vicuña Mackenna 3800"},
  {"id":"si-sj-carlosvaldovinos","cadena":"Santa Isabel","comuna":"San Joaquín","nombre":"Santa Isabel Carlos Valdovinos","direccion":"Av. Carlos Valdovinos 1350"},
  {"id":"lider-pac-pac","cadena":"Líder","comuna":"Pedro Aguirre Cerda","nombre":"Líder Pedro Aguirre Cerda","direccion":"Av. Pedro Aguirre Cerda 6100"},
  {"id":"uni-pac-clubhipico","cadena":"Unimarc","comuna":"Pedro Aguirre Cerda","nombre":"Unimarc Club Hípico","direccion":"Av. Club Hípico 4500"},
];

export function sucursalesDe(comuna: string | null): Sucursal[] {
  return comuna ? SUCURSALES.filter((s) => s.comuna === comuna) : [];
}

export function sucursalPorId(id: string | null): Sucursal | null {
  return id ? (SUCURSALES.find((s) => s.id === id) ?? null) : null;
}

export type PreferenciaSucursal = { cadena: Cadena | null; comuna: string | null; sucursalId: string | null };
const KEY = "alacena-sucursal-v1";

export function leerSucursal(householdId: string): PreferenciaSucursal {
  try {
    const raw = localStorage.getItem(`${KEY}:${householdId}`);
    if (raw) {
      const v = JSON.parse(raw);
      return { cadena: v.cadena ?? null, comuna: v.comuna ?? null, sucursalId: v.sucursalId ?? null };
    }
  } catch {
    /* ignorar */
  }
  return { cadena: null, comuna: null, sucursalId: null };
}

export function guardarSucursal(pref: PreferenciaSucursal, householdId: string) {
  try {
    localStorage.setItem(`${KEY}:${householdId}`, JSON.stringify(pref));
  } catch {
    /* ignorar */
  }
}
