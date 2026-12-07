// 행사 배경 이미지
// POST (로그인 필요) { data: "data:image/jpeg;base64,..." } → { url }
// GET  ?id=...  → 이미지 파일 (내용이 바뀌지 않으므로 오래 캐시)
const { redis, K, crypto, currentUser, readBody, send, fail } = require("../_lib");

module.exports = async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const id = String((req.query && req.query.id) || "");
      if (!/^[a-f0-9]{24}$/.test(id)) return send(res, 400, { error: "잘못된 이미지 번호" });
      const raw = await redis(["GET", K.img(id)]);
      const m = raw && /^data:(image\/[a-z+]+);base64,(.+)$/.exec(raw);
      if (!m) return send(res, 404, { error: "이미지가 없습니다" });
      res.statusCode = 200;
      res.setHeader("Content-Type", m[1]);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return res.end(Buffer.from(m[2], "base64"));
    }

    if (req.method === "POST") {
      const me = await currentUser(req);
      if (!me) return send(res, 401, { error: "로그인이 필요합니다." });
      const b = await readBody(req);
      const data = String(b.data || "");
      if (!/^data:image\/(jpeg|png|webp|gif);base64,/.test(data)) return send(res, 400, { error: "이미지 형식이 아닙니다." });
      if (data.length > 3.5 * 1024 * 1024) return send(res, 413, { error: "이미지가 너무 큽니다." });
      const id = crypto.createHash("sha256").update(data).digest("hex").slice(0, 24);
      await redis(["SET", K.img(id), data, "NX"]);
      await redis(["SADD", K.imgs, id]);
      return send(res, 200, { id, url: "/api/banner/image?id=" + id });
    }

    return send(res, 405, { error: "GET 또는 POST 만 됩니다." });
  } catch (e) {
    return fail(res, e);
  }
};
