// 전광판 데이터(행사 목록 · 화면 설정)
// GET : 누구나 읽기(사이니지 화면). 게시 종료가 지난 행사는 빼고 돌려줍니다.
// PUT : 로그인한 회원만 저장. 더 이상 쓰지 않는 이미지는 함께 정리합니다.
const { redis, K, currentUser, readBody, send, fail } = require("../_lib");

module.exports = async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const raw = await redis(["GET", K.data]);
      const d = raw ? JSON.parse(raw) : { events: [], settings: null, updatedAt: null };
      const now = Date.now();
      d.events = (d.events || []).filter((e) => !(e && e.endAt && new Date(e.endAt).getTime() < now));
      // 여러 화면이 30초마다 확인해도 저장소 사용량이 크게 늘지 않도록 Vercel CDN 에 10초 캐시합니다.
      // 로그인한 화면은 ?fresh= 를 붙여 항상 최신 값을 받습니다.
      const fresh = req.query && req.query.fresh;
      return send(res, 200, d, fresh ? "no-store" : "public, max-age=0, s-maxage=10, stale-while-revalidate=20");
    }

    if (req.method === "PUT") {
      const me = await currentUser(req);
      if (!me) return send(res, 401, { error: "로그인이 필요합니다." });
      const b = await readBody(req);
      if (!Array.isArray(b.events)) return send(res, 400, { error: "events 목록이 없습니다." });
      const text = JSON.stringify(b.events);
      if (text.indexOf("data:image") >= 0) return send(res, 400, { error: "이미지는 먼저 업로드해야 합니다. 새로고침 후 다시 저장하세요." });
      const settings = b.settings && typeof b.settings === "object" ? b.settings : {};
      delete settings.pwHash;
      const updatedAt = new Date().toISOString();
      await redis(["SET", K.data, JSON.stringify({ events: b.events, settings, updatedAt, updatedBy: me.name })]);

      // 어떤 행사에서도 쓰지 않는 이미지는 삭제(무료 저장 용량 보호)
      try {
        const ids = (await redis(["SMEMBERS", K.imgs])) || [];
        const unused = ids.filter((id) => text.indexOf(id) < 0);
        if (unused.length) {
          await redis(["DEL"].concat(unused.map(K.img)));
          await redis(["SREM", K.imgs].concat(unused));
        }
      } catch (e) {}
      return send(res, 200, { ok: true, updatedAt });
    }

    res.setHeader("Allow", "GET, PUT");
    return send(res, 405, { error: "GET 또는 PUT 만 됩니다." });
  } catch (e) {
    return fail(res, e);
  }
};
