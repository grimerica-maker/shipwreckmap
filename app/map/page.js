"use client";
import { useEffect, useRef, useState, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import PaywallModal from "../components/PaywallModal";
import { useBundleCheck } from "../../lib/useBundleCheck";
import { loadAllWrecks } from "../../lib/loadWrecks";
import { FAMOUS_WRECKS } from "../../lib/famousWrecks";

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
const API_BASE = "/api/engine";
const DIRECT_API = process.env.NEXT_PUBLIC_DIRECT_API || "http://137.184.86.1:8004";
const SHIP_POLL_INTERVAL = 60000; // 60s

// Wreck cause → color
const CAUSE_COLORS = {
  torpedo: "#e74c3c",
  storm: "#3498db",
  collision: "#f39c12",
  fire: "#e67e22",
  grounding: "#8b4513",
  scuttled: "#7f8c8d",
  mine: "#c0392b",
  unknown: "#95a5a6",
};

const SHIP_TYPE_COLORS = {
  cargo: "#4a90d9",
  tanker: "#e74c3c",
  passenger: "#2ecc71",
  fishing: "#f39c12",
  tug: "#9b59b6",
  pleasure: "#1abc9c",
  military: "#34495e",
  other: "#95a5a6",
};

function getCauseColor(cause) {
  if (!cause) return CAUSE_COLORS.unknown;
  const c = cause.toLowerCase();
  for (const [key, color] of Object.entries(CAUSE_COLORS)) {
    if (c.includes(key)) return color;
  }
  return CAUSE_COLORS.unknown;
}

export default function MapPageWrapper() {
  return (
    <Suspense fallback={<div style={{ background: "#0a0e17", width: "100vw", height: "100vh" }} />}>
      <MapPage />
    </Suspense>
  );
}

function MapPage() {
  const mapContainer = useRef(null);
  const map = useRef(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [stats, setStats] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [showSearch, setShowSearch] = useState(false);
  const [paywallFeature, setPaywallFeature] = useState(null);

  // Auth
  const { user, isSignedIn } = useUser();
  const proTier = user?.publicMetadata?.shipmap_tier;
  const isIndividualPro = proTier === "pro" || proTier === "lifetime";

  // Purchases (ShipwreckMap's own and the SimulationMaps bundle) are looked up after
  // sign-in by useBundleCheck, through /api/sync-pro.
  // SimulationMaps bundle check — grants Pro if user's email has an active bundle
  const { active: isBundle } = useBundleCheck(user?.primaryEmailAddress?.emailAddress);
  const isPro = isIndividualPro || isBundle;

  // URL params for fly-to from landing page
  const searchParams = useSearchParams();
  const flyToHandledRef = useRef(false);

  // Layer visibility
  const [showShipWrecks, setShowShipWrecks] = useState(true);
  const [showAviationWrecks, setShowAviationWrecks] = useState(true);
  const [showLiveShips, setShowLiveShips] = useState(true);
  const [showTradeRoutes, setShowTradeRoutes] = useState(false);
  const [showDangerZones, setShowDangerZones] = useState(false);
  const [showBathymetry, setShowBathymetry] = useState(false);
  const [showWWII, setShowWWII] = useState(false);

  // Mobile detection
  const [isMobile, setIsMobile] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 640);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  // Ship type filters
  const [shipTypeFilters, setShipTypeFilters] = useState({
    cargo: true, tanker: true, passenger: true, fishing: true,
    tug: true, pleasure: true, military: true, other: true,
  });

  const shipPollRef = useRef(null);

  // Trail button callback (from popup HTML)
  useEffect(() => {
    window.__shipwreckTrail = (mmsi) => {
      if (isPro) {
        // Fetch and render trail
        fetch(`${API_BASE}/ships/trail/${mmsi}`)
          .then(r => r.json())
          .then(data => {
            if (data.trail && data.trail.length > 1) {
              const coords = data.trail.map(t => [t.lng, t.lat]);
              const trailGeoJSON = {
                type: "Feature",
                geometry: { type: "LineString", coordinates: coords },
              };
              if (map.current.getSource("ship-trail")) {
                map.current.getSource("ship-trail").setData(trailGeoJSON);
              } else {
                map.current.addSource("ship-trail", { type: "geojson", data: trailGeoJSON });
                map.current.addLayer({
                  id: "ship-trail-line",
                  type: "line",
                  source: "ship-trail",
                  paint: {
                    "line-color": "#4a90d9",
                    "line-width": 3,
                    "line-opacity": 0.8,
                    "line-dasharray": [2, 1],
                  },
                });
              }
            }
          })
          .catch(console.error);
      } else {
        setPaywallFeature("trail");
      }
    };
    return () => { delete window.__shipwreckTrail; };
  }, [isPro]);

  // Wikipedia in-site loader
  useEffect(() => {
    window.__loadWiki = async (title, btn) => {
      btn.textContent = "Loading...";
      btn.disabled = true;
      try {
        const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
        const data = await res.json();
        const summary = data.extract || "No summary available.";
        const thumb = data.thumbnail?.source;
        const fullUrl = data.content_urls?.desktop?.page;

        const container = btn.parentElement;
        let html = `<div style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.1);">`;
        if (thumb) {
          html += `<img src="${thumb}" style="width:100%;border-radius:4px;margin-bottom:8px;opacity:0.9;" />`;
        }
        html += `<div style="font-size:12px;line-height:1.5;color:#bbb;max-height:150px;overflow-y:auto;">${summary}</div>`;
        if (fullUrl) {
          html += `<div style="margin-top:6px;"><a href="${fullUrl}" target="_blank" rel="noopener" style="color:#4a9eff;font-size:11px;text-decoration:none;">Full article →</a></div>`;
        }
        html += `</div>`;
        container.innerHTML = html;
      } catch (e) {
        btn.textContent = "Failed to load";
      }
    };
    return () => { delete window.__loadWiki; };
  }, []);

  // ─── Initialize Map ───────────────────────────────────
  useEffect(() => {
    if (map.current) return;
    mapboxgl.accessToken = MAPBOX_TOKEN;

    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: "mapbox://styles/mapbox/satellite-streets-v12",
      center: [-30, 30],
      zoom: 2.5,
      projection: "globe",
      preserveDrawingBuffer: true,
    });

    map.current.addControl(new mapboxgl.NavigationControl(), "top-right");

    map.current.on("load", () => {
      setMapLoaded(true);
    });

    return () => {
      if (shipPollRef.current) clearInterval(shipPollRef.current);
    };
  }, []);

  // ─── Load Data When Map Ready ─────────────────────────
  useEffect(() => {
    if (!mapLoaded) return;
    loadWrecks();
    loadRoutes();
    loadDangerZones();
    loadLiveShips();
    loadStats();

    // Poll live ships
    shipPollRef.current = setInterval(loadLiveShips, SHIP_POLL_INTERVAL);
  }, [mapLoaded]);

  // ─── Fly to wreck from URL params ─────────────────────
  useEffect(() => {
    if (!mapLoaded || flyToHandledRef.current) return;

    // Famous-wreck pages (/wreck/<slug>) open the map on that wreck for everyone.
    // Only the short built-in list qualifies, so flying to any other wreck by
    // link stays a Pro feature.
    const famous = FAMOUS_WRECKS.find((w) => w.slug === searchParams.get("famous"));
    if (famous) {
      flyToHandledRef.current = true;
      setTimeout(() => {
        if (!map.current) return;
        map.current.flyTo({ center: [famous.lng, famous.lat], zoom: famous.zoom || 6, duration: 2500 });
        setTimeout(() => {
          if (!map.current) return;
          const html = `<div style="font-family:'Source Serif 4',Georgia,serif;font-size:13px;color:#ccc;min-width:200px;">
            <div style="font-size:16px;font-weight:700;color:#e0e0e0;margin-bottom:6px;">${famous.name}</div>
            <div style="font-size:11px;color:#666;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px;">${famous.place} · ${famous.year}</div>
            <div style="margin-bottom:6px;">${famous.facts[0]}</div>
            <div>${famous.facts[2]}</div>
            <div style="margin-top:8px;"><a href="/wreck/${famous.slug}" style="color:#4a90d9;text-decoration:none;font-size:12px;">The short story of this wreck →</a></div>
          </div>`;
          new mapboxgl.Popup({ maxWidth: "320px", className: "wreck-popup" })
            .setLngLat([famous.lng, famous.lat]).setHTML(html).addTo(map.current);
        }, 2800);
      }, 1200);
      return;
    }

    const lat = parseFloat(searchParams.get("lat"));
    const lng = parseFloat(searchParams.get("lng"));
    const wreckName = searchParams.get("wreck");
    if (isNaN(lat) || isNaN(lng)) return;
    flyToHandledRef.current = true;

    // Pro-gate: fly-to from URL costs a map load
    if (!isPro) {
      setPaywallFeature("flyto");
      return;
    }

    // Wait for wrecks to load, then fly + open popup
    const tryFly = () => {
      map.current.flyTo({ center: [lng, lat], zoom: 10, duration: 2000 });

      // If we have a wreck name, find it and open popup after fly completes
      if (wreckName) {
        setTimeout(() => {
          const source = map.current.getSource("wrecks");
          if (!source || !source._data) return;
          const features = source._data.features || [];
          const match = features.find(f => {
            const p = f.properties;
            if (!p.name) return false;
            return p.name.toLowerCase() === decodeURIComponent(wreckName).toLowerCase();
          });
          if (match) {
            const p = match.properties;
            const coords = match.geometry.coordinates;
            const depthLine = p.depth_m ? `<div><strong>Depth:</strong> ${Math.round(p.depth_m)}m</div>` : "";
            const dateLine = p.date ? `<div><strong>Date:</strong> ${p.date}</div>` : "";
            const causeLine = p.cause ? `<div><strong>Cause:</strong> ${p.cause}</div>` : "";
            const flagLine = p.flag ? `<div><strong>Flag:</strong> ${p.flag}</div>` : "";
            const typeLine = p.vessel_type ? `<div><strong>Type:</strong> ${p.vessel_type}</div>` : "";
            const wikiBtn = p.wiki_url ? `<div style="margin-top:8px;"><button onclick="window.__loadWiki && window.__loadWiki('${(p.name || "").replace(/'/g, "")}', this)" style="background:rgba(74,144,217,0.15);border:1px solid rgba(74,144,217,0.3);color:#4a90d9;padding:6px 14px;border-radius:6px;cursor:pointer;font-size:12px;width:100%;">📖 Wikipedia</button></div>` : "";
            const html = `<div style="font-family:'Source Serif 4',Georgia,serif;font-size:13px;color:#ccc;min-width:200px;">
              <div style="font-size:16px;font-weight:700;color:#e0e0e0;margin-bottom:6px;">⚓ ${p.name || "Unknown"}</div>
              <div style="font-size:11px;color:#666;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px;">${p.type === "aviation" ? "Aviation crash" : "Shipwreck"}</div>
              ${dateLine}${causeLine}${depthLine}${flagLine}${typeLine}
              <div style="margin-top:6px;font-size:11px;color:#555;">${coords[1].toFixed(4)}°N, ${coords[0].toFixed(4)}°W</div>
              ${wikiBtn}
            </div>`;
            new mapboxgl.Popup({ maxWidth: "320px", className: "wreck-popup" })
              .setLngLat(coords).setHTML(html).addTo(map.current);
          }
        }, 2500);
      }
    };

    // Delay slightly to let wreck source load
    setTimeout(tryFly, 1500);
  }, [mapLoaded, searchParams]);

  // ─── Wrecks Layer ─────────────────────────────────────
  const loadWrecks = async () => {
    try {
      const data = await loadAllWrecks(API_BASE);

      // Assign color to each feature
      data.features.forEach((f) => {
        f.properties._color = getCauseColor(f.properties.cause);
        f.properties._isAviation = f.properties.type === "aviation" ? 1 : 0;
        f.properties._isShip = f.properties.type === "ship" ? 1 : 0;
      });

      map.current.addSource("wrecks", {
        type: "geojson",
        data,
      });

      // Ship wreck markers
      map.current.addLayer({
        id: "wreck-ship-points",
        type: "circle",
        source: "wrecks",
        filter: ["==", ["get", "type"], "ship"],
        paint: {
          "circle-radius": [
            "interpolate", ["linear"], ["zoom"],
            1, 1.5, 4, 2.5, 8, 5, 12, 8,
          ],
          "circle-color": ["get", "_color"],
          "circle-stroke-width": [
            "interpolate", ["linear"], ["zoom"],
            1, 0, 6, 0.5, 10, 1,
          ],
          "circle-stroke-color": "rgba(255,255,255,0.4)",
          "circle-opacity": [
            "interpolate", ["linear"], ["zoom"],
            1, 0.4, 6, 0.7, 10, 0.9,
          ],
        },
      });

      // Aviation markers — slightly different style
      map.current.addLayer({
        id: "wreck-aviation-points",
        type: "circle",
        source: "wrecks",
        filter: ["==", ["get", "type"], "aviation"],
        paint: {
          "circle-radius": [
            "interpolate", ["linear"], ["zoom"],
            1, 1.5, 4, 2.5, 8, 5, 12, 8,
          ],
          "circle-color": "#ff6b35",
          "circle-stroke-width": [
            "interpolate", ["linear"], ["zoom"],
            1, 0, 6, 1, 10, 2,
          ],
          "circle-stroke-color": "#fff",
          "circle-opacity": [
            "interpolate", ["linear"], ["zoom"],
            1, 0.4, 6, 0.7, 10, 0.9,
          ],
        },
      });

      // Click handlers
      map.current.on("click", "wreck-ship-points", handleWreckClick);
      map.current.on("click", "wreck-aviation-points", handleWreckClick);

      // Cursors
      map.current.on("mouseenter", "wreck-ship-points", () => { map.current.getCanvas().style.cursor = "pointer"; });
      map.current.on("mouseleave", "wreck-ship-points", () => { map.current.getCanvas().style.cursor = ""; });
      map.current.on("mouseenter", "wreck-aviation-points", () => { map.current.getCanvas().style.cursor = "pointer"; });
      map.current.on("mouseleave", "wreck-aviation-points", () => { map.current.getCanvas().style.cursor = ""; });

    } catch (err) {
      console.error("Failed to load wrecks:", err);
    }
  };

  const handleWreckClick = (e) => {
    const f = e.features[0];
    const coords = f.geometry.coordinates.slice();
    const p = f.properties;

    const isAviation = p.type === "aviation";
    const icon = isAviation ? "✈️" : "⚓";
    const typeLabel = isAviation ? "Aviation Disaster" : "Shipwreck";

    let html = `
      <div style="font-family:'Source Serif 4',Georgia,serif;max-width:280px;color:#e0e0e0;">
        <div style="font-size:16px;font-weight:700;margin-bottom:6px;">${icon} ${p.name || "Unknown"}</div>
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#888;margin-bottom:8px;">${typeLabel}</div>
    `;

    if (p.date) html += `<div style="margin:3px 0;"><span style="color:#888;">Date:</span> ${p.date}</div>`;
    if (p.cause) html += `<div style="margin:3px 0;"><span style="color:#888;">Cause:</span> ${p.cause}</div>`;
    if (p.casualties) html += `<div style="margin:3px 0;"><span style="color:#888;">Lives lost:</span> <strong style="color:#e74c3c;">${Number(p.casualties).toLocaleString()}</strong></div>`;
    if (p.depth_m) html += `<div style="margin:3px 0;"><span style="color:#888;">Depth:</span> ${Number(p.depth_m).toLocaleString()}m</div>`;
    if (p.tonnage) html += `<div style="margin:3px 0;"><span style="color:#888;">Tonnage:</span> ${Number(p.tonnage).toLocaleString()} GT</div>`;
    if (p.flag) html += `<div style="margin:3px 0;"><span style="color:#888;">Flag:</span> ${p.flag}</div>`;
    if (p.vessel_type) html += `<div style="margin:3px 0;"><span style="color:#888;">Type:</span> ${p.vessel_type}</div>`;
    if (p.operator) html += `<div style="margin:3px 0;"><span style="color:#888;">Operator:</span> ${p.operator}</div>`;
    if (p.aircraft_type) html += `<div style="margin:3px 0;"><span style="color:#888;">Aircraft:</span> ${p.aircraft_type}</div>`;

    if (p.wiki_url) {
      const wikiTitle = p.wiki_url.split("/wiki/").pop();
      html += `<div style="margin-top:8px;">
        <button onclick="window.__loadWiki('${wikiTitle}', this)" style="background:rgba(74,159,255,0.15);border:1px solid rgba(74,159,255,0.3);color:#4a9eff;padding:6px 14px;border-radius:6px;cursor:pointer;font-size:12px;font-family:'Source Serif 4',Georgia,serif;width:100%;">📖 Wikipedia Summary</button>
      </div>`;
    }

    html += `<div style="margin-top:6px;font-size:11px;color:#666;">${coords[1].toFixed(4)}°N, ${coords[0].toFixed(4)}°W</div>`;
    html += `</div>`;

    new mapboxgl.Popup({ maxWidth: "320px", className: "wreck-popup" })
      .setLngLat(coords)
      .setHTML(html)
      .addTo(map.current);
  };

  // ─── Trade Routes Layer ───────────────────────────────
  const loadRoutes = async () => {
    try {
      const res = await fetch(`${API_BASE}/routes/trade`);
      const data = await res.json();

      map.current.addSource("trade-routes", { type: "geojson", data });

      map.current.addLayer({
        id: "trade-routes-line",
        type: "line",
        source: "trade-routes",
        layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": 2.5,
          "line-opacity": 0.7,
          "line-dasharray": [4, 2],
        },
      });

      // Route labels
      map.current.addLayer({
        id: "trade-routes-labels",
        type: "symbol",
        source: "trade-routes",
        layout: {
          visibility: "none",
          "symbol-placement": "line-center",
          "text-field": ["get", "name"],
          "text-font": ["DIN Pro Medium", "Arial Unicode MS Regular"],
          "text-size": 11,
          "text-offset": [0, -1],
        },
        paint: { "text-color": "#ccc", "text-halo-color": "#111", "text-halo-width": 1.5 },
      });

      // Click popup for routes
      map.current.on("click", "trade-routes-line", (e) => {
        const p = e.features[0].properties;
        const html = `
          <div style="font-family:'Source Serif 4',Georgia,serif;max-width:260px;color:#e0e0e0;">
            <div style="font-size:15px;font-weight:700;margin-bottom:4px;">🗺️ ${p.name}</div>
            <div style="font-size:12px;color:#aaa;margin-bottom:6px;">${p.era}</div>
            <div style="font-size:13px;line-height:1.4;">${p.description}</div>
          </div>
        `;
        new mapboxgl.Popup({ maxWidth: "300px", className: "wreck-popup" })
          .setLngLat(e.lngLat)
          .setHTML(html)
          .addTo(map.current);
      });

    } catch (err) {
      console.error("Failed to load routes:", err);
    }
  };

  // ─── Danger Zones Layer ───────────────────────────────
  const loadDangerZones = async () => {
    try {
      const res = await fetch(`${API_BASE}/routes/dangerous`);
      const data = await res.json();

      // Split into polygons and points
      const polygons = { type: "FeatureCollection", features: data.features.filter(f => f.geometry.type === "Polygon") };
      const points = { type: "FeatureCollection", features: data.features.filter(f => f.geometry.type === "Point") };

      map.current.addSource("danger-polygons", { type: "geojson", data: polygons });
      map.current.addSource("danger-points", { type: "geojson", data: points });

      map.current.addLayer({
        id: "danger-polygon-fill",
        type: "fill",
        source: "danger-polygons",
        layout: { visibility: "none" },
        paint: { "fill-color": ["get", "color"], "fill-opacity": 0.15 },
      });

      map.current.addLayer({
        id: "danger-polygon-outline",
        type: "line",
        source: "danger-polygons",
        layout: { visibility: "none" },
        paint: { "line-color": ["get", "color"], "line-width": 2, "line-opacity": 0.6, "line-dasharray": [3, 2] },
      });

      map.current.addLayer({
        id: "danger-points-circle",
        type: "circle",
        source: "danger-points",
        layout: { visibility: "none" },
        paint: {
          "circle-radius": 20,
          "circle-color": ["get", "color"],
          "circle-opacity": 0.2,
          "circle-stroke-width": 2,
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-opacity": 0.6,
        },
      });

      map.current.addLayer({
        id: "danger-labels",
        type: "symbol",
        source: "danger-points",
        layout: {
          visibility: "none",
          "text-field": ["get", "name"],
          "text-font": ["DIN Pro Medium", "Arial Unicode MS Regular"],
          "text-size": 11,
          "text-offset": [0, 2],
        },
        paint: { "text-color": "#ff6666", "text-halo-color": "#111", "text-halo-width": 1 },
      });

      // Click popups with live stats
      const dangerClick = (e) => {
        const feat = e.features[0];
        const p = feat.properties;
        const geom = feat.geometry;
        
        // Count wrecks and ships inside this zone
        let wreckCount = 0, shipCount = 0, aviationCount = 0, liveShipCount = 0;
        
        // Helper: point in polygon (simple ray casting)
        const pointInPoly = (lng, lat, coords) => {
          let inside = false;
          const ring = coords[0]; // outer ring
          for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const xi = ring[i][0], yi = ring[i][1];
            const xj = ring[j][0], yj = ring[j][1];
            if ((yi > lat) !== (yj > lat) && lng < (xj - xi) * (lat - yi) / (yj - yi) + xi) {
              inside = !inside;
            }
          }
          return inside;
        };
        
        // Helper: point near point (within ~200km radius for point-type danger zones)
        const pointNear = (lng1, lat1, lng2, lat2, radiusDeg) => {
          return Math.abs(lng1 - lng2) < radiusDeg && Math.abs(lat1 - lat2) < radiusDeg;
        };
        
        // Get wreck data from source
        const wreckSource = map.current.getSource("wrecks");
        if (wreckSource && wreckSource._data) {
          const features = wreckSource._data.features || [];
          features.forEach(f => {
            const [lng, lat] = f.geometry.coordinates;
            let inside = false;
            if (geom.type === "Polygon") {
              inside = pointInPoly(lng, lat, geom.coordinates);
            } else if (geom.type === "Point") {
              inside = pointNear(lng, lat, geom.coordinates[0], geom.coordinates[1], 3);
            }
            if (inside) {
              if (f.properties.type === "aviation") aviationCount++;
              else wreckCount++;
            }
          });
        }
        
        // Get live ship data from source
        const shipSource = map.current.getSource("live-ships");
        if (shipSource && shipSource._data) {
          const features = shipSource._data.features || [];
          features.forEach(f => {
            const [lng, lat] = f.geometry.coordinates;
            let inside = false;
            if (geom.type === "Polygon") {
              inside = pointInPoly(lng, lat, geom.coordinates);
            } else if (geom.type === "Point") {
              inside = pointNear(lng, lat, geom.coordinates[0], geom.coordinates[1], 3);
            }
            if (inside) liveShipCount++;
          });
        }
        
        let html = `
          <div style="font-family:'Source Serif 4',Georgia,serif;max-width:300px;color:#e0e0e0;">
            <div style="font-size:15px;font-weight:700;margin-bottom:4px;">⚠️ ${p.name}</div>
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#ff6666;margin-bottom:6px;">Danger: ${p.danger_level}</div>
            <div style="font-size:13px;line-height:1.4;margin-bottom:10px;">${p.description}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;padding:8px;background:rgba(255,255,255,0.05);border-radius:6px;margin-bottom:8px;">
              <div style="text-align:center;">
                <div style="font-size:18px;font-weight:700;color:#4a90d9;">${wreckCount}</div>
                <div style="font-size:10px;color:#888;">⚓ Shipwrecks</div>
              </div>
              <div style="text-align:center;">
                <div style="font-size:18px;font-weight:700;color:#ff6b35;">${aviationCount}</div>
                <div style="font-size:10px;color:#888;">✈️ Aviation</div>
              </div>
              <div style="text-align:center;">
                <div style="font-size:18px;font-weight:700;color:#2ecc71;">${liveShipCount}</div>
                <div style="font-size:10px;color:#888;">🚢 Live Ships</div>
              </div>
            </div>
        `;
        if (p.notable_losses) html += `<div style="font-size:12px;color:#aaa;"><strong>Notable losses:</strong> ${p.notable_losses}</div>`;
        html += `</div>`;
        new mapboxgl.Popup({ maxWidth: "340px", className: "wreck-popup" })
          .setLngLat(e.lngLat)
          .setHTML(html)
          .addTo(map.current);
      };

      map.current.on("click", "danger-polygon-fill", dangerClick);
      map.current.on("click", "danger-points-circle", dangerClick);

    } catch (err) {
      console.error("Failed to load danger zones:", err);
    }
  };

  // ─── Live Ships Layer ─────────────────────────────────
  const loadLiveShips = async () => {
    try {
      const res = await fetch(`${API_BASE}/ships/current`);
      const data = await res.json();

      if (map.current.getSource("live-ships")) {
        map.current.getSource("live-ships").setData(data);
      } else {
        map.current.addSource("live-ships", { type: "geojson", data });

        map.current.addLayer({
          id: "live-ships-layer",
          type: "circle",
          source: "live-ships",
          paint: {
            "circle-radius": [
              "interpolate", ["linear"], ["zoom"],
              2, 2, 6, 3, 10, 5,
            ],
            "circle-color": [
              "match", ["get", "type_category"],
              "cargo", SHIP_TYPE_COLORS.cargo,
              "tanker", SHIP_TYPE_COLORS.tanker,
              "passenger", SHIP_TYPE_COLORS.passenger,
              "fishing", SHIP_TYPE_COLORS.fishing,
              "tug", SHIP_TYPE_COLORS.tug,
              "pleasure", SHIP_TYPE_COLORS.pleasure,
              "military", SHIP_TYPE_COLORS.military,
              SHIP_TYPE_COLORS.other,
            ],
            "circle-opacity": 0.85,
            "circle-stroke-width": 1,
            "circle-stroke-color": "rgba(255,255,255,0.4)",
          },
        });

        // Ship click popup
        map.current.on("click", "live-ships-layer", (e) => {
          const p = e.features[0].properties;
          const coords = e.features[0].geometry.coordinates;
          let html = `
            <div style="font-family:'Source Serif 4',Georgia,serif;max-width:260px;color:#e0e0e0;">
              <div style="font-size:15px;font-weight:700;margin-bottom:4px;">🚢 ${p.name || "Unknown Vessel"}</div>
              <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#4a90d9;margin-bottom:8px;">${p.type_category || "vessel"} — live</div>
          `;
          if (p.flag) html += `<div style="margin:3px 0;"><span style="color:#888;">Flag:</span> ${p.flag}</div>`;
          if (p.speed !== undefined && p.speed !== null) html += `<div style="margin:3px 0;"><span style="color:#888;">Speed:</span> ${p.speed} kts</div>`;
          if (p.heading !== undefined && p.heading !== null && p.heading !== 511) html += `<div style="margin:3px 0;"><span style="color:#888;">Heading:</span> ${p.heading}°</div>`;
          if (p.destination) html += `<div style="margin:3px 0;"><span style="color:#888;">Destination:</span> ${p.destination}</div>`;
          html += `<div style="margin:3px 0;"><span style="color:#888;">MMSI:</span> ${p.mmsi}</div>`;
          html += `<div style="margin-top:8px;"><button onclick="window.__shipwreckTrail('${p.mmsi}')" style="background:rgba(74,144,217,0.15);border:1px solid rgba(74,144,217,0.3);color:#4a90d9;padding:6px 14px;border-radius:6px;cursor:pointer;font-size:12px;font-family:'Source Serif 4',Georgia,serif;width:100%;">🚢 View Trail <span style="font-size:10px;opacity:0.7;">PRO</span></button></div>`;
          html += `</div>`;

          new mapboxgl.Popup({ maxWidth: "300px", className: "wreck-popup" })
            .setLngLat(coords)
            .setHTML(html)
            .addTo(map.current);
        });

        map.current.on("mouseenter", "live-ships-layer", () => { map.current.getCanvas().style.cursor = "pointer"; });
        map.current.on("mouseleave", "live-ships-layer", () => { map.current.getCanvas().style.cursor = ""; });
      }
    } catch (err) {
      console.error("Failed to load live ships:", err);
    }
  };

  // ─── Stats ────────────────────────────────────────────
  const loadStats = async () => {
    try {
      const res = await fetch(`${API_BASE}/wrecks/stats`);
      const data = await res.json();
      setStats(data);
    } catch (err) {
      console.error("Failed to load stats:", err);
    }
  };

  // ─── Layer Toggles ────────────────────────────────────
  useEffect(() => {
    if (!mapLoaded || !map.current) return;
    const setVis = (layers, visible) => {
      layers.forEach((id) => {
        if (map.current.getLayer(id)) {
          map.current.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
        }
      });
    };

    setVis(["wreck-ship-points"], showShipWrecks);
    setVis(["wreck-aviation-points"], showAviationWrecks);
    setVis(["live-ships-layer"], showLiveShips);
    setVis(["trade-routes-line", "trade-routes-labels"], showTradeRoutes);
    setVis(["danger-polygon-fill", "danger-polygon-outline", "danger-points-circle", "danger-labels"], showDangerZones);

    // WWII filter (1939-1945)
    if (map.current.getLayer("wreck-ship-points")) {
      if (showWWII) {
        map.current.setFilter("wreck-ship-points", ["all",
          ["==", ["get", "type"], "ship"],
          [">=", ["slice", ["get", "date"], 0, 4], "1939"],
          ["<=", ["slice", ["get", "date"], 0, 4], "1945"],
        ]);
        map.current.setFilter("wreck-aviation-points", ["all",
          ["==", ["get", "type"], "aviation"],
          [">=", ["slice", ["get", "date"], 0, 4], "1939"],
          ["<=", ["slice", ["get", "date"], 0, 4], "1945"],
        ]);
      } else {
        map.current.setFilter("wreck-ship-points", ["==", ["get", "type"], "ship"]);
        map.current.setFilter("wreck-aviation-points", ["==", ["get", "type"], "aviation"]);
      }
    }

    // Bathymetry layer (GEBCO) — add source+layer on first activation
    if (showBathymetry && !map.current.getLayer("bathymetry-layer")) {
      try {
        if (!map.current.getSource("bathymetry")) {
          map.current.addSource("bathymetry", {
            type: "raster",
            tiles: [
              "https://tiles.arcgis.com/tiles/C8EMgrsFcRFL6LrL/arcgis/rest/services/GEBCO_basemap_NCEI/MapServer/tile/{z}/{y}/{x}"
            ],
            tileSize: 256,
            attribution: "GEBCO",
          });
        }
        // Only use beforeId if the wreck layer actually exists yet — otherwise
        // addLayer throws and leaves source orphaned, which wedges future toggles.
        const beforeId = map.current.getLayer("wreck-ship-points") ? "wreck-ship-points" : undefined;
        map.current.addLayer({
          id: "bathymetry-layer",
          type: "raster",
          source: "bathymetry",
          paint: { "raster-opacity": 0.6 },
          layout: { visibility: "visible" },
        }, beforeId);
      } catch (e) {
        console.warn("bathymetry addLayer failed, cleaning up for retry:", e);
        try { if (map.current.getSource("bathymetry")) map.current.removeSource("bathymetry"); } catch(_) {}
      }
    }
    setVis(["bathymetry-layer"], showBathymetry);

  }, [mapLoaded, showShipWrecks, showAviationWrecks, showLiveShips, showTradeRoutes, showDangerZones, showBathymetry, showWWII]);

  // ─── Search ───────────────────────────────────────────
  const handleSearch = async (q) => {
    setSearchQuery(q);
    if (q.length < 2) { setSearchResults([]); return; }
    if (!isPro) { setPaywallFeature("search"); setSearchResults([]); return; }
    try {
      const res = await fetch(`${API_BASE}/wrecks/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setSearchResults(data.features || []);
    } catch (err) {
      console.error("Search error:", err);
    }
  };

  const flyToWreck = (feature) => {
    if (!isPro) { setPaywallFeature("search"); return; }
    const coords = feature.geometry.coordinates;
    map.current.flyTo({ center: coords, zoom: 10, duration: 2000 });
    setShowSearch(false);
    setSearchQuery("");
    setSearchResults([]);

    // Trigger popup (reuse handleWreckClick style)
    setTimeout(() => {
      const p = feature.properties;
      const isAviation = p.type === "aviation";
      const icon = isAviation ? "✈️" : "⚓";
      const typeLabel = isAviation ? "Aviation Disaster" : "Shipwreck";
      let html = `<div style="font-family:'Source Serif 4',Georgia,serif;max-width:280px;color:#e0e0e0;">
        <div style="font-size:16px;font-weight:700;margin-bottom:6px;">${icon} ${p.name}</div>
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#888;margin-bottom:8px;">${typeLabel}</div>`;
      if (p.date) html += `<div style="margin:3px 0;"><span style="color:#888;">Date:</span> ${p.date}</div>`;
      if (p.cause) html += `<div style="margin:3px 0;"><span style="color:#888;">Cause:</span> ${p.cause}</div>`;
      if (p.casualties) html += `<div style="margin:3px 0;"><span style="color:#888;">Lives lost:</span> <strong style="color:#e74c3c;">${Number(p.casualties).toLocaleString()}</strong></div>`;
      if (p.depth_m) html += `<div style="margin:3px 0;"><span style="color:#888;">Depth:</span> ${Number(p.depth_m).toLocaleString()}m</div>`;
      if (p.flag) html += `<div style="margin:3px 0;"><span style="color:#888;">Flag:</span> ${p.flag}</div>`;
      if (p.operator) html += `<div style="margin:3px 0;"><span style="color:#888;">Operator:</span> ${p.operator}</div>`;
      if (p.wiki_url) {
        const wikiTitle = p.wiki_url.split("/wiki/").pop();
        html += `<div style="margin-top:8px;"><button onclick="window.__loadWiki('${wikiTitle}', this)" style="background:rgba(74,159,255,0.15);border:1px solid rgba(74,159,255,0.3);color:#4a9eff;padding:6px 14px;border-radius:6px;cursor:pointer;font-size:12px;font-family:'Source Serif 4',Georgia,serif;width:100%;">📖 Wikipedia Summary</button></div>`;
      }
      html += `<div style="margin-top:6px;font-size:11px;color:#666;">${coords[1].toFixed(4)}°N, ${coords[0].toFixed(4)}°W</div>`;
      html += `</div>`;
      new mapboxgl.Popup({ maxWidth: "320px", className: "wreck-popup" })
        .setLngLat(coords).setHTML(html).addTo(map.current);
    }, 2200);
  };

  // ─── Render ───────────────────────────────────────────
  return (
    <div style={{ position: "relative", width: "100vw", height: "100vh", overflow: "hidden", background: "#0a0e17" }}>
      <div ref={mapContainer} style={{ width: "100%", height: "100%" }} />

      {/* Title Bar */}
      <div style={{
        position: "absolute", top: 0, left: 0, right: 0,
        background: "linear-gradient(180deg, rgba(10,14,23,0.95) 0%, rgba(10,14,23,0.7) 80%, transparent 100%)",
        padding: isMobile ? "8px 12px 16px" : "12px 16px 24px", pointerEvents: "none", zIndex: 10,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, pointerEvents: "auto" }}>
          <a href="/">
            <img src="/logo.png" alt="ShipwreckMap" style={{ height: isMobile ? 30 : 40, width: "auto", filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.5))" }} />
          </a>
          <span style={{ fontSize: isMobile ? 10 : 11, color: "#666", letterSpacing: "2px", textTransform: "uppercase" }}>
            {stats ? `${stats.total.toLocaleString()} wrecks` : "loading..."}
          </span>
        </div>
      </div>

      {/* Search */}
      <div style={{
        position: "absolute", top: 56, left: 16, zIndex: 20,
        width: showSearch ? (isMobile ? "calc(100vw - 32px)" : 300) : 40,
        transition: "width 0.3s ease",
      }}>
        {!showSearch ? (
          <button onClick={() => setShowSearch(true)} style={{
            width: 40, height: 40, borderRadius: 8, border: "1px solid rgba(255,255,255,0.15)",
            background: "rgba(10,14,23,0.9)", color: "#ccc", fontSize: 18, cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>🔍</button>
        ) : (
          <div style={{
            background: "rgba(10,14,23,0.95)", borderRadius: 8, border: "1px solid rgba(255,255,255,0.15)",
            overflow: "hidden",
          }}>
            <div style={{ display: "flex", alignItems: "center" }}>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search wrecks..."
                autoFocus
                style={{
                  flex: 1, padding: "10px 12px", background: "transparent", border: "none",
                  color: "#e0e0e0", fontSize: 14, outline: "none",
                  fontFamily: "'Source Serif 4', Georgia, serif",
                }}
              />
              <button onClick={() => { setShowSearch(false); setSearchQuery(""); setSearchResults([]); }} style={{
                padding: "10px 12px", background: "transparent", border: "none",
                color: "#666", fontSize: 14, cursor: "pointer",
              }}>✕</button>
            </div>
            {searchResults.length > 0 && (
              <div style={{ maxHeight: 250, overflowY: "auto", borderTop: "1px solid rgba(255,255,255,0.1)" }}>
                {searchResults.map((f, i) => (
                  <div key={i} onClick={() => flyToWreck(f)} style={{
                    padding: "8px 12px", cursor: "pointer", borderBottom: "1px solid rgba(255,255,255,0.05)",
                    fontSize: 13, color: "#ccc", fontFamily: "'Source Serif 4', Georgia, serif",
                  }}
                    onMouseOver={(e) => e.currentTarget.style.background = "rgba(255,255,255,0.05)"}
                    onMouseOut={(e) => e.currentTarget.style.background = "transparent"}
                  >
                    <span>{f.properties.type === "aviation" ? "✈️" : "⚓"}</span>{" "}
                    <strong>{f.properties.name}</strong>
                    {f.properties.date && <span style={{ color: "#666", marginLeft: 8 }}>{f.properties.date}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Layer Controls — collapsible on mobile */}
      {isMobile && !panelOpen && (
        <button onClick={() => setPanelOpen(true)} style={{
          position: "absolute", bottom: 24, left: 16, zIndex: 20,
          width: 44, height: 44, borderRadius: 10,
          background: "rgba(10,14,23,0.92)", border: "1px solid rgba(255,255,255,0.15)",
          color: "#ccc", fontSize: 18, cursor: "pointer",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>☰</button>
      )}
      <div style={{
        position: "absolute", bottom: 24, left: 16, zIndex: 20,
        background: "rgba(10,14,23,0.95)", borderRadius: 10, padding: "12px 14px",
        border: "1px solid rgba(255,255,255,0.1)",
        fontFamily: "'Source Serif 4', Georgia, serif", fontSize: 13, color: "#ccc",
        minWidth: 200,
        display: (isMobile && !panelOpen) ? "none" : "block",
        maxHeight: isMobile ? "70vh" : "auto",
        overflowY: isMobile ? "auto" : "visible",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "1.5px", color: "#666" }}>Layers</div>
          {isMobile && (
            <button onClick={() => setPanelOpen(false)} style={{
              background: "none", border: "none", color: "#888", fontSize: 18, cursor: "pointer", padding: "0 4px", lineHeight: 1,
            }}>✕</button>
          )}
        </div>

        <LayerToggle label="⚓ Shipwrecks" checked={showShipWrecks} onChange={setShowShipWrecks} />
        <LayerToggle label="✈️ Aviation" checked={showAviationWrecks} onChange={setShowAviationWrecks} />
        <LayerToggle label="🚢 Live Ships" checked={showLiveShips} onChange={setShowLiveShips} />
        <LayerToggle label="🗺️ Trade Routes" checked={showTradeRoutes} onChange={setShowTradeRoutes} />
        <LayerToggle label="⚠️ Danger Zones" checked={showDangerZones} onChange={setShowDangerZones} />

        <div style={{ marginTop: 8, borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: 8 }}>
          <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "1px", color: "#555", marginBottom: 6 }}>Filters</div>
          <LayerToggle label="💣 WWII Only (1939-45)" checked={showWWII} onChange={setShowWWII} />
        </div>

        {/* Cause legend */}
        <div style={{ marginTop: 12, borderTop: "1px solid rgba(255,255,255,0.1)", paddingTop: 8 }}>
          <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "1px", color: "#555", marginBottom: 6 }}>Wreck Cause</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {Object.entries(CAUSE_COLORS).map(([cause, color]) => (
              <div key={cause} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: color }} />
                <span style={{ fontSize: 10, color: "#888", textTransform: "capitalize" }}>{cause}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Stats badge */}
      {stats && (
        <div style={{
          position: "absolute", bottom: isMobile ? 80 : 24, right: 16, zIndex: 20,
          background: "rgba(10,14,23,0.92)", borderRadius: 10, padding: isMobile ? "6px 10px" : "10px 14px",
          border: "1px solid rgba(255,255,255,0.1)",
          fontFamily: "'Source Serif 4', Georgia, serif", fontSize: isMobile ? 10 : 12, color: "#888",
          textAlign: "right",
        }}>
          <div style={{ color: "#e0e0e0", fontSize: isMobile ? 14 : 18, fontWeight: 700 }}>
            {stats.total.toLocaleString()}
          </div>
          <div>wrecks mapped worldwide</div>
          <div style={{ marginTop: 4 }}>
            {stats.by_type.ship || 0} ships · {stats.by_type.aviation || 0} aircraft
          </div>
        </div>
      )}

      {/* Pro Actions (top right) */}
      <div style={{
        position: "absolute", top: isMobile ? 10 : 56, right: 16, zIndex: 20,
        display: "flex", flexDirection: isMobile ? "row" : "column", gap: 6,
      }}>
        <ProButton label="📊 Export CSV" onClick={() => {
          if (isPro) {
            window.open(`${API_BASE}/wrecks/export`, "_blank");
          } else {
            setPaywallFeature("export");
          }
        }} />
        <ProLayerToggle
          label="🌊 Bathymetry"
          checked={showBathymetry}
          locked={!isPro}
          onToggle={() => {
            if (isPro) setShowBathymetry(!showBathymetry);
            else setPaywallFeature("depth");
          }}
        />
      </div>

      {/* Paywall Modal */}
      {paywallFeature && (
        <PaywallModal feature={paywallFeature} onClose={() => setPaywallFeature(null)} />
      )}

      <style jsx global>{`
        .mapboxgl-popup-content {
          background: rgba(15, 20, 30, 0.95) !important;
          border: 1px solid rgba(255,255,255,0.15) !important;
          border-radius: 8px !important;
          padding: 12px !important;
          box-shadow: 0 8px 32px rgba(0,0,0,0.5) !important;
        }
        .mapboxgl-popup-tip {
          border-top-color: rgba(15, 20, 30, 0.95) !important;
        }
        .mapboxgl-popup-close-button {
          color: #666 !important;
          font-size: 18px !important;
          padding: 4px 8px !important;
        }
        @media (max-width: 640px) {
          .mapboxgl-popup-content {
            max-width: min(300px, 85vw) !important;
            font-size: 12px !important;
          }
          .mapboxgl-ctrl-group {
            display: none !important;
          }
          html, body {
            overscroll-behavior: none !important;
          }
        }
      `}</style>
    </div>
  );
}

function LayerToggle({ label, checked, onChange }) {
  return (
    <label style={{
      display: "flex", alignItems: "center", gap: 8,
      padding: "4px 0", cursor: "pointer", userSelect: "none",
    }}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{ accentColor: "#4a9eff" }}
      />
      <span style={{ opacity: checked ? 1 : 0.5 }}>{label}</span>
    </label>
  );
}

function ProButton({ label, onClick, locked = false }) {
  return (
    <button onClick={onClick} style={{
      padding: "8px 14px",
      background: "rgba(10,14,23,0.92)",
      border: "1px solid rgba(255,255,255,0.1)",
      borderRadius: 8,
      color: locked ? "#666" : "#ccc",
      fontSize: 12,
      cursor: "pointer",
      fontFamily: "'Source Serif 4', Georgia, serif",
      display: "flex", alignItems: "center", gap: 6,
      transition: "border-color 0.2s",
      whiteSpace: "nowrap",
    }}
      onMouseOver={(e) => e.currentTarget.style.borderColor = "rgba(255,255,255,0.25)"}
      onMouseOut={(e) => e.currentTarget.style.borderColor = "rgba(255,255,255,0.1)"}
    >
      {label}
      {locked && <span style={{ fontSize: 10, color: "#4a90d9" }}>PRO</span>}
    </button>
  );
}

// Pro-gated on/off toggle with explicit state pill — matches ProButton styling
// but shows a clear ON/OFF indicator so users don't re-click during tile load.
function ProLayerToggle({ label, checked, locked = false, onToggle }) {
  return (
    <button onClick={onToggle} style={{
      padding: "8px 14px",
      background: checked && !locked ? "rgba(74,158,255,0.15)" : "rgba(10,14,23,0.92)",
      border: `1px solid ${checked && !locked ? "rgba(74,158,255,0.5)" : "rgba(255,255,255,0.1)"}`,
      borderRadius: 8,
      color: locked ? "#666" : (checked ? "#fff" : "#ccc"),
      fontSize: 12,
      cursor: "pointer",
      fontFamily: "'Source Serif 4', Georgia, serif",
      display: "flex", alignItems: "center", gap: 8,
      transition: "all 0.15s",
      whiteSpace: "nowrap",
    }}
      onMouseOver={(e) => { if (!checked) e.currentTarget.style.borderColor = "rgba(255,255,255,0.25)"; }}
      onMouseOut={(e) => { if (!checked) e.currentTarget.style.borderColor = "rgba(255,255,255,0.1)"; }}
    >
      <span>{label}</span>
      {locked ? (
        <span style={{ fontSize: 10, color: "#4a90d9" }}>PRO</span>
      ) : (
        <span style={{
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: "0.08em",
          padding: "2px 6px",
          borderRadius: 4,
          background: checked ? "#4a9eff" : "rgba(255,255,255,0.08)",
          color: checked ? "#0a0e17" : "#888",
          transition: "all 0.15s",
        }}>
          {checked ? "ON" : "OFF"}
        </span>
      )}
    </button>
  );
}
