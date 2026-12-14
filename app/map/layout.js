// Page title and description for search results and shared links. The page
// itself is a client component, which cannot export metadata.
export const metadata = {
  title: 'Interactive Shipwreck Map — 87,000 wrecks worldwide | ShipwreckMap',
  description: 'Explore 87,000 shipwrecks and aircraft losses on one interactive map. Search by name, filter by era and cause, see depths, and track live shipping over the wrecks below.',
  alternates: { canonical: '/map' },
  openGraph: { title: 'Interactive Shipwreck Map — 87,000 wrecks worldwide | ShipwreckMap', description: 'Explore 87,000 shipwrecks and aircraft losses on one interactive map. Search by name, filter by era and cause, see depths, and track live shipping over the wrecks below.', url: '/map' },
};

export default function Layout({ children }) {
  return children;
}
