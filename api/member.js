const { neon } = require("@neondatabase/serverless");

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  return {};
}

let jwks;
async function authenticate(req) {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+([A-Za-z0-9._~-]+)$/i);
  if (!match) return null;
  const { createRemoteJWKSet, jwtVerify } = await import("jose");
  if (!jwks) jwks = createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL));
  const authOrigin = new URL(process.env.NEON_AUTH_BASE_URL).origin;
  const { payload } = await jwtVerify(match[1], jwks, {
    algorithms: ["EdDSA"],
    issuer: authOrigin,
    audience: authOrigin
  });
  if (typeof payload.sub !== "string" || !/^[0-9a-f-]{36}$/i.test(payload.sub)) return null;
  return payload.sub;
}

module.exports = async function handler(req, res) {
  res.setHeader("Vary", "Authorization");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "Method not allowed." });
  }
  if (!process.env.DATABASE_URL || !process.env.NEON_AUTH_JWKS_URL) {
    return send(res, 503, { error: "Member services are not configured yet." });
  }

  try {
    const userId = await authenticate(req);
    if (!userId) return send(res, 401, { error: "Please sign in to continue." });
    const sql = neon(process.env.DATABASE_URL);

    if (req.method === "GET") {
      const [profiles, bookmarks, posts] = await Promise.all([
        sql`SELECT display_name, bio, created_at FROM public.member_profiles WHERE user_id = ${userId} LIMIT 1`,
        sql`SELECT id, item_key, title, href, created_at FROM public.member_bookmarks WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 200`,
        sql`SELECT p.id, p.body, p.created_at, COALESCE(NULLIF(m.display_name, ''), 'ITZKEYDE member') AS display_name
             FROM public.community_posts p
             LEFT JOIN public.member_profiles m ON m.user_id = p.user_id
             WHERE p.status = 'published'
             ORDER BY p.created_at DESC LIMIT 50`
      ]);
      return send(res, 200, { profile: profiles[0] || null, bookmarks, community: posts });
    }

    const body = readBody(req);
    if (!body || typeof body.action !== "string") return send(res, 400, { error: "Choose a valid member action." });

    if (body.action === "profile") {
      const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
      const bio = typeof body.bio === "string" ? body.bio.trim() : "";
      if (displayName.length > 60 || bio.length > 240) return send(res, 400, { error: "Profile text is too long." });
      const rows = await sql`INSERT INTO public.member_profiles (user_id, display_name, bio)
        VALUES (${userId}, ${displayName || null}, ${bio || null})
        ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, bio = EXCLUDED.bio, updated_at = now()
        RETURNING display_name, bio, created_at`;
      return send(res, 200, { profile: rows[0] });
    }

    if (body.action === "bookmark") {
      const itemKey = typeof body.itemKey === "string" ? body.itemKey.trim() : "";
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const href = typeof body.href === "string" ? body.href.trim() : "";
      if (!/^[a-zA-Z0-9:_-]{1,120}$/.test(itemKey) || !title || title.length > 160 || !/^\/(?!\/)[a-zA-Z0-9/_?#=&%.-]{0,300}$/.test(href)) {
        return send(res, 400, { error: "Bookmark details are invalid." });
      }
      const rows = await sql`INSERT INTO public.member_bookmarks (user_id, item_key, title, href)
        VALUES (${userId}, ${itemKey}, ${title}, ${href})
        ON CONFLICT (user_id, item_key) DO UPDATE SET title = EXCLUDED.title, href = EXCLUDED.href
        RETURNING id, item_key, title, href, created_at`;
      return send(res, 200, { bookmark: rows[0] });
    }

    if (body.action === "removeBookmark") {
      const itemKey = typeof body.itemKey === "string" ? body.itemKey.trim() : "";
      if (!/^[a-zA-Z0-9:_-]{1,120}$/.test(itemKey)) return send(res, 400, { error: "Bookmark key is invalid." });
      await sql`DELETE FROM public.member_bookmarks WHERE user_id = ${userId} AND item_key = ${itemKey}`;
      return send(res, 200, { ok: true });
    }

    if (body.action === "post") {
      const post = typeof body.body === "string" ? body.body.trim() : "";
      if (post.length < 1 || post.length > 1000) return send(res, 400, { error: "Community posts must be 1–1,000 characters." });
      const recent = await sql`SELECT count(*)::int AS count FROM public.community_posts WHERE user_id = ${userId} AND created_at > now() - interval '1 hour'`;
      if ((recent[0]?.count || 0) >= 5) return send(res, 429, { error: "You have reached the posting limit. Please try again later." });
      const rows = await sql`INSERT INTO public.community_posts (user_id, body, status) VALUES (${userId}, ${post}, 'pending') RETURNING id, body, status, created_at`;
      return send(res, 201, { post: rows[0], message: "Your post has been submitted for review." });
    }

    if (body.action === "report") {
      const postId = typeof body.postId === "string" ? body.postId : "";
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (!/^[0-9a-f-]{36}$/i.test(postId) || reason.length < 3 || reason.length > 240) {
        return send(res, 400, { error: "Report details are invalid." });
      }
      const rows = await sql`INSERT INTO public.community_reports (post_id, reporter_user_id, reason)
        VALUES (${postId}, ${userId}, ${reason})
        ON CONFLICT (post_id, reporter_user_id) DO NOTHING RETURNING id`;
      return send(res, 200, { reported: rows.length > 0 });
    }

    return send(res, 400, { error: "Unknown member action." });
  } catch (error) {
    if (error && (error.code === "ERR_JWT_EXPIRED" || error.code === "ERR_JWS_INVALID" || error.code === "ERR_JWT_CLAIM_VALIDATION_FAILED")) {
      return send(res, 401, { error: "Your session has expired. Please sign in again." });
    }
    console.error("ITZKEYDE member API error:", error && error.message);
    return send(res, 500, { error: "Member services could not complete that request." });
  }
};
