import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const EXCLUDED_TITLES = new Set([
  "Algebra 1",
  "Elementary Algebra 2e",
  "Intermediate Algebra 2e",
  "Prealgebra 2e",
  "Preparing for College Success",
  "College Success",
  "College Success Concise",
  "American Government 4e",
  "U.S. History",
  "Business Law I Essentials 2e",
  "Introduction to Intellectual Property",
  "Physics",
  "Statistics",
]);

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const booksRes = await fetch("https://openstax.org/apps/cms/api/books/");
    if (!booksRes.ok) {
      throw new Error(`OpenStax API error: ${booksRes.status}`);
    }

    const booksPayload = await booksRes.json();
    const rawBooks = Array.isArray(booksPayload?.books) ? booksPayload.books : [];

    const collegeBooks = rawBooks.filter((b: Record<string, unknown>) => {
      const title = String(b.title || "");
      const pdfUrl = String(b.pdf_url || b.high_resolution_pdf_url || "");
      const categories = Array.isArray(b.subject_categories) ? b.subject_categories : [];
      const isSecondary = categories.some((c) => String(c).toLowerCase().includes("secondary"));

      return (
        b.book_state === "live" &&
        !b.is_hs &&
        !b.is_ap &&
        !isSecondary &&
        Boolean(pdfUrl) &&
        !EXCLUDED_TITLES.has(title)
      );
    });

    return new Response(
      JSON.stringify({
        success: true,
        count: collegeBooks.length,
        books: collegeBooks.map((b: Record<string, unknown>) => ({
          id: b.id,
          slug: b.slug,
          title: b.title,
          subjects: b.subjects || [],
          subject_categories: b.subject_categories || [],
          pdf_url: b.pdf_url || b.high_resolution_pdf_url,
          webview_rex_link: b.webview_rex_link || null,
          cover_url: b.cover_url || null,
        })),
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("openstax-catalog error:", error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : "Failed to fetch OpenStax catalog",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
