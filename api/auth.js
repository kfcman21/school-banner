// 회원가입 · 로그인 · 회원 관리
// POST /api/auth  { action: "status" | "signup" | "login" | "me" | "passwd" | "members" | "delete" | "role" | "setcode", ... }
const { redis, K, storeConfig, hashPw, checkPw, signToken, currentUser, readBody, send, fail } = require("./_lib");

const ID_RE = /^[a-z0-9_.-]{3,20}$/;

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "POST 로 요청하세요" });
  try {
    const b = await readBody(req);
    const action = b.action;

    if (action === "status") {
      if (!storeConfig()) return send(res, 200, { store: false, hasUsers: false });
      const n = await redis(["HLEN", K.users]);
      const code = await redis(["EXISTS", K.code]);
      return send(res, 200, {
        store: true,
        hasUsers: n > 0,
        firstNeedsCode: n === 0 && !!process.env.SIGNUP_CODE,
        signupOpen: n === 0 || code === 1 || !!process.env.SIGNUP_CODE,
      });
    }

    if (action === "signup") {
      const id = String(b.id || "").trim().toLowerCase();
      const name = String(b.name || "").trim().slice(0, 20);
      const pw = String(b.pw || "");
      const code = String(b.code || "").trim();
      if (!ID_RE.test(id)) return send(res, 400, { error: "아이디는 영문 소문자·숫자·_.- 로 3~20자입니다." });
      if (pw.length < 6) return send(res, 400, { error: "비밀번호는 6자 이상이어야 합니다." });
      if (!name) return send(res, 400, { error: "이름을 입력하세요." });

      const count = await redis(["HLEN", K.users]);
      let role = "editor";
      if (count === 0) {
        // 첫 가입자는 관리자. SIGNUP_CODE 환경변수가 있으면 첫 가입에도 그 코드가 필요합니다.
        if (process.env.SIGNUP_CODE && code !== process.env.SIGNUP_CODE) return send(res, 403, { error: "가입 코드가 올바르지 않습니다." });
        role = "admin";
      } else {
        const saved = await redis(["GET", K.code]);
        if (!saved && !process.env.SIGNUP_CODE) return send(res, 403, { error: "관리자가 아직 가입 코드를 정하지 않았습니다. 관리자에게 문의하세요." });
        let ok = false;
        if (saved) { const s = JSON.parse(saved); ok = checkPw(code, s.salt, s.hash); }
        if (!ok && process.env.SIGNUP_CODE) ok = code === process.env.SIGNUP_CODE;
        if (!ok) return send(res, 403, { error: "가입 코드가 올바르지 않습니다." });
      }
      const hp = hashPw(pw);
      const user = { id, name, role, salt: hp.salt, hash: hp.hash, createdAt: new Date().toISOString() };
      const added = await redis(["HSETNX", K.users, id, JSON.stringify(user)]);
      if (!added) return send(res, 409, { error: "이미 사용 중인 아이디입니다." });
      return send(res, 200, { token: await signToken(user), user: { id, name, role } });
    }

    if (action === "login") {
      const id = String(b.id || "").trim().toLowerCase();
      const pw = String(b.pw || "");
      if (!id) return send(res, 400, { error: "아이디를 입력하세요." });
      const fails = Number(await redis(["GET", K.fail(id)])) || 0;
      if (fails >= 10) return send(res, 429, { error: "로그인 실패가 많아 10분 동안 잠겼습니다." });
      const raw = await redis(["HGET", K.users, id]);
      const u = raw ? JSON.parse(raw) : null;
      if (!u || !checkPw(pw, u.salt, u.hash)) {
        await redis(["INCR", K.fail(id)]);
        await redis(["EXPIRE", K.fail(id), 600]);
        return send(res, 401, { error: "아이디 또는 비밀번호가 올바르지 않습니다." });
      }
      await redis(["DEL", K.fail(id)]);
      return send(res, 200, { token: await signToken(u), user: { id: u.id, name: u.name, role: u.role } });
    }

    const me = await currentUser(req);
    if (!me) return send(res, 401, { error: "다시 로그인하세요." });

    if (action === "me") return send(res, 200, { user: me });

    if (action === "passwd") {
      const u = JSON.parse(await redis(["HGET", K.users, me.id]));
      if (!checkPw(String(b.old || ""), u.salt, u.hash)) return send(res, 403, { error: "현재 비밀번호가 올바르지 않습니다." });
      if (String(b.pw || "").length < 6) return send(res, 400, { error: "새 비밀번호는 6자 이상이어야 합니다." });
      Object.assign(u, hashPw(String(b.pw)));
      await redis(["HSET", K.users, me.id, JSON.stringify(u)]);
      return send(res, 200, { ok: true });
    }

    if (me.role !== "admin") return send(res, 403, { error: "관리자만 할 수 있습니다." });

    if (action === "members") {
      const flat = (await redis(["HGETALL", K.users])) || [];
      const list = [];
      for (let i = 1; i < flat.length; i += 2) {
        const u = JSON.parse(flat[i]);
        list.push({ id: u.id, name: u.name, role: u.role, createdAt: u.createdAt });
      }
      list.sort((a, c) => (a.role === "admin" ? 0 : 1) - (c.role === "admin" ? 0 : 1) || String(a.createdAt).localeCompare(String(c.createdAt)));
      const hasCode = (await redis(["EXISTS", K.code])) === 1;
      return send(res, 200, { members: list, hasCode });
    }

    if (action === "delete") {
      const id = String(b.id || "").toLowerCase();
      if (id === me.id) return send(res, 400, { error: "내 계정은 삭제할 수 없습니다." });
      await redis(["HDEL", K.users, id]);
      return send(res, 200, { ok: true });
    }

    if (action === "role") {
      const id = String(b.id || "").toLowerCase();
      if (id === me.id) return send(res, 400, { error: "내 권한은 바꿀 수 없습니다." });
      const raw = await redis(["HGET", K.users, id]);
      if (!raw) return send(res, 404, { error: "회원을 찾을 수 없습니다." });
      const u = JSON.parse(raw);
      u.role = b.role === "admin" ? "admin" : "editor";
      await redis(["HSET", K.users, id, JSON.stringify(u)]);
      return send(res, 200, { ok: true });
    }

    if (action === "setcode") {
      const code = String(b.code || "").trim();
      if (!code) { await redis(["DEL", K.code]); return send(res, 200, { ok: true, hasCode: false }); }
      if (code.length < 4) return send(res, 400, { error: "가입 코드는 4자 이상으로 정하세요." });
      await redis(["SET", K.code, JSON.stringify(hashPw(code))]);
      return send(res, 200, { ok: true, hasCode: true });
    }

    return send(res, 400, { error: "알 수 없는 요청입니다." });
  } catch (e) {
    return fail(res, e);
  }
};
