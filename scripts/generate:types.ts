#!/usr/bin/env bun

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = resolve(__filename, '..');
const ROOT = resolve(__dirname, '..');

// 唯一契约层在 src/shared。这里只生成一个兼容 shim：旧的硬编码模板产出过
// 与真实 schema 漂移的 ApiResponse<T>（success: boolean，非判别联合）。
const shim = `/**
 * @deprecated 从 @shared/envelope 与 @shared/dto/* 直接 import。
 * 本文件由 npm run types:generate 生成，仅为兼容历史脚本而保留。
 */
export type { ApiError, ApiMeta, ApiResult } from '@shared/envelope';
export type {
  ChangePasswordInput,
  LoginInput,
  MePayload,
  SessionPayload,
  SetupInput,
  SetupStatus,
  UserDto,
} from '@shared/dto/auth';
export type {
  CreatedLibrary,
  DiscoverDirectory,
  DiscoverResult,
  Library,
} from '@shared/dto/libraries';
`;

mkdirSync(resolve(ROOT, 'src/frontend/src/types'), { recursive: true });
writeFileSync(resolve(ROOT, 'src/frontend/src/types/api.ts'), shim);
console.log('✅ Types shim generated at src/frontend/src/types/api.ts');
