const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.static('.'));
const TOMTOM_KEY = process.env.TOMTOM_API_KEY;
const ROUTES = [
{ id: "ikeja-vi", name: "Ikeja → Victoria Island", from: [6.6018, 3.3515], to: [6.4281, 3.4219] },
{ id: "lekki-vi", name: "Lekki → Victoria Island", from: [6.4698, 3.5852], to: [6.4281, 3.4219] },
{ id: "ikeja-lekki", name: "Ikeja → Lekki", from: [6.6018, 3.3515], to: [6.4698, 3.5852] },
{ id: "yaba-vi", name: "Yaba → Victoria Island", from: [6.5244, 3.3792], to: [6.4281, 3.4219] },
{ id: "surulere-ikeja", name: "Surulere → Ikeja", from: [6.4969, 3.3489], to: [6.6018, 3.3515] }
];
let cache = { data: [], lastUpdated: null };
async function fetchTraffic() {
console.log("Fetching traffic...");
const results = [];
for (const route of ROUTES) {
try {
const url = 'https://api.tomtom.com/routing/1/calculateRoute/' + route.from[0] + ',' + route.from[1] + ':' + route.to[0] + ',' + route.to[1] + '/json?key=' + TOMTOM_KEY + '&traffic=true&travelMode=car';
const res = await fetch(url);
const json = await res.json();
const summary = json.routes[0].summary;
const mins = Math.round(summary.travelTimeInSeconds / 60);
const freeFlowMins = Math.round(summary.noTrafficTravelTimeInSeconds / 60);
const delay = mins - freeFlowMins;
let status = "Free";
if (delay > 20) status = "Heavy";
else if (delay > 10) status = "Moderate";
else if (delay > 3) status = "Light";
results.push({ ...route, mins, freeFlowMins, delay, status });
} catch (e) { console.log("Error", route.id); }
}
cache = { data: results, lastUpdated: new Date().toISOString() };
}
fetchTraffic();
setInterval(fetchTraffic, 10 * 60 * 1000);
app.get('/api/traffic', (req, res) => res.json(cache));
app.get('/', (req, res) => res.send('Naija Today NG Backend is LIVE'));
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Server on ' + PORT));
