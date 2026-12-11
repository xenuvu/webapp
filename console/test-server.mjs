import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
const routes = {
  "/developer-mark.svg": ["dist/developer-mark.svg", "image/svg+xml"],
  "/favicon.svg": ["dist/favicon.svg", "image/svg+xml"],
  "/wix-display.woff2": ["dist/wix-display.woff2", "font/woff2"],
  "/wix-text.woff2": ["dist/wix-text.woff2", "font/woff2"],
  "/dusk-system.css": ["dist/dusk-system.css", "text/css"],
  "/admin": ["worker/admin.html", "text/html"],
  "/admin/ui.js": ["dist/admin-ui/app.js", "text/javascript"],
  "/admin/ui.css": ["dist/admin-ui/ui.css", "text/css"]
};
createServer(async(req,res)=>{const entry=routes[new URL(req.url,"http://127.0.0.1").pathname];if(!entry){res.writeHead(404);res.end();return}try{res.writeHead(200,{"Content-Type":entry[1],"Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"});res.end(await readFile(entry[0]))}catch{res.end("Missing built asset")}}).listen(4173,"127.0.0.1");
