// 공용 도구: Upstash Redis(REST) 연결, 비밀번호 해시, 로그인 토큰
// 파일 이름이 _ 로 시작하므로 Vercel 이 주소(API)로 공개하지 않습니다.
const crypto = require("crypto");

// Vercel 에서 Upstash 를 연결할 때 정한 접두어(KV, STORAGE 등)와 상관없이 찾습니다.
function storeConfig() {
  const env = process.env;
  let url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  let token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    const k = Object.keys(env).find((n) => /_REST_API_URL$/.test(n) && env[n.replace(/_URL$/, "_TOKEN")]);
    if (k) { url = env[k]; token = env[k.replace(/_URL$/, "_TOKEN")]; }
  }
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

async function redis(cmd) {
  const c = storeConfig();
  if (!c) { const e = new Error("NO_STORE"); e.code = "NO_STORE"; throw e; }
  const r = await fetch(c.url, {
    method: "POST",
    headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || "redis http " + r.status);
  return j.result;
}

const K = {
  data: "banner:data",
  users: "banner:users",
  secret: "banner:secret",
  code: "banner:signupcode",
  imgs: "banner:imgs",
  img: (id) => "banner:img:" + id,
  fail: (id) => "banner:fail:" + id,
};

let _secret = null;
async function getSecret() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  if (_secret) return _secret;
  await redis(["SET", K.secret, crypto.randomBytes(32).toString("hex"), "NX"]);
  _secret = await redis(["GET", K.secret]);
  return _secret;
}

function hashPw(pw, salt) {
  salt = salt || crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(pw), salt, 32).toString("hex");
  return { salt, hash };
}
function checkPw(pw, salt, hash) {
  const h = crypto.scryptSync(String(pw), salt, 32);
  const b = Buffer.from(hash, "hex");
  return b.length === h.length && crypto.timingSafeEqual(b, h);
}

const b64u = (s) => Buffer.from(s).toString("base64url");
async function signToken(user) {
  const payload = b64u(JSON.stringify({ u: user.id, exp: Date.now() + 30 * 24 * 3600 * 1000 }));
  const sig = crypto.createHmac("sha256", await getSecret()).update(payload).digest("base64url");
  return payload + "." + sig;
}

// Authorization: Bearer <토큰> 을 확인하고 현재 회원 정보를 돌려줍니다(없으면 null).
async function currentUser(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
  if (!m) return null;
  const parts = m[1].split(".");
  const payload = parts[0], sig = parts[1];
  if (!payload || !sig) return null;
  const good = crypto.createHmac("sha256", await getSecret()).update(payload).digest("base64url");
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  let p;
  try { p = JSON.parse(Buffer.from(payload, "base64url").toString()); } catch (e) { return null; }
  if (!p || !p.u || !p.exp || p.exp < Date.now()) return null;
  const raw = await redis(["HGET", K.users, p.u]);
  if (!raw) return null;
  const u = JSON.parse(raw);
  return { id: u.id, name: u.name, role: u.role };
}

async function readBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  if (Buffer.isBuffer(req.body)) { try { return JSON.parse(req.body.toString("utf8")); } catch (e) { return {}; } }
  const chunks = [];
  await new Promise((res, rej) => { req.on("data", (c) => chunks.push(c)); req.on("end", res); req.on("error", rej); });
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch (e) { return {}; }
}

function send(res, status, obj, cache) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", cache || "no-store");
  res.end(JSON.stringify(obj));
}

function fail(res, e) {
  if (e && e.code === "NO_STORE") {
    return send(res, 503, { code: "NO_STORE", error: "저장소(Upstash Redis)가 아직 연결되지 않았습니다. 설치 안내 3단계를 확인하세요." });
  }
  console.error(e);
  return send(res, 500, { error: "서버 오류: " + (e && e.message ? e.message : e) });
}

module.exports = { redis, K, storeConfig, hashPw, checkPw, signToken, currentUser, readBody, send, fail, crypto };
