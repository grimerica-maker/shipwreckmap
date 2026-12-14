export default function robots() {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/success", "/sign-in", "/sign-up"] }],
    sitemap: "https://www.shipwreckmap.ca/sitemap.xml",
  };
}
