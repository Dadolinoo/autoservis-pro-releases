/* Spajanje na oblak (DH-Logix Supabase). Javni (publishable) ključ smije biti u klijentu: pristup podacima štiti RLS. */
export const SUPABASE_URL = "https://egopubnqdzfkmvjihntl.supabase.co";
export const SUPABASE_KEY = "sb_publishable_-qgYCC4N1HdzfDoAcMriyw_-fgNgi86";
export const FN_USERS = SUPABASE_URL + "/functions/v1/flota-users";
export const FN_REGISTRY = SUPABASE_URL + "/functions/v1/licence-registry";
export const LOGIN_DOMAIN = "flota.dh-logix.invalid";
export const RECEIPT_BUCKET = "flota-racuni";
export const APP_VERSION = "0.3.0 test";
/* Oznaka paketa za javni demo (FLT-012). U izvornom (pravom) buildu je null; tools/make-demo.mjs je u demo paketu postavlja na "ogledni" i briše URL i ključ. */
export const DEMO_PAKET = null;
