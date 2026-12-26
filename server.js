const express = require("express");
const axios = require("axios");
const cors = require("cors");
const geoip = require("geoip-lite");

const app = express();
app.use(cors());
app.use(express.json({ limit: "10kb" }));

const MAX_COLA = 100;
const cola = []; // semillas pendientes para Unity

// IP del visitante (en Render viene primera en x-forwarded-for)
function ipCliente(req) {
    const reenviada = req.headers["x-forwarded-for"];
    return (reenviada ? reenviada.split(",")[0] : req.socket.remoteAddress).trim();
}

// Datos aproximados de la IP del visitante (no la del servidor)
async function datosIP(ip) {
    const geo = geoip.lookup(ip);
    const base = { ip, city: geo?.city || "", isp: "", country: geo?.country || "Desconocido" };
    try {
        const { data } = await axios.get(`https://ipapi.co/${ip}/json/`, { timeout: 4000 });
        if (data.error) return base;
        return { ip, city: data.city || base.city, isp: data.org || "", country: data.country_name || base.country };
    } catch {
        return base; // si falla el servicio, la semilla se crea igual
    }
}

const numero = (v, max) => Math.min(Math.max(Number(v) || 0, 0), max);

app.get("/", (req, res) => res.send("El servidor está funcionando ✔️"));

app.get("/userdata", async (req, res) => res.json(await datosIP(ipCliente(req))));

app.post("/sendSeed", async (req, res) => {
    try {
        const { name, latency, downlink, pico } = req.body || {};
        const seed = {
            name: String(name || "Anónimo").trim().slice(0, 24),
            latency: Math.round(numero(latency, 5000)) || 400, // sin dato: peor caso
            downlink: numero(downlink, 1000),
            pico: numero(pico, 1000),
            timestamp: Date.now(),
            ...(await datosIP(ipCliente(req))),
        };

        if (cola.length >= MAX_COLA) return res.status(429).json({ error: "Cola llena" });
        cola.push(seed);
        res.json({ ok: true, posicion: cola.length });
    } catch (err) {
        console.error("Error procesando la semilla:", err);
        res.status(500).json({ error: "Error procesando la semilla" });
    }
});

// Unity recibe una semilla por pedido, en orden de llegada
app.get("/getSeed", (req, res) => {
    const seed = cola.shift() || null;
    res.json({ available: seed !== null, seed });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Servidor en el puerto ${PORT}`));
