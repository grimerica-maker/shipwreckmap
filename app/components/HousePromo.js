'use client';

// House promos only (no third-party ads): the What If Earth YouTube channel,
// which films these simulations, and the Adultbrain audiobook behind the
// cataclysm material. Same picks as DisasterMap.
const BOOK = { title: 'Adam and Eve and the Great Reset', author: 'Jonathan Pike' };
const CHANNEL_URL = 'https://www.youtube.com/@WhatIfEarthSimulations';

export default function HousePromo({ accent = '#ef4444' }) {
  const q = encodeURIComponent(`${BOOK.title} ${BOOK.author}`);
  const card = { padding: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 6 };
  const label = { fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: accent, marginBottom: 4 };
  const pill = (bg, fg) => ({ flex: 1, textAlign: 'center', padding: '8px 6px', borderRadius: 6, background: bg, color: fg, fontWeight: 700, fontSize: 12, textDecoration: 'none' });
  return (
    <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
      <a href={CHANNEL_URL} target="_blank" rel="noopener noreferrer" style={{ ...card, display: 'block', textDecoration: 'none' }}>
        <div style={label}>Watch</div>
        <div style={{ color: '#e7e0d6', fontWeight: 700, fontSize: 13, lineHeight: 1.3 }}>What If Earth</div>
        <div style={{ color: '#a8a29e', fontSize: 11, lineHeight: 1.45, marginTop: 2 }}>These simulations as short films on YouTube: what would really happen, city by city. ▶</div>
      </a>
      <div style={card}>
        <div style={label}>Listen · Adultbrain audiobook</div>
        <div style={{ color: '#e7e0d6', fontWeight: 700, fontSize: 13, lineHeight: 1.3 }}>{BOOK.title}</div>
        <div style={{ color: '#78716c', fontSize: 11, marginBottom: 8 }}>{BOOK.author} · cyclical cataclysms and the pole-shift story</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <a href={`https://open.spotify.com/search/${q}/audiobooks`} target="_blank" rel="noopener noreferrer" style={pill('#1db954', '#04130a')}>Spotify</a>
          <a href={`https://www.audible.com/search?keywords=${q}`} target="_blank" rel="noopener noreferrer" style={pill('#f59e0b', '#1a1100')}>Audible</a>
        </div>
      </div>
    </div>
  );
}
