import { test } from "node:test";
import assert from "node:assert/strict";
import { GUIDES, renderSitePages, robotsTxt, siteUrlFromEnv, sitemapXml } from "../shared/sitePages";

const opts = { siteUrl: "https://captions.example", headTags: '<meta name="x">', contactEmail: "", ownerName: "Asif Khan" };

test("every content page renders with a title, description, head tags and footer links", () => {
  const pages = renderSitePages(opts);
  for (const slug of ["guides", "about", "privacy", "contact", ...GUIDES.map((g) => g.slug)]) {
    const html = pages[slug];
    assert.ok(html, `missing ${slug}`);
    assert.match(html, /<title>[^<]{10,}<\/title>/);
    assert.match(html, /<meta name="description" content="[^"]{30,}">/);
    assert.ok(html.includes('<meta name="x">'), "head tags");
    assert.ok(html.includes(`<link rel="canonical" href="https://captions.example/${slug}">`));
    for (const link of ["/privacy", "/contact", "/about", "/app"]) assert.ok(html.includes(`href="${link}"`), `${slug} -> ${link}`);
  }
});

test("the privacy page carries Google's required advertising disclosures", () => {
  const html = renderSitePages(opts).privacy;
  assert.match(html, /use cookies to serve ads based on your prior visits/);
  assert.ok(html.includes("https://www.google.com/settings/ads"));
});

test("the contact page shows an email only when one is set, and escapes it", () => {
  assert.ok(!renderSitePages(opts).contact.includes("mailto:"));
  const html = renderSitePages({ ...opts, contactEmail: 'a"b@x.com' }).contact;
  assert.ok(html.includes("mailto:a&quot;b@x.com"));
});

test("guides are substantial, unique and listed on the index", () => {
  const index = renderSitePages(opts).guides;
  const titles = new Set<string>();
  for (const g of GUIDES) {
    const words = g.body.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
    assert.ok(words >= 180, `${g.slug} has only ${words} words`);
    assert.ok(!titles.has(g.title));
    titles.add(g.title);
    assert.ok(index.includes(`href="/${g.slug}"`));
  }
});

test("site URL, sitemap and robots", () => {
  assert.equal(siteUrlFromEnv({}), "");
  assert.equal(siteUrlFromEnv({ VERCEL_PROJECT_PRODUCTION_URL: "cap.vercel.app" }), "https://cap.vercel.app");
  assert.equal(siteUrlFromEnv({ SITE_URL: "https://my.site/", VERCEL_PROJECT_PRODUCTION_URL: "x" }), "https://my.site");
  assert.equal(siteUrlFromEnv({ SITE_URL: "javascript:alert(1)" }), "");
  const xml = sitemapXml("https://s.io", ["about"]);
  assert.ok(xml.includes("<loc>https://s.io/</loc>") && xml.includes("<loc>https://s.io/about</loc>"));
  assert.ok(robotsTxt("https://s.io").includes("Sitemap: https://s.io/sitemap.xml"));
  assert.ok(!robotsTxt("").includes("Sitemap"));
});
