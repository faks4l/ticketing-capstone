import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { DomainError } from '../domain/errors.js';
import { securityHeaders } from './securityHeaders.js';

const STATUS_BY_CODE = {
  VALIDATION: 400,
  INVALID_JSON: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  EMAIL_TAKEN: 409,
  PAYMENT_DECLINED: 402,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  SOLD_OUT: 409,
  INVALID_STATE: 409,
  INVALID_TRANSITION: 409,
  NOT_SOLD_OUT: 409,
  EVENT_STARTED: 409,
  RATE_LIMITED: 429,
  INVALID_TICKET: 400,
  WRONG_EVENT: 409,
  ALREADY_CHECKED_IN: 409,
  TICKET_NOT_VALID: 409,
  OFFER_EXPIRED: 409,
  ALREADY_ON_WAITLIST: 409,
  BOOKING_EXPIRED: 409,
};

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

function sendError(res, status, code, message) {
  sendJson(res, status, { error: { code, message } });
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  if (text.trim() === '') return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new DomainError('INVALID_JSON', 'The request body is not valid JSON');
  }
}

async function serveStatic(res, publicDir, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return sendError(res, 400, 'VALIDATION', 'Bad path');
  }
  if (decoded.includes('\0')) return sendError(res, 404, 'NOT_FOUND', 'Not found');

  const relative = decoded === '/' ? 'index.html' : decoded;
  const filePath = path.join(publicDir, relative);
  if (!filePath.startsWith(publicDir + path.sep)) {
    return sendError(res, 404, 'NOT_FOUND', 'Not found');
  }

  try {
    const data = await readFile(filePath);
    const type = CONTENT_TYPES[path.extname(filePath)] ?? 'application/octet-stream';
    res.writeHead(200, { 'content-type': type, 'content-length': data.length });
    res.end(data);
  } catch {
    sendError(res, 404, 'NOT_FOUND', 'Not found');
  }
}

export function createApp({ router, publicDir }) {
  const root = path.resolve(publicDir);

  return http.createServer(async (req, res) => {
    for (const [name, value] of Object.entries(securityHeaders())) res.setHeader(name, value);
    try {
      const url = new URL(req.url, 'http://localhost');
      const { pathname } = url;
      const isApi = pathname === '/api' || pathname.startsWith('/api/');

      const match = router.match(req.method, pathname);
      if (match) {
        const result = await match.handler({
          params: match.params,
          headers: req.headers,
          ip: req.socket.remoteAddress,
          query: Object.fromEntries(url.searchParams),
          readJson: () => readJson(req),
        });
        const wrapped = result && typeof result.status === 'number' && 'body' in result;
        return sendJson(res, wrapped ? result.status : 200, wrapped ? result.body : result);
      }

      if (isApi) return sendError(res, 404, 'NOT_FOUND', 'No such API route');
      if (req.method === 'GET') return await serveStatic(res, root, pathname);
      return sendError(res, 404, 'NOT_FOUND', 'Not found');
    } catch (err) {
      if (err instanceof DomainError) {
        return sendError(res, STATUS_BY_CODE[err.code] ?? 400, err.code, err.message);
      }
      console.error(err); // the stack trace stays in our terminal, never goes to the client
      return sendError(res, 500, 'INTERNAL', 'Something went wrong');
    }
  });
}
