import express,{ Router } from 'express';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require=createRequire(import.meta.url);
const assets=dirname(require.resolve('swagger-ui-dist/package.json'));
const specification=fileURLToPath(new URL('../../docs/api/openapi.json',import.meta.url));
export const apiDocs=Router();
apiDocs.get('/openapi.json',(_req,res)=>res.sendFile(specification));
apiDocs.get('/docs/',(_req,res)=>res.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>PeopleCore API documentation</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/swagger-assets/swagger-ui.css"></head>
<body><div id="swagger-ui"></div><script src="/swagger-assets/swagger-ui-bundle.js"></script>
<script src="/swagger-init.js"></script></body></html>`));
apiDocs.get('/swagger-init.js',(_req,res)=>res.type('js').send(
  'window.addEventListener("load", () => SwaggerUIBundle({url:"/openapi.json",dom_id:"#swagger-ui",persistAuthorization:false}));'));
apiDocs.use('/swagger-assets',express.static(assets,{index:false}));

