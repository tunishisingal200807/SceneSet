import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import { spawn, execSync, ChildProcess } from 'child_process';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import JSZip from 'jszip';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';
  const GOOGLE_MAPS_API_KEY =
    process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';

  app.use(express.json());

  // Health & API status
  app.get('/api/places/status', (_req, res) => {
    res.json({
      hasApiKey: Boolean(GOOGLE_MAPS_API_KEY),
      solutionId: SOLUTION_ID,
      version: 'Places API (New) v1 + Routes API v2',
    });
  });

  // 1. Places Text Search (New)
  app.post('/api/places/search-text', async (req, res) => {
    try {
      if (!GOOGLE_MAPS_API_KEY) {
        return res.status(500).json({ error: 'Missing GOOGLE_MAPS_API_KEY in environment' });
      }

      const {
        textQuery,
        includedType,
        strictTypeFiltering,
        locationRestriction,
        locationBias,
        minRating,
        maxResultCount,
        pageSize,
        rankPreference,
      } = req.body;

      if (!textQuery) {
        return res.status(400).json({ error: 'textQuery is required' });
      }

      const body: Record<string, any> = {
        textQuery,
        pageSize: Math.min(20, Math.max(1, Number(pageSize ?? maxResultCount) || 20)),
        languageCode: 'en',
        regionCode: 'IN',
      };

      if (includedType) {
        body.includedType = includedType;
      }
      if (strictTypeFiltering !== undefined) {
        body.strictTypeFiltering = strictTypeFiltering;
      }
      // Prefer strict locationRestriction (rectangle) over locationBias
      if (locationRestriction) {
        body.locationRestriction = locationRestriction;
      } else if (locationBias) {
        body.locationBias = locationBias;
      }
      if (minRating) {
        body.minRating = minRating;
      }
      if (rankPreference) {
        body.rankPreference = rankPreference;
      }

      const googleRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.shortFormattedAddress,places.addressComponents,places.location,places.rating,places.userRatingCount,places.priceLevel,places.types,places.primaryType,places.googleMapsUri,places.regularOpeningHours,places.websiteUri,places.photos',
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
        body: JSON.stringify(body),
      });

      const data = await googleRes.json();
      return res.status(googleRes.status).json(data);
    } catch (err: any) {
      console.error('Error in /api/places/search-text:', err);
      return res.status(500).json({ error: err.message || 'Internal server error' });
    }
  });

  // 2. Places Nearby Search (New) — strict circular boundary
  app.post('/api/places/search-nearby', async (req, res) => {
    try {
      if (!GOOGLE_MAPS_API_KEY) {
        return res.status(500).json({ error: 'Missing GOOGLE_MAPS_API_KEY in environment' });
      }

      const {
        includedTypes,
        includedPrimaryTypes,
        excludedTypes,
        locationRestriction,
        maxResultCount,
        rankPreference,
      } = req.body;

      if (!locationRestriction?.circle?.center) {
        return res.status(400).json({ error: 'locationRestriction.circle is required for nearby search' });
      }

      const radius = Math.min(50000, Math.max(100, Number(locationRestriction.circle.radius) || 5000));
      const body: Record<string, any> = {
        locationRestriction: {
          circle: {
            center: {
              latitude: Number(locationRestriction.circle.center.latitude),
              longitude: Number(locationRestriction.circle.center.longitude),
            },
            radius,
          },
        },
        maxResultCount: Math.min(20, Math.max(1, Number(maxResultCount) || 20)),
        languageCode: 'en',
        regionCode: 'IN',
      };

      if (includedTypes && includedTypes.length > 0) {
        body.includedTypes = includedTypes;
      }
      if (includedPrimaryTypes && includedPrimaryTypes.length > 0) {
        body.includedPrimaryTypes = includedPrimaryTypes;
      }
      if (excludedTypes && excludedTypes.length > 0) {
        body.excludedTypes = excludedTypes;
      }
      if (rankPreference === 'DISTANCE' || rankPreference === 'POPULARITY') {
        body.rankPreference = rankPreference;
      }

      const googleRes = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.shortFormattedAddress,places.addressComponents,places.location,places.rating,places.userRatingCount,places.priceLevel,places.types,places.primaryType,places.googleMapsUri,places.regularOpeningHours,places.websiteUri,places.photos',
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
        body: JSON.stringify(body),
      });

      const data = await googleRes.json();
      return res.status(googleRes.status).json(data);
    } catch (err: any) {
      console.error('Error in /api/places/search-nearby:', err);
      return res.status(500).json({ error: err.message || 'Internal server error' });
    }
  });

  // 3. Autocomplete (New)
  app.post('/api/places/autocomplete', async (req, res) => {
    try {
      if (!GOOGLE_MAPS_API_KEY) {
        return res.status(500).json({ error: 'Missing GOOGLE_MAPS_API_KEY in environment' });
      }

      const { input, includedPrimaryTypes, locationBias, includedRegionCodes, sessionToken } = req.body;
      if (!input || !input.trim()) {
        return res.json({ suggestions: [] });
      }

      const body: Record<string, any> = {
        input: input.trim(),
        includedRegionCodes: includedRegionCodes || ['IN'],
        languageCode: 'en',
        regionCode: 'IN',
      };

      // Note: Google Places Autocomplete (New) allows at most 5 primary types
      if (Array.isArray(includedPrimaryTypes) && includedPrimaryTypes.length > 0) {
        body.includedPrimaryTypes = includedPrimaryTypes.slice(0, 5);
      }
      if (locationBias) {
        body.locationBias = locationBias;
      }
      if (sessionToken) {
        body.sessionToken = sessionToken;
      }

      const googleRes = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY,
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
        body: JSON.stringify(body),
      });

      const data = await googleRes.json();
      return res.status(googleRes.status).json(data);
    } catch (err: any) {
      console.error('Error in /api/places/autocomplete:', err);
      return res.status(500).json({ error: err.message || 'Internal server error' });
    }
  });

  // 4. Place Details (New) by Place ID — exact coordinates & structured address components
  app.get('/api/places/details', async (req, res) => {
    try {
      if (!GOOGLE_MAPS_API_KEY) {
        return res.status(500).json({ error: 'Missing GOOGLE_MAPS_API_KEY in environment' });
      }

      const placeId = req.query.placeId as string;
      const sessionToken = req.query.sessionToken as string | undefined;
      if (!placeId) {
        return res.status(400).json({ error: 'placeId is required' });
      }

      const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
      url.searchParams.set('languageCode', 'en');
      url.searchParams.set('regionCode', 'IN');
      if (sessionToken) {
        url.searchParams.set('sessionToken', sessionToken);
      }

      const googleRes = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY,
          'X-Goog-FieldMask':
            'id,displayName,formattedAddress,shortFormattedAddress,location,addressComponents',
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
      });

      const data = await googleRes.json();
      return res.status(googleRes.status).json(data);
    } catch (err: any) {
      console.error('Error in /api/places/details:', err);
      return res.status(500).json({ error: err.message || 'Internal server error' });
    }
  });

  // 5. Geocode / Reverse Geocode Location
  app.get('/api/places/geocode', async (req, res) => {
    try {
      if (!GOOGLE_MAPS_API_KEY) {
        return res.status(500).json({ error: 'Missing GOOGLE_MAPS_API_KEY in environment' });
      }

      const address = req.query.address as string;
      const placeId = req.query.place_id as string;
      const lat = req.query.lat as string;
      const lng = req.query.lng as string;

      let url = '';
      if (placeId) {
        url = `https://maps.googleapis.com/maps/api/geocode/json?place_id=${encodeURIComponent(placeId)}&key=${GOOGLE_MAPS_API_KEY}`;
      } else if (lat && lng) {
        url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(lat)},${encodeURIComponent(lng)}&key=${GOOGLE_MAPS_API_KEY}`;
      } else if (address) {
        url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&region=in&key=${GOOGLE_MAPS_API_KEY}`;
      } else {
        return res.status(400).json({ error: 'address, place_id, or lat/lng required' });
      }

      const googleRes = await fetch(url);
      const data = await googleRes.json();
      return res.status(googleRes.status).json(data);
    } catch (err: any) {
      console.error('Error in /api/places/geocode:', err);
      return res.status(500).json({ error: err.message || 'Internal server error' });
    }
  });

  // 6. Google Routes API v2 computeRouteMatrix — mode-specific route distance & duration
  app.post('/api/routes/matrix', async (req, res) => {
    try {
      if (!GOOGLE_MAPS_API_KEY) {
        return res.status(200).json({
          routeApiAvailable: false,
          error: 'Missing GOOGLE_MAPS_API_KEY in environment',
          elements: [],
        });
      }

      const { origin, destinations, travelMode } = req.body as {
        origin?: { lat: number; lng: number };
        destinations?: Array<{ id?: string; lat: number; lng: number }>;
        travelMode?: 'DRIVE' | 'TRANSIT' | 'WALK' | 'TWO_WHEELER';
      };

      if (
        !origin ||
        !Number.isFinite(origin.lat) ||
        !Number.isFinite(origin.lng) ||
        !Array.isArray(destinations) ||
        destinations.length === 0
      ) {
        return res.status(400).json({
          routeApiAvailable: false,
          error: 'Valid origin and non-empty destinations array are required',
          elements: [],
        });
      }

      const validMode: 'DRIVE' | 'TRANSIT' | 'WALK' | 'TWO_WHEELER' =
        travelMode === 'TRANSIT' || travelMode === 'WALK' || travelMode === 'TWO_WHEELER'
          ? travelMode
          : 'DRIVE';

      const cappedDestinations = destinations.slice(0, 25);

      const matrixBody: Record<string, any> = {
        origins: [
          {
            waypoint: {
              location: {
                latLng: {
                  latitude: origin.lat,
                  longitude: origin.lng,
                },
              },
            },
          },
        ],
        destinations: cappedDestinations.map((d) => ({
          waypoint: {
            location: {
              latLng: {
                latitude: d.lat,
                longitude: d.lng,
              },
            },
          },
        })),
        travelMode: validMode,
      };

      // Only include routingPreference for DRIVE and TWO_WHEELER (TRANSIT/WALK forbid it)
      if (validMode === 'DRIVE' || validMode === 'TWO_WHEELER') {
        matrixBody.routingPreference = 'TRAFFIC_AWARE';
      }

      const googleRes = await fetch(
        'https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY,
            'X-Goog-FieldMask':
              'originIndex,destinationIndex,duration,distanceMeters,status,condition',
            'X-Goog-Maps-Solution-ID': SOLUTION_ID,
          },
          body: JSON.stringify(matrixBody),
        }
      );

      const rawText = await googleRes.text();
      let parsed: any = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }

      if (!googleRes.ok || !Array.isArray(parsed)) {
        const errMsg =
          parsed?.error?.message ||
          (Array.isArray(parsed) ? parsed[0]?.error?.message : null) ||
          `Routes API responded with status ${googleRes.status}`;
        console.warn('Routes API computeRouteMatrix unavailable:', errMsg);
        return res.status(200).json({
          routeApiAvailable: false,
          statusCode: googleRes.status,
          error: errMsg,
          elements: cappedDestinations.map((d, idx) => ({
            destinationIndex: idx,
            id: d.id,
            status: 'unavailable',
            condition: 'API_UNAVAILABLE',
            reason: errMsg,
          })),
        });
      }

      const parseDurationSec = (dur?: string): number | undefined => {
        if (!dur || typeof dur !== 'string') return undefined;
        const m = dur.match(/^(\d+(?:\.\d+)?)s$/);
        return m ? Math.round(Number(m[1])) : undefined;
      };

      const elementByIndex = new Map<number, any>();
      parsed.forEach((el: any) => {
        if (typeof el.destinationIndex === 'number') {
          elementByIndex.set(el.destinationIndex, el);
        }
      });

      const elements = cappedDestinations.map((d, idx) => {
        const el = elementByIndex.get(idx);
        const durSec = parseDurationSec(el?.duration);
        const distM = typeof el?.distanceMeters === 'number' ? el.distanceMeters : undefined;
        const hasStatusErr = Boolean(el?.status && Object.keys(el.status).length > 0 && el.status.code);

        if (el?.condition === 'ROUTE_EXISTS' && !hasStatusErr && durSec !== undefined && distM !== undefined) {
          return {
            destinationIndex: idx,
            id: d.id,
            status: 'ok',
            condition: 'ROUTE_EXISTS',
            distanceMeters: distM,
            durationSeconds: durSec,
          };
        }

        return {
          destinationIndex: idx,
          id: d.id,
          status: 'unavailable',
          condition: el?.condition || 'ROUTE_NOT_FOUND',
          reason:
            el?.status?.message ||
            (validMode === 'TRANSIT'
              ? 'No public transit route found between origin and venue.'
              : 'No route found for selected travel mode.'),
        };
      });

      return res.status(200).json({
        routeApiAvailable: true,
        travelMode: validMode,
        elements,
      });
    } catch (err: any) {
      console.error('Error in /api/routes/matrix:', err);
      return res.status(200).json({
        routeApiAvailable: false,
        error: err.message || 'Routes matrix failed',
        elements: [],
      });
    }
  });

  // 7. Place Photo Proxy (New)
  app.get('/api/places/photo', async (req, res) => {
    try {
      if (!GOOGLE_MAPS_API_KEY) {
        return res.status(500).json({ error: 'Missing GOOGLE_MAPS_API_KEY in environment' });
      }
      const photoName = req.query.name as string;
      if (!photoName) {
        return res.status(400).json({ error: 'Photo resource name required' });
      }
      const maxHeightPx = Number(req.query.maxHeightPx) || 400;
      const maxWidthPx = Number(req.query.maxWidthPx) || 600;
      const photoUrl = `https://places.googleapis.com/v1/${photoName}/media?maxHeightPx=${maxHeightPx}&maxWidthPx=${maxWidthPx}&key=${GOOGLE_MAPS_API_KEY}&skipHttpRedirect=true`;
      const googleRes = await fetch(photoUrl, {
        headers: {
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
      });
      const data = await googleRes.json();
      if (data.photoUri) {
        return res.redirect(data.photoUri);
      }
      return res.status(404).json({ error: 'Photo URI not found' });
    } catch (err: any) {
      console.error('Error in /api/places/photo:', err);
      return res.status(500).json({ error: err.message || 'Internal server error' });
    }
  });

  // =========================================================================
  // Native Java Swing Live Xvfb Preview Bridge & Pure-Java Project ZIP Export
  // =========================================================================
  const SWING_PORT = 3910;
  let swingProcess: ChildProcess | null = null;
  let swingStarting = false;

  const ensureSwingBridgeRunning = async (): Promise<boolean> => {
    try {
      const check = await fetch(`http://127.0.0.1:${SWING_PORT}/status`);
      if (check.ok) return true;
    } catch {
      // Not yet running
    }
    if (swingStarting && swingProcess && !swingProcess.killed) {
      return false;
    }
    swingStarting = true;
    try {
      const bridgeClass = path.resolve(__dirname, 'preview-host', 'SwingPreviewBridge.class');
      const jarPath = path.resolve(__dirname, 'java-swing-sceneset', 'target', 'sceneset-desktop.jar');
      if (!fs.existsSync(bridgeClass)) {
        execSync(`javac -cp "${jarPath}" "${path.resolve(__dirname, 'preview-host', 'SwingPreviewBridge.java')}"`, {
          cwd: __dirname,
        });
      }
      if (swingProcess && !swingProcess.killed) {
        try { swingProcess.kill(); } catch {}
      }
      const env = {
        ...process.env,
        SCENESET_PROXY_URL: `http://127.0.0.1:${PORT}`,
      };
      swingProcess = spawn(
        'xvfb-run',
        [
          '-a',
          '-s',
          '-screen 0 1440x920x24',
          'java',
          `-Dsceneset.proxyUrl=http://127.0.0.1:${PORT}`,
          `-Dpreview.port=${SWING_PORT}`,
          '-cp',
          `${path.resolve(__dirname, 'preview-host')}:${jarPath}`,
          'SwingPreviewBridge',
        ],
        { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'pipe'] }
      );
      swingProcess.stdout?.on('data', (d) => process.stdout.write(`[Swing] ${d}`));
      swingProcess.stderr?.on('data', (d) => process.stderr.write(`[Swing] ${d}`));
      swingProcess.on('exit', () => {
        swingProcess = null;
        swingStarting = false;
      });

      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 250));
        try {
          const probe = await fetch(`http://127.0.0.1:${SWING_PORT}/status`);
          if (probe.ok) {
            swingStarting = false;
            return true;
          }
        } catch {
          // wait for JVM + Swing startup
        }
      }
    } catch (err) {
      console.error('Failed to start SwingPreviewBridge:', err);
    }
    swingStarting = false;
    return false;
  };

  // Pre-warm Swing Xvfb preview bridge immediately on server start
  void ensureSwingBridgeRunning();

  app.get('/api/swing/status', async (_req, res) => {
    const ready = await ensureSwingBridgeRunning();
    if (!ready) {
      return res.status(503).json({ ok: false, message: 'Java Swing preview is starting...' });
    }
    const upstream = await fetch(`http://127.0.0.1:${SWING_PORT}/status`);
    const data = await upstream.json();
    return res.json(data);
  });

  app.get('/api/swing/frame.png', async (_req, res) => {
    const ready = await ensureSwingBridgeRunning();
    if (!ready) {
      return res.status(503).send('Starting Java Swing Xvfb window...');
    }
    const upstream = await fetch(`http://127.0.0.1:${SWING_PORT}/frame.png`);
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.status(upstream.status).send(buf);
  });

  app.post('/api/swing/:action', async (req, res) => {
    const action = req.params.action;
    if (!['switch', 'click', 'scroll', 'type', 'key'].includes(action)) {
      return res.status(400).json({ error: 'Invalid Swing action' });
    }
    const ready = await ensureSwingBridgeRunning();
    if (!ready) {
      return res.status(503).json({ error: 'Swing bridge not ready yet' });
    }
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(req.query)) {
      if (typeof v === 'string') params.set(k, v);
    }
    const upstream = await fetch(`http://127.0.0.1:${SWING_PORT}/${action}?${params.toString()}`);
    const txt = await upstream.text();
    res.setHeader('Content-Type', 'application/json');
    return res.status(upstream.status).send(txt);
  });

  // Stream clean Java-only Maven project ZIP (excluding compiled target/ and temp .db files)
  app.get('/api/download-java-zip', async (_req, res) => {
    try {
      const zip = new JSZip();
      const javaRoot = path.resolve(__dirname, 'java-swing-sceneset');
      const addDir = (dirPath: string, zipFolder: JSZip) => {
        for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
          if (entry.name === 'target' || entry.name.endsWith('.db') || entry.name === '.DS_Store') {
            continue;
          }
          const full = path.join(dirPath, entry.name);
          if (entry.isDirectory()) {
            const sub = zipFolder.folder(entry.name);
            if (sub) addDir(full, sub);
          } else if (entry.isFile()) {
            zipFolder.file(entry.name, fs.readFileSync(full));
          }
        }
      };
      const rootFolder = zip.folder('sceneset-java-swing');
      if (rootFolder) addDir(javaRoot, rootFolder);

      const archive = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="SceneSet-Java-Swing-Project.zip"');
      return res.send(archive);
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'ZIP export failed' });
    }
  });

  // Mount Vite middleware in dev or static files in production
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SceneSet server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
