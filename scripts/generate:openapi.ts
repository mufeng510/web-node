#!/usr/bin/env bun

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OpenAPIRegistry,
  OpenApiGeneratorV3,
  extendZodWithOpenApi,
} from '@asteasolutions/zod-to-openapi';
import { createAgentTaskSchema } from '@shared/schemas/agent';
import {
  changePasswordSchema,
  loginSchema,
  meDtoSchema,
  sessionPayloadSchema,
  setupSchema,
  setupStatusSchema,
  userDtoSchema,
} from '@shared/schemas/auth';
import { createConversationSchema, updateConversationSchema } from '@shared/schemas/conversations';
import {
  createLibrarySchema,
  createdLibrarySchema,
  libraryDtoSchema,
  updateLibrarySchema,
} from '@shared/schemas/libraries';
import { createMcpTokenSchema } from '@shared/schemas/mcp';
import { createProviderSchema } from '@shared/schemas/providers';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = resolve(__filename, '..');
const ROOT = resolve(__dirname, '..');
const OUT = resolve(ROOT, 'openapi.json');

extendZodWithOpenApi(z);

const SCHEMAS = '#/components/schemas';
const ref = (name: string) => ({ $ref: `${SCHEMAS}/${name}` });

// ---------------------------------------------------------------------------
// Components from the single contract layer (src/shared). These are NOT a
// second hand-written copy; the same Zod used at runtime produces OpenAPI.
// ---------------------------------------------------------------------------
const registry = new OpenAPIRegistry();
registry.register('LoginRequest', loginSchema);
registry.register('SetupRequest', setupSchema);
registry.register('ChangePasswordRequest', changePasswordSchema);
registry.register('User', userDtoSchema);
registry.register('MePayload', meDtoSchema);
registry.register('SessionPayload', sessionPayloadSchema);
registry.register('SetupStatus', setupStatusSchema);
registry.register('CreateLibraryRequest', createLibrarySchema);
registry.register('UpdateLibraryRequest', updateLibrarySchema);
registry.register('Library', libraryDtoSchema);
registry.register('CreatedLibrary', createdLibrarySchema);
registry.register('CreateProviderRequest', createProviderSchema);
registry.register('CreateConversationRequest', createConversationSchema);
registry.register('UpdateConversationRequest', updateConversationSchema);
registry.register('CreateAgentTaskRequest', createAgentTaskSchema);
registry.register('CreateMcpTokenRequest', createMcpTokenSchema);

const generator = new OpenApiGeneratorV3(registry.definitions);
const generated = generator.generateDocument({
  openapi: '3.0.3',
  info: {
    title: 'Web Note API',
    version: '0.9.2',
    description:
      'Browser-first, Self-hosted, Markdown-first, Obsidian-compatible, AI-native personal knowledge base API',
  },
  servers: [{ url: 'http://localhost:8080/api/v1', description: 'Development server' }],
});

// ---------------------------------------------------------------------------
// Response envelope components (mirrors src/shared/envelope.ts). OpenAPI 3.0.3
// has no `const`, so literal `true`/`false` use `enum`. `envelope.ts` stays
// zero-dependency; the Zod for these is built here in the generator only.
// ---------------------------------------------------------------------------
const envelopeSchemas = {
  ApiError: {
    type: 'object',
    properties: {
      code: { type: 'string' },
      message: { type: 'string' },
      details: {},
      requestId: { type: 'string' }, // generated base36 id, NOT uuid
      retryable: { type: 'boolean' },
    },
    required: ['code', 'message'],
  },
  ApiMeta: {
    type: 'object',
    properties: {
      requestId: { type: 'string' },
      timestamp: { type: 'string' },
      duration: { type: 'number' },
    },
  },
  ZodError: {
    type: 'object',
    properties: { issues: { type: 'array', items: {} }, name: { type: 'string' } },
    required: ['issues', 'name'],
  },
  ApiFailure: {
    type: 'object',
    properties: {
      success: { type: 'boolean', enum: [false] },
      // app errorHandler -> ApiError; @hono/zod-validator (400) -> ZodError
      error: { oneOf: [ref('ApiError'), ref('ZodError')] },
      meta: ref('ApiMeta'),
    },
    required: ['success'],
  },
  ApiAck: {
    type: 'object',
    properties: { success: { type: 'boolean', enum: [true] } },
    required: ['success'],
  },
};

// ---------------------------------------------------------------------------
// Hand-known components that do NOT yet have a shared Zod response schema.
// Fields below are read from real routes; anything unverified is left `{}`.
// `format:uuid` is intentionally absent: ids are generated base36, NOT uuid.
// ---------------------------------------------------------------------------
const knownSchemas = {
  Error: ref('ApiError'), // backwards-compatible alias
  Conversation: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      libraryId: { type: 'string' },
      userId: { type: 'string' },
      title: { type: 'string' },
      currentNoteId: { type: 'string' },
      messageCount: { type: 'integer' },
      createdAt: { type: 'string' },
      updatedAt: { type: 'string' },
    },
  },
  Message: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      conversationId: { type: 'string' },
      role: { type: 'string', enum: ['user', 'assistant', 'system', 'tool'] },
      content: { type: 'string' },
      metadata: { type: 'object' },
      citations: { type: 'array', items: {} },
      createdAt: { type: 'string' },
    },
  },
  Task: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      conversationId: { type: 'string' },
      userId: { type: 'string' },
      libraryId: { type: 'string' },
      goal: { type: 'string' },
      plan: {},
      status: {
        type: 'string',
        enum: [
          'pending',
          'running',
          'waiting',
          'paused',
          'completed',
          'failed',
          'cancelled',
          'interrupted',
        ],
      },
      currentStep: { type: 'integer' },
      totalSteps: { type: 'integer' },
      providerId: { type: 'string' },
      model: { type: 'string' },
      parameters: {},
      lockFiles: { type: 'array', items: { type: 'string' } },
      result: {},
      error: { type: 'string' },
      createdAt: { type: 'string' },
      startedAt: { type: 'string' },
      finishedAt: { type: 'string' },
    },
  },
  Provider: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      name: { type: 'string' },
      type: { type: 'string', enum: ['openai', 'ollama', 'lm-studio', 'custom'] },
      baseUrl: { type: 'string' },
      chatModel: { type: 'string' },
      embedModel: { type: 'string' },
      rerankModel: { type: 'string' },
      customHeaders: { type: 'object' },
      isDefault: { type: 'boolean' },
      lastTestedAt: { type: 'string' },
      lastTestResult: {},
    },
  },
  McpToken: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      name: { type: 'string' },
      libraryId: { type: 'string' },
      permissions: {
        type: 'object',
        properties: {
          read: { type: 'boolean' },
          write: { type: 'boolean' },
          git: { type: 'boolean' },
        },
      },
      expiresAt: { type: 'string' },
      revokedAt: { type: 'string' },
      lastUsedAt: { type: 'string' },
      createdAt: { type: 'string' },
    },
  },
  File: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      libraryId: { type: 'string' },
      path: { type: 'string' },
      name: { type: 'string' },
      isDir: { type: 'boolean' },
      size: { type: 'integer' },
      mimeType: { type: 'string' },
      mtime: { type: 'string' },
      frontmatter: { type: 'object' },
    },
  },
};

// ---------------------------------------------------------------------------
// Response helpers: `/api/v1` is wrapped in ApiResult. `data` is `{}` when not
// modeled; ack-only endpoints return `{success:true}`. NOT claiming field-level
// verification of every response.
// ---------------------------------------------------------------------------
const failureResponse = {
  description: 'Error',
  content: { 'application/json': { schema: ref('ApiFailure') } },
};
const ERRORS = {
  '400': failureResponse,
  '401': failureResponse,
  '403': failureResponse,
  '404': failureResponse,
  '409': failureResponse,
  '500': failureResponse,
};

function ok(data: unknown, description = 'OK', status = '200') {
  const schema =
    data === undefined
      ? ref('ApiAck')
      : { type: 'object', properties: { success: { enum: [true] }, data }, required: ['success'] };
  return { [status]: { description, content: { 'application/json': { schema } } }, ...ERRORS };
}

const JSON_BODY = (schema: unknown, required = true) => ({
  required,
  content: { 'application/json': { schema } },
});

const idParam = (name = 'id') => ({ name, in: 'path', required: true, schema: { type: 'string' } });

// ---------------------------------------------------------------------------
// Paths. `/api/v1` prefix comes from `servers`. `/health` is ROOT + NOT
// wrapped in ApiResult, with a per-path server override.
// ---------------------------------------------------------------------------
const paths: Record<string, unknown> = {
  '/health': {
    servers: [{ url: 'http://localhost:8080', description: 'Origin root (not under /api/v1)' }],
    get: {
      summary: 'Health check',
      responses: {
        '200': {
          description: 'OK',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  status: { type: 'string', enum: ['healthy'] },
                  timestamp: { type: 'string' },
                },
              },
            },
          },
        },
        '503': {
          description: 'Unhealthy',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  status: { type: 'string', enum: ['unhealthy'] },
                  timestamp: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
  },

  // ---- auth (`/api/v1/auth`, auth where noted) ----
  '/auth/setup-status': {
    get: { summary: 'Whether first-run setup is needed', responses: ok(ref('SetupStatus')) },
  },
  '/auth/setup': {
    post: {
      summary: 'First-run setup',
      requestBody: JSON_BODY(ref('SetupRequest')),
      // NOTE: route returns c.json(ok(...)) with default 200, NOT 201.
      responses: ok(ref('SessionPayload'), 'Created', '200'),
    },
  },
  '/auth/login': {
    post: {
      summary: 'Login',
      requestBody: JSON_BODY(ref('LoginRequest')),
      responses: ok(ref('SessionPayload')),
    },
  },
  '/auth/logout': {
    post: {
      summary: 'Logout',
      responses: {
        '200': { description: 'OK', content: { 'application/json': { schema: ref('ApiAck') } } },
        ...ERRORS,
      },
    },
  },
  '/auth/logout-all': {
    post: {
      summary: 'Revoke all sessions',
      responses: {
        '200': { description: 'OK', content: { 'application/json': { schema: ref('ApiAck') } } },
        ...ERRORS,
      },
    },
  },
  '/auth/change-password': {
    post: {
      summary: 'Change password',
      requestBody: JSON_BODY(ref('ChangePasswordRequest')),
      responses: {
        '200': { description: 'OK', content: { 'application/json': { schema: ref('ApiAck') } } },
        ...ERRORS,
      },
    },
  },
  '/auth/me': { get: { summary: 'Get current user (flat)', responses: ok(ref('MePayload')) } },

  // ---- libraries (`/api/v1/libraries`, auth) ----
  '/libraries': {
    get: { summary: 'List libraries', responses: ok({ type: 'array', items: ref('Library') }) },
    post: {
      summary: 'Create library',
      requestBody: JSON_BODY(ref('CreateLibraryRequest')),
      responses: ok(ref('CreatedLibrary'), 'Created', '201'),
    },
  },
  '/libraries/{id}': {
    get: { summary: 'Get library', parameters: [idParam()], responses: ok(ref('Library')) },
    patch: {
      summary: 'Update library',
      parameters: [idParam()],
      requestBody: JSON_BODY(ref('UpdateLibraryRequest')),
      responses: ok(undefined),
    },
    delete: {
      summary: 'Delete library registration',
      parameters: [idParam()],
      responses: ok(undefined),
    },
  },
  '/libraries/discover': {
    get: {
      summary: 'Discover library directories',
      parameters: [{ name: 'path', in: 'query', required: false, schema: { type: 'string' } }],
      responses: ok({}),
    },
  },

  // ---- files / search / editor / git ----
  '/files/{libraryId}/tree': {
    get: { summary: 'Get file tree', parameters: [idParam('libraryId')], responses: ok({}) },
  },
  '/search/{libraryId}': {
    get: {
      summary: 'Search library',
      parameters: [
        idParam('libraryId'),
        { name: 'q', in: 'query', required: true, schema: { type: 'string' } },
      ],
      responses: ok({}),
    },
  },
  '/git/{libraryId}/status': {
    get: { summary: 'Git status', parameters: [idParam('libraryId')], responses: ok({}) },
  },

  // ---- AI providers (`/api/v1/ai/providers`, admin) ----
  '/ai/providers': {
    get: { summary: 'List providers', responses: ok({ type: 'array', items: ref('Provider') }) },
    post: {
      summary: 'Create provider',
      requestBody: JSON_BODY(ref('CreateProviderRequest')),
      responses: ok({ type: 'object', properties: { id: { type: 'string' } } }, 'Created', '201'),
    },
  },

  // ---- AI chat (`/api/v1/ai/chat`, auth) ----
  '/ai/chat/conversations': {
    get: {
      summary: 'List conversations (ai/chat)',
      parameters: [
        { name: 'libraryId', in: 'query', required: false, schema: { type: 'string' } },
        { name: 'limit', in: 'query', required: false, schema: { type: 'integer' } },
        { name: 'cursor', in: 'query', required: false, schema: { type: 'string' } },
      ],
      responses: ok({
        type: 'object',
        properties: {
          items: { type: 'array', items: {} },
          nextCursor: { type: 'string' },
          hasMore: { type: 'boolean' },
        },
      }),
    },
    post: {
      summary: 'Create conversation (ai/chat)',
      requestBody: JSON_BODY(ref('CreateConversationRequest')),
      responses: ok(
        {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            messageId: { type: 'string' },
          },
        },
        'Created',
        '201'
      ),
    },
  },

  // ---- AI conversations (`/api/v1/ai/conversations`, auth; real mount) ----
  '/ai/conversations': {
    get: {
      summary: 'List conversations (ai/conversations)',
      parameters: [
        { name: 'libraryId', in: 'query', required: false, schema: { type: 'string' } },
        { name: 'limit', in: 'query', required: false, schema: { type: 'integer' } },
        { name: 'cursor', in: 'query', required: false, schema: { type: 'string' } },
      ],
      responses: ok({
        type: 'object',
        properties: {
          items: { type: 'array', items: {} },
          nextCursor: { type: 'string' },
          hasMore: { type: 'boolean' },
        },
      }),
    },
  },
  '/ai/conversations/{id}': {
    get: {
      summary: 'Get conversation',
      parameters: [idParam()],
      responses: ok(ref('Conversation')),
    },
    patch: {
      summary: 'Update conversation',
      parameters: [idParam()],
      requestBody: JSON_BODY(ref('UpdateConversationRequest')),
      responses: ok(undefined),
    },
    delete: { summary: 'Delete conversation', parameters: [idParam()], responses: ok(undefined) },
  },

  // ---- AI agent tasks (`/api/v1/ai/agent`, auth; mount `/ai/agent` + `/tasks` correct) ----
  '/ai/agent/tasks': {
    get: {
      summary: 'List agent tasks',
      responses: ok({
        type: 'object',
        properties: {
          items: { type: 'array', items: ref('Task') },
          nextCursor: { type: 'string' },
          hasMore: { type: 'boolean' },
        },
      }),
    },
    post: {
      summary: 'Create agent task',
      requestBody: JSON_BODY(ref('CreateAgentTaskRequest')),
      responses: ok(
        { type: 'object', properties: { id: { type: 'string' }, status: { type: 'string' } } },
        'Created',
        '201'
      ),
    },
  },

  // ---- MCP tokens (`/api/v1/mcp`, auth) ----
  '/mcp/tokens': {
    get: { summary: 'List MCP tokens', responses: ok({ type: 'array', items: ref('McpToken') }) },
    post: {
      summary: 'Create MCP token',
      requestBody: JSON_BODY(ref('CreateMcpTokenRequest')),
      responses: ok(
        { type: 'object', properties: { id: { type: 'string' }, token: { type: 'string' } } },
        'Created',
        '201'
      ),
    },
  },

  // ---- diagnostics ----
  '/diagnostics/health': { get: { summary: 'Health check details', responses: ok({}) } },
  '/diagnostics/status': { get: { summary: 'System status', responses: ok({}) } },
};

// ---------------------------------------------------------------------------
// Assemble, order deterministically, self-check dangling $ref, write.
// ---------------------------------------------------------------------------
const schemas: Record<string, unknown> = {
  ...knownSchemas,
  ...(generated.components?.schemas ?? {}),
  ...envelopeSchemas,
};

const document = {
  ...generated,
  info: { title: 'Web Note API', version: '0.9.2', description: generated.info.description },
  servers: [{ url: 'http://localhost:8080/api/v1', description: 'Development server' }],
  components: {
    ...(generated.components ?? {}),
    schemas,
    securitySchemes: {
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'webnote_session' },
      csrfAuth: { type: 'apiKey', in: 'header', name: 'x-csrf-token' },
    },
  },
  paths,
};

// Deterministic key order.
const sortedSchemas = Object.fromEntries(
  Object.entries(schemas).sort(([a], [b]) => a.localeCompare(b))
);
document.components.schemas = sortedSchemas;

const json = JSON.stringify(document, null, 2);

// Self-check: no dangling $ref to #/components/schemas/*.
const referenced = [...json.matchAll(/#\/components\/schemas\/([A-Za-z0-9_]+)/g)].map(
  (m) => m[1] ?? ''
);
const defined = new Set(Object.keys(sortedSchemas));
const dangling = [...new Set(referenced)].filter((name) => !defined.has(name)).sort();
if (dangling.length) {
  throw new Error(`Dangling $ref to undefined schemas: ${dangling.join(', ')}`);
}

writeFileSync(OUT, `${json}\n`);
console.log(
  `✅ OpenAPI spec generated at ${OUT} (${defined.size} schemas, ${Object.keys(paths).length} paths, no dangling $ref)`
);
