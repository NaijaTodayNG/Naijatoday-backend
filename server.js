const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('.'));
const TOMTOM_KEY = process.env.TOMTOM_API_KEY;

const pool = new Pool({ 
  connectionString: process.env.DATABASE_URL, 
  ssl: { rejectUnauthorized: false } 
});

// Create table if it doesn't exist
pool.query('CREATE TABLE IF NOT EXISTS fuel_reports (station TEXT, price INT, created_at TIMESTAMPTZ DEFAULT NOW())').catch(e => console.log("DB table error", e.message));

const ROUTES = [
{ id: "ikeja-vi", name: "Ikeja → Victoria Island", from: [6.6018, 3.3515], to: [6.4281, 3.4219] },
{ id: "lekki-vi", name: "Lekki → Victoria Island", from: [6.4698, 3.5852], to: [6.4281, 3.4219] },
{ id: "ikeja-lekki", name: "Ikeja → Lekki", from: [6.6018, 3.3515], to: [6.4698, 3.5852] },
{ id: "yaba-vi", name: "Yaba → Victoria Island", from: [6.5244, 3.3792], to: [6.4281, 3.4219] },
{ id: "surulere-ikeja", name: "Surulere → Ikeja", from: [6.4969, 3.3489], to: [6.6018, 3.3515] },
{ id: "ikeja-oshodi", name: "Ikeja → Oshodi", from: [6.6018, 3.3515], to: [6.5536, 3.3410] },
{ id: "berger-ojota", name: "Berger → Ojota", from: [6.6300, 3.3600], to: [6.5840, 3.3830] },
{ id: "ajah-lekki", name: "Ajah → Lekki Phase 1", from: [6.4660, 3.5850], to: [6.4460, 3.4790] },
{ id: "apapa-surulere", name: "Apapa → Surulere", from: [6.4570, 3.3610], to: [6.5000, 3.3530] },
{ id: "yaba-cms", name: "Yaba → CMS", from: [6.5110, 3.3790], to: [6.4500, 3.3890] }
];
let cache = { data: [], lastUpdated: null };

// ---- FUEL - SAVED IN REAL DATABASE ----
const DEFAULT_FUEL = { NNPC: 1190, MRS: 1260, TotalEnergies: 1290, Mobil: 1305, Oando: 1285, Conoil: 1295 };

async function getFuelAverages(){
  let out = {};
  for(let station in DEFAULT_FUEL){
    try {
      const r = await pool.query('SELECT AVG(price) as avg, COUNT(*) as count FROM fuel_reports WHERE station=$1', [station]);
      let avg = r.rows[0].avg;
      let count = parseInt(r.rows[0].count);
      if(count === 0){ out[station] = { price: DEFAULT_FUEL[station], count: 0 }; }
      else { out[station] = { price: Math.round(avg), count: count }; }
    } catch(e){
      out[station] = { price: DEFAULT_FUEL[station], count: 0 };
    }
  }
  return out;
}

app.get('/api/fuel', async (req, res) => res.json(await getFuelAverages()));

app.post('/api/fuel', async (req, res) => {
  const { station, price } = req.body;
  if(!DEFAULT_FUEL[station]) return res.status(400).json({ error: 'Invalid station' });
  const p = parseInt(price);
  if(!p || p < 500 || p > 3000) return res.status(400).json({ error: 'Invalid price' });
  try {
    await pool.query('INSERT INTO fuel_reports (station, price) VALUES ($1, $2)', [station, p]);
    res.json({ ok: true, fuel: await getFuelAverages() });
  } catch(e){
    console.log("Fuel DB error", e.message);
    res.status(500).json({ error: 'DB error' });
  }
});
// ---- END FUEL ----

async function fetchTraffic() {
console.log("Fetching traffic...");
const results = [];
for (const route of ROUTES) {
try {
const url = 'https://api.tomtom.com/routing/1/calculateRoute/' + route.from[0] + ',' + route.from[1] + ':' + route.to[0] + ',' + route.to[1] + '/json?key=' + TOMTOM_KEY + '&traffic=true&travelMode=car';
const res = await fetch(url);
if(!res.ok){ console.log("Error", route.id, "status", res.status); await new Promise(r => setTimeout(r, 500)); continue; }
const json = await res.json();
if(!json.routes || !json.routes[0]){ console.log("Error", route.id, "no route returned"); await new Promise(r => setTimeout(r, 500)); continue; }
const summary = json.routes[0].summary;
const mins = Math.round(summary.travelTimeInSeconds / 60);
const freeFlowMins = Math.round(summary.noTrafficTravelTimeInSeconds / 60);
const delay = mins - freeFlowMins;
let status = "Free";
if (delay > 20) status = "Heavy";
else if (delay > 10) status = "Moderate";
else if (delay > 3) status = "Light";
results.push({ ...route, mins, freeFlowMins, delay, status });
} catch (e) { console.log("Error", route.id, e.message); }
  await new Promise(r => setTimeout(r, 400));
}
cache = { data: results, lastUpdated: new Date().toISOString() };
console.log("Done, got " + results.length + " / " + ROUTES.length + " routes");
}
fetchTraffic();
setInterval(fetchTraffic, 10 * 60 * 1000);
app.get('/api/traffic', (req, res) => res.json(cache));
app.get('/', (req, res) => res.send('NaijaGrid Backend is LIVE'));
app.get('/api/admin/clear-fuel', async (req,res)=>{
  if(req.query.key !== 'naijagrid123') return res.status(403).send('no - wrong key');
  try {
    await pool.query('DELETE FROM fuel_reports');
    res.send('cleaned - all test fuel reports deleted');
  } catch(e) {
    res.send('ERROR: ' + e.message);
  }
});
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Server on ' + PORT));
