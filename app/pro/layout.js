// Page title and description for search results and shared links. The page
// itself is a client component, which cannot export metadata.
export const metadata = {
  title: 'ShipwreckMap Pro — full wreck details, exports and live ships',
  description: 'Unlock full details for every wreck, CSV export, live ship tracking and trade-route overlays. $12.99 a year or $29.99 once.',
  alternates: { canonical: '/pro' },
  openGraph: { title: 'ShipwreckMap Pro — full wreck details, exports and live ships', description: 'Unlock full details for every wreck, CSV export, live ship tracking and trade-route overlays. $12.99 a year or $29.99 once.', url: '/pro' },
};

export default function Layout({ children }) {
  return children;
}
