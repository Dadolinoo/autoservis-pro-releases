/* Lokalna offline vektorska karta regije (SI, HR, BA, RS, ME) — world-atlas 50m putevi, 0 vanjskih servisa / CDN-ova. */
import { esc } from "./util.js";

export const COUNTRY_INFO = {
  HR: { code: "HR", plate: "HR", name: "Hrvatska", labelX: 128.1, labelY: 158.3, fallback: [15.9819, 45.8150] },
  SI: { code: "SI", plate: "SLO", name: "Slovenija", labelX: 75.6, labelY: 57.6, fallback: [14.5058, 46.0569] },
  BA: { code: "BA", plate: "BIH", name: "BiH", labelX: 252.5, labelY: 215.1, fallback: [18.4131, 43.8563] },
  RS: { code: "RS", plate: "SRB", name: "Srbija", labelX: 399.4, labelY: 228.7, fallback: [20.4489, 44.7866] },
  ME: { code: "ME", plate: "MNE", name: "Crna Gora", labelX: 323.5, labelY: 312.9, fallback: [19.2594, 42.4304] },
};

const COUNTRY_ORDER = ["HR", "SI", "BA", "RS", "ME"];

/* Lokalni rječnik koordinata gradova/poslovnica [lon, lat] u HR, SI, BA, RS, ME */
const CITIES = {
  // Hrvatska
  "zagreb": [15.9819, 45.8150], "jankomir": [15.88, 45.80], "sesvete": [16.11, 45.83], "velika gorica": [16.07, 45.71],
  "jastrebarsko": [15.65, 45.67], "samobor": [15.71, 45.80], "zapresic": [15.80, 45.86], "karlovac": [15.55, 45.49],
  "sisak": [16.37, 45.47], "varazdin": [16.34, 46.31], "cakovec": [16.43, 46.39], "koprivnica": [16.83, 46.16],
  "bjelovar": [16.84, 45.90], "krapina": [15.87, 46.16], "rijeka": [14.4422, 45.3271], "pula": [13.8496, 44.8666],
  "porec": [13.59, 45.23], "rovinj": [13.64, 45.08], "pazina": [13.94, 45.24], "gospic": [15.37, 44.55],
  "zadar": [15.2314, 44.1194], "sibenik": [15.8952, 43.7350], "split": [16.4402, 43.5081], "dugopolje": [16.59, 43.58],
  "solin": [16.49, 43.54], "trogir": [16.25, 43.52], "makarska": [17.02, 43.30], "dubrovnik": [18.0944, 42.6507],
  "osijek": [18.6955, 45.5550], "slavonski brod": [18.0156, 45.1603], "vinkovci": [18.80, 45.29], "vukovar": [19.00, 45.35],
  "pozega": [17.68, 45.34], "virovitica": [17.38, 45.83], "djakovo": [18.41, 45.31],
  // Slovenija
  "ljubljana": [14.5058, 46.0569], "maribor": [15.6467, 46.5547], "celje": [15.2677, 46.2397], "kranj": [14.3556, 46.2389],
  "koper": [13.7302, 45.5481], "novo mesto": [15.1689, 45.8040], "velenje": [15.1103, 46.3592], "nova gorica": [13.6484, 45.9560],
  // Bosna i Hercegovina
  "sarajevo": [18.4131, 43.8563], "banja luka": [17.1910, 44.7722], "mostar": [17.8078, 43.3438], "tuzla": [18.6792, 44.5384],
  "zenica": [17.9077, 44.2034], "bijeljina": [19.2144, 44.7587], "bihac": [15.8708, 44.8169], "brcko": [18.8083, 44.8699],
  "doboj": [18.0870, 44.7318], "prijedor": [16.7140, 44.9799], "trebinje": [18.3436, 42.7119],
  // Srbija
  "beograd": [20.4489, 44.7866], "belgrade": [20.4489, 44.7866], "novi sad": [19.8335, 45.2671], "nis": [21.8958, 43.3209],
  "kragujevac": [20.9114, 44.0128], "subotica": [19.6658, 46.1005], "cacak": [20.3497, 43.8914], "zrenjanin": [20.3819, 45.3816],
  "pancevo": [20.6403, 44.8705], "kraljevo": [20.6895, 43.7259], "uzice": [19.8488, 43.8586], "sabac": [19.6908, 44.7489],
  // Crna Gora
  "podgorica": [19.2594, 42.4304], "niksic": [18.9445, 42.7731], "bar": [19.1003, 42.0931], "budva": [18.8403, 42.2911],
  "kotor": [18.7712, 42.4247], "herceg novi": [18.5375, 42.4531], "bijelo polje": [19.7476, 43.0383],
};

const norm = (s) => String(s || "").toLowerCase()
  .replace(/č|ć/g, "c").replace(/š/g, "s").replace(/ž/g, "z").replace(/đ/g, "dj")
  .replace(/[^a-z0-9]+/g, " ").trim();

export function projectLonLat(lon, lat) {
  const x = 49.0057 * lon + (-605.7357);
  const y = -68.3946 * lat + (3236.6967);
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

export function normalizeCountry(c) {
  const u = String(c || "").trim().toUpperCase();
  if (u === "SLO") return "SI";
  if (u === "BIH") return "BA";
  if (u === "SRB") return "RS";
  if (u === "MNE") return "ME";
  return COUNTRY_INFO[u] ? u : "HR";
}

export function countryPlateCode(c) {
  return COUNTRY_INFO[normalizeCountry(c)]?.plate || "HR";
}

export function coordsForText(text) {
  const n = norm(text);
  if (n) {
    if (CITIES[n]) return projectLonLat(CITIES[n][0], CITIES[n][1]);
    const padded = " " + n + " ";
    for (const [k, ll] of Object.entries(CITIES)) {
      if (padded.includes(" " + k + " ")) return projectLonLat(ll[0], ll[1]);
    }
  }
  return null;
}

export function branchCoords(branch) {
  const country = normalizeCountry(branch?.country || branch?.drzava);
  if (Number.isFinite(+branch?.lon) && Number.isFinite(+branch?.lat) && (+branch.lon !== 0 || +branch.lat !== 0)) {
    return { ...projectLonLat(+branch.lon, +branch.lat), country, label: branch.city || branch.name || "" };
  }
  const pt = coordsForText((branch?.city || "") + " " + (branch?.name || ""));
  if (!pt) return null;
  return { ...pt, country, label: branch?.city || branch?.name || "" };
}

const PATHS = [
  { cls: "oth", d: "M4,369.3L3.5,369.4L3.5,369.2L3.5,368.8L4,368.8Z" },
  { cls: "cn-SI our", d: "M203.6,54.8L199.3,53.1L194,52.3L193.2,53.2L191,54.2L190,55.9L190.7,62.7L189.4,63.8L183.5,63.2L181.5,63.9L178.3,68.6L175,70.6L170.9,71.9L167.8,73.6L163.9,75.1L160.5,76L159.1,78.1L158.4,80.3L158.6,82.5L161.9,86.8L162.5,91.3L162.1,96.9L161.2,99.9L160,101.8L151.5,104.4L142.9,109L142.7,110L146.6,114.1L146.8,115.1L143.6,117.4L143.3,119.7L143.6,122.4L145.4,125.1L145.9,127.6L141.1,129.3L134.8,128.7L127.2,125.3L124.4,125.8L121.9,127.6L119.3,126.7L116.3,124.7L112.2,120.3L110.1,117.5L109.4,114.7L108.2,114.2L106.6,115.1L105.2,118.6L101.3,124.8L98.5,126.5L94.2,126.1L88.3,126.3L84.6,126.9L80,124.6L78.9,125.1L78.9,126.5L77.1,128.8L74.5,130.3L61.5,126.9L59.7,124.1L62.7,122.7L66.7,119.1L69.4,119.6L72.7,118.7L74.3,117.3L72,112.7L66.7,106.9L63.9,104.9L60,103.4L59.3,101.8L61.5,92.9L60.8,91.6L56.3,92L55.3,91.1L54.9,89.5L55.3,87.4L58.3,83.8L61.6,80.8L62.5,79.1L62.3,77.7L58.1,76.2L55.5,74.9L53.5,74.4L52.1,75.1L51.1,74.3L50,71.7L51.1,67.7L54.8,64.1L59,60.8L62.7,58.4L64.6,57.4L65.7,53.3L67.8,53.7L72.2,53.9L77,54.9L81.4,56L85.3,57.5L93.5,59L100.9,59.9L103.2,60.7L105,60.6L107.3,61.8L108.7,61L109.6,59.4L113.6,57.4L117.5,54.8L120,51.6L121.6,49L124,47.3L126.9,46.6L129.3,45.8L139.9,44.5L150.8,45.5L156.1,43.8L160.4,40.6L166.5,39.7L166.9,39.7L176.2,42.1L176.9,40.7L177.3,40.1L177.1,33.3L180.1,30.1L182.9,28.8L192.3,29.3L193.5,31.4L193.9,34.6L194.7,39L196.3,40.2L197.2,41.9L197,44.9L198.8,47.1L203,53.2Z" },
  { cls: "cn-RS our", d: "M506.6,212.5L504.8,213.7L502.9,215.5L501.7,218.5L501.5,223.5L495.1,227.4L492.7,228.3L491.6,230.7L490,238.1L490.2,243.6L491.1,246.3L491.4,248.6L493.6,251.4L495.3,255.7L496.6,261.3L499.4,265.7L506.2,270L509.8,272.5L512.2,276.1L514.2,279.2L520,283.7L519.5,286.7L518.2,289.7L517,291.1L514.2,295L511.4,297.2L506.8,304L499.5,304.4L497.8,304.9L495,306.8L493.7,310.2L495,312.8L494.8,315.6L493.6,320.9L495.3,326.7L497.8,329.3L498.1,330.8L497.8,333.5L493.9,338.9L492.9,340.9L489,341.9L487.7,341.4L485.8,339.5L483.9,339L479.3,341.2L474.7,342.5L471,341.4L467.5,341.3L465,342.2L463.1,342.6L459.4,345L453.5,346.6L450.7,346.3L449.7,344.1L448.6,341L449.1,339.5L453,337.1L453.5,334.6L459,323.2L460.1,319.5L460.1,318.3L458.6,317.5L455.7,317.5L442.3,312.8L443,307.5L439.1,304.6L434.8,302L434.1,299.1L429.4,293.3L426,290.1L421.6,288.4L417.7,286L415.6,284.6L414.6,281.9L414.6,280.3L413.3,278.6L411.6,278.9L408.6,281L404.7,282.8L404,284.2L405.4,287.5L406.5,289.5L405.9,291.5L404.7,293.9L397.5,299.4L396.6,301.2L398,304.2L397.1,305.8L391.1,307.7L391.3,306.1L390.8,303.4L387.4,300.5L382.5,298.3L371.4,290.8L367.3,289.7L363.5,288.9L358.2,285.2L355.3,284.6L352.2,282L345.5,273.2L339.8,268.4L335.9,266L334.9,263.6L334.5,261.2L334.7,260.4L337.7,256.9L340,256.4L342.8,256.3L344.8,258L347.4,258.4L348.8,256.2L349.5,253L349.2,248.9L343,239.2L337.9,232.5L337.2,231.1L338.4,229.8L340.2,229.2L342.1,229.7L347.2,230.1L352.2,229.6L353.8,227.9L353.8,225.8L352,223.6L346.4,218.2L341.8,213.3L336.7,209.5L332.6,208.1L331.5,206.2L331,204.1L331.5,200.4L331.7,195.6L332.6,192.6L336.1,187L339.5,180.9L341.6,175.2L342.6,169.8L342.3,168.2L340.5,167.2L336.8,166L331.7,167L327.3,169L325.5,169.1L325,166.7L325.7,165.6L327.1,165.7L328.2,166.2L329.4,165.1L330.1,161.9L328.4,150.6L331.5,149.5L331.7,147.9L331.9,146.5L335.2,148.4L340,148.4L344.2,148L344.9,146.9L344.8,145.3L343.9,144L342.5,143L341.4,141.4L338.6,140.8L329.8,136.7L325.5,132.3L325.5,127.6L326.8,125.1L328.4,124.2L328,123.4L322.9,121.2L321.1,118.3L322.7,114.4L320.1,106.6L317.4,101.7L320.1,99.6L320.4,96.7L320.6,95L321.7,95L326.1,93L327.5,91.4L328.5,89.5L329.4,89L332.4,91.1L335.4,91.3L338.8,90L341.4,88.1L344.4,86.7L345.8,85.7L347.6,84L351.3,79.2L355.3,78.2L360.6,79.4L366.6,79.9L371,78.8L382.1,80.2L384.4,81.3L386,82.5L389,86.7L391.8,91.9L395.7,94.4L400.3,97.3L402.6,99.4L406.1,105.7L408.9,108.8L409.8,108.6L410.7,107.8L411.4,107.2L412.1,107.8L412.1,109.7L412.3,113.9L411.8,118.5L412.6,122.7L412.6,124.1L412.1,125.3L412.1,126.4L413.2,127.5L416.9,130.3L420.4,134.6L424.3,137.8L428.2,139.7L430.4,139.8L434.3,143.3L441.9,145.9L444.4,146.7L446,148.1L447.2,149.8L447.2,151.5L446.1,152.4L444.4,154.8L443.8,157.8L442.6,158.5L441.4,158.5L440.5,159.5L440.7,160.7L441.7,161.9L443.3,163L446.3,164L449.3,165.7L449.3,166.9L448.6,168.2L444.9,168.8L442.1,169.1L440.7,169.6L440.8,172.1L448.8,174.6L452.5,177L454.2,180.1L459.4,182.1L467.6,183.1L473.5,186.3L476.6,191.7L481.9,190.4L489.3,182.4L496.6,180.3L503.6,184.2L507.5,187.3L508.2,189.7L506.4,190.7L502.5,190.3L499.2,191.8L496.7,195.3L496.4,199L498.1,202.9L500.6,205.6L504,207.2L505.5,209.2L505.9,211.8Z" },
  { cls: "oth", d: "M6.3,235.5L3.3,235.9L1.9,233.1L4,229.9L7.2,229.4L7.7,231.9Z" },
  { cls: "oth", d: "M560,241.5L547.3,238.6L532.2,237.2L517.2,239.9L514.7,237.9L514,235.6L514.7,232.3L516.8,229.6L520.4,227.5L522.3,225.5L522.5,223.4L518.4,220L510.1,215.3L506.6,212.5L505.9,211.8L505.5,209.2L504,207.2L500.6,205.6L498.1,202.9L496.4,199L496.7,195.3L499.2,191.8L502.5,190.3L506.4,190.7L508.2,189.7L507.5,187.3L503.6,184.2L496.6,180.3L489.3,182.4L481.9,190.4L476.6,191.7L473.5,186.3L467.6,183.1L459.4,182.1L454.2,180.1L452.5,177L448.8,174.6L440.8,172.1L440.7,169.6L442.1,169.1L444.9,168.8L448.6,168.2L449.3,166.9L449.3,165.7L446.3,164L443.3,163L441.7,161.9L440.7,160.7L440.5,159.5L441.4,158.5L442.6,158.5L443.8,157.8L444.4,154.8L446.1,152.4L447.2,151.5L447.2,149.8L446,148.1L444.4,146.7L441.9,145.9L434.3,143.3L430.4,139.8L428.2,139.7L424.3,137.8L420.4,134.6L416.9,130.3L413.2,127.5L412.1,126.4L412.1,125.3L412.6,124.1L412.6,122.7L411.8,118.5L412.3,113.9L412.1,109.7L412.1,107.8L411.4,107.2L410.7,107.8L409.8,108.6L408.9,108.8L406.1,105.7L402.6,99.4L400.3,97.3L395.7,94.4L391.8,91.9L389,86.7L386,82.5L388,80.8L399.1,78.4L404.2,80.8L406.6,79.9L408.9,77.9L410.2,76.5L410.3,74.8L411.4,72.8L415.3,71.8L425.2,73L429.2,70.2L430.6,68.6L431.5,65.3L432.6,62.4L436.1,61L436.1,58.5L435.6,55.8L437.7,49.6L438.9,47.1L440.8,46.1L443.3,44.3L447.5,40.2L446.5,36.7L447.4,34.1L451.8,27.8L455.1,21.7L455.1,18.6L455.7,15.8L458.5,13L461.6,9.1L464.7,0L560,0Z" },
  { cls: "cn-ME our", d: "M334.7,260.4L334.5,261.2L334.9,263.6L335.9,266L339.8,268.4L345.5,273.2L352.2,282L355.3,284.6L358.2,285.2L363.5,288.9L367.3,289.7L371.4,290.8L382.5,298.3L387.4,300.5L390.8,303.4L391.3,306.1L391.1,307.7L384.8,309.7L383.5,312.6L380.6,312.2L376.8,312.2L375.6,314.1L377.4,317.2L378.6,320.8L377.7,325.8L377.4,326.5L376.5,326.2L371.2,329.1L367.3,330.5L363.8,331.2L362.2,329.8L361.3,327.8L361.5,322.4L360.8,320.6L359.7,319.8L357.3,321L354.5,325.2L351.8,330L347.9,335.2L344.8,340.1L341.4,346.1L338.9,351.2L341.4,354.1L343,358.1L342.5,361L343,362.8L342.1,368L341.9,371.2L334.4,366L331.2,358.6L320.1,346.1L307.2,337.6L306.5,336.3L307.2,334.6L307.9,333.4L305.3,333.3L303.3,334.3L301.6,334L299.6,330.8L297.7,328.1L297.7,325.5L298.6,325.3L299.8,324.3L302.5,321.6L303,320.1L302.8,318L299.1,311.1L298.6,306.7L298,298.3L298.8,296.3L300.2,295.4L306.9,294.4L306.7,287.9L307,285.9L308.4,283.2L309.3,280.7L313,277.1L318,272.9L320.1,272.8L322,273.4L324.1,277L326.6,276.5L327,272.2L324,266.5L322.4,262.9L322.9,260.7L324,259.7L326.6,260.4L329.1,261.4L330.8,260.7L333.3,260.2Z" },
  { cls: "oth", d: "M397.7,400L396.2,394.1L397.5,391.9L399.4,390.6L399.4,387.2L398.9,381.9L401.4,371.7L401.9,371L402.6,371.5L408.2,372.2L409.6,371L410.7,368.9L410.9,361.4L412.3,358L426,351.3L430.1,351.1L433.3,354.2L435.7,356.1L437.1,356L437.7,354.1L439.4,350.3L442.3,348.1L450.7,346.3L450.7,346.3L453.5,346.6L459.4,345L463.1,342.6L465,342.2L467.5,341.3L471,341.4L474.7,342.5L479.3,341.2L483.9,339L485.8,339.5L487.7,341.4L489,341.9L496.6,351.8L500.6,355.7L505.5,358.8L511.2,360.9L513.1,363.1L516.7,373.5L518.4,377.4L520.7,378.6L521.2,379.8L521.4,381.3L518.8,388.5L518,400L397.7,400Z" },
  { cls: "oth", d: "M391.1,307.7L397.1,305.8L398,304.2L396.6,301.2L397.5,299.4L404.7,293.9L405.9,291.5L406.5,289.5L405.4,287.5L404,284.2L404.7,282.8L408.6,281L411.6,278.9L413.3,278.6L414.6,280.3L414.6,281.9L415.6,284.6L417.7,286L421.6,288.4L426,290.1L429.4,293.3L434.1,299.1L434.8,302L439.1,304.6L443,307.5L442.3,312.8L455.7,317.5L458.6,317.5L460.1,318.3L460.1,319.5L459,323.2L453.5,334.6L453,337.1L449.1,339.5L448.6,341L449.7,344.1L450.7,346.3L442.3,348.1L439.4,350.3L437.7,354.1L437.1,356L435.7,356.1L433.3,354.2L430.1,351.1L426,351.3L412.3,358L410.9,361.4L410.7,368.9L409.6,371L408.2,372.2L402.6,371.5L401.9,371L402.8,368L402.4,361.7L399.8,351.3L398,347.9L394.1,344.4L391.3,342.2L386,340.3L383.4,334.5L379.3,328L377.4,326.5L377.7,325.8L378.6,320.8L377.4,317.2L375.6,314.1L376.8,312.2L380.6,312.2L383.5,312.6L384.8,309.7Z" },
  { cls: "oth", d: "M4,369.3L4,368.8L3.5,368.8L3.5,369.2L3.5,369.4ZM6.3,235.5L7.7,231.9L7.2,229.4L4,229.9L1.9,233.1L3.3,235.9ZM0,38.2L1.5,40.3L5.9,42.4L11.7,43.8L16.7,44.3L22,45.8L39.6,49.6L48.6,50.6L55.5,50.8L65.7,53.3L64.6,57.4L62.7,58.4L59,60.8L54.8,64.1L51.1,67.7L50,71.7L51.1,74.3L52.1,75.1L53.5,74.4L55.5,74.9L58.1,76.2L62.3,77.7L62.5,79.1L61.6,80.8L58.3,83.8L55.3,87.4L54.9,89.5L55.3,91.1L56.3,92L60.8,91.6L61.5,92.9L59.3,101.8L60,103.4L63.9,104.9L66.7,106.9L72,112.7L74.3,117.3L72.7,118.7L69.4,119.6L66.7,119.1L69.7,116.3L62.2,106.3L58.8,106.3L54.2,110.6L41.5,106.2L39.1,108L37.3,111.4L32.9,115.7L26.7,117.5L19.7,122.1L12.4,125.4L6.8,128L3.6,127.5L8.7,122.1L6.5,122L0,125.6L0,38.2ZM0,153.6L1.7,157.3L8,162.2L6.8,167L5.2,170.8L1.3,174L0,173L0,153.6ZM0,207.4L1.9,213.5L6.3,219.5L16.3,229.1L26.9,234L45.9,250.1L56.3,255L59,257.8L65.3,270L70.8,284.1L76.6,306.1L80.9,317L89.3,329.1L106.9,346.5L122.8,359.2L137.6,367L149.3,368.4L176.6,366.7L181.3,367.3L186.5,369.5L187.5,374.9L185.7,378.5L179.9,382.3L174.1,387.5L173.4,394.7L178.9,399.7L179.5,400L20.4,400L20.4,400L13.3,397.4L0,383L0,207.4Z" },
  { cls: "oth", d: "M464.7,0L461.6,9.1L458.5,13L455.7,15.8L455.1,18.6L455.1,21.7L451.8,27.8L447.4,34.1L446.5,36.7L447.5,40.2L443.3,44.3L440.8,46.1L438.9,47.1L437.7,49.6L435.6,55.8L436.1,58.5L436.1,61L432.6,62.4L431.5,65.3L430.6,68.6L429.2,70.2L425.2,73L415.3,71.8L411.4,72.8L410.3,74.8L410.2,76.5L408.9,77.9L406.6,79.9L404.2,80.8L399.1,78.4L388,80.8L386,82.5L384.4,81.3L382.1,80.2L371,78.8L366.6,79.9L360.6,79.4L355.3,78.2L351.3,79.2L347.6,84L345.8,85.7L344.4,86.7L341.4,88.1L338.8,90L335.4,91.3L332.4,91.1L329.4,89L328.5,89.5L327.5,91.4L326.1,93L321.7,95L320.6,95L320.4,95L317.1,96.4L311.6,97.3L308.8,96.7L303.9,103.3L302.5,104.5L297.7,106.6L293.8,107.5L290.5,106.7L289.2,106.7L274.4,106.3L266.8,104.9L261.9,102.3L258.6,99.5L257,96.2L253.3,94.4L247.3,93.6L242.5,90.5L239.2,84.8L234.6,80.3L228.9,77L224.4,72.3L221,66.1L215,60.7L206.2,55.8L203.6,54.8L203,53.2L198.8,47.1L197,44.9L197.2,41.9L196.3,40.2L194.7,39L193.9,34.6L193.5,31.4L192.3,29.3L182.9,28.8L190.7,21.1L194.6,18.8L199.1,19.2L200.6,18.6L200.9,17.4L201.6,14.8L202.1,12.5L202.5,10.2L202,9L199.8,8.6L198.8,3L199.8,0.8L200.4,0L464.7,0Z" },
  { cls: "cn-HR our", d: "M59.7,124.1L61.5,126.9L74.5,130.3L77.1,128.8L78.9,126.5L78.9,125.1L80,124.6L84.6,126.9L88.3,126.3L94.2,126.1L98.5,126.5L101.3,124.8L105.2,118.6L106.6,115.1L108.2,114.2L109.4,114.7L110.1,117.5L112.2,120.3L116.3,124.7L119.3,126.7L121.9,127.6L124.4,125.8L127.2,125.3L134.8,128.7L141.1,129.3L145.9,127.6L145.4,125.1L143.6,122.4L143.3,119.7L143.6,117.4L146.8,115.1L146.6,114.1L142.7,110L142.9,109L151.5,104.4L160,101.8L161.2,99.9L162.1,96.9L162.5,91.3L161.9,86.8L158.6,82.5L158.4,80.3L159.1,78.1L160.5,76L163.9,75.1L167.8,73.6L170.9,71.9L175,70.6L178.3,68.6L181.5,63.9L183.5,63.2L189.4,63.8L190.7,62.7L190,55.9L191,54.2L193.2,53.2L194,52.3L199.3,53.1L203.6,54.8L206.2,55.8L215,60.7L221,66.1L224.4,72.3L228.9,77L234.6,80.3L239.2,84.8L242.5,90.5L247.3,93.6L253.3,94.4L257,96.2L258.6,99.5L261.9,102.3L266.8,104.9L274.4,106.3L289.2,106.7L290.5,106.7L293.8,107.5L297.7,106.6L302.5,104.5L303.9,103.3L308.8,96.7L311.6,97.3L317.1,96.4L320.4,95L320.6,95L320.4,96.7L320.1,99.6L317.4,101.7L320.1,106.6L322.7,114.4L321.1,118.3L322.9,121.2L328,123.4L328.4,124.2L326.8,125.1L325.5,127.6L325.5,132.3L329.8,136.7L338.6,140.8L341.4,141.4L342.5,143L343.9,144L344.8,145.3L344.9,146.9L344.2,148L340,148.4L335.2,148.4L331.9,146.5L331.7,147.9L331.5,149.5L328.4,150.6L330.1,161.9L329.4,165.1L328.2,166.2L327.1,165.7L325.7,165.6L325,166.7L325.5,169.1L322.4,169.3L317.3,168.1L314.8,166L314.4,163.7L314.4,161.6L312.9,158.1L308.8,154.7L300.2,154.1L297,153L293.8,151.6L290.3,150.7L286.9,150.8L283.1,151.8L276,150.2L273.7,152.2L270.2,154.7L267,154.7L261,149.1L259.3,148.8L254,151.5L251.9,151.6L250.3,150.8L243.2,148.6L240,148.3L237.6,149.2L233.5,148.1L223.3,140.8L217.1,146.3L204.3,145L200.6,148.8L196.1,156L192.6,159.5L189.6,158.1L186.1,155L179.8,146.9L176.6,145.4L172.9,145L169.7,146L167.9,147.7L166.7,159.5L165.5,169.9L165.5,176.3L172.5,182L180.8,191.9L183.5,193.1L184.7,196.3L186.6,204.7L188.7,214L193,220.2L196.9,224.6L201.4,228.5L207.3,234.6L212,241.2L213.2,243.7L222.4,252.5L231.4,261.4L239.5,264.6L240.8,266.3L240.8,273.2L241.6,275.7L246.9,282.8L257.9,293.3L259.1,295.8L259.4,297.5L258.7,298.9L255.9,300.3L253.6,298.8L243.4,288.6L233.7,282L222.6,269.9L207.8,265.1L197.6,259.7L191.6,260.5L184.7,262.2L180.6,262.3L177.6,261.2L175.5,257.9L175.9,255.3L175.5,252.1L169.5,246.6L161.4,241.5L153.8,234.9L138.5,217L135.3,211.2L138.3,210.1L140.6,210.1L143.3,208.9L147.5,208.9L152.4,210.1L148,206.3L142.6,202.5L128.5,187.4L124.2,180.3L123.7,172.6L124.7,162L122.3,154.4L111.4,144.5L107.3,139.3L99.4,136.3L95.7,136.6L93.5,140.4L92,149L84.9,160.2L82.4,165.1L78.7,171.4L75.6,171.8L73.6,171.2L67.8,160.7L62.2,152.5L61.5,148.8L60.9,143.9L56.7,126.5ZM210.3,296.5L219.2,298.3L225.9,297.4L231.9,298.6L235.6,300.8L236.5,301.8L231.6,301.9L226.1,301L219.9,303.2L214.5,302L212.4,300.6L211,298.9ZM236.9,287.7L233.3,288.4L211.7,288L205.3,286.6L198.3,283L196.7,281.9L203.9,280.9L210.4,281.9L212.5,284.5L230.3,286.6ZM216.8,278.1L209,278.2L202.3,277L199,274.9L199.3,273.2L200.4,270.2L207.8,270.6L219.2,272.7L221.9,275.1L221.2,276.2ZM140.6,224.5L141.5,226.8L135.3,222.3L133,219.3L132.5,218ZM120,161.6L114,163.1L111.2,160.4L110.5,158.3L105.4,157.5L102.4,154.5L101.8,153.2L106.1,149.8L108.4,144.4L111.2,147.7L114.7,153.8L116.6,155.5ZM121,176.7L122.3,179.7L117.7,177L113.6,175.9L112.8,173.9L113.3,172.2L114.2,170.5L117.3,170.8L117.9,172.4ZM138.5,205.7L137.3,207.6L134.1,204.2L131.3,201.8L129.2,199.1L125.1,195.5L123.7,191.4L117.7,183.2L116.6,180.9L119.8,184.3L122.3,186.4L124.4,186.9L129.7,192.2L135,199L141.1,204.8L139.7,205ZM138.7,234L139.4,235L139.2,235.7L136.7,234.7L136,235L124,220.1L122.8,217.2L127,220.7ZM147.5,230.5L150.8,235.6L147.7,234.5L144.5,231.3L142.6,228ZM104.3,183.6L103.9,186.2L100.9,182.8L99.4,176.7L95.7,166.9L95.1,164.2L97.1,161.4L97.1,158.6L94.4,150L96.5,148.6L98,148.4L98.5,154.4L99.7,157.9L103.2,162.1L102.5,169.1L103.2,179L103.9,181.2ZM257.1,311.7L263.7,316.2L244.1,310.3L246.4,309.7L248.5,309.6ZM297.7,325.5L297.7,328.1L299.6,330.8L301.6,334L292.6,327.7L284.1,320.7L267.7,309.8L255.9,307.1L239.9,298.3L229.5,295.2L233.5,294.5L238.1,294.5L262.8,306.2L260,303.1L263.5,301.9L266.5,302.7L268.4,306.6L272.3,309.1L278.5,313.5L282.4,316.9L291.2,323L293.3,323.8Z" },
  { cls: "oth", d: "M518,400L518.8,388.5L521.4,381.3L521.2,379.8L520.7,378.6L518.4,377.4L516.7,373.5L513.1,363.1L511.2,360.9L505.5,358.8L500.6,355.7L496.6,351.8L489,341.9L492.9,340.9L493.9,338.9L497.8,333.5L498.1,330.8L497.8,329.3L495.3,326.7L493.6,320.9L494.8,315.6L495,312.8L493.7,310.2L495,306.8L497.8,304.9L499.5,304.4L506.8,304L511.4,297.2L514.2,295L517,291.1L518.2,289.7L519.5,286.7L520,283.7L514.2,279.2L512.2,276.1L509.8,272.5L506.2,270L499.4,265.7L496.6,261.3L495.3,255.7L493.6,251.4L491.4,248.6L491.1,246.3L490.2,243.6L490,238.1L491.6,230.7L492.7,228.3L495.1,227.4L501.5,223.5L501.7,218.5L502.9,215.5L504.8,213.7L506.6,212.5L510.1,215.3L518.4,220L522.5,223.4L522.3,225.5L520.4,227.5L516.8,229.6L514.7,232.3L514,235.6L514.7,237.9L517.2,239.9L532.2,237.2L547.3,238.6L560,241.5L560,400Z" },
  { cls: "cn-BA our", d: "M334.7,260.4L333.3,260.2L330.8,260.7L329.1,261.4L326.6,260.4L324,259.7L322.9,260.7L322.4,262.9L324,266.5L327,272.2L326.6,276.5L324.1,277L322,273.4L320.1,272.8L318,272.9L313,277.1L309.3,280.7L308.4,283.2L307,285.9L306.7,287.9L306.9,294.4L300.2,295.4L298.8,296.3L298,298.3L298.6,306.7L299.1,311.1L302.8,318L303,320.1L302.5,321.6L299.8,324.3L298.6,325.3L297.7,325.5L293.3,323.8L291.2,323L282.4,316.9L278.5,313.5L272.3,309.1L268.4,306.6L266.5,302.7L263.5,301.9L260,303.1L255.9,300.3L258.7,298.9L259.4,297.5L259.1,295.8L257.9,293.3L246.9,282.8L241.6,275.7L240.8,273.2L240.8,266.3L239.5,264.6L231.4,261.4L222.4,252.5L213.2,243.7L212,241.2L207.3,234.6L201.4,228.5L196.9,224.6L193,220.2L188.7,214L186.6,204.7L184.7,196.3L183.5,193.1L180.8,191.9L172.5,182L165.5,176.3L165.5,169.9L166.7,159.5L167.9,147.7L169.7,146L172.9,145L176.6,145.4L179.8,146.9L186.1,155L189.6,158.1L192.6,159.5L196.1,156L200.6,148.8L204.3,145L217.1,146.3L223.3,140.8L233.5,148.1L237.6,149.2L240,148.3L243.2,148.6L250.3,150.8L251.9,151.6L254,151.5L259.3,148.8L261,149.1L267,154.7L270.2,154.7L273.7,152.2L276,150.2L283.1,151.8L286.9,150.8L290.3,150.7L293.8,151.6L297,153L300.2,154.1L308.8,154.7L312.9,158.1L314.4,161.6L314.4,163.7L314.8,166L317.3,168.1L322.4,169.3L325.5,169.1L327.3,169L331.7,167L336.8,166L340.5,167.2L342.3,168.2L342.6,169.8L341.6,175.2L339.5,180.9L336.1,187L332.6,192.6L331.7,195.6L331.5,200.4L331,204.1L331.5,206.2L332.6,208.1L336.7,209.5L341.8,213.3L346.4,218.2L352,223.6L353.8,225.8L353.8,227.9L352.2,229.6L347.2,230.1L342.1,229.7L340.2,229.2L338.4,229.8L337.2,231.1L337.9,232.5L343,239.2L349.2,248.9L349.5,253L348.8,256.2L347.4,258.4L344.8,258L342.8,256.3L340,256.4L337.7,256.9Z" },
  { cls: "oth", d: "M200.4,0L199.8,0.8L198.8,3L199.8,8.6L202,9L202.5,10.2L202.1,12.5L201.6,14.8L200.9,17.4L200.6,18.6L199.1,19.2L194.6,18.8L190.7,21.1L182.9,28.8L180.1,30.1L177.1,33.3L177.3,40.1L176.9,40.7L176.2,42.1L166.9,39.7L166.5,39.7L160.4,40.6L156.1,43.8L150.8,45.5L139.9,44.5L129.3,45.8L126.9,46.6L124,47.3L121.6,49L120,51.6L117.5,54.8L113.6,57.4L109.6,59.4L108.7,61L107.3,61.8L105,60.6L103.2,60.7L100.9,59.9L93.5,59L85.3,57.5L81.4,56L77,54.9L72.2,53.9L67.8,53.7L65.7,53.3L55.5,50.8L48.6,50.6L39.6,49.6L22,45.8L16.7,44.3L11.7,43.8L5.9,42.4L1.5,40.3L0,38.2L0,0Z" },
  { cls: "oth", d: "M347,400L349.5,391.4L352,389.1L353.4,386.3L353.6,376.6L348.1,372.1L341.9,371.2L341.9,371.2L342.1,368L343,362.8L342.5,361L343,358.1L341.4,354.1L338.9,351.2L341.4,346.1L344.8,340.1L347.9,335.2L351.8,330L354.5,325.2L357.3,321L359.7,319.8L360.8,320.6L361.5,322.4L361.3,327.8L362.2,329.8L363.8,331.2L367.3,330.5L371.2,329.1L376.5,326.2L377.4,326.5L379.3,328L383.4,334.5L386,340.3L391.3,342.2L394.1,344.4L398,347.9L399.8,351.3L402.4,361.7L402.8,368L401.9,371L401.4,371.7L398.9,381.9L399.4,387.2L399.4,390.6L397.5,391.9L396.2,394.1L397.7,400L347,400Z" }
];
export const MAP_VIEWBOX = { x: 0, y: 0, w: 560, h: 400 };
export { COUNTRY_ORDER };

/**
 * Gradi model podataka karte regije (pinovi, zbrojevi po državama, rute, neraspoređena/neodređena vozila).
 * @param {object} opts
 */
export function buildRegionMapModel({
  branches = [],
  vehicles = [],
  openTrips = [],
  statusByVehicle = new Map(),
  activeCountry = "",
} = {}) {
  const branchMap = new Map(branches.map((b) => [b.id, b]));
  const byCountryAll = new Map();
  const branchesByCountryAll = new Map();
  for (const b of branches) {
    const cc = normalizeCountry(b.country || b.drzava);
    branchesByCountryAll.set(cc, (branchesByCountryAll.get(cc) || 0) + 1);
  }
  for (const v of vehicles) {
    const b = v.branchId ? branchMap.get(v.branchId) : null;
    if (!b) continue;
    const cc = normalizeCountry(b.country || b.drzava);
    byCountryAll.set(cc, (byCountryAll.get(cc) || 0) + 1);
  }

  const availableCountries = COUNTRY_ORDER.filter(
    (cc) => (byCountryAll.get(cc) || 0) > 0 || (branchesByCountryAll.get(cc) || 0) > 0
  );

  const filterCc = activeCountry && COUNTRY_INFO[activeCountry] ? activeCountry : "";
  const byPoint = new Map();
  const byCountry = new Map();
  const unassigned = { count: 0, bad: 0, warn: 0, ok: 0 };
  const unresolved = { count: 0, bad: 0, warn: 0, ok: 0 };
  let visibleVehicleCount = 0;
  const visibleVehicleIds = new Set();

  for (const v of vehicles) {
    const b = v.branchId ? branchMap.get(v.branchId) : null;
    const st = statusByVehicle.get(v.id) || "ok";
    if (!b) {
      if (!filterCc) {
        unassigned.count++;
        if (st === "bad") unassigned.bad++;
        else if (st === "warn") unassigned.warn++;
        else unassigned.ok++;
        visibleVehicleCount++;
        if (v.id != null) visibleVehicleIds.add(v.id);
      }
      continue;
    }
    const cc = normalizeCountry(b.country || b.drzava);
    if (filterCc && cc !== filterCc) continue;
    visibleVehicleCount++;
    if (v.id != null) visibleVehicleIds.add(v.id);
    byCountry.set(cc, (byCountry.get(cc) || 0) + 1);
    const pt = branchCoords(b);
    if (!pt) {
      unresolved.count++;
      if (st === "bad") unresolved.bad++;
      else if (st === "warn") unresolved.warn++;
      else unresolved.ok++;
      continue;
    }
    const key = pt.x + "," + pt.y;
    let grp = byPoint.get(key);
    if (!grp) {
      grp = {
        key,
        branches: [b],
        branchIds: new Set([b.id]),
        branchStatsMap: new Map(),
        count: 0,
        bad: 0,
        warn: 0,
        ok: 0,
        pt,
        country: cc,
      };
      byPoint.set(key, grp);
    } else if (!grp.branchIds.has(b.id)) {
      grp.branchIds.add(b.id);
      grp.branches.push(b);
    }
    let bs = grp.branchStatsMap.get(b.id);
    if (!bs) {
      bs = { id: b.id, name: b.name || pt.label, city: b.city || "", country: cc, count: 0, ok: 0, warn: 0, bad: 0 };
      grp.branchStatsMap.set(b.id, bs);
    }
    bs.count++;
    grp.count++;
    if (st === "bad") { grp.bad++; bs.bad++; }
    else if (st === "warn") { grp.warn++; bs.warn++; }
    else { grp.ok++; bs.ok++; }
  }

  // Otvoreni putni nalozi → isprekidane linije ruta (filtrirano po vozilima u vidljivom skupu — M15-K3)
  const routes = [];
  for (const tr of openTrips || []) {
    if (filterCc && tr.vehicleId != null && !visibleVehicleIds.has(tr.vehicleId)) continue;
    const parts = String(tr.route || "").split(/→|->|–|-/).map((s) => s.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const a = coordsForText(parts[0]);
    const b = coordsForText(parts[parts.length - 1]);
    if (!a || !b) continue;
    if (Math.hypot(a.x - b.x, a.y - b.y) < 8) continue;
    const mx = Math.round(((a.x + b.x) / 2) * 10) / 10;
    const my = Math.round((((a.y + b.y) / 2) - 18) * 10) / 10;
    routes.push({ d: `M${a.x} ${a.y} Q${mx} ${my} ${b.x} ${b.y}` });
  }

  const pins = [...byPoint.values()]
    .sort((a, b) => b.count - a.count)
    .map((g, i) => {
      const ringColor = g.bad > 0 ? "#EF4444" : g.warn > 0 ? "#F59E0B" : "#0EA5E9";
      const r = Math.min(18, Math.max(12, 11 + Math.round(Math.sqrt(g.count) * 1.6)));
      const names = g.branches.map((b) => b.name || g.pt.label).join(", ");
      const statusParts = [];
      if (g.bad) statusParts.push(`${g.bad} kvar/pažnja`);
      if (g.warn) statusParts.push(`${g.warn} servis/rok`);
      statusParts.push(`${g.ok} u redu`);
      const title = `${names}: ${g.count} ${g.count === 1 ? "vozilo" : "vozila"} (${statusParts.join(", ")})`;
      const srText = `${g.pt.label || names}: ${g.count} ${g.count === 1 ? "vozilo" : "vozila"}${g.bad ? `, ${g.bad} kvar` : ""}${g.warn ? `, ${g.warn} servis` : ""}`;
      const branchStats = [...g.branchStatsMap.values()].sort((a, b) => b.count - a.count);
      return {
        ...g,
        ringColor,
        r,
        names,
        title,
        srText,
        showLbl: i < 8 || g.count >= 2,
        branchStats,
      };
    });

  return {
    pins,
    routes,
    byCountry,
    byCountryAll,
    availableCountries,
    unassigned,
    unresolved,
    visibleVehicleCount,
    totalVehicles: vehicles.length,
    totalBranches: branches.length,
  };
}

/**
 * Renderira unutarnje slojeve SVG karte (države, natpisi, rute, pinovi).
 * U expanded načinu:
 * - države nemaju klik-radnju (odabir države je u legendi)
 * - pinovi koriste lokalni data-pin-key, tabindex="0", role="button", nevidljivu dodirnu zonu >= 44px i 1/zoom skaliranje.
 */
export function renderRegionMapSvgInner(model, {
  expanded = false,
  activeCountry = "",
  multiCountry = false,
  selectedPinKey = "",
  zoom = 1,
  hitRadiusSvg = 26,
} = {}) {
  const { pins, routes, byCountry } = model;
  const invZoom = expanded ? (1 / Math.max(1, zoom)) : 1;

  const pathsSvg = PATHS.map((p) => {
    const m = p.cls.match(/^cn-([A-Z]{2})/);
    const cc = m ? m[1] : "";
    const isAct = activeCountry && cc === activeCountry;
    const hasVeh = cc && (byCountry.get(cc) || 0) > 0;
    const extra = isAct ? " is-active" : (hasVeh ? " has-v" : "");
    const actAttr = !expanded && cc && multiCountry ? ` data-act="pick-country" data-c="${cc}" style="cursor:pointer"` : "";
    return `<path class="${p.cls}${extra}" d="${p.d}"${actAttr}/>`;
  }).join("");

  const labelsSvg = COUNTRY_ORDER.map((cc) => {
    const info = COUNTRY_INFO[cc];
    return `<text class="rm-lab" x="${info.labelX}" y="${info.labelY}">${cc}</text>`;
  }).join("");

  const routesSvg = routes.map((rt) => `<path class="rm-rt" d="${rt.d}"/>`).join("");

  const pinsSvg = pins.map((g) => {
    if (expanded) {
      const isSel = selectedPinKey && g.key === selectedPinKey;
      const hitR = Math.max(hitRadiusSvg, g.r + 8);
      return `<g class="rm-pin-g rm-pin-exp${isSel ? " is-selected" : ""}" data-pin-key="${esc(g.key)}" data-px="${g.pt.x}" data-py="${g.pt.y}" data-count="${g.count}" tabindex="0" role="button" aria-label="${esc(g.srText)}" aria-pressed="${isSel ? "true" : "false"}"><title>${esc(g.title)}</title><g class="rm-pin-scale" transform="translate(${g.pt.x} ${g.pt.y}) scale(${invZoom})"><circle class="rm-hit" cx="0" cy="0" r="${hitR}" fill="transparent"/>${isSel ? `<circle class="rm-sel-halo" cx="0" cy="0" r="${g.r + 7}" fill="none"/>` : ""}<circle class="rm-ring" cx="0" cy="0" r="${g.r + 2.5}" fill="none" stroke="${g.ringColor}" stroke-width="3"/><circle class="rm-pin-bg" cx="0" cy="0" r="${g.r}"/><text class="rm-num" x="0" y="4" text-anchor="middle">${g.count}</text><text class="rm-city" x="0" y="${g.r + 14}" text-anchor="middle">${esc(g.pt.label)}</text></g></g>`;
    }
    const clickAttr = g.branches.length === 1
      ? ` data-act="pick-branch" data-b="${esc(g.branches[0].id)}" style="cursor:pointer"`
      : ` data-go="/poslovnice" style="cursor:pointer"`;
    return `<g class="rm-pin-g" data-count="${g.count}"${clickAttr}><title>${esc(g.title)}</title><circle class="rm-ring" cx="${g.pt.x}" cy="${g.pt.y}" r="${g.r + 2.5}" fill="none" stroke="${g.ringColor}" stroke-width="3"/><circle class="rm-pin-bg" cx="${g.pt.x}" cy="${g.pt.y}" r="${g.r}"/><text class="rm-num" x="${g.pt.x}" y="${g.pt.y + 4}" text-anchor="middle">${g.count}</text>${g.showLbl ? `<text class="rm-city" x="${g.pt.x}" y="${g.pt.y + g.r + 14}" text-anchor="middle">${esc(g.pt.label)}</text>` : ""}</g>`;
  }).join("");

  return `${pathsSvg}${labelsSvg}${routesSvg}${pinsSvg}`;
}

/**
 * Renderira lokalnu offline vektorsku kartu regije (SI, HR, BA, RS, ME).
 */
export function renderRegionMap({
  branches = [],
  vehicles = [],
  openTrips = [],
  statusByVehicle = new Map(),
  activeCountry = "",
  multiCountry = false,
  expanded = false,
  selectedPinKey = "",
  zoom = 1,
} = {}) {
  const model = buildRegionMapModel({
    branches,
    vehicles,
    openTrips,
    statusByVehicle,
    activeCountry: expanded ? activeCountry : "",
  });

  const innerSvg = renderRegionMapSvgInner(model, {
    expanded,
    activeCountry,
    multiCountry,
    selectedPinKey,
    zoom,
  });

  const legendCountries = model.availableCountries.length ? model.availableCountries : ["HR"];
  const countryLegendHtml = legendCountries.map((cc) => {
    const info = COUNTRY_INFO[cc];
    const n = model.byCountryAll.get(cc) || 0;
    const on = activeCountry === cc ? " on" : "";
    const act = expanded
      ? ` data-kmap-cc="${cc}"`
      : (multiCountry ? ` data-act="pick-country" data-c="${activeCountry === cc ? "" : cc}"` : "");
    return `<button type="button" class="rm-cc-btn${on}"${act}><span class="rm-cc ${cc}">${cc}</span>${esc(info.name)} · <b>${n}</b></button>`;
  }).join("");

  return `<div class="rm-wrap${expanded ? " rm-wrap-expanded" : ""}">
    <svg class="rm-svg${expanded ? " rm-svg-expanded" : ""}" viewBox="0 0 560 400" role="img" aria-label="Karta voznog parka regije">
      ${innerSvg}
    </svg>
    ${model.unresolved.count > 0 ? `<div class="rm-unassigned rm-unresolved" data-unresolved="${model.unresolved.count}"><span>Lokacija nije određena:</span> <b>${model.unresolved.count} ${model.unresolved.count === 1 ? "vozilo" : "vozila"}</b></div>` : ""}
    ${model.unassigned.count > 0 ? `<div class="rm-unassigned" data-unassigned="${model.unassigned.count}"><span>Neraspoređeno (bez poslovnice):</span> <b>${model.unassigned.count}</b></div>` : ""}
    <div class="rm-lg">${countryLegendHtml}</div>
    <div class="rm-lg2">
      <span><i style="background:#34d399"></i>u redu</span>
      <span><i style="background:#fbbf24"></i>servis / rok</span>
      <span><i style="background:#fb7185"></i>kvar</span>
      <span><i class="rm-dash"></i>otvoreni nalozi</span>
    </div>
  </div>`;
}
