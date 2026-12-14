export default function sitemap() {
  const base = "https://www.shipwreckmap.ca";
  const now = new Date();
  return [
    { url: `${base}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/map`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${base}/pro`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
  ];
}
