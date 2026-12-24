// ============================================================
// 인스타그램 카드뉴스 자동 생성 — card news v2
// ============================================================
// /api/instagram-card/{slug}/{index} → 1080×1350 PNG (4:5 portrait).
// index 1..7 = cover / metric / checklist / point / point / 저장 요약 / outro.
//
// 사용처:
//   /admin/instagram 페이지의 미리보기 + 다운로드.
//   /api/cron/instagram-publish 가 carousel 자동 발행에 사용.
// ============================================================

import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sanitizeInstagramPolicyCopy } from "@/lib/instagram/policy-copy";
import { renderCardnewsPng } from "@/lib/instagram/cardnews-render";
import { CARDNEWS_RENDER_VERSION, isCardnewsCardIndex } from "@/lib/instagram/cardnews-version";
import { loadRecentPublishedPhotoFiles } from "@/lib/instagram/recent-photo-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeDecodeSlug(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string; index: string }> },
) {
  const { slug: rawSlug, index } = await params;
  const slug = safeDecodeSlug(rawSlug);
  const cardIndex = parseInt(index, 10);

  if (!slug || !isCardnewsCardIndex(cardIndex)) {
    return NextResponse.json(
      { error: "invalid slug or index (1-7)" },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const { data: post } = await supabase
    .from("blog_posts")
    .select("title, content, meta_description, category, tags, instagram_published_at")
    .eq("slug", slug)
    .maybeSingle();

  if (!post) {
    return NextResponse.json({ error: "post not found" }, { status: 404 });
  }

  let recentPhotoFiles: string[] = [];
  try {
    recentPhotoFiles = await loadRecentPublishedPhotoFiles(createAdminClient(), {
      excludeSlug: slug,
      beforePublishedAt: post.instagram_published_at,
    });
  } catch {
    recentPhotoFiles = [];
  }

  const displayPost = sanitizeInstagramPolicyCopy(post);
  const png = await renderCardnewsPng(
    {
      slug,
      title: displayPost.title,
      content: post.content ?? null,
      meta_description: displayPost.meta_description,
      category: displayPost.category,
      tags: post.tags,
      recentPhotoFiles,
    },
    cardIndex,
  );

  return new NextResponse(new Uint8Array(png), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      "X-Keepioo-Cardnews-Version": CARDNEWS_RENDER_VERSION,
    },
  });
}
