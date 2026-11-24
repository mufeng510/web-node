/**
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
