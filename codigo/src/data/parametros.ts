/**
 * Registro único de parámetros de la central.
 *
 * Regla del proyecto: ningún número de la central entra al motor físico si no pasa por esta
 * tabla, con unidad SI, estado, fuente y criterio. `VERIFICADO` significa "leído textualmente en
 * la fuente citada". Todo lo demás es `ESTIMADO (modelo ingenieril)`.
 *
 * Este módulo es puro: no importa Three.js ni toca el DOM.
 */

export type Estado = 'VERIFICADO' | 'ESTIMADO';

export interface Fuente {
  readonly id: string;
  readonly organismo: string;
  readonly documento: string;
  readonly url: string;
}

export interface Parametro {
  readonly nombre: string;
  readonly valor: number;
  readonly unidad: string;
  readonly estado: Estado;
  readonly fuente: string;
  readonly criterio: string;
  readonly grupo: Grupo;
  /** Decimales para mostrar en la tabla. */
  readonly dec?: number;
}

export type Grupo =
  | 'Central y turbina'
  | 'Generador y red'
  | 'Río, embalse y vertederos'
  | 'Modelo hidráulico'
  | 'Modelo dinámico'
  | 'Cavitación'
  | 'Geometría 3D';

/** Fuentes consultadas en línea el 22/12/2026. */
export const FUENTES: Record<string, Fuente> = {
  EBY_DT: {
    id: 'EBY_DT',
    organismo: 'Entidad Binacional Yacyretá',
    documento: 'Datos Técnicos — características electromecánicas y obras civiles',
    url: 'https://www.eby.gov.py/datos-tecnicos/',
  },
  EBY_CT: {
    id: 'EBY_CT',
    organismo: 'Entidad Binacional Yacyretá',
    documento: 'Características Técnicas (tabla general)',
    url: 'https://www.eby.gov.py/caracteristicas-tecnicas/',
  },
  EBY_SERIES: {
    id: 'EBY_SERIES',
    organismo: 'Entidad Binacional Yacyretá — Dpto. Técnico',
    documento: 'Salto promedio y caudales afluentes mensuales, sept. 1994 – jun. 2012 (dos PDF)',
    url: 'https://www.eby.gov.py/generacion-de-energia/',
  },
  EBY_RES: {
    id: 'EBY_RES',
    organismo: 'Entidad Binacional Yacyretá',
    documento: 'Resumen Ejecutivo N.º 6156 (28/11/2026) y N.º 6179 (21/12/2026)',
    url: 'https://www.eby.gov.py/cota-82-35-msnm-resumen-ejecutivo-n-6179-21-12-2026/',
  },
  OSTI_GEN: {
    id: 'OSTI_GEN',
    organismo: 'Ansaldo Energia — Power-Gen Europe 1998 (registro OSTI)',
    documento: 'Monitoring systems for large hydrogenerators',
    url: 'https://www.osti.gov/biblio/20018923',
  },
  OSTI_TUR: {
    id: 'OSTI_TUR',
    organismo: 'Waterpower 1995 (registro OSTI)',
    documento: 'Resumen de congreso sobre las turbinas Kaplan de Yacyretá',
    url: 'https://www.osti.gov/biblio/220075',
  },
  VOITH: {
    id: 'VOITH',
    organismo: 'Voith Hydro',
    documento: 'Kaplan turbines (folleto VH3370)',
    url: 'https://voith.com/corp-en/VH_KaplanTurbines_21_vvk_VH3370_en.pdf',
  },
  IMPSA: {
    id: 'IMPSA',
    organismo: 'Argentina.gob.ar — nota sobre IMPSA',
    documento: 'De Mendoza a Corrientes: nueva turbina para Yacyretá (23/07/2023)',
    url: 'https://www.argentina.gob.ar/noticias/de-mendoza-corrientes-una-nueva-turbina-disenada-por-impsa-llego-yacyreta-para-modernizar',
  },
  ABC: {
    id: 'ABC',
    organismo: 'ABC Color (Paraguay), con datos de la EBY',
    documento: 'Yacyretá cumple 30 años generando energía (02/09/2024)',
    url: 'https://www.abc.com.py/economia/2024/09/02/yacyreta-cumple-30-anos-generando-energia-para-el-desarrollo-de-argentina/',
  },
  UNLP: {
    id: 'UNLP',
    organismo: 'Universidad Nacional de La Plata — SEDICI',
    documento: 'Estudio de caudales del brazo Aña Cuá (repositorio 10915/182581)',
    url: 'https://sedici.unlp.edu.ar/bitstream/handle/10915/182581/Documento_completo.pdf?sequence=1',
  },
  IAHR: {
    id: 'IAHR',
    organismo: 'A. Rivetti y otros — UNLP / EBY / EPFL, IAHR 2012',
    documento: 'Pressure pulsation in Kaplan turbines (IOP EES 15, 062035)',
    url: 'https://iopscience.iop.org/article/10.1088/1755-1315/15/6/062035',
  },
  INFOBAE: {
    id: 'INFOBAE',
    organismo: 'Infobae, con datos atribuidos a la EBY',
    documento: 'Bajante histórica del Paraná (29/06/2021)',
    url: 'https://www.infobae.com/sociedad/2021/06/29/bajante-historica-en-algunos-tramos-el-rio-parana-se-acerca-a-su-registro-mas-bajo-en-120-anos/',
  },
  MODELO: {
    id: 'MODELO',
    organismo: 'Este simulador',
    documento: 'ESTIMADO (modelo ingenieril): sin dato público, valor típico de Kaplan de bajo salto',
    url: '',
  },
};

const p = (
  grupo: Grupo,
  nombre: string,
  valor: number,
  unidad: string,
  estado: Estado,
  fuente: keyof typeof FUENTES,
  criterio: string,
  dec?: number,
): Parametro => ({ grupo, nombre, valor, unidad, estado, fuente, criterio, dec });

export const PARAMETROS = {
  // ————————————————————————————————————————————————— Central y turbina
  nUnidades: p('Central y turbina', 'Cantidad de unidades', 20, '—', 'VERIFICADO', 'EBY_DT', '20 grupos Kaplan de eje vertical.', 0),
  potenciaInstalada: p('Central y turbina', 'Potencia máxima instalada', 3200e6, 'W', 'VERIFICADO', 'EBY_DT', '20 × 160 MW. Wikipedia en inglés indica 3.100 MW (20 × 155); se adopta el valor de la EBY.', 0),
  potenciaNominal: p('Central y turbina', 'Potencia nominal por turbina', 154e6, 'W', 'VERIFICADO', 'EBY_DT', 'Coincide con Voith y con el registro OSTI 220075.', 0),
  potenciaMaxima: p('Central y turbina', 'Potencia máxima por turbina', 160e6, 'W', 'VERIFICADO', 'EBY_DT', 'Se usa como límite del regulador en modo automático.', 0),
  saltoNominal: p('Central y turbina', 'Salto neto nominal', 21.3, 'm', 'VERIFICADO', 'EBY_DT', 'Salto de diseño de la turbina.', 1),
  saltoMaximo: p('Central y turbina', 'Salto máximo', 24.1, 'm', 'VERIFICADO', 'EBY_DT', 'Tope del control de salto.', 1),
  saltoPotMax: p('Central y turbina', 'Salto para 3.200 MW con embalse a cota 83', 22.5, 'm', 'VERIFICADO', 'UNLP', 'Referencia de contraste; no interviene en el cálculo.', 1),
  caudalNominal: p('Central y turbina', 'Caudal por turbina a salto nominal', 794, 'm³/s', 'VERIFICADO', 'EBY_DT', 'Implica η = 154 MW / (ρ·g·794·21,3) ≈ 0,928.', 0),
  caudalMaximo: p('Central y turbina', 'Caudal máximo por turbina', 830, 'm³/s', 'VERIFICADO', 'EBY_DT', 'Con distribuidor al 100 % y palas a plena apertura.', 0),
  caudalMinimo: p('Central y turbina', 'Caudal mínimo por turbina', 376, 'm³/s', 'VERIFICADO', 'EBY_DT', 'Por debajo se muestra un aviso de carga parcial.', 0),
  rpmNominal: p('Central y turbina', 'Velocidad de rotación', 71.4, 'rpm', 'VERIFICADO', 'EBY_DT', 'Valor redondeado: con 42 pares de polos, 50 Hz exige 71,4286 rpm, que es lo que usa el motor.', 1),
  diametroRodete: p('Central y turbina', 'Diámetro del rodete', 9.5, 'm', 'VERIFICADO', 'EBY_DT', 'Coincide con Voith y OSTI.', 1),
  masaRodete: p('Central y turbina', 'Masa del rodete', 278e3, 'kg', 'VERIFICADO', 'EBY_DT', 'Entra en la estimación de J.', 0),
  nPalas: p('Central y turbina', 'Palas del rodete', 5, '—', 'VERIFICADO', 'IMPSA', 'Cubo con 5 álabes en los rodetes que fabrica IMPSA para Yacyretá.', 0),
  nDirectrices: p('Central y turbina', 'Álabes directrices', 24, '—', 'ESTIMADO', 'IAHR', 'El artículo describe una gran Kaplan de 24 directrices y 5 palas con coautoría de la EBY, pero no nombra la central: se toma como indicio fuerte, no como dato oficial.', 0),

  // ————————————————————————————————————————————————— Generador y red
  frecuenciaNominal: p('Generador y red', 'Frecuencia nominal', 50, 'Hz', 'VERIFICADO', 'EBY_DT', 'Generadores de 50 Hz.', 0),
  paresPolos: p('Generador y red', 'Pares de polos del generador', 42, '—', 'VERIFICADO', 'OSTI_GEN', 'La fuente indica máquinas de 84 polos; 84 / 2 = 42.', 0),
  potenciaAparente: p('Generador y red', 'Potencia aparente del generador', 172.5e6, 'VA', 'VERIFICADO', 'EBY_DT', 'Coincide con OSTI 20018923. Límite térmico de alarma.', 0),
  tension: p('Generador y red', 'Tensión nominal del generador', 13.2e3, 'V', 'VERIFICADO', 'EBY_DT', 'Informativo.', 0),
  tensionRed: p('Generador y red', 'Tensión secundaria del transformador', 512.5e3, 'V', 'VERIFICADO', 'EBY_DT', 'Informativo: barra de 500 kV.', 0),
  diametroRotor: p('Generador y red', 'Diámetro del rotor del generador', 16.0, 'm', 'VERIFICADO', 'EBY_DT', 'ABC Color publica 15 m; se adopta la ficha de la EBY.', 1),
  masaRotor: p('Generador y red', 'Masa del rotor del generador', 600e3, 'kg', 'VERIFICADO', 'EBY_DT', 'ABC Color publica 550 t; se adopta la ficha de la EBY.', 0),
  etaGenerador: p('Generador y red', 'Rendimiento del generador', 0.985, '—', 'ESTIMADO', 'MODELO', 'Típico de hidrogeneradores mayores a 100 MVA; constante.', 3),
  amortiguamientoCarga: p('Generador y red', 'Sensibilidad de la carga a la frecuencia', 1.5, 'p.u./p.u.', 'ESTIMADO', 'MODELO', 'Rango usual 1–2 en estudios de regulación.', 1),

  // ————————————————————————————————————————————————— Río, embalse y vertederos
  cotaNormal: p('Río, embalse y vertederos', 'Nivel máximo normal del embalse', 83, 'msnm', 'VERIFICADO', 'EBY_CT', 'Consigna del vertido automático.', 1),
  cotaMaxima: p('Río, embalse y vertederos', 'Nivel máximo de inundación', 84.5, 'msnm', 'VERIFICADO', 'EBY_CT', 'Tope físico del embalse.', 1),
  cotaMinima: p('Río, embalse y vertederos', 'Cota mínima de operación del simulador', 76, 'msnm', 'VERIFICADO', 'ABC', 'La central operó a esta cota reducida desde 1994; se usa como piso de operación.', 1),
  cotaCoronamiento: p('Río, embalse y vertederos', 'Cota de coronamiento de las presas de tierra', 86, 'msnm', 'VERIFICADO', 'ABC', 'Geometría 3D.', 1),
  areaEmbalse: p('Río, embalse y vertederos', 'Superficie del embalse', 1600e6, 'm²', 'VERIFICADO', 'EBY_DT', 'A cota definitiva.', 0),
  caudalMedio: p('Río, embalse y vertederos', 'Caudal medio del Paraná', 14500, 'm³/s', 'VERIFICADO', 'EBY_CT', 'Otra página de la EBY indica 12.000 m³/s y la UNLP 14.300 (1970–2006).', 0),
  caudalBajante: p('Río, embalse y vertederos', 'Caudal de bajante extraordinaria (junio 2021)', 6200, 'm³/s', 'VERIFICADO', 'INFOBAE', 'Promedio mensual atribuido a la EBY.', 0),
  caudalMaxHist: p('Río, embalse y vertederos', 'Caudal máximo registrado (1905)', 53000, 'm³/s', 'VERIFICADO', 'EBY_CT', 'Tope del control de caudal, redondeado a 55.000.', 0),
  capVertPrincipal: p('Río, embalse y vertederos', 'Capacidad del vertedero principal', 55000, 'm³/s', 'VERIFICADO', 'EBY_DT', '18 vanos, con el embalse a cota 84,5.', 0),
  capVertAnaCua: p('Río, embalse y vertederos', 'Capacidad del vertedero Aña Cuá', 40000, 'm³/s', 'VERIFICADO', 'EBY_DT', '16 vanos, con el embalse a cota 84,5.', 0),
  vanosPrincipal: p('Río, embalse y vertederos', 'Vanos del vertedero principal', 18, '—', 'VERIFICADO', 'EBY_DT', 'Compuertas radiales de 15 m de ancho.', 0),
  vanosAnaCua: p('Río, embalse y vertederos', 'Vanos del vertedero Aña Cuá', 16, '—', 'VERIFICADO', 'EBY_DT', 'Compuertas radiales de unos 15 m de ancho.', 0),
  crestaPrincipal: p('Río, embalse y vertederos', 'Cresta del vertedero principal', 63.5, 'msnm', 'VERIFICADO', 'EBY_DT', 'Con L = 270 m y Q = C·L·h^1,5 da C ≈ 2,12: coherente con un perfil Creager.', 1),
  crestaAnaCua: p('Río, embalse y vertederos', 'Cresta del vertedero Aña Cuá', 66.5, 'msnm', 'VERIFICADO', 'EBY_DT', 'Con L = 240 m da C ≈ 2,18.', 1),
  anchoCompuerta: p('Río, embalse y vertederos', 'Ancho de compuerta', 15, 'm', 'VERIFICADO', 'EBY_DT', 'Ambos vertederos.', 0),
  topeAnaCua: p('Río, embalse y vertederos', 'Vertido por Aña Cuá antes de abrir el principal', 8000, 'm³/s', 'VERIFICADO', 'UNLP', '"Del orden de 8.000 m³/s". Regla del vertido automático.', 0),
  restZ0: p('Río, embalse y vertederos', 'Curva de restitución: término constante z₀', 58.92, 'msnm', 'ESTIMADO', 'EBY_SERIES', 'Ajuste propio z = z₀ + a·Q + b·Q² sobre los 12 meses con embalse a cota 83 (jul. 2011 – jun. 2012): cota 83 menos salto publicado.', 2),
  restA: p('Río, embalse y vertederos', 'Curva de restitución: término lineal a', 5.874e-5, 'm/(m³/s)', 'ESTIMADO', 'EBY_SERIES', 'Mismo ajuste.', 8),
  restB: p('Río, embalse y vertederos', 'Curva de restitución: término cuadrático b', 9.83e-10, 'm/(m³/s)²', 'ESTIMADO', 'EBY_RES', 'Se impone la suba medida en Ituzaingó entre 27.200 y 39.800 m³/s (de 3,40 m a 4,97 m).', 12),
  restTau: p('Río, embalse y vertederos', 'Constante de tiempo de la restitución', 12, 's', 'ESTIMADO', 'MODELO', 'Retardo de primer orden del nivel aguas abajo.', 0),
  aceleracionEmbalse: p('Río, embalse y vertederos', 'Compresión temporal del embalse', 3600, '×', 'ESTIMADO', 'MODELO', 'Artificio didáctico: 1 s de simulación equivale a 1 h de balance del embalse. Sin esto, 1.600 km² no se moverían a la vista.', 0),

  // ————————————————————————————————————————————————— Modelo hidráulico
  rho: p('Modelo hidráulico', 'Densidad del agua ρ', 1000, 'kg/m³', 'ESTIMADO', 'MODELO', 'Constante física redondeada; a 25 °C es 997.', 0),
  g: p('Modelo hidráulico', 'Gravedad g', 9.81, 'm/s²', 'ESTIMADO', 'MODELO', 'Valor convencional; en Ituzaingó ronda 9,79.', 2),
  etaMax: p('Modelo hidráulico', 'Rendimiento hidráulico máximo', 0.945, '—', 'ESTIMADO', 'MODELO', 'Pico de la colina. El punto nominal (0,928) sí deriva de datos de la EBY.', 3),
  perdidaConduccion: p('Modelo hidráulico', 'Pérdida en conducción a caudal nominal', 0.5, 'm', 'ESTIMADO', 'MODELO', 'h = k·Q², con k = 0,5 / 794². Cerca del 2 % del salto.', 2),
  betaMin: p('Modelo hidráulico', 'Ángulo mínimo de palas', 0, '°', 'ESTIMADO', 'MODELO', 'Medido desde la posición más cerrada.', 0),
  betaMax: p('Modelo hidráulico', 'Ángulo máximo de palas', 34, '°', 'ESTIMADO', 'MODELO', 'Carrera típica de un rodete de 5 palas.', 0),
  betaPlena: p('Modelo hidráulico', 'β de conjugación con a = 100 %', 28, '°', 'ESTIMADO', 'MODELO', 'Extremo de la curva de conjugación a salto nominal.', 0),
  aInicioLeva: p('Modelo hidráulico', 'Apertura donde arranca la conjugación', 0.12, 'p.u.', 'ESTIMADO', 'MODELO', 'Por debajo las palas quedan en su mínimo.', 2),
  sigmaOffCam: p('Modelo hidráulico', 'Ancho angular del rendimiento fuera de leva', 17, '°', 'ESTIMADO', 'MODELO', 'η cae con exp[−(Δβ/17)²]: 12° de desacople pierden cerca del 39 %.', 0),
  expSaltoLeva: p('Modelo hidráulico', 'Exponente del salto en la leva', 0.3, '—', 'ESTIMADO', 'MODELO', 'β_opt ∝ (H/H_n)^0,3: a mayor salto, mayor velocidad meridiana.', 1),
  conductanciaRodeteMin: p('Modelo hidráulico', 'Conductancia relativa del rodete a β = 0', 0.28, 'p.u.', 'ESTIMADO', 'MODELO', 'Distribuidor y rodete se modelan como resistencias en serie.', 2),
  embalamiento: p('Modelo hidráulico', 'Velocidad de embalamiento relativa', 2.0, 'p.u.', 'ESTIMADO', 'MODELO', 'Par lineal: 2·τ a rotor detenido y cero a 2·ω_opt.', 1),

  // ————————————————————————————————————————————————— Modelo dinámico
  radioGiroRotor: p('Modelo dinámico', 'Radio de giro del rotor (fracción del radio)', 0.8, 'p.u.', 'ESTIMADO', 'MODELO', 'Masa concentrada en la llanta y los polos.', 2),
  radioGiroRodete: p('Modelo dinámico', 'Radio de giro del rodete (fracción del radio)', 0.6, 'p.u.', 'ESTIMADO', 'MODELO', 'Cubo macizo y palas.', 2),
  masaAgregada: p('Modelo dinámico', 'Inercia adicional por agua arrastrada', 0.03, 'p.u.', 'ESTIMADO', 'MODELO', 'Sobre la suma de rotor y rodete.', 2),
  estatismo: p('Modelo dinámico', 'Estatismo permanente', 0.05, 'p.u.', 'ESTIMADO', 'MODELO', 'Ajustable entre 3 % y 8 % en la interfaz.', 3),
  kSecundaria: p('Modelo dinámico', 'Ganancia de regulación secundaria', 1.0, '1/s', 'ESTIMADO', 'MODELO', 'Lleva el error a cero en decenas de segundos.', 2),
  tauServo: p('Modelo dinámico', 'Constante del servomotor del distribuidor', 0.35, 's', 'ESTIMADO', 'MODELO', 'Primer orden con velocidad limitada.', 2),
  velApertura: p('Modelo dinámico', 'Velocidad máxima de apertura', 0.08, '1/s', 'ESTIMADO', 'MODELO', 'Carrera completa en 12,5 s.', 3),
  velCierre: p('Modelo dinámico', 'Velocidad máxima de cierre', 0.125, '1/s', 'ESTIMADO', 'MODELO', 'Carrera completa en 8 s; limita la sobrevelocidad.', 3),
  velPalas: p('Modelo dinámico', 'Velocidad máxima del servo de palas', 1.6, '°/s', 'ESTIMADO', 'MODELO', 'Más lento que el distribuidor: aparecen desacoples transitorios.', 1),
  parPerdidas: p('Modelo dinámico', 'Pérdidas mecánicas a velocidad nominal', 0.006, 'p.u.', 'ESTIMADO', 'MODELO', 'Cojinetes y ventilación, relativas al par nominal.', 3),
  arrastreCerrado: p('Modelo dinámico', 'Arrastre del rodete con distribuidor cerrado', 0.03, 'p.u.', 'ESTIMADO', 'MODELO', 'Rodete batiendo agua sin caudal.', 3),
  parFreno: p('Modelo dinámico', 'Par de frenos en la parada', 0.12, 'p.u.', 'ESTIMADO', 'MODELO', 'Actúan por debajo del 30 % de la velocidad.', 2),

  margenNivel: p('Modelo dinámico', 'Franja de regulación por nivel sobre la cota mínima', 0.8, 'm', 'ESTIMADO', 'MODELO', 'Con el embalse cerca del piso, las unidades en automático cierran hasta turbinar sólo lo que trae el río.', 1),

  // ————————————————————————————————————————————————— Cavitación
  hAtm: p('Cavitación', 'Presión atmosférica en columna de agua', 10.26, 'm', 'ESTIMADO', 'MODELO', '10,33 − z/900 a unos 60 msnm.', 2),
  hVapor: p('Cavitación', 'Presión de vapor en columna de agua', 0.32, 'm', 'ESTIMADO', 'MODELO', 'Agua a 25 °C.', 2),
  cotaRodete: p('Cavitación', 'Cota del eje de palas del rodete', 48, 'msnm', 'ESTIMADO', 'MODELO', 'Sin dato público: unos 12 m de sumergencia, coherentes con los 70 m de altura del bloque que publica la EBY.', 1),
  sigmaBase: p('Cavitación', 'σ_crít: término base', 0.42, '—', 'ESTIMADO', 'MODELO', 'Calibrado para dar ~0,78 a caudal nominal, cerca de la correlación de De Siervo y De Leva para esta velocidad específica.', 2),
  sigmaCaudal: p('Cavitación', 'σ_crít: término de caudal específico', 0.36, '—', 'ESTIMADO', 'MODELO', 'Multiplica a q².', 2),
  sigmaDesacople: p('Cavitación', 'σ_crít: término fuera de leva', 0.25, '1/(10°)²', 'ESTIMADO', 'MODELO', 'Multiplica a (Δβ/10°)².', 2),
  sigmaSalto: p('Cavitación', 'σ_crít: término fuera de salto', 0.35, '—', 'ESTIMADO', 'MODELO', 'Multiplica a ((H − H_n)/H_n)².', 2),

  // ————————————————————————————————————————————————— Geometría 3D
  largoCasa: p('Geometría 3D', 'Longitud de la casa de máquinas', 816, 'm', 'VERIFICADO', 'EBY_DT', 'La tabla de obras civiles indica 808 m.', 0),
  anchoCasa: p('Geometría 3D', 'Ancho del bloque de hormigón', 80, 'm', 'VERIFICADO', 'EBY_DT', '', 0),
  altoCasa: p('Geometría 3D', 'Altura del bloque', 70, 'm', 'VERIFICADO', 'EBY_DT', '', 0),
  anchoUnidad: p('Geometría 3D', 'Ancho por unidad', 36, 'm', 'VERIFICADO', 'EBY_DT', 'Separación entre ejes en el modelo.', 0),
  luzPuente: p('Geometría 3D', 'Luz del puente grúa', 27, 'm', 'VERIFICADO', 'EBY_DT', 'Ancho de la nave.', 0),
  diametroEstator: p('Geometría 3D', 'Diámetro exterior del estator', 17.7, 'm', 'VERIFICADO', 'ABC', '', 1),
} as const satisfies Record<string, Parametro>;

export type ClaveParametro = keyof typeof PARAMETROS;

/** Atajo: valor numérico de un parámetro. */
export const val = (k: ClaveParametro): number => PARAMETROS[k].valor;

/** Series mensuales oficiales usadas para calibrar y contrastar la curva de restitución (cota 83). */
export const SERIE_COTA_83: ReadonlyArray<{ mes: string; caudal: number; salto: number }> = [
  { mes: 'jul 2011', caudal: 14805, salto: 22.9 },
  { mes: 'ago 2011', caudal: 20001, salto: 22.51 },
  { mes: 'sep 2011', caudal: 15789, salto: 22.88 },
  { mes: 'oct 2011', caudal: 15057, salto: 22.95 },
  { mes: 'nov 2011', caudal: 15749, salto: 23.11 },
  { mes: 'dic 2011', caudal: 13706, salto: 23.09 },
  { mes: 'ene 2012', caudal: 13472, salto: 23.19 },
  { mes: 'feb 2012', caudal: 13049, salto: 23.27 },
  { mes: 'mar 2012', caudal: 12280, salto: 23.23 },
  { mes: 'abr 2012', caudal: 12151, salto: 23.16 },
  { mes: 'may 2012', caudal: 12317, salto: 23.11 },
  { mes: 'jun 2012', caudal: 17912, salto: 22.71 },
];

/** Declaración epistemológica que se muestra en pantalla. */
export const CALCULADO_VS_VISUAL = {
  calculado: [
    ['Potencia y rendimiento', 'P = ρ·g·Q·H·η por unidad, con colina de rendimiento y conjugación Kaplan.'],
    ['Caudal turbinado', 'Distribuidor y rodete en serie, con Q ∝ √H y pérdidas k·Q².'],
    ['Velocidad y frecuencia', 'J·dω/dt integrado a paso fijo de 0,02 s; f = n·p/60.'],
    ['Regulación y red', 'Regulador con estatismo, servos con velocidad limitada y barra común.'],
    ['Niveles y vertido', 'Balance de masa del embalse, restitución ajustada a datos de la EBY y vertederos tipo Creager.'],
    ['Riesgo de cavitación', 'Margen σ_instalación / σ_crítico de Thoma.'],
  ],
  visual: [
    ['Partículas de agua', 'Visualización cinemática: siguen trayectorias prefijadas y su velocidad sale del caudal calculado.'],
    ['Remolino en la aspiración', 'Dibujo helicoidal cuya intensidad depende del desacople Δβ calculado.'],
    ['Microburbujas', 'Se dibujan cuando el margen de Thoma baja de 1,20. No simulan burbujas reales.'],
    ['Espuma y bruma', 'Representación proporcional al caudal vertido.'],
    ['Paisaje y obra civil', 'Disposición esquemática: las presas de tierra (66 km) están comprimidas.'],
    ['Posición angular del rodete', 'Integra las rpm calculadas; la fase inicial es arbitraria.'],
  ],
  limites: [
    'La central real opera interconectada al sistema argentino, donde la frecuencia casi no se mueve. Acá las 20 unidades alimentan solas la demanda para que la regulación se pueda ver.',
    'No se modelan golpe de ariete, tensión, potencia reactiva ni estabilidad angular.',
    'El agua no resuelve ecuaciones de flujo: es una representación guiada por las variables calculadas.',
    'El embalse corre 3.600 veces más rápido que el resto (1 s = 1 h de balance hídrico).',
  ],
} as const;
